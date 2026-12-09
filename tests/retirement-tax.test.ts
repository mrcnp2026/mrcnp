// 퇴직소득세 — 세무사가 만든 영수증(2026-11 퇴직) 숫자와 1원 단위로 맞는가
import { describe, expect, it } from 'vitest';
import { basicTax, calcRetirementTax, convertedDeduction, serviceMonths, yearsDeduction } from '@/lib/payroll/retirement-tax';

describe('calcRetirementTax', () => {
  it('세무사 영수증: 2021-04-19 ~ 2026-11-30, 퇴직급여 31,546,717, 전액 IRP', () => {
    const r = calcRetirementTax({ pay: 31_546_717, from: '2021-04-19', to: '2026-11-30', deposit: 31_546_717 })!;
    expect(r).toMatchObject({ months: 68, years: 6, yearsDeduction: 7_000_000, converted: 49_093_434, convertedDeduction: 32_656_060, base: 16_437_374, convertedTax: 1_205_606, incomeTax: 602_803, localTax: 60_280 });
    expect([r.deferredIncomeTax, r.deferredLocalTax, r.withheldIncomeTax, r.withheldLocalTax]).toEqual([602_803, 60_280, 0, 0]);
  });
  it('IRP가 없으면 전부 뗀다, 일부면 비율만큼 미룬다', () => {
    expect(calcRetirementTax({ pay: 31_546_717, from: '2021-04-19', to: '2026-11-30' })!.withheldIncomeTax).toBe(602_803);
    const half = calcRetirementTax({ pay: 31_546_717, from: '2021-04-19', to: '2026-11-30', deposit: 15_773_358 })!;
    expect(half.deferredIncomeTax).toBe(301_401);
    expect(half.withheldIncomeTax + half.deferredIncomeTax).toBe(602_803);
  });
  it('금액이 없거나 기간이 거꾸로면 계산하지 않는다', () => {
    expect(calcRetirementTax({ pay: 0, from: '2021-01-01', to: '2026-01-01' })).toBeNull();
    expect(calcRetirementTax({ pay: 1, from: '2026-01-02', to: '2026-01-01' })).toBeNull();
  });
});

describe('중간지급 합산 · 제외 · 가산 · 임원 한도 (2026-12-09)', () => {
  it('이어진 중간정산을 합쳐 정산하고 그때 낸 세금을 뺀다', () => {
    const one = calcRetirementTax({ pay: 31_546_717, from: '2021-04-19', to: '2026-11-30' })!;
    const r = calcRetirementTax({ pay: 21_546_717, from: '2024-01-01', to: '2026-11-30', interim: { pay: 10_000_000, from: '2021-04-19', to: '2023-12-31', tax: 100_000 } })!;
    expect([r.months, r.years, r.overlapMonths, r.pay]).toEqual([68, 6, 0, 31_546_717]);
    expect(r.incomeTax).toBe(one.incomeTax); // 합친 금액 · 기간이 같으면 산출세액도 같다
    expect([r.prepaidTax, r.reportTax]).toEqual([100_000, one.incomeTax - 100_000]);
  });
  it('떨어진 두 기간은 월수를 더한다 · 제외 · 가산 월수', () => {
    const r = calcRetirementTax({ pay: 10_000_000, from: '2025-01-01', to: '2025-12-31', interim: { pay: 5_000_000, from: '2023-01-01', to: '2023-12-31', tax: 0 }, excludedMonths: 2, addedMonths: 1 })!;
    expect([r.finalMonths, r.interimMonths, r.months, r.years]).toEqual([12, 12, 23, 2]);
  });
  it('임원은 한도까지만 퇴직소득', () => {
    expect(calcRetirementTax({ pay: 31_546_717, from: '2021-04-19', to: '2026-11-30', limit: 20_000_000 })!.pay).toBe(20_000_000);
  });
});

describe('구간 · 끝수', () => {
  it('근속월수: 1개월 미만은 1개월', () => {
    expect(serviceMonths('2021-04-19', '2026-11-18')).toBe(67);
    expect(serviceMonths('2021-04-19', '2026-11-19')).toBe(68);
    expect(serviceMonths('2025-01-01', '2025-12-31')).toBe(12);
  });
  it('근속연수공제 · 환산급여공제 · 세율 구간 경계', () => {
    expect([5, 10, 20, 21].map(yearsDeduction)).toEqual([5_000_000, 15_000_000, 40_000_000, 43_000_000]);
    expect([8_000_000, 70_000_000, 100_000_000, 300_000_000].map(convertedDeduction)).toEqual([8_000_000, 45_200_000, 61_700_000, 151_700_000]);
    expect([14_000_000, 50_000_000, 88_000_000, 150_000_000].map(basicTax)).toEqual([840_000, 6_240_000, 15_360_000, 37_060_000]);
  });
});
