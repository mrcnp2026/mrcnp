'use client';
// 한 줄 점 분포 — 부서마다 점 하나를 같은 눈금 위에 놓아 「얼마나 벌어졌나 · 회사 전체의 어느 쪽인가」를 본다 (2026-12-23).
// 이름 · 값은 점마다 번갈아 위아래로 붙인다. 왼쪽 끝 · 오른쪽 끝 점은 글자가 밖으로 나가지 않게 안쪽으로 맞춘다.
import { C, niceMax, useInView } from './base';

export type StripDot = { key: string; name: string; color: string; n: number; text: string };

export function DotStrip({ dots, main, unit, ariaLabel }: { dots: StripDot[]; main: { name: string; n: number; text: string }; unit: string; ariaLabel: string }) {
  const [ref, inView] = useInView<HTMLDivElement>(0.15);
  const max = niceMax(Math.max(main.n, ...dots.map((d) => d.n)));
  const x = (v: number) => (v / max) * 100;
  const list = [...dots].sort((a, b) => a.n - b.n);
  const side = (p: number) => (p < 16 ? 'left-0 items-start text-left' : p > 84 ? 'right-0 items-end text-right' : 'left-1/2 -translate-x-1/2 items-center text-center');
  return (
    <div ref={ref} role="img" aria-label={`${ariaLabel}: ${main.name} ${main.text}, ${list.map((d) => `${d.name} ${d.text}`).join(', ')}`} className={`od-wait ${inView ? 'od-in' : ''} flex flex-1 flex-col justify-center px-2`}>
      <div className="relative h-52">
        {/* 회사 전체까지의 옅은 띠 + 짧은 세로 눈금(글자를 가로지르지 않게) */}
        <span aria-hidden className="absolute inset-x-0 top-1/2 h-2 -translate-y-1/2 rounded-full bg-rail ring-1 ring-border" />
        <span aria-hidden className="od-barx absolute top-1/2 left-0 h-2 -translate-y-1/2 rounded-full" style={{ width: `${x(main.n)}%`, background: `linear-gradient(to right, ${C.accent2}, ${C.accent})` }} />
        <span aria-hidden className="absolute top-1/2 h-7 w-0.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-text" style={{ left: `${x(main.n)}%` }} />
        {list.map((d, i) => {
          const up = i % 2 === 1;
          const p = x(d.n);
          return (
            <span key={d.key} className="absolute top-1/2" style={{ left: `${p}%` }}>
              <span className="od-in-fade absolute size-4 -translate-x-1/2 -translate-y-1/2 rounded-full ring-3 ring-bg" style={{ background: d.color, animationDelay: `calc(${(0.3 + i * 0.12).toFixed(2)}s * var(--od-t))` }} />
              <span className={`absolute flex w-max max-w-28 flex-col text-xs leading-tight ${up ? 'bottom-4' : 'top-4'} ${side(p)}`}>
                <b className="num text-sm">{d.text}</b>
                <span className="break-keep text-muted">{d.name}</span>
              </span>
            </span>
          );
        })}
      </div>
      <div aria-hidden className="num flex justify-between border-t border-border pt-1.5 text-xs text-faint">
        {[0, 1, 2, 3, 4].map((g) => <span key={g}>{(max / 4) * g}{unit}</span>)}
      </div>
    </div>
  );
}
