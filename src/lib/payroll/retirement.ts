// 퇴직급여 계산 — 순수 계산 (PRD v1.3 9장 · 18.6 W08). 화면과 서버가 같이 쓴다.
// ★ 수동 검산용이다. 넣은 값으로 통상 산식을 따라 계산해 과정을 보여 줄 뿐, 법정 정산이 맞는지는 노무 확인이 필요하다(검증 대기 기록).
// ★ 필수 입력이 빠지면 금액을 내지 않는다(null). 0원으로 적지 않는다. 계속근로 1년 미만도 금액을 내지 않고 사유를 적는다.
// ★ 퇴직소득세는 계산하지 않는다 — 확인된 값을 손으로 넣는다.
// 산식(통상 방식 · 임시):
//   1일 평균임금 = (퇴직 전 3개월 임금 총액 − 뺀 기간의 임금 + 직전 1년 상여 × 3/12 + 연차수당 × 3/12) ÷ (그 3개월의 총 일수 − 뺀 기간의 날수)
//   뺀 기간: 근로기준법 시행령 제2조(수습 · 휴업 · 출산휴가 · 업무상 요양 · 육아휴직 등) — 휴가 종류에 「평균임금에서 뺌」을 켠 휴가 (2026-12-09)
//   계속근로 1년: 날수가 아니라 달력으로 — 시작일(+ 제외 날수)의 1년 뒤 전날까지 일했는가 (윤년 2/29가 끼어도 하루 모자라면 대상 아님)
//   주 15시간 미만(근로자퇴직급여보장법 제4조 제1항 단서)으로 표시하면 금액을 내지 않는다
//   1일 통상임금이 더 크면 통상임금을 쓴다
//   퇴직급여 = 1일 평균임금 × 30일 × (계속근로일수 ÷ 365)   — 원 미만 버림
import { dec, div, mul, text, toWon, type Dec } from './engine/decimal';

export const RETIREMENT_RULE = 'retirement-manual-2'; // 2: 평균임금 제외 기간 · 달력 1년 · 주 15시간 미만 (2026-12-09) // 산식이 바뀌면 올린다 (계산 근거에 남는다)
export type RetirementInput = {
  periodFrom: string | null;   // 계속근로 시작일(입사일 · 중간정산 다음날)
  periodTo: string | null;     // 계속근로 마지막 날(퇴직일 전날 · 중간정산 기준일)
  excludedDays: number;        // 계속근로에서 빼는 날수 (담당자가 확인한 제외 기간)
  wage3m: number | null;       // 퇴직 전 3개월 임금 총액
  days3m: number | null;       // 그 3개월의 총 일수 (89 ~ 92)
  leaveDays3m?: number;        // 그 3개월 안에서 평균임금 계산에서 빼는 날수 (시행령 제2조 기간)
  leaveWage3m?: number;        // 그 기간에 받은 임금 (3개월 임금 총액에서 뺀다)
  shortWeek?: boolean;         // 주 15시간 미만 근무 — 퇴직급여 대상이 아니다
  bonus1y: number;             // 직전 1년 상여 총액
  leavePay1y: number;          // 직전 1년 연차수당
  ordinaryDaily: number | null; // 1일 통상임금 (넣으면 평균임금과 비교한다)
  departureInsurance?: number | null; // E-9 · H-2 출국만기보험 받은 금액 (묶음 31) — 있으면 회사가 줄 차액 = 퇴직급여 − 이 금액
};
export type RetirementMissing = 'period' | 'wage3m' | 'days3m' | 'under_one_year' | 'bad_period' | 'bad_days3m' | 'bad_leave3m' | 'short_week';
export type RetirementResult = {
  missing: RetirementMissing[];
  serviceDays: number | null;      // 계속근로일수 (제외 기간을 뺀)
  averageDaily: string | null;     // 1일 평균임금 (소수 포함 문자열)
  dailyUsed: string | null;        // 실제로 쓴 1일 임금
  usedOrdinary: boolean;           // 통상임금이 더 커서 그것을 썼는가
  amount: number | null;           // 퇴직급여 (원). 빠진 입력이 있으면 null
  companyPays?: number | null;     // 출국만기보험을 넣었으면 회사가 더 줄 차액(0 이상). 넣지 않았으면 없음
  rule: string;
};

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const ms = (d: string) => Date.parse(`${d}T00:00:00Z`);
/** 두 날짜 사이의 날수 (양 끝 포함) */
export const daysBetween = (from: string, to: string): number => Math.round((ms(to) - ms(from)) / 86400000) + 1;
/** 기준일 전 3개월 구간 [시작, 끝] — 끝은 기준일 전날, 시작은 석 달 전 같은 날 */
export function last3Months(lastDay: string): { from: string; to: string; days: number } {
  const end = new Date(ms(lastDay) + 86400000); // 퇴직일(마지막 날 다음날)
  const start = new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth() - 3, end.getUTCDate()));
  // 석 달 전에 그 날짜가 없으면(예: 5/31 → 2/31) 달이 넘어간다 → 그 달 1일로 당긴다
  if (start.getUTCDate() !== end.getUTCDate()) start.setUTCDate(1);
  const from = start.toISOString().slice(0, 10);
  return { from, to: lastDay, days: daysBetween(from, lastDay) };
}

/** 계속근로 1년을 채웠는가 — 시작일에 제외 날수를 더한 날의 1년 뒤 전날까지 일했으면 채운 것 */
export function fullYear(from: string, to: string, excludedDays: number): boolean {
  const s = new Date(ms(from) + Math.max(0, Math.floor(excludedDays || 0)) * 86400000);
  const end = Date.UTC(s.getUTCFullYear() + 1, s.getUTCMonth(), s.getUTCDate()) - 86400000; // 2/29 시작이면 다음 해 3/1의 전날 = 2/28
  return ms(to) >= end;
}

export const SHORT_WEEK_MINUTES = 15 * 60; // 주 15시간

/** 기간들이 [from, to]와 겹치는 날수 — 겹친 기간끼리는 한 번만 센다 */
export function leaveOverlap(ranges: readonly { from: string; to: string }[], from: string, to: string): number {
  const days = new Set<number>();
  for (const r of ranges) for (let d = Math.max(ms(r.from), ms(from)); d <= Math.min(ms(r.to), ms(to)); d += 86400000) days.add(d);
  return days.size;
}

export function calcRetirement(i: RetirementInput): RetirementResult {
  const missing: RetirementMissing[] = [];
  let serviceDays: number | null = null;
  if (!i.periodFrom || !i.periodTo || !DAY.test(i.periodFrom) || !DAY.test(i.periodTo)) missing.push('period');
  else if (i.periodTo < i.periodFrom) missing.push('bad_period');
  else {
    serviceDays = daysBetween(i.periodFrom, i.periodTo) - Math.max(0, Math.floor(i.excludedDays || 0));
    if (!fullYear(i.periodFrom, i.periodTo, i.excludedDays)) missing.push('under_one_year');
  }
  if (i.wage3m === null || !(i.wage3m > 0)) missing.push('wage3m');
  // 석 달은 달력으로 89 ~ 92일이다. 뺀 기간이 석 달 전부면 계산하지 않는다(그 앞 석 달로 다시 잡는 것은 담당자가 넣는다)
  const leaveDays = Math.max(0, Math.floor(i.leaveDays3m ?? 0)), leaveWage = Math.max(0, i.leaveWage3m ?? 0);
  const daysOk = i.days3m !== null && i.days3m >= 89 && i.days3m <= 92;
  if (i.days3m === null) missing.push('days3m');
  else if (!daysOk) missing.push('bad_days3m');
  else if (leaveDays >= i.days3m || (i.wage3m !== null && leaveWage > i.wage3m)) missing.push('bad_leave3m');
  if (i.shortWeek) missing.push('short_week');
  const base = { serviceDays, rule: RETIREMENT_RULE };
  if (i.wage3m === null || !(i.wage3m > 0) || i.days3m === null || !daysOk || missing.includes('bad_leave3m')) return { ...base, missing, averageDaily: null, dailyUsed: null, usedOrdinary: false, amount: null };
  const quarter = (v: number): Dec => div(mul(dec(Math.max(0, v || 0)), dec(3)), dec(12));
  const average = div(dec(i.wage3m - leaveWage) + quarter(i.bonus1y) + quarter(i.leavePay1y), dec(i.days3m - leaveDays));
  const ordinary = i.ordinaryDaily !== null && i.ordinaryDaily > 0 ? dec(i.ordinaryDaily) : null;
  const usedOrdinary = ordinary !== null && ordinary > average;
  const daily = usedOrdinary ? ordinary! : average;
  const amount = missing.length === 0 && serviceDays !== null ? Number(toWon(div(mul(mul(daily, dec(30)), dec(serviceDays)), dec(365)), { mode: 'FLOOR', unit: 1 })) : null;
  // 출국만기보험(외국인고용법 제13조): 보험금이 법정 퇴직금보다 적으면 회사가 차액을 준다. 많으면 0
  const dep = i.departureInsurance ?? null;
  const companyPays = dep === null ? undefined : amount === null ? null : Math.max(0, amount - dep);
  return { ...base, missing, averageDaily: text(average), dailyUsed: text(daily), usedOrdinary, amount, ...(companyPays === undefined ? {} : { companyPays }) };
}

export type AverageKind = 'MONTHLY' | 'BONUS' | 'EXCLUDED' | null;
export type StatementPayLine = { code: string; label: string; amount: number };
/**
 * 지급 항목의 「퇴직금 평균임금에서」 구분(월 임금 / 연 상여 / 뺌, 묶음 36)으로 3개월 임금과 직전 1년 상여를 바로잡는다 — 순수 계산.
 *  · 연 상여로 정한 항목은 3개월 임금에서 빼고, 직전 1년 상여에 더한다(1년치 정규 급여의 그 항목 합계).
 *  · 뺌으로 정한 항목은 3개월 임금에서 뺀다.
 *  · 구분을 정하지 않은 항목은 지금까지처럼 월 임금으로 두고, 이름을 알려 담당자가 정하게 한다(skip: 기본급 · 연장수당처럼 자동으로 만드는 항목은 알리지 않는다).
 */
export function applyAverageKinds(a: { wage3m: number | null; bonus1y: number; lines3m: StatementPayLine[]; lines1y: StatementPayLine[]; kindOf: (code: string) => AverageKind; skip?: (code: string) => boolean }): { wage3m: number | null; bonus1y: number; moved: number; left: number; undecided: string[] } {
  const sum = (lines: StatementPayLine[], kind: AverageKind) => lines.filter((l) => a.kindOf(l.code) === kind).reduce((s, l) => s + l.amount, 0);
  const moved = sum(a.lines3m, 'BONUS'), left = sum(a.lines3m, 'EXCLUDED');
  const undecided = [...new Set(a.lines3m.filter((l) => l.amount > 0 && a.kindOf(l.code) === null && !a.skip?.(l.code)).map((l) => l.label))];
  return { wage3m: a.wage3m === null ? null : a.wage3m - moved - left, bonus1y: a.bonus1y + sum(a.lines1y, 'BONUS'), moved, left, undecided };
}

/** 저장 · 요청에서 온 값을 입력 모양으로 맞춘다 (모르는 값은 버린다) */
export function toRetirementInput(v: unknown): RetirementInput {
  const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
  const date = (x: unknown) => (typeof x === 'string' && DAY.test(x) && !Number.isNaN(ms(x)) ? x : null);
  const num = (x: unknown): number | null => {
    const n = typeof x === 'number' ? x : typeof x === 'string' && x.trim() !== '' ? Number(x.replace(/,/g, '')) : NaN;
    return Number.isFinite(n) && n >= 0 && n <= 1e12 ? Math.round(n) : null;
  };
  return { periodFrom: date(o.periodFrom), periodTo: date(o.periodTo), excludedDays: num(o.excludedDays) ?? 0, wage3m: num(o.wage3m), days3m: num(o.days3m), bonus1y: num(o.bonus1y) ?? 0, leavePay1y: num(o.leavePay1y) ?? 0, ordinaryDaily: num(o.ordinaryDaily), departureInsurance: num(o.departureInsurance), leaveDays3m: num(o.leaveDays3m) ?? 0, leaveWage3m: num(o.leaveWage3m) ?? 0, shortWeek: o.shortWeek === true };
}
