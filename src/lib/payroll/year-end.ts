// 근로소득 연말정산(중도퇴사 정산) — 순수 계산 (2026-12-09 급여-81: 앱이 계산하고 세무사는 확인).
// 회사가 가진 자료(급여 · 4대보험 · 부양가족)로 하는 정산만 한다 — 의료비 · 교육비 · 카드 · 기부금 · 월세 같은 특별세액공제는 없다(세무사 · 5월 신고 몫).
// ★ 세무사 영수증 한 건(2026 귀속, 1~11월 중도퇴사)과 1원 단위로 맞춰 봤다(tests/year-end.test.ts).
// 근거: 소득세법 제47조(근로소득공제) · 제50 · 51조(인적공제) · 제51조의3(연금보험료) · 제52조(특별소득공제 — 건강 · 고용보험) · 제55조(세율) · 제59조(근로소득세액공제) · 제59조의2(자녀) · 제59조의4 ⑦(표준세액공제)
// 끝수: 금액은 원 미만 버림. 차감징수세액(환급 · 추징)은 10원 미만 버림(0 쪽으로).
import { basicTax } from './retirement-tax';

// 관계 코드는 국세청 서식(소득 · 세액공제 명세)과 같다: 1 소득자 직계존속 · 2 배우자 직계존속 · 3 배우자 · 4 자녀 · 입양자 · 5 그 밖의 직계비속 · 6 형제자매 · 7 수급자 · 8 위탁아동
export type Relation = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;
export type Dependent = { relation: Relation; birthYear: number; disabled: boolean; lowIncome: boolean }; // lowIncome: 연 소득금액 100만 원 이하(근로소득만이면 총급여 500만 원 이하)
export type SelfInfo = { birthYear: number | null; disabled: boolean; womanHead: boolean; singleParent: boolean };

/** 기본공제 대상인가 — 소득 요건 + 나이 요건(장애인은 나이 무관). 나이 = 귀속연도 − 태어난 해 */
export function eligible(d: Dependent, year: number): boolean {
  if (!d.lowIncome) return false;
  if (d.disabled) return true;
  const age = year - d.birthYear;
  if (d.relation === 1 || d.relation === 2) return age >= 60;
  if (d.relation === 4 || d.relation === 5) return age <= 20;
  if (d.relation === 6) return age <= 20 || age >= 60;
  if (d.relation === 8) return age < 18;
  return true; // 배우자 · 수급자
}

export type Counts = { basic: number; senior: number; disabled: number; childCredit: number; familyCount: number; childCount: number };
/** 공제 인원 — basic · familyCount는 본인 포함. childCredit: 자녀세액공제(8세 이상 자녀 · 입양 · 위탁), childCount: 간이세액표의 8~20세 자녀 */
export function countDependents(year: number, self: SelfInfo, deps: readonly Dependent[]): Counts {
  const ok = deps.filter((d) => eligible(d, year));
  const age = (d: Dependent) => year - d.birthYear;
  const kid = (d: Dependent) => d.relation === 4 || d.relation === 5 || d.relation === 8;
  return {
    basic: 1 + ok.length,
    senior: ok.filter((d) => age(d) >= 70).length + (self.birthYear !== null && year - self.birthYear >= 70 ? 1 : 0),
    disabled: ok.filter((d) => d.disabled).length + (self.disabled ? 1 : 0),
    childCredit: ok.filter((d) => kid(d) && age(d) >= 8).length,
    familyCount: Math.min(11, 1 + ok.length),
    childCount: ok.filter((d) => kid(d) && age(d) >= 8 && age(d) <= 20).length,
  };
}

/** 근로소득공제 (제47조) — 한도 2,000만 원 */
export function earnedDeduction(pay: number): number {
  const steps: [number, number, number][] = [[0, 0, 0.7], [5_000_000, 3_500_000, 0.4], [15_000_000, 7_500_000, 0.15], [45_000_000, 12_000_000, 0.05], [100_000_000, 14_750_000, 0.02]];
  const [lo, base, rate] = steps.findLast(([lo]) => pay > lo) ?? steps[0];
  return Math.min(20_000_000, Math.floor(base + (pay - lo) * rate));
}
/** 근로소득세액공제 (제59조) — 산출세액 기준 공제, 총급여 구간별 한도 */
export function earnedCredit(tax: number, pay: number): number {
  const raw = tax <= 1_300_000 ? Math.floor(tax * 0.55) : Math.floor(715_000 + (tax - 1_300_000) * 0.3);
  const cap = pay <= 33_000_000 ? 740_000 : pay <= 70_000_000 ? Math.max(660_000, Math.floor(740_000 - (pay - 33_000_000) * 0.008)) : pay <= 120_000_000 ? Math.max(500_000, Math.floor(660_000 - (pay - 70_000_000) / 2)) : Math.max(200_000, Math.floor(500_000 - (pay - 120_000_000) / 2));
  return Math.min(raw, cap);
}
/** 자녀세액공제 (제59조의2, 2025년 이후): 1명 25만 · 2명 55만 · 3명부터 1명당 40만 */
export const childCredit = (n: number) => (n <= 0 ? 0 : n === 1 ? 250_000 : 550_000 + (n - 2) * 400_000);

export type YearEndInput = {
  year: number;
  pay: number; bonus: number; nontax: number; // 급여 · 상여 (비과세 포함 지급액), 비과세
  pension: number; health: number; employment: number; // 직원이 낸 국민연금 · 건강(장기요양 포함) · 고용보험
  prepaidTax: number; prepaidLocal: number; // 이미 뗀 소득세 · 지방소득세 (이 회사 + 앱 이전 달 + 종전 근무지)
  self: SelfInfo; dependents: readonly Dependent[];
};
export type YearEndResult = {
  totalPay: number; earnedDeduction: number; earnedIncome: number;
  personal: { self: number; spouse: number; dependents: number; dependentCount: number; senior: number; seniorCount: number; disabled: number; disabledCount: number; womanHead: number; singleParent: number };
  pension: number; insurance: number; special: boolean; // special: 특별소득공제(보험료)를 썼는가 — 아니면 표준세액공제
  base: number; calculatedTax: number;
  credits: { earned: number; child: number; childCount: number; standard: number; total: number };
  decidedTax: number; decidedLocal: number;
  diffTax: number; diffLocal: number; // + 더 걷음, − 돌려줌 (10원 미만 버림)
  counts: Counts;
};

const trunc10 = (v: number) => Math.trunc(v / 10) * 10;

export function calcYearEnd(a: YearEndInput): YearEndResult {
  const totalPay = Math.max(0, a.pay + a.bonus - a.nontax);
  const ed = earnedDeduction(totalPay), earnedIncome = totalPay - ed;
  const counts = countDependents(a.year, a.self, a.dependents);
  const ok = a.dependents.filter((d) => eligible(d, a.year));
  const spouse = ok.some((d) => d.relation === 3) ? 1_500_000 : 0;
  const depCount = ok.filter((d) => d.relation !== 3).length;
  // 부녀자(50만)와 한부모(100만)는 겹치면 한부모만. 부녀자는 종합소득금액 3천만 원 이하
  const singleParent = a.self.singleParent ? 1_000_000 : 0;
  const womanHead = !singleParent && a.self.womanHead && earnedIncome <= 30_000_000 ? 500_000 : 0;
  const personal = { self: 1_500_000, spouse, dependents: depCount * 1_500_000, dependentCount: depCount, senior: counts.senior * 1_000_000, seniorCount: counts.senior, disabled: counts.disabled * 2_000_000, disabledCount: counts.disabled, womanHead, singleParent };
  const personalSum = personal.self + personal.spouse + personal.dependents + personal.senior + personal.disabled + personal.womanHead + personal.singleParent;
  const insurance = a.health + a.employment;
  const child = childCredit(counts.childCredit);
  // 특별소득공제(보험료)와 표준세액공제(13만)는 함께 못 받는다 — 결정세액이 작은 쪽
  const run = (special: boolean) => {
    const base = Math.max(0, earnedIncome - personalSum - a.pension - (special ? insurance : 0));
    const calculatedTax = basicTax(base);
    const earned = earnedCredit(calculatedTax, totalPay);
    const standard = special ? 0 : 130_000;
    const total = earned + child + standard;
    return { special, base, calculatedTax, credits: { earned, child, childCount: counts.childCredit, standard, total }, decidedTax: Math.max(0, calculatedTax - total) };
  };
  const s = run(true), n = run(false);
  const pick = insurance > 0 && s.decidedTax <= n.decidedTax ? s : n;
  const decidedLocal = Math.floor(pick.decidedTax / 10);
  return {
    totalPay, earnedDeduction: ed, earnedIncome, personal, pension: a.pension, insurance: pick.special ? insurance : 0, special: pick.special,
    base: pick.base, calculatedTax: pick.calculatedTax, credits: pick.credits, decidedTax: pick.decidedTax, decidedLocal,
    diffTax: trunc10(pick.decidedTax - a.prepaidTax), diffLocal: trunc10(decidedLocal - a.prepaidLocal), counts,
  };
}
