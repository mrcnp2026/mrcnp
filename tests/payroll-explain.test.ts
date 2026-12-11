// 계산근거 문장 (개발-68 ②) — 줄마다 정답 문장, 기록이 없으면 null, 옛 요율 기록이면 옛 요율이 찍힌다.
import { describe, expect, it } from 'vitest';
import ko from '../messages/ko.json';
import { explainLine, type ExplainLine } from '../src/lib/payroll/explain';

const M = (ko as { payExplain: Record<string, string> }).payExplain;
const t = (k: string, v: Record<string, string | number> = {}) => M[k].replace(/\{(\w+)\}/g, (_, x) => String(v[x]));
const nf = (n: number, d = 0) => new Intl.NumberFormat('ko-KR', { maximumFractionDigits: d }).format(n);
const L = (p: Partial<ExplainLine>): ExplainLine => ({ code: 'X', kind: 'PAYMENT', quantity: null, unitPrice: null, factor: null, rawValue: null, amount: 0, source: 'AUTO', trace: {}, ...p });
const ex = (l: ExplainLine, all: ExplainLine[] = [l]) => explainLine(l, all, t, nf);
const one = { mode: 'HALF_UP', unit: 1 };

describe('계산근거 문장', () => {
  it('월급 · 연봉 기본급', () => {
    expect(ex(L({ code: 'BASE', rawValue: '3000000', amount: 3000000, trace: { payType: 'MONTHLY', contractAmount: 3000000, rounding: one } }))).toBe('월급 3,000,000원');
    expect(ex(L({ code: 'BASE', rawValue: '3000000', amount: 3000000, trace: { payType: 'ANNUAL', contractAmount: 36000000, annualDivisor: 12, rounding: one } }))).toBe('연봉 36,000,000원 ÷ 12');
  });

  it('일할 달 기본급 · 지각 채움 · 월급 상한', () => {
    const base = { code: 'BASE', quantity: '40', unitPrice: '14354.066985645933', rawValue: '574162.68', amount: 574163 };
    expect(ex(L({ ...base, trace: { mode: 'HOURLY_MONTH', monthly: 3000000, monthlyHours: 209, lateFilled: 0, rounding: one } }))).toBe('일할: 월급 3,000,000원 ÷ 209시간 × 40시간 = 574,162.68원 → 원 단위로 반올림');
    expect(ex(L({ ...base, trace: { mode: 'HOURLY_MONTH', monthly: 3000000, monthlyHours: 209, lateFilled: 30, rounding: one } }))).toContain('(지각 30분 채움)');
    const capped = ex(L({ ...base, amount: 2500000, trace: { mode: 'HOURLY_MONTH', monthly: 3000000, monthlyHours: 209, cappedFrom: 3100000, cap: 3000000, rounding: one } }));
    expect(capped).toBe('일할: 월급 3,000,000원 ÷ 209시간 × 40시간 → 월급 3,000,000원까지만');
  });

  it('시간 수당 · 지각 빼기', () => {
    expect(ex(L({ code: 'OVERTIME', quantity: '12', unitPrice: '14354', factor: '1.5', rawValue: '258372', amount: 258372, trace: { rounding: one } }))).toBe('12시간 × 14,354원 × 1.5');
    expect(ex(L({ code: 'LATE', quantity: '0.5', unitPrice: '10320', rawValue: '-5160', amount: -5160, trace: { rounding: one } }))).toBe('−0.5시간 × 10,320원');
  });

  it('고정 수당 · 일할 고정 수당 · 비과세', () => {
    expect(ex(L({ code: 'MEAL', rawValue: '200000', amount: 200000, trace: { fixed: true, exempt: 200000, rounding: one } }))).toBe('매달 고정 금액 · 그중 비과세 200,000원');
    expect(ex(L({ code: 'POS', rawValue: '38277.5', amount: 38278, trace: { fixed: true, prorated: true, fullAmount: 100000, baseSum: 1148325, monthly: 3000000, rounding: one } }))).toBe('100,000원 × 이달 기본 1,148,325원 ÷ 월급 3,000,000원 = 38,277.5원 → 원 단위로 반올림');
  });

  it('보험: 기준 × 요율, 상한, 고지 금액, 장기요양', () => {
    const ins = { kind: 'DEDUCTION' as const, quantity: '3000000', factor: '0.0475', rawValue: '142500', amount: 142500 };
    expect(ex(L({ ...ins, code: 'PENSION', trace: { basis: 'CONTRACT', base: '3000000', floor: 400000, ceiling: 6370000, rounding: { mode: 'FLOOR', unit: 10 } } }))).toBe('기준 3,000,000원 × 4.75%');
    expect(ex(L({ ...ins, code: 'PENSION', quantity: '6370000', rawValue: '302575', amount: 302570, trace: { ceiling: 6370000, rounding: { mode: 'FLOOR', unit: 10 } } }))).toBe('기준 6,370,000원 × 4.75% (기준 상한) = 302,575원 → 10원 미만 버림');
    expect(ex(L({ ...ins, code: 'HEALTH', trace: { basis: 'NOTICE', noticeId: 'n1', rounding: one } }))).toBe('공단 고지 금액 그대로');
    expect(ex(L({ kind: 'DEDUCTION', code: 'LTC', quantity: '106350', factor: '0.131378', rawValue: '13972.04', amount: 13970, trace: { of: 'HEALTH', rounding: { mode: 'FLOOR', unit: 10 } } }))).toBe('건강보험료 106,350원 × 13.1378% = 13,972.04원 → 10원 미만 버림');
  });

  it('옛 요율로 계산한 줄은 옛 요율이 찍힌다 (withHR 결함 재현 방지)', () => {
    const old = L({ kind: 'DEDUCTION', code: 'PENSION', quantity: '6370000', factor: '0.045', rawValue: '286650', amount: 286650, trace: { rounding: one } });
    expect(ex(old)).toBe('기준 6,370,000원 × 4.5%');
  });

  it('소득세 · 지방소득세', () => {
    const inc = L({ kind: 'DEDUCTION', code: 'INCOME_TAX', rawValue: '84850', amount: 84850, trace: { taxable: 2800000, groupTax: 84850, already: 0, family: 3, children: 1, how: 'table', baseTax: 97350, childAdjust: 12500, ratio: 100, rounding: one } });
    expect(ex(inc)).toBe('간이세액표: 과세 2,800,000원 · 부양 3명 · 자녀 1명 → 97,350원 − 자녀 공제 12,500원');
    const local = L({ kind: 'DEDUCTION', code: 'LOCAL_TAX', rawValue: '8480', amount: 8480, trace: { groupTax: 8480, already: 0, rounding: one } });
    expect(ex(local, [inc, local])).toBe('소득세 84,850원 × 10% (10원 미만 버림)');
    // 옛 기록(부양 · 자녀 수 없음)도 있는 값만큼
    expect(ex(L({ ...inc, trace: { taxable: 2800000, groupTax: 84850, baseTax: 84850, childAdjust: 0, ratio: 120, rounding: one } }))).toBe('간이세액표: 과세 2,800,000원 → 84,850원 × 선택 비율 120%');
    expect(ex(L({ kind: 'DEDUCTION', code: 'INCOME_TAX', rawValue: '570000', amount: 570000, trace: { flat19: true, base: 3000000, groupTax: 570000, already: 0, rounding: one } }))).toBe('외국인 단일세율: 과세 3,000,000원 × 19% (10원 미만 버림)');
  });

  it('직접 고친 줄 · 직접 넣은 줄', () => {
    expect(ex(L({ code: 'BASE', rawValue: '3000000', amount: 2900000, source: 'OVERRIDE', trace: { payType: 'MONTHLY', contractAmount: 3000000, autoAmount: 3000000, rounding: one } }))).toBe('월급 3,000,000원 · 자동 3,000,000원 → 직접 2,900,000원');
    expect(ex(L({ code: 'BONUS1', amount: 50000, source: 'MANUAL', trace: { manual: true } }))).toBe('직접 입력');
  });

  it('기록이 없으면 문장을 만들지 않는다', () => {
    expect(ex(L({ code: 'BASE', amount: 3000000, trace: {} }))).toBeNull();
    expect(ex(L({ kind: 'DEDUCTION', code: 'LOCAL_TAX', amount: 8480, trace: {} }))).toBeNull();
    expect(ex(L({ code: 'X', quantity: '3', amount: 0, trace: { manual: true } }))).toBeNull();
  });
});
