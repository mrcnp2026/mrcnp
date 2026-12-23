'use client';
// 여러 선 곡선 그래프 — AreaChart와 같은 모양(왼쪽 눈금 · 점선 눈금줄 · 부드러운 곡선 · 끝점 고리 · 진한 초록 말풍선 · 손댄 곳 오른쪽 흐림)에
// 부서 선을 가늘게 얹는다 (2026-12-23 의뢰인: 「새 그래프가 기존 그래프와 이질감이 있다」).
// 주인공은 main(회사 전체) 하나 — 앱의 초록 그라데이션 선 + 옅은 면. 부서는 로그인 타일 색 계열의 가는 선. 진행 중인 마지막 구간은 점선.
// 선은 늘어나는 SVG, 글자 · 점은 HTML이라 좁은 카드 · 폰에서도 글자 크기가 그대로다. 문장은 부르는 쪽이 번역해서 넘긴다.
import { useId, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { C, areaPath, niceMax, smoothPath, useInView, type Pt } from './base';

type Values = (number | null)[];
export type LineDatum = { key: string; name: string; color: string; values: Values };

const DASH = `color-mix(in srgb, ${C.grid} 85%, ${C.text})`;

export function LinesChart({ labels, tips, main, lines, live = false, liveLabel, format, tick, ariaLabel, straight = false }: { straight?: boolean; labels: string[]; tips: string[]; main: { name: string; values: Values }; lines: LineDatum[]; live?: boolean; liveLabel: string; format: (v: number) => string; tick: (v: number) => string; ariaLabel: string }) {
  const [hover, setHover] = useState<number | null>(null);
  const [ref, inView] = useInView<HTMLDivElement>(0.15);
  const id = useId().replace(/:/g, '');
  const n = labels.length;
  // straight: 꺾은선 — 달마다 끊어 읽는 값(금액 · 비율). 기본은 곡선(흐름)
  const line = (p: Pt[], bottom: number) => (straight ? `M${p.map((q) => q.join(',')).join(' L')}` : smoothPath(p, bottom));
  const area = (p: Pt[], bottom: number) => (straight ? `${line(p, bottom)} L${p[p.length - 1][0]},${bottom} L${p[0][0]},${bottom} Z` : areaPath(p, bottom));
  const all = [{ key: 'main', name: main.name, color: C.accent, values: main.values }, ...lines];
  const nums = all.flatMap((l) => l.values).filter((v): v is number => v !== null);
  const max = niceMax(Math.max(0, ...nums));
  const x = (i: number) => (n === 1 ? 50 : 1.5 + (i / (n - 1)) * 97);
  const y = (v: number) => 100 - (v / max) * 100;
  // 값이 이어진 구간끼리만 잇는다. 진행 중인 마지막 구간은 따로 뗀다(점선)
  const split = (v: Values, cut = live) => {
    const runs: Pt[][] = [];
    v.forEach((p, i) => {
      if (p === null) return;
      if (i > 0 && v[i - 1] !== null) runs[runs.length - 1].push([x(i), y(p)]);
      else runs.push([[x(i), y(p)]]);
    });
    const last = runs[runs.length - 1];
    const dashed = cut && v[n - 1] !== null && last && last.length > 1 ? last.slice(-2) : null;
    if (dashed) last.pop();
    return { runs, dashed };
  };
  const endOf = (v: Values) => v.findLastIndex((p) => p !== null);
  const M = split(main.values);
  const every = Math.max(1, Math.ceil(n / 6));
  const h = hover;

  const pick = (e: PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const p = ((e.clientX - r.left) / r.width) * 100;
    setHover(n === 1 ? 0 : Math.max(0, Math.min(n - 1, Math.round(((p - 1.5) / 97) * (n - 1)))));
  };
  const key = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'ArrowRight') setHover((v) => Math.min(n - 1, (v ?? -1) + 1));
    else if (e.key === 'ArrowLeft') setHover((v) => Math.max(0, (v ?? n) - 1));
    else if (e.key === 'Escape') setHover(null);
    else return;
    e.preventDefault();
  };
  const stroke = { fill: 'none', strokeLinecap: 'round', strokeLinejoin: 'round', vectorEffect: 'non-scaling-stroke' } as const;

  return (
    <div
      ref={ref}
      role="img"
      aria-label={`${ariaLabel}: ${all.map((l) => `${l.name} ${l.values.map((v, i) => (v === null ? '' : `${tips[i]} ${format(v)}`)).filter(Boolean).join(', ')}`).join(' / ')}`}
      tabIndex={0}
      onKeyDown={key}
      onBlur={() => setHover(null)}
      className={`od-wait ${inView ? 'od-in' : ''} flex rounded-button outline-none focus-visible:ring-2 focus-visible:ring-primary`}
    >
      <ul aria-hidden className="relative my-2 h-40 w-9 shrink-0">
        {[0, 1, 2, 3, 4].map((g) => (
          <li key={g} className="num absolute right-2 translate-y-1/2 text-xs text-faint" style={{ bottom: `${g * 25}%` }}>{tick((max / 4) * g)}</li>
        ))}
      </ul>
      <div className="min-w-0 flex-1">
        <div className="relative my-2 h-40 touch-pan-y" onPointerMove={pick} onPointerDown={pick} onPointerLeave={(e) => e.pointerType === 'mouse' && setHover(null)}>
          {[0, 1, 2, 3, 4].map((g) => (
            <span key={g} aria-hidden className={`absolute inset-x-0 border-t ${g === 0 ? '' : 'border-dotted'}`} style={{ bottom: `${g * 25}%`, borderColor: g === 0 ? C.grid : DASH }} />
          ))}
          <div className="od-reveal absolute inset-0">
            <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden className="size-full overflow-visible">
              <defs>
                <linearGradient id={`f${id}`} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={C.accent} stopOpacity={0.22} />
                  <stop offset="70%" stopColor={C.accent} stopOpacity={0.05} />
                  <stop offset="100%" stopColor={C.accent} stopOpacity={0} />
                </linearGradient>
                {/* 바탕 좌표로 — 값이 똑같아 선이 수평이면 물체 기준 그라데이션은 그려지지 않는다 */}
                <linearGradient id={`s${id}`} gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="100" y2="0">
                  <stop offset="0%" stopColor={C.accent2} />
                  <stop offset="100%" stopColor={C.accent} />
                </linearGradient>
              </defs>
              {split(main.values, false).runs.map((r, i) => r.length > 1 && <path key={i} d={area(r, 100)} fill={`url(#f${id})`} />)}
              {lines.map((l) => {
                const s = split(l.values);
                return (
                  <g key={l.key} style={{ stroke: l.color }} strokeWidth={1.75}>
                    {s.runs.map((r, i) => <path key={i} d={line(r, 100)} {...stroke} />)}
                    {s.dashed && <path d={line(s.dashed, 100)} strokeDasharray="1 5" {...stroke} />}
                  </g>
                );
              })}
              <g stroke={`url(#s${id})`} strokeWidth={2.8}>
                {M.runs.map((r, i) => <path key={i} d={line(r, 100)} {...stroke} />)}
                {M.dashed && <path d={line(M.dashed, 100)} strokeDasharray="1 6" {...stroke} />}
              </g>
            </svg>
          </div>
          {straight && all.flatMap((l) => l.values.map((v, i) => v !== null && <span key={`${l.key}${i}`} aria-hidden className={`od-endpt absolute -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-bg ${l.key === 'main' ? 'size-2.5' : 'size-1.5'}`} style={{ left: `${x(i)}%`, top: `${y(v)}%`, background: l.color }} />))}
          {/* 끝점 — 부서는 작은 점, 회사 전체는 고리 */}
          {all.map((l) => {
            const i = endOf(l.values);
            return i < 0 ? null : <span key={l.key} aria-hidden className={`od-endpt absolute -translate-x-1/2 -translate-y-1/2 rounded-full ${l.key === 'main' ? 'z-1 size-3 border-2 bg-bg' : 'size-1.5'}`} style={{ left: `${x(i)}%`, top: `${y(l.values[i]!)}%`, ...(l.key === 'main' ? { borderColor: l.color } : { background: l.color }) }} />;
          })}
          {h !== null && (
            <>
              <span aria-hidden className="absolute -inset-y-2 right-0 bg-bg/60" style={{ left: `${x(h)}%` }} />
              <span aria-hidden className="absolute inset-y-0 border-l border-dashed border-muted/60" style={{ left: `${x(h)}%` }} />
              {all.map((l) => l.values[h] !== null && <span key={l.key} aria-hidden className={`absolute -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-bg ${l.key === 'main' ? 'size-3' : 'size-2'}`} style={{ left: `${x(h)}%`, top: `${y(l.values[h]!)}%`, background: l.color }} />)}
              {/* 손댄 쪽 반대편에 띄운다. 폰은 좁아서 반대쪽 끝에 붙인다(화면 밖으로 잘리지 않게) */}
              <div className={`pointer-events-none absolute top-0 z-10 w-max max-w-64 rounded-button px-3 py-2 text-xs shadow-pop ${x(h) > 50 ? 'left-0 lg:left-(--x) lg:-ml-3 lg:-translate-x-full' : 'right-0 lg:right-auto lg:left-(--x) lg:ml-3'}`} style={{ ['--x' as string]: `${x(h)}%`, background: C.ink, color: C.onInk }}>
                <p className="num pb-1 font-bold whitespace-nowrap">{tips[h]}{live && h === n - 1 && <span className="font-normal opacity-80"> · {liveLabel}</span>}</p>
                {all.map((l) => (
                  <p key={l.key} className={`num flex items-center justify-between gap-4 whitespace-nowrap ${l.key === 'main' ? 'font-bold' : ''}`}>
                    <span className="flex items-center gap-1.5"><span aria-hidden className="size-2 shrink-0 rounded-full" style={{ background: l.key === 'main' ? C.accent2 : l.color }} />{l.name}</span>
                    <span>{l.values[h] === null ? '–' : format(l.values[h]!)}</span>
                  </p>
                ))}
              </div>
            </>
          )}
        </div>
        <div aria-hidden className="num relative h-4 text-xs whitespace-nowrap text-faint">
          {labels.map((s, i) => ((n - 1 - i) % every === 0 || h === i) && !(h !== null && h !== i && Math.abs(h - i) < every / 2 + 0.5) && (
            <span key={s} className={`absolute -translate-x-1/2 ${h === i ? 'font-bold text-text' : ''}`} style={{ left: `${Math.min(97, Math.max(3, x(i)))}%` }}>{s}</span>
          ))}
        </div>
      </div>
    </div>
  );
}
