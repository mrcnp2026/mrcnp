// 개인별 교육현황 (결정 개발-70, 2026-12-11) — 법정교육 이수표(직원 × 법정교육) · 교육 기록 한 표(사내 + 외부) · 외부교육 넣기 · 엑셀. 관리자만.
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Card, CardTitle, Chip, PageShell } from '@/components/ui';
import { getMe } from '@/lib/auth';
import { toKstDate } from '@/lib/time';
import { yearReport } from '@/lib/training-data';
import { ExternalForm } from '../TrainingForms';

export default async function TrainingRecordsPage({ searchParams }: { searchParams: Promise<{ y?: string; p?: string }> }) {
  const me = await getMe();
  if (!me || me.role !== 'admin') redirect('/punch');
  const sp = await searchParams;
  const thisYear = Number(toKstDate(new Date()).slice(0, 4));
  const year = /^\d{4}$/.test(sp.y ?? '') && Math.abs(Number(sp.y) - thisYear) <= 10 ? Number(sp.y) : thisYear;
  const t = await getTranslations('admin.training');
  const { people, records, law, external } = await yearReport(year);
  const who = new Map(people.map((p) => [p.id, p]));
  const pick = sp.p && who.has(sp.p) ? sp.p : null;
  const shown = pick ? records.filter((r) => r.employeeId === pick) : records;
  const active = people.filter((p) => p.active);
  const lawPeople = active.filter((p) => !pick || p.id === pick);
  const kindLabel = (k: string) => (k === 'law' ? t('kindLaw') : k === 'inhouse' ? t('kindInhouse') : t(`xKinds.${k}`));
  const q = (y: number, p: string | null) => `/admin/training/records?y=${y}${p ? `&p=${p}` : ''}`;
  const chip = 'inline-flex h-8 items-center rounded-button border border-border bg-bg px-3 text-sm font-semibold text-text hover:bg-surface';

  return (
    <PageShell wide>
      <Link prefetch={false} href="/admin/training" className="inline-flex min-h-9 items-center self-start text-sm font-medium text-muted">‹ {t('title')}</Link>
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-bold">{t('recordsTitle')}</h1>
        <a href={`/api/admin/training/records?y=${year}`} className={chip}>{t('exportYear', { y: year })}</a>
      </header>
      <form className="flex flex-wrap items-center gap-2" action="/admin/training/records">
        <Link prefetch={false} href={q(year - 1, pick)} className={chip} aria-label={t('prevYear')}>‹</Link>
        <span className="num font-bold">{year}</span>
        <input type="hidden" name="y" value={year} />
        {year < thisYear && <Link prefetch={false} href={q(year + 1, pick)} className={chip} aria-label={t('nextYear')}>›</Link>}
        <select name="p" defaultValue={pick ?? ''} className="min-h-9 rounded-button border border-border bg-bg px-2 text-sm" aria-label={t('xPerson')}>
          <option value="">{t('everyone')}</option>
          {active.map((p) => (
            <option key={p.id} value={p.id}>{p.name}</option>
          ))}
        </select>
        <button type="submit" className={chip}>{t('show')}</button>
      </form>

      <Card className="flex flex-col gap-3">
        <CardTitle>{t('lawTitle')}</CardTitle>
        {law.length === 0 ? (
          <p className="text-sm text-faint">{t('lawEmpty')}</p>
        ) : (
          // 폰: 사람마다 카드(가로 스크롤 금지). 넓은 화면: 표
          <>
            <ul className="flex flex-col divide-y divide-border lg:hidden">
              {lawPeople.map((p) => (
                <li key={p.id} className="flex flex-col gap-1 py-2 text-sm">
                  <span className="font-semibold">{p.name}</span>
                  <span className="flex flex-wrap gap-1">
                    {law.flatMap(({ course, cells }) => (cells.get(p.id) ?? []).map((c, i) => c && (
                      <Chip key={`${course.id}${i}`} tone={c.done ? 'ok' : 'warn'}>{course.name}{c.label !== 'Y' ? ` ${t(`half.${c.label}`)}` : ''} · {c.done ? t('doneMark') : t('notDoneMark')}</Chip>
                    )))}
                  </span>
                </li>
              ))}
            </ul>
            {/* 법정교육 종류가 많으면 표 안에서만 옆으로 밀린다(화면 전체는 넘치지 않음) */}
            <div className="hidden overflow-x-auto lg:block">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border text-left text-muted">
                  <th className="py-2 pr-2 font-medium">{t('xPerson')}</th>
                  {law.flatMap(({ course, periods }) => periods.map((pr) => (
                    <th key={`${course.id}${pr}`} className="px-2 py-2 font-medium">{course.name}{pr !== 'Y' ? ` ${t(`half.${pr}`)}` : ''}</th>
                  )))}
                </tr>
              </thead>
              <tbody>
                {lawPeople.map((p) => (
                  <tr key={p.id} className="border-b border-border last:border-0">
                    <td className="py-2 pr-2 font-semibold">{p.name}</td>
                    {law.flatMap(({ course, cells }) => (cells.get(p.id) ?? []).map((c, i) => (
                      <td key={`${course.id}${i}`} className="num px-2 py-2">
                        {c === null ? <span className="text-faint">—</span> : <span className={c.done ? 'text-ok' : 'text-warn'}>{c.done ? t('doneMark') : t('notDoneMark')}{c.need ? ` ${c.hours}/${c.need}h` : ''}</span>}
                      </td>
                    )))}
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
          </>
        )}
      </Card>

      <Card className="flex flex-col gap-3">
        <CardTitle>{t('recordsList', { n: shown.length })}</CardTitle>
        {shown.length === 0 ? (
          <p className="text-sm text-faint">{t('recentEmpty')}</p>
        ) : (
          <ul className="flex flex-col divide-y divide-border">
            {shown.map((r) => (
              <li key={`${r.source}${r.refId}${r.employeeId}`} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2 text-sm">
                <span className="num w-28 shrink-0 text-muted">{r.date ?? '—'}</span>
                {!pick && <span className="w-20 shrink-0 font-semibold">{who.get(r.employeeId)?.name ?? ''}</span>}
                <span className="min-w-0 flex-1">
                  {r.source === 'session' ? <Link prefetch={false} href={`/admin/training/${r.refId}`} className="font-medium hover:underline">{r.title}</Link> : <span className="font-medium">{r.title}</span>}
                  {r.provider && <span className="text-muted"> · {r.provider}</span>}
                </span>
                <Chip tone="neutral">{kindLabel(r.kind)}</Chip>
                {r.hours !== null && <span className="num text-muted">{t('hoursValue', { n: r.hours })}</span>}
                <span className={r.completed ? 'text-ok' : r.completed === false ? 'text-warn' : 'text-faint'}>{r.completed ? t('doneMark') : r.completed === false ? t('notDoneMark') : t('notSigned')}</span>
                {r.certificateNo && <span className="num text-xs text-muted">{r.certificateNo}</span>}
                {r.hasFile && <a href={`/api/admin/training/external-file?id=${r.refId}`} target="_blank" rel="noreferrer" className="text-xs font-semibold text-primary">{t('certFile')}</a>}
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card className="flex flex-col gap-3">
        <CardTitle>{t('xTitle')}</CardTitle>
        <p className="text-xs text-faint">{t('xIntro')}</p>
        <ExternalForm people={active.map((p) => ({ id: p.id, label: p.name }))} />
        {external.filter((x) => !pick || x.employeeId === pick).length > 0 && (
          <ul className="flex flex-col divide-y divide-border">
            {external.filter((x) => !pick || x.employeeId === pick).map((x) => (
              <li key={x.id} className="py-2">
                <details>
                  <summary className="cursor-pointer text-sm">{who.get(x.employeeId)?.name} · {x.title} <span className="num text-muted">{x.startOn ?? ''}</span></summary>
                  <div className="pt-3"><ExternalForm initial={x} people={active.map((p) => ({ id: p.id, label: p.name }))} /></div>
                </details>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </PageShell>
  );
}
