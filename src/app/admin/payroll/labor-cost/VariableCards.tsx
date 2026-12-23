'use client';
// 변동 인건비 카드 4개 (2026-12-23 의뢰인 · 플렉스 162859200 스샷): 총 초과근무수당 · 1인당 초과근무수당 · 1인당 연장시간 · 초과근무수당 비율.
// 카드마다 제목(누르면 자세히) · ⓘ 설명 · 큰 숫자 + 단위 + 「이번 달」 · 전달 대비 · 범례 · 곡선 그래프(회사 전체 = 초록 면, 부서 = 가는 선, components/charts/LinesChart) · 손을 대면 그 달 값.
// 월간 · 분기를 이 안에서 바로 바꾼다(서버에 다시 묻지 않는다). 전달 대비는 좋고 나쁨이 아니라 방향만 — 색 없이 화살표(인건비 현황 큰 숫자와 같은 규칙).
import { ArrowDownRight, ArrowUpRight } from 'lucide-react';
import { useFormatter, useTranslations } from 'next-intl';
import Link from 'next/link';
import { useState } from 'react';
import { Donut } from '@/components/charts/Donut';
import { DotStrip } from '@/components/charts/DotStrip';
import { LinesChart, type LineDatum } from '@/components/charts/LinesChart';
import { StackColumns } from '@/components/charts/StackColumns';
import { HelpTip } from '@/components/Help';
import { Card } from '@/components/ui';
import { lastAndDelta, metricOf, toQuarters, type VarMetric, type VarSeries } from '@/lib/payroll/variable-cost';

const SERIES = [1, 2, 3, 4, 5].map((i) => `var(--t-color-series-${i})`); // 5번(회색)은 「기타」 자리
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
  // 가로 이름은 짧게 — 「1월」 「1분기」
  const shortLabel = (p: string) => (p.includes('Q') ? t('axisQuarter', { q: p.slice(-1) }) : t('axisMonth', { m: Number(p.slice(5, 7)) }));
  const empty = s.all.every((c) => metricOf('total', c) === null && metricOf('hours', c) === null);

  // 칸마다 묻는 것이 달라 모양도 다르다 (2026-12-23 의뢰인: 「왜 전부 가로 막대인가」)
  //   총액 = 어느 부서 몫인가(도넛 → 여러 기간이면 쌓은 막대) · 1인당 수당 = 회사 평균보다 위인가(세로 막대 + 평균선 → 꺾은선)
  //   연장시간 = 흐름(곡선) · 비율 = 부서끼리 얼마나 벌어졌나(점 분포 → 꺾은선)
  const plot = (k: VarMetric, total: (number | null)[], lines: LineDatum[], at: number, last: number) => {
    const title = t(`m.${k}.title`);
    const text = (v: number) => `${fmt(k, v)}${t(`m.${k}.unit`)}`;
    const man = (v: number) => Math.round(v / 10_000);
    const now = lines.flatMap((l) => (l.values[at] === null ? [] : [{ key: l.key, name: l.name, color: l.color, n: l.values[at]!, text: text(l.values[at]!) }]));
    const one = total.filter((v) => v !== null).length === 1;
    const legend = (mark: string, names = one ? 'hidden' : '') => (
      // 범례 — 색만으로 구분하지 않게 이름을 같이
      <ul className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted">
        {mark && <li className="flex items-center gap-1.5 font-semibold text-text"><span aria-hidden className={mark} />{t('company')}</li>}
        {lines.map((l) => <li key={l.key} className={`items-center gap-1.5 ${names === 'hidden' ? 'hidden' : `flex ${names}`}`}><span aria-hidden className="size-2 rounded-full" style={{ background: l.color }} />{l.name}</li>)}
      </ul>
    );
    if (one && k === 'total') return <Donut slices={now.map((d) => ({ key: d.key, label: d.name, n: man(d.n), color: d.color }))} center={fmt(k, last)} centerLabel={t('company')} ariaLabel={title} />;
    if (one && k === 'ratio') return <>{legend('h-3 w-0.5 rounded-full bg-text')}<DotStrip dots={now} main={{ name: t('company'), n: last, text: text(last) }} unit={t('m.ratio.unit')} ariaLabel={title} /></>;
    if (one && k === 'avg') return <div className="@container flex flex-1 flex-col gap-3">{legend('w-4 border-t-2 border-dashed border-text/60', '@md:hidden')}<StackColumns ariaLabel={title} refN={man(last)} columns={now.map((d) => ({ key: d.key, label: d.name, short: '', tip: d.name, top: d.text, parts: [{ ...d, name: title, n: man(d.n) }] }))} /></div>;
    if (k === 'total') {
      return (
        <>
          {legend('')}
          <StackColumns key={unit} ariaLabel={title} columns={s.periods.map((p, i) => ({ key: p, label: shortLabel(p), short: p.includes('Q') ? undefined : String(Number(p.slice(5, 7))), tip: `${label(p)}${total[i] === null ? '' : ` · ${text(total[i]!)}`}`, parts: lines.flatMap((l) => (l.values[i] === null ? [] : [{ key: l.key, name: l.name, color: l.color, n: man(l.values[i]!), text: text(l.values[i]!) }])) }))} />
        </>
      );
    }
    return (
      <>
        {legend('h-1 w-3.5 rounded-full bg-chart-main')}
        <LinesChart key={unit} straight={k !== 'hours'} labels={s.periods.map(shortLabel)} tips={s.periods.map(label)} main={{ name: t('company'), values: total }} lines={lines} live={live(s.periods[s.periods.length - 1])} liveLabel={t('ongoing')} format={text} tick={(v) => fmt(k, v)} ariaLabel={title} />
      </>
    );
  };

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
            const total = s.all.map((c) => metricOf(k, c));
            const { last, delta, at } = lastAndDelta(total);
            // 큰 숫자의 기간: 정말 지금 기간이면 「이번 달 · 이번 분기」, 아니면 그 기간 이름(예: 확정 급여가 9월까지면 「2026년 9월」)
            const when = at === null ? '' : live(s.periods[at]) ? t(unit === 'month' ? 'thisMonth' : 'thisQuarter') : label(s.periods[at]);
            const lines = s.depts.map((d, i) => ({ key: d.id ?? '', name: names[d.id ?? ''] ?? '', color: SERIES[d.id === 'other' ? 4 : i % SERIES.length], values: d.cells.map((c) => metricOf(k, c)) }));
            return (
              <Card key={k} className="flex min-w-0 flex-col gap-3">
                <div className="flex flex-wrap items-center gap-x-1">
                  {href ? <Link prefetch={false} href={href} className="text-base font-bold hover:text-primary hover:underline">{t(`m.${k}.title`)}</Link> : <span className="text-base font-bold">{t(`m.${k}.title`)}</span>}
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
                {last !== null && plot(k, total, lines, at!, last)}
              </Card>
            );
          })}
        </div>
      )}
    </section>
  );
}
