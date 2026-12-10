// 퇴직연금 (묶음 32, 2026-10-20 노프로 비교) — 가입자 · 달마다 부담금(임금총액 ÷ 12) · 누계 · 은행 납입 엑셀. 급여 담당 관리자만.
// 부담금은 급여대장을 확정할 때 저절로 만들어진다(정기 + 상여). 은행에 낸 달은 다시 계산하지 않는다.
// 2026-12-10 단계형(의뢰인: 구구절절 대신 순서대로): ① 가입자 → ② 이달 부담금 → ③ 은행에 내기 → ④ 낸 날 표시. 고른 달의 자료로 단계를 판정한다.
// 가입자가 없으면 등록 칸만 보인다(쓸 수 없는 부담금 · 엑셀 · 직접 입력은 숨김).
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { getFormatter, getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { HelpTip } from '@/components/Help';
import { Steps, WarnLine } from '@/components/listframe';
import { Card, CardTitle, Chip, Empty, PageShell } from '@/components/ui';
import { OFFICE } from '@/config/office';
import { getMe } from '@/lib/auth';
import { balanceOf, inDcPlan, returnOf } from '@/lib/payroll/pension';
import { loadPension } from '@/lib/payroll/pension-data';
import { rosterEstimates } from '@/lib/payroll/retirement-roster';
import { createAdminClient } from '@/lib/supabase/admin';
import { NOT_SYSTEM_ADMIN } from '@/lib/system-admin';
import { toKstDate } from '@/lib/time';
import { ManualForm, MemberForm, PayActions, RemoveMember, SyncButton } from './PensionForms';

const shift = (m: string, d: number) => {
  const [y, mo] = m.split('-').map(Number);
  const x = new Date(Date.UTC(y, mo - 1 + d, 1));
  return x.toISOString().slice(0, 7);
};
const summary = 'flex min-h-11 cursor-pointer items-center text-sm font-bold text-primary lg:min-h-9';

export default async function PensionPage({ searchParams }: { searchParams: Promise<{ m?: string }> }) {
  const [t, f, me, sp] = await Promise.all([getTranslations('admin.pension'), getFormatter(), getMe(), searchParams]);
  if (!me || me.role !== 'admin' || !me.canViewPayroll) return <PageShell><p className="rounded-card bg-warn-tint p-4 text-sm text-warn">{t('forbidden')}</p></PageShell>;
  const testViewer = !!me.employeeNo?.startsWith('e2e-');
  const month = sp.m && /^\d{4}-(0[1-9]|1[0-2])$/.test(sp.m) ? sp.m : toKstDate(new Date()).slice(0, 7);
  const monthKey = `${month}-01`;
  const [{ members, contributions }, { data: staff }] = await Promise.all([
    loadPension(OFFICE.practiceMode),
    createAdminClient().from('profiles').select('id, name, employee_no, active').or(NOT_SYSTEM_ADMIN).order('name'),
  ]);
  const people = (staff ?? []).filter((p) => !!(p.employee_no as string | null)?.startsWith('e2e-') === testViewer).map((p) => ({ id: p.id as string, name: p.name as string, employeeNo: (p.employee_no as string | null) ?? null, active: p.active as boolean }));
  const nameOf = new Map(people.map((p) => [p.id, p.name]));
  const mine = members.filter((m) => nameOf.has(m.employeeId));
  const won = (v: number) => t('won', { n: f.number(v) });
  const rows = mine.filter((m) => inDcPlan(m, monthKey)).map((m) => ({ m, c: contributions.find((x) => x.employeeId === m.employeeId && x.month === monthKey) ?? null, total: balanceOf(m, contributions.filter((x) => x.employeeId === m.employeeId && x.month <= monthKey)) }));
  const sum = rows.reduce((a, r) => a + (r.c?.amount ?? 0), 0);
  const unpaid = rows.filter((r) => r.c && !r.c.paidOn).map((r) => r.m.employeeId);
  // DB형 적립 상태 (2026-12-09) — 오늘 그만둔다면 줄 퇴직금(추계액)과 계좌 평가금액을 견준다. 법정 최소 적립비율 100%(근로자퇴직급여보장법 시행령 제5조)
  const dbMembers = mine.filter((m) => m.planKind === 'DB' && m.active && !m.endedOn);
  const est = dbMembers.length ? new Map((await rosterEstimates(toKstDate(new Date()), OFFICE.practiceMode)).map((e) => [e.employeeId, e.result.amount])) : new Map<string, number | null>();
  const dbRows = dbMembers.map((m) => ({ m, need: est.get(m.employeeId) ?? null, have: m.marketValue }));
  const needSum = dbRows.reduce((a, r) => a + (r.need ?? 0), 0), haveSum = dbRows.reduce((a, r) => a + (r.have ?? 0), 0);
  const dbComplete = dbRows.every((r) => r.need !== null && r.have !== null);
  const ratio = needSum > 0 ? Math.floor((haveSum / needSum) * 1000) / 10 : null;
  const dcPeople = people.filter((p) => mine.some((m) => m.employeeId === p.id && m.planKind === 'DC'));
  // 단계 판정 — 고른 달 기준: 가입자 있음 → 부담금 줄이 다 있음 → 다 냄(③ 은행에 내기는 ④와 함께 끝난다)
  const done = [mine.length > 0, rows.length > 0 && rows.every((r) => r.c), false, rows.length > 0 && rows.every((r) => r.c?.paidOn)];
  done[2] = done[3];
  const at = done.findIndex((d) => !d);
  const addForm = <MemberForm people={people.filter((p) => p.active && !mine.some((m) => m.employeeId === p.id))} />;

  return (
    <PageShell wide>
      <div className="flex flex-col gap-2">
        <h1 className="flex flex-wrap items-center gap-x-1 text-2xl font-bold">{t('title')}<HelpTip>{t('intro')}</HelpTip></h1>
        <WarnLine short={t('flow.noteShort')}>{t('note')}</WarnLine>
      </div>
      <Steps label={t('flow.stepsLabel')} steps={(['s1', 's2', 's3', 's4'] as const).map((k, i) => ({ key: k, label: t(`flow.${k}`), note: t(`flow.${k}Note`), state: done[i] && (at === -1 || i < at) ? 'done' : i === at ? 'now' : 'todo' }))} />

      {mine.length === 0 ? (
        <Card className="flex flex-col gap-4">
          <Empty title={t('flow.emptyTitle')} desc={t('flow.emptyDesc')} />
          <CardTitle>{t('addTitle')}</CardTitle>
          {addForm}
        </Card>
      ) : (
        <>
          {rows.length > 0 || dcPeople.length > 0 ? (
            <Card className="flex flex-col gap-4">
              <CardTitle
                aside={
                  <nav className="flex items-center" aria-label={t('month')}>
                    <Link prefetch={false} href={`/admin/payroll/pension?m=${shift(month, -1)}`} className="flex min-h-11 min-w-11 items-center justify-center" aria-label={t('prev')}>
                      <ChevronLeft aria-hidden size={20} strokeWidth={1.75} />
                    </Link>
                    <span className="num font-semibold">{month}</span>
                    <Link prefetch={false} href={`/admin/payroll/pension?m=${shift(month, 1)}`} className="flex min-h-11 min-w-11 items-center justify-center" aria-label={t('next')}>
                      <ChevronRight aria-hidden size={20} strokeWidth={1.75} />
                    </Link>
                  </nav>
                }
              >
                {t('flow.s2')}
              </CardTitle>
              {rows.length === 0 ? (
                <p className="text-sm text-muted">{t('monthEmpty')}</p>
              ) : (
                <ul className="flex flex-col divide-y divide-border rounded-button border border-border">
                  {rows.map(({ m, c, total }) => (
                    <li key={m.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2 text-sm">
                      <span className="w-20 shrink-0 font-bold">{nameOf.get(m.employeeId)}</span>
                      {c && <Chip tone={c.paidOn ? 'ok' : 'warn'}>{c.paidOn ? t('paidChip', { d: c.paidOn }) : t('unpaidChip')}</Chip>}
                      {c?.source === 'MANUAL' && <Chip tone="info">{t('manualChip')}</Chip>}
                      <span className="num ml-auto font-bold">{c ? won(c.amount) : '–'}</span>
                      <span className="num w-full text-xs text-faint">{c ? `${t('line', { wage: f.number(c.wageTotal) })} · ` : ''}{t('balance', { n: f.number(total) })}</span>
                    </li>
                  ))}
                  <li className="flex justify-between px-3 py-2 text-sm font-bold">
                    <span>{t('sum')}</span>
                    <span className="num">{won(sum)}</span>
                  </li>
                </ul>
              )}
              {!done[1] && rows.length > 0 && <p className="text-sm text-muted">{t('flow.monthNone')}</p>}
              {rows.length > 0 && <SyncButton month={month} primary={!done[1]} />}
              {done[1] && (
                <div className="flex flex-col gap-2 border-t border-border pt-4">
                  <CardTitle>{t('flow.payTitle')}</CardTitle>
                  {done[3] ? <p className="text-sm text-ok">{t('flow.allPaid')}</p> : null}
                  <PayActions month={month} employeeIds={unpaid} />
                </div>
              )}
              {dcPeople.length > 0 && (
                <details>
                  <summary className={summary}>{t('flow.manualOpen')}</summary>
                  <div className="flex flex-col gap-2 pt-2">
                    <p className="text-xs text-faint">{t('manualHint')}</p>
                    <ManualForm people={dcPeople} month={month} />
                  </div>
                </details>
              )}
            </Card>
          ) : null}

          {dbRows.length > 0 && (
            <Card className="flex flex-col gap-3">
              <CardTitle help={t('dbNote')}>{t('dbTitle')}</CardTitle>
              <ul className="flex flex-col divide-y divide-border text-sm" data-db-funding>
                {dbRows.map(({ m, need, have }) => (
                  <li key={m.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2">
                    <span className="w-20 shrink-0 font-bold">{nameOf.get(m.employeeId)}</span>
                    <span className="num min-w-0 flex-1 text-muted">{t('dbLine', { need: need === null ? '–' : f.number(need), have: have === null ? '–' : f.number(have) })}</span>
                  </li>
                ))}
                <li className="flex flex-wrap justify-between gap-2 py-2 font-bold">
                  <span>{t('dbRatio')}</span>
                  <span className={`num ${ratio !== null && ratio < 100 ? 'text-warn' : ''}`}>{ratio === null ? '–' : `${f.number(ratio)}%`}</span>
                </li>
              </ul>
              {ratio !== null && ratio < 100 && <p className="text-sm text-warn">{t('dbShort', { n: f.number(needSum - haveSum) })}</p>}
              {!dbComplete && <p className="text-sm text-warn">{t('dbIncomplete')}</p>}
            </Card>
          )}

          <Card className="flex flex-col gap-3">
            <CardTitle>{t('flow.membersTitle')} <span className="num font-normal text-muted">{mine.length}</span></CardTitle>
            <ul className="flex flex-col divide-y divide-border">
              {mine.map((m) => (
                <li key={m.id} className="text-sm">
                  <details>
                    <summary className="flex min-h-11 cursor-pointer flex-wrap items-center gap-x-3 gap-y-1 py-2">
                      <span className="font-bold">{nameOf.get(m.employeeId)}</span>
                      <Chip tone={m.planKind === 'DC' ? 'info' : 'neutral'}>{t(`plan.${m.planKind}`)}</Chip>
                      <span className="num text-muted">{t('joinedLine', { d: m.joinedOn })}{m.institution ? ` · ${m.institution}` : ''}{m.endedOn ? ` · ${t('endedLine', { d: m.endedOn })}` : ''}</span>
                      {m.marketValue !== null && m.marketValueAsOf && (() => { const gain = returnOf(m, contributions.filter((x) => x.employeeId === m.employeeId)); return <span className="num text-muted">{t('marketLine', { n: f.number(m.marketValue!), d: m.marketValueAsOf! })}{gain !== null ? ` · ${t('returnLine', { n: f.number(gain) })}` : ''}</span>; })()}
                    </summary>
                    <div className="flex flex-col gap-2 pb-3">
                      <MemberForm people={people} initial={{ employeeId: m.employeeId, planKind: m.planKind, joinedOn: m.joinedOn, endedOn: m.endedOn, institution: m.institution, openingBalance: m.openingBalance, openingAsOf: m.openingAsOf, marketValue: m.marketValue, marketValueAsOf: m.marketValueAsOf, note: m.note }} />
                      <RemoveMember employeeId={m.employeeId} />
                    </div>
                  </details>
                </li>
              ))}
            </ul>
            <details>
              <summary className={summary}>{t('addTitle')}</summary>
              <div className="pt-2">{addForm}</div>
            </details>
          </Card>
        </>
      )}
    </PageShell>
  );
}
