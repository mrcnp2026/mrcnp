import { describe, expect, it } from 'vitest';
import { sliceBoxes } from '@/lib/slice-boxes';

describe('면적 블록', () => {
  it('칸 넓이가 금액 비율과 같고 전체를 빈틈없이 채운다', () => {
    const ns = [6378, 1352, 244, 165, 83, 18, 8];
    const sum = ns.reduce((a, n) => a + n, 0);
    const b = sliceBoxes(ns);
    b.forEach((x, i) => expect((x.w * x.h) / 10_000).toBeCloseTo(ns[i] / sum, 6));
    b.forEach((x) => { expect(x.x + x.w).toBeLessThanOrEqual(100.0001); expect(x.y + x.h).toBeLessThanOrEqual(100.0001); });
  });
  it('모두 0이어도 숫자가 깨지지 않는다', () => expect(sliceBoxes([0, 0]).every((x) => Number.isFinite(x.w))).toBe(true));
});
