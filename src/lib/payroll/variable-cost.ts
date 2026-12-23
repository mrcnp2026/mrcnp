// 변동 인건비 (2026-12-23 의뢰인 · 플렉스 인사이트 「변동 인건비」) — 초과근무수당 · 연장시간을 달마다 부서별로 모은다. 순수 계산(DB를 읽지 않는다).
// ★ 초과근무수당 = 확정 명세서의 연장 · 야간 · 휴일 · 휴일 8시간 초과 수당 합 (여기서 다시 계산하지 않는다 — 명세서 금액을 더할 뿐).
// ★ 연장시간 = 근태 리포트의 인정된 연장(분). 부서 = 지금 소속의 맨 위 조직(인건비 현황과 같은 기준).
// ★ 칸은 더할 수 있는 값만 담는다 → 분기는 세 달을 그냥 더하면 된다. 평균 · 비율은 그릴 때 나눈다.
export const OT_CODES = new Set(['OVERTIME', 'NIGHT', 'HOLIDAY', 'HOLIDAY_OVER8']);

export type VarPay = { month: string; dept: string | null; otPay: number; pay: number; people: number };
export type VarAtt = { month: string; dept: string | null; otMinutes: number; people: number };
export type VarCell = { otPay: number; pay: number; people: number; otMinutes: number; attPeople: number };
export type VarSeries = { periods: string[]; all: VarCell[]; depts: { id: string | null; cells: VarCell[] }[] };
export type VarMetric = 'total' | 'avg' | 'hours' | 'ratio';

const zero = (): VarCell => ({ otPay: 0, pay: 0, people: 0, otMinutes: 0, attPeople: 0 });

/** 달 목록 · 급여 칸 · 근태 칸 → 회사 전체와 부서별 달마다 칸. order를 주면 부서를 그 순서로(조직도 순서 — 색이 부서를 따라가게) */
export function buildSeries(months: readonly string[], pay: readonly VarPay[], att: readonly VarAtt[], order?: readonly (string | null)[]): VarSeries {
  const seen = new Set([...pay.map((x) => x.dept), ...att.map((x) => x.dept)]);
  const ids = order ? [...new Set(order)].filter((d) => seen.has(d)) : [...seen];
  const cell = (m: string, d: string | null | undefined) => {
    const c = zero();
    for (const x of pay) if (x.month === m && (d === undefined || x.dept === d)) { c.otPay += x.otPay; c.pay += x.pay; c.people += x.people; }
    for (const x of att) if (x.month === m && (d === undefined || x.dept === d)) { c.otMinutes += x.otMinutes; c.attPeople += x.people; }
    return c;
  };
  return { periods: [...months], all: months.map((m) => cell(m, undefined)), depts: ids.map((id) => ({ id, cells: months.map((m) => cell(m, id)) })) };
}

/** 분기로 묶기 — 칸은 더할 수 있는 값이라 세 달을 더한다. 기간 이름은 「2026-Q1」 */
export function toQuarters(s: VarSeries): VarSeries {
  const q = (m: string) => `${m.slice(0, 4)}-Q${Math.ceil(Number(m.slice(5, 7)) / 3)}`;
  const periods = [...new Set(s.periods.map(q))];
  const fold = (cells: VarCell[]) => periods.map((p) => cells.reduce((a, c, i) => (q(s.periods[i]) === p ? { otPay: a.otPay + c.otPay, pay: a.pay + c.pay, people: a.people + c.people, otMinutes: a.otMinutes + c.otMinutes, attPeople: a.attPeople + c.attPeople } : a), zero()));
  return { periods, all: fold(s.all), depts: s.depts.map((d) => ({ id: d.id, cells: fold(d.cells) })) };
}

/** 칸 하나의 값. 나눌 사람이 없으면 null(그리지 않는다) — 0과 「자료 없음」을 섞지 않는다 */
export function metricOf(k: VarMetric, c: VarCell): number | null {
  switch (k) {
    case 'total': return c.people ? c.otPay : null;
    case 'avg': return c.people ? c.otPay / c.people : null; // 명세서를 받은 사람 1인당
    case 'hours': return c.attPeople ? c.otMinutes / 60 / c.attPeople : null; // 근태 기록이 있는 사람 1인당
    case 'ratio': return c.pay ? (c.otPay / c.pay) * 100 : null; // 지급 합계 중 초과근무수당 비율
  }
}

/** 마지막 기간(값이 있는 것)과 그 앞 기간 견주기 — 앞이 0이거나 없으면 null. at = 그 마지막 기간의 자리(「이번 달」인지 「9월」인지 적으려고) */
export function lastAndDelta(values: (number | null)[]): { last: number | null; delta: number | null; at: number | null } {
  const idx = values.map((v, i) => (v === null ? -1 : i)).filter((i) => i >= 0);
  const at = idx.length ? idx[idx.length - 1] : null;
  const last = at !== null ? values[at] : null;
  const prev = idx.length > 1 ? values[idx[idx.length - 2]] : null;
  return { last, at, delta: last !== null && prev !== null && prev !== 0 ? ((last - prev) / Math.abs(prev)) * 100 : null };
}
