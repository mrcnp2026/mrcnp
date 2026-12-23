// 직원 상세 (2026-10-05 의뢰인: 샤플 대조) — 한 사람에 관한 일을 한 화면에서: 소속·연락처, 로그인(가입 여부), 기록 바로가기, 정보 수정.
// 지우는 버튼은 없다 (4-6). 퇴사·권한·로그인 초기화는 아래 「관리」 묶음에서 사유와 함께 한다.
import { CalendarDays, ChevronDown, ChevronLeft, ChevronRight, Clock, Download, FileText, IdCard, KeyRound, Smartphone } from 'lucide-react';
import { NOT_SYSTEM_ADMIN } from '@/lib/system-admin';
import { getFormatter, getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { DetailBar } from '@/components/detail';
import { Card, CardTitle, Chip, PageShell } from '@/components/ui';
import { CountUp } from '@/components/CountUp';
import { entriesFor, ledgerBalance, minutesToDays } from '@/lib/leave-ledger';
import { loadEntries, loadLots } from '@/lib/leave-ledger-data';
import { getMe } from '@/lib/auth';
import { consentAt } from '@/lib/consent';
import { groupPath, orgOptions, scopeOptions } from '@/lib/org';
import { loadOrgGroups } from '@/lib/org-data';
import { loadManagedGroups } from '@/lib/scope';
import { resignChecklist } from '@/lib/staff-data';
import { createAdminClient } from '@/lib/supabase/admin';
import { toKstDate } from '@/lib/time';
import { addDays } from '@/lib/calendar';
import { loadShiftTemplates } from '@/lib/shift-data';
import { hhmm } from '@/lib/shifts';
import { NewInviteButton } from '../NewInviteButton';
import { ManageAction } from './ManageAction';
import { RoleRequestCard } from './RoleRequestCard';
import { loadJobs } from '@/lib/job-data';
import { gradeOf, MAX_TOP, SHOWN_GRADES } from '@/lib/staff-rules';
import { GradeForm, type GradeKey } from './GradeForm';
import { Pager, pageOf } from '@/components/Pager';
import { loadMySlips } from '@/lib/payroll/publish-data';
import { OFFICE } from '@/config/office';
import { ProfileSection } from './ProfileSection';
import { BreakDefault, type EveningBreak } from './BreakDefault';
import { loadActiveRule } from '@/lib/attendance-data';
import { StaffNotes } from './StaffNotes';
import { StaffPhoto } from './StaffPhoto';
import { photoUrls } from '@/lib/org-data';
import { loadStaffNotes } from '@/lib/staff-notes';
import { StaffDetailsForm } from '@/components/StaffDetailsForm';
import { daysToStayEnd } from '@/lib/foreign-rules';
import { loadForeignInfo, loadStaffDetails } from '@/lib/staff-details';
import { Suspense } from 'react';
import { loadHrLogFor } from '@/lib/hr-log';
import { InsightContract, InsightWork, InsightWorkSkeleton, PaySummary, type ContractPoint } from './Insight';
import { Pane } from './Pane';
import { InsightTimeline, type TimelineFilter, type TimelineItem } from './Timeline';
import { loadNewStaffPayDefaults } from '@/lib/payroll/data';
import { loadSettlements } from '@/lib/payroll/year-end-data';

export default async function MemberDetailPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ sp?: string; edit?: string; tab?: string; f?: string }> }) {
  const t = await getTranslations('admin.members');
  const td = await getTranslations('details');
  const tc = await getTranslations('common');
  const tm = await getTranslations('admin.manage');
  const f = await getFormatter();
  const me = (await getMe())!;
  const { id } = await params;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) notFound();
  const today = toKstDate(new Date());
  const seePay = me.canViewPayroll;
  // 급(상)여 명세서 (2026-10-19 의뢰인: 직원 화면에서 최근 6개월, 넘으면 쪽 넘김) — 그 직원이 「내 급여」에서 보는 공개된 명세서 그대로. 급여를 볼 수 있는 관리자만
  const { sp: slipSp, edit, tab: tabRaw, f: fRaw } = await searchParams;
  // 이력 거르기 (인사이트 탭). 예전 「인사 기록」 탭 주소(?tab=notes)는 이력의 「기록」으로 (2026-12-23 의뢰인: 두 곳을 하나로)
  const tlFilter: TimelineFilter = fRaw === 'pay' || fRaw === 'hr' || fRaw === 'note' ? fRaw : tabRaw === 'notes' ? 'note' : 'all';
  // 탭 (2026-12-23 의뢰인: 한 화면에 다 보여주지 말 것) — 휴게 고치기 링크는 관리, 명세서 쪽 넘김은 급여 탭으로
  const tabs = (['insight', 'info', 'pay', 'manage'] as const).filter((k) => k !== 'pay' || seePay);
  type Tab = (typeof tabs)[number];
  const tab: Tab = edit === 'break' ? 'manage' : (tabs as readonly string[]).includes(tabRaw ?? '') ? (tabRaw as Tab) : slipSp ? 'pay' : 'insight';
  const insight = tab === 'insight';
  const db = createAdminClient();
  const [{ data: p }, { data: keys }, groups] = await Promise.all([
    db.from('profiles').select('id, name, employee_no, role, active, joined_on, locale, can_view_payroll, group_id, phone, email, job_title, password_set_at, shift_template_id, job_id, admin_level, manager_level').eq('id', id).maybeSingle(),
    db.from('user_passkeys').select('id, device_label, created_at, last_used_at').eq('employee_id', id).is('revoked_at', null),
    loadOrgGroups(),
  ]);
  if (!p) notFound();
  // ★ 서로 기다릴 필요 없는 읽기는 한 번에 시작한다 (2026-12-23 의뢰인: 「너무 늦게 작동」 — 30여 개를 하나씩 기다려 첫 화면이 2.5초).
  //   탭마다 필요한 것만 읽는다: 명세서 · 연말정산은 급여 탭, 이력 · 계약 · 연차는 인사이트 탭.
  const self = me.id === p.id;
  const [usualHours, [details, foreign], { data: taxNow }, evening, { data: breakNow }, managed, jobsAll, { data: contract }, slips, { data: sib }, { data: allContracts }, receiptsAll, monthlyHoursRaw, hrAll, notes, { data: moves }, agreedAt, todo, [lots, ledgerAll], { data: tops }, { data: pendingRole }] = await Promise.all([
    // 평소 근무시간 — 최근 5주 일정에서 가장 많은 시작–끝, 일정이 없으면 근무 틀 (2026-11-03 의뢰인: 이름 옆에 몇 시부터 몇 시 근무자인지)
    (async () => {
    const { data: rows } = await db.from('shifts').select('start_time, end_time, kind').eq('employee_id', p.id).eq('active', true).gte('work_date', addDays(toKstDate(new Date()), -35)).lte('work_date', toKstDate(new Date()));
    const count = new Map<string, number>();
    for (const r of rows ?? []) if (r.kind === 'normal' || r.kind === 'extra') { const k = `${hhmm(r.start_time)}–${hhmm(r.end_time)}`; count.set(k, (count.get(k) ?? 0) + 1); }
    const top = [...count].sort((x, y) => y[1] - x[1])[0]?.[0];
    if (top) return top;
    const tpl = p.shift_template_id ? (await loadShiftTemplates(true)).find((x) => x.id === p.shift_template_id) : null;
    return tpl ? `${tpl.startTime}–${tpl.endTime}` : null;
    })(),
    Promise.all([loadStaffDetails(p.id), loadForeignInfo(p.id)]), // 개인 정보 (묶음 17) — 직원이 넣고 관리자도 고친다 · 외국인 정보 (묶음 31) — 관리자만
    // 부양가족 · 자녀 수 (미팅 2026-10-15): 급여 세무 판(사원별 급여 › 세금)에 있는 값을 여기서도 보여 준다 — 고치는 곳은 급여 한 곳
    db.from('payroll_employee_tax_versions').select('family_count, child_count').eq('employee_id', id).eq('status', 'active').lte('valid_from', today).order('valid_from', { ascending: false }).limit(1).maybeSingle(),
    // 저녁 휴게 = 회사 규칙의 17시 이후 휴게 (eveningSkipped와 같은 기준). 화면에 시각 · 분을 보인다
    loadActiveRule().then((r): EveningBreak => {
      const b = (r?.extraBreaks ?? []).map((x) => ({ start: hhmm(x.start), end: hhmm(x.end) })).find((x) => x.start >= '17:00');
      return b ? { ...b, minutes: (Number(b.end.slice(0, 2)) * 60 + Number(b.end.slice(3, 5))) - (Number(b.start.slice(0, 2)) * 60 + Number(b.start.slice(3, 5))) } : null;
    }),
    // 저녁 휴게 기본값 (급여-78) — 가장 늦게 시작하는 판(앞으로 시작할 판이면 그 판)
    db.from('break_defaults').select('skip_evening, valid_from').eq('employee_id', id).eq('is_test', OFFICE.practiceMode).order('valid_from', { ascending: false }).order('created_at', { ascending: false }).limit(1).maybeSingle(),
    p.role === 'manager' ? loadManagedGroups(p.id) : Promise.resolve([] as Awaited<ReturnType<typeof loadManagedGroups>>), // 팀장 · 사업부장이 맡은 지점
    loadJobs(),
    // 근무 · 급여 (2026-10-19 의뢰인): 급여 계약은 보이기만 하고 고치기는 사원별 급여
    seePay ? db.from('payroll_contract_versions').select('pay_type, amount, valid_from').eq('employee_id', id).eq('status', 'active').lte('valid_from', today).or(`valid_to.is.null,valid_to.gt.${today}`).order('valid_from', { ascending: false }).limit(1).maybeSingle() : Promise.resolve({ data: null }),
    seePay && tab === 'pay' ? loadMySlips(id, OFFICE.practiceMode) : Promise.resolve([] as Awaited<ReturnType<typeof loadMySlips>>),
    // 이전 · 다음 직원 — 직원 목록(/admin/members)과 같은 거르기: 시스템관리자 제외, 꺼진 검사 계정 제외, 이름순. 끝에서는 처음으로 돈다
    db.from('profiles').select('id, name, employee_no').or(NOT_SYSTEM_ADMIN).eq('active', p.active).order('name'),
    seePay && insight ? db.from('payroll_contract_versions').select('id, pay_type, amount, valid_from').eq('employee_id', id).eq('status', 'active').order('valid_from') : Promise.resolve({ data: [] as { id: string; pay_type: string; amount: number; valid_from: string }[] }),
    seePay && tab === 'pay' ? loadSettlements(id, OFFICE.practiceMode) : Promise.resolve([] as Awaited<ReturnType<typeof loadSettlements>>), // 근로소득 증명서 칸 (급여 탭)
    seePay && insight ? loadNewStaffPayDefaults(today).then((d) => d.monthlyHours) : Promise.resolve(209), // 시급 계약을 월 환산할 때 (근로시간 설정)
    insight ? loadHrLogFor(id) : Promise.resolve([] as Awaited<ReturnType<typeof loadHrLogFor>>),
    insight ? loadStaffNotes(p.id) : Promise.resolve(null), // 비고 (묶음 19) — 표가 없으면 null. 이력에도 「기록」 줄로 들어간다
    // 부서 이동 · 직책 · 직급 변경 (2026-12-23 의뢰인: 이력 「인사」에 — 플렉스 「조직 · 직책 · 직위 변경」). 직원 정보 수정 때 남는 변경 기록(audit_logs)의 앞뒤 값
    insight ? db.from('audit_logs').select('id, created_at, bg:before_data->>group_id, ag:after_data->>group_id, bt:before_data->>job_title, at:after_data->>job_title, bj:before_data->>job_id, aj:after_data->>job_id').eq('target_table', 'profiles').eq('target_id', id).eq('action', 'update').order('created_at').limit(500) : Promise.resolve({ data: [] }),
    consentAt(p.id),
    // 관리 동작: 퇴사 처리 전에 남은 일 (②-2 7-2 요점 3) — 관리 탭에서만
    p.active && !self && tab === 'manage' ? resignChecklist(p.id) : Promise.resolve(null),
    // 근속 · 남은 연차 — 인사이트 탭
    insight ? Promise.all([loadLots({ employeeId: p.id, states: ['APPROVED'] }), loadEntries(p.id)]) : Promise.resolve([[], []] as [Awaited<ReturnType<typeof loadLots>>, Awaited<ReturnType<typeof loadEntries>>]),
    db.from('profiles').select('id, name, admin_level').eq('role', 'admin').eq('active', true).or('admin_level.is.null,admin_level.neq.system'), // 시스템관리자는 최고관리자 3명에 세지 않는다 (묶음 23)
    // 대기 중인 권한 변경 (두 번째 관리자 확인, R-2의 8)
    db.from('role_change_requests').select('id, new_role, new_can_view_payroll, reason, requested_by').eq('target_id', p.id).eq('status', 'pending').maybeSingle(),
  ]);
  // 가입 = 비밀번호를 만들었거나, 출퇴근 기기를 등록해 둔 사람. 출퇴근 기기(key)는 직원당 1대
  const key = keys?.[0] ?? null;
  const hasPasskey = !!key;
  const joined = !!p.password_set_at || hasPasskey;
  const options = orgOptions(groups);
  const path = groupPath(groups, p.group_id);
  const jobList = jobsAll.filter((x) => x.active || x.id === p.job_id);
  const jobName = p.job_id ? (jobList.find((x) => x.id === p.job_id)?.name ?? null) : null;
  // 근무 · 급여 (2026-10-19 의뢰인): 근무일정 틀은 여기서 바로 고르고(틀 만들기는 통합설정), 급여 계약은 보이기만 하고 고치기는 사원별 급여
  const tw = await getTranslations('admin.members.workPay');
  const tbd = await getTranslations('admin.members.breakDefault');
  const tpay = await getTranslations('admin.staffPay.payType');
  const payText = contract ? tw('payValue', { type: tpay(contract.pay_type as string), amount: f.number(Number(contract.amount)), from: contract.valid_from as string }) : tw('payNone');
  const slipPage = pageOf(slips, slipSp, 6);
  const tps = await getTranslations('payslip');
  const slipHref = (x: (typeof slips)[number]) => (x.runId ? `/admin/payroll/runs/${x.runId}/${id}` : `/admin/payroll/slips?m=${x.month}`);
  const day = (s: string) => f.dateTime(new Date(s), { dateStyle: 'medium' });
  const siblings = (sib ?? []).filter((s) => p.active || !s.employee_no?.startsWith('e2e-'));
  const at = Math.max(0, siblings.findIndex((s) => s.id === p.id));
  const prevId = siblings[(at - 1 + siblings.length) % siblings.length]?.id;
  const nextId = siblings[(at + 1) % siblings.length]?.id;
  // 요약의 이력 (2026-12-23): 입사 · 급여 계약(급여를 볼 수 있는 관리자만, 직전 계약 대비 %) · 권한 변경 · 퇴사 · 복직
  const ti = await getTranslations('admin.members.insight');
  const year = Number(today.slice(0, 4));
  const receipts = receiptsAll.filter((k) => k.state !== 'WITHDRAWN');
  const monthlyHours = monthlyHoursRaw ?? 209;
  const hrRows = hrAll.filter((r) => r.employeeId === id && r.on && r.kind !== 'note'); // 기록 글은 아래 notes에서 — 나머지(권한 · 퇴사 · 복직 · 입사일 수정 · 내려받기)는 모두 이력에
  const groupName = (g: string | null) => (g ? (groupPath(groups, g) ?? ti('none')) : ti('none'));
  const jobNameOf = (j: string | null) => (j ? (jobsAll.find((x) => x.id === j)?.name ?? ti('none')) : ti('none'));
  const moveItems: TimelineItem[] = ((moves ?? []) as unknown as Record<string, string | null>[]).flatMap((m) => {
    const on = toKstDate(new Date(m.created_at as string));
    const out: TimelineItem[] = [];
    if (m.bg !== m.ag) out.push({ key: `g${m.id}`, on, tone: 'hr', title: ti('t_group'), sub: `${groupName(m.bg)} → ${groupName(m.ag)}` });
    if ((m.bt ?? '') !== (m.at ?? '')) out.push({ key: `t${m.id}`, on, tone: 'hr', title: ti('t_title'), sub: `${m.bt || ti('none')} → ${m.at || ti('none')}` });
    if (m.bj !== m.aj) out.push({ key: `b${m.id}`, on, tone: 'hr', title: ti('t_job'), sub: `${jobNameOf(m.bj)} → ${jobNameOf(m.aj)}` });
    return out;
  }); // 비고 (묶음 19) — 표가 없으면 null. 이력에도 「기록」 줄로 들어간다
  const timeline: TimelineItem[] = [
    ...(allContracts ?? []).map((c, i, arr) => {
      const before = arr[i - 1];
      const same = before && before.pay_type === c.pay_type && Number(before.amount) > 0;
      const next = arr[i + 1]?.valid_from as string | undefined; // 다음 계약 전날까지 · 없으면 지금까지
      const dot = (d: string) => d.replaceAll('-', '.');
      return { key: `c${c.id}`, on: c.valid_from as string, tone: 'pay' as const, title: ti('tContract', { type: tpay(c.pay_type as string), amount: f.number(Number(c.amount)) }), sub: ti('tContractPeriod', { from: dot(c.valid_from as string), to: next ? dot(addDays(next, -1)) : ti('now') }), change: same ? Math.round(((Number(c.amount) - Number(before.amount)) / Number(before.amount)) * 1000) / 10 : null };
    }),
    ...moveItems,
    ...hrRows.map((r) => ({ key: r.key, on: r.on!, tone: r.kind === 'download' ? ('etc' as const) : ('hr' as const), title: ti(`t_${r.kind}`), sub: r.reason ?? '' })),
    ...(notes ?? []).map((n) => ({ key: `n${n.id}`, on: toKstDate(new Date(n.createdAt)), tone: 'note' as const, title: ti('t_note'), sub: `${n.body.replace(/\s+/g, ' ').slice(0, 60)} · ${n.author}` })),
    ...(p.joined_on ? [{ key: 'joined', on: p.joined_on as string, tone: 'join' as const, title: ti('tJoined'), sub: path ?? t('unassigned') }] : []),
  ].sort((a, b) => b.on.localeCompare(a.on));
  const joinedText = p.joined_on ? day(`${p.joined_on}T12:00:00+09:00`) : '–';
  const basicRows = [
    { k: t('colNo'), v: p.employee_no ?? '–' },
    { k: t('infoPhone'), v: p.phone ?? '–' },
    { k: t('emailShort'), v: p.email ?? '–' },
    { k: t('colGroup'), v: path ?? t('unassigned') },
    { k: t('jobTitleShort'), v: p.job_title ?? '–' },
    { k: t('colJob'), v: jobName ?? t('jobNone') },
    { k: t('infoJoined'), v: joinedText },
  ];
  // 관리 동작: 본인 것은 스스로 못 바꾼다 (R-2). 퇴사 처리 전에 남은 일(todo)은 위에서 관리 탭일 때만 읽었다
  const todoNotes = todo
    ? ([['overtime', todo.overtime], ['corrections', todo.corrections], ['leave', todo.leave], ['work', todo.work]] as const).filter(([, n]) => n > 0).map(([k, n]) => tm(`todo.${k}`, { n }))
    : [];
  const api = `/api/admin/employees/${p.id}`;
  // 머리 숫자 칸 (2026-10-22 의뢰인: 「고급지지 않다」 — 이름 아래 글자만 있었다): 근속 · 남은 연차 · 로그인 · 출퇴근 기기
  const lb = lots.length > 0 ? ledgerBalance(lots, entriesFor(ledgerAll, OFFICE.practiceMode), today) : null;
  const tenure = (() => {
    if (!p.joined_on) return null;
    const [y1, m1, d1] = (p.joined_on as string).split('-').map(Number);
    const [y2, m2, d2] = today.split('-').map(Number);
    const months = (y2 - y1) * 12 + (m2 - m1) - (d2 < d1 ? 1 : 0);
    return months < 0 ? null : { y: Math.floor(months / 12), m: months % 12 };
  })();
  // 등급 (2026-10-16 의뢰인 권한-10): 관리자 = 최고관리자(대표자 포함 최대 3명, 대표자 1명) · 지점관리자 · 일반직원
  const grade: GradeKey = gradeOf({ role: p.role, level: p.admin_level === 'ceo' ? 'ceo' : 'super', mlevel: p.manager_level });
  const targetTop = p.role === 'admin';
  const topNames = (tops ?? []).map((x) => x.name as string);
  const ceoName = (tops ?? []).find((x) => x.admin_level === 'ceo' && x.id !== p.id)?.name as string | undefined;
  // 오너는 다른 관리자가 있어도 자기 출퇴근 기기를 직접 해제한다 (staff-rules.checkDeviceRevoke)
  const soleAdmin = self && (me.top || ((await db.from('profiles').select('id', { count: 'exact', head: true }).eq('role', 'admin').eq('active', true).neq('id', me.id)).count ?? 0) === 0);
  const requesterName = pendingRole ? ((await db.from('profiles').select('name').eq('id', pendingRole.requested_by).maybeSingle()).data?.name ?? '') : '';
  const changeLabel = pendingRole
    ? [
        pendingRole.new_role !== p.role ? tm(pendingRole.new_role === 'admin' ? 'makeAdmin' : pendingRole.new_role === 'manager' ? 'makeManager' : p.role === 'manager' ? 'removeManager' : 'removeAdmin') : null,
      ].filter(Boolean).join(' · ')
    : '';

  const stayLeft = daysToStayEnd(foreign.stayUntil, today);
  const stayChip = stayLeft !== null && stayLeft <= 60 ? <Chip tone={stayLeft <= 30 ? 'danger' : 'warn'}>{stayLeft < 0 ? td('foreign.stayOver', { n: -stayLeft }) : td('foreign.stayLeft', { n: stayLeft })}</Chip> : null;
  const foreignText = foreign.nationality ? `${td.has(`foreign.country.${foreign.nationality}`) ? td(`foreign.country.${foreign.nationality}`) : foreign.nationality} · ${foreign.visaType ?? td('foreign.visaNone')}` : td('foreign.domestic');

  return (
    <PageShell wide>
      <DetailBar
        plain
        back={p.active ? '/admin/members' : '/admin/members?f=inactive'}
        backLabel={tc('back')}
        title={t('title')}
        extra={
          // 이전 · 다음 직원 (2026-12-23 의뢰인 · 플렉스: 목록으로 돌아가지 않고 넘겨 본다) — 직원 목록과 같은 순서(이름순, 재직이면 재직자끼리)
          siblings.length > 1 && (
            <nav aria-label={t('stepNav')} className="flex shrink-0 items-center gap-1">
              <span className="num hidden px-1 text-xs text-muted sm:inline">{t('stepPos', { n: at + 1, of: siblings.length })}</span>
              {([[prevId, 'stepPrev', ChevronLeft], [nextId, 'stepNext', ChevronRight]] as const).map(([to, k, Icon]) => (
                <Link key={k} prefetch={false} href={`/admin/members/${to}${tab === 'insight' ? '' : `?tab=${tab}`}`} aria-label={t(k, { name: siblings.find((s) => s.id === to)?.name ?? '' })} title={siblings.find((s) => s.id === to)?.name} className="flex size-11 items-center justify-center rounded-button text-text hover:bg-surface lg:size-9 lg:border lg:border-border lg:bg-bg lg:text-muted">
                  <Icon aria-hidden size={20} strokeWidth={1.75} />
                </Link>
              ))}
            </nav>
          )
        }
      />
      {/* 머리: 누구인지만 (2026-12-23 의뢰인 · 플렉스: 한 화면에 다 보여주지 말고 머리 + 탭) — 이름 · 소속 · 상태 + 자주 가는 곳 두 개 */}
      <header className="flex flex-wrap items-center gap-x-4 gap-y-3 px-1 pt-1">
        <StaffPhoto employeeId={p.id} name={p.name} url={(await photoUrls([p.id])).get(p.id) ?? null} />
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-2xl font-extrabold tracking-tight">{p.name}</h1>
          <p className="flex flex-wrap items-center gap-x-2 text-sm text-muted">
            <span className="truncate">{[p.job_title, path ?? t('unassigned')].filter(Boolean).join(' · ')}</span>
            {usualHours && <span className="num inline-flex items-center gap-1 font-semibold text-text"><Clock aria-hidden size={14} className="text-faint" />{t('usualHours', { h: usualHours })}</span>}
          </p>
          <p className="mt-1 flex flex-wrap items-center gap-1.5">
            <span className="num text-xs text-faint">{[...new Set([p.employee_no, p.phone, p.email].filter(Boolean))].join(' · ')}</span>
            {p.role === 'admin' && <Chip tone="info">{t(p.admin_level === 'ceo' ? 'levelCeo' : 'levelSuper')}</Chip>}
            {p.role === 'manager' && <Chip tone="info">{t(p.manager_level === 'team' ? 'teamChip' : 'divisionChip')}</Chip>}
            {!p.active && <Chip>{t('inactive')}</Chip>}
            {p.active && (agreedAt ? <Chip tone="ok">{t('consentYes', { date: day(agreedAt) })}</Chip> : <Chip tone="warn">{t('consentNo')}</Chip>)}
          </p>
        </div>
        <Link prefetch={false} href={`/admin/records/${p.id}`} className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-button bg-primary-tint px-4 text-sm font-bold text-primary lg:w-auto">
          <CalendarDays aria-hidden size={18} strokeWidth={2} />
          {t('toRecords')}
        </Link>
        {/* 인사기록카드 — 한 장으로 보기 · PDF (2026-10-29 남은 일 9-4) */}
        {me.role === 'admin' && (
          <Link prefetch={false} href={`/admin/members/${p.id}/card`} className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-button border border-border bg-bg px-4 text-sm font-bold text-text lg:w-auto">
            <IdCard aria-hidden size={18} strokeWidth={2} />
            {t('toHrCard')}
          </Link>
        )}
      </header>

      {pendingRole && <RoleRequestCard id={pendingRole.id} change={changeLabel} requester={requesterName} reason={pendingRole.reason} mine={pendingRole.requested_by === me.id} />}

      {/* 탭 (플렉스: 정보 · 인사이트 · 급여 · 문서 · 인사노트처럼 주제마다 한 화면). 폰에서도 한 줄에 들어가게 짧은 이름 — 가로로 넘치지 않는다 */}
      <nav aria-label={t('tabsLabel')} className="flex gap-5 border-b border-border px-1 lg:gap-7">
        {tabs.map((k) => (
          <Link key={k} prefetch={false} href={k === 'insight' ? `/admin/members/${p.id}` : `/admin/members/${p.id}?tab=${k}`} aria-current={tab === k ? 'page' : undefined} className={`-mb-px inline-flex min-h-11 items-center border-b-2 text-sm font-semibold whitespace-nowrap ${tab === k ? 'border-text text-text' : 'border-transparent text-muted hover:text-text'}`}>
            {t(`tab.${k}`)}
          </Link>
        ))}
      </nav>

      {/* 인사이트: 왼쪽 이력 · 오른쪽 숫자와 그래프 (플렉스 인사이트 탭과 같은 짜임) */}
      {tab === 'insight' && (
        // 흰 종이 한 장 — 가운데 세로선으로 왼쪽(이력) · 오른쪽(숫자 · 그래프)을 나누고, 오른쪽은 가로선으로 칸을 나눈다 (플렉스 인사이트)
        <section className="grid overflow-hidden rounded-card border border-border bg-bg lg:grid-cols-2 lg:divide-x lg:divide-border">
          <InsightTimeline items={timeline} initial={tlFilter} notesPane={<StaffNotes employeeId={p.id} notes={notes} />} />
          <div className="flex min-w-0 flex-col divide-y divide-border max-lg:border-t max-lg:border-border">
            <dl className="grid grid-cols-2 divide-x divide-border p-5 lg:p-6">
              <div className="flex flex-col gap-1 pr-4">
                <dt className="text-xs text-muted">{t('stat.tenure')}</dt>
                <dd className="num text-2xl leading-tight font-extrabold tracking-tight">{tenure ? <CountUp value={tenure.y > 0 ? t('stat.tenureYm', { y: tenure.y, m: tenure.m }) : t('stat.tenureM', { m: tenure.m })} /> : <span className="text-faint">–</span>}</dd>
              </div>
              <Link prefetch={false} href={`/admin/leave/emp/${p.id}`} className="flex flex-col gap-1 pl-4 hover:opacity-80">
                <dt className="text-xs text-muted">{t('stat.leave')} ›</dt>
                <dd className="num text-2xl leading-tight font-extrabold tracking-tight text-primary-ink">{lb ? <CountUp value={t('stat.leaveDays', { n: f.number(minutesToDays(lb.remaining), { maximumFractionDigits: 2 }) })} /> : <span className="font-normal text-faint">–</span>}</dd>
              </Link>
            </dl>
            {seePay && <InsightContract contracts={(allContracts ?? []).map((c) => ({ from: c.valid_from as string, type: c.pay_type as ContractPoint['type'], amount: Number(c.amount) }))} monthlyHours={monthlyHours} today={today} href={`/admin/members/${p.id}?tab=pay`} />}
            <Suspense fallback={<InsightWorkSkeleton title={ti('workTitle', { y: year })} />}>
              <InsightWork employeeId={p.id} year={year} practice={OFFICE.practiceMode} title={ti('workTitle', { y: year })} />
            </Suspense>
          </div>
        </section>
      )}

      {/* 정보: 흰 종이 한 장을 세로선으로 나눠 왼쪽 기본 정보 · 오른쪽 개인 정보 (2026-12-23 의뢰인: 정보 탭도 플렉스처럼 — 다른 탭과 같은 짜임). 고치기는 각 칸의 「고치기」 */}
      {tab === 'info' && (
        <section className="grid overflow-hidden rounded-card border border-border bg-bg lg:grid-cols-2 lg:divide-x lg:divide-border">
          <Pane title={t('basicTitle')}>
            <ProfileSection
              employeeId={p.id}
              rows={basicRows}
              initial={{ name: p.name, employeeNo: p.employee_no ?? '', phone: p.phone ?? '', email: p.email ?? '', groupId: p.group_id ?? '', jobTitle: p.job_title ?? '', joinedOn: p.joined_on ?? '', locale: p.locale, jobId: p.job_id ?? '' }}
              groups={options}
              today={today}
              cell={
                // 입사일 오른쪽 빈칸: 국적 · 체류 (2026-10-23 의뢰인: 외국인 정보를 기본 정보로). 체류 기간이 60일 안이면 남은 날
                <div key="foreign" className="flex min-w-0 gap-3 border-b border-border py-2.5 text-sm">
                  <dt className="w-24 shrink-0 text-muted">{td('foreign.cell')}</dt>
                  <dd className="num flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-1 font-semibold break-words">
                    {foreignText}
                    {stayChip}
                  </dd>
                </div>
              }
              jobs={jobList.map((j) => ({ id: j.id, label: j.name }))}
              foreign={foreign}
              payHref={`/admin/payroll/staff/${p.id}`}
            />
          </Pane>

          {/* 개인 정보 (묶음 17): 생년월일 · 비상연락처 · 자격증 · 차량 + 부양가족(급여 세무 칸 값) */}
          <div id="details" className="max-lg:border-t max-lg:border-border">
          <Pane title={td('title')}>
            <p className="-mt-2 text-xs text-faint">{td('adminNote')}</p>
            <StaffDetailsForm endpoint={`${api}/details`} initial={details} today={today} startEditing={false} />
            <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-border pt-3">
              <span className="flex-1 text-sm text-muted sm:w-20 sm:flex-none sm:shrink-0">{td('family')}</span>
              <span className="num order-last basis-full text-sm font-semibold sm:order-none sm:min-w-0 sm:flex-1 sm:basis-0">{taxNow ? td('familyValue', { n: taxNow.family_count as number, c: taxNow.child_count as number }) : td('familyNone')}</span>
              <Link prefetch={false} href={`/admin/payroll/staff/${p.id}`} className="inline-flex min-h-11 items-center text-sm font-semibold text-primary lg:min-h-9">
                {td('familyEdit')} ›
              </Link>
            </div>
          </Pane>
          </div>
        </section>
      )}

      {/* 급여: 왼쪽 계약 · 명세서 목록, 오른쪽 올해 누적 (플렉스 급여 탭과 같은 짜임). 급여를 볼 수 있는 관리자만 */}
      {tab === 'pay' && seePay && (
        // 흰 종이 한 장: 왼쪽(넓게) 명세서 목록, 오른쪽 계약 · 올해 누적 — 세로선 · 가로선으로만 나눈다 (플렉스 급여 탭)
        <section className="grid overflow-hidden rounded-card border border-border bg-bg lg:grid-cols-3 lg:divide-x lg:divide-border">
          <div className="lg:col-span-2">
            <Pane title={tw('slipTitle')}>
              {slips.length === 0 ? (
                <p className="py-6 text-sm text-faint">{tw('slipEmpty')}</p>
              ) : (
                <div className="flex flex-col gap-2">
                  <ul className="-mx-5 flex flex-col divide-y divide-border border-y border-border lg:-mx-6">
                    {slipPage.items.map((x) => (
                      <li key={x.id}>
                        {/* 한 줄: 「9월 급여명세서」 + 지급일 · 지급/공제, 오른쪽 실지급액 · PDF 내려받기 (플렉스 급여 탭) */}
                        <div className="flex items-center hover:bg-surface">
                        <Link prefetch={false} href={slipHref(x)} className="flex min-h-16 min-w-0 flex-1 items-center gap-3 py-3 pl-5 lg:pl-6">
                          <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                            <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                              <span className="font-semibold">{tw(x.kind === 'BONUS' ? 'slipNameBonus' : 'slipName', { y: x.month.slice(0, 4), m: Number(x.month.slice(5, 7)) })}</span>
                              {x.revision > 1 && <span className="text-xs whitespace-nowrap text-warn">{tps('corrected', { n: x.revision })}</span>}
                            </span>
                            <span className="num text-xs text-muted">{tps('payDate', { date: x.payDate })} · {tps('pay')} {f.number(x.pay)} · {tps('deduction')} {f.number(x.deduction)}</span>
                          </span>
                          <b className="num text-base whitespace-nowrap">{tps('won', { n: f.number(x.net) })}</b>
                        </Link>
                        {x.runId ? (
                          <a href={`/api/admin/payroll/runs/${x.runId}/pdf?emp=${p.id}`} aria-label={tw('slipPdf', { m: Number(x.month.slice(5, 7)) })} title={tw('slipPdf', { m: Number(x.month.slice(5, 7)) })} className="mr-3 ml-1 flex size-11 shrink-0 items-center justify-center rounded-button text-muted hover:bg-bg hover:text-text lg:mr-4">
                            <Download aria-hidden size={18} />
                          </a>
                        ) : (
                          <ChevronRight aria-hidden size={18} className="mr-5 ml-1 shrink-0 text-faint lg:mr-6" />
                        )}
                        </div>
                      </li>
                    ))}
                  </ul>
                  <Pager page={slipPage.page} pages={slipPage.pages} param="sp" params={{ tab: 'pay' }} label={tc('pages')} />
                </div>
              )}
            </Pane>
          </div>
          <div className="flex min-w-0 flex-col divide-y divide-border max-lg:border-t max-lg:border-border">
            <PaySummary slips={slips} year={year} />
            {/* 급여 계약은 보이기만 — 고치는 곳은 사원별 급여 */}
            <Pane title={tw('pay')} action={{ href: `/admin/payroll/staff/${p.id}`, label: tw(contract ? 'payEdit' : 'payAdd') }}>
              <p className={`num text-sm font-semibold ${contract ? '' : 'text-warn'}`}>{payText}</p>
            </Pane>
            {/* 근로소득 증명서 — 연말정산을 마친 해의 원천징수영수증 (급여-82 PDF). 없으면 연말정산 탭으로 */}
            <Pane title={tw('receiptTitle')} action={{ href: `/admin/payroll/staff/${p.id}?tab=yearEnd`, label: tw('receiptGo') }}>
              {receipts.length === 0 ? (
                <p className="text-sm text-faint">{tw('receiptNone')}</p>
              ) : (
                <ul className="flex flex-col gap-1">
                  {receipts.map((k) => (
                    <li key={k.id}>
                      <a href={`/api/admin/payroll/year-end/${k.id}/receipt?copy=1`} className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-text hover:text-primary lg:min-h-9">
                        <FileText aria-hidden size={16} className="text-muted" />
                        {tw('receiptItem', { y: k.year })}
                        {k.state === 'DRAFT' && <span className="text-xs font-normal text-warn">{tw('receiptDraft')}</span>}
                      </a>
                    </li>
                  ))}
                </ul>
              )}
            </Pane>
            {/* 특이사항 — 급여 계산이 회사 기본과 달라지는 것만: 부양가족 · 저녁 휴게 예외 (급여-78) */}
            <Pane title={tw('specialTitle')}>
              {!taxNow && !breakNow?.skip_evening ? (
                <p className="text-sm text-faint">{tw('specialNone')}</p>
              ) : (
                <ul className="flex flex-col gap-3 text-sm">
                  {taxNow && (
                    <li className="flex flex-col gap-0.5">
                      <span className="text-xs text-muted">{td('family')}</span>
                      <span className="num font-semibold">{td('familyValue', { n: taxNow.family_count as number, c: taxNow.child_count as number })}</span>
                    </li>
                  )}
                  {breakNow?.skip_evening && (
                    <li className="flex flex-col gap-0.5">
                      <span className="text-xs text-muted">{tbd('title')}</span>
                      <span className="num font-semibold">{tbd('rowValue', { from: breakNow.valid_from as string })}</span>
                      <span className="num text-xs text-muted">{evening ? tbd('rowNote', { start: evening.start, end: evening.end, n: evening.minutes }) : tbd('pickOffNoteNone')}</span>
                      <Link prefetch={false} href={`?tab=manage&edit=break`} className="inline-flex min-h-11 items-center self-start text-sm font-semibold text-primary lg:min-h-9">{tbd('change')} ›</Link>
                    </li>
                  )}
                </ul>
              )}
            </Pane>
          </div>
        </section>
      )}

      {/* 관리: 로그인 · 출퇴근 기기 + 권한 · 휴게 · 해제 · 퇴사 */}
      {tab === 'manage' && (
      <div className="grid gap-3 lg:grid-cols-2 lg:items-start lg:gap-4">
      <Card className="flex flex-col gap-3">
        <CardTitle>{t('loginCard')}</CardTitle>
        <div className="flex items-center gap-3">
          <KeyRound aria-hidden size={22} strokeWidth={1.75} className={`shrink-0 ${joined ? 'text-ok' : 'text-warn'}`} />
          <div className="min-w-0 flex-1">
            <p className={`font-bold ${joined ? '' : 'text-warn'}`}>{t(joined ? 'loginReady' : 'loginNone')}</p>
            <p className="num text-xs text-muted">
              {t('loginId', { no: p.employee_no ?? '' })}
              {p.password_set_at ? ` · ${t('loginSince', { date: day(p.password_set_at) })}` : hasPasskey ? ` · ${t('loginPasskeyOnly')}` : ''}
            </p>
          </div>
          {p.active && <NewInviteButton employeeId={p.id} name={p.name} compact again={joined} />}
        </div>
        {p.active && <p className="text-xs text-faint">{t(joined ? 'loginResetHint' : 'loginInviteHint')}</p>}
        {/* 출퇴근 기기: 직원이 자기 폰에서 직접 등록한다. 바꾸려면 아래 「관리 › 출퇴근 기기 해제」 */}
        <div className="flex items-center gap-3 border-t border-border pt-3">
          <Smartphone aria-hidden size={22} strokeWidth={1.75} className={`shrink-0 ${key ? 'text-ok' : 'text-warn'}`} />
          <div className="min-w-0 flex-1">
            <p className={`font-bold ${key ? '' : 'text-warn'}`}>{key ? t('deviceOk', { label: key.device_label || t('deviceUnknown') }) : t('deviceNone')}</p>
            <p className="num text-xs text-muted">
              {key ? `${t('deviceSince', { date: day(key.created_at) })}${key.last_used_at ? ` · ${t('deviceLast', { date: day(key.last_used_at) })}` : ''}` : t('deviceNoneHint')}
            </p>
          </div>
        </div>
      </Card>

      <Card id="manage" className="scroll-mt-20 p-0 py-1">
        <div className="px-5 pt-3 pb-1">
          <CardTitle>{tm('title')}</CardTitle>
        </div>
        {self ? (
          <>
            <p className="px-5 py-3 text-sm text-muted">{tm('selfNote')}</p>
            {/* 관리자가 혼자면 자기 출퇴근 기기는 스스로 해제할 수 있다 — 아니면 폰을 바꿀 길이 없다 */}
            {key && soleAdmin && (
              <ManageAction title={tm('revokeDevice')} hint={tm('revokeDeviceHint')} confirmLabel={tm('revokeDevice')} endpoint={`${api}/device`} body={{}} presets={[tm('preset.lost'), tm('preset.newPhone')]} notes={[tm('revokeDeviceNote')]} danger />
            )}
          </>
        ) : (
          <>
            {pendingRole && <p className="px-5 py-3 text-sm text-muted">{tm('pendingHide')}</p>}
            {/* 권한 등급 — 최고관리자 · 대표자 · 사업부장 · 팀장 · 일반직원 (권한-10 · 14) */}
            {!pendingRole && p.active && (!targetTop || me.top) && (
              <details className="group/grade border-t border-border first:border-t-0">
                <summary className="flex min-h-14 cursor-pointer list-none items-center gap-2 px-5 py-3 hover:bg-surface [&::-webkit-details-marker]:hidden">
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="font-medium">{tm('gradeTitle')}</span>
                    <span className="text-xs text-muted">{tm('gradeNowLine', { grade: tm(`grade.${grade}`) })}</span>
                  </span>
                  <ChevronDown aria-hidden size={18} className="shrink-0 text-muted transition-transform group-open/grade:rotate-180" />
                </summary>
                <GradeForm
                  employeeId={p.id}
                  current={grade}
                  allowed={SHOWN_GRADES.filter((g) => g !== grade && (!(g === 'super' || g === 'ceo') || targetTop || topNames.length < MAX_TOP) && (g !== 'ceo' || !ceoName))}
                  topNames={topNames}
                  ceoName={ceoName}
                  groups={{ team: scopeOptions(groups, 'team'), division: scopeOptions(groups, 'division') }}
                  managed={managed}
                />
              </details>
            )}
            {!pendingRole && p.active && targetTop && !me.top && <p className="px-5 py-3 text-sm text-muted">{tm('owner_only')}</p>}
            {p.active && (
              <BreakDefault employeeId={p.id} current={breakNow ? { skipEvening: breakNow.skip_evening as boolean, validFrom: breakNow.valid_from as string } : null} today={today} evening={evening} startOpen={edit === 'break'} />
            )}
            {key && (
              <ManageAction title={tm('revokeDevice')} hint={tm('revokeDeviceHint')} confirmLabel={tm('revokeDevice')} endpoint={`${api}/device`} body={{}} presets={[tm('preset.lost'), tm('preset.newPhone')]} notes={[tm('revokeDeviceNote')]} danger />
            )}
            {joined && (
              <ManageAction title={tm('revokePhone')} hint={tm('revokePhoneHint')} confirmLabel={tm('revokePhone')} endpoint={`${api}/phone`} body={{}} presets={[tm('preset.lost'), tm('preset.changed')]} notes={[tm('revokePhoneNote')]} danger />
            )}
            {p.active ? (
              <ManageAction title={tm('resign')} hint={tm('resignHint')} confirmLabel={tm('resign')} endpoint={`${api}/status`} body={{ action: 'resign' }} presets={[tm('preset.resigned'), tm('preset.contractEnd')]} notes={[tm('resignNote'), ...todoNotes]} danger />
            ) : (
              <ManageAction title={tm('reinstate')} hint={tm('reinstateHint')} confirmLabel={tm('reinstate')} endpoint={`${api}/status`} body={{ action: 'reinstate' }} presets={[tm('preset.rejoin'), tm('preset.mistake')]} />
            )}
          </>
        )}
      </Card>
      </div>
      )}
    </PageShell>
  );
}
