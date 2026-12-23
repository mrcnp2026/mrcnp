'use client';
// 쌓은 세로 막대 (2026-12-23 의뢰인: 「전부 가로 막대만 썼다」) — 한 기둥을 몇 조각으로 나눠 합계와 구성을 같이 본다. 조각이 하나면 보통 세로 막대.
// 기준선(refN)이 있으면 점선으로 깔아 위 · 아래를 바로 견준다. 손을 대거나 ←→로 고르면 그 기둥의 조각별 값.
// 글자는 부르는 쪽이 만들어 넘긴다(서버 화면에서도 쓸 수 있게 함수를 받지 않는다). 조각은 아래부터 쌓는다.
import { useState, type KeyboardEvent } from 'react';
import { C, niceMax, useInView } from './base';

export type StackPart = { key: string; name: string; color: string; n: number; text: string };
/** top: 기둥 위에 늘 보이는 글자 · short: 카드가 좁을 때 쓸 짧은 이름(빈 글자면 숨김 — 부르는 쪽이 범례를 보인다) */
export type StackColumn = { key: string; label: string; short?: string; tip: string; top?: string; parts: StackPart[] };

export function StackColumns({ columns, refN, ariaLabel }: { columns: StackColumn[]; refN?: number; ariaLabel: string }) {
  const [hover, setHover] = useState<number | null>(null);
  const [ref, inView] = useInView<HTMLDivElement>(0.15);
  const sum = (c: StackColumn) => c.parts.reduce((a, p) => a + p.n, 0);
  const max = niceMax(Math.max(refN ?? 0, ...columns.map(sum)));
  const k = columns.length;
  const wide = k <= 6;
  const key = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'ArrowRight') setHover((v) => Math.min(k - 1, (v ?? -1) + 1));
    else if (e.key === 'ArrowLeft') setHover((v) => Math.max(0, (v ?? k) - 1));
    else if (e.key === 'Escape') setHover(null);
    else return;
    e.preventDefault();
  };
  return (
    <div
      ref={ref}
      role="img"
      aria-label={`${ariaLabel}: ${columns.filter((c) => c.parts.length).map((c) => `${c.tip} ${c.parts.map((p) => `${p.name} ${p.text}`).join(', ')}`).join(' / ')}`}
      tabIndex={0}
      onKeyDown={key}
      onBlur={() => setHover(null)}
      onPointerLeave={(e) => e.pointerType === 'mouse' && setHover(null)}
      className={`od-wait ${inView ? 'od-in' : ''} @container grid flex-1 grid-cols-[3rem_minmax(0,1fr)] grid-rows-[minmax(11rem,1fr)_auto] pt-6 rounded-button outline-none focus-visible:ring-2 focus-visible:ring-primary`}
    >
      <ul aria-hidden className="relative">
        {[0, 1, 2, 3, 4].map((g) => <li key={g} className="num absolute right-2 translate-y-1/2 text-xs text-faint" style={{ bottom: `${g * 25}%` }}>{((max / 4) * g).toLocaleString('ko-KR', { maximumFractionDigits: 1 })}</li>)}
      </ul>
      <div className="relative">
          {[0, 1, 2, 3, 4].map((g) => <span key={g} aria-hidden className={`absolute inset-x-0 border-t border-border ${g === 0 ? '' : 'border-dashed'}`} style={{ bottom: `${g * 25}%` }} />)}
          <ul className="absolute inset-0 flex items-stretch">
            {columns.map((c, i) => {
              const h = (sum(c) / max) * 100;
              const on = hover === i;
              return (
                <li key={c.key} className="relative flex min-w-0 flex-1 justify-center" onPointerEnter={() => setHover(i)} onPointerDown={() => setHover(i)}>
                  <span className={`od-bar absolute bottom-0 flex flex-col-reverse gap-0.5 overflow-hidden rounded-t-lg transition-opacity duration-200 ${wide ? 'w-1/2 max-w-14' : 'w-3/5 max-w-7'}`} style={{ height: `${h}%`, opacity: hover === null || on ? 1 : 0.35, animationDelay: `calc(${(0.1 + i * 0.05).toFixed(2)}s * var(--od-t))` }}>
                    {c.parts.map((p) => p.n > 0 && <span key={p.key} className="w-full" style={{ flex: `${p.n} 0 0`, background: p.color }} />)}
                  </span>
                  {c.top && <span className="num absolute z-1 rounded-sm bg-bg px-1 text-xs leading-tight font-bold whitespace-nowrap text-text" style={{ bottom: `calc(${h}% + 6px)` }}>{c.top}</span>}
                  {on && c.parts.length > 0 && (
                    <div className={`pointer-events-none absolute top-0 z-10 w-max max-w-64 rounded-button px-3 py-2 text-xs shadow-pop ${i >= k / 2 ? 'right-1/2 mr-5' : 'left-1/2 ml-5'}`} style={{ background: C.main, color: C.onInk }}>
                      <p className="num pb-1 font-bold whitespace-nowrap">{c.tip}</p>
                      {[...c.parts].reverse().map((p) => (
                        <p key={p.key} className="num flex items-center justify-between gap-4 whitespace-nowrap">
                          <span className="flex items-center gap-1.5"><span aria-hidden className="size-2 shrink-0 rounded-full ring-1 ring-on-primary/60" style={{ background: p.color }} />{p.name}</span>
                          <span className="font-semibold">{p.text}</span>
                        </p>
                      ))}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
          {refN !== undefined && <span aria-hidden className="pointer-events-none absolute inset-x-0 border-t-2 border-dashed border-text/60" style={{ bottom: `${(refN / max) * 100}%` }} />}
        </div>
      <ul aria-hidden className="col-start-2 flex pt-1.5">
          {columns.map((c, i) => (
            <li key={c.key} className={`num min-w-0 flex-1 text-center text-xs leading-tight ${wide ? 'px-1 break-keep' : 'whitespace-nowrap'} ${hover === i ? 'font-bold text-text' : 'text-muted'}`}>
              {c.short !== undefined ? <><span className="hidden @md:inline">{c.label}</span><span className="@md:hidden">{c.short}</span></> : c.label}
            </li>
          ))}
      </ul>
    </div>
  );
}
