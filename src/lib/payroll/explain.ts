// 계산근거 문장 (개발-68 ②, 설계 「계산근거 문장」 2026-12-11) — 급여 줄 하나가 어떻게 나온 금액인지 한 문장으로.
// ★ 그 줄을 계산할 때 저장한 값(trace · 수량 · 단가 · 배율)만 쓴다. 지금 요율 · 지금 계약을 다시 읽지 않는다(withHR은 지금 요율을 찍어 금액과 어긋난다).
// ★ 필요한 값이 기록에 없으면 문장을 만들지 않는다(null) — 지어내지 않는다. 옛 대장도 같은 규칙.
// 문장 틀은 번역 파일 payExplain(ko · en). 숫자 모양은 부르는 쪽 nf.

export type ExplainLine = {
  code: string;
  kind: 'PAYMENT' | 'DEDUCTION' | 'EMPLOYER';
  quantity: string | null;
  unitPrice: string | null;
  factor: string | null;
  rawValue?: string | null;
  amount: number;
  source?: 'AUTO' | 'MANUAL' | 'OVERRIDE';
  trace?: Record<string, unknown>;
};
type T = (key: string, v?: Record<string, string | number>) => string;
type NF = (n: number, maxFraction?: number) => string;

const numOf = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v)) ? Number(v) : null);

export function explainLine(l: ExplainLine, all: readonly ExplainLine[], t: T, nf: NF): string | null {
  const tr = l.trace ?? {};
  if (l.source === 'MANUAL') return t('manual');
  const won = (n: number) => nf(n, 2);
  // 요율(0 < r < 1)은 %로, 배율(1.5)은 그대로
  const rate = (f: string) => (Number(f) > 0 && Number(f) < 1 ? `${nf(Math.round(Number(f) * 1e6) / 1e4, 4)}%` : nf(Number(f), 4));

  let s: string | null = null;
  let roundingNote = true;
  const q = numOf(l.quantity), u = numOf(l.unitPrice);

  if (tr.flat19 === true && numOf(tr.base) !== null) {
    s = t('flat19', { base: won(numOf(tr.base)!) });
  } else if (l.code === 'INCOME_TAX' && numOf(tr.taxable) !== null && numOf(tr.baseTax) !== null) {
    const fam = numOf(tr.family) !== null ? t('family', { family: numOf(tr.family)!, children: numOf(tr.children) ?? 0 }) : '';
    s = t('incomeTax', { taxable: won(numOf(tr.taxable)!), fam, base: won(numOf(tr.baseTax)!) });
    if ((numOf(tr.childAdjust) ?? 0) > 0) s += t('childAdjust', { n: won(numOf(tr.childAdjust)!) });
    if (numOf(tr.ratio) !== null && numOf(tr.ratio) !== 100) s += t('ratio', { pct: numOf(tr.ratio)! });
    if (numOf(tr.smePct) !== null && numOf(tr.smeRelief) !== null) s += t('sme', { pct: numOf(tr.smePct)!, n: won(numOf(tr.smeRelief)!) });
  } else if (l.code === 'LOCAL_TAX') {
    const inc = all.find((x) => x.code === 'INCOME_TAX' && x.kind === 'DEDUCTION');
    const g = numOf(inc?.trace?.groupTax);
    if (g !== null) s = t('localTax', { tax: won(g) });
  } else if (tr.basis === 'NOTICE') {
    s = t('notice');
  } else if ((tr.of === 'HEALTH' || tr.of === 'HEALTH_EMPLOYER') && q !== null && l.factor !== null) {
    s = t('ltc', { base: won(q), rate: rate(l.factor) });
  } else if (tr.mode === 'HOURLY_MONTH' && numOf(tr.monthly) !== null && numOf(tr.monthlyHours) !== null && q !== null) {
    s = t('hourlyMonth', { monthly: won(numOf(tr.monthly)!), mh: nf(numOf(tr.monthlyHours)!, 2), h: nf(q, 2) });
    if ((numOf(tr.lateFilled) ?? 0) > 0) s += t('lateFilled', { m: numOf(tr.lateFilled)! });
    if (numOf(tr.cappedFrom) !== null && numOf(tr.cap) !== null) {
      s += t('capped', { cap: won(numOf(tr.cap)!) });
      roundingNote = false; // 상한으로 줄인 금액이라 곱셈 결과와 다른 것이 맞다
    }
  } else if (tr.payType === 'MONTHLY' && numOf(tr.contractAmount) !== null) {
    s = t('monthly', { amount: won(numOf(tr.contractAmount)!) });
  } else if (tr.payType === 'ANNUAL' && numOf(tr.contractAmount) !== null && numOf(tr.annualDivisor) !== null) {
    s = t('annual', { amount: won(numOf(tr.contractAmount)!), div: numOf(tr.annualDivisor)! });
  } else if (tr.prorated === true && numOf(tr.fullAmount) !== null && numOf(tr.monthly) !== null && numOf(tr.baseSum) !== null) {
    s = t('prorated', { full: won(numOf(tr.fullAmount)!), base: won(Math.min(numOf(tr.baseSum)!, numOf(tr.monthly)!)), monthly: won(numOf(tr.monthly)!) });
  } else if (tr.fixed === true) {
    s = t('fixed');
    roundingNote = false;
  } else if (q !== null && u !== null) {
    const neg = numOf(l.rawValue) !== null && numOf(l.rawValue)! < 0;
    s = (neg ? '−' : '') + (l.factor !== null ? t('hoursFactor', { h: nf(q, 2), rate: won(u), factor: rate(l.factor) }) : t('hours', { h: nf(q, 2), rate: won(u) }));
  } else if (q !== null && l.factor !== null && tr.manual !== true) {
    s = t('rate', { base: won(q), rate: rate(l.factor) });
    if (numOf(tr.floor) !== null && q === numOf(tr.floor)) s += t('atFloor');
    if (numOf(tr.ceiling) !== null && q === numOf(tr.ceiling)) s += t('atCeiling');
    if (numOf(tr.durunuriPct) !== null) s += t('durunuri', { pct: numOf(tr.durunuriPct)! });
  }

  if (s !== null && (numOf(tr.already) ?? 0) > 0) s += t('already', { n: won(numOf(tr.already)!) });
  if (s !== null && (numOf(tr.exempt) ?? 0) > 0) s += t('exempt', { n: won(numOf(tr.exempt)!) });
  // 곱셈 결과와 금액이 반올림 · 절사로 다르면 그 말을 붙인다 — 담당자가 「1원 틀렸다」고 보지 않게
  const raw = numOf(l.rawValue);
  const r = tr.rounding as { mode?: string; unit?: number } | undefined;
  if (s !== null && roundingNote && l.source !== 'OVERRIDE' && raw !== null && raw !== l.amount && r?.mode && r.unit) {
    s += r.unit === 1 ? t('rounded1', { raw: won(raw), mode: t(`mode_${r.mode}`) }) : t('rounded', { raw: won(raw), unit: nf(r.unit), mode: t(`mode_${r.mode}`) });
  }
  if (l.source === 'OVERRIDE' && numOf(tr.autoAmount) !== null) {
    const o = t('override', { auto: won(numOf(tr.autoAmount)!), amount: won(l.amount) });
    return s === null ? o : `${s} · ${o}`;
  }
  return s;
}

/** 직원 명세서 · PDF용 — 자동 계산한 줄만(직접 넣거나 고친 금액은 계산 방법이 없고, 「자동 → 직접」은 관리자 화면에만) */
export const slipExplain = (l: ExplainLine, all: readonly ExplainLine[], t: T, nf: NF): string | null => (l.source === undefined || l.source === 'AUTO' ? explainLine(l, all, t, nf) : null);
