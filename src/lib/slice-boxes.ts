// 면적 블록(트리맵)의 칸 나누기 — 순수 계산. 그리는 곳은 components/charts/PartBlocks
type Box = { x: number; y: number; w: number; h: number };
/** 큰 것부터 넓은 쪽을 잘라 채운다. w · h는 화면 비율(가로가 약 두 배) */
export function sliceBoxes(ns: readonly number[], w = 200, h = 100): Box[] {
  let r: Box = { x: 0, y: 0, w, h };
  let left = ns.reduce((a, n) => a + n, 0);
  return ns.map((n) => {
    const s = left > 0 ? n / left : 0;
    left -= n;
    const wide = r.w >= r.h;
    const b = wide ? { ...r, w: r.w * s } : { ...r, h: r.h * s };
    r = wide ? { ...r, x: r.x + b.w, w: r.w - b.w } : { ...r, y: r.y + b.h, h: r.h - b.h };
    return { x: (b.x / w) * 100, y: (b.y / h) * 100, w: (b.w / w) * 100, h: (b.h / h) * 100 };
  });
}
