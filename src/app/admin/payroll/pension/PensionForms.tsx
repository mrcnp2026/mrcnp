'use client';
// 퇴직연금 화면의 조작부 (묶음 32, 2026-10-20) — 가입 넣기 · 고치기 · 빼기, 그 달 부담금 다시 만들기, 손으로 넣기, 은행에 낸 날 표시.
// 2026-12-10 단계형: 틀릴 수 있는 칸은 미리 막는다(끝난 날은 가입일 뒤만, 금액을 넣으면 기준일이 필수). 할 수 없는 단추 옆에는 이유 한 줄.
import { Select } from '@/components/Select';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useState, type ReactNode } from 'react';
import { callApi } from '@/components/client-api';
import { ErrorNote } from '@/components/ErrorNote';
import { Button } from '@/components/ui';

const field = 'min-h-11 w-full min-w-0 rounded-button border border-border bg-bg px-3 text-base lg:min-h-9 lg:text-sm';
const summary = 'flex min-h-11 cursor-pointer items-center text-sm font-bold text-primary lg:min-h-9';
type Person = { id: string; name: string; employeeNo: string | null };

function useCall() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<{ code: string; requestId?: string } | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const send = async <T,>(body: Record<string, unknown>): Promise<T | null> => {
    setBusy(true);
    setErr(null);
    setMsg(null);
    const r = await callApi<T>('/api/admin/payroll/pension', body);
    setBusy(false);
    if (!r.ok) {
      setErr(r);
      return null;
    }
    router.refresh();
    return r.data;
  };
  return { busy, err, msg, setMsg, send };
}

export function MemberForm({ people, initial }: { people: Person[]; initial?: { employeeId: string; planKind: 'DC' | 'DB'; joinedOn: string; endedOn: string | null; institution: string | null; openingBalance: number | null; openingAsOf: string | null; marketValue?: number | null; marketValueAsOf?: string | null; note: string | null } }) {
  const t = useTranslations('admin.pension');
  const { busy, err, send } = useCall();
  // 함께 넣어야 하는 칸 — 금액을 넣으면 기준일이 필수, 끝난 날은 가입일 뒤만 (서버 오류 pension_opening · market · ended가 나오지 않게)
  const [joined, setJoined] = useState(initial?.joinedOn ?? '');
  const [opening, setOpening] = useState(initial?.openingBalance?.toString() ?? '');
  const [market, setMarket] = useState(initial?.marketValue?.toString() ?? '');
  const label = (k: string, node: ReactNode) => (
    <label className="flex min-w-0 flex-col gap-1">
      <span className="font-bold">{t(k)}</span>
      {node}
    </label>
  );
  const more = !!(initial && (initial.openingBalance !== null || initial.marketValue != null || initial.endedOn || initial.note));
  return (
    <form
      className="flex flex-col gap-3 text-sm"
      onSubmit={async (e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        await send({ action: 'member.save', ...Object.fromEntries(f) });
      }}
    >
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {label('fEmployee', (
          <>
            <Select name="employeeId" required defaultValue={initial?.employeeId ?? ''} disabled={!!initial} className={field}>
              <option value="">{t('pick')}</option>
              {people.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} {p.employeeNo ? `(${p.employeeNo})` : ''}
                </option>
              ))}
            </Select>
            {initial && <input type="hidden" name="employeeId" value={initial.employeeId} />}
          </>
        ))}
        {label('fPlan', (
          <Select name="planKind" defaultValue={initial?.planKind ?? 'DC'} className={field}>
            <option value="DC">{t('plan.DC')}</option>
            <option value="DB">{t('plan.DB')}</option>
          </Select>
        ))}
        {label('fJoined', <input type="date" name="joinedOn" required value={joined} onChange={(e) => setJoined(e.target.value)} className={field} />)}
        {label('fInstitution', <input name="institution" maxLength={60} defaultValue={initial?.institution ?? ''} className={field} autoComplete="off" />)}
      </div>
      <details open={more}>
        <summary className={summary}>{t('flow.optional')}</summary>
        <div className="grid grid-cols-1 gap-3 pt-2 sm:grid-cols-2 lg:grid-cols-4">
          {label('fOpening', <input name="openingBalance" inputMode="numeric" value={opening} onChange={(e) => setOpening(e.target.value.replace(/[^\d]/g, ''))} className={`num ${field}`} autoComplete="off" />)}
          {label('fOpeningAsOf', <input type="date" name="openingAsOf" required={opening !== ''} defaultValue={initial?.openingAsOf ?? ''} className={field} />)}
          {label('fMarket', <input name="marketValue" inputMode="numeric" value={market} onChange={(e) => setMarket(e.target.value.replace(/[^\d]/g, ''))} className={`num ${field}`} autoComplete="off" />)}
          {label('fMarketAsOf', <input type="date" name="marketValueAsOf" required={market !== ''} defaultValue={initial?.marketValueAsOf ?? ''} className={field} />)}
          {label('fEnded', <input type="date" name="endedOn" min={joined || undefined} defaultValue={initial?.endedOn ?? ''} className={field} />)}
          <div className="sm:col-span-1 lg:col-span-3">{label('fNote', <input name="note" maxLength={300} defaultValue={initial?.note ?? ''} className={field} autoComplete="off" />)}</div>
        </div>
      </details>
      {err && <ErrorNote code={err.code} requestId={err.requestId} namespace="admin.pension.err" />}
      <Button type="submit" className="self-start" disabled={busy}>
        {t(initial ? 'saveMember' : 'addMember')}
      </Button>
    </form>
  );
}

export function RemoveMember({ employeeId }: { employeeId: string }) {
  const t = useTranslations('admin.pension');
  const { busy, err, send } = useCall();
  const [sure, setSure] = useState(false);
  return (
    <span className="flex flex-wrap items-center gap-2">
      {sure ? (
        <>
          <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => send({ action: 'member.remove', employeeId })}>
            {t('removeYes')}
          </Button>
          <button type="button" className="min-h-11 px-2 text-sm text-muted lg:min-h-9" onClick={() => setSure(false)}>
            {t('cancel')}
          </button>
        </>
      ) : (
        <button type="button" className="min-h-11 px-2 text-sm text-muted underline-offset-4 hover:underline lg:min-h-9" onClick={() => setSure(true)}>
          {t('remove')}
        </button>
      )}
      {err && <ErrorNote code={err.code} requestId={err.requestId} namespace="admin.pension.err" />}
    </span>
  );
}

/** ② 부담금 만들기 — 급여대장을 확정하면 저절로 생기므로, 빠진 달에만 주 단추로 */
export function SyncButton({ month, primary }: { month: string; primary: boolean }) {
  const t = useTranslations('admin.pension');
  const { busy, err, msg, setMsg, send } = useCall();
  return (
    <div className="flex flex-col gap-2 text-sm">
      <Button type="button" size="sm" className="self-start" variant={primary ? 'primary' : 'outline'} disabled={busy} onClick={async () => { const r = await send<{ made: number; skipped: number }>({ action: 'sync', month }); if (r) setMsg(t('synced', { made: r.made, skipped: r.skipped })); }}>
        {t('sync')}
      </Button>
      {msg && <p role="status" className="text-ok">{msg}</p>}
      {err && <ErrorNote code={err.code} requestId={err.requestId} namespace="admin.pension.err" />}
    </div>
  );
}

/** ③ ④ 은행에 내기 — 엑셀을 받아 입금하고, 입금한 날을 골라 한 번에 「냄」 표시 */
export function PayActions({ month, employeeIds }: { month: string; employeeIds: string[] }) {
  const t = useTranslations('admin.pension');
  const { busy, err, msg, setMsg, send } = useCall();
  const [paidOn, setPaidOn] = useState('');
  return (
    <div className="flex flex-col gap-3 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <a href={`/api/admin/payroll/pension/export?m=${month}`} className="inline-flex min-h-11 items-center rounded-button border border-border bg-bg px-3 font-semibold hover:bg-surface lg:min-h-9">
          {t('export')}
        </a>
      </div>
      {employeeIds.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <input type="date" value={paidOn} onChange={(e) => setPaidOn(e.target.value)} className={field.replace('w-full ', 'w-auto ')} aria-label={t('paidOn')} />
          <Button type="button" size="sm" disabled={busy || !paidOn} onClick={async () => { const r = await send<{ marked: number }>({ action: 'paid', month, employeeIds, paidOn }); if (r) setMsg(t('markedPaid', { n: r.marked })); }}>
            {t('markPaid', { n: employeeIds.length })}
          </Button>
          {!paidOn && <span className="text-muted">{t('flow.paidHint')}</span>}
        </div>
      )}
      {msg && <p role="status" className="text-ok">{msg}</p>}
      {err && <ErrorNote code={err.code} requestId={err.requestId} namespace="admin.pension.err" />}
    </div>
  );
}

export function ManualForm({ people, month }: { people: Person[]; month: string }) {
  const t = useTranslations('admin.pension');
  const { busy, err, send } = useCall();
  return (
    <form
      className="grid grid-cols-1 gap-2 text-sm sm:grid-cols-2 lg:grid-cols-5"
      onSubmit={async (e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        if (await send({ action: 'manual', ...Object.fromEntries(f) })) e.currentTarget?.reset();
      }}
    >
      <Select name="employeeId" required defaultValue="" className={field} aria-label={t('fEmployee')}>
        <option value="">{t('pick')}</option>
        {people.map((p) => (
          <option key={p.id} value={p.id}>
            {p.name}
          </option>
        ))}
      </Select>
      <input type="month" name="month" required defaultValue={month} className={field} aria-label={t('fMonth')} />
      <input name="wageTotal" required inputMode="numeric" placeholder={t('fWage')} className={`num ${field}`} autoComplete="off" />
      <input name="note" maxLength={300} placeholder={t('fNote')} className={field} autoComplete="off" />
      <Button type="submit" size="sm" disabled={busy}>
        {t('manualSave')}
      </Button>
      {err && <div className="sm:col-span-2 lg:col-span-5"><ErrorNote code={err.code} requestId={err.requestId} namespace="admin.pension.err" /></div>}
    </form>
  );
}
