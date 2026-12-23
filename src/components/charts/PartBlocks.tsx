// 전체를 나눈 모양 두 가지 (2026-12-23) — 서버에서도 그린다. 이름 · 금액 · 비율은 아래 목록에 늘 같이 적어 색만으로 구분하지 않는다.
//   area: 면적 블록(트리맵) — 하나가 대부분일 때 「무엇이 큰가」   band: 한 덩어리 띠 — 비슷한 몇 가지로 나뉠 때 「어떻게 나뉘나」
// 색은 한 계열의 진한 → 옅은 단계(큰 것이 진하다).
import { sliceBoxes } from '@/lib/slice-boxes';

export type Part = { key: string; label: string; n: number; text: string };

const SHADE = [100, 72, 52, 38, 27, 19, 13];
const shade = (base: string, i: number) => `color-mix(in srgb, ${base} ${SHADE[Math.min(i, SHADE.length - 1)]}%, var(--t-color-bg))`;

export function PartBlocks({ parts, shape, base, ariaLabel }: { parts: Part[]; shape: 'area' | 'band'; base: string; ariaLabel: string }) {
  const list = parts.filter((p) => p.n > 0).sort((a, b) => b.n - a.n);
  const total = list.reduce((a, p) => a + p.n, 0);
  const pct = (p: Part) => Math.round((p.n / total) * 1000) / 10;
  const boxes = shape === 'area' ? sliceBoxes(list.map((p) => p.n)) : sliceBoxes(list.map((p) => p.n), 1e6, 1);
  return (
    <div className="flex flex-1 flex-col gap-4">
      <div role="img" aria-label={`${ariaLabel}: ${list.map((p) => `${p.label} ${pct(p)}%`).join(', ')}`} className={`fx-fade relative overflow-hidden rounded-button ${shape === 'area' ? 'min-h-48 flex-1' : 'min-h-20 flex-1'}`}>
        {list.map((p, i) => {
          const b = boxes[i];
          const dark = i === 0; // 가장 진한 칸만 흰 글자
          return (
            <div key={p.key} title={`${p.label} ${p.text} · ${pct(p)}%`} className="absolute overflow-hidden border-r-2 border-b-2 border-bg" style={{ left: `${b.x}%`, top: `${b.y}%`, width: `${b.w}%`, height: `${b.h}%`, background: shade(base, i) }}>
              {b.w >= 15 && b.h >= 25 && (
                <span className={`flex flex-col p-1.5 leading-tight whitespace-nowrap sm:p-2.5 ${dark ? 'text-on-primary' : 'text-text'}`}>
                  <span className="truncate text-xs">{p.label}</span>
                  <b className={`num ${i === 0 ? 'text-xl' : 'text-sm'}`}>{pct(p)}%</b>
                </span>
              )}
            </div>
          );
        })}
      </div>
      <ul className="grid grid-cols-1 gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
        {list.map((p, i) => (
          <li key={p.key} className="flex min-w-0 items-center gap-2">
            <span aria-hidden className="size-2.5 shrink-0 rounded-sm" style={{ background: shade(base, i) }} />
            <span className="min-w-0 flex-1 truncate text-muted">{p.label}</span>
            <span className="num font-bold whitespace-nowrap">{p.text}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
