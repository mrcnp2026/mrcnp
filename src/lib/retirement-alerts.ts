// 퇴직금 지급 기한 알림 (2026-12-09 의뢰인) — 근로자퇴직급여보장법 제9조: 퇴직한 날부터 14일 안에 지급.
// 받는 사람: 관리자 알림을 받는 사람 전부(「항상 받는 사람」 + 통합설정 › 알림에서 켠 최고관리자 — sendStaffPush가 거른다). 금액은 넣지 않는다.
// 매일 09시 5분 작업(anomaly-overdue)에 붙여 돈다. 같은 사람 · 같은 마지막 근무일 · 같은 단계는 한 번만.
// 기한은 마지막 근무일 + 14일로 잡는다(퇴직일 = 그 다음날이라 하루 이르게 — 늦는 것보다 낫다).
// 끝난 건: 그 마지막 근무일까지 확정한 퇴직 정산이 있고 영수증 칸에 지급일을 적었으면 보내지 않는다.
import 'server-only';
import { OFFICE } from '@/config/office';
import { addDays } from '@/lib/calendar';
import { fullYear } from '@/lib/payroll/retirement';
import { firstTime, pushConfigured, sendStaffPush } from '@/lib/push';
import { createAdminClient } from '@/lib/supabase/admin';
import { switchOn } from '@/lib/switches';
import { toKstDate } from '@/lib/time';

export const PAY_DEADLINE_DAYS = 14;
export type PayStage = 'start' | 'd3' | 'over';

/** 오늘 알릴 단계 — 재직이 끝난 다음날부터. 기한이 지난 지 30일이 넘으면 그만 알린다 */
export function payStage(lastDay: string, today: string): PayStage | null {
  const deadline = addDays(lastDay, PAY_DEADLINE_DAYS);
  if (today <= lastDay || today > addDays(deadline, 30)) return null;
  if (today > deadline) return 'over';
  if (today >= addDays(deadline, -3)) return 'd3';
  return 'start';
}

export async function notifyRetirementPay(now = new Date()): Promise<{ due: number; sent: number }> {
  const none = { due: 0, sent: 0 };
  if (!pushConfigured() || OFFICE.practiceMode || !(await switchOn('notify.push'))) return none;
  const today = toKstDate(now);
  const db = createAdminClient();
  const { data: ended } = await db.from('staff_employment_periods').select('employee_id, starts_on, ends_on').eq('active', true).not('ends_on', 'is', null).gte('ends_on', addDays(today, -(PAY_DEADLINE_DAYS + 31))).lt('ends_on', today);
  const rows = (ended ?? []).filter((e) => fullYear(e.starts_on as string, e.ends_on as string, 0)); // 1년이 안 되면 퇴직금이 없다
  if (!rows.length) return none;
  const ids = rows.map((e) => e.employee_id as string);
  const [{ data: people }, { data: cases }] = await Promise.all([
    db.from('profiles').select('id, name, employee_no').in('id', ids),
    db.from('payroll_retirement_cases').select('employee_id, period_to, input_snapshot').in('employee_id', ids).eq('state', 'FINALIZED').eq('case_kind', 'FINAL').eq('is_test', false),
  ]);
  const name = new Map((people ?? []).filter((p) => !(p.employee_no as string | null)?.startsWith('e2e-')).map((p) => [p.id as string, p.name as string]));
  const paid = (id: string, lastDay: string) => (cases ?? []).some((k) => k.employee_id === id && (k.period_to as string) >= lastDay && !!((k.input_snapshot as { receipt?: { paidOn?: string | null } } | null)?.receipt?.paidOn));
  const due: { id: string; name: string; lastDay: string; stage: PayStage }[] = [];
  for (const e of rows) {
    const id = e.employee_id as string, lastDay = e.ends_on as string, who = name.get(id);
    const stage = payStage(lastDay, today);
    if (!who || !stage || paid(id, lastDay)) continue;
    if (!(await firstTime(`retire-pay:${id}:${lastDay}:${stage}`))) continue;
    due.push({ id, name: who, lastDay, stage });
  }
  if (!due.length) return none;
  const { data: admins } = await db.from('profiles').select('id, employee_no').eq('role', 'admin').eq('active', true);
  const to = (admins ?? []).filter((a) => !(a.employee_no as string | null)?.startsWith('e2e-')).map((a) => a.id as string);
  let sent = 0;
  for (const d of due) {
    const deadline = addDays(d.lastDay, PAY_DEADLINE_DAYS);
    sent += await sendStaffPush(to, {
      title: d.stage === 'over' ? `${d.name} 님 퇴직금 지급 기한이 지났습니다` : d.stage === 'd3' ? `${d.name} 님 퇴직금 지급 기한이 곧입니다` : `${d.name} 님 퇴직 — 퇴직금 지급 기한 ${deadline}`,
      body: `마지막 근무일 ${d.lastDay} · 지급 기한 ${deadline} (14일). 퇴직 정산을 확정하고 지급일을 적어 주세요`,
      url: `/admin/payroll/retirement?emp=${d.id}&kind=FINAL&to=${d.lastDay}`,
      tag: `retire-pay-${d.id}`,
    }).catch(() => 0);
  }
  return { due: due.length, sent };
}
