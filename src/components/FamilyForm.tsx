'use client';
// 부양가족 신고 (2026-12-09 급여-80) — 직원(내 정보)과 급여 담당 관리자(직원별 급여)가 같이 쓴다.
// onChange를 주면 저장 단추 없이 값만 넘긴다 — 이메일 가입 신청 양식 안에 들어갈 때(2026-12-19). 다 채우지 않은 줄이 있으면 null.
// 넣는 대로 「공제 가족 수 · 8~20세 자녀 수」가 바로 보인다(서버와 같은 계산). 저장하면 매달 소득세(간이세액)에 그 수가 쓰인다.
import { Plus, Trash2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { callApi } from '@/components/client-api';
import { ErrorNote } from '@/components/ErrorNote';
import { Button } from '@/components/ui';
import { countDependents, eligible, type Relation, type SelfInfo } from '@/lib/payroll/year-end';

const field = 'min-h-11 w-full rounded-button border border-border bg-bg px-3 text-sm lg:min-h-9';
type Dep = { id: string | null; name: string; relation: Relation; birthYear: string; disabled: boolean; lowIncome: boolean };
export type FamilyInitial = { self: SelfInfo; reportedOn: string | null; dependents: { id: string; name: string; relation: Relation; birthYear: number; disabled: boolean; lowIncome: boolean }[] };

export type FamilyValue = { self: SelfInfo; dependents: { id: string | null; name: string; relation: Relation; birthYear: number; disabled: boolean; lowIncome: boolean }[] };

export function FamilyForm({ endpoint = '', body = {}, initial, year, onChange }: { endpoint?: string; body?: Record<string, unknown>; initial: FamilyInitial; year: number; onChange?: (v: FamilyValue | null) => void }) {
  const t = useTranslations('family');
  const router = useRouter();
  const [self, setSelf] = useState({ birthYear: initial.self.birthYear?.toString() ?? '', disabled: initial.self.disabled, womanHead: initial.self.womanHead, singleParent: initial.self.singleParent });
  const [deps, setDeps] = useState<Dep[]>(initial.dependents.map((d) => ({ ...d, birthYear: String(d.birthYear) })));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<{ code: string; requestId?: string } | null>(null);
  const [saved, setSaved] = useState<{ familyCount: number; childCount: number } | null>(null);
  const y = (v: string) => (/^\d{4}$/.test(v) ? Number(v) : null);
  const ready = deps.filter((d) => d.name.trim() && y(d.birthYear) !== null).map((d) => ({ ...d, birthYear: y(d.birthYear)! }));
  const selfInfo: SelfInfo = { birthYear: y(self.birthYear), disabled: self.disabled, womanHead: self.womanHead, singleParent: self.singleParent };
  const c = countDependents(year, selfInfo, ready);
  // 값이 바뀔 때만 알린다(글자로 비교 — 매번 새 배열이라)
  const value = ready.length === deps.length ? JSON.stringify({ self: selfInfo, dependents: ready }) : null;
  useEffect(() => onChange?.(value === null ? null : (JSON.parse(value) as FamilyValue)), [value]); // eslint-disable-line react-hooks/exhaustive-deps
  const set = (i: number, patch: Partial<Dep>) => { setSaved(null); setDeps(deps.map((d, k) => (k === i ? { ...d, ...patch } : d))); };
  const Box = onChange ? 'div' : 'form';
  return (
    <Box
      className="flex flex-col gap-4 text-sm"
      data-family
      onSubmit={onChange ? undefined : async (e: React.FormEvent) => {
        e.preventDefault();
        if (ready.length !== deps.length) return setErr({ code: 'family_incomplete' });
        setBusy(true);
        setErr(null);
        const r = await callApi<{ familyCount: number; childCount: number }>(endpoint, { ...body, self: selfInfo, dependents: ready });
        setBusy(false);
        if (!r.ok) return setErr(r);
        setSaved(r.data);
        router.refresh();
      }}
    >
      <p className="text-xs text-faint">{t('intro')}</p>
      <fieldset className={`grid gap-3 rounded-card border border-border p-3 ${onChange ? 'grid-cols-2' : 'md:grid-cols-4'}`}>
        <legend className="px-1 font-bold">{t('self')}</legend>
        <label className="flex flex-col gap-1">
          <span className="font-semibold">{t('birthYear')}</span>
          <input inputMode="numeric" maxLength={4} value={self.birthYear} onChange={(e) => { setSaved(null); setSelf({ ...self, birthYear: e.target.value.replace(/\D/g, '') }); }} className={`num ${field}`} placeholder="1980" />
        </label>
        {(['disabled', 'womanHead', 'singleParent'] as const).map((k) => (
          <label key={k} className="flex min-h-11 items-center gap-2 self-end lg:min-h-9">
            <input type="checkbox" checked={self[k]} onChange={(e) => { setSaved(null); setSelf({ ...self, [k]: e.target.checked }); }} className="size-5 accent-primary" />
            {t(`flag.${k}`)}
          </label>
        ))}
      </fieldset>
      <div className="flex flex-col gap-2">
        <p className="font-bold">{t('list', { n: deps.length })}</p>
        {deps.map((d, i) => {
          const ok = y(d.birthYear) !== null && eligible({ ...d, birthYear: y(d.birthYear)! }, year);
          return (
            <div key={i} className={`grid grid-cols-2 gap-2 rounded-card border border-border p-3 ${onChange ? '' : 'md:grid-cols-[9rem_minmax(0,1fr)_6rem_auto_auto_auto] md:items-center'}`} data-dep>
              <select aria-label={t('relation')} value={d.relation} onChange={(e) => set(i, { relation: Number(e.target.value) as Relation })} className={`col-span-2 ${onChange ? '' : 'md:col-span-1'} ${field}`}>{/* 폰 · 좁은 칸은 한 줄 전체 — 반 칸이면 「기초생활수급자」 같은 이름이 잘린다 (2026-12-19 의뢰인) */}
                {([1, 2, 3, 4, 5, 6, 7, 8] as const).map((r) => <option key={r} value={r}>{t(`rel.${r}`)}</option>)}
              </select>
              <input aria-label={t('name')} placeholder={t('name')} maxLength={40} value={d.name} onChange={(e) => set(i, { name: e.target.value })} className={field} autoComplete="off" />
              <input aria-label={t('birthYear')} placeholder={t('birthYear')} inputMode="numeric" maxLength={4} value={d.birthYear} onChange={(e) => set(i, { birthYear: e.target.value.replace(/\D/g, '') })} className={`num ${field}`} />
              <label className="flex min-h-11 items-center gap-1.5 lg:min-h-9">
                <input type="checkbox" checked={d.disabled} onChange={(e) => set(i, { disabled: e.target.checked })} className="size-5 accent-primary" />
                {t('flag.disabled')}
              </label>
              <label className="flex min-h-11 items-center gap-1.5 lg:min-h-9">
                <input type="checkbox" checked={d.lowIncome} onChange={(e) => set(i, { lowIncome: e.target.checked })} className="size-5 accent-primary" />
                {t('lowIncome')}
              </label>
              <div className="flex items-center justify-between gap-2">
                <span className={`text-xs ${ok ? 'text-ok' : 'text-faint'}`}>{t(ok ? 'counted' : 'notCounted')}</span>
                <button type="button" aria-label={t('remove')} onClick={() => { setSaved(null); setDeps(deps.filter((_, k) => k !== i)); }} className="flex size-11 items-center justify-center rounded-button text-muted hover:bg-surface lg:size-9">
                  <Trash2 aria-hidden size={16} />
                </button>
              </div>
            </div>
          );
        })}
        <button type="button" onClick={() => { setSaved(null); setDeps([...deps, { id: null, name: '', relation: 4, birthYear: '', disabled: false, lowIncome: true }]); }} className="inline-flex min-h-11 items-center gap-1.5 self-start rounded-button border border-border bg-bg px-3 font-semibold hover:bg-surface lg:min-h-9">
          <Plus aria-hidden size={16} />
          {t('add')}
        </button>
      </div>
      <p className="num rounded-card bg-surface p-3" data-family-count>{t('counts', { family: c.familyCount, child: c.childCount, senior: c.senior, credit: c.childCredit })}</p>
      <p className="text-xs text-faint">{t('rules')}</p>
      {err && <ErrorNote code={err.code} requestId={err.requestId} namespace="family" />}
      {!onChange && (
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" size="sm" disabled={busy}>{t('save')}</Button>
          {saved && <span role="status" className="text-ok">{t('saved', { family: saved.familyCount, child: saved.childCount })}</span>}
          {!saved && initial.reportedOn && <span className="text-xs text-faint">{t('reportedOn', { date: initial.reportedOn })}</span>}
        </div>
      )}
    </Box>
  );
}
