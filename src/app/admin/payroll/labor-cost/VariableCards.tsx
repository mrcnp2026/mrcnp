'use client';
// 변동 인건비 카드 4개 (2026-12-23 의뢰인 · 플렉스 162859200 스샷): 총 초과근무수당 · 1인당 초과근무수당 · 1인당 연장시간 · 초과근무수당 비율.
// 카드마다 제목(누르면 자세히) · ⓘ 설명 · 큰 숫자 + 단위 + 「이번 달」 · 전달 대비 · 부서별 범례 · 부서별 선 그래프(진행 중인 달은 점선) · 손을 대면 그 달 값.
// 월간 · 분기를 이 안에서 바로 바꾼다(서버에 다시 묻지 않는다). 전달 대비는 좋고 나쁨이 아니라 방향만 — 색 없이 화살표(인건비 현황 큰 숫자와 같은 규칙).
import { ArrowDownRight, ArrowUpRight } from 'lucide-react';
import { useFormatter, useTranslations } from 'next-intl';
import Link from 'next/link';
import { useState } from 'react';
import { HelpTip } from '@/components/Help';
import { lastAndDelta, metricOf, toQuarters, type VarMetric, type VarSeries } from '@/lib/payroll/variable-cost';

const SERIES = ['series-1', 'series-2', 'series-3', 'series-4', 'series-5'] as const;
const DOT = { 'series-1': 'bg-series-1', 'series-2': 'bg-series-2', 'series-3': 'bg-series-3', 'series-4': 'bg-series-4', 'series-5': 'bg-series-5' } as const;
const CARDS: { k: VarMetric; href?: string }[] = [{ k: 'total', href: '/admin/payroll/runs' }, { k: 'avg', href: '/admin/payroll/runs' }, { k: 'hours', href: '/admin/reports/attendance' }, { k: 'ratio' }];

export function VariableCards({ series, names, current }: { series: VarSeries; names: Record<string, string>; current: string }) {
  const t = useTranslations('admin.laborCost.var');
  const f = useFormatter();
  const [unit, setUnit] = useState<'month' | 'quarter'>('month');
  const s = unit === 'month' ? series : toQuarters(series);
  const label = (p: string) => (p.includes('Q') ? t('periodQuarter', { y: p.slice(0, 4), q: p.slice(-1) }) : t('periodMonth', { y: p.slice(0, 4), m: Number(p.slice(5, 7)) }));
  // 진행 중인 기간(이번 달 · 이번 분기) — 아직 끝나지 않아 마지막 선을 점선으로
  const live = (p: string) => (p.includes('Q') ? p === `${current.slice(0, 4)}-Q${Math.ceil(Number(current.slice(5, 7)) / 3)}` : p === current);
  const fmt = (k: VarMetric, v: number) => (k === 'total' || k === 'avg' ? f.number(Math.round(v / 10_000)) : k === 'hours' ? f.number(v, { maximumFractionDigits: 1 }) : f.number(v, { maximumFractionDigits: 2 }));
  const empty = s.all.every((c) => metricOf('total', c) === null && metricOf('hours', c) === null);

  return (
    <section aria-label={t('title')} className="flex flex-col gap-3">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-lg font-bold">{t('title')}</h2>
          <p className="text-sm text-muted">{t('desc')}</p>
        </div>
        <div role="tablist" aria-label={t('unitLabel')} className="flex gap-1 rounded-button bg-surface p-1">
          {(['month', 'quarter'] as const).map((u) => (
            <button key={u} type="button" role="tab" aria-selected={unit === u} onClick={() => setUnit(u)} className={`inline-flex min-h-9 items-center rounded-button px-3 text-sm transition-colors duration-150 ${unit === u ? 'bg-bg font-semibold text-text shadow-card' : 'text-muted hover:text-text'}`}>
              {t(u)}
            </button>
          ))}
        </div>
      </div>
      {empty ? (
        <p className="rounded-card border border-border bg-bg p-5 text-sm text-faint">{t('empty')}</p>
      ) : (
        <div className="grid gap-3 lg:grid-cols-2">
          {CARDS.map(({ k, href }) => {
            const { last, delta, at } = lastAndDelta(s.all.map((c) => metricOf(k, c)));
            // 큰 숫자의 기간: 정말 지금 기간이면 「이번 달 · 이번 분기」, 아니면 그 기간 이름(예: 확정 급여가 9월까지면 「2026년 9월」)
            const when = at === null ? '' : live(s.periods[at]) ? t(unit === 'month' ? 'thisMonth' : 'thisQuarter') : label(s.periods[at]);
            const lines = s.depts.map((d, i) => ({ key: d.id ?? '', name: names[d.id ?? ''] ?? '', color: SERIES[i % SERIES.length], values: d.cells.map((c) => metricOf(k, c)) }));
            return (
              <article key={k} className="flex min-w-0 flex-col gap-3 rounded-card border border-border bg-bg p-5">
                <div className="flex flex-wrap items-center gap-x-1">
                  {href ? <Link prefetch={false} href={href} className="text-sm font-semibold hover:text-primary hover:underline">{t(`m.${k}.title`)}</Link> : <span className="text-sm font-semibold">{t(`m.${k}.title`)}</span>}
                  <HelpTip>{t(`m.${k}.info`)}</HelpTip>
                </div>
                <p className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                  <span className="num text-3xl leading-none font-bold tracking-tight">{last === null ? '–' : fmt(k, last)}</span>
                  <span className="text-sm font-semibold">{t(`m.${k}.unit`)}</span>
                  <span className="text-xs text-muted">{when}</span>
                  {delta !== null && Math.abs(delta) >= 0.005 && (
                    <span className="num ml-auto inline-flex items-center gap-0.5 text-xs font-semibold text-text">
                      {delta > 0 ? <ArrowUpRight aria-hidden size={14} strokeWidth={2.25} /> : <ArrowDownRight aria-hidden size={14} strokeWidth={2.25} />}
                      {t(unit === 'month' ? 'vsPrevMonth' : 'vsPrevQuarter', { p: `${delta > 0 ? '+' : ''}${f.number(delta, { maximumFractionDigits: 2 })}` })}
                    </span>
                  )}
                </p>
                {/* 범례 — 2개 이상일 때 (색만으로 구분하지 않게 이름을 같이) */}
                {lines.length > 1 && (
                  <ul className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted">
                    {lines.map((l) => (
                      <li key={l.key} className="flex items-center gap-1.5"><span aria-hidden className={`size-2 rounded-full ${DOT[l.color]}`} />{l.name}</li>
                    ))}
                  </ul>
                )}
                <Lines periods={s.periods} lines={lines} live={live} label={label} fmt={(v) => `${fmt(k, v)}${t(`m.${k}.unit`)}`} aria={t(`m.${k}.title`)} ongoing={t('ongoing')} />
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}

/** 부서별 선 그래프. 선은 SVG(비율 고정 안 함 · 두께 고정), 점 · 글자는 HTML(폰에서도 크기 그대로). 손을 대면 세로선 + 그 기간 부서별 값 */
function Lines({ periods, lines, live, label, fmt, aria, ongoing }: { ongoing: string; periods: string[]; lines: { key: string; name: string; color: (typeof SERIES)[number]; values: (number | null)[] }[]; live: (p: string) => boolean; label: (p: string) => string; fmt: (v: number) => string; aria: string }) {
  const [hover, setHover] = useState<number | null>(null);
  const n = periods.length;
  const vals = lines.flatMap((l) => l.values).filter((v): v is number => v !== null);
  if (!vals.length) return <div className="h-36" />;
  const lo = Math.min(...vals), hi = Math.max(...vals);
  const pad = (hi - lo) * 0.15 || Math.abs(hi) * 0.15 || 1;
  const y = (v: number) => 90 - ((v - (lo - pad)) / (hi + pad - (lo - pad))) * 80;
  const x = (i: number) => (n === 1 ? 50 : 3 + (i / (n - 1)) * 94);
  const lastLive = n > 1 && live(periods[n - 1]);
  // 값이 있는 점끼리만 잇는다. 마지막(진행 중) 구간은 따로 점선
  const path = (v: (number | null)[], upto: number) => v.slice(0, upto).map((p, i) => (p === null ? '' : `${i === 0 || v[i - 1] === null ? 'M' : 'L'}${x(i)} ${y(p)}`)).join(' ');
  return (
    <div className="flex flex-col gap-1">
      <div className="relative h-36" role="img" aria-label={`${aria}: ${lines.map((l) => `${l.name} ${l.values.map((v, i) => (v === null ? '' : `${label(periods[i])} ${fmt(v)}`)).filter(Boolean).join(', ')}`).join(' / ')}`} onMouseLeave={() => setHover(null)}>
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden className="absolute inset-0 size-full overflow-visible">
          {lines.map((l) => {
            const a = l.values[n - 2], b = l.values[n - 1];
            return (
              <g key={l.key} style={{ stroke: `var(--t-color-${l.color})` }}>
                <path d={path(l.values, lastLive ? n - 1 : n)} fill="none" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
                {lastLive && a != null && b != null && <path d={`M${x(n - 2)} ${y(a)} L${x(n - 1)} ${y(b)}`} fill="none" strokeWidth="2" strokeDasharray="3 3" vectorEffect="non-scaling-stroke" />}
              </g>
            );
          })}
          {hover !== null && <line x1={x(hover)} x2={x(hover)} y1="4" y2="96" className="stroke-border" strokeWidth="1" vectorEffect="non-scaling-stroke" />}
        </svg>
        {/* 점 (값이 하나뿐인 달도 보이게) */}
        {lines.flatMap((l) => l.values.map((v, i) => v === null ? null : (
          <span key={`${l.key}${i}`} aria-hidden className={`absolute size-2 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-bg ${DOT[l.color]} ${hover === i ? 'scale-125' : ''}`} style={{ left: `${x(i)}%`, top: `${y(v)}%` }} />
        )))}
        {/* 손을 대는 칸 — 점보다 넓게 (폰은 눌러서) */}
        {periods.map((p, i) => (
          <button key={p} type="button" aria-label={label(p)} onMouseEnter={() => setHover(i)} onFocus={() => setHover(i)} onClick={() => setHover(hover === i ? null : i)} className="absolute inset-y-0 -translate-x-1/2 cursor-default" style={{ left: `${x(i)}%`, width: `${Math.max(8, 94 / Math.max(1, n - 1))}%` }} />
        ))}
        {hover !== null && (
          // 손댄 쪽 반대편에 띄운다(가운데보다 오른쪽이면 왼쪽으로) — 이름 · 값이 꺾이지 않게 내용 폭 그대로
          <div role="status" className={`pointer-events-none absolute top-0 z-10 w-max max-w-72 rounded-button bg-text px-3 py-2 text-xs text-bg shadow-pop ${x(hover) > 50 ? '-translate-x-full -ml-2' : 'ml-2'}`} style={{ left: `${x(hover)}%` }}>
            <p className="pb-1 font-semibold whitespace-nowrap">{label(periods[hover])}{live(periods[hover]) && <span className="font-normal opacity-80"> · {ongoing}</span>}</p>
            {lines.map((l) => (
              <p key={l.key} className="num flex items-center justify-between gap-4 whitespace-nowrap">
                <span className="flex items-center gap-1.5"><span aria-hidden className={`size-2 shrink-0 rounded-full ${DOT[l.color]}`} />{l.name}</span>
                <span className="font-semibold">{l.values[hover] === null ? '–' : fmt(l.values[hover]!)}</span>
              </p>
            ))}
          </div>
        )}
      </div>
      <p className="num flex justify-between text-xs text-faint">
        <span>{label(periods[0])}</span>
        {n > 1 && <span>{label(periods[n - 1])}</span>}
      </p>
    </div>
  );
}
