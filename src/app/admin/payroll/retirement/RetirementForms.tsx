'use client';
// 퇴직급여 건의 조작부 — 만들기 · 초안 고치기 · 확정 · 거두기 · 새 판. 처리하면 화면을 새로 읽는다.
// 넣는 동안 아래 「검산」이 바로 바뀐다(서버와 같은 계산 함수). 저장하면 서버가 다시 계산해 남긴다.
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { callApi } from '@/components/client-api';
import { ErrorNote } from '@/components/ErrorNote';
import { Button } from '@/components/ui';
import { calcRetirement, toRetirementInput, type RetirementInput } from '@/lib/payroll/retirement';
import { EMPTY_RECEIPT, receiptTax, RECEIPT_REASONS, toReceiptInput, type ReceiptInput } from '@/lib/payroll/retirement-tax';

const field = 'num min-h-9 w-full rounded-button border border-border bg-bg px-3 text-sm';
type Err = { code: string; requestId?: string } | null;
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

const NUMS = ['wage3m', 'days3m', 'leaveDays3m', 'leaveWage3m', 'bonus1y', 'leavePay1y', 'ordinaryDaily', 'excludedDays', 'departureInsurance'] as const;
type Draft = Record<(typeof NUMS)[number], string> & { periodFrom: string; periodTo: string; shortWeek: boolean };
const toDraft = (i: RetirementInput): Draft => ({ periodFrom: i.periodFrom ?? '', periodTo: i.periodTo ?? '', wage3m: i.wage3m?.toString() ?? '', days3m: i.days3m?.toString() ?? '', bonus1y: i.bonus1y ? String(i.bonus1y) : '', leavePay1y: i.leavePay1y ? String(i.leavePay1y) : '', ordinaryDaily: i.ordinaryDaily?.toString() ?? '', excludedDays: i.excludedDays ? String(i.excludedDays) : '', departureInsurance: i.departureInsurance?.toString() ?? '', leaveDays3m: i.leaveDays3m ? String(i.leaveDays3m) : '', leaveWage3m: i.leaveWage3m ? String(i.leaveWage3m) : '', shortWeek: i.shortWeek === true });

/** 입력 칸 + 바로 보이는 검산. create면 건을 만들고, 아니면 초안을 고친다 */
export function CaseForm({ mode, employeeId, kind, id, initial, tax, live, receipt }: { mode: 'create' | 'update'; employeeId?: string; kind?: string; id?: string; initial: RetirementInput; tax?: { amount: number | null; basis: string | null }; live?: boolean; receipt?: ReceiptInput }) {
  const t = useTranslations('admin.retirement');
  const { busy, err, send, router } = useCall();
  const [d, setD] = useState<Draft>(toDraft(initial));
  const [taxAmount, setTaxAmount] = useState(tax?.amount?.toString() ?? '');
  const [taxBasis, setTaxBasis] = useState(tax?.basis ?? '');
  const [saved, setSaved] = useState(false);
  const [rc, setRc] = useState<Record<string, unknown>>({ ...(receipt ?? EMPTY_RECEIPT) });
  const input = toRetirementInput(d);
  const r = calcRetirement(input);
  const rcIn = toReceiptInput(rc);
  const setR = (k: string, v: unknown) => { setSaved(false); setRc({ ...rc, [k]: v }); };
  const set = (k: keyof Draft, v: string | boolean) => {
    setSaved(false);
    setD({ ...d, [k]: v });
  };
  const nf = (v: number | string | null) => (v === null ? t('blank') : Number(v).toLocaleString('ko-KR', { maximumFractionDigits: 2 }));
  return (
    <form
      className="flex flex-col gap-4 text-sm"
      onSubmit={async (e) => {
        e.preventDefault();
        if (mode === 'create') {
          const made = await send<{ id: string }>({ action: 'create', employeeId, kind, input, ...(live ? { live: true } : {}) });
          if (made) router.push(`/admin/payroll/retirement/${made.id}`);
        } else if (await send({ action: 'update', id, input, receipt: rcIn, taxAmount, taxBasis })) setSaved(true);
      }}
    >
      <div className="grid gap-3 md:grid-cols-4">
        {(['periodFrom', 'periodTo'] as const).map((k) => (
          <label key={k} className="flex flex-col gap-1">
            <span className="font-bold">{t(`f.${k}`)}</span>
            <input type="date" required value={d[k]} disabled={mode === 'update'} onChange={(e) => set(k, e.target.value)} className={field} />
          </label>
        ))}
        {NUMS.map((k) => (
          <label key={k} className="flex flex-col gap-1">
            <span className="font-bold">{t(`f.${k}`)}</span>
            <input name={k} inputMode="numeric" value={d[k]} onChange={(e) => set(k, e.target.value.replace(/[^\d]/g, ''))} className={field} autoComplete="off" />
          </label>
        ))}
      </div>
      <label className="flex min-h-9 items-center gap-2">
        <input type="checkbox" name="shortWeek" checked={d.shortWeek} onChange={(e) => set('shortWeek', e.target.checked)} className="size-4 accent-primary" />
        <span className="font-bold">{t('f.shortWeek')}</span>
      </label>
      <p className="text-xs text-faint">{t('fieldNote')}</p>
      <dl className="num grid gap-x-6 gap-y-1 rounded-card border border-border bg-surface p-3 md:grid-cols-2" data-check>
        {([['cService', r.serviceDays === null ? t('blank') : t('daysValue', { n: nf(r.serviceDays) })], ['cAverage', r.averageDaily === null ? t('blank') : t('won', { n: nf(r.averageDaily) })], ['cUsed', r.dailyUsed === null ? t('blank') : `${t('won', { n: nf(r.dailyUsed) })} (${t(r.usedOrdinary ? 'usedOrdinary' : 'usedAverage')})`], ['cAmount', r.amount === null ? t('noAmount') : t('won', { n: nf(r.amount) })], ...(r.companyPays !== undefined ? [['cCompanyPays', r.companyPays === null ? t('noAmount') : t('won', { n: nf(r.companyPays) })] as const] : [])] as const).map(([k, v]) => (
          <div key={k} className="flex justify-between gap-3">
            <dt className="text-muted">{t(k)}</dt>
            <dd className={k === 'cAmount' || k === 'cCompanyPays' ? 'font-extrabold' : ''}>{v}</dd>
          </div>
        ))}
      </dl>
      {r.missing.length > 0 && (
        <ul className="flex flex-col gap-1 rounded-card border border-warn bg-warn-tint p-3 text-warn">
          {r.missing.map((m) => (
            <li key={m}>{t(`missing.${m}`)}</li>
          ))}
        </ul>
      )}
      {mode === 'update' && (
        <div className="grid gap-3 md:grid-cols-4">
          <label className="flex flex-col gap-1">
            <span className="font-bold">{t('f.taxAmount')}</span>
            <input name="taxAmount" inputMode="numeric" value={taxAmount} onChange={(e) => { setSaved(false); setTaxAmount(e.target.value.replace(/[^\d]/g, '')); }} className={field} autoComplete="off" />
          </label>
          <label className="flex flex-col gap-1 md:col-span-3">
            <span className="font-bold">{t('f.taxBasis')}</span>
            <input name="taxBasis" maxLength={300} value={taxBasis} onChange={(e) => { setSaved(false); setTaxBasis(e.target.value); }} className={field.replace('num ', '')} autoComplete="off" />
          </label>
          <p className="text-xs text-faint md:col-span-4">{t('taxNote')}</p>
        </div>
      )}
      {mode === 'update' && kind !== 'ESTIMATE' && <ReceiptFields rc={rc} setR={setR} amount={r.amount} input={input} receipt={rcIn} onUse={(v, basis) => { setSaved(false); setTaxAmount(String(v)); setTaxBasis(basis); }} />}
      {err && <ErrorNote code={err.code} requestId={err.requestId} namespace="admin.retirement" />}
      <div className="flex items-center gap-3">
        <Button type="submit" size="sm" disabled={busy}>
          {t(mode === 'create' ? 'createDo' : 'saveDo')}
        </Button>
        {saved && <span role="status" className="text-ok">{t('saved')}</span>}
      </div>
    </form>
  );
}

export function CaseActions({ id, state, kind, ready }: { id: string; state: string; kind: string; ready: boolean }) {
  const t = useTranslations('admin.retirement');
  const { busy, err, send, router } = useCall();
  const [mode, setMode] = useState<'finalize' | 'withdraw' | null>(null);
  return (
    <div className="flex flex-col gap-2 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        {state === 'DRAFT' && kind !== 'ESTIMATE' && mode !== 'finalize' && (
          <Button type="button" size="sm" disabled={busy || !ready} onClick={() => setMode('finalize')}>
            {t('finalize')}
          </Button>
        )}
        {mode === 'finalize' && (
          <>
            <span className="text-warn">{t('finalizeConfirm')}</span>
            <Button type="button" size="sm" disabled={busy} onClick={async () => { await send({ action: 'finalize', id }); setMode(null); }}>
              {t('finalizeYes')}
            </Button>
            <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => setMode(null)}>
              {t('cancel')}
            </Button>
          </>
        )}
        {state !== 'WITHDRAWN' && mode === null && (
          <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => setMode('withdraw')}>
            {t('withdraw')}
          </Button>
        )}
        {state === 'WITHDRAWN' && kind !== 'ESTIMATE' && (
          <Button type="button" size="sm" variant="outline" disabled={busy} onClick={async () => { const made = await send<{ id: string }>({ action: 'revise', id }); if (made) router.push(`/admin/payroll/retirement/${made.id}`); }}>
            {t('revise')}
          </Button>
        )}
      </div>
      {mode === 'withdraw' && (
        <form className="flex flex-wrap items-center gap-2" onSubmit={async (e) => { e.preventDefault(); if (await send({ action: 'withdraw', id, reason: new FormData(e.currentTarget).get('reason') })) setMode(null); }}>
          <input name="reason" required minLength={2} maxLength={500} placeholder={t('withdrawReason')} aria-label={t('withdrawReason')} className="min-h-9 min-w-64 flex-1 rounded-button border border-border bg-bg px-3 text-sm" autoComplete="off" />
          <Button type="submit" size="sm" variant="outline" disabled={busy}>
            {t('withdrawDo')}
          </Button>
          <button type="button" onClick={() => setMode(null)} className="min-h-9 px-2 text-sm text-muted">
            {t('cancel')}
          </button>
        </form>
      )}
      {state === 'DRAFT' && kind !== 'ESTIMATE' && !ready && <p className="text-xs text-faint">{t('notReady')}</p>}
      {err && <ErrorNote code={err.code} requestId={err.requestId} namespace="admin.retirement" />}
    </div>
  );
}

/** 원천징수영수증 칸 (2026-12-09) — 퇴직사유 · 주소 · 지급일 · IRP. 아래에 퇴직소득세 계산이 바로 보인다 */
function ReceiptFields({ rc, setR, amount, input, receipt, onUse }: { rc: Record<string, unknown>; setR: (k: string, v: unknown) => void; amount: number | null; input: RetirementInput; receipt: ReceiptInput; onUse: (v: number, basis: string) => void }) {
  const t = useTranslations('admin.retirement.receipt');
  const tx = receiptTax(amount, input.periodFrom, input.periodTo, receipt);
  const n = (v: number) => v.toLocaleString('ko-KR');
  const str = (k: string) => (rc[k] === null || rc[k] === undefined ? '' : String(rc[k]));
  const input1 = (k: string, type: 'text' | 'date' | 'num' = 'text', span = '') => (
    <label key={k} className={`flex flex-col gap-1 ${span}`}>
      <span className="font-bold">{t(k)}</span>
      <input type={type === 'date' ? 'date' : 'text'} inputMode={type === 'num' ? 'numeric' : undefined} value={str(k)} maxLength={200} onChange={(e) => setR(k, type === 'num' ? e.target.value.replace(/[^\d]/g, '') : e.target.value)} className={type === 'text' ? field.replace('num ', '') : field} autoComplete="off" />
    </label>
  );
  return (
    <fieldset className="flex flex-col gap-3 rounded-card border border-border p-3" data-receipt>
      <legend className="px-1 font-bold">{t('title')}</legend>
      <div className="grid gap-3 md:grid-cols-4">
        <label className="flex flex-col gap-1">
          <span className="font-bold">{t('reason')}</span>
          <select value={str('reason')} onChange={(e) => setR('reason', e.target.value || null)} className={field.replace('num ', '')}>
            <option value="">—</option>
            {RECEIPT_REASONS.map((k) => <option key={k} value={k}>{t(`reasons.${k}`)}</option>)}
          </select>
        </label>
        <label className="flex min-h-9 items-center gap-2 self-end">
          <input type="checkbox" checked={rc.executive === true} onChange={(e) => setR('executive', e.target.checked)} className="size-4" />
          <span className="font-bold">{t('executive')}</span>
        </label>
        {input1('paidOn', 'date')}
        {input1('issuedOn', 'date')}
        {input1('address', 'text', 'md:col-span-4')}
        {input1('irpInstitution')}
        {input1('irpBizNo')}
        {input1('irpAccount')}
        {input1('irpDepositedOn', 'date')}
        {input1('irpAmount', 'num')}
        {rc.executive === true && input1('execLimit', 'num')}
      </div>
      <details className="rounded-button border border-border px-3 py-2" open={!!(receipt.interimPay || receipt.excludedMonths || receipt.addedMonths)}>
        <summary className="cursor-pointer font-bold">{t('more')}</summary>
        <div className="grid gap-3 pt-3 md:grid-cols-4">
          {input1('excludedMonths', 'num')}
          {input1('addedMonths', 'num')}
          {input1('interimPay', 'num')}
          {input1('interimTax', 'num')}
          {input1('interimFrom', 'date')}
          {input1('interimTo', 'date')}
          {input1('interimPaidOn', 'date')}
        </div>
        <p className="pt-2 text-xs text-faint">{t('moreNote')}</p>
      </details>
      <dl className="num grid gap-x-6 gap-y-1 rounded-card border border-border bg-surface p-3 md:grid-cols-2" data-tax>
        {tx ? (
          ([['incomeTax', tx.reportTax], ['localTax', tx.localTax], ...(tx.prepaidTax ? [['prepaid', tx.prepaidTax] as const] : []), ['deferred', tx.deferredIncomeTax + tx.deferredLocalTax], ['withheld', tx.withheldIncomeTax + tx.withheldLocalTax]] as const).map(([k, v]) => (
            <div key={k} className="flex justify-between gap-3">
              <dt className="text-muted">{t(k)}</dt>
              <dd className={k === 'withheld' ? 'font-extrabold' : ''}>{n(v)}</dd>
            </div>
          ))
        ) : (
          <p className="text-muted md:col-span-2">{t(amount !== null && receipt.executive ? 'executiveNoTax' : 'noTax')}</p>
        )}
      </dl>
      {tx && (
        <button type="button" onClick={() => onUse(tx.withheldIncomeTax + tx.withheldLocalTax, t('basisCalc', { income: n(tx.withheldIncomeTax), local: n(tx.withheldLocalTax) }))} className="min-h-9 self-start rounded-button border border-border bg-bg px-3 text-sm font-semibold hover:bg-surface">
          {t('useCalc')}
        </button>
      )}
      <p className="text-xs text-faint">{t('note')}</p>
    </fieldset>
  );
}
