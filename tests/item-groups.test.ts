import { describe, expect, it } from 'vitest';
import { groupItems, type GroupItem } from '@/lib/payroll/item-groups';

const p = (code: string, amount: number): GroupItem => ({ kind: 'PAYMENT', code, label: code, amount });
const d = (code: string, amount: number): GroupItem => ({ kind: 'DEDUCTION', code, label: code, amount });

describe('급여 항목 묶음', () => {
  it('지급: 기본급 · 초과근무 · 그 밖의 수당으로 나누고 합계가 그대로다(빼는 항목 포함)', () => {
    const items = [p('BASE', 6000), p('WEEKLY_REST', 165), p('OVERTIME', 1300), p('HOLIDAY_OVER8', 18), p('ABSENCE_CUT', -50)];
    const g = groupItems(items);
    expect(g.map((x) => [x.key, x.amount])).toEqual([['base', 6000], ['overtime', 1318], ['allowance', 115]]);
    expect(g.reduce((a, x) => a + x.amount, 0)).toBe(items.reduce((a, x) => a + x.amount, 0));
  });
  it('공제: 두 가지 코드 이름(PENSION · NATIONAL_PENSION)을 모두 4대보험으로, 모르는 것은 그 밖의 공제로', () => {
    expect(groupItems([d('PENSION', 1), d('NATIONAL_PENSION', 2), d('LOCAL_TAX', 3), d('LOCAL_INCOME_TAX', 4), d('STUDENT_LOAN', 5)]).map((x) => [x.key, x.amount])).toEqual([['insurance', 3], ['tax', 7], ['other', 5]]);
  });
});
