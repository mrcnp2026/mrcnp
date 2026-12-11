// 월급제 · 연봉제의 「그 달은 시급제」 판단 (급여-64 입사 · 급여-84 퇴사 · 휴직 · 급여-85 ~ 88, 2026-12-11). 순수함수.
//   시급 = 월급(연봉 ÷ 나누는 수) ÷ 월 환산 시간 — 엔진이 정밀 소수로 나눈다(계약은 월급 그대로 넘긴다).
//   일한 시간 + 유급휴가 + 주휴 + 유급휴일로 준다(재직 중 · 휴직 아닌 날만).
//   고정 연장 · 휴일이 든 계약은 시급 환산이 달라 바꾸지 않는다 → 예전처럼 「일할 계산 필요」로 막힌다.
//   달 중간 계약 변경(첫 계약이 아닌)은 하루 단위로 두 시급을 나눠야 해서 첫 버전에서 막는다.
import type { EngineContract } from './engine/engine';

export type HourlyMonthReason = 'join' | 'leave' | 'suspend';
export type HourlyMonth =
  | { mode: 'NONE' }
  | { mode: 'BLOCK'; why: 'included_hours' | 'contract_change' | 'no_monthly_hours' }
  | { mode: 'HOURLY'; reasons: HourlyMonthReason[]; monthly: number };

export function hourlyMonthMode(a: {
  contract: EngineContract | null;
  joinedMid: boolean; // 그 달 2일 이후 입사
  leftMid: boolean; // 그 달 말일 전에 마지막 근무일
  suspendDays: number; // 그 달 재직 중 휴직(급여 없음) 날 수
  contractChangedMid: boolean; // 그 달 2일 이후 시작한 계약
  firstContract: boolean; // 그 계약이 이 직원의 첫 계약인가(그러면 입사로 본다)
}): HourlyMonth {
  const c = a.contract;
  if (!c || c.payType === 'HOURLY') return { mode: 'NONE' };
  const reasons: HourlyMonthReason[] = [];
  if (a.joinedMid || (a.contractChangedMid && a.firstContract)) reasons.push('join');
  if (a.leftMid) reasons.push('leave');
  if (a.suspendDays > 0) reasons.push('suspend');
  const changed = a.contractChangedMid && !a.firstContract;
  if (!reasons.length && !changed) return { mode: 'NONE' };
  if (changed) return { mode: 'BLOCK', why: 'contract_change' };
  if (c.included.overtimeHours || c.included.holidayHours) return { mode: 'BLOCK', why: 'included_hours' };
  if (!c.monthlyHours || (c.payType === 'ANNUAL' && !c.annualDivisor)) return { mode: 'BLOCK', why: 'no_monthly_hours' };
  return { mode: 'HOURLY', reasons, monthly: c.payType === 'MONTHLY' ? c.amount : Math.round(c.amount / c.annualDivisor!) };
}
