// 근로소득 중도퇴사 정산 — 세무사 영수증(2026 귀속, 1~11월) 숫자와 1원 단위로 맞는가. 이름 · 주민번호는 넣지 않는다(숫자 · 태어난 해만)
import { describe, expect, it } from 'vitest';
import { calcYearEnd, childCredit, countDependents, earnedCredit, earnedDeduction, eligible, type Dependent, type SelfInfo } from '@/lib/payroll/year-end';

const self: SelfInfo = { birthYear: 1972, disabled: false, womanHead: false, singleParent: false };
const deps: Dependent[] = [
  { relation: 1, birthYear: 1952, disabled: false, lowIncome: true },
  { relation: 1, birthYear: 1951, disabled: false, lowIncome: true },
  { relation: 4, birthYear: 2007, disabled: false, lowIncome: true },
  { relation: 4, birthYear: 2009, disabled: false, lowIncome: true },
];

describe('calcYearEnd — 세무사 영수증과 같은가', () => {
  it('2026 귀속 중도퇴사: 총급여 64,601,200 → 결정세액 3,070,712, 1,344,060 돌려줌', () => {
    const r = calcYearEnd({ year: 2026, pay: 64_401_200, bonus: 200_000, nontax: 0, pension: 2_187_900, health: 2_413_840, employment: 581_320, prepaidTax: 4_414_780, prepaidLocal: 441_470, self, dependents: deps });
    expect([r.totalPay, r.earnedDeduction, r.earnedIncome]).toEqual([64_601_200, 12_980_060, 51_621_140]);
    expect(r.personal).toMatchObject({ self: 1_500_000, spouse: 0, dependents: 6_000_000, dependentCount: 4, senior: 2_000_000, seniorCount: 2 });
    expect([r.pension, r.insurance, r.special]).toEqual([2_187_900, 2_995_160, true]);
    expect([r.base, r.calculatedTax]).toEqual([36_938_080, 4_280_712]);
    expect(r.credits).toMatchObject({ earned: 660_000, child: 550_000, childCount: 2, standard: 0, total: 1_210_000 });
    expect([r.decidedTax, r.decidedLocal, r.diffTax, r.diffLocal]).toEqual([3_070_712, 307_071, -1_344_060, -134_390]);
    expect([r.counts.familyCount, r.counts.childCount]).toEqual([5, 2]); // 간이세액표에 쓸 가족 수 · 자녀 수
  });
});

describe('공제 요건', () => {
  it('나이 · 소득 요건 (장애인은 나이 무관)', () => {
    expect(eligible({ relation: 1, birthYear: 1967, disabled: false, lowIncome: true }, 2026)).toBe(false); // 59세 부모
    expect(eligible({ relation: 1, birthYear: 1966, disabled: false, lowIncome: true }, 2026)).toBe(true); // 60세
    expect(eligible({ relation: 4, birthYear: 2005, disabled: false, lowIncome: true }, 2026)).toBe(false); // 21세 자녀
    expect(eligible({ relation: 4, birthYear: 2005, disabled: true, lowIncome: true }, 2026)).toBe(true);
    expect(eligible({ relation: 3, birthYear: 1980, disabled: false, lowIncome: false }, 2026)).toBe(false); // 소득 있는 배우자
  });
  it('간이세액 자녀 수는 8~20세, 자녀세액공제는 8세 이상', () => {
    const c = countDependents(2026, self, [{ relation: 4, birthYear: 2020, disabled: false, lowIncome: true }, { relation: 4, birthYear: 2018, disabled: false, lowIncome: true }]);
    expect([c.basic, c.childCredit, c.childCount]).toEqual([3, 1, 1]); // 6세는 공제 인원만, 8세는 둘 다
  });
  it('근로소득공제 · 근로소득세액공제 · 자녀세액공제 구간', () => {
    expect([5_000_000, 15_000_000, 45_000_000, 100_000_000, 2_000_000_000].map(earnedDeduction)).toEqual([3_500_000, 7_500_000, 12_000_000, 14_750_000, 20_000_000]);
    expect(earnedCredit(1_000_000, 30_000_000)).toBe(550_000);
    expect(earnedCredit(5_000_000, 30_000_000)).toBe(740_000);
    expect([0, 1, 2, 3].map(childCredit)).toEqual([0, 250_000, 550_000, 950_000]);
  });
  it('보험료가 적으면 표준세액공제(13만)를 쓴다', () => {
    const r = calcYearEnd({ year: 2026, pay: 20_000_000, bonus: 0, nontax: 0, pension: 0, health: 100_000, employment: 0, prepaidTax: 0, prepaidLocal: 0, self, dependents: [] });
    expect([r.special, r.credits.standard, r.insurance]).toEqual([false, 130_000, 0]);
  });
});
