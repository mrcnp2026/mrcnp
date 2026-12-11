// 급여대장의 직원 한 명 — 지급 · 공제 항목과 계산 근거, 근태 근거, 금액 조정 (PRD v1.3 18.3: 지급·공제 / 근태근거 / 계산검산). 급여 담당 관리자만.
// 자동으로 계산한 금액은 여기서 직접 고치지 않는다 — 조정을 따로 남기고 다시 계산한다.
import { getFormatter, getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Card, CardTitle, Chip, PageShell } from '@/components/ui';
import { getMe } from '@/lib/auth';
import { loadItems } from '@/lib/payroll/data';
import { loadRun, loadStatement } from '@/lib/payroll/run-data';
import { slipTax } from '@/lib/payroll/slip-pdf-response';
import { slipFamilyTemp } from '@/lib/payroll/tax-defaults';
import { createAdminClient } from '@/lib/supabase/admin';
import { OverrideForm } from '../../RunForms';
import { StatementSections } from './StatementSections';
import { ChevronDown } from 'lucide-react';
import { blockerText } from '@/lib/payroll/blocker-text';
import { lastMonthLines } from '@/lib/payroll/check';
import { explainLine } from '@/lib/payroll/explain';

const AUTO_CODES: { code: string; kind: 'PAYMENT' | 'DEDUCTION' }[] = [
  { code: 'BASE', kind: 'PAYMENT' }, { code: 'OVERTIME', kind: 'PAYMENT' }, { code: 'NIGHT', kind: 'PAYMENT' }, { code: 'HOLIDAY', kind: 'PAYMENT' }, { code: 'HOLIDAY_OVER8', kind: 'PAYMENT' }, { code: 'PAID_LEAVE', kind: 'PAYMENT' },
  { code: 'PENSION', kind: 'DEDUCTION' }, { code: 'HEALTH', kind: 'DEDUCTION' }, { code: 'LTC', kind: 'DEDUCTION' }, { code: 'EMPLOYMENT', kind: 'DEDUCTION' }, { code: 'INCOME_TAX', kind: 'DEDUCTION' }, { code: 'LOCAL_TAX', kind: 'DEDUCTION' },
];

export default async function PayStatementPage({ params }: { params: Promise<{ id: string; employeeId: string }> }) {
  const [t, f, me, { id, employeeId }] = await Promise.all([getTranslations('admin.payRuns'), getFormatter(), getMe(), params]);
  if (!me || me.role !== 'admin' || !me.canViewPayroll) return <PageShell><p className="rounded-card bg-warn-tint p-4 text-sm text-warn">{t('forbidden')}</p></PageShell>;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id) || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(employeeId)) notFound();
  const run = await loadRun(id);
  if (!run || run.kind === 'DAILY') notFound(); // 일용 대장은 일용직 화면에서 연다
  const db = createAdminClient();
  const [{ data: p }, { data: mem }, { statement: s, overrides }, items] = await Promise.all([
    db.from('profiles').select('id, name, employee_no').eq('id', employeeId).maybeSingle(),
    db.from('payroll_run_members').select('inclusion_state, exclusion_reason').eq('run_id', id).eq('employee_id', employeeId).maybeSingle(),
    loadStatement(run, employeeId),
    loadItems(),
  ]);
  if (!p || !mem) notFound();
  const tps = await getTranslations('payslip');
  const won = (v: number) => t('won', { n: f.number(v) });
  const label = (code: string, fallback: string) => (t.has(`line.${code}`) ? t(`line.${code}`) : (items.find((x) => x.code === code)?.koName ?? fallback));
  const why = await blockerText();
  const att = (s?.snapshot.attendance ?? null) as { regularMinutes: number; netMinutes: number; payableMinutes: number; approved: { overtime: number; night: number; holidayWithin8: number; holidayOver8: number }; paidLeaveDays: number } | null;
  const hm = (min: number) => t('hm', { h: Math.floor(min / 60), m: min % 60 });
  const final = run.status === 'FINALIZED';
  const codes = [...AUTO_CODES.map((c) => ({ ...c, label: `${label(c.code, c.code)} (${t(c.kind === 'PAYMENT' ? 'kindPay' : 'kindDeduct')})` })), ...items.filter((x) => x.inUse && !AUTO_CODES.some((c) => c.code === x.code)).map((x) => ({ code: x.code, kind: x.kind, label: `${x.koName} (${t(x.kind === 'PAYMENT' ? 'kindPay' : 'kindDeduct')})` }))];
  const section = (kind: 'PAYMENT' | 'DEDUCTION' | 'EMPLOYER') => (s?.lines ?? []).filter((l) => l.kind === kind);
  // 계산근거 문장 · 전월 (개발-68 ②): 문장은 저장된 계산 기록으로만, 전월은 지난달 확정한 정규 대장의 같은 항목
  const te = await getTranslations('payExplain');
  const nf = (n: number, d = 0) => f.number(n, { maximumFractionDigits: d });
  const how = (l: NonNullable<typeof s>['lines'][number]) => explainLine(l, s?.lines ?? [], (k, v) => te(k, v), nf);
  const last = run.kind === 'REGULAR' && s?.state === 'OK' ? (await lastMonthLines(run.periodFrom.slice(0, 7), run.isTest, employeeId)).byEmployee.get(employeeId) ?? null : null;
  const prevOf = (code: string, kind: string) => (last ? last.lines.filter((x) => x.code === code && x.kind === kind).reduce((a, x) => a + x.amount, 0) : null);
  // 전월과 다를 때만 ▲▼ 차이 한 마디 (2026-12-11 의뢰인: 전월 금액까지 늘어놓지 말 것)
  const delta = (now: number, before: number | null) => (before === null || now === before ? '' : `${now > before ? '▲' : '▼'}${f.number(Math.abs(now - before))}`);

  return (
    <PageShell wide>
      <Link prefetch={false} href={`/admin/payroll/runs/${id}`} className="inline-flex min-h-9 items-center self-start text-sm font-medium text-muted">
        ‹ {t('runTitle', { month: run.periodFrom.slice(0, 7) })}
      </Link>
      <div>
        <h1 className="flex flex-wrap items-center gap-2 text-2xl font-bold">
          {p.name}
          {mem.inclusion_state === 'EXCLUDED' ? <Chip>{t('excluded')}</Chip> : !s ? <Chip>{t('notCalculated')}</Chip> : s.state === 'OK' ? <Chip tone="ok">{t('resultOk')}</Chip> : <Chip tone="warn">{t('resultBlocked', { n: s.blockers.filter((b) => !b.warning).length })}</Chip>}
          {s && slipFamilyTemp(s.blockers, s.taxId, s.snapshot) !== null && <Chip tone="warn">{t('familyTempChip')}</Chip>}
        </h1>
        <p className="num pt-1 text-sm text-faint">{p.employee_no}</p>
      </div>
      {s?.state === 'OK' && (
        <a href={`/api/admin/payroll/runs/${id}/pdf?emp=${employeeId}`} className="inline-flex h-8 items-center self-start rounded-button border border-border bg-bg px-3 text-sm font-bold text-muted">
          {t(final ? 'pdfOne' : 'pdfOneDraft')}
        </a>
      )}
      {s && s.blockers.length > 0 && (
        <ul className="flex flex-col gap-1 rounded-card border border-warn bg-warn-tint p-3 text-sm text-warn">
          {s.blockers.map((b, i) => (
            <li key={i}>{why(b)}</li>
          ))}
          {s.state === 'BLOCKED' && (
            <li className="pt-1 text-muted">
              <Link prefetch={false} href={`/admin/payroll/staff/${employeeId}`} className="font-bold text-primary hover:underline">
                {t('toStaffPay')}
              </Link>
              {' · '}
              <Link prefetch={false} href={`/admin/closing?m=${run.periodFrom.slice(0, 7)}${run.isTest ? '' : '&live=1'}`} className="font-bold text-primary hover:underline">
                {t('toClosing')}
              </Link>
            </li>
          )}
        </ul>
      )}

      {s?.state === 'OK' && (
        <>
          <dl className="grid grid-cols-2 gap-3 text-sm md:grid-cols-4">
            {([['colPay', s.pay], ['colDeduction', s.deduction], ['colNet', s.net], ['colEmployer', s.employer]] as const).map(([k, v]) => (
              <div key={k} className="rounded-card border border-border bg-bg p-3">
                <dt className="text-xs text-muted">{t(k)}</dt>
                <dd className="num pt-1 text-lg font-bold">{won(v ?? 0)}</dd>
                {k === 'colNet' && delta(v ?? 0, last?.net ?? null) && <dd className="num pt-0.5 text-xs text-muted">{te('vsPrev', { d: delta(v ?? 0, last?.net ?? null) })}</dd>}
              </div>
            ))}
          </dl>
          {/* 과세 대상 · 비과세 · 보험 기준 (2026-10-22 의뢰인 ②) */}
          {(() => {
            const tx = slipTax(s.snapshot, s.pay);
            const base = (s.snapshot as { totals?: { insuranceBase?: unknown } | null } | null)?.totals?.insuranceBase;
            return tx ? (
              <dl className="num grid grid-cols-3 gap-3 text-sm">
                <div className="rounded-button bg-surface px-3 py-2"><dt className="text-xs text-muted">{tps('taxableTotal')}</dt><dd className="font-bold">{won(tx.taxable)}</dd></div>
                <div className="rounded-button bg-ok-tint px-3 py-2"><dt className="text-xs text-ok">{tps('exemptTotal')}</dt><dd className="font-bold text-ok">{won(tx.exempt)}</dd></div>
                {typeof base === 'number' && <div className="rounded-button bg-surface px-3 py-2"><dt className="text-xs text-muted">{tps('insuranceBase')}</dt><dd className="font-bold">{won(base)}</dd></div>}
              </dl>
            ) : null;
          })()}
          <StatementSections
            group={t('sectionsGroup')}
            sections={(['PAYMENT', 'DEDUCTION', 'EMPLOYER'] as const).map((kind) => ({
              key: kind,
              title: t(`section.${kind}`),
              tab: t(kind === 'PAYMENT' ? 'colPay' : kind === 'DEDUCTION' ? 'colDeduction' : 'colEmployer').replace(/ 합계$/, ''),
              total: won((kind === 'PAYMENT' ? s.pay : kind === 'DEDUCTION' ? s.deduction : s.employer) ?? 0),
              body: (
                <>
                {/* 줄마다 [항목 · 계산근거 문장 | 금액 · 전월] — 표 대신 두 칸이라 폰에서도 옆으로 밀리지 않는다 (2026-12-11) */}
                <ul className="mt-2 flex flex-col text-sm">
                  {section(kind).map((l, i) => (
                    <li key={`${l.code}${i}`} className="flex items-start justify-between gap-4 border-b border-border py-3 last:border-b-0">
                      <div className="min-w-0">
                        <span className="flex flex-wrap items-center gap-1.5 font-bold">
                          {label(l.code.replace(/_EMPLOYER$/, ''), l.label)}
                          {l.source !== 'AUTO' && <Chip tone="warn">{t(`source.${l.source}`)}</Chip>}
                        </span>
                        {how(l) && <span className="num block pt-0.5 text-xs text-muted">{how(l)}</span>}
                      </div>
                      <div className="num shrink-0 text-right">
                        <span className="block font-bold whitespace-nowrap">{won(l.amount)}</span>
                        {last && <span className="block pt-0.5 text-xs whitespace-nowrap text-muted">{delta(l.amount, prevOf(l.code, l.kind))}</span>}
                      </div>
                    </li>
                  ))}
                </ul>
                {section(kind).length === 0 && <p className="p-3 text-sm text-faint">{t('noLines')}</p>}
                </>
              ),
            }))}
          />
        </>
      )}

      {/* 근태 근거 — 확인할 때만 펼친다 (2026-12-12 의뢰인: 명세가 너무 길다) */}
      {att && (
        <Card className="p-0">
          <details className="group">
            <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-2 px-5 [&::-webkit-details-marker]:hidden">
              <h2 className="text-base font-bold text-text">{t('attTitle')}</h2>
              <ChevronDown aria-hidden size={16} className="text-muted transition-transform group-open:rotate-180" />
            </summary>
            <div className="px-5 pb-5">
          <dl className="num grid gap-x-6 gap-y-1 text-sm md:grid-cols-3">
            {([['attRegular', hm(att.regularMinutes)], ['attNet', hm(att.netMinutes)], ['attPayable', hm(att.payableMinutes)], ['attOvertime', hm(att.approved.overtime)], ['attNight', hm(att.approved.night)], ['attHoliday', hm(att.approved.holidayWithin8 + att.approved.holidayOver8)], ['attLeave', t('daysValue', { n: att.paidLeaveDays })]] as const).map(([k, v]) => (
              <div key={k} className="flex justify-between gap-3">
                <dt className="text-muted">{t(k)}</dt>
                <dd>{v}</dd>
              </div>
            ))}
          </dl>
          <p className="pt-2 text-xs text-faint">{t('attNote')}</p>
            </div>
          </details>
        </Card>
      )}

      {!final && mem.inclusion_state === 'INCLUDED' && (
        <Card>
          <CardTitle>{t('ovTitle')}</CardTitle>
          <div className="pt-3">
            <OverrideForm id={id} employeeId={employeeId} codes={codes} active={overrides.map((o) => ({ id: o.id, label: label(o.itemCode, o.itemCode), amount: won(o.proposed), original: o.original === null ? null : won(o.original), reason: o.reason }))} />
          </div>
        </Card>
      )}
    </PageShell>
  );
}
