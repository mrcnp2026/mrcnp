'use client';
// 반원 고리 + 묶음 목록 (2026-12-24 의뢰인: 큰 색 덩어리 대신) — 고리는 묶음 두세 개만, 항목은 아래 얇은 줄 목록으로 읽는다.
// 묶음에 손을 대거나 누르면 그 조각만 남고 가운데가 그 묶음의 금액으로 바뀐다. 글자는 부르는 쪽이 만들어 넘긴다.
import { useState } from 'react';
import { useInView } from './base';

export type RingGroup = { key: string; name: string; color: string; n: number; text: string; items: { key: string; label: string; text: string }[] };

const ARC = 'M14,100 A86,86 0 0 1 186,100';

export function PartRing({ groups, centerLabel, center, ariaLabel }: { groups: RingGroup[]; centerLabel: string; center: string; ariaLabel: string }) {
  const [hot, setHot] = useState<string | null>(null);
  const [ref, inView] = useInView<HTMLDivElement>(0.15);
  const total = groups.reduce((a, g) => a + Math.max(0, g.n), 0);
  const share = (g: RingGroup) => (total > 0 ? (Math.max(0, g.n) / total) * 100 : 0);
  const pct = (g: RingGroup) => `${Math.round(share(g) * 10) / 10}%`;
  const arcs = groups.map((g, i) => ({ g, start: groups.slice(0, i).reduce((a, x) => a + share(x), 0) }));
  const sel = groups.find((g) => g.key === hot);
  const dim = (k: string) => (hot === null || hot === k ? 1 : 0.3);
  return (
    <div ref={ref} className={`od-wait ${inView ? 'od-in' : ''} flex flex-1 flex-col gap-4`} onPointerLeave={(e) => e.pointerType === 'mouse' && setHot(null)}>
      <div role="img" aria-label={`${ariaLabel}: ${groups.map((g) => `${g.name} ${g.text} ${pct(g)}`).join(', ')}`} className="relative mx-auto w-full max-w-64">
        <svg viewBox="0 0 200 108" className="od-reveal block w-full" aria-hidden>
          <path d={ARC} fill="none" stroke="var(--t-color-surface)" strokeWidth={16} />
          {arcs.map(({ g, start }) => share(g) > 0 && (
            <path
              key={g.key}
              d={ARC}
              pathLength={100}
              fill="none"
              stroke={g.color}
              strokeWidth={16}
              strokeDasharray={`${Math.max(0.6, share(g) - (groups.length > 1 ? 1 : 0))} 200`}
              strokeDashoffset={-start}
              opacity={dim(g.key)}
              className="cursor-pointer transition-opacity duration-200"
              onPointerEnter={() => setHot(g.key)}
              onPointerDown={() => setHot(g.key)}
            />
          ))}
        </svg>
        <div className="pointer-events-none absolute inset-x-0 bottom-0 flex flex-col items-center">
          <span className="text-xs text-muted">{sel ? `${sel.name} ${pct(sel)}` : centerLabel}</span>
          <span className="num text-2xl font-bold tracking-tight">{sel ? sel.text : center}</span>
        </div>
      </div>
      <ul className="flex flex-col divide-y divide-border">
        {groups.map((g) => (
          <li key={g.key} className="py-2 transition-opacity duration-200" style={{ opacity: hot === null || hot === g.key ? 1 : 0.45 }} onPointerEnter={(e) => e.pointerType === 'mouse' && setHot(g.key)}>
            <button type="button" aria-pressed={hot === g.key} onFocus={() => setHot(g.key)} onBlur={() => setHot(null)} onClick={() => setHot(g.key)} className="flex min-h-9 w-full items-center gap-2 rounded-button text-left text-sm outline-none focus-visible:ring-2 focus-visible:ring-primary">
              <span aria-hidden className="size-2.5 shrink-0 rounded-full" style={{ background: g.color }} />
              <span className="min-w-0 flex-1 truncate font-semibold">{g.name}</span>
              <span className="num font-bold">{g.text}</span>
              <span className="num w-14 shrink-0 rounded-button bg-surface py-0.5 text-center text-xs text-muted">{pct(g)}</span>
            </button>
            {g.items.length > 1 && (
              <ul className="flex flex-col gap-1.5 pb-1 pl-4.5 text-sm text-muted">
                {g.items.map((x) => (
                  <li key={x.key} className="flex items-baseline gap-2"><span className="min-w-0 flex-1 truncate">{x.label}</span><span className="num">{x.text}</span><span aria-hidden className="w-14 shrink-0" /></li>
                ))}
              </ul>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
