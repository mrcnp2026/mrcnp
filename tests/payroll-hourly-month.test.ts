// 월급 · 연봉제의 입사 · 퇴사 · 휴직 달 = 그 달 시급제 (급여-84 ~ 88, 2026-12-11). 설계서 「설계 — 일할 자동」 5장 T1 ~ T9.
// ★ 합성 값 — 실제 직원 자료가 아니다. 2026년 11월: 1일이 일요일, 공휴일 없음.
import { describe, expect, it } from 'vitest';
import { calculateStatement, type EngineContract, type EngineInput, type EngineTime } from '@/lib/payroll/engine/engine';
import { restAndHolidayMinutes } from '@/lib/payroll/engine/weekly-rest';
import { hourlyMonthMode } from '@/lib/payroll/hourly-month';
import type { WorkRule } from '@/lib/types';

const RULE = { startTime: '09:00', endTime: '18:00', lateGraceMin: 0, breakStart: '12:00', breakEnd: '13:00', roundStepMin: 15, workdays: [1, 2, 3, 4, 5], weeklyRestDay: 7 } as unknown as WorkRule;
const NOV = { from: '2026-11-01', last: '2026-11-30', ruleAt: () => RULE, holidays: [] };
const monthly = (amount: number, over: Partial<EngineContract> = {}): EngineContract => ({ payType: 'MONTHLY', amount, monthlyHours: 209, annualDivisor: null, included: { overtimeHours: null, holidayHours: null }, ...over });
const mode = (over: Partial<Parameters<typeof hourlyMonthMode>[0]>) => hourlyMonthMode({ contract: monthly(3_000_000), joinedMid: false, leftMid: false, suspendDays: 0, contractChangedMid: false, firstContract: false, ...over });
const time = (workedH: number, restH: number, over: Partial<EngineTime> = {}): EngineTime => ({ workedMinutes: workedH * 60, overtimeMinutes: 0, nightMinutes: 0, holidayMinutes: 0, holidayOver8Minutes: 0, paidLeaveMinutes: 0, weeklyRestMinutes: restH * 60, ...over });
/** run-data처럼: 시급제 달이면 계약을 HOURLY로 바꾸고 월급을 넘긴다 */
const run = (c: EngineContract, t: EngineTime, over: Partial<EngineInput> = {}, why: Partial<Parameters<typeof hourlyMonthMode>[0]> = { leftMid: true }) => {
  const hm = hourlyMonthMode({ contract: c, joinedMid: false, leftMid: false, suspendDays: 0, contractChangedMid: false, firstContract: false, ...why });
  if (hm.mode !== 'HOURLY') throw new Error(hm.mode);
  const r = calculateStatement({
    runKind: 'REGULAR', contract: { ...c, payType: 'HOURLY', amount: Math.round(hm.monthly / c.monthlyHours!), annualDivisor: null }, hourlyMonth: { monthly: hm.monthly },
    tax: { withholdingRatio: 100, familyCount: 1, childCount: 0, insurance: { pension: { state: 'NO', reportedWage: null }, health: { state: 'NO', reportedWage: null }, employment: { state: 'NO', reportedWage: null }, accident: { state: 'NO', reportedWage: null } }, studentLoan: { state: 'NO', monthlyAmount: null } },
    time: t, partialMonth: false, items: [],
    policy: { overtimePremium: '0.5', nightPremium: '0.5', holidayPremium: '0.5', holidayOver8Premium: '1', rounding: { pay: { mode: 'HALF_UP', unit: 1 }, insurance: { mode: 'HALF_UP', unit: 1 } } },
    reference: { pension: null, health: null, ltcOfHealth: null, employment: null, accidentEmployerRate: null },
    insuranceBasis: 'PAYROLL_BASE', withholding: () => ({ ok: true, incomeTax: 0, localTax: 0 }), overrides: [], ...over,
  });
  if (r.state !== 'OK') throw new Error(JSON.stringify(r.blockers));
  return r;
};
const pay = (r: ReturnType<typeof run>) => r.totals.pay;
const line = (r: ReturnType<typeof run>, code: string) => r.lines.find((l) => l.code === code)?.amount;

describe('주휴 — 그 주를 다 채워야 (급여-87)', () => {
  it('11/5 퇴사: 11/1 일요일 주휴만(앞 주 재직), 11/8은 퇴사 뒤', () => {
    expect(restAndHolidayMinutes({ ...NOV, endsOn: '2026-11-05' }).weeklyRestDays).toEqual(['2026-11-01']);
  });
  it('11/10부터 휴직: 11/15 · 22 · 29 주휴 없음', () => {
    const excluded = new Set(Array.from({ length: 21 }, (_, i) => `2026-11-${String(i + 10).padStart(2, '0')}`));
    expect(restAndHolidayMinutes({ ...NOV, excluded }).weeklyRestDays).toEqual(['2026-11-01', '2026-11-08']);
  });
  it('입사 주(12/02 수요일 입사)의 일요일 12/6은 주휴 없음 — 월 · 화를 재직하지 않았다', () => {
    const r = restAndHolidayMinutes({ from: '2026-12-01', last: '2026-12-31', startsOn: '2026-12-02', ruleAt: () => RULE, holidays: [{ date: '2026-12-25', kind: 'public' }] });
    expect(r.weeklyRestDays).toEqual(['2026-12-13', '2026-12-20', '2026-12-27']);
    expect(r.paidHolidays).toEqual(['2026-12-25']);
  });
  it('주중 공휴일은 「다 채움」 판단에서 빼고 본다', () => {
    const r = restAndHolidayMinutes({ from: '2026-08-01', last: '2026-08-31', startsOn: '2026-08-18', ruleAt: () => RULE, holidays: [{ date: '2026-08-17', kind: 'public' }] });
    expect(r.weeklyRestDays).toContain('2026-08-23');
  });
});

describe('그 달은 시급제 — 판단 (급여-84)', () => {
  it('T7 고정 연장이 든 계약은 바꾸지 않고 막는다', () => {
    expect(hourlyMonthMode({ contract: monthly(3_000_000, { included: { overtimeHours: 20, holidayHours: null } }), joinedMid: false, leftMid: true, suspendDays: 0, contractChangedMid: false, firstContract: false })).toEqual({ mode: 'BLOCK', why: 'included_hours' });
  });
  it('T8 달 중간 계약 변경은 막는다, 첫 계약이면 입사로 본다', () => {
    expect(mode({ contractChangedMid: true })).toEqual({ mode: 'BLOCK', why: 'contract_change' });
    expect(mode({ contractChangedMid: true, firstContract: true })).toMatchObject({ mode: 'HOURLY', reasons: ['join'] });
  });
  it('원래 시급제 계약 · 한 달을 다 채운 달은 그대로', () => {
    expect(hourlyMonthMode({ contract: { ...monthly(10_320), payType: 'HOURLY' }, joinedMid: true, leftMid: true, suspendDays: 3, contractChangedMid: false, firstContract: false })).toEqual({ mode: 'NONE' });
    expect(mode({})).toEqual({ mode: 'NONE' });
  });
});

describe('그 달은 시급제 — 금액 (설계서 T1 ~ T9)', () => {
  it('T1 월 3,000,000 · 11/5 퇴사: 일한 32시간 + 주휴 8시간 = 40시간 × 14,354.07 = 574,163원', () => {
    expect(pay(run(monthly(3_000_000), time(32, 8)))).toBe(574_163);
  });
  it('T2 월 2,156,880(시급 10,320원 딱) · 11/5 퇴사 = 412,800원', () => {
    expect(pay(run(monthly(2_156_880), time(32, 8)))).toBe(412_800);
  });
  it('T3 11/20 퇴사: 120 + 주휴 24 = 144시간 = 2,066,986원', () => {
    expect(pay(run(monthly(3_000_000), time(120, 24)))).toBe(2_066_986);
  });
  it('T4 한 달 내내 휴직 = 0원', () => {
    expect(pay(run(monthly(3_000_000), time(0, 0), {}, { suspendDays: 30 }))).toBe(0);
  });
  it('T5 11/10부터 휴직: 48 + 주휴 16 = 64시간 = 918,660원', () => {
    expect(pay(run(monthly(3_000_000), time(48, 16), {}, { suspendDays: 21 }))).toBe(918_660);
  });
  it('T6 기본 지급이 월급을 넘으면 월급 전액(급여-85) — 연장 수당은 상한 밖', () => {
    const r = run(monthly(3_000_000), time(184, 32, { overtimeMinutes: 4 * 60, workedMinutes: 188 * 60 }), {}, { joinedMid: true });
    expect(line(r, 'BASE')! + line(r, 'WEEKLY_REST')!).toBe(3_000_000); // 216시간 = 3,100,478원 → 3,000,000원
    expect(line(r, 'OVERTIME')).toBe(86_124); // 4시간 × 14,354.07 × 1.5
    expect(r.warnings.map((w) => w.code)).toContain('hourly_month_capped');
  });
  it('T9 연봉 36,000,000 ÷ 12 · 11/5 퇴사 = T1과 같다', () => {
    expect(pay(run({ ...monthly(36_000_000), payType: 'ANNUAL', annualDivisor: 12 }, time(32, 8)))).toBe(574_163);
  });
  it('고정수당은 같은 비율로 일할(급여-86): 200,000 × 574,163 ÷ 3,000,000 = 38,278원. 일할 표시 없는 항목은 그대로', () => {
    const items = [
      { code: 'POSITION', kind: 'PAYMENT' as const, label: '직책수당', amount: 200_000, taxable: 'TAXABLE' as const, exemptLimit: null, insurable: true, prorate: true },
      { code: 'ETC', kind: 'PAYMENT' as const, label: '기타', amount: 50_000, taxable: 'TAXABLE' as const, exemptLimit: null, insurable: true },
    ];
    const r = run(monthly(3_000_000), time(32, 8), { items });
    expect([line(r, 'POSITION'), line(r, 'ETC')]).toEqual([38_278, 50_000]);
  });
  it('지각(급여-88): 회사가 지각을 깎지 않으면 빠진 분을 채운다, 깎으면 그대로', () => {
    const t = time(31, 8, { lateMinutes: 60 });
    expect(pay(run(monthly(3_000_000), t))).toBe(574_163);
    expect(pay(run(monthly(3_000_000), t, { policy: { deductLateness: true, overtimePremium: '0.5', nightPremium: '0.5', holidayPremium: '0.5', holidayOver8Premium: '1', rounding: { pay: { mode: 'HALF_UP', unit: 1 }, insurance: { mode: 'HALF_UP', unit: 1 } } } }))).toBe(559_809);
  });
});
