'use client';
// 휴가 종류별 신청 규칙 — 누가 · 언제 · 급여 셋으로 나눠 한 줄씩. 저장하면 새 판이 쌓이고 직원의 신청에 바로 적용된다.
// 2026-12-11 의뢰인 「직관적이지 않다 · 부서 · 팀 · 직원을 주루룩 체크하게 나열한 게 말이 되나」:
//   적용 대상 = 「모든 직원」 기본, 「개별 선택」일 때만 이름을 찾아 붙인다(붙인 것은 딱지로). 긴 설명 글은 뺐다. 영어 이름은 「더 보기」 안.
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useMemo, useState, type ReactNode } from 'react';
import { ChevronDown, Search, X } from 'lucide-react';
import { useSaveRule } from '@/components/useSaveRule';
import { callApi } from '@/components/client-api';
import { ErrorNote } from '@/components/ErrorNote';
import { Button } from '@/components/ui';
import type { LeaveTypeRule } from '@/lib/leave-ledger';

const field = 'min-h-10 rounded-button border border-border bg-bg px-3 text-sm';
const pill = 'flex min-h-10 cursor-pointer items-center justify-center rounded-button border border-border px-3 text-sm font-semibold text-muted has-[:checked]:border-primary has-[:checked]:bg-primary-tint has-[:checked]:text-primary has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-primary/40';

type Pick = { id: string; name: string; kind: 'g' | 'e' };

function Row({ label, children }: { label: ReactNode; children: ReactNode }) {
  return (
    <div className="flex min-h-12 items-center justify-between gap-3 border-b border-border py-2">
      <span className="font-semibold">{label}</span>
      <div className="flex shrink-0 items-center gap-2">{children}</div>
    </div>
  );
}

function Check({ name, on, label, hint }: { name: string; on: boolean; label: string; hint?: string }) {
  return (
    <label className="flex min-h-12 cursor-pointer items-center justify-between gap-3 border-b border-border py-2 last:border-b-0">
      <span className="flex flex-col">
        <span className="font-semibold">{label}</span>
        {hint && <span className="text-xs text-faint">{hint}</span>}
      </span>
      <input name={name} type="checkbox" defaultChecked={on} className="size-5 shrink-0 accent-primary" />
    </label>
  );
}

export function TypeRuleForm({ code, version, rule, groups, people, builtin }: { code: string; version: number; rule: LeaveTypeRule; groups: { id: string; name: string }[]; people: { id: string; name: string }[]; builtin: boolean }) {
  const t = useTranslations('admin.leaveTypeRule');
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [err, setErr] = useState<{ code: string; requestId?: string } | null>(null);
  const num = (v: FormDataEntryValue | null) => (v === null || v === '' ? null : Number(v));
  const save = useSaveRule();

  const all = useMemo<Pick[]>(() => [...groups.map((g) => ({ ...g, kind: 'g' as const })), ...people.map((p) => ({ ...p, kind: 'e' as const }))], [groups, people]);
  const [picked, setPicked] = useState<Pick[]>(() => all.filter((x) => (x.kind === 'g' ? rule.targets.groupIds : rule.targets.employeeIds).includes(x.id)));
  const [scope, setScope] = useState<'all' | 'pick'>(picked.length ? 'pick' : 'all');
  const [q, setQ] = useState('');
  const hits = q.trim() ? all.filter((x) => x.name.includes(q.trim()) && !picked.some((p) => p.id === x.id)).slice(0, 8) : [];

  return (
    <form
      ref={save.ref}
      className="flex flex-col gap-6 text-sm"
      onSubmit={async (e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        setBusy(true);
        setErr(null);
        setDone(false);
        const r = await callApi('/api/admin/leave/ledger', { action: 'typeRule', code, expectedVersion: version, rule: { maxDaysPerRequest: num(f.get('max')), minNoticeDays: num(f.get('notice')), reasonRequired: f.get('reason') === 'on', evidenceRequired: false, weekdays: f.getAll('wd').length ? f.getAll('wd').map(Number) : null, targets: { groupIds: f.getAll('tg').map(String), employeeIds: f.getAll('te').map(String) }, nameEn: String(f.get('nameEn') ?? '').trim() || null, averageWageExcluded: f.get('avgEx') === 'on', suspension: f.get('suspension') === 'on' } });
        setBusy(false);
        if (!r.ok) return setErr(r);
        setDone(true);
        save.settle();
        router.refresh();
      }}
    >
      <h2 className="text-lg font-bold">{t('title')}</h2>

      <section className="flex flex-col gap-2">
        <h3 className="text-xs font-bold text-muted">{t('who')}</h3>
        <div role="radiogroup" aria-label={t('who')} className="grid grid-cols-2 gap-2">
          {(['all', 'pick'] as const).map((s) => (
            <label key={s} className={pill}>
              <input type="radio" name="scope" value={s} checked={scope === s} onChange={() => setScope(s)} className="sr-only" />
              {t(s === 'all' ? 'scopeAll' : 'scopePick')}
            </label>
          ))}
        </div>
        {scope === 'pick' && (
          <div className="flex flex-col gap-2">
            {picked.length > 0 && (
              <ul className="flex flex-wrap gap-1.5">
                {picked.map((p) => (
                  <li key={p.id} className="flex min-h-8 max-w-full items-center gap-1 rounded-button bg-surface py-0.5 pr-0.5 pl-2.5">
                    <input type="hidden" name={p.kind === 'g' ? 'tg' : 'te'} value={p.id} />
                    <span className="shrink-0 text-xs text-faint">{t(p.kind === 'g' ? 'kindGroup' : 'kindPerson')}</span>
                    <span className="truncate">{p.name}</span>
                    <button type="button" aria-label={t('remove', { name: p.name })} onClick={() => setPicked(picked.filter((x) => x.id !== p.id))} className="grid size-8 shrink-0 place-items-center rounded-button text-muted hover:bg-bg hover:text-text">
                      <X aria-hidden size={14} />
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <div className="relative">
              <Search aria-hidden size={16} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-faint" />
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('findPlaceholder')} aria-label={t('findPlaceholder')} className={`${field} w-full pl-9`} autoComplete="off" />
              {hits.length > 0 && (
                <ul className="absolute inset-x-0 top-full z-10 mt-1 overflow-hidden rounded-button border border-border bg-bg shadow-card">
                  {hits.map((x) => (
                    <li key={x.id}>
                      <button
                        type="button"
                        onClick={() => {
                          setPicked([...picked, x]);
                          setQ('');
                        }}
                        className="flex min-h-10 w-full items-center gap-2 px-3 text-left hover:bg-surface"
                      >
                        <span className="w-8 shrink-0 text-xs text-faint">{t(x.kind === 'g' ? 'kindGroup' : 'kindPerson')}</span>
                        <span className="truncate">{x.name}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            {picked.length === 0 && <p className="text-xs text-faint">{t('pickEmpty')}</p>}
          </div>
        )}
      </section>

      <section className="flex flex-col">
        <h3 className="pb-1 text-xs font-bold text-muted">{t('when')}</h3>
        <Row label={t('notice')}>
          <input name="notice" type="number" inputMode="numeric" min="0" max="365" step="1" defaultValue={rule.minNoticeDays ?? ''} placeholder="—" aria-label={t('notice')} className={`${field} w-16 text-right`} />
          <span className="w-14 text-muted">{t('noticeUnit')}</span>
        </Row>
        <Row label={t('max')}>
          <input name="max" type="number" inputMode="decimal" min="0.03125" max="365" step="0.03125" defaultValue={rule.maxDaysPerRequest ?? ''} placeholder="—" aria-label={t('max')} className={`${field} w-16 text-right`} />
          <span className="w-14 text-muted">{t('maxUnit')}</span>
        </Row>
        <div className="flex flex-col gap-2 border-b border-border py-3">
          <span className="font-semibold">{t('weekdays')}</span>
          <div className="grid grid-cols-7 gap-1.5">
            {[1, 2, 3, 4, 5, 6, 7].map((d) => (
              <label key={d} className={`${pill} px-0`}>
                <input type="checkbox" name="wd" value={d} defaultChecked={!rule.weekdays || rule.weekdays.includes(d)} className="sr-only" />
                {t(`wd.${d}`)}
              </label>
            ))}
          </div>
        </div>
        <Check name="reason" on={rule.reasonRequired} label={t('reason')} />
        <p className="pt-2 text-xs text-faint">{t('blankNoLimit')}</p>
      </section>

      <section className="flex flex-col">
        <h3 className="pb-1 text-xs font-bold text-muted">{t('pay')}</h3>
        <Check name="suspension" on={rule.suspension === true} label={t('suspension')} hint={t('suspensionHint')} />
        <Check name="avgEx" on={rule.averageWageExcluded === true} label={t('avgEx')} hint={t('avgExHint')} />
      </section>

      {!builtin && (
        <details className="group" open={!!rule.nameEn}>
          <summary className="flex min-h-10 w-fit cursor-pointer list-none items-center gap-1 text-muted [&::-webkit-details-marker]:hidden">
            {t('more')}
            <ChevronDown aria-hidden size={16} className="transition-transform group-open:rotate-180" />
          </summary>
          <label className="flex flex-col gap-1 pt-1">
            <span className="font-semibold">{t('nameEn')}</span>
            <input name="nameEn" maxLength={40} defaultValue={rule.nameEn ?? ''} lang="en" className={field} autoComplete="off" />
          </label>
        </details>
      )}

      {err && <ErrorNote code={err.code} requestId={err.requestId} namespace="admin.leaveTypeRule" />}
      <div className="flex items-center gap-3">
        <Button type="submit" size="sm" disabled={busy || !save.dirty}>
          {t('save')}
        </Button>
        {done && (
          <span role="status" className="text-ok">
            {t('saved')}
          </span>
        )}
      </div>
    </form>
  );
}
