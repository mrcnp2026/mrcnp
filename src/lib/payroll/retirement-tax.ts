// 퇴직소득세 — 순수 계산 (2026-12-09 의뢰인: 세무사와 협의한 퇴직소득 원천징수영수증을 그대로 내려받고 출력).
// 소득세법 제48조(근속연수공제 · 환산급여공제) · 제55조 제2항(환산 → 근속연수 비례), 2023년 이후 귀속 기준.
// ★ 세무사가 만든 영수증 한 건(2026-11 퇴직, 근속 68개월)과 1원 단위로 맞춰 봤다(tests/retirement-tax.test.ts). 다른 경우는 검증 대기 기록.
// ★ 중간지급 합산 · 제외 · 가산 월수는 넣은 값으로 계산한다. 임원은 한도(세무사 계산값)를 넣어야 계산한다 — 없으면 영수증 세금 칸을 비운다.
// 끝수: 금액은 원 미만 버림, 지방소득세는 10원 미만 버림.

/** 근속월수 — 기산일부터 퇴사일까지, 1개월 미만은 1개월 */
export function serviceMonths(from: string, to: string): number {
  const [sy, sm, sd] = from.split('-').map(Number), [ey, em, ed] = to.split('-').map(Number);
  return Math.max(0, (ey - sy) * 12 + (em - sm) + (ed >= sd ? 1 : 0));
}

/** 근속연수공제 (제48조 제1항 제1호, 2023-01-01 이후) */
export function yearsDeduction(years: number): number {
  if (years <= 5) return 1_000_000 * years;
  if (years <= 10) return 5_000_000 + 2_000_000 * (years - 5);
  if (years <= 20) return 15_000_000 + 2_500_000 * (years - 10);
  return 40_000_000 + 3_000_000 * (years - 20);
}

// [구간 아래 끝, 누적 금액, 초과분 비율]
const STEPS = (rows: [number, number, number][]) => (v: number) => {
  const [lo, base, rate] = rows.findLast(([lo]) => v > lo) ?? rows[0];
  return Math.floor(base + (v - lo) * rate);
};
/** 환산급여공제 (제48조 제1항 제2호) */
export const convertedDeduction = (v: number) => (v <= 8_000_000 ? v : STEPS([[8_000_000, 8_000_000, 0.6], [70_000_000, 45_200_000, 0.55], [100_000_000, 61_700_000, 0.45], [300_000_000, 151_700_000, 0.35]])(v));
/** 기본세율 (제55조 제1항, 2023년 이후) */
export const basicTax = STEPS([[0, 0, 0.06], [14_000_000, 840_000, 0.15], [50_000_000, 6_240_000, 0.24], [88_000_000, 15_360_000, 0.35], [150_000_000, 37_060_000, 0.38], [300_000_000, 94_060_000, 0.4], [500_000_000, 174_060_000, 0.42], [1_000_000_000, 384_060_000, 0.45]]);

export type TaxInterim = { pay: number; from: string; to: string; tax: number }; // 같은 귀속연도에 먼저 받은 퇴직소득(중간정산 등) · 그 기간 · 그때 낸 소득세
export type RetirementTax = {
  finalMonths: number; interimMonths: number | null; overlapMonths: number; months: number; years: number; // months · years = 정산 근속
  pay: number; // 정산 과세대상 퇴직급여 (최종 + 중간지급, 임원은 한도까지)
  yearsDeduction: number; converted: number; convertedDeduction: number; base: number;
  convertedTax: number; incomeTax: number; // ㉞ 산출세액
  prepaidTax: number; reportTax: number; localTax: number; // ㊱ 기납부 · ㊲ 신고대상세액 · 그 지방소득세
  deferredIncomeTax: number; deferredLocalTax: number; // 연금계좌로 옮긴 만큼 미룬 세금
  withheldIncomeTax: number; withheldLocalTax: number;  // 실제로 떼는 세금 = 신고대상세액 − 이연세액
};

const dayMs = (d: string) => Date.parse(`${d}T00:00:00Z`);
/**
 * pay: 최종 퇴직급여, deposit: 연금계좌(IRP) 입금액, excluded/addedMonths: 제외 · 가산 월수,
 * interim: 같은 해 먼저 받은 퇴직소득(합산해 정산하고 그때 낸 세금을 뺀다), limit: 임원 퇴직소득 한도(소득세법 제22조 제3항 — 세무사 계산값. 넘는 돈은 근로소득)
 */
export function calcRetirementTax(a: { pay: number; from: string; to: string; deposit?: number | null; excludedMonths?: number; addedMonths?: number; interim?: TaxInterim | null; limit?: number | null }): RetirementTax | null {
  if (!(a.pay > 0) || a.to < a.from) return null;
  const it = a.interim && a.interim.pay > 0 && a.interim.to >= a.interim.from ? a.interim : null;
  const finalMonths = serviceMonths(a.from, a.to), interimMonths = it ? serviceMonths(it.from, it.to) : null;
  let span = finalMonths, overlapMonths = 0;
  if (it) {
    const [lo, hi] = [it.from < a.from ? it.from : a.from, it.to > a.to ? it.to : a.to];
    const gap = Math.max(dayMs(a.from) - dayMs(it.to), dayMs(it.from) - dayMs(a.to)) / 86400000; // 1이면 이어진 기간
    if (gap <= 1) span = serviceMonths(lo, hi); // 이어지거나 겹치면 처음 입사일 ~ 마지막 퇴사일
    else span = finalMonths + interimMonths!; // 떨어져 있으면 두 기간을 더한다
    overlapMonths = Math.max(0, finalMonths + interimMonths! - span);
  }
  const months = Math.max(1, span - Math.max(0, a.excludedMonths ?? 0) + Math.max(0, a.addedMonths ?? 0)), years = Math.ceil(months / 12);
  const total = a.pay + (it?.pay ?? 0);
  const pay = a.limit != null ? Math.min(total, Math.max(0, a.limit)) : total;
  const yd = yearsDeduction(years);
  const converted = Math.floor((Math.max(0, pay - yd) * 12) / years);
  const cd = convertedDeduction(converted);
  const base = Math.max(0, converted - cd);
  const convertedTax = basicTax(base);
  const incomeTax = Math.floor((convertedTax * years) / 12);
  const prepaidTax = Math.max(0, it?.tax ?? 0), reportTax = Math.max(0, incomeTax - prepaidTax);
  const local = (v: number) => Math.floor(v / 100) * 10; // 소득세의 10%, 10원 미만 버림
  const deposit = Math.min(pay, Math.max(0, a.deposit ?? 0));
  const deferredIncomeTax = pay > 0 ? Math.floor((reportTax * deposit) / pay) : 0; // ㊶ = ㊳ × ㊴ / ㊵
  return {
    finalMonths, interimMonths, overlapMonths, months, years, pay, yearsDeduction: yd, converted, convertedDeduction: cd, base, convertedTax, incomeTax, prepaidTax, reportTax, localTax: local(reportTax),
    deferredIncomeTax, deferredLocalTax: local(deferredIncomeTax), withheldIncomeTax: reportTax - deferredIncomeTax, withheldLocalTax: local(reportTax) - local(deferredIncomeTax),
  };
}

// 영수증에만 나오는 칸 — 퇴직급여 건의 input_snapshot.receipt에 같이 남긴다(DB 변경 없음). 초안일 때만 고친다.
// ★ 주민번호는 여기 없다. 영수증에는 민감정보 보관의 가려진 값(앞 6자리)만 찍는다.
export const RECEIPT_REASONS = ['AGE', 'LAYOFF', 'VOLUNTARY', 'EXECUTIVE', 'INTERIM', 'OTHER'] as const; // 정년 · 정리해고 · 자발적 · 임원 · 중간정산 · 기타
export type ReceiptInput = {
  reason: (typeof RECEIPT_REASONS)[number] | null; executive: boolean; address: string | null; paidOn: string | null; issuedOn: string | null;
  irpInstitution: string | null; irpBizNo: string | null; irpAccount: string | null; irpDepositedOn: string | null; irpAmount: number | null;
  excludedMonths: number | null; addedMonths: number | null; execLimit: number | null; // 제외 · 가산 월수, 임원 퇴직소득 한도
  interimPay: number | null; interimFrom: string | null; interimTo: string | null; interimPaidOn: string | null; interimTax: number | null; // 같은 해 먼저 받은 퇴직소득 (중간지급 등)
};
export const EMPTY_RECEIPT: ReceiptInput = { reason: null, executive: false, address: null, paidOn: null, issuedOn: null, irpInstitution: null, irpBizNo: null, irpAccount: null, irpDepositedOn: null, irpAmount: null, excludedMonths: null, addedMonths: null, execLimit: null, interimPay: null, interimFrom: null, interimTo: null, interimPaidOn: null, interimTax: null };

/** 저장 · 요청에서 온 값을 영수증 칸 모양으로 (모르는 값은 버린다) */
export function toReceiptInput(v: unknown): ReceiptInput {
  const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
  const txt = (x: unknown, max: number) => (typeof x === 'string' && x.trim() ? x.replace(/[\u0000-\u001F\u007F]/g, '').trim().slice(0, max) : null);
  const day = (x: unknown) => (typeof x === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(x) && !Number.isNaN(Date.parse(`${x}T00:00:00Z`)) ? x : null);
  const n = (x: unknown, max = 1e12): number | null => {
    const v = Number(typeof x === 'string' ? x.replace(/,/g, '') : x);
    return x !== null && x !== undefined && x !== '' && Number.isSafeInteger(v) && v >= 0 && v <= max ? v : null;
  };
  return {
    reason: RECEIPT_REASONS.includes(o.reason as ReceiptInput['reason'] & string) ? (o.reason as ReceiptInput['reason']) : null, executive: o.executive === true,
    address: txt(o.address, 200), paidOn: day(o.paidOn), issuedOn: day(o.issuedOn),
    irpInstitution: txt(o.irpInstitution, 60), irpBizNo: txt(o.irpBizNo, 20)?.replace(/[^\d-]/g, '') || null, irpAccount: txt(o.irpAccount, 40), irpDepositedOn: day(o.irpDepositedOn),
    irpAmount: n(o.irpAmount) || null, excludedMonths: n(o.excludedMonths, 1200), addedMonths: n(o.addedMonths, 1200), execLimit: n(o.execLimit),
    interimPay: n(o.interimPay) || null, interimFrom: day(o.interimFrom), interimTo: day(o.interimTo), interimPaidOn: day(o.interimPaidOn), interimTax: n(o.interimTax),
  };
}

/** 저장한 영수증 칸으로 퇴직소득세를 계산한다 — 화면 · 영수증 · 알림이 같은 규칙을 쓰게. 임원인데 한도가 없으면 null */
export function receiptTax(pay: number | null, from: string | null, to: string | null, r: ReceiptInput): RetirementTax | null {
  if (pay === null || !from || !to || (r.executive && r.execLimit === null)) return null;
  const interim = r.interimPay && r.interimFrom && r.interimTo ? { pay: r.interimPay, from: r.interimFrom, to: r.interimTo, tax: r.interimTax ?? 0 } : null;
  return calcRetirementTax({ pay, from, to, deposit: r.irpAmount, excludedMonths: r.excludedMonths ?? 0, addedMonths: r.addedMonths ?? 0, interim, limit: r.executive ? r.execLimit : null });
}
