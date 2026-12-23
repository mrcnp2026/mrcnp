// 인건비 현황 「지급항목별 · 공제항목별」 묶음 (순수 계산, 2026-12-24) — 항목을 늘어놓지 않고 뜻이 있는 묶음으로 본다.
//   지급: 기본급 / 초과근무수당 / 그 밖의 수당   공제: 4대보험 / 세금 / 그 밖의 공제
import { OT_CODES } from './variable-cost';

export type ItemGroupKey = 'base' | 'overtime' | 'allowance' | 'insurance' | 'tax' | 'other';
export type GroupItem = { kind: 'PAYMENT' | 'DEDUCTION'; code: string; label: string; amount: number };
export type ItemGroup = { key: ItemGroupKey; amount: number; items: GroupItem[] };

const BASE = new Set(['BASE', 'BASE_PAY']);
const OVERTIME = new Set([...OT_CODES, 'OVERTIME_PAY', 'NIGHT_PAY', 'HOLIDAY_PAY']);
const INSURANCE = new Set(['PENSION', 'HEALTH', 'LTC', 'EMPLOYMENT', 'NATIONAL_PENSION', 'HEALTH_INSURANCE', 'LONG_TERM_CARE', 'EMPLOYMENT_INSURANCE', 'PENSION_SETTLE', 'HEALTH_SETTLE']);
const TAX = new Set(['INCOME_TAX', 'LOCAL_TAX', 'LOCAL_INCOME_TAX', 'YEAR_END_TAX']);
const ORDER: ItemGroupKey[] = ['base', 'overtime', 'allowance', 'insurance', 'tax', 'other'];

const keyOf = (x: GroupItem): ItemGroupKey =>
  x.kind === 'PAYMENT' ? (BASE.has(x.code) ? 'base' : OVERTIME.has(x.code) ? 'overtime' : 'allowance') : INSURANCE.has(x.code) ? 'insurance' : TAX.has(x.code) ? 'tax' : 'other';

/** 합계는 넘겨받은 항목의 합과 언제나 같다(빼는 항목 — 결근차감 — 도 그대로 더한다) */
export function groupItems(items: readonly GroupItem[]): ItemGroup[] {
  const m = new Map<ItemGroupKey, GroupItem[]>();
  for (const x of items) (m.get(keyOf(x)) ?? m.set(keyOf(x), []).get(keyOf(x))!).push(x);
  return ORDER.flatMap((key) => {
    const list = m.get(key);
    return list ? [{ key, amount: list.reduce((a, x) => a + x.amount, 0), items: [...list].sort((a, b) => b.amount - a.amount) }] : [];
  });
}
