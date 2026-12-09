// 직원별 급여 › 연말정산 · 퇴사 탭 (DB 묶음 41, 2026-12-09 급여-80 · 81 · 82 · 83). 급여 담당 관리자만(부르는 화면이 막는다).
// 부양가족(대신 입력) · 앱 이전 · 종전 근무지 소득 · 올해 예상 정산(참고) · 중도퇴사 정산(초안 → 확정 → 영수증).
import Link from 'next/link';
import { getFormatter, getTranslations } from 'next-intl/server';
import { FamilyForm } from '@/components/FamilyForm';
import { Card, CardTitle, Chip } from '@/components/ui';
import { OFFICE } from '@/config/office';
import { createAdminClient } from '@/lib/supabase/admin';
import { loadFamily, loadSettlements, previewYearEnd } from '@/lib/payroll/year-end-data';
import type { YearEndResult } from '@/lib/payroll/year-end';
import { PriorForms, SettleActions, SettleCreate } from './YearEndForms';

export async function YearEndTab({ employeeId, today }: { employeeId: string; today: string }) {
  // 정산의 마지막 근무일 기본값 = 재직 기간의 끝(퇴사 처리했으면), 아니면 오늘
  const { data: emp } = await createAdminClient().from('staff_employment_periods').select('ends_on').eq('employee_id', employeeId).eq('active', true).not('ends_on', 'is', null).order('ends_on', { ascending: false }).limit(1);
  const lastDay = (emp?.[0]?.ends_on as string | undefined) ?? null;
  const [t, f, family, preview, settlements] = await Promise.all([getTranslations('yearEnd'), getFormatter(), loadFamily(employeeId), previewYearEnd(employeeId, OFFICE.practiceMode, today), loadSettlements(employeeId, OFFICE.practiceMode)]);
  const year = Number(today.slice(0, 4));
  const won = (v: number) => t('won', { n: f.number(v) });
  const diff = (v: number) => (v < 0 ? t('refund', { n: f.number(-v) }) : v > 0 ? t('owe', { n: f.number(v) }) : t('even'));
  const lines = (r: YearEndResult): [string, string][] => [
    ['totalPay', won(r.totalPay)], ['earnedIncome', won(r.earnedIncome)], ['base', won(r.base)], ['calculatedTax', won(r.calculatedTax)],
    ['credits', won(r.credits.total)], ['decidedTax', `${won(r.decidedTax)} · ${t('local')} ${won(r.decidedLocal)}`], ['diff', `${diff(r.diffTax)} · ${t('local')} ${diff(r.diffLocal)}`],
  ];
  const inc = preview.income;
  return (
    <>
      <Card id="family" className="scroll-mt-24">
        <CardTitle aside={family.reportedOn ? <Chip tone="ok">{t('reported', { date: family.reportedOn })}</Chip> : <Chip tone="warn">{t('unreported')}</Chip>}>{t('familyTitle')}</CardTitle>
        <FamilyForm endpoint="/api/admin/payroll/year-end" body={{ action: 'family', employeeId }} initial={family} year={year} />
      </Card>

      <Card id="prior" className="scroll-mt-24">
        <CardTitle>{t('priorTitle', { year })}</CardTitle>
        <p className="text-xs text-faint">{t('priorNote')}</p>
        <PriorForms employeeId={employeeId} year={year} rows={inc.prior} />
      </Card>

      <Card id="preview" className="scroll-mt-24">
        <CardTitle aside={<Chip tone="info">{t('previewChip')}</Chip>}>{t('previewTitle', { year })}</CardTitle>
        <p className="text-sm text-muted">{t('previewMonths', { months: inc.months.length ? inc.months.join(', ') : t('none'), prior: inc.prior.length })}</p>
        <dl className="num grid gap-x-8 gap-y-1 text-sm md:grid-cols-2" data-year-end-preview>
          {lines(preview.result).map(([k, v]) => (
            <div key={k} className="flex justify-between gap-3 border-b border-border py-1">
              <dt className="text-muted">{t(`l.${k}`)}</dt>
              <dd className={k === 'diff' ? 'font-extrabold' : ''}>{v}</dd>
            </div>
          ))}
        </dl>
        {!preview.reported && <p className="text-sm text-warn">{t('previewUnreported')}</p>}
        <p className="text-xs text-faint">{t('previewNote')}</p>
      </Card>

      <Card id="settle" className="scroll-mt-24">
        <CardTitle>{t('settleTitle')}</CardTitle>
        <p className="text-xs text-faint">{t('settleNote')}</p>
        <SettleCreate employeeId={employeeId} defaultTo={lastDay ?? today} />
        {settlements.length > 0 && (
          <ul className="flex flex-col divide-y divide-border">
            {settlements.map((k) => (
              <li key={k.id} className="flex flex-col gap-2 py-3 text-sm" data-settlement>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="num font-bold">{t('settleLine', { year: k.year, from: k.periodFrom, to: k.periodTo })}</span>
                  <Chip tone={k.state === 'FINALIZED' ? 'ok' : k.state === 'DRAFT' ? 'neutral' : 'warn'}>{t(`state.${k.state}`)}</Chip>
                  {k.revision > 1 && <Chip tone="warn">{t('rev', { n: k.revision })}</Chip>}
                </div>
                <dl className="num grid gap-x-8 gap-y-1 md:grid-cols-2">
                  {lines(k.result).map(([key, v]) => (
                    <div key={key} className="flex justify-between gap-3">
                      <dt className="text-muted">{t(`l.${key}`)}</dt>
                      <dd className={key === 'diff' ? 'font-extrabold' : ''}>{v}</dd>
                    </div>
                  ))}
                </dl>
                {k.state === 'WITHDRAWN' && k.reason && <p className="text-xs text-faint">{t('withdrawnNote', { reason: k.reason })}</p>}
                <SettleActions id={k.id} state={k.state} address={k.extra.address} issuedOn={k.extra.issuedOn} />
                {k.state !== 'WITHDRAWN' && (
                  <form action={`/api/admin/payroll/year-end/${k.id}/receipt`} method="get" className="flex flex-wrap items-end gap-2">
                    <select name="copy" defaultValue="1" aria-label={t('copy')} className="min-h-11 rounded-button border border-border bg-bg px-3 lg:min-h-9">
                      {(['1', '2', '3'] as const).map((c) => <option key={c} value={c}>{t(`copies.${c}`)}</option>)}
                    </select>
                    <button type="submit" className="inline-flex min-h-11 items-center rounded-button border border-border bg-bg px-3 font-semibold hover:bg-surface lg:min-h-9">{t('download')}</button>
                    <button type="submit" name="inline" value="1" formTarget="_blank" className="inline-flex min-h-11 items-center rounded-button border border-border bg-bg px-3 font-semibold hover:bg-surface lg:min-h-9">{t('print')}</button>
                  </form>
                )}
              </li>
            ))}
          </ul>
        )}
        <Link prefetch={false} href={`/admin/payroll/leaving/${employeeId}`} className="self-start text-sm font-bold text-primary hover:underline">{t('leavingLink')} ›</Link>
      </Card>
    </>
  );
}
