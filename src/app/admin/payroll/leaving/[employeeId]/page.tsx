// 퇴사 서류 한 번에 보기 (2026-12-09 의뢰인) — 퇴직 정산 · 퇴직소득 영수증 · 중도퇴사 정산 · 근로소득 영수증 · 퇴직증명서 · 지급 기한을 한 화면에. 급여 담당 관리자만.
// 이 화면은 모아 보여 주기만 한다 — 만들기 · 확정은 각 화면에서(퇴직급여 건 · 직원별 급여 › 연말정산 · 퇴사 탭).
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getFormatter, getTranslations } from 'next-intl/server';
import { Card, CardTitle, Chip, PageShell } from '@/components/ui';
import { OFFICE } from '@/config/office';
import { addDays } from '@/lib/calendar';
import { getMe } from '@/lib/auth';
import { loadCases } from '@/lib/payroll/retirement-data';
import { loadSettlements } from '@/lib/payroll/year-end-data';
import { PAY_DEADLINE_DAYS } from '@/lib/retirement-alerts';
import { createAdminClient } from '@/lib/supabase/admin';
import { toKstDate } from '@/lib/time';

const btn = 'inline-flex min-h-11 items-center rounded-button border border-border bg-bg px-3 text-sm font-semibold hover:bg-surface lg:min-h-9';
type Labels = { copy: string; copies: string[]; download: string; print: string };

function ReceiptButtons({ action, label }: { action: string; label: Labels }) {
  return (
    <form action={action} method="get" className="flex flex-wrap items-center gap-2">
      <select name="copy" defaultValue="1" aria-label={label.copy} className="min-h-11 rounded-button border border-border bg-bg px-3 text-sm lg:min-h-9">
        {label.copies.map((c, i) => <option key={c} value={i + 1}>{c}</option>)}
      </select>
      <button type="submit" className={btn}>{label.download}</button>
      <button type="submit" name="inline" value="1" formTarget="_blank" className={btn}>{label.print}</button>
    </form>
  );
}

export default async function LeavingPage({ params }: { params: Promise<{ employeeId: string }> }) {
  const [t, f, me, { employeeId }] = await Promise.all([getTranslations('leaving'), getFormatter(), getMe(), params]);
  if (!me || me.role !== 'admin' || !me.canViewPayroll) return <PageShell><p className="rounded-card bg-warn-tint p-4 text-sm text-warn">{t('forbidden')}</p></PageShell>;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(employeeId)) notFound();
  const db = createAdminClient();
  const { data: p } = await db.from('profiles').select('name, employee_no').eq('id', employeeId).maybeSingle();
  const testViewer = !!me.employeeNo?.startsWith('e2e-');
  if (!p || !!(p.employee_no as string | null)?.startsWith('e2e-') !== testViewer) notFound();
  const [{ data: emp }, cases, settlements, { data: certs }] = await Promise.all([
    db.from('staff_employment_periods').select('starts_on, ends_on').eq('employee_id', employeeId).eq('active', true).order('starts_on', { ascending: false }).limit(1),
    // 거둔 건은 빼고 보인다 — 이력은 각 화면에 남아 있다
    loadCases({ practice: OFFICE.practiceMode, testViewer }).then((all) => all.filter((k) => k.employeeId === employeeId && k.kind !== 'ESTIMATE' && k.state !== 'WITHDRAWN')),
    loadSettlements(employeeId, OFFICE.practiceMode).then((all) => all.filter((s) => s.state !== 'WITHDRAWN')),
    db.from('certificate_issues').select('id, state').eq('employee_id', employeeId).eq('kind', 'RETIREMENT'),
  ]);
  const today = toKstDate(new Date());
  const startsOn = (emp?.[0]?.starts_on as string | undefined) ?? null, endsOn = (emp?.[0]?.ends_on as string | undefined) ?? null;
  const deadline = endsOn ? addDays(endsOn, PAY_DEADLINE_DAYS) : null; // 퇴직금 지급 기한 (지급 기한 알림과 같은 기준)
  const final = cases.find((k) => k.kind === 'FINAL' && k.state === 'FINALIZED');
  const paidOn = final?.receipt.paidOn ?? null;
  const settled = settlements.find((s) => s.state === 'FINALIZED');
  const issued = (certs ?? []).filter((c) => c.state === 'ISSUED').length;
  const won = (v: number) => t('won', { n: f.number(v) });
  const diff = (v: number) => (v < 0 ? t('refund', { n: f.number(-v) }) : t('owe', { n: f.number(v) }));
  const label: Labels = { copy: t('copy'), copies: [t('copies.1'), t('copies.2'), t('copies.3')], download: t('download'), print: t('print') };
  const steps: { key: string; done: boolean; note: string }[] = [
    { key: 'retirement', done: !!final, note: final ? won(final.amount ?? 0) : t('notYet') },
    { key: 'paid', done: !!paidOn, note: paidOn ? t('paidOn', { date: paidOn }) : deadline ? `${t('deadline', { date: deadline })}${today > deadline ? ` · ${t('late')}` : ''}` : t('noEnd') },
    { key: 'yearEnd', done: !!settled, note: settled ? diff(settled.result.diffTax) : t('notYet') },
    { key: 'certificate', done: issued > 0, note: issued ? t('certCount', { n: issued }) : t('notYet') },
  ];

  return (
    <PageShell wide>
      <Link prefetch={false} href={`/admin/payroll/staff/${employeeId}?tab=yearEnd`} className="inline-flex min-h-9 items-center self-start text-sm font-medium text-muted">‹ {t('back')}</Link>
      <div>
        <h1 className="text-2xl font-bold">{t('title', { name: p.name as string })}</h1>
        <p className="num pt-1 text-sm text-faint">{t('period', { from: startsOn ?? '—', to: endsOn ?? t('stillEmployed') })}</p>
      </div>

      <Card className="flex flex-col gap-2">
        <CardTitle>{t('checkTitle')}</CardTitle>
        <ol className="flex flex-col divide-y divide-border text-sm" data-leaving-steps>
          {steps.map((s, i) => (
            <li key={s.key} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
              <span className="num w-5 shrink-0 font-bold text-muted">{i + 1}</span>
              <span className="min-w-0 flex-1 font-semibold">{t(`step.${s.key}`)}</span>
              <span className="num text-muted">{s.note}</span>
              <Chip tone={s.done ? 'ok' : 'warn'}>{t(s.done ? 'done' : 'todo')}</Chip>
            </li>
          ))}
        </ol>
      </Card>

      <Card className="flex flex-col gap-3">
        <CardTitle aside={<Link prefetch={false} href={`/admin/payroll/retirement?emp=${employeeId}&kind=FINAL${endsOn ? `&to=${endsOn}` : ''}`} className="text-sm font-semibold text-primary">{t('newRetirement')} ›</Link>}>{t('retirementTitle')}</CardTitle>
        {cases.length === 0 ? <p className="text-sm text-faint">{t('none')}</p> : (
          <ul className="flex flex-col divide-y divide-border text-sm">
            {cases.map((k) => (
              <li key={k.id} className="flex flex-col gap-2 py-2">
                <div className="flex flex-wrap items-center gap-2">
                  <Link prefetch={false} href={`/admin/payroll/retirement/${k.id}`} className="num font-bold text-primary hover:underline">{t('caseLine', { from: k.periodFrom, to: k.periodTo })}</Link>
                  <Chip tone={k.state === 'FINALIZED' ? 'ok' : k.state === 'DRAFT' ? 'neutral' : 'warn'}>{t(`state.${k.state}`)}</Chip>
                  <span className="num text-muted">{k.amount === null ? t('noAmount') : won(k.amount)}</span>
                </div>
                {k.amount !== null && k.state !== 'WITHDRAWN' && (
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs text-muted">{t('retirementReceipt')}</span>
                    <ReceiptButtons action={`/api/admin/payroll/retirement/${k.id}/receipt`} label={label} />
                    <a href={`/api/admin/payroll/retirement/${k.id}/pdf`} className={btn}>{t('calcSheet')}</a>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card className="flex flex-col gap-3">
        <CardTitle aside={<Link prefetch={false} href={`/admin/payroll/staff/${employeeId}?tab=yearEnd#settle`} className="text-sm font-semibold text-primary">{t('newYearEnd')} ›</Link>}>{t('yearEndTitle')}</CardTitle>
        {settlements.length === 0 ? <p className="text-sm text-faint">{t('none')}</p> : (
          <ul className="flex flex-col divide-y divide-border text-sm">
            {settlements.map((s) => (
              <li key={s.id} className="flex flex-col gap-2 py-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="num font-bold">{t('settleLine', { year: s.year, from: s.periodFrom, to: s.periodTo })}</span>
                  <Chip tone={s.state === 'FINALIZED' ? 'ok' : s.state === 'DRAFT' ? 'neutral' : 'warn'}>{t(`state.${s.state}`)}</Chip>
                  <span className="num text-muted">{diff(s.result.diffTax)}</span>
                </div>
                {s.state !== 'WITHDRAWN' && (
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs text-muted">{t('earnedReceipt')}</span>
                    <ReceiptButtons action={`/api/admin/payroll/year-end/${s.id}/receipt`} label={label} />
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card className="flex flex-col gap-2">
        <CardTitle aside={<Link prefetch={false} href="/admin/certificates" className="text-sm font-semibold text-primary">{t('certLink')} ›</Link>}>{t('certTitle')}</CardTitle>
        <p className="text-sm text-muted">{issued ? t('certCount', { n: issued }) : t('certNone')}</p>
      </Card>
      <p className="text-xs text-faint">{t('note')}</p>
    </PageShell>
  );
}
