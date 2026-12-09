// 부양가족 · 앱 이전 소득 · 연간 근로소득 집계 · 중도퇴사 정산 (DB 묶음 41, 2026-12-09 급여-80 · 81 · 82 · 83). 서버 전용.
// ★ 부양가족을 저장하면 공제 인원을 세어 직원 세무 판(간이세액 가족 수 · 자녀 수 · 신고일)에 새 판을 쌓는다 — 급여 계산은 그 판을 그대로 쓴다.
// ★ 연간 집계 = 그 해 확정한 급여대장(정기 · 상여, 판이 여럿이면 마지막 판) + 앱 이전 · 종전 근무지 소득(손 입력). 세금 계산은 year-end.ts.
// ★ 정산은 퇴직급여 건처럼 초안 → 확정 → 거두기 · 새 판. 확정본은 고치지 못한다(DB가 막는다).
import 'server-only';
import { ApiError } from '@/lib/api';
import type { Me } from '@/lib/auth';
import { createAdminClient } from '@/lib/supabase/admin';
import { toKstDate } from '@/lib/time';
import { INSURERS, UNKNOWN_RELIEFS, type TaxInput } from './contract';
import { sha } from './data';
import { pickRevisions } from './labor-cost';
import { loadStaffPay, payrollAudit, saveTax } from './staff-data';
import { calcYearEnd, countDependents, type Dependent, type Relation, type SelfInfo, type YearEndInput, type YearEndResult } from './year-end';

const db = () => createAdminClient();
type Row = Record<string, unknown>;
const fail = (where: string, e: { code?: string } | null): never => {
  if (e?.code === 'PX002') throw new ApiError(409, 'year_end_locked');
  if (e?.code === '23505') throw new ApiError(409, 'year_end_duplicate');
  throw new Error(`${where}: ${e?.code ?? 'unknown'}`);
};
const n = (v: unknown) => Number(v ?? 0);

// ── 부양가족 ──
export type DependentRow = Dependent & { id: string; name: string };
export type FamilyReport = { self: SelfInfo; reportedOn: string | null; dependents: DependentRow[] };
export async function loadFamily(employeeId: string): Promise<FamilyReport> {
  const c = db();
  const [{ data: rep }, { data: deps, error }] = await Promise.all([
    c.from('staff_dependent_reports').select('*').eq('employee_id', employeeId).maybeSingle(),
    c.from('staff_dependents').select('*').eq('employee_id', employeeId).eq('active', true).order('created_at'),
  ]);
  if (error) fail('loadFamily', error);
  return {
    self: { birthYear: (rep?.birth_year as number | null) ?? null, disabled: rep?.disabled === true, womanHead: rep?.woman_head === true, singleParent: rep?.single_parent === true },
    reportedOn: (rep?.reported_on as string | undefined) ?? null,
    dependents: (deps ?? []).map((d) => ({ id: d.id as string, name: d.name as string, relation: d.relation as Relation, birthYear: d.birth_year as number, disabled: d.disabled as boolean, lowIncome: d.low_income as boolean })),
  };
}

/** 화면에서 온 값 검사 — 모르는 값은 막는다 */
export function cleanFamily(b: unknown): { self: SelfInfo; dependents: (Dependent & { id: string | null; name: string })[] } | null {
  const o = (b && typeof b === 'object' ? b : {}) as Record<string, unknown>;
  const s = (o.self && typeof o.self === 'object' ? o.self : {}) as Record<string, unknown>;
  const year = (v: unknown) => (Number.isInteger(v) && (v as number) >= 1900 && (v as number) <= 2100 ? (v as number) : null);
  const list = Array.isArray(o.dependents) ? o.dependents : null;
  if (!list || list.length > 20) return null;
  const deps = [];
  for (const x of list as Record<string, unknown>[]) {
    const name = typeof x.name === 'string' ? x.name.replace(/[\u0000-\u001F\u007F]/g, '').trim() : '';
    const rel = Number(x.relation), by = year(x.birthYear);
    if (!name || name.length > 40 || !Number.isInteger(rel) || rel < 1 || rel > 8 || by === null) return null;
    deps.push({ id: typeof x.id === 'string' && /^[0-9a-f-]{36}$/i.test(x.id) ? x.id : null, name, relation: rel as Relation, birthYear: by, disabled: x.disabled === true, lowIncome: x.lowIncome !== false });
  }
  return { self: { birthYear: year(s.birthYear), disabled: s.disabled === true, womanHead: s.womanHead === true, singleParent: s.singleParent === true }, dependents: deps };
}

/** 부양가족 저장 — 본인 칸 · 가족 줄(빠진 줄은 끈다) · 세무 판(가족 수 · 자녀 수 · 신고일) */
export async function saveFamily(args: { employeeId: string; input: NonNullable<ReturnType<typeof cleanFamily>>; me: Me; requestId?: string }): Promise<{ familyCount: number; childCount: number }> {
  const c = db(), today = toKstDate(new Date()), now = new Date().toISOString();
  const { self, dependents } = args.input;
  const { error: e1 } = await c.from('staff_dependent_reports').upsert({ employee_id: args.employeeId, birth_year: self.birthYear, disabled: self.disabled, woman_head: self.womanHead, single_parent: self.singleParent, reported_on: today, updated_by: args.me.id, updated_at: now });
  if (e1) fail('saveFamily.report', e1);
  const { data: old } = await c.from('staff_dependents').select('id').eq('employee_id', args.employeeId).eq('active', true);
  const keep = new Set(dependents.map((d) => d.id).filter(Boolean));
  for (const o of old ?? []) if (!keep.has(o.id as string)) await c.from('staff_dependents').update({ active: false, updated_by: args.me.id, updated_at: now }).eq('id', o.id as string);
  for (const d of dependents) {
    const v = { relation: d.relation, name: d.name, birth_year: d.birthYear, disabled: d.disabled, low_income: d.lowIncome, updated_by: args.me.id, updated_at: now };
    const { error } = d.id && (old ?? []).some((o) => o.id === d.id)
      ? await c.from('staff_dependents').update(v).eq('id', d.id).eq('employee_id', args.employeeId)
      : await c.from('staff_dependents').insert({ ...v, employee_id: args.employeeId, created_by: args.me.id });
    if (error) fail('saveFamily.dependent', error);
  }
  // 간이세액 가족 수 · 자녀 수 — 올해 기준으로 세어 세무 판에 넣는다. 같은 값이고 이미 신고했으면 새 판을 만들지 않는다
  const counts = countDependents(Number(today.slice(0, 4)), self, dependents);
  const { taxes } = await loadStaffPay(args.employeeId);
  const cur = taxes.find((t) => t.validFrom <= today && (t.validTo === null || today < t.validTo)) ?? taxes[0] ?? null;
  if (!cur || cur.familyCount !== counts.familyCount || cur.childCount !== counts.childCount || !cur.familyReportedOn) {
    const base: TaxInput = cur ?? { withholdingRatio: 100, familyCount: 1, childCount: 0, insurance: Object.fromEntries(INSURERS.map((k) => [k, { state: 'UNKNOWN', reportedWage: null, note: null }])) as TaxInput['insurance'], studentLoan: { state: 'NO', monthlyAmount: null, from: null, to: null }, reliefs: UNKNOWN_RELIEFS };
    const latest = taxes[0];
    await saveTax({
      employeeId: args.employeeId, input: { withholdingRatio: base.withholdingRatio, familyCount: counts.familyCount, childCount: counts.childCount, familyReportedOn: today, insurance: base.insurance, studentLoan: base.studentLoan, reliefs: base.reliefs },
      validFrom: latest && latest.validFrom > today ? latest.validFrom : today, reason: '부양가족 신고', expectedVersion: latest?.version ?? 0, me: args.me, requestId: args.requestId,
    });
  }
  await payrollAudit({ actorId: args.me.id, action: 'family.save', table: 'staff_dependents', employeeId: args.employeeId, requestId: args.requestId, detail: { count: dependents.length, familyCount: counts.familyCount, childCount: counts.childCount } });
  return { familyCount: counts.familyCount, childCount: counts.childCount };
}

// ── 앱 이전 · 종전 근무지 소득 ──
export type PriorIncome = { id: string; year: number; source: 'BEFORE_APP' | 'PREVIOUS_EMPLOYER'; companyName: string | null; bizNo: string | null; periodFrom: string; periodTo: string; pay: number; bonus: number; nontax: number; pension: number; health: number; employment: number; incomeTax: number; localTax: number; evidence: string | null };
const toPrior = (r: Row): PriorIncome => ({
  id: r.id as string, year: r.year as number, source: r.source as PriorIncome['source'], companyName: r.company_name as string | null, bizNo: r.biz_no as string | null, periodFrom: r.period_from as string, periodTo: r.period_to as string,
  pay: n(r.pay), bonus: n(r.bonus), nontax: n(r.nontax), pension: n(r.pension), health: n(r.health), employment: n(r.employment), incomeTax: n(r.income_tax), localTax: n(r.local_tax), evidence: r.evidence as string | null,
});
export async function loadPrior(employeeId: string, year: number, practice: boolean): Promise<PriorIncome[]> {
  const { data, error } = await db().from('payroll_prior_income').select('*').eq('employee_id', employeeId).eq('year', year).eq('is_test', practice).eq('active', true).order('period_from');
  if (error) fail('loadPrior', error);
  return (data ?? []).map(toPrior);
}
export function cleanPrior(b: Record<string, unknown>): Omit<PriorIncome, 'id'> | null {
  const day = (v: unknown) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`)) ? v : null);
  const won = (v: unknown, neg = false) => {
    const x = Number(typeof v === 'string' ? v.replace(/,/g, '') : v ?? 0);
    return Number.isSafeInteger(x) && (neg || x >= 0) ? x : null;
  };
  const from = day(b.periodFrom), to = day(b.periodTo);
  if (!from || !to || to < from || from.slice(0, 4) !== to.slice(0, 4) || (b.source !== 'BEFORE_APP' && b.source !== 'PREVIOUS_EMPLOYER')) return null;
  const nums = ['pay', 'bonus', 'nontax', 'pension', 'health', 'employment'].map((k) => won(b[k]));
  const tax = won(b.incomeTax, true), local = won(b.localTax, true);
  if (nums.some((x) => x === null) || tax === null || local === null) return null;
  const txt = (v: unknown, max: number) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null);
  const biz = txt(b.bizNo, 12);
  if (biz && !/^[0-9-]{10,12}$/.test(biz)) return null;
  const [pay, bonus, nontax, pension, health, employment] = nums as number[];
  return { year: Number(from.slice(0, 4)), source: b.source, companyName: txt(b.companyName, 60), bizNo: biz, periodFrom: from, periodTo: to, pay, bonus, nontax, pension, health, employment, incomeTax: tax, localTax: local, evidence: txt(b.evidence, 300) };
}
export async function addPrior(args: { employeeId: string; input: Omit<PriorIncome, 'id'>; practice: boolean; me: Me; requestId?: string }): Promise<void> {
  const i = args.input;
  const { data, error } = await db().from('payroll_prior_income').insert({
    employee_id: args.employeeId, year: i.year, source: i.source, company_name: i.companyName, biz_no: i.bizNo, period_from: i.periodFrom, period_to: i.periodTo, pay: i.pay, bonus: i.bonus, nontax: i.nontax,
    pension: i.pension, health: i.health, employment: i.employment, income_tax: i.incomeTax, local_tax: i.localTax, evidence: i.evidence, is_test: args.practice, created_by: args.me.id,
  }).select('id').single();
  if (error || !data) fail('addPrior', error);
  await payrollAudit({ actorId: args.me.id, action: 'prior.add', table: 'payroll_prior_income', subjectId: data!.id as string, employeeId: args.employeeId, requestId: args.requestId, detail: { year: i.year, source: i.source } });
}
export async function disablePrior(args: { id: string; employeeId: string; me: Me; requestId?: string }): Promise<void> {
  const { error } = await db().from('payroll_prior_income').update({ active: false, updated_by: args.me.id }).eq('id', args.id).eq('employee_id', args.employeeId);
  if (error) fail('disablePrior', error);
  await payrollAudit({ actorId: args.me.id, action: 'prior.disable', table: 'payroll_prior_income', subjectId: args.id, employeeId: args.employeeId, requestId: args.requestId });
}

// ── 연간 근로소득 집계 ──
export type YearIncome = {
  year: number; months: string[]; // 앱에 확정 급여가 있는 달
  app: { pay: number; bonus: number; nontax: number; pension: number; health: number; ltc: number; employment: number; incomeTax: number; localTax: number };
  prior: PriorIncome[];
};
/** 그 해 1/1 ~ upTo까지 확정한 정규 · 상여 급여대장의 이 직원 명세 합계 + 앱 이전 · 종전 소득 */
export async function yearIncome(employeeId: string, year: number, upTo: string, practice: boolean): Promise<YearIncome> {
  const c = db();
  const { data: runs } = await c.from('payroll_runs').select('id, run_kind, period_from, period_to, sequence, revision, current_generation_id').eq('is_test', practice).eq('status', 'FINALIZED').in('run_kind', ['REGULAR', 'BONUS']).gte('period_from', `${year}-01-01`).lte('period_from', upTo);
  const picked = pickRevisions((runs ?? []).map((r) => ({ kind: r.run_kind as string, periodFrom: r.period_from as string, periodTo: r.period_to as string, sequence: r.sequence as number, revision: r.revision as number, generationId: r.current_generation_id as string | null }))).filter((r) => r.generationId);
  const kindOf = new Map(picked.map((r) => [r.generationId as string, r]));
  const { data: sts } = picked.length ? await c.from('payroll_statements').select('id, generation_id, pay_total, snapshot, state').eq('employee_id', employeeId).eq('state', 'OK').in('generation_id', [...kindOf.keys()]) : { data: [] as Row[] };
  const { data: its } = sts?.length ? await c.from('payroll_statement_items').select('statement_id, kind, item_code, amount').in('statement_id', sts.map((s) => s.id as string)).eq('kind', 'DEDUCTION') : { data: [] as Row[] };
  const app = { pay: 0, bonus: 0, nontax: 0, pension: 0, health: 0, ltc: 0, employment: 0, incomeTax: 0, localTax: 0 };
  const months = new Set<string>();
  for (const s of sts ?? []) {
    const run = kindOf.get(s.generation_id as string)!;
    const pay = n(s.pay_total), taxable = ((s.snapshot as Row | null)?.totals as { taxable?: number } | null | undefined)?.taxable;
    if (run.kind === 'BONUS') app.bonus += pay;
    else { app.pay += pay; months.add(run.periodFrom.slice(0, 7)); }
    if (typeof taxable === 'number') app.nontax += Math.max(0, pay - taxable);
  }
  const map: Record<string, keyof typeof app> = { PENSION: 'pension', HEALTH: 'health', LTC: 'ltc', EMPLOYMENT: 'employment', INCOME_TAX: 'incomeTax', LOCAL_TAX: 'localTax' }; // 연말정산소득세(YEAR_END_TAX)는 넣지 않는다 — 정산 그 자체
  for (const x of its ?? []) { const k = map[x.item_code as string]; if (k) app[k] += n(x.amount); }
  return { year, months: [...months].sort(), app, prior: await loadPrior(employeeId, year, practice) };
}

/** 집계 + 부양가족 → 정산 입력 */
export function settlementInput(year: number, inc: YearIncome, fam: FamilyReport): YearEndInput {
  const all = inc.prior.reduce((a, p) => ({ pay: a.pay + p.pay, bonus: a.bonus + p.bonus, nontax: a.nontax + p.nontax, pension: a.pension + p.pension, health: a.health + p.health, employment: a.employment + p.employment, tax: a.tax + p.incomeTax, local: a.local + p.localTax }), { pay: inc.app.pay, bonus: inc.app.bonus, nontax: inc.app.nontax, pension: inc.app.pension, health: inc.app.health + inc.app.ltc, employment: inc.app.employment, tax: inc.app.incomeTax, local: inc.app.localTax });
  return { year, pay: all.pay, bonus: all.bonus, nontax: all.nontax, pension: all.pension, health: all.health, employment: all.employment, prepaidTax: all.tax, prepaidLocal: all.local, self: fam.self, dependents: fam.dependents };
}

// ── 중도퇴사 정산 ──
export type Settlement = {
  id: string; employeeId: string; year: number; periodFrom: string; periodTo: string; state: 'DRAFT' | 'FINALIZED' | 'WITHDRAWN'; revision: number; supersedesId: string | null; reason: string | null; isTest: boolean;
  input: YearEndInput; income: YearIncome; result: YearEndResult; extra: { address: string | null; issuedOn: string | null }; createdAt: string; finalizedAt: string | null;
};
const toSettlement = (r: Row): Settlement => {
  const s = r.input_snapshot as { input: YearEndInput; income: YearIncome; extra?: Settlement['extra'] };
  return {
    id: r.id as string, employeeId: r.employee_id as string, year: r.year as number, periodFrom: r.period_from as string, periodTo: r.period_to as string, state: r.state as Settlement['state'], revision: r.revision as number,
    supersedesId: r.supersedes_id as string | null, reason: r.reason as string | null, isTest: r.is_test as boolean, input: s.input, income: s.income, result: r.result as YearEndResult, extra: s.extra ?? { address: null, issuedOn: null },
    createdAt: r.created_at as string, finalizedAt: r.finalized_at as string | null,
  };
};
export async function loadSettlements(employeeId: string, practice: boolean): Promise<Settlement[]> {
  const { data, error } = await db().from('payroll_year_end_settlements').select('*').eq('employee_id', employeeId).eq('is_test', practice).order('created_at', { ascending: false });
  if (error) fail('loadSettlements', error);
  return (data ?? []).map(toSettlement);
}
export async function loadSettlement(id: string): Promise<Settlement | null> {
  const { data, error } = await db().from('payroll_year_end_settlements').select('*').eq('id', id).maybeSingle();
  if (error) fail('loadSettlement', error);
  return data ? toSettlement(data) : null;
}
const fields = (inc: YearIncome, input: YearEndInput, extra: Settlement['extra']) => {
  const result = calcYearEnd(input);
  return { input_snapshot: { input, income: inc, extra }, result, decided_tax: result.decidedTax, decided_local: result.decidedLocal, diff_tax: result.diffTax, diff_local: result.diffLocal };
};
/** 초안 만들기 · 다시 계산 — 그 해 1/1(또는 입사일) ~ 마지막 근무일 */
export async function draftSettlement(args: { employeeId: string; periodTo: string; extra: Settlement['extra']; practice: boolean; me: Me; id?: string; requestId?: string }): Promise<{ id: string }> {
  const year = Number(args.periodTo.slice(0, 4));
  const c = db();
  const { data: emp } = await c.from('staff_employment_periods').select('starts_on').eq('employee_id', args.employeeId).eq('active', true).lte('starts_on', args.periodTo).order('starts_on', { ascending: false }).limit(1);
  const start = (emp?.[0]?.starts_on as string | undefined) ?? `${year}-01-01`;
  const periodFrom = start > `${year}-01-01` ? start : `${year}-01-01`;
  const [inc, fam] = await Promise.all([yearIncome(args.employeeId, year, args.periodTo, args.practice), loadFamily(args.employeeId)]);
  const f = fields(inc, settlementInput(year, inc, fam), args.extra);
  if (args.id) {
    const { error } = await c.from('payroll_year_end_settlements').update(f).eq('id', args.id).eq('state', 'DRAFT');
    if (error) fail('draftSettlement.update', error);
    await payrollAudit({ actorId: args.me.id, action: 'yearEnd.recalc', table: 'payroll_year_end_settlements', subjectId: args.id, employeeId: args.employeeId, requestId: args.requestId });
    return { id: args.id };
  }
  const { data, error } = await c.from('payroll_year_end_settlements').insert({ employee_id: args.employeeId, year, kind: 'MIDYEAR', period_from: periodFrom, period_to: args.periodTo, ...f, is_test: args.practice, created_by: args.me.id }).select('id').single();
  if (error || !data) fail('draftSettlement', error);
  await payrollAudit({ actorId: args.me.id, action: 'yearEnd.create', table: 'payroll_year_end_settlements', subjectId: data!.id as string, employeeId: args.employeeId, requestId: args.requestId, detail: { year } });
  return { id: data!.id as string };
}
export async function finalizeSettlement(args: { id: string; me: Me; requestId?: string }): Promise<void> {
  const k = await loadSettlement(args.id);
  if (!k) throw new ApiError(404, 'not_found');
  if (k.state !== 'DRAFT') throw new ApiError(409, 'year_end_locked');
  const { data, error } = await db().from('payroll_year_end_settlements').update({ state: 'FINALIZED', finalized_by: args.me.id, finalized_at: new Date().toISOString(), result_hash: sha({ input: k.input, result: k.result }) }).eq('id', k.id).eq('state', 'DRAFT').select('id');
  if (error) fail('finalizeSettlement', error);
  if (!data?.length) throw new ApiError(409, 'year_end_locked');
  await payrollAudit({ actorId: args.me.id, action: 'yearEnd.finalize', table: 'payroll_year_end_settlements', subjectId: k.id, employeeId: k.employeeId, requestId: args.requestId, detail: { diffTax: k.result.diffTax, diffLocal: k.result.diffLocal } });
}
export async function withdrawSettlement(args: { id: string; reason: string; me: Me; requestId?: string }): Promise<void> {
  const k = await loadSettlement(args.id);
  if (!k) throw new ApiError(404, 'not_found');
  if (k.state === 'WITHDRAWN') throw new ApiError(409, 'year_end_locked');
  const { error } = await db().from('payroll_year_end_settlements').update({ state: 'WITHDRAWN', reason: args.reason }).eq('id', k.id).eq('state', k.state);
  if (error) fail('withdrawSettlement', error);
  await payrollAudit({ actorId: args.me.id, action: 'yearEnd.withdraw', table: 'payroll_year_end_settlements', subjectId: k.id, employeeId: k.employeeId, requestId: args.requestId, detail: { from: k.state } });
}

/** 예상 연말정산 — 올해 지금까지 자료로 계산한 참고값(저장하지 않는다). 부양가족 신고 전이면 본인만으로 */
export async function previewYearEnd(employeeId: string, practice: boolean, today = toKstDate(new Date())): Promise<{ income: YearIncome; input: YearEndInput; result: YearEndResult; reported: boolean }> {
  const year = Number(today.slice(0, 4));
  const [inc, fam] = await Promise.all([yearIncome(employeeId, year, today, practice), loadFamily(employeeId)]);
  const input = settlementInput(year, inc, fam);
  return { income: inc, input, result: calcYearEnd(input), reported: fam.reportedOn !== null };
}
