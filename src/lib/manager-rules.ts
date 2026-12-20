// 지점관리자 (의뢰인 2026-10-13, 결정 사항 개발-19). 순수함수.
// 지점관리자는 맡은 지점 직원의 기록 · 근무일정 · 휴가를 보고 요청을 승인/거절한다. 그 밖의 일(추가 · 수정 · 확정 · 마감 · 급여 · 설정)은 못 한다.
// ★ 기본은 「거부」다 — 아래 목록에 있는 화면만 열 수 있고, 서버 처리는 요청 결정 7개만 열려 있다(requireApprover).
export type Role = 'admin' | 'manager' | 'employee';
export const isRole = (v: unknown): v is Role => v === 'admin' || v === 'manager' || v === 'employee';

const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const OPEN = [/^\/admin\/search$/, /^\/admin\/inbox$/, /^\/admin\/inquiry$/, /^\/admin\/records$/, /^\/admin\/records\/list$/, /^\/admin\/records\/calendar$/, new RegExp(`^/admin/records/${UUID}$`, 'i'), new RegExp(`^/admin/records/${UUID}/\\d{4}-\\d{2}-\\d{2}$`, 'i'), /^\/admin\/schedule$/, new RegExp(`^/admin/schedule/${UUID}/\\d{4}-\\d{2}-\\d{2}$`, 'i'), /^\/admin\/leave$/, new RegExp(`^/admin/leave/req/${UUID}$`, 'i'), new RegExp(`^/admin/leave/emp/${UUID}$`, 'i'), /^\/admin\/missing$/];
export const MANAGER_HOME = '/admin/inbox';

/** 지점관리자가 열 수 있는 관리 화면인가 */
export function managerCanOpen(pathname: string): boolean {
  const p = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname;
  return OPEN.some((r) => r.test(p));
}

/** 맡은 지점 → 그 밑의 팀까지 (부서를 맡기면 소속 팀도 포함) */
export function expandGroups(groups: readonly { id: string; parentId: string | null }[], ids: readonly string[]): Set<string> {
  const out = new Set(ids);
  for (let n = 0; n < 3; n++) for (const g of groups) if (g.parentId && out.has(g.parentId)) out.add(g.id); // 조직은 최대 3단계 — 맡은 조직 밑의 모든 하위 조직
  return out;
}

/** 맡은 지점에 속한 직원 + 자기 자신(자기 기록은 늘 본다). 지점이 없는 직원은 누구의 범위에도 들지 않는다 */
export function scopeIds(args: { managerId: string; people: readonly { id: string; groupId: string | null }[]; groups: readonly { id: string; parentId: string | null }[]; managed: readonly string[] }): Set<string> {
  const g = expandGroups(args.groups, args.managed);
  return new Set([args.managerId, ...args.people.filter((p) => p.groupId && g.has(p.groupId)).map((p) => p.id)]);
}

/** 승인 단계 하나 (권한-14) — 1 = 팀장, 2 = 사업부장. ids = 그 단계를 확인할 수 있는 사람(맡은 지점이 그 직원을 덮는 사람) */
export type ChainStep = { step: 1 | 2; ids: string[] };
export type Waiting = 1 | 2 | 'top';
/** 대기 요청이 지금 누구 차례인가 — 확인을 마친 가장 높은 단계(doneMax, 없으면 0) 다음의 단계. 남은 단계가 없으면 최고관리자 */
export function waitingStep(steps: readonly ChainStep[], doneMax: number): Waiting {
  return steps.find((x) => x.step > doneMax)?.step ?? 'top';
}
/** 그 단계 다음에 알릴 단계 (확인 완료 알림 · 지연 알림). 없으면 최고관리자 */
export function nextAfter(steps: readonly ChainStep[], step: 1 | 2): ChainStep | null {
  return steps.find((x) => x.step > step) ?? null;
}

/**
 * 결정 알림을 받을 사람 (2026-12-20 의뢰인). checkedBy = 앞 단계에서 확인한 사람들, decidedBy = 이번에 결정한 사람.
 *   승인(최종): 요청한 사람만 — 중간 확인은 알리지 않으므로 이것이 직원이 받는 결과다 (권한-15)
 *   거절: 요청한 사람 + 앞 단계 확인자 전원(결정한 사람 빼고) — 동시에 / 취소: 요청한 사람
 */
export function decisionAudience(status: string, employeeId: string, checkedBy: string[], decidedBy: string | null): { employee: boolean; checkers: string[] } {
  if (status === 'rejected') return { employee: true, checkers: checkedBy.filter((x) => x !== decidedBy && x !== employeeId) };
  return { employee: true, checkers: [] };
}
