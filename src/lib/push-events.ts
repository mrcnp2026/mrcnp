// 폰 알림을 보내는 일 (2026-10-16 의뢰인: 휴가 신청 · 미출근자 · 정정 요청 / 2026-10-19: 매주 미처리 요청 다시 알림). 서버 전용.
// 요청 두 가지는 저장 API가 응답을 돌려준 뒤(after) 부르고, 출퇴근 알림(직원 본인 · 관리자)은 정기 작업 /api/cron/absent-watch가 부른다.
// 2026-11-02 의뢰인(급여-21): 주 52시간 「주의」 · 초과를 관리자에게 폰 푸시 + 앱 알림 (notifyWeekLimit).
// 2026-10-21 의뢰인: 외근 · 출장 · 재택 신청을 바로 알림 · 지각 · 조퇴를 찍는 순간 관리자에게 · 승인 · 거절 결과를 직원 본인에게 (결정 사항 알림-10 ~ 12).
// 관리자에게 가는 알림은 받는 사람을 알림-9 규칙으로 거른다(lib/push-recipients.ts — notifyApprovers · sendStaffPush가 거친다).
import 'server-only';
import { getTranslations } from 'next-intl/server';
import { resolveDayType } from '@/config/labor-rules';
import { collectAnomalies, loadAnomalyPolicy } from '@/lib/anomaly-data';
import { OFFICE } from '@/config/office';
import { addDays, weekStartOf } from '@/lib/calendar';
import { fullLeaveSet } from '@/lib/leave';
import { findMissingPunches } from '@/lib/missing-punch';
import { daysFor, hiddenTestIds, leaveDaysFor, loadPeriod, workDaysFor } from '@/lib/period-data';
import { weekTotalMinutes } from '@/lib/period';
import { planPunchAlerts, type PersonMisses } from '@/lib/punch-alerts';
import { firstTime, notifyApprovers, pushConfigured, sendPush, sendStaffPush } from '@/lib/push';
import { staffPushFilter } from '@/lib/push-recipients';
import { loadRejectReasons } from '@/lib/reject-reason';
import { decisionAudience } from '@/lib/manager-rules';
import { approverIdsFor } from '@/lib/scope';
import { getSettingAt } from '@/lib/settings';
import { switchOn } from '@/lib/switches';
import { sendSystem } from '@/lib/work-messages';
import { SYSTEM_ADMIN_NO } from '@/lib/system-admin';
import { reportError } from '@/lib/report-error';
import { createAdminClient } from '@/lib/supabase/admin';
import { hhmm, toKstDate, toKstTime } from '@/lib/time';

const md = (d: string) => `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}`;

async function nameOf(employeeId: string): Promise<string> {
  const { data } = await createAdminClient().from('profiles').select('name').eq('id', employeeId).maybeSingle();
  return (data?.name as string | undefined) ?? '직원';
}

// 통합설정 › 알림의 「폰 알림」 스위치를 끄면 셋 다 보내지 않는다 (2026-10-19). 「시험 보내기」는 그대로 된다
const pushOn = async () => pushConfigured() && (await switchOn('notify.push'));

export async function notifyLeaveRequest(id: string): Promise<void> {
  if (!(await pushOn())) return;
  const db = createAdminClient();
  const { data: r } = await db.from('leave_requests').select('employee_id, type_code, start_date, end_date, days, start_time').eq('id', id).maybeSingle();
  if (!r) return;
  const { data: type } = await db.from('leave_types').select('name').eq('code', r.type_code).maybeSingle();
  const span = r.start_date === r.end_date ? md(r.start_date) : `${md(r.start_date)}~${md(r.end_date)}`;
  await notifyApprovers(r.employee_id, {
    title: `${await nameOf(r.employee_id)} 님이 휴가를 신청했습니다`,
    body: `${(type?.name as string | undefined) ?? r.type_code} · ${span}${r.start_time ? ` ${String(r.start_time).slice(0, 5)}` : ''} (${Number(r.days)}일)`,
    url: `/admin/inbox?k=leave&id=${id}`,
    tag: `leave-${id}`,
  });
}

export async function notifyCorrectionRequest(id: string): Promise<void> {
  if (!(await pushOn())) return;
  const { data: r } = await createAdminClient().from('punch_corrections').select('employee_id, correction_type, work_date, kind, reason').eq('id', id).maybeSingle();
  if (!r) return;
  const what = r.correction_type === 'add_missing' ? '빠진 기록 추가' : r.correction_type === 'void' ? '기록 지우기' : '시각 고치기';
  await notifyApprovers(r.employee_id, {
    title: `${await nameOf(r.employee_id)} 님이 출퇴근 정정을 요청했습니다`,
    body: `${md(r.work_date)} ${r.kind === 'in' ? '출근' : '퇴근'} · ${what} — ${String(r.reason).slice(0, 60)}`,
    url: `/admin/inbox?k=corrections&id=${id}`,
    tag: `correction-${id}`,
  });
}

/** 출근 요청(자기 지점 밖에서 누른 출근)이 생기면 승인할 관리자 폰으로 (2026-10-23) */
export async function notifyPunchRequest(id: string): Promise<void> {
  if (!(await pushOn())) return;
  const { data: r } = await createAdminClient().from('punch_requests').select('employee_id, kind, work_date, requested_at, geo_reason').eq('id', id).maybeSingle();
  if (!r) return;
  const why = r.geo_reason === 'other_place' ? '다른 지점 장소' : r.geo_reason === 'outside' ? '출퇴근 장소 밖' : '위치 확인 안 됨';
  await notifyApprovers(r.employee_id, {
    title: `${await nameOf(r.employee_id)} 님이 ${r.kind === 'in' ? '출근' : '퇴근'}을 요청했습니다`,
    body: `${md(r.work_date)} ${hhmm(toKstTime(new Date(r.requested_at)))} · ${why}`,
    url: `/admin/inbox?k=punch&id=${id}`,
    tag: `punchreq-${id}`,
  });
}

const CERT_LABEL: Record<string, string> = { EMPLOYMENT: '재직증명서', CAREER: '경력증명서', RETIREMENT: '퇴직증명서' };

/** 증명서 신청 — 발급하는 최고관리자에게 바로 (2026-10-30 의뢰인). 검사 계정(e2e-) 신청은 보내지 않는다 */
export async function notifyCertRequest(id: string): Promise<void> {
  if (!(await pushOn())) return;
  const db = createAdminClient();
  const { data: r } = await db.from('certificate_issues').select('employee_id, kind, purpose, copies, state').eq('id', id).maybeSingle();
  if (!r || r.state !== 'REQUESTED') return;
  const { data: who } = await db.from('profiles').select('employee_no').eq('id', r.employee_id).maybeSingle();
  if (who?.employee_no?.startsWith('e2e-')) return;
  const { data: admins } = await db.from('profiles').select('id, employee_no').eq('role', 'admin').eq('active', true);
  await sendStaffPush((admins ?? []).filter((a) => !a.employee_no?.startsWith('e2e-')).map((a) => a.id as string), {
    title: `${await nameOf(r.employee_id)} 님이 ${CERT_LABEL[r.kind as string] ?? '증명서'}를 신청했습니다`,
    body: `${String(r.purpose ?? '').slice(0, 60)} · ${Number(r.copies ?? 1)}부`,
    url: '/admin/certificates',
    tag: `cert-${id}`,
  }).catch(() => 0);
}

const WORK_LABEL: Record<string, string> = { outside: '외근', business_trip: '출장', remote: '재택' };

/** 외근 · 출장 · 재택 신청 — 승인할 관리자에게 바로 (알림-10). 직원이 출근 화면에서 바로 낸 「장소 밖 외근」도 같은 길이다 */
export async function notifyWorkRequest(id: string): Promise<void> {
  if (!(await pushOn())) return;
  const { data: r } = await createAdminClient().from('work_requests').select('employee_id, kind, start_date, end_date, start_time, end_time, place, reason, status').eq('id', id).maybeSingle();
  if (!r || r.status !== 'pending') return; // 관리자가 대신 넣어 바로 승인된 것은 알리지 않는다
  const span = r.start_date === r.end_date ? md(r.start_date) : `${md(r.start_date)}~${md(r.end_date)}`;
  const time = r.start_time && r.end_time ? ` ${String(r.start_time).slice(0, 5)}~${String(r.end_time).slice(0, 5)}` : '';
  const label = WORK_LABEL[r.kind as string] ?? '외근';
  await notifyApprovers(r.employee_id, {
    title: `${await nameOf(r.employee_id)} 님이 ${label}을 신청했습니다`,
    body: `${span}${time} · ${String(r.place ?? '').slice(0, 40)}${r.reason ? ` — ${String(r.reason).slice(0, 50)}` : ''}`,
    url: `/admin/inbox?k=work&id=${id}`,
    tag: `work-${id}`,
  });
}

/**
 * 지각 · 조퇴 — 출근 · 퇴근을 찍은 직후 승인할 관리자에게 (알림-11). 출퇴근 API가 응답을 돌려준 뒤(after) 부른다.
 * 판정은 「이상 기록」 화면과 같은 collectAnomalies(근무 시작 + 지각 유예 뒤 첫 출근 = 지각 / 근무 끝 전 마지막 퇴근 = 조퇴,
 * 휴가 · 승인된 외근 · 간주 근무는 빼고). 이상 기록 설정에서 그 유형을 「안 봄」으로 두면 보내지 않는다.
 * 최고관리자 · 시스템관리자는 보내지 않는다(출퇴근 알림과 같다). 같은 날 같은 종류는 한 번만. 연습 모드에서는 보내지 않는다.
 */
// ★ 2026-10-21 의뢰인(알림-13): 지각 · 조퇴 푸시는 보내지 않는다 — 관리자 홈 · 이상 기록 화면으로만. 다시 켜려면 LATE_EARLY_PUSH를 true로
const LATE_EARLY_PUSH = false;
export async function notifyLateEarly(employeeId: string, workDate: string, kind: 'in' | 'out', now = new Date()): Promise<void> {
  try {
    if (!LATE_EARLY_PUSH || !(await pushOn()) || OFFICE.practiceMode) return;
    const data = await loadPeriod(workDate, workDate, false, employeeId);
    const p = data.people.find((x) => x.id === employeeId);
    if (!p || !p.active || p.role === 'admin' || p.employeeNo === OFFICE.ownerEmployeeNo || p.employeeNo?.startsWith('e2e-')) return;
    const type = kind === 'in' ? 'late' : 'early';
    const hit = collectAnomalies(data, workDate, workDate, now).find((x) => x.employeeId === employeeId)?.types.includes(type);
    if (!hit || (await loadAnomalyPolicy()).policy[type] === 'off') return;
    const plan = data.planFor(employeeId, workDate).rule;
    const mine = data.events.filter((e) => e.employeeId === employeeId && e.workDate === workDate && e.kind === kind).map((e) => e.punchedAt.getTime());
    if (!plan || mine.length === 0) return;
    const at = toKstTime(new Date(kind === 'in' ? Math.min(...mine) : Math.max(...mine))).slice(0, 5);
    const to = await staffPushFilter(await approverIdsFor(employeeId));
    if (to.length === 0 || !(await firstTime(`${type}:${employeeId}:${workDate}`))) return;
    await sendPush(to, {
      title: `${p.name} 님 ${kind === 'in' ? '지각 출근' : '조퇴'}`,
      body: kind === 'in' ? `${md(workDate)} 출근 ${at} · 근무 시작 ${hhmm(plan.startTime)}` : `${md(workDate)} 퇴근 ${at} · 근무 끝 ${hhmm(plan.endTime)}`,
      url: `/admin/anomalies?m=${workDate.slice(0, 7)}`,
      tag: `${type}-${employeeId}-${workDate}`,
    });
  } catch (e) {
    console.error(JSON.stringify({ route: 'push.lateEarly', detail: String((e as Error)?.message ?? e).slice(0, 200) }));
  }
}

/**
 * 주 52시간 — 이번 주(월~일) 합계가 「주의」 기준(통합설정 › 리포트 기준, 기본 48시간)에 닿거나 52시간을 넘으면
 * 관리자 폰 알림 받는 사람(알림-9)에게 폰 푸시 + 앱 알림(사내게시판 · 종 숫자) (2026-11-02 의뢰인, 급여-21: 막지 않고 알린다).
 * 숫자는 관리자 홈 「주 52시간 관리」와 같은 weekTotalMinutes. 같은 사람 · 같은 주 · 같은 단계는 한 번만.
 * 퇴근을 찍은 직후(출퇴근 API)와 정기 작업(absent-watch — 정정 · 승인으로 늘어난 것)이 부른다. ids를 주지 않으면 전원을 본다.
 * 최고관리자 · 시스템관리자 · 간주 근무 · 검사 계정은 보지 않는다. 5인 미만 사업장 · 연습 모드 · 「주 52시간 표시」 스위치를 끄면 보내지 않는다.
 */
export async function notifyWeekLimit(ids?: string[], now = new Date()): Promise<number> {
  try {
    if (OFFICE.practiceMode || OFFICE.workplaceSize !== '5_or_more' || !(await switchOn('report.week52'))) return 0;
    const today = toKstDate(now);
    const weekStart = weekStartOf(today);
    const data = await loadPeriod(weekStart, today, false, ids?.length === 1 ? ids[0] : undefined); // 퇴근 한 명이면 그 사람 것만 (2026-11-04 사용량)
    if (!data.rule) return 0;
    const cautionMin = (await getSettingAt('week.caution_hours', today)) * 60;
    const limitMin = OFFICE.weeklyLimitHours * 60;
    const hm = (min: number) => [Math.floor(min / 60) ? `${Math.floor(min / 60)}시간` : '', min % 60 ? `${min % 60}분` : ''].filter(Boolean).join(' ') || '0분';
    const push = await pushOn();
    let sent = 0;
    for (const p of data.people.filter((x) => x.active && x.role !== 'admin' && x.employeeNo !== OFFICE.ownerEmployeeNo && !x.employeeNo?.startsWith('e2e-') && (!ids || ids.includes(x.id)))) {
      if (data.templateOf(p.id)?.kind === 'deemed') continue;
      const minutes = weekTotalMinutes(daysFor(data, p.id, weekStart, today));
      const level = minutes > limitMin ? 'over' : minutes >= cautionMin ? 'caution' : null;
      if (!level) continue;
      const key = `week52:${level}:${p.id}:${weekStart}`;
      const to = await staffPushFilter(await approverIdsFor(p.id));
      if (to.length === 0) continue;
      const title = level === 'over' ? `${p.name} 님 이번 주 52시간을 넘었습니다` : `${p.name} 님 이번 주 ${hm(minutes)} — 52시간에 가깝습니다`;
      const body = level === 'over'
        ? `${md(weekStart)} 주 합계 ${hm(minutes)} (${hm(minutes - limitMin)} 초과). 근무를 조정해 주세요.`
        : `${md(weekStart)} 주 합계 ${hm(minutes)} · 52시간까지 ${hm(limitMin - minutes)} 남았습니다.`;
      await sendSystem({ dedupeKey: key, title, body, employeeIds: to, related: { type: 'week52', id: p.id, href: '/admin' }, senderId: null, isTest: false });
      if (push && (await firstTime(key))) sent += await sendPush(to, { title, body, url: '/admin', tag: `week52-${p.id}-${weekStart}` });
    }
    return sent;
  } catch (e) {
    console.error(JSON.stringify({ route: 'push.week52', detail: String((e as Error)?.message ?? e).slice(0, 200) }));
    await reportError({ code: 'CRON_FAILED', route: 'push.week52', error: e });
    return 0;
  }
}

/** 승인 · 거절 결과를 알릴 요청 종류 — 표 이름 · 화면에 쓰는 이름 */
export const DECISION_KINDS = {
  leave_requests: '휴가 신청',
  punch_corrections: '출퇴근 정정 요청',
  overtime_requests: '연장근로',
  punch_requests: '출근 · 퇴근 요청',
  work_requests: '외근 · 출장 · 재택 신청',
  shift_requests: '근무일정 요청',
  leave_change_requests: '휴가 취소 · 정정 요청',
} as const;
export type DecisionTable = keyof typeof DECISION_KINDS;
const DECIDED: Record<string, string> = { approved: '승인', rejected: '거절', cancelled: '취소' };
/** 받침이 있으면 「이」, 없으면 「가」 (연장근로가 · 휴가 신청이) */
const iGa = (w: string) => {
  const c = w.charCodeAt(w.length - 1) - 0xac00;
  return c >= 0 && c <= 11171 && c % 28 !== 0 ? '이' : '가';
};

/** 그 요청을 앞 단계에서 확인한 사람들 (first_approvals) */
async function firstApprovers(table: DecisionTable, id: string): Promise<string[]> {
  const { data, error } = await createAdminClient().from('first_approvals').select('approved_by').eq('subject_table', table).eq('subject_id', id);
  if (error) throw new Error(`firstApprovers: ${error.code}`);
  return [...new Set((data ?? []).map((x) => x.approved_by as string))];
}

/** 거절을 앞 단계 확인자에게 — 사내 소식 글 + 폰 알림 (2026-12-20 의뢰인: 동시에 바로) */
async function notifyRejectToCheckers(table: DecisionTable, id: string, to: string[], m: { what: string; span: string; who: string; decidedBy: string | null; why: string | null }): Promise<void> {
  if (to.length === 0) return;
  const title = `${m.who}님의 ${m.what}${iGa(m.what)} 거절되었습니다`.slice(0, 120);
  const decider = m.decidedBy ? await nameOf(m.decidedBy) : '관리자';
  try {
    await sendSystem({
      dedupeKey: `decided-checkers:${table}:${id}:rejected`, title,
      body: `${m.who}님이 요청한 ${m.what}${m.span ? `(${m.span})` : ''}을 ${decider}님이 거절했습니다.${m.why ? ` 사유: ${m.why.slice(0, 200)}` : ''}`,
      employeeIds: to, related: { type: 'decision', id, href: '/admin/inbox' }, senderId: m.decidedBy, isTest: false,
    });
  } catch (e) {
    console.error(JSON.stringify({ route: 'decision.checkers.board', detail: String((e as Error)?.message ?? e).slice(0, 200) }));
  }
  if (!(await pushOn()) || !(await firstTime(`decided-checkers:${table}:${id}:rejected`))) return;
  await sendPush(to, { title, body: `${m.span ? `${m.span} · ` : ''}${m.why ? `사유: ${m.why.slice(0, 80)}` : `${decider}님이 거절했습니다.`}`, url: '/admin/inbox', tag: `decided-checkers-${table}-${id}` });
}

/**
 * 요청이 승인 · 거절 · 취소되면 요청한 직원 본인에게 (알림-12). 결정 API가 응답을 돌려준 뒤(after) 부른다.
 * 결정 뒤의 상태를 다시 읽어 실제로 바뀐 것만 보낸다(이미 처리된 요청 · 충돌로 그대로인 요청은 보내지 않는다). 같은 결정은 한 번만.
 * 본인이 자기 요청을 처리한 경우(최고관리자)는 보내지 않는다.
 */
export async function notifyDecision(table: DecisionTable, id: string): Promise<void> {
  try {
    const db = createAdminClient();
    const { data: r } = await db.from(table).select('*').eq('id', id).maybeSingle();
    if (!r || !DECIDED[r.status as string]) return;
    const decidedBy = (r.approved_by ?? r.decided_by ?? null) as string | null;
    if (decidedBy && decidedBy === r.employee_id) return;
    const { data: who } = await db.from('profiles').select('name, employee_no').eq('id', r.employee_id).maybeSingle();
    if (who?.employee_no?.startsWith('e2e-')) return;
    const start = (r.work_date ?? r.start_date ?? null) as string | null;
    const end = (r.end_date ?? null) as string | null;
    const span = start ? (end && end !== start ? `${md(start)}~${md(end)}` : md(start)) : '';
    const what = DECISION_KINDS[table];
    const verdict = DECIDED[r.status as string];
    const why = r.status === 'rejected' ? ((await loadRejectReasons([{ table, id }])).get(`${table}:${id}`) ?? null) : null; // 관리자가 적은 거절 사유 (2026-10-21)
    // 2026-12-20 의뢰인(권한-15): 요청한 사람에게는 최종 결과만 — 중간 확인은 알리지 않는다.
    //   거절은 요청한 사람과 앞 단계에서 확인한 사람 모두에게 바로 (예: 팀장 요청 → 사업부장 확인 → 최고관리자 거절이면 팀장 · 사업부장 둘 다)
    const to = decisionAudience(r.status as string, r.employee_id as string, await firstApprovers(table, id), decidedBy);
    await notifyRejectToCheckers(table, id, to.checkers, { what, span, who: (who?.name as string | undefined) ?? '직원', decidedBy, why });
    if (!to.employee) return;

    // 사내게시판 글 (2026-10-23 의뢰인): 「누가 요청한 무엇을 누가 승인했다」가 그 직원에게만 보이게 — 소통 메뉴 · 종 알림 숫자가 오른다. 폰 알림 스위치와 상관없이 만든다
    try {
      const decider = decidedBy ? await nameOf(decidedBy) : '관리자';
      const asker = (who?.name as string | undefined) ?? '직원';
      await sendSystem({
        dedupeKey: `decided:${table}:${id}:${r.status}`,
        title: `${what}${iGa(what)} ${verdict}되었습니다`.slice(0, 120),
        body: `${asker}님이 요청한 ${what}${span ? `(${span})` : ''}을 ${decider}님이 ${verdict}했습니다.${why ? ` 사유: ${why.slice(0, 200)}` : ''}${r.status === 'rejected' ? ' 필요하면 다시 요청해 주세요.' : ''}`,
        employeeIds: [r.employee_id as string],
        related: { type: 'decision', id, href: '/punch/requests?tab=done' },
        senderId: decidedBy,
        isTest: false,
      });
    } catch (e) {
      console.error(JSON.stringify({ route: 'decision.board', detail: String((e as Error)?.message ?? e).slice(0, 200) }));
    }

    if (!(await pushOn())) return;
    if (!(await firstTime(`decided:${table}:${id}:${r.status}`))) return;
    await sendPush([r.employee_id as string], {
      title: `${what}${iGa(what)} ${verdict}되었습니다`,
      body: r.status === 'rejected' ? `${span ? `${span} · ` : ''}${why ? `사유: ${why.slice(0, 80)}` : '자세한 내용은 요청 목록에서 확인해 주세요.'} 필요하면 다시 요청해 주세요.` : `${span ? `${span} · ` : ''}요청 목록에서 확인할 수 있습니다.`,
      url: '/punch/requests?tab=done',
      tag: `decided-${table}-${id}`,
    });
  } catch (e) {
    console.error(JSON.stringify({ route: 'push.decision', detail: String((e as Error)?.message ?? e).slice(0, 200) }));
  }
}

/**
 * 출퇴근 폰 알림 (2026-10-16 의뢰인: 직원 본인 미출근 · 미퇴근 + 관리자 전일 미기록 묶음) — 정기 작업 /api/cron/absent-watch가 부른다.
 * 판정은 관리자 홈 · 「출근/퇴근 누락」 화면과 같은 findMissingPunches(근무 시작 + 30분 출근 없음 / 퇴근 + 2시간 퇴근 없음,
 * 하루 휴가 · 승인된 외근 · 간주 근무 · 입사 전은 빼고). 무엇을 누구에게 보낼지는 lib/punch-alerts.ts planPunchAlerts.
 * 같은 알림은 한 번만(push_sent). 연습 모드에서는 보내지 않는다(연습 기간엔 모두 미출근으로 보여 알림이 쏟아진다).
 */
export async function notifyPunchAlerts(now = new Date()): Promise<{ checked: number; planned: number; sent: number }> {
  if (!(await pushOn()) || OFFICE.practiceMode) return { checked: 0, planned: 0, sent: 0 };
  const today = toKstDate(now);
  const yesterday = addDays(today, -1);
  const data = await loadPeriod(addDays(today, -2), today, false);
  if (!data.rule) return { checked: 0, planned: 0, sent: 0 };
  const dayType = (d: string) => (data.ruleAt(d) ? resolveDayType(d, data.ruleAt(d)!, data.holidays) : 'workday');
  const dayTypes = { [yesterday]: dayType(yesterday), [today]: dayType(today) };
  // 아직 가입하지 않은 직원(비밀번호도 폰 등록도 없음)은 이 앱으로 찍을 수 없으니 뺀다 —
  // 운영 전환 직후 링크를 돌리는 며칠 동안 미가입자 미출근 알림이 쏟아지지 않게 (2026-10-17 운영 전환 준비)
  const db = createAdminClient();
  const [{ data: pw }, { data: keys }] = await Promise.all([
    db.from('profiles').select('id').not('password_set_at', 'is', null),
    db.from('user_passkeys').select('employee_id').is('revoked_at', null),
  ]);
  const joined = new Set([...(pw ?? []).map((x) => x.id), ...(keys ?? []).map((x) => x.employee_id)]);
  // 이미 출근 · 퇴근 요청을 보내고 승인을 기다리는 사람은 「기록 없음」 알림에서 뺀다 (2026-10-23)
  const { data: waiting } = await db.from('punch_requests').select('employee_id, kind, work_date').eq('status', 'pending').eq('is_test', OFFICE.practiceMode).gte('work_date', addDays(today, -2));
  const waits = new Set((waiting ?? []).map((w) => `${w.employee_id}|${w.kind}|${w.work_date}`));
  const people: PersonMisses[] = [];
  // 최고관리자(관리자 전원, 권한-10) · 시스템관리자 · 간주근무자는 출퇴근 기록이 없어도 알림을 보내지 않는다 (2026-10-19 의뢰인)
  for (const p of data.people.filter((x) => x.active && joined.has(x.id) && !x.employeeNo?.startsWith('e2e-') && x.employeeNo !== OFFICE.ownerEmployeeNo && x.role !== 'admin')) {
    if (data.templateOf(p.id)?.kind === 'deemed') continue;
    const rule = data.ruleFor(p.id, today) ?? data.rule;
    const misses = findMissingPunches({
      employeeId: p.id, events: data.events.filter((e) => e.employeeId === p.id),
      approvedCorrections: data.corrections.filter((c) => c.status === 'approved'),
      pendingCorrections: data.corrections.filter((c) => c.status === 'pending'),
      rule, dayTypes, now,
      outGraceHours: OFFICE.missingOutGraceHours, inGraceMin: OFFICE.missingInGraceMin, joinedOn: p.startsOn,
      fullLeaveDates: new Set([...fullLeaveSet(leaveDaysFor(data, p.id)), ...workDaysFor(data, p.id).keys()]),
      lookbackDays: 2, includeToday: true,
    });
    // 그날 일정이 간주 근무인 날도 뺀다
    people.push({ id: p.id, name: p.name, startTime: rule.startTime.slice(0, 5), endTime: rule.endTime.slice(0, 5), misses: misses.filter((m) => !data.planFor(p.id, m.workDate).deemed && !waits.has(`${p.id}|${m.kind}|${m.workDate}`)) });
  }
  const approvers = new Map<string, string[]>();
  // 받을 관리자는 알림-9 규칙으로 거른다 (지정 최고관리자 항상 · 대표자 안 받음 · 나머지는 켠 사람만, 2026-10-21)
  for (const p of people.filter((x) => x.misses.length > 0)) approvers.set(p.id, await staffPushFilter(await approverIdsFor(p.id)));
  const [hour, minute] = toKstTime(now).slice(0, 5).split(':').map(Number);
  const plan = planPunchAlerts({ people, today, yesterday, hour, minute: hour * 60 + minute, approversOf: (id) => approvers.get(id) ?? [] });
  let sent = 0;
  for (const a of plan) {
    if (a.members && a.build) {
      // 묶음(오늘 미출근): 이미 알린 사람은 빼고, 새로 생긴 사람만 한 통으로
      const fresh: string[] = [];
      for (const m of a.members) if (await firstTime(m.key)) fresh.push(m.name);
      if (fresh.length > 0) sent += await sendPush(a.to, a.build(fresh));
      continue;
    }
    if (!(await firstTime(a.key))) continue;
    sent += await sendPush(a.to, a.payload);
  }
  // 30일 지난 「보냄」 표시는 지운다
  await db.from('push_sent').delete().lt('sent_at', new Date(now.getTime() - 30 * 86_400_000).toISOString());
  return { checked: people.length, planned: plan.length, sent };
}

/**
 * 매주 월요일 아침 — 아직 처리하지 않은 요청을 승인할 관리자에게 한 번 더 알린다 (2026-10-19 의뢰인: 알림을 받아도 잊을 수 있다).
 * 관리자마다 한 통: 「처리하지 않은 요청 5건」 · 「휴가 2 · 정정 1 · 연장근로 2 — 가장 오래된 것 9일 전」. 정기 작업 /api/cron/weekly-pending이 부른다.
 */
export async function notifyWeeklyPending(now = new Date()): Promise<{ approvers: number; sent: number }> {
  if (!(await pushOn()) || OFFICE.practiceMode) return { approvers: 0, sent: 0 };
  const db = createAdminClient();
  const hidden = new Set(await hiddenTestIds());
  const KINDS = [
    { table: 'leave_requests', label: '휴가' },
    { table: 'punch_corrections', label: '정정' },
    { table: 'overtime_requests', label: '연장근로' },
    { table: 'punch_requests', label: '출퇴근 요청' },
    { table: 'work_requests', label: '외근 · 출장' },
    { table: 'shift_requests', label: '일정' },
    { table: 'leave_change_requests', label: '휴가 취소 · 정정' },
  ] as const;
  const rows = await Promise.all(KINDS.map(async (k) => {
    const { data, error } = await db.from(k.table).select('employee_id, created_at').eq('is_test', false).eq('status', 'pending');
    if (error) throw new Error(`weeklyPending.${k.table}: ${error.code}`);
    return (data ?? []).filter((r) => !hidden.has(r.employee_id as string)).map((r) => ({ label: k.label, employeeId: r.employee_id as string, at: r.created_at as string }));
  }));
  const items = rows.flat();
  const approvers = new Map<string, string[]>();
  for (const id of new Set(items.map((x) => x.employeeId))) approvers.set(id, await staffPushFilter(await approverIdsFor(id))); // 알림-9
  const per = new Map<string, { byKind: Map<string, number>; oldest: string }>();
  for (const it of items) {
    for (const a of approvers.get(it.employeeId) ?? []) {
      const p = per.get(a) ?? { byKind: new Map(), oldest: it.at };
      p.byKind.set(it.label, (p.byKind.get(it.label) ?? 0) + 1);
      if (it.at < p.oldest) p.oldest = it.at;
      per.set(a, p);
    }
  }
  const today = toKstDate(now);
  let sent = 0;
  for (const [a, p] of per) {
    if (!(await firstTime(`weekly:${a}:${today}`))) continue;
    const total = [...p.byKind.values()].reduce((x, y) => x + y, 0);
    const days = Math.max(0, Math.floor((now.getTime() - Date.parse(p.oldest)) / 86_400_000));
    const kinds = KINDS.map((k) => k.label).filter((l) => p.byKind.has(l)).map((l) => `${l} ${p.byKind.get(l)}`).join(' · ');
    sent += await sendPush([a], {
      title: `처리하지 않은 요청 ${total}건이 남아 있습니다`,
      body: `${kinds}${days > 0 ? ` — 가장 오래된 것 ${days}일 전` : ''}`,
      url: '/admin/inbox',
      tag: `weekly-pending-${today}`,
    });
  }
  return { approvers: per.size, sent };
}

/**
 * 공지 · 사내게시판 새 글 — 받는 직원 본인에게 제목만 (2026-10-21 의뢰인: 「글 제목 정도만 보여주면 된다」).
 * 본인에게 가는 알림이라 알림-9(최고관리자 거르기)는 타지 않는다. 글쓴이 · 시스템관리자 · 검사 계정(e2e-)은 받지 않는다. 같은 글은 한 번만.
 */
async function pushNewPost(key: string, ids: string[], senderId: string | null, payload: { title: string; url: string; tag: string }): Promise<void> {
  const uniq = [...new Set(ids)].filter((id) => id !== senderId);
  if (uniq.length === 0) return;
  const { data } = await createAdminClient().from('profiles').select('id, active, employee_no').in('id', uniq);
  const to = (data ?? []).filter((p) => p.active && !p.employee_no?.startsWith('e2e-') && p.employee_no !== OFFICE.ownerEmployeeNo).map((p) => p.id as string);
  if (to.length === 0 || !(await firstTime(key))) return;
  await sendPush(to, { title: payload.title, body: '', url: payload.url, tag: payload.tag });
}

/**
 * 급여 명세서를 공개했을 때 — 공개된 직원 본인에게만, 누르면 「내 급여 조회」로 (2026-10-24 의뢰인).
 * 금액은 알림에 담지 않는다(잠금 화면에 보이지 않게). 같은 대장 · 같은 직원은 한 번만 — 회수 뒤 다시 공개해도 또 보내지 않는다.
 * 공개 API가 응답을 돌려준 뒤(after) 부른다.
 */
export async function notifyPayslipPublished(runId: string, month: string, kind: string, employeeIds: string[]): Promise<void> {
  try {
    if (!(await pushOn()) || employeeIds.length === 0) return;
    // 본인 명세서라 알림-9(최고관리자 거르기)는 타지 않는다 — 최고관리자도 받고, 대표자(admin_level ceo)만 뺀다 (2026-10-24 의뢰인)
    const { data } = await createAdminClient().from('profiles').select('id, active, employee_no, admin_level').in('id', employeeIds);
    const to = (data ?? []).filter((p) => p.active && !p.employee_no?.startsWith('e2e-') && p.admin_level !== 'ceo').map((p) => p.id as string);
    const label = kind === 'BONUS' ? '상여 명세서' : '급여 명세서';
    for (const id of to) {
      if (!(await firstTime(`payslip:${runId}:${id}`))) continue;
      await sendPush([id], { title: `${Number(month.slice(5, 7))}월 ${label}가 도착했습니다`, body: '내 급여 조회에서 확인해 주세요.', url: `/punch/payslips?m=${month}`, tag: `payslip-${runId}` });
    }
  } catch (e) {
    console.error(JSON.stringify({ route: 'push.payslip', detail: String((e as Error)?.message ?? e).slice(0, 200) }));
  }
}

/** 공지를 게시했을 때. 게시 시작이 앞날이면 지금은 보내지 않는다 — 시작하는 날 아침 정기 작업이 notifyStartedNotices로 보낸다 */
export async function notifyNoticePublished(id: string, now = new Date()): Promise<void> {
  try {
    if (!(await pushOn())) return;
    const db = createAdminClient();
    const { data: n } = await db.from('notices').select('id, title, status, audience, starts_at, ends_at, created_by').eq('id', id).maybeSingle();
    if (!n || n.status !== 'published' || new Date(n.starts_at as string) > now || (n.ends_at && new Date(n.ends_at as string) <= now)) return;
    const { data: who } = await db.from('profiles').select('employee_no').eq('id', n.created_by as string).maybeSingle();
    if (who?.employee_no?.startsWith('e2e-')) return; // 검사 계정이 만든 공지는 실제 직원 폰으로 보내지 않는다
    let ids: string[];
    if (n.audience === 'all') ids = ((await db.from('profiles').select('id').eq('active', true)).data ?? []).map((p) => p.id as string);
    else ids = ((await db.from('notice_targets').select('employee_id').eq('notice_id', id)).data ?? []).map((t) => t.employee_id as string);
    await pushNewPost(`notice:${id}`, ids, n.created_by as string, { title: `[공지] ${String(n.title).slice(0, 80)}`, url: `/punch/notices?open=${id}`, tag: `notice-${id}` });
  } catch (e) {
    console.error(JSON.stringify({ route: 'push.notice', detail: String((e as Error)?.message ?? e).slice(0, 200) }));
  }
}

/** 게시 시작일을 앞날로 잡아 둔 공지 — 시작한 뒤 처음 도는 정기 작업(아침 absent-watch)이 보낸다. 사흘 안에 시작한 것만 */
export async function notifyStartedNotices(now = new Date()): Promise<void> {
  const { data } = await createAdminClient().from('notices').select('id').eq('status', 'published').lte('starts_at', now.toISOString()).gte('starts_at', new Date(now.getTime() - 3 * 86400000).toISOString());
  for (const n of data ?? []) await notifyNoticePublished(n.id as string, now);
}

/** 사내게시판에 관리자가 글을 올렸을 때 — 받는 사람으로 정해진 직원에게 */
export async function notifyBoardPost(id: string): Promise<void> {
  try {
    if (!(await pushOn())) return;
    const db = createAdminClient();
    const { data: m } = await db.from('work_messages').select('id, kind, title, sender_id, is_test').eq('id', id).maybeSingle();
    if (!m || m.kind !== 'notice' || m.is_test) return;
    const { data: rs } = await db.from('work_message_recipients').select('employee_id').eq('message_id', id);
    await pushNewPost(`board:${id}`, (rs ?? []).map((r) => r.employee_id as string), m.sender_id as string | null, { title: `[전달] ${String(m.title).slice(0, 80)}`, url: `/punch/messages/${id}`, tag: `board-${id}` });
  } catch (e) {
    console.error(JSON.stringify({ route: 'push.board', detail: String((e as Error)?.message ?? e).slice(0, 200) }));
  }
}

// ── 문의하기 (2026-10-26 의뢰인: 알림은 앱 푸시로 — DB 묶음 37) ──
/** 새 문의 → 받는 쪽. 직원이 보낸 것은 최고관리자들(알림-9 규칙으로 거른다). 관리자가 보낸 것은 시스템관리자 — 받는 사람이 한 명뿐이라 알림 설정과 상관없이 보낸다(놓치면 아무도 모른다. 본인이 보낸 것도 간다) */
export async function notifyInquiry(id: string): Promise<void> {
  if (!(await pushOn())) return;
  const db = createAdminClient();
  const { data: q } = await db.from('inquiries').select('employee_id, to_role, title').eq('id', id).maybeSingle();
  if (!q) return;
  const { data: sender } = await db.from('profiles').select('employee_no').eq('id', q.employee_id).maybeSingle();
  if (sender?.employee_no?.startsWith('e2e-')) return; // 검사 계정의 문의는 보내지 않는다
  const { data: admins } = await db.from('profiles').select('id, employee_no').eq('role', 'admin').eq('active', true);
  const payload = { title: `${await nameOf(q.employee_id)} 님이 문의했습니다`, body: String(q.title).slice(0, 70), url: '/admin/inquiry?t=received', tag: `inquiry-${id}` };
  if (q.to_role === 'SYSTEM') await sendPush((admins ?? []).filter((a) => a.employee_no === SYSTEM_ADMIN_NO).map((a) => a.id as string), payload);
  else await sendStaffPush((admins ?? []).filter((a) => a.id !== q.employee_id).map((a) => a.id as string), payload);
}

/** 답변 → 보낸 사람 본인에게 (본인 알림이라 알림-9 규칙을 거치지 않는다) */
export async function notifyInquiryAnswer(id: string): Promise<void> {
  if (!(await pushOn())) return;
  const db = createAdminClient();
  const { data: q } = await db.from('inquiries').select('employee_id, title').eq('id', id).maybeSingle();
  if (!q) return;
  const { data: p } = await db.from('profiles').select('role').eq('id', q.employee_id).maybeSingle();
  await sendPush([q.employee_id as string], { title: '문의에 답변이 왔습니다', body: String(q.title).slice(0, 70), url: p?.role === 'admin' ? '/admin/inquiry' : '/punch/inquiry', tag: `inquiry-answer-${id}` });
}

/**
 * 근로계약 갱신 필요 (2026-11-04 의뢰인: 「재계약이 필요하면 최고관리자에게 누구누구가 갱신이 필요한지 앱 푸시 · 요청사항 알림으로」).
 * 사원별 급여의 「계약 만료일」이 30일 안이거나 지난 재직자. 받는 사람 = 최고관리자(대표자 · 시스템관리자 제외).
 * 사람 · 만료일 · 단계(만료 예정 · 만료)마다 한 번만 — 새로 걸린 사람이 있을 때 그날 걸린 전원을 한 통으로 보낸다. 연습 모드에서는 보내지 않는다.
 */
export async function notifyContractRenewal(now = new Date()): Promise<number> {
  try {
    if (OFFICE.practiceMode) return 0;
    const today = toKstDate(now);
    const db = createAdminClient();
    const { data: terms } = await db.from('payroll_contract_terms').select('employee_id, ends_on').eq('active', true).lte('ends_on', addDays(today, 30));
    if (!terms?.length) return 0;
    const { data: ppl } = await db.from('profiles').select('id, name, active').in('id', terms.map((x) => x.employee_id as string));
    const nameOf = new Map((ppl ?? []).filter((p) => p.active).map((p) => [p.id as string, p.name as string]));
    const due = terms.filter((x) => nameOf.has(x.employee_id as string)).map((x) => ({ id: x.employee_id as string, name: nameOf.get(x.employee_id as string)!, ends: x.ends_on as string, over: (x.ends_on as string) < today })).sort((a, b) => a.ends.localeCompare(b.ends));
    if (!due.length) return 0;
    const { data: admins } = await db.from('profiles').select('id, admin_level, employee_no').eq('role', 'admin').eq('active', true);
    const to = await staffPushFilter((admins ?? []).filter((a) => a.admin_level !== 'ceo' && a.employee_no !== SYSTEM_ADMIN_NO && !String(a.employee_no ?? '').startsWith('e2e-')).map((a) => a.id as string));
    if (!to.length) return 0;
    let fresh = 0;
    for (const d of due) if (await firstTime(`contract:${d.over ? 'over' : 'soon'}:${d.id}:${d.ends}`)) fresh++;
    if (!fresh) return 0;
    const list = due.map((d) => `${d.name}(${md(d.ends)} ${d.over ? '만료' : '만료 예정'})`).join(', ');
    const title = `근로계약서 갱신이 필요합니다 — ${due.length}명`;
    const body = `${list}. 사원별 급여에서 새 계약을 넣어 주세요.`;
    await sendSystem({ dedupeKey: `contract:${today}`, title, body, employeeIds: to, related: { type: 'contract', id: due[0].id, href: '/admin/payroll/staff' }, senderId: null, isTest: false });
    return (await pushOn()) ? await sendPush(to, { title, body, url: '/admin/payroll/staff', tag: `contract-${today}` }) : 0;
  } catch (e) {
    console.error(JSON.stringify({ route: 'push.contract', detail: String((e as Error)?.message ?? e).slice(0, 200) }));
    await reportError({ code: 'CRON_FAILED', route: 'push.contract', error: e });
    return 0;
  }
}

/**
 * 공식자료 정기 수집 결과 알림 (2026-11-16 의뢰인: 정부 사이트가 바뀌어 못 받아도 아무도 몰랐다 · 새 값이 들어와도 승인할 사람이 몰랐다).
 * 못 받은 출처가 있거나 「검토 대기」에 새 후보가 생겼을 때만 최고관리자에게(대표자 · 시스템관리자 제외, 알림-9) 앱 알림 + 폰 알림. 「지금 업데이트」는 화면에 바로 보이므로 부르지 않는다.
 */
export async function notifyReferenceRun(runId: string, results: { source: string; ok: boolean; staged?: number }[]): Promise<number> {
  try {
    if (OFFICE.practiceMode) return 0;
    const failed = results.filter((r) => !r.ok);
    const staged = results.filter((r) => r.ok && (r.staged ?? 0) > 0);
    if (!failed.length && !staged.length) return 0;
    if (!(await firstTime(`refresh:${runId}`))) return 0;
    const db = createAdminClient();
    const { data: admins } = await db.from('profiles').select('id, admin_level, employee_no').eq('role', 'admin').eq('active', true);
    const to = await staffPushFilter((admins ?? []).filter((a) => a.admin_level !== 'ceo' && a.employee_no !== SYSTEM_ADMIN_NO && !String(a.employee_no ?? '').startsWith('e2e-')).map((a) => a.id as string));
    if (!to.length) return 0;
    const t = await getTranslations({ locale: 'ko', namespace: 'admin.paySettings.refresh' });
    const names = (rs: { source: string }[]) => rs.map((r) => (t.has(`source.${r.source}`) ? t(`source.${r.source}`) : r.source)).join(', ');
    // 세액표 출처만 걸리면 간이세액표 탭으로, 아니면 사회보험 요율표 탭으로 — 실패가 있으면 「이력」, 새 후보만이면 「검토 대기」
    const tax = [...failed, ...staged].every((r) => r.source === 'tax' || r.source === 'tax_amendment');
    const url = `/admin/settings?tab=pay&section=${tax ? 'income-tax' : 'insurance-rates'}&v=${failed.length ? 'history' : 'pending'}`;
    const title = failed.length ? t('alert.failTitle', { n: failed.length }) : t('alert.newTitle', { n: staged.reduce((a, r) => a + (r.staged ?? 0), 0) });
    const body = [failed.length ? t('alert.failBody', { list: names(failed) }) : '', staged.length ? t('alert.newBody', { list: names(staged) }) : ''].filter(Boolean).join(' ');
    await sendSystem({ dedupeKey: `refresh:${runId}`, title, body, employeeIds: to, related: { type: 'reference', id: runId, href: url }, senderId: null, isTest: false });
    return (await pushOn()) ? await sendPush(to, { title, body, url, tag: `refresh-${runId}` }) : 0;
  } catch (e) {
    console.error(JSON.stringify({ route: 'push.reference', detail: String((e as Error)?.message ?? e).slice(0, 200) }));
    await reportError({ code: 'CRON_FAILED', route: 'push.reference', error: e });
    return 0;
  }
}
