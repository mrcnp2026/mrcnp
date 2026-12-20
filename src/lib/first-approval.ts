// 단계 승인 (결정 사항 권한-14, 2026-12-06 의뢰인 — 권한-13 「지점관리자 1차 · 최고관리자 최종」을 바꿈). 서버 전용.
//   직원 요청(휴가 · 정정 · 출퇴근 · 외근 · 일정 · 연장 · 휴가 변경)은 맡은 사람이 있는 단계만 차례로:
//   ① 팀장 「승인」 → 1단계 확인만 남김(first_approvals step 1) → 사업부장에게 알림
//   ② 사업부장 「승인」 → 2단계 확인(step 2) → 최고관리자에게 알림
//   ③ 최고관리자 승인 · 거절 → 지금까지와 같은 결정 함수로 DB에 반영(최종).
//   어느 단계든 「거절」은 그것으로 끝(최종 거절). 위 단계는 아래 단계를 건너뛰고 바로 처리할 수 있다.
//   한 단계에서 오래 확인하지 않으면 매일 아침 바로 위 단계에게 지연 알림(cron/first-approval-delay) — 받기는 사람마다 끌 수 있다.
import 'server-only';
import { ApiError } from '@/lib/api';
import type { Me } from '@/lib/auth';
import { OFFICE } from '@/config/office';
import { firstTime, sendStaffPush } from '@/lib/push';
import { switchOn, type SwitchKey } from '@/lib/switches';
import { nextAfter, waitingStep } from '@/lib/manager-rules';
import { approvalSteps, topApproversFor } from '@/lib/scope';
import { stepOf } from '@/lib/staff-rules';
import { delayAlertOn } from '@/lib/push-recipients';
import { createAdminClient } from '@/lib/supabase/admin';

export const FIRST_TABLES = ['overtime_requests', 'punch_corrections', 'leave_requests', 'work_requests', 'punch_requests', 'shift_requests', 'leave_change_requests'] as const;
export type FirstTable = (typeof FIRST_TABLES)[number];
// 폰 알림 글 (다른 관리자 알림과 같이 한국어 고정 — push-events)
const KIND: Record<FirstTable, string> = {
  overtime_requests: '연장근로', punch_corrections: '출퇴근 정정', leave_requests: '휴가', work_requests: '외근 · 출장 · 재택',
  punch_requests: '출퇴근 요청', shift_requests: '근무일정 요청', leave_change_requests: '휴가 변경 · 취소',
};
/** 그 요청이 최고관리자까지 가는지 정하는 통합설정 스위치 (권한-15) */
const TOP_SWITCH: Record<FirstTable, SwitchKey> = {
  shift_requests: 'approval.top.shift', punch_corrections: 'approval.top.correction', punch_requests: 'approval.top.punch', work_requests: 'approval.top.work',
  leave_requests: 'approval.top.leave', leave_change_requests: 'approval.top.leaveDelete', overtime_requests: 'approval.top.overtime',
};
/** 한 단계에서 이만큼 확인하지 않으면 바로 위 단계에게 알린다 */
export const FIRST_DELAY_HOURS = 24;

const nameOf = async (id: string) => ((await createAdminClient().from('profiles').select('name').eq('id', id).maybeSingle()).data?.name as string | undefined) ?? '';

/** 그 요청들의 단계 확인 — id → 가장 높은 단계와 그 확인(누가 · 언제) */
export async function loadFirstApprovals(table: FirstTable, ids: string[]): Promise<Map<string, { step: 1 | 2; by: string; at: string }>> {
  const out = new Map<string, { step: 1 | 2; by: string; at: string }>();
  if (ids.length === 0) return out;
  for (let i = 0; i < ids.length; i += 300) {
    const { data, error } = await createAdminClient().from('first_approvals').select('subject_id, step, approved_by, created_at').eq('subject_table', table).in('subject_id', ids.slice(i, i + 300));
    if (error) throw new Error(`loadFirstApprovals: ${error.code}`);
    for (const r of data ?? []) {
      const id = r.subject_id as string;
      const step = (r.step as number) === 2 ? 2 : 1;
      if ((out.get(id)?.step ?? 0) < step) out.set(id, { step, by: r.approved_by as string, at: r.created_at as string });
    }
  }
  return out;
}

const WHO: Record<1 | 2, string> = { 1: '팀장', 2: '사업부장' };

/**
 * 결정 API 맨 앞에서 부른다. 팀장 · 사업부장의 「승인」이면 그 단계 확인만 남기고 결과를 돌려준다(호출한 쪽은 그대로 돌려주고 끝).
 * 그 밖(최고관리자 · 팀장 · 사업부장의 거절)은 null — 원래 결정을 이어서 한다.
 * 이 단계 또는 위 단계가 이미 확인한 요청은 팀장 · 사업부장이 승인도 거절도 하지 않는다(already) — 위 단계 차례다.
 */
export async function firstGate(me: Me, table: FirstTable, id: string, employeeId: string, decision: string): Promise<{ result: 'first_ok' | 'already' } | null> {
  if (me.role !== 'manager') return null;
  const step = stepOf(me.managerLevel);
  const db = createAdminClient();
  const { data: cur } = await db.from(table).select('status').eq('id', id).maybeSingle();
  if (!cur || cur.status !== 'pending') return { result: 'already' }; // 그사이 위 단계가 처리했다
  if (((await loadFirstApprovals(table, [id])).get(id)?.step ?? 0) >= step) return { result: 'already' }; // 이 단계 또는 위 단계가 먼저 확인했다
  if (decision !== 'approved') return null; // 거절은 그것으로 끝 — 원래 결정으로
  if (step === 2 && !(await switchOn(TOP_SWITCH[table]))) return null; // 권한-15: 최고관리자까지 안 가는 요청은 사업부장 승인이 최종 — 원래 결정으로
  const { error } = await db.from('first_approvals').insert({ subject_table: table, subject_id: id, step, employee_id: employeeId, approved_by: me.id, is_test: OFFICE.practiceMode });
  if (error?.code === '23505') return { result: 'already' }; // 같은 단계의 다른 사람이 먼저 확인했다
  if (error) throw new ApiError(500, 'internal');
  // 다음 단계에게 — 사업부장(있으면), 없으면 최고관리자(켜 둔 사람만, 알림-9 — sendStaffPush가 거른다)
  const next = nextAfter(await approvalSteps(employeeId), step);
  const [who, mgr] = await Promise.all([nameOf(employeeId), nameOf(me.id)]);
  const body = next ? `${mgr} ${WHO[step]}이 확인했습니다. ${WHO[next.step]} 확인을 기다립니다.` : `${mgr} ${WHO[step]}이 확인했습니다. 최종 승인해 주세요.`;
  await sendStaffPush(next ? next.ids : await topApproversFor(employeeId), { title: `[${WHO[step]} 확인 완료] ${who} ${KIND[table]}`, body, url: '/admin/inbox', tag: `first-${table}-${id}` }).catch(() => 0);
  return { result: 'first_ok' };
}

/** 새 요청 알림을 받을 사람 — 첫 확인 단계의 사람(팀장, 없으면 사업부장), 단계가 없으면 최고관리자 */
export async function newRequestRecipients(employeeId: string): Promise<{ ids: string[]; staged: boolean }> {
  const [first] = await approvalSteps(employeeId);
  if (first) return { ids: first.ids, staged: true };
  return { ids: await topApproversFor(employeeId), staged: false };
}

/**
 * 지연 알림 (매일 아침) — 한 단계에서 FIRST_DELAY_HOURS 넘게 확인하지 않은 대기 요청을 바로 위 단계에게(팀장 → 사업부장 → 최고관리자).
 * 기다린 시간은 요청한 때(첫 단계) 또는 앞 단계가 확인한 때부터. 같은 요청 · 같은 단계는 한 번만. 받기를 끈 사람은 뺀다
 */
export async function notifyFirstDelays(now = new Date()): Promise<number> {
  const db = createAdminClient();
  const limit = now.getTime() - FIRST_DELAY_HOURS * 3600_000;
  const late: { table: FirstTable; id: string; employeeId: string; at: string; wait: 1 | 2; to: string[] }[] = [];
  for (const table of FIRST_TABLES) {
    const { data } = await db.from(table).select('id, employee_id, created_at').eq('status', 'pending').eq('is_test', OFFICE.practiceMode).lt('created_at', new Date(limit).toISOString());
    const rows = (data ?? []) as { id: string; employee_id: string; created_at: string }[];
    const done = await loadFirstApprovals(table, rows.map((r) => r.id));
    for (const r of rows) {
      const steps = await approvalSteps(r.employee_id);
      const d = done.get(r.id);
      const wait = waitingStep(steps, d?.step ?? 0);
      if (wait === 'top') continue; // 최고관리자 차례 — 위 단계가 없다
      const since = d?.at ?? r.created_at;
      if (Date.parse(since) > limit) continue;
      const next = nextAfter(steps, wait);
      late.push({ table, id: r.id, employeeId: r.employee_id, at: since, wait, to: next ? next.ids : await topApproversFor(r.employee_id) });
    }
  }
  const groups = new Map<string, typeof late>();
  for (const x of late) groups.set(`${x.employeeId}|${x.wait}`, [...(groups.get(`${x.employeeId}|${x.wait}`) ?? []), x]);
  let sent = 0;
  for (const items of groups.values()) {
    const fresh: typeof items = [];
    for (const x of items) if (await firstTime(`first-delay:${x.table}:${x.id}:${x.wait}`)) fresh.push(x);
    if (!fresh.length) continue;
    const { employeeId, wait, to } = fresh[0];
    const ids = await delayAlertOn(to);
    if (!ids.length) continue;
    const who = await nameOf(employeeId);
    const days = Math.max(1, Math.floor((now.getTime() - Math.min(...fresh.map((x) => Date.parse(x.at)))) / 86_400_000));
    const kinds = [...new Set(fresh.map((x) => KIND[x.table]))].join(' · ');
    sent += await sendStaffPush(ids, { title: `[${WHO[wait]} 확인 지연] ${who} ${kinds}`, body: `${fresh.length}건이 ${days}일째 ${WHO[wait]} 확인을 기다리고 있습니다. 바로 처리할 수 있습니다.`, url: '/admin/inbox', tag: `first-delay-${employeeId}-${wait}` }).catch(() => 0);
  }
  return sent;
}
