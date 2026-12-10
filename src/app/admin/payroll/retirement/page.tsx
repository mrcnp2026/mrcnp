// 퇴직급여 (PRD v1.3 18.6 W08). 급여 담당 관리자만. 탭 둘:
//   퇴직 정산 — 단계형(2026-12-10 의뢰인: 처음 쓰는 사람도 순서대로) ① 누구 · 언제 → ② 퇴직금 확인 → (건 화면) ③ 세금 · IRP → ④ 확정 · 서류, 아래에 정산 기록
//   직원별 예상 퇴직금(?v=roster) — 오늘 그만둔다면, 이름을 누르면 계산 근거
import { Select } from '@/components/Select';
import { getFormatter, getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { Steps, WarnLine } from '@/components/listframe';
import { Card, CardTitle, Chip, Empty, PageShell } from '@/components/ui';
import { OFFICE } from '@/config/office';
import { getMe } from '@/lib/auth';
import { loadCases, suggestInput } from '@/lib/payroll/retirement-data';
import { rosterEstimates, type EstimateBasis } from '@/lib/payroll/retirement-roster';
import { PcTable } from '@/components/PcTable';
import { createAdminClient } from '@/lib/supabase/admin';
import { toKstDate } from '@/lib/time';
import { AmountForm } from './RetirementForms';

const field = 'min-h-11 w-full rounded-button border border-border bg-bg px-3 text-sm lg:min-h-10';
const TONE = { DRAFT: 'neutral', FINALIZED: 'ok', WITHDRAWN: 'neutral' } as const;
const KINDS = ['FINAL', 'INTERIM'] as const; // 예상(추계)은 「직원별 예상 퇴직금」 탭이 대신한다 — 새로 만들지 않음(옛 건은 그대로 보임)

export default async function RetirementPage({ searchParams }: { searchParams: Promise<{ emp?: string; kind?: string; to?: string; live?: string; all?: string; v?: string }> }) {
  const [t, f, me, sp] = await Promise.all([getTranslations('admin.retirement'), getFormatter(), getMe(), searchParams]);
  if (!me || me.role !== 'admin' || !me.canViewPayroll) return <PageShell><p className="rounded-card bg-warn-tint p-4 text-sm text-warn">{t('forbidden')}</p></PageShell>;
  const practice = OFFICE.practiceMode && sp.live !== '1';
  const testViewer = !!me.employeeNo?.startsWith('e2e-');
  const today = toKstDate(new Date());
  const rosterTab = sp.v === 'roster';
  const [{ data: staff }, cases] = await Promise.all([createAdminClient().from('profiles').select('id, name, employee_no, active').order('name'), loadCases({ practice, testViewer })]);
  const people = (staff ?? []).filter((p) => !!(p.employee_no as string | null)?.startsWith('e2e-') === testViewer);
  const emp = rosterTab ? null : (people.find((p) => p.id === sp.emp) ?? null);
  const kind = KINDS.find((k) => k === sp.kind) ?? 'FINAL';
  const to = sp.to && /^\d{4}-\d{2}-\d{2}$/.test(sp.to) && !Number.isNaN(Date.parse(`${sp.to}T00:00:00Z`)) ? sp.to : today;
  const roster = rosterTab ? await rosterEstimates(today, practice, sp.all === '1') : [];
  const BASIS_TONE: Record<EstimateBasis, 'ok' | 'warn' | 'neutral'> = { actual: 'ok', contract: 'warn', none: 'neutral' };
  const service = (days: number | null) => (days === null ? '' : t('yearsMonths', { y: Math.floor(days / 365), m: Math.floor((days % 365) / 30) }));
  const total = roster.reduce((a2, r) => a2 + (r.result.amount ?? 0), 0);
  const counted = roster.filter((r) => r.result.amount !== null).length;
  const filled = emp ? await suggestInput({ employeeId: emp.id as string, lastDay: to, practice }) : null;
  const won = (v: number | null) => (v === null ? t('noAmountShort') : t('won', { n: f.number(v) }));
  const live = sp.live === '1' ? 'live=1' : '';
  const tab = (on: boolean) => `flex min-h-11 items-center border-b-2 px-4 text-sm font-bold ${on ? 'border-text text-text lg:border-primary lg:text-primary' : 'border-transparent text-muted hover:text-text'}`;
  const at = emp ? 1 : 0;

  return (
    <PageShell wide>
      <div className="flex flex-col gap-2">
        <h1 className="flex flex-wrap items-center gap-x-1 text-2xl font-bold">
          {t('title')}
          {practice && <Chip>{t('practice')}</Chip>}
        </h1>
        <WarnLine short={t('legalShort')}>{t('legal')}</WarnLine>
      </div>
      <nav className="flex border-b border-border">
        <Link prefetch={false} href={`/admin/payroll/retirement${live ? `?${live}` : ''}`} aria-current={!rosterTab ? 'page' : undefined} className={tab(!rosterTab)}>{t('flow.tabSettle')}</Link>
        <Link prefetch={false} href={`/admin/payroll/retirement?v=roster${live ? `&${live}` : ''}`} aria-current={rosterTab ? 'page' : undefined} className={tab(rosterTab)}>{t('flow.tabRoster')}</Link>
      </nav>
      {rosterTab ? (
        <Card className="flex flex-col gap-3">
          <CardTitle help={`${t('rosterSub')} ${t('rosterNote')}`}>{t('rosterTitle')}</CardTitle>
          <PcTable
            total
            labels={{ search: t('rosterSearch'), empty: t('rosterEmpty'), total: t('rosterTotal') }}
            cols={[
              { key: 'name', label: t('colName') },
              { key: 'from', label: t('colFrom') },
              { key: 'svc', label: t('colService') },
              { key: 'est', label: t('colEst'), align: 'right' },
              { key: 'basis', label: t('colBasis') },
            ]}
            rows={roster.map((r) => ({
              id: r.employeeId,
              dim: !r.active,
              cells: {
                name: { text: `${r.name} ${r.employeeNo ?? ''}`, node: <Link prefetch={false} href={`/admin/payroll/retirement/staff/${r.employeeId}`} className="font-bold text-primary hover:underline">{r.name}{!r.active && <span className="pl-1 text-xs font-normal text-faint">{t('inactive')}</span>}</Link> },
                from: { text: r.periodFrom ?? '', node: <span className="num whitespace-nowrap">{r.periodFrom ?? t('blank')}</span> },
                svc: { text: service(r.result.serviceDays), node: <span className="whitespace-nowrap">{service(r.result.serviceDays) || t('blank')}</span> },
                est: { text: r.result.amount === null ? '' : String(r.result.amount), node: <span className="num font-bold whitespace-nowrap">{r.result.amount === null ? (r.result.missing.includes('under_one_year') ? t('under1y') : t('noAmountShort')) : won(r.result.amount)}</span> },
                basis: { text: t(`basis.${r.basis}`), node: <Chip tone={BASIS_TONE[r.basis]}>{t(`basis.${r.basis}`)}</Chip> },
              },
            }))}
          />
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <p className="num text-muted">{t('rosterSum', { n: won(total), k: counted })}</p>
            <Link prefetch={false} href={sp.all === '1' ? '/admin/payroll/retirement?v=roster' : '/admin/payroll/retirement?v=roster&all=1'} className="font-semibold text-primary">{sp.all === '1' ? t('onlyActive') : t('withInactive')}</Link>
          </div>
        </Card>
      ) : (
        <>
          <Steps label={t('flow.stepsLabel')} steps={(['s1', 's2', 's3', 's4'] as const).map((k, i) => ({ key: k, label: t(`flow.${k}`), note: t(`flow.${k}Note`), state: i === at ? 'now' : i < at ? 'done' : 'todo' }))} />
          <Card className="flex flex-col gap-3">
            <CardTitle help={t('help3')}>{t('flow.s1')}</CardTitle>
            <form action="/admin/payroll/retirement" className="grid gap-3 text-sm md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)_auto] md:items-end">
              {sp.live === '1' && <input type="hidden" name="live" value="1" />}
              <label className="flex flex-col gap-1">
                <span className="font-bold">{t('fEmployee')}</span>
                <Select name="emp" required defaultValue={(emp?.id as string) ?? ''} className={field}>
                  <option value="">{t('pick')}</option>
                  {people.map((p) => (
                    <option key={p.id as string} value={p.id as string}>
                      {p.name as string} ({p.employee_no as string}){p.active ? '' : ` · ${t('inactive')}`}
                    </option>
                  ))}
                </Select>
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-bold">{t('fKind')}</span>
                <Select name="kind" defaultValue={kind} className={field}>
                  {KINDS.map((k) => (
                    <option key={k} value={k}>{t(`kind.${k}`)}</option>
                  ))}
                </Select>
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-bold">{t('f.periodTo')}</span>
                <input type="date" name="to" required defaultValue={to} className={field} />
              </label>
              <button type="submit" className={`inline-flex min-h-11 items-center justify-center rounded-button px-5 text-sm font-bold lg:min-h-10 ${emp ? 'border border-border bg-bg text-primary' : 'bg-primary text-on-primary'}`}>{t(emp ? 'flow.refill' : 'flow.next')}</button>
            </form>
          </Card>
          {emp && filled && (
            <Card id="new" className="flex flex-col gap-3">
              <CardTitle help={t('formula')} aside={<span className="text-sm text-muted">{emp.name as string} · {t(`kind.${kind}`)}</span>}>{t('flow.s2')}</CardTitle>
              <AmountForm key={`${emp.id}${kind}${to}`} employeeId={emp.id as string} kind={kind} initial={filled.input} sources={filled.sources} live={sp.live === '1'} />
            </Card>
          )}
          <section className="flex flex-col gap-3">
            <h2 className="text-base font-bold">{t('flow.records')}</h2>
            {cases.length === 0 ? (
              <Empty title={t('flow.nothing')} />
            ) : (
              <PcTable
                labels={{ search: t('rosterSearch'), empty: t('empty') }}
                cols={[
                  { key: 'name', label: t('colName') },
                  { key: 'kind', label: t('colKind') },
                  { key: 'period', label: t('colPeriod') },
                  { key: 'amount', label: t('colAmount'), align: 'right' },
                  { key: 'state', label: t('colState') },
                  { key: 'made', label: t('colMade') },
                ]}
                rows={cases.map((k) => ({
                  id: k.id,
                  dim: k.state === 'WITHDRAWN',
                  cells: {
                    name: { text: `${k.name} ${k.employeeNo ?? ''}`, node: <Link prefetch={false} href={`/admin/payroll/retirement/${k.id}`} className="font-bold text-primary hover:underline">{k.name}</Link> },
                    kind: { text: `${t(`kind.${k.kind}`)}${k.revision > 1 ? ` · ${t('rev', { n: k.revision })}` : ''}` },
                    period: { text: `${k.periodFrom} ~ ${k.periodTo}`, node: <span className="num whitespace-nowrap">{k.periodFrom} ~ {k.periodTo}</span> },
                    amount: { text: k.amount === null ? '' : String(k.amount), node: <span className="num whitespace-nowrap">{won(k.amount)}</span> },
                    state: { text: t(`state.${k.state}`), node: <Chip tone={TONE[k.state]}>{t(`state.${k.state}`)}</Chip> },
                    made: { text: toKstDate(new Date(k.createdAt)) },
                  },
                }))}
              />
            )}
          </section>
        </>
      )}
    </PageShell>
  );
}
