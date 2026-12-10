'use client';
// 퇴직 정산 단계 화면의 조작부 (2026-12-10 의뢰인: 구구절절 안내 대신 처음 쓰는 사람도 따라가는 단계형, 오류는 나올 수 없게).
//   ② AmountForm: 앱이 채운 퇴직금을 확인하고 「정산 시작」(건 만들기)
//   ③ ④ CaseFlow: 세금 · IRP(퇴직소득세는 자동 계산) → 「저장하고 확정」 한 번
// 틀릴 수 있는 칸을 줄였다 — 마지막 근무일은 ①에서 정해 고정, 3개월 일수는 달력으로 계산(예외 칸에서만 고침), 시작일은 마지막 근무일 뒤를 고를 수 없음.
// 할 수 없는 단추는 누른 뒤 오류를 띄우지 않고 미리 막고 그 자리에 이유 한 줄. 서버 검사는 그대로 둔다(마지막 방어).
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useState, type ReactNode } from 'react';
import { callApi } from '@/components/client-api';
import { ErrorNote } from '@/components/ErrorNote';
import { Button, Card, CardTitle, Chip } from '@/components/ui';
import type { Sources } from '@/lib/payroll/retirement-data';
import { calcRetirement, last3Months, toRetirementInput, type RetirementInput, type RetirementResult } from '@/lib/payroll/retirement';
import { receiptTax, RECEIPT_REASONS, toReceiptInput, type ReceiptInput } from '@/lib/payroll/retirement-tax';

const field = 'num min-h-11 w-full rounded-button border border-border bg-bg px-3 text-sm lg:min-h-9';
const text = field.replace('num ', '');
const summary = 'flex min-h-11 cursor-pointer items-center text-sm font-bold text-primary lg:min-h-9';
type Err = { code: string; requestId?: string } | null;
const comma = (v: string) => (v === '' ? '' : Number(v).toLocaleString('ko-KR')); // 칸에는 쉼표를 찍어 보이고, 값은 숫자만 둔다
const API = '/api/admin/payroll/retirement';

function useCall() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<Err>(null);
  const send = async <T,>(body: Record<string, unknown>): Promise<T | null> => {
    setBusy(true);
    setErr(null);
    const r = await callApi<T>(API, body);
    setBusy(false);
    if (!r.ok) {
      setErr(r);
      return null;
    }
    router.refresh();
    return r.data;
  };
  return { busy, err, send, router };
}

const BASIC = ['bonus1y', 'leavePay1y'] as const;
const EXCEPT = ['leaveDays3m', 'leaveWage3m', 'ordinaryDaily', 'excludedDays', 'departureInsurance', 'days3m'] as const;
type NumKey = 'wage3m' | (typeof BASIC)[number] | (typeof EXCEPT)[number];
type Draft = Record<NumKey, string> & { periodFrom: string; periodTo: string; shortWeek: boolean };
const toDraft = (i: RetirementInput): Draft => ({ periodFrom: i.periodFrom ?? '', periodTo: i.periodTo ?? '', wage3m: i.wage3m?.toString() ?? '', days3m: (i.days3m ?? (i.periodTo ? last3Months(i.periodTo).days : '')).toString(), bonus1y: i.bonus1y ? String(i.bonus1y) : '', leavePay1y: i.leavePay1y ? String(i.leavePay1y) : '', ordinaryDaily: i.ordinaryDaily?.toString() ?? '', excludedDays: i.excludedDays ? String(i.excludedDays) : '', departureInsurance: i.departureInsurance?.toString() ?? '', leaveDays3m: i.leaveDays3m ? String(i.leaveDays3m) : '', leaveWage3m: i.leaveWage3m ? String(i.leaveWage3m) : '', shortWeek: i.shortWeek === true });

/** 퇴직금 값 칸 — 3개월 임금(달마다 출처) · 시작일 · 상여 · 연차수당, 예외는 접어 둔다 */
function useDraft(initial: RetirementInput) {
  const [d, setD] = useState<Draft>(toDraft(initial));
  const [dirty, setDirty] = useState(false);
  const set = (k: keyof Draft, v: string | boolean) => {
    setDirty(true);
    setD((x) => ({ ...x, [k]: v }));
  };
  const input = toRetirementInput(d);
  return { d, set, input, r: calcRetirement(input), dirty, setDirty };
}

function AmountFields({ d, set, sources, fromNone }: { d: Draft; set: (k: keyof Draft, v: string | boolean) => void; sources?: Sources | null; fromNone?: boolean }) {
  const t = useTranslations('admin.retirement');
  const parts = sources?.wageParts ?? [];
  const num = (k: NumKey, label = t(`f.${k}`)) => (
    <label key={k} className="flex flex-col gap-1">
      <span className="font-bold">{label}</span>
      <input name={k} inputMode="numeric" value={comma(d[k])} onChange={(e) => set(k, e.target.value.replace(/[^\d]/g, ''))} className={field} autoComplete="off" />
    </label>
  );
  const exceptOpen = EXCEPT.some((k) => k !== 'days3m' && d[k] !== '') || d.shortWeek || (d.periodTo !== '' && d.days3m !== String(last3Months(d.periodTo).days));
  return (
    <div className="flex flex-col gap-4 text-sm">
      {/* 3개월 임금 — 달마다 어디서 나온 숫자인지, 맨 아래 합계 칸만 고친다 */}
      <div className="flex flex-col gap-2" data-wage-parts>
        <p className="font-bold">{t('flow.wageTitle')}</p>
        {parts.length > 0 && (
          <ul className="num flex flex-col divide-y divide-border rounded-button border border-border">
            {parts.map((w) => (
              <li key={w.month} className="flex min-h-10 items-center gap-2 px-3">
                <span className="whitespace-nowrap">{w.month}</span>
                {w.days < w.monthDays && <span className="hidden text-xs whitespace-nowrap text-faint sm:inline">{w.days}/{w.monthDays}</span>}
                <Chip tone={w.source === 'payroll' ? 'ok' : w.source === 'contract' ? 'warn' : 'neutral'}>{t(`flow.src.${w.source ?? 'none'}`)}</Chip>
                <span className="ml-auto shrink-0">{w.amount === null ? '—' : w.amount.toLocaleString('ko-KR')}</span>
              </li>
            ))}
          </ul>
        )}
        <label className="flex items-center gap-3">
          <span className="shrink-0 font-bold">{t('flow.total')}</span>
          <input name="wage3m" inputMode="numeric" value={comma(d.wage3m)} onChange={(e) => set('wage3m', e.target.value.replace(/[^\d]/g, ''))} className={`${field} text-right`} autoComplete="off" aria-label={t('f.wage3m')} />
        </label>
        {parts.some((w) => w.source === null) ? <p className="text-warn">{t('flow.noneWarn')}</p> : parts.some((w) => w.source === 'contract') && <p className="text-warn">{t('flow.estWarn')}</p>}
      </div>
      <div className="grid gap-3 md:grid-cols-3">
        <label className="flex flex-col gap-1">
          <span className="font-bold">{t('f.periodFrom')}</span>
          <input type="date" required value={d.periodFrom} max={d.periodTo || undefined} onChange={(e) => set('periodFrom', e.target.value)} className={field} />
          {fromNone && !d.periodFrom && <span className="text-xs text-warn">{t('flow.fromNone')}</span>}
        </label>
        {BASIC.map((k) => num(k))}
      </div>
      {(sources?.undecided?.length ?? 0) > 0 && <p className="text-warn">{t('kindUndecided', { names: sources!.undecided!.join(', ') })}</p>}
      <details className="group" open={exceptOpen} data-except>
        <summary className={summary}>{t('flow.exceptions')}</summary>
        <div className="grid gap-3 pt-2 md:grid-cols-3">{EXCEPT.map((k) => num(k))}</div>
        {d.periodTo && <p className="pt-1 text-xs text-faint">{t('flow.days3mAuto', { n: last3Months(d.periodTo).days })}</p>}
        <label className="flex min-h-11 items-center gap-2 pt-2">
          <input type="checkbox" name="shortWeek" checked={d.shortWeek} onChange={(e) => set('shortWeek', e.target.checked)} className="size-5 accent-primary" />
          <span className="font-bold">{t('f.shortWeek')}</span>
        </label>
      </details>
    </div>
  );
}

/** 결과 한 덩어리 — 큰 숫자 하나. 대상이 아니거나 빠진 값이 있으면 그 이유 한 줄 */
function AmountResult({ r, aside }: { r: RetirementResult; aside?: ReactNode }) {
  const t = useTranslations('admin.retirement');
  const n = (v: number | string) => Number(v).toLocaleString('ko-KR', { maximumFractionDigits: 0 });
  const blocked = r.missing.find((m) => m === 'under_one_year' || m === 'short_week');
  return (
    <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-1 rounded-card bg-surface p-4" data-check>
      <div className="flex flex-col gap-1">
        <span className="text-sm text-muted">{t('flow.amount')}</span>
        {r.amount !== null ? (
          <span className="num text-3xl font-extrabold">{t('won', { n: n(r.amount) })}</span>
        ) : (
          <span className="text-xl font-bold text-muted">{blocked ? t('flow.notEligible') : t('noAmountShort')}</span>
        )}
        {r.amount !== null && r.serviceDays !== null && r.averageDaily !== null && (
          <span className="num text-sm text-muted">
            {t('flow.amountLine', { days: n(r.serviceDays), daily: Number(r.dailyUsed ?? r.averageDaily).toLocaleString('ko-KR', { maximumFractionDigits: 2 }) })}
            {r.usedOrdinary && ` · ${t('flow.usedOrdinary')}`}
          </span>
        )}
        {r.amount !== null && r.companyPays != null && <span className="num text-sm">{t('cCompanyPays')} {t('won', { n: n(r.companyPays) })}</span>}
        {r.amount === null && r.missing[0] && <span className={blocked ? 'text-sm text-muted' : 'text-sm text-warn'}>{t(`flow.why.${blocked ?? r.missing[0]}`)}</span>}
      </div>
      {aside}
    </div>
  );
}

/** ② 퇴직금 확인 → 정산 시작 (건 만들기) */
export function AmountForm({ employeeId, kind, initial, sources, live }: { employeeId: string; kind: string; initial: RetirementInput; sources: Sources | null; live?: boolean }) {
  const t = useTranslations('admin.retirement');
  const { busy, err, send, router } = useCall();
  const { d, set, input, r } = useDraft(initial);
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={async (e) => {
        e.preventDefault();
        const made = await send<{ id: string }>({ action: 'create', employeeId, kind, input, ...(live ? { live: true } : {}) });
        if (made) router.push(`/admin/payroll/retirement/${made.id}`);
      }}
    >
      <AmountResult r={r} />
      {(input.leaveDays3m ?? 0) > 0 && <p className="text-sm text-muted">{t('flow.autoLeave', { days: input.leaveDays3m ?? 0, names: (sources?.leaveNames ?? []).join(', ') })}</p>}
      <AmountFields d={d} set={set} sources={sources} fromNone={sources?.joinedFrom === null} />
      {err && <ErrorNote code={err.code} requestId={err.requestId} namespace="admin.retirement" />}
      <div className="flex flex-wrap items-center gap-3 border-t border-border pt-4">
        <Button type="submit" disabled={busy || r.amount === null}>{t('flow.start')}</Button>
      </div>
    </form>
  );
}

/** ③ 세금 · IRP → ④ 확정. 퇴직소득세는 자동 계산값을 그대로 쓰고, 세무사 값이 다를 때만 직접 넣는다 */
export function CaseFlow({ id, kind, initial, sources, tax, receipt, docs }: { id: string; kind: string; initial: RetirementInput; sources: Sources | null; tax: { amount: number | null; basis: string | null }; receipt: ReceiptInput; docs?: ReactNode }) {
  const t = useTranslations('admin.retirement');
  const tr = useTranslations('admin.retirement.receipt');
  const { busy, err, send } = useCall();
  const { d, set, input, r, dirty, setDirty } = useDraft(initial);
  const [rc, setRc] = useState<Record<string, unknown>>({ ...receipt, reason: receipt.reason ?? (kind === 'INTERIM' ? 'INTERIM' : 'VOLUNTARY') });
  const [irpOn, setIrpOn] = useState(receipt.irpAmount != null);
  const rcIn = toReceiptInput({ ...rc, irpAmount: irpOn ? rc.irpAmount || r.amount : null, irpDepositedOn: irpOn ? rc.irpDepositedOn || rc.paidOn || null : null });
  const tx = receiptTax(r.amount, input.periodFrom, input.periodTo, rcIn);
  const calc = tx ? tx.withheldIncomeTax + tx.withheldLocalTax : null;
  // 처음 열 때 저장된 세액이 계산값과 다르면(세무사 값) 직접 넣기를 켠 채로 연다
  const [manual, setManual] = useState(() => {
    const t0 = receiptTax(calcRetirement(initial).amount, initial.periodFrom, initial.periodTo, receipt);
    return tax.amount !== null && tax.amount !== (t0 ? t0.withheldIncomeTax + t0.withheldLocalTax : null);
  });
  const [taxAmount, setTaxAmount] = useState(tax.amount?.toString() ?? '');
  const [taxBasis, setTaxBasis] = useState(tax.basis ?? '');
  const [confirm, setConfirm] = useState(false);
  const [saved, setSaved] = useState(false);
  const touch = () => { setDirty(true); setSaved(false); };
  const setR = (k: string, v: unknown) => { touch(); setRc({ ...rc, [k]: v }); };
  const n = (v: number) => v.toLocaleString('ko-KR');
  const body = {
    action: 'update', id, input, receipt: rcIn,
    taxAmount: manual ? taxAmount : calc === null ? '' : String(calc),
    taxBasis: manual ? taxBasis : tx ? tr('basisCalc', { income: n(tx.withheldIncomeTax), local: n(tx.withheldLocalTax) }) : '',
  };
  // 확정을 막는 이유 — 누른 뒤 오류 대신 단추 옆 한 줄
  const block = r.amount === null ? t(`flow.why.${r.missing[0] ?? 'wage3m'}`) : manual && taxAmount !== '' && taxBasis.trim().length < 2 ? t('flow.needBasis') : null;
  const save = async () => { if (await send(body)) { setDirty(false); setSaved(true); return true; } return false; };
  const str = (k: string) => (rc[k] === null || rc[k] === undefined ? '' : String(rc[k]));
  const input1 = (k: string, type: 'text' | 'date' | 'num' = 'text', span = '') => (
    <label key={k} className={`flex flex-col gap-1 ${span}`}>
      <span className="font-bold">{tr(k)}</span>
      <input type={type === 'date' ? 'date' : 'text'} inputMode={type === 'num' ? 'numeric' : undefined} value={type === 'num' ? comma(str(k)) : str(k)} maxLength={200} onChange={(e) => setR(k, type === 'num' ? e.target.value.replace(/[^\d]/g, '') : e.target.value)} className={type === 'text' ? text : field} autoComplete="off" />
    </label>
  );
  return (
    <>
      <Card className="flex flex-col gap-3">
        <CardTitle help={t('formula')}>{t('flow.s2')}</CardTitle>
        <AmountResult r={r} />
        <details className="text-sm" open={r.amount === null}>
          <summary className={summary}>{t('flow.editAmount')}</summary>
          <div className="pt-2">
            <AmountFields d={d} set={(k, v) => { touch(); set(k, v); }} sources={sources} />
          </div>
        </details>
      </Card>
      {kind !== 'ESTIMATE' && (
        <Card className="flex flex-col gap-4 text-sm">
          <CardTitle help={tr('note')}>{t('flow.s3')}</CardTitle>
          <div className="grid gap-3 md:grid-cols-3">
            <label className="flex flex-col gap-1">
              <span className="font-bold">{tr('reason')}</span>
              <select value={str('reason')} onChange={(e) => setR('reason', e.target.value)} className={text}>
                {RECEIPT_REASONS.map((k) => <option key={k} value={k}>{tr(`reasons.${k}`)}</option>)}
              </select>
            </label>
            {input1('paidOn', 'date')}
            <label className="flex min-h-11 items-center gap-2 self-end">
              <input type="checkbox" name="irpOn" checked={irpOn} onChange={(e) => { touch(); setIrpOn(e.target.checked); }} className="size-5 accent-primary" />
              <span className="font-bold">{tr('irpOn')}</span>
            </label>
          </div>
          {/* 세금 결과 — 지금 떼는 세금을 크게, 나머지는 한 줄씩 */}
          <div className="flex flex-col gap-1 rounded-card bg-surface p-4" data-tax>
            <span className="flex items-center gap-2 text-muted">{t('flow.taxTitle')}{!manual && tx && <Chip tone="ok">{t('flow.taxAuto')}</Chip>}</span>
            {tx ? (
              <>
                <span className="num text-2xl font-extrabold">{tr('withheld')} {t('won', { n: n(manual && taxAmount !== '' ? Number(taxAmount) : tx.withheldIncomeTax + tx.withheldLocalTax) })}</span>
                <span className="num text-muted">
                  {tr('incomeTax')} {n(tx.reportTax)} · {tr('localTax')} {n(tx.localTax)}
                  {tx.prepaidTax ? ` · ${tr('prepaid')} ${n(tx.prepaidTax)}` : ''}
                  {irpOn ? ` · ${tr('deferred')} ${n(tx.deferredIncomeTax + tx.deferredLocalTax)}` : ''}
                </span>
              </>
            ) : (
              <span className="text-muted">{tr(r.amount !== null && rcIn.executive ? 'executiveNoTax' : 'noTax')}</span>
            )}
          </div>
          <details className="flex flex-col" data-tax-more open={!!(rcIn.interimPay || rcIn.excludedMonths || rcIn.addedMonths || rcIn.executive) || manual}>
            <summary className={summary}>{t('flow.exceptions')}</summary>
            <div className="flex flex-col gap-3 pt-2">
              <label className="flex min-h-11 items-center gap-2">
                <input type="checkbox" checked={manual} onChange={(e) => { touch(); setManual(e.target.checked); if (e.target.checked && taxAmount === '' && calc !== null) setTaxAmount(String(calc)); }} className="size-5 accent-primary" />
                <span className="font-bold">{t('flow.taxManualOn')}</span>
              </label>
              {manual && (
                <div className="grid gap-3 md:grid-cols-3">
                  <label className="flex flex-col gap-1">
                    <span className="font-bold">{t('flow.taxManual')}</span>
                    <input name="taxAmount" inputMode="numeric" value={comma(taxAmount)} onChange={(e) => { touch(); setTaxAmount(e.target.value.replace(/[^\d]/g, '')); }} className={field} autoComplete="off" />
                  </label>
                  <label className="flex flex-col gap-1 md:col-span-2">
                    <span className="font-bold">{t('flow.taxBasis')}</span>
                    <input name="taxBasis" maxLength={300} value={taxBasis} onChange={(e) => { touch(); setTaxBasis(e.target.value); }} className={text} autoComplete="off" />
                  </label>
                </div>
              )}
              <label className="flex min-h-11 items-center gap-2">
                <input type="checkbox" checked={rc.executive === true} onChange={(e) => setR('executive', e.target.checked)} className="size-5 accent-primary" />
                <span className="font-bold">{tr('executive')}</span>
              </label>
              <div className="grid gap-3 md:grid-cols-3">
                {rc.executive === true && input1('execLimit', 'num')}
                {input1('excludedMonths', 'num')}
                {input1('addedMonths', 'num')}
                {input1('interimPay', 'num')}
                {input1('interimTax', 'num')}
                {input1('interimFrom', 'date')}
                {input1('interimTo', 'date')}
                {input1('interimPaidOn', 'date')}
              </div>
            </div>
          </details>
          <details data-receipt-more>
            <summary className={summary}>{tr('optional')}</summary>
            <div className="grid gap-3 pt-2 md:grid-cols-3">
              {input1('address', 'text', 'md:col-span-2')}
              {input1('issuedOn', 'date')}
              {irpOn && (
                <>
                  {input1('irpInstitution')}
                  {input1('irpBizNo')}
                  {input1('irpAccount')}
                  {input1('irpDepositedOn', 'date')}
                  {input1('irpAmount', 'num')}
                </>
              )}
            </div>
          </details>
        </Card>
      )}
      <Card className="flex flex-col gap-3 text-sm">
        <CardTitle>{t('flow.s4')}</CardTitle>
        {err && <ErrorNote code={err.code} requestId={err.requestId} namespace="admin.retirement" />}
        {confirm ? (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-warn">{t('finalizeConfirm')}</span>
            <Button type="button" disabled={busy} onClick={async () => { if ((await save()) && (await send({ action: 'finalize', id }))) setConfirm(false); }}>{t('finalizeYes')}</Button>
            <Button type="button" variant="outline" disabled={busy} onClick={() => setConfirm(false)}>{t('cancel')}</Button>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-3">
            {kind !== 'ESTIMATE' && <Button type="button" disabled={busy || block !== null} onClick={() => setConfirm(true)}>{t('flow.finalizeDo')}</Button>}
            <Button type="button" variant="outline" disabled={busy || !dirty} onClick={save}>{t('flow.saveDraft')}</Button>
            {saved && !dirty && <span role="status" className="text-ok">{t('saved')}</span>}
            {block && <span className="text-warn">{block}</span>}
          </div>
        )}
        {/* 저장한 값으로 서류를 미리 본다 — 고치는 중이면 저장한 뒤에 */}
        {!dirty && docs}
      </Card>
    </>
  );
}

/** 거두기 · 새 판 — 화면 맨 아래의 작은 조작 */
export function CaseActions({ id, state, kind }: { id: string; state: string; kind: string }) {
  const t = useTranslations('admin.retirement');
  const { busy, err, send, router } = useCall();
  const [open, setOpen] = useState(false);
  return (
    <div className="flex flex-col gap-2 text-sm">
      {state !== 'WITHDRAWN' && !open && (
        <button type="button" onClick={() => setOpen(true)} className="min-h-11 self-start text-muted underline-offset-4 hover:underline lg:min-h-9">
          {t('withdraw')}
        </button>
      )}
      {state === 'WITHDRAWN' && kind !== 'ESTIMATE' && (
        <Button type="button" className="self-start" disabled={busy} onClick={async () => { const made = await send<{ id: string }>({ action: 'revise', id }); if (made) router.push(`/admin/payroll/retirement/${made.id}`); }}>
          {t('revise')}
        </Button>
      )}
      {open && (
        <form className="flex flex-wrap items-center gap-2" onSubmit={async (e) => { e.preventDefault(); if (await send({ action: 'withdraw', id, reason: new FormData(e.currentTarget).get('reason') })) setOpen(false); }}>
          <input name="reason" required minLength={2} maxLength={500} placeholder={t('withdrawReason')} aria-label={t('withdrawReason')} className={`${text} min-w-0 flex-1 md:max-w-md`} autoComplete="off" />
          <Button type="submit" size="sm" variant="outline" disabled={busy}>{t('withdrawDo')}</Button>
          <button type="button" onClick={() => setOpen(false)} className="min-h-11 px-2 text-muted lg:min-h-9">{t('cancel')}</button>
        </form>
      )}
      {err && <ErrorNote code={err.code} requestId={err.requestId} namespace="admin.retirement" />}
    </div>
  );
}

