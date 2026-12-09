'use client';
// 연말정산 · 퇴사 탭의 조작부 — 앱 이전 소득 넣기 · 끄기, 중도퇴사 정산 만들기 · 다시 계산 · 확정 · 거두기. 처리하면 화면을 새로 읽는다.
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { callApi } from '@/components/client-api';
import { ErrorNote } from '@/components/ErrorNote';
import { Button } from '@/components/ui';

const API = '/api/admin/payroll/year-end';
const field = 'num min-h-11 w-full rounded-button border border-border bg-bg px-3 text-sm lg:min-h-9';
function useSend() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<{ code: string; requestId?: string } | null>(null);
  const send = async (body: Record<string, unknown>) => {
    setBusy(true);
    setErr(null);
    const r = await callApi(API, body);
    setBusy(false);
    if (!r.ok) return setErr(r), false;
    router.refresh();
    return true;
  };
  return { busy, err, send };
}

type Prior = { id: string; source: 'BEFORE_APP' | 'PREVIOUS_EMPLOYER'; companyName: string | null; periodFrom: string; periodTo: string; pay: number; bonus: number; incomeTax: number; evidence: string | null };
const NUMS = ['pay', 'bonus', 'nontax', 'pension', 'health', 'employment', 'incomeTax', 'localTax'] as const;

export function PriorForms({ employeeId, year, rows }: { employeeId: string; year: number; rows: Prior[] }) {
  const t = useTranslations('yearEnd');
  const { busy, err, send } = useSend();
  const [source, setSource] = useState<Prior['source']>('BEFORE_APP');
  return (
    <div className="flex flex-col gap-3 text-sm">
      {rows.length > 0 && (
        <ul className="flex flex-col divide-y divide-border" data-prior>
          {rows.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
              <span className="font-bold">{t(`source.${r.source}`)}{r.companyName ? ` · ${r.companyName}` : ''}</span>
              <span className="num min-w-0 flex-1 text-muted">{t('priorLine', { from: r.periodFrom, to: r.periodTo, pay: (r.pay + r.bonus).toLocaleString('ko-KR'), tax: r.incomeTax.toLocaleString('ko-KR') })}</span>
              <button type="button" disabled={busy} onClick={() => send({ action: 'prior.disable', employeeId, id: r.id })} className="min-h-11 px-2 text-sm text-muted hover:text-warn lg:min-h-9">{t('priorOff')}</button>
            </li>
          ))}
        </ul>
      )}
      <details className="rounded-button border border-border px-3 py-2">
        <summary className="cursor-pointer font-bold">{t('priorAdd')}</summary>
        <form
          className="grid gap-3 pt-3 md:grid-cols-4"
          onSubmit={async (e) => {
            e.preventDefault();
            const form = e.currentTarget, fd = new FormData(form);
            const body: Record<string, unknown> = { action: 'prior.add', employeeId, source };
            for (const [k, v] of fd.entries()) body[k] = String(v).trim();
            if (await send(body)) form.reset();
          }}
        >
          <label className="flex flex-col gap-1">
            <span className="font-semibold">{t('sourceLabel')}</span>
            <select value={source} onChange={(e) => setSource(e.target.value as Prior['source'])} className={field}>
              <option value="BEFORE_APP">{t('source.BEFORE_APP')}</option>
              <option value="PREVIOUS_EMPLOYER">{t('source.PREVIOUS_EMPLOYER')}</option>
            </select>
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-semibold">{t('f.periodFrom')}</span>
            <input name="periodFrom" type="date" required defaultValue={`${year}-01-01`} className={field} />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-semibold">{t('f.periodTo')}</span>
            <input name="periodTo" type="date" required className={field} />
          </label>
          {source === 'PREVIOUS_EMPLOYER' && (
            <>
              <label className="flex flex-col gap-1">
                <span className="font-semibold">{t('f.companyName')}</span>
                <input name="companyName" maxLength={60} className={field.replace('num ', '')} />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold">{t('f.bizNo')}</span>
                <input name="bizNo" maxLength={12} className={field} />
              </label>
            </>
          )}
          {NUMS.map((k) => (
            <label key={k} className="flex flex-col gap-1">
              <span className="font-semibold">{t(`f.${k}`)}</span>
              <input name={k} inputMode="numeric" defaultValue="0" onChange={(e) => (e.target.value = e.target.value.replace(k === 'incomeTax' || k === 'localTax' ? /[^\d-]/g : /[^\d]/g, ''))} className={field} autoComplete="off" />
            </label>
          ))}
          <label className="flex flex-col gap-1 md:col-span-4">
            <span className="font-semibold">{t('f.evidence')}</span>
            <input name="evidence" maxLength={300} className={field.replace('num ', '')} />
          </label>
          <div className="md:col-span-4">
            <Button type="submit" size="sm" disabled={busy}>{t('priorSave')}</Button>
          </div>
        </form>
      </details>
      {err && <ErrorNote code={err.code} requestId={err.requestId} namespace="yearEnd" />}
    </div>
  );
}

export function SettleCreate({ employeeId, defaultTo }: { employeeId: string; defaultTo: string }) {
  const t = useTranslations('yearEnd');
  const { busy, err, send } = useSend();
  return (
    <form className="flex flex-wrap items-end gap-2 text-sm" onSubmit={async (e) => { e.preventDefault(); const fd = new FormData(e.currentTarget); await send({ action: 'settle.create', employeeId, periodTo: fd.get('periodTo'), address: fd.get('address'), issuedOn: fd.get('issuedOn') }); }}>
      <label className="flex flex-col gap-1">
        <span className="font-semibold">{t('f.lastDay')}</span>
        <input name="periodTo" type="date" required defaultValue={defaultTo} className={field} />
      </label>
      <label className="flex flex-col gap-1">
        <span className="font-semibold">{t('f.issuedOn')}</span>
        <input name="issuedOn" type="date" className={field} />
      </label>
      <label className="flex min-w-56 flex-1 flex-col gap-1">
        <span className="font-semibold">{t('f.address')}</span>
        <input name="address" maxLength={200} className={field.replace('num ', '')} />
      </label>
      <Button type="submit" size="sm" disabled={busy}>{t('settleCreate')}</Button>
      {err && <div className="w-full"><ErrorNote code={err.code} requestId={err.requestId} namespace="yearEnd" /></div>}
    </form>
  );
}

export function SettleActions({ id, state, address, issuedOn }: { id: string; state: string; address: string | null; issuedOn: string | null }) {
  const t = useTranslations('yearEnd');
  const { busy, err, send } = useSend();
  const [mode, setMode] = useState<'finalize' | 'withdraw' | null>(null);
  if (state === 'WITHDRAWN') return null;
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        {state === 'DRAFT' && mode === null && (
          <>
            <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => send({ action: 'settle.recalc', id, address, issuedOn })}>{t('recalc')}</Button>
            <Button type="button" size="sm" disabled={busy} onClick={() => setMode('finalize')}>{t('finalize')}</Button>
          </>
        )}
        {mode === 'finalize' && (
          <>
            <span className="text-warn">{t('finalizeConfirm')}</span>
            <Button type="button" size="sm" disabled={busy} onClick={async () => { await send({ action: 'settle.finalize', id }); setMode(null); }}>{t('finalizeYes')}</Button>
            <Button type="button" size="sm" variant="outline" onClick={() => setMode(null)}>{t('cancel')}</Button>
          </>
        )}
        {mode === null && <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => setMode('withdraw')}>{t('withdraw')}</Button>}
      </div>
      {mode === 'withdraw' && (
        <form className="flex flex-wrap items-center gap-2" onSubmit={async (e) => { e.preventDefault(); if (await send({ action: 'settle.withdraw', id, reason: new FormData(e.currentTarget).get('reason') })) setMode(null); }}>
          <input name="reason" required minLength={2} maxLength={500} placeholder={t('withdrawReason')} aria-label={t('withdrawReason')} className="min-h-11 min-w-56 flex-1 rounded-button border border-border bg-bg px-3 text-sm lg:min-h-9" />
          <Button type="submit" size="sm" variant="outline" disabled={busy}>{t('withdrawDo')}</Button>
          <button type="button" onClick={() => setMode(null)} className="min-h-11 px-2 text-sm text-muted lg:min-h-9">{t('cancel')}</button>
        </form>
      )}
      {err && <ErrorNote code={err.code} requestId={err.requestId} namespace="yearEnd" />}
    </div>
  );
}
