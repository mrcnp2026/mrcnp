// 퇴직급여 한 건 (PRD v1.3 18.6 W08). 급여 담당 관리자만. 단계형(2026-12-10):
//   작성 중 → ② 퇴직금(고치기는 접음) · ③ 세금 · IRP · ④ 「저장하고 확정」
//   확정 → 결과 한 덩어리 · 서류 내려받기 · 계산 근거는 접음
// 초안은 고칠 수 있고, 확정본은 그대로 남는다(잘못됐으면 사유를 적어 거두고 새 판을 만든다).
import { Download, Printer } from 'lucide-react';
import { getFormatter, getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Steps } from '@/components/listframe';
import { Card, CardTitle, Chip, PageShell } from '@/components/ui';
import { getMe } from '@/lib/auth';
import { loadCase } from '@/lib/payroll/retirement-data';
import { receiptTax } from '@/lib/payroll/retirement-tax';
import { createAdminClient } from '@/lib/supabase/admin';
import { toKstDate } from '@/lib/time';
import { CaseActions, CaseFlow } from '../RetirementForms';

const btn = 'inline-flex min-h-11 items-center gap-1.5 rounded-button border border-border bg-bg px-3 text-sm font-semibold hover:bg-surface lg:min-h-9';

export default async function RetirementCasePage({ params }: { params: Promise<{ id: string }> }) {
  const [t, tr, f, me, { id }] = await Promise.all([getTranslations('admin.retirement'), getTranslations('admin.retirement.receipt'), getFormatter(), getMe(), params]);
  if (!me || me.role !== 'admin' || !me.canViewPayroll) return <PageShell><p className="rounded-card bg-warn-tint p-4 text-sm text-warn">{t('forbidden')}</p></PageShell>;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) notFound();
  const k = await loadCase(id);
  if (!k) notFound();
  const { data: p } = await createAdminClient().from('profiles').select('name, employee_no').eq('id', k.employeeId).maybeSingle();
  // 검사 계정의 건은 검사 계정에게만, 실제 직원의 건은 실제 관리자에게만
  if (!p || !!(p.employee_no as string | null)?.startsWith('e2e-') !== !!me.employeeNo?.startsWith('e2e-')) notFound();
  // 퇴직연금 가입자면 화면 위에 알린다 (2026-10-20 노프로 비교) — DC 가입 기간은 매달 부담금으로 이미 적립된다
  const { data: plan } = await createAdminClient().from('payroll_pension_members').select('plan_kind, joined_on').eq('employee_id', k.employeeId).eq('is_test', k.isTest).order('joined_on', { ascending: false }).limit(1).maybeSingle();
  const { data: paid } = plan?.plan_kind === 'DC' ? await createAdminClient().from('payroll_pension_contributions').select('amount, paid_on').eq('employee_id', k.employeeId).eq('is_test', k.isTest) : { data: null };
  const paidSum = (paid ?? []).reduce((a, c) => a + (c.paid_on ? Number(c.amount) : 0), 0);
  const unpaidSum = (paid ?? []).reduce((a, c) => a + (c.paid_on ? 0 : Number(c.amount)), 0);
  const won = (v: number | string | null) => (v === null ? t('blank') : t('won', { n: f.number(Number(v), { maximumFractionDigits: 2 }) }));
  const r = k.result, i = k.input;
  const tx = receiptTax(k.amount, k.periodFrom, k.periodTo, k.receipt);
  const rows: [string, string][] = [
    ['f.periodFrom', k.periodFrom], ['f.periodTo', k.periodTo], ['f.excludedDays', t('daysValue', { n: f.number(i.excludedDays) })], ['cService', r.serviceDays === null ? t('blank') : t('daysValue', { n: f.number(r.serviceDays) })],
    ['f.wage3m', won(i.wage3m)], ['f.days3m', i.days3m === null ? t('blank') : t('daysValue', { n: i.days3m })], ...((i.leaveDays3m ?? 0) > 0 ? ([['f.leaveDays3m', t('daysValue', { n: i.leaveDays3m ?? 0 })], ['f.leaveWage3m', won(i.leaveWage3m ?? 0)]] as [string, string][]) : []), ...(i.shortWeek ? ([['f.shortWeek', '✓']] as [string, string][]) : []), ['f.bonus1y', won(i.bonus1y)], ['f.leavePay1y', won(i.leavePay1y)],
    ['cAverage', won(r.averageDaily)], ['f.ordinaryDaily', won(i.ordinaryDaily)], ['cUsed', r.dailyUsed === null ? t('blank') : `${won(r.dailyUsed)} (${t(r.usedOrdinary ? 'usedOrdinary' : 'usedAverage')})`], ['cAmount', k.amount === null ? t('noAmount') : won(k.amount)],
    ...(i.departureInsurance != null ? ([['f.departureInsurance', won(i.departureInsurance)], ['cCompanyPays', r.companyPays == null ? t('noAmount') : won(r.companyPays)]] as [string, string][]) : []),
    ['f.taxAmount', k.taxAmount === null ? t('blank') : won(k.taxAmount)], ['f.taxBasis', k.taxBasis ?? t('blank')],
  ];
  const at = k.state === 'DRAFT' ? 2 : 3;
  // 서류 — 초안이면 저장한 값으로 미리 보기, 확정이면 그대로 내려받기
  const docs = k.amount === null ? null : (
    <div className="flex flex-col gap-2">
      <CardTitle>{t('flow.docsTitle')}</CardTitle>
      <div className="flex flex-wrap items-end gap-2 text-sm">
        <a href={`/api/admin/payroll/retirement/${k.id}/pdf`} className={btn}>
          <Printer aria-hidden size={16} />
          {t('pdf')}
        </a>
        {k.kind !== 'ESTIMATE' && tx && (
          <form action={`/api/admin/payroll/retirement/${k.id}/receipt`} method="get" className="flex flex-wrap items-center gap-2" data-receipt-download>
            <select name="copy" defaultValue="1" aria-label={tr('copy')} className="min-h-11 rounded-button border border-border bg-bg px-3 text-sm lg:min-h-9">
              {(['1', '2', '3'] as const).map((c) => <option key={c} value={c}>{tr(`copies.${c}`)}</option>)}
            </select>
            <button type="submit" className={btn}>
              <Download aria-hidden size={16} />
              {tr('download')}
            </button>
            <button type="submit" name="inline" value="1" formTarget="_blank" className={btn}>
              <Printer aria-hidden size={16} />
              {tr('print')}
            </button>
          </form>
        )}
        <Link prefetch={false} href={`/admin/payroll/leaving/${k.employeeId}`} className="inline-flex min-h-11 items-center px-1 text-sm font-bold text-primary hover:underline lg:min-h-9">{tr('leavingLink')} ›</Link>
      </div>
</div>
  );

  return (
    <PageShell wide>
      <Link prefetch={false} href="/admin/payroll/retirement" className="inline-flex min-h-9 items-center self-start text-sm font-medium text-muted">
        ‹ {t('title')}
      </Link>
      <div>
        <h1 className="flex flex-wrap items-center gap-2 text-2xl font-bold">
          {p.name as string} · {t(`kind.${k.kind}`)}
          <Chip tone={k.state === 'FINALIZED' ? 'ok' : 'neutral'}>{t(`state.${k.state}`)}</Chip>
          {k.revision > 1 && <Chip tone="warn">{t('rev', { n: k.revision })}</Chip>}
          {k.isTest && <Chip>{t('practice')}</Chip>}
        </h1>
        <p className="num pt-1 text-sm text-faint">
          {p.employee_no as string} · {k.periodFrom} ~ {k.periodTo}
          {k.finalizedAt && ` · ${t('flow.finalizedLine', { date: toKstDate(new Date(k.finalizedAt)) })}`}
        </p>
      </div>
      {k.state !== 'WITHDRAWN' && k.kind !== 'ESTIMATE' && (
        <Steps label={t('flow.stepsLabel')} steps={(['s1', 's2', 's3', 's4'] as const).map((s, n) => ({ key: s, label: t(`flow.${s}`), note: t(`flow.${s}Note`), state: k.state === 'FINALIZED' || n < at ? 'done' : n === at ? 'now' : 'todo' }))} />
      )}
      {plan && (
        <p className="rounded-card bg-primary-tint p-3 text-sm" data-pension>
          {t(plan.plan_kind === 'DC' ? 'pensionDc' : 'pensionDb', { from: plan.joined_on as string })}
          {plan.plan_kind === 'DC' && ` ${t('pensionPaid', { paid: f.number(paidSum), unpaid: f.number(unpaidSum) })}`}{' '}
          <Link prefetch={false} href="/admin/payroll/pension" className="font-bold text-primary hover:underline">{t('pensionLink')}</Link>
        </p>
      )}
      {k.state === 'WITHDRAWN' && <p className="rounded-card border border-border bg-surface p-3 text-sm">{t('withdrawnNote', { reason: k.reason ?? '' })}</p>}
      {k.supersedesId && (
        <Link prefetch={false} href={`/admin/payroll/retirement/${k.supersedesId}`} className="self-start text-sm font-bold text-primary hover:underline">{t('toPrevious')}</Link>
      )}
      {k.state === 'DRAFT' ? (
        <CaseFlow id={k.id} kind={k.kind} initial={i} sources={k.sources} tax={{ amount: k.taxAmount, basis: k.taxBasis }} receipt={k.receipt} docs={docs} />
      ) : (
          <Card className="flex flex-col gap-3">
            <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2 rounded-card bg-surface p-4" data-check>
              <div className="flex flex-col gap-1">
                <span className="text-sm text-muted">{t('flow.amount')}</span>
                <span className="num text-3xl font-extrabold">{k.amount === null ? t('noAmountShort') : won(k.amount)}</span>
              </div>
              {k.taxAmount !== null && (
                <div className="flex flex-col gap-1 text-right">
                  <span className="text-sm text-muted">{tr('withheld')}</span>
                  <span className="num text-xl font-bold">{won(k.taxAmount)}</span>
                </div>
              )}
            </div>
            {k.state === 'FINALIZED' && docs}
            <details className="text-sm">
              <summary className="flex min-h-11 cursor-pointer items-center font-bold text-primary lg:min-h-9">{t('flow.basisOpen')}</summary>
              <dl className="num grid gap-x-8 gap-y-1 pt-2 md:grid-cols-2">
                {rows.map(([key, v]) => (
                  <div key={key} className="flex justify-between gap-3 border-b border-border py-1">
                    <dt className="text-muted">{t(key)}</dt>
                    <dd className={key === 'cAmount' ? 'font-extrabold' : ''}>{v}</dd>
                  </div>
                ))}
              </dl>
              <p className="pt-2 text-xs text-faint">{t('formula')}</p>
            </details>
          </Card>
      )}
      <CaseActions id={k.id} state={k.state} kind={k.kind} />
    </PageShell>
  );
}
