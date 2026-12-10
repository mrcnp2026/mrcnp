// 퇴사 서류 한 번에 보기 (2026-12-09 의뢰인) — 퇴직 정산 · 퇴직소득 영수증 · 중도퇴사 정산 · 근로소득 영수증 · 퇴직증명서 · 지급 기한을 한 화면에. 급여 담당 관리자만.
// 2026-12-10 단계형(의뢰인: 구구절절 대신 순서대로): ① 퇴직 정산 → ② 퇴직금 지급 → ③ 중도퇴사 정산 → ④ 퇴직증명서.
// 단계마다 카드 하나 — 끝났으면 결과와 서류 내려받기, 아니면 그 일을 하는 화면으로 가는 단추(지금 단계만 주 단추).
// 이 화면은 모아 보여 주기만 한다 — 만들기 · 확정은 각 화면에서(퇴직급여 건 · 직원별 급여 › 연말정산 · 퇴사 탭).
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getFormatter, getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';
import { HelpTip } from '@/components/Help';
import { Steps } from '@/components/listframe';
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
const go = (primary: boolean) => `inline-flex min-h-11 items-center self-start rounded-button px-4 text-sm font-bold lg:min-h-10 ${primary ? 'bg-primary text-on-primary' : 'border border-border bg-bg text-primary'}`;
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

/** 단계 카드 — 번호 · 이름 · 끝/남음, 아래에 결과 한 줄과 할 일 */
function StepCard({ n, title, done, doneLabel, todoLabel, children }: { n: number; title: string; done: boolean; doneLabel: string; todoLabel: string; children: ReactNode }) {
  return (
    <Card className="flex flex-col gap-3">
      <CardTitle aside={<Chip tone={done ? 'ok' : 'neutral'}>{done ? doneLabel : todoLabel}</Chip>}>
        <span className="num pr-1.5 text-muted">{n}</span>
        {title}
      </CardTitle>
      {children}
    </Card>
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
  const finalDraft = cases.find((k) => k.kind === 'FINAL' && k.state === 'DRAFT');
  const otherCases = cases.filter((k) => k !== final && k !== finalDraft);
  const paidOn = final?.receipt.paidOn ?? null;
  const settled = settlements.find((s) => s.state === 'FINALIZED');
  const settleDraft = settlements.find((s) => s.state === 'DRAFT');
  const issued = (certs ?? []).filter((c) => c.state === 'ISSUED').length;
  const won = (v: number) => t('won', { n: f.number(v) });
  const diff = (v: number) => (v < 0 ? t('refund', { n: f.number(-v) }) : t('owe', { n: f.number(v) }));
  const label: Labels = { copy: t('copy'), copies: [t('copies.1'), t('copies.2'), t('copies.3')], download: t('download'), print: t('print') };
  const late = !paidOn && !!deadline && today > deadline;
  const done = [!!final, !!paidOn, !!settled, issued > 0];
  const at = done.findIndex((d) => !d);
  const notes = [
    final ? won(final.amount ?? 0) : finalDraft ? t('flow.draft') : t('notYet'),
    paidOn ? t('paidOn', { date: paidOn }) : deadline ? `${t('deadline', { date: deadline })}${late ? ` · ${t('late')}` : ''}` : t('noEnd'),
    settled ? diff(settled.result.diffTax) : settleDraft ? t('flow.draft') : t('notYet'),
    issued ? t('certCount', { n: issued }) : t('notYet'),
  ];
  const keys = ['retirement', 'paid', 'yearEnd', 'certificate'] as const;
  const card = (i: number, children: ReactNode) => <StepCard n={i + 1} title={t(`step.${keys[i]}`)} done={done[i]} doneLabel={t('done')} todoLabel={t('todo')}>{children}</StepCard>;

  return (
    <PageShell wide>
      <Link prefetch={false} href={`/admin/payroll/staff/${employeeId}?tab=yearEnd`} className="inline-flex min-h-9 items-center self-start text-sm font-medium text-muted">‹ {t('back')}</Link>
      <div>
        <h1 className="flex flex-wrap items-center gap-x-1 text-2xl font-bold">{t('title', { name: p.name as string })}<HelpTip>{t('note')}</HelpTip></h1>
        <p className="num pt-1 text-sm text-faint">{t('period', { from: startsOn ?? '—', to: endsOn ?? t('stillEmployed') })}</p>
      </div>
      <div data-leaving-steps>
        <Steps label={t('flow.stepsLabel')} steps={keys.map((k, i) => ({ key: k, label: t(`step.${k}`), note: notes[i], state: done[i] && (at === -1 || i < at) ? 'done' : i === at ? 'now' : 'todo' }))} />
      </div>

      {card(0, final ? (
        <>
          <p className="num text-2xl font-extrabold">{won(final.amount ?? 0)}</p>
          <div className="flex flex-wrap items-center gap-2">
            <ReceiptButtons action={`/api/admin/payroll/retirement/${final.id}/receipt`} label={label} />
            <a href={`/api/admin/payroll/retirement/${final.id}/pdf`} className={btn}>{t('calcSheet')}</a>
            <Link prefetch={false} href={`/admin/payroll/retirement/${final.id}`} className="inline-flex min-h-11 items-center px-1 text-sm font-semibold text-primary hover:underline lg:min-h-9">{t('flow.open')} ›</Link>
          </div>
        </>
      ) : finalDraft ? (
        <Link prefetch={false} href={`/admin/payroll/retirement/${finalDraft.id}`} className={go(at === 0)}>{t('flow.continue')}</Link>
      ) : (
        <Link prefetch={false} href={`/admin/payroll/retirement?emp=${employeeId}&kind=FINAL${endsOn ? `&to=${endsOn}` : ''}#new`} className={go(at === 0)}>{t('flow.startRetirement')}</Link>
      ))}

      {card(1, paidOn ? (
        <p className="num text-sm text-ok">{t('paidOn', { date: paidOn })}</p>
      ) : (
        <div className="flex flex-col gap-1 text-sm">
          <p className={`num ${late ? 'font-bold text-warn' : 'text-muted'}`}>{notes[1]}</p>
          <p className={final ? 'text-warn' : 'text-muted'}>{t(final ? 'flow.paidMissing' : 'flow.paidHow')}</p>
        </div>
      ))}

      {card(2, settled ? (
        <>
          <p className="num text-lg font-bold">{diff(settled.result.diffTax)}</p>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-muted">{t('earnedReceipt')}</span>
            <ReceiptButtons action={`/api/admin/payroll/year-end/${settled.id}/receipt`} label={label} />
          </div>
        </>
      ) : (
        <Link prefetch={false} href={`/admin/payroll/staff/${employeeId}?tab=yearEnd#settle`} className={go(at === 2)}>{t(settleDraft ? 'flow.continue' : 'flow.startYearEnd')}</Link>
      ))}

      {card(3, issued ? (
        <p className="text-sm text-ok">{t('certCount', { n: issued })} <Link prefetch={false} href="/admin/certificates" className="pl-1 font-semibold text-primary hover:underline">{t('certLink')} ›</Link></p>
      ) : (
        <Link prefetch={false} href="/admin/certificates" className={go(at === 3)}>{t('flow.issueCert')}</Link>
      ))}

      {otherCases.length > 0 && (
        <details className="text-sm">
          <summary className="flex min-h-11 cursor-pointer items-center font-bold text-primary lg:min-h-9">{t('flow.others')} · {otherCases.length}</summary>
          <ul className="flex flex-col divide-y divide-border">
            {otherCases.map((k) => (
              <li key={k.id} className="flex flex-wrap items-center gap-2 py-2">
                <Link prefetch={false} href={`/admin/payroll/retirement/${k.id}`} className="num font-bold text-primary hover:underline">{t('caseLine', { from: k.periodFrom, to: k.periodTo })}</Link>
                <Chip tone={k.state === 'FINALIZED' ? 'ok' : 'neutral'}>{t(`state.${k.state}`)}</Chip>
                <span className="num text-muted">{k.amount === null ? t('noAmount') : won(k.amount)}</span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </PageShell>
  );
}
