'use client';
// 직원 휴가 신청 화면에 카드로 먼저 보일 종류 고르기 (2026-12-23 의뢰인: 몇 개 · 어떤 것을 보일지는 관리자 설정).
// 고르지 않으면 자동 — 지난 1년 많이 신청한 순서로 6개(lib/leave-cards.ts).
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { callApi } from '@/components/client-api';
import { ErrorNote } from '@/components/ErrorNote';
import { Button } from '@/components/ui';

export function LeaveCardsForm({ types, initial, auto, max }: { types: { code: string; name: string; group: string | null }[]; initial: string[]; auto: boolean; max: number }) {
  const t = useTranslations('admin.leaveTypes');
  const router = useRouter();
  const [sel, setSel] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<{ code: string; requestId?: string } | null>(null);
  const groups = [...new Set(types.map((x) => x.group))];
  const save = async (codes: string[]) => {
    setBusy(true);
    setErr(null);
    const r = await callApi('/api/admin/leave/cards', { codes });
    setBusy(false);
    if (!r.ok) return setErr(r);
    if (!codes.length) setSel([]);
    router.refresh();
  };
  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-muted">{t(auto ? 'cardsAutoNote' : 'cardsPickedNote', { n: sel.length, max })}</p>
      {groups.map((g) => (
        <fieldset key={g ?? ''} className="flex flex-col gap-1.5">
          {groups.length > 1 && <legend className="pb-1 text-xs font-medium text-muted">{g ?? t('noGroup')}</legend>}
          <div className="flex flex-wrap gap-2">
            {types.filter((x) => x.group === g).map((x) => {
              const on = sel.includes(x.code);
              return (
                <label key={x.code} className={`inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-chip border px-3 text-sm ${on ? 'border-primary bg-primary-tint font-semibold text-primary-ink' : 'border-border bg-bg text-text'} ${!on && sel.length >= max ? 'cursor-not-allowed opacity-50' : ''}`}>
                  <input type="checkbox" className="size-4 accent-[var(--color-primary)]" checked={on} disabled={!on && sel.length >= max} onChange={() => setSel(on ? sel.filter((c) => c !== x.code) : [...sel, x.code])} />
                  <span className="break-keep">{x.name}</span>
                </label>
              );
            })}
          </div>
        </fieldset>
      ))}
      {err && <ErrorNote code={err.code} requestId={err.requestId} namespace="admin.leaveTypes" />}
      <div className="flex flex-wrap gap-2">
        <Button disabled={busy || sel.length === 0} onClick={() => save(sel)}>{t('cardsSave')}</Button>
        {!auto && <Button variant="outline" disabled={busy} onClick={() => save([])}>{t('cardsReset')}</Button>}
      </div>
    </div>
  );
}
