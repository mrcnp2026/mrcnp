import { describe, expect, it } from 'vitest';
import { buildSeries, lastAndDelta, metricOf, toQuarters } from '@/lib/payroll/variable-cost';

const months = ['2026-01', '2026-02', '2026-03', '2026-04'];
const pay = [
  { month: '2026-01', dept: 'a', otPay: 100_000, pay: 3_000_000, people: 2 },
  { month: '2026-01', dept: 'b', otPay: 50_000, pay: 2_000_000, people: 1 },
  { month: '2026-02', dept: 'a', otPay: 200_000, pay: 3_200_000, people: 2 },
];
const att = [
  { month: '2026-01', dept: 'a', otMinutes: 600, people: 2 },
  { month: '2026-03', dept: 'b', otMinutes: 120, people: 1 },
];

describe('변동 인건비 (2026-12-23)', () => {
  const s = buildSeries(months, pay, att);
  it('회사 전체 칸은 부서 칸을 더한 값', () => {
    expect(s.all[0]).toEqual({ otPay: 150_000, pay: 5_000_000, people: 3, otMinutes: 600, attPeople: 2 });
    expect(s.depts.map((d) => d.id).sort()).toEqual(['a', 'b']);
  });
  it('지표: 총액 · 1인당 · 1인당 연장시간 · 비율, 자료 없으면 null', () => {
    expect(metricOf('total', s.all[0])).toBe(150_000);
    expect(metricOf('avg', s.all[0])).toBe(50_000);
    expect(metricOf('hours', s.all[0])).toBe(5); // 600분 ÷ 2명 = 5시간
    expect(metricOf('ratio', s.all[0])).toBe(3); // 15만 ÷ 500만
    expect(metricOf('total', s.all[3])).toBeNull(); // 4월은 명세서 없음 — 0으로 그리지 않는다
    expect(metricOf('hours', s.all[1])).toBeNull();
  });
  it('부서 순서는 넘겨준 순서(조직도 순서), 자료 없는 부서는 빠진다', () => {
    expect(buildSeries(months, pay, att, ['b', 'x', 'a']).depts.map((d) => d.id)).toEqual(['b', 'a']);
  });
  it('분기는 세 달을 더한다', () => {
    const q = toQuarters(s);
    expect(q.periods).toEqual(['2026-Q1', '2026-Q2']);
    expect(q.all[0].otPay).toBe(350_000);
    expect(q.all[0].people).toBe(5);
    expect(metricOf('hours', q.all[0])).toBe(12 / 3); // (600+120)분 ÷ 3명 = 4시간
  });
  it('전달 대비: 값이 있는 마지막 두 기간', () => {
    expect(lastAndDelta([100, null, 150])).toEqual({ last: 150, delta: 50, at: 2 });
    expect(lastAndDelta([null, 80])).toEqual({ last: 80, delta: null, at: 1 });
    expect(lastAndDelta([0, 10])).toEqual({ last: 10, delta: null, at: 1 });
  });
});
