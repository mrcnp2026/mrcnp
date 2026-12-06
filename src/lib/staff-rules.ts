// 직원 관리 규칙 (부록 R-2, ②-2 7-2, ②-3 7-12) — 해도 되는지 판단. 순수함수.
// ★ 자기 자신의 재직 상태·권한은 스스로 바꾸지 못하고, 로그인 초기화도 스스로 못 한다 (자기 잠금·자기 승격을 막는다).
// ★ 활성 관리자가 MIN_ADMINS명 미만이 되는 변경은 차단한다 (퇴사·관리자 해제).
// ★ 권한 (2026-10-16 의뢰인 권한-10 — 그 전의 급여 담당 · 총괄관리자 · 두 번째 관리자 확인 규칙은 없앴다):
//   최고관리자 최대 3명(그중 대표자 1명) — 전부 보고 · 전부 고치고 · 모든 요청을 받는다(급여 · 연차 · 출퇴근 기록 직권 수정 포함, 본인 것도).
//   팀장 · 사업부장(role manager + manager_level, 권한-14 — 예전 지점관리자) — 맡은 지점 직원의 요청을 단계별로 확인. 나머지는 일반직원.
//   관리자(role admin)는 곧 최고관리자다: owner · canViewPayroll은 관리자이면 참.
//   그래도 자기 권한 내리기 · 자기 퇴사 · 자기 로그인 초기화는 못 한다 — 스스로 잠기는 것을 막는다.

export const MIN_ADMINS = 2;
export const REASON_MIN = 2;
export const REASON_MAX = 200;

// 관리자 안의 구분 level — super 최고관리자 · ceo 대표자. 권한은 같고 대표자 표시만 다르다(권한-10).
//   DB에 예전 값 general(총괄관리자)이 남아 있어도 최고관리자로 본다.
export type AdminLevel = 'super' | 'ceo';
/** 최고관리자(대표자 포함) 최대 인원 — DB도 같은 수로 막는다(묶음 13) */
export const MAX_TOP = 3;
/** 대표자는 1명 */
export const MAX_CEO = 1;
/** 팀장 · 사업부장 (권한-14). 값이 없는 예전 지점관리자는 사업부장으로 본다(0096에서 옮김) */
export type ManagerLevel = 'team' | 'division';
/** 화면에서 고를 수 있는 등급 (권한-10 · 14) */
export const SHOWN_GRADES = ['super', 'ceo', 'division', 'team', 'employee'] as const;

export type Grade = 'super' | 'ceo' | 'division' | 'team' | 'employee';
export function gradeOf(s: Pick<Staff, 'role' | 'level' | 'mlevel'>): Grade {
  return s.role === 'admin' ? (s.level === 'ceo' ? 'ceo' : 'super') : s.role === 'manager' ? (s.mlevel === 'team' ? 'team' : 'division') : 'employee';
}
/** 그 등급이 쓰는 role 칸 값 */
export const roleOfGrade = (g: Grade): Staff['role'] => (g === 'super' || g === 'ceo' ? 'admin' : g === 'team' || g === 'division' ? 'manager' : 'employee');
/** 단계 승인의 차례 (권한-14): 1 = 팀장, 2 = 사업부장 */
export const stepOf = (mlevel: ManagerLevel | null | undefined): 1 | 2 => (mlevel === 'team' ? 1 : 2);
export type Staff = { id: string; role: 'admin' | 'manager' | 'employee'; active: boolean; canViewPayroll: boolean; owner?: boolean; level?: AdminLevel | null; mlevel?: ManagerLevel | null };
export type StaffRuleCode =
  | 'self_change' // 본인 것은 스스로 못 바꾼다
  | 'already' // 이미 그 상태
  | 'employee_inactive' // 비활성 직원에게는 권한을 줄 수 없다
  | 'min_admins' // 관리자가 2명 미만이 된다
  | 'owner_only' // 최고관리자 · 대표자 계정은 최고관리자 · 대표자만 바꾼다
  | 'rank'; // 내 등급으로 처리할 수 없는 사람의 요청

const isOwner = (all: Staff[], id: string) => all.some((s) => s.id === id && s.owner && s.active);

const admins = (all: Staff[]) => all.filter((s) => s.active && s.role === 'admin');
/** target을 next 상태로 바꾼 뒤에도 관리자 하한이 지켜지는가 */
function floors(all: Staff[], target: Staff, next: Staff): StaffRuleCode | null {
  const after = all.map((s) => (s.id === target.id ? next : s));
  const wasAdmin = target.active && target.role === 'admin';
  const isAdmin = next.active && next.role === 'admin';
  if (wasAdmin && !isAdmin && admins(after).length < MIN_ADMINS) return 'min_admins';
  return null;
}

export function checkResign(actorId: string, target: Staff, all: Staff[]): StaffRuleCode | null {
  if (target.id === actorId) return 'self_change';
  if (target.owner && !isOwner(all, actorId)) return 'owner_only';
  if (!target.active) return 'already';
  return floors(all, target, { ...target, active: false });
}

export function checkReinstate(actorId: string, target: Staff): StaffRuleCode | null {
  if (target.id === actorId) return 'self_change';
  return target.active ? 'already' : null;
}

/** 관리자 지정·해제. 급여는 관리자이면 함께 본다(권한-10) */
export function checkRoleChange(args: { actor: Staff; target: Staff; all: Staff[]; role?: 'admin' | 'manager' | 'employee' }): { code: StaffRuleCode } | { next: Staff } {
  const { actor, target, all } = args;
  if (!actor.active || actor.role !== 'admin') return { code: 'rank' };
  if (target.id === actor.id) return { code: 'self_change' };
  if (target.owner && !actor.owner) return { code: 'owner_only' };
  if (!target.active) return { code: 'employee_inactive' };
  const role = args.role ?? target.role;
  if (role === target.role) return { code: 'already' };
  const next = { ...target, role, canViewPayroll: role === 'admin', owner: role === 'admin' };
  const floor = floors(all, target, next);
  return floor ? { code: floor } : { next };
}

/** 로그인 초기화(예전의 폰 등록 해제): 자기 것은 스스로 못 한다 (R-2의 2). 다른 관리자가 한다. 비밀번호 변경은 본인이 「내 계정」에서 한다 */
export function checkPhoneRevoke(actorId: string, targetId: string, all: Staff[] = []): StaffRuleCode | null {
  if (actorId === targetId) return 'self_change';
  return isOwner(all, targetId) && !isOwner(all, actorId) ? 'owner_only' : null;
}

/**
 * 출퇴근 기기 해제: 본인 것은 스스로 못 한다 — 다른 관리자가 있을 때만 막는다.
 * 관리자가 혼자면 해 줄 사람이 없어 폰을 바꿀 길이 막히므로 허용한다 (변경 기록에는 본인이 했다고 남는다).
 */
export function checkDeviceRevoke(actorId: string, targetId: string, all: Staff[]): StaffRuleCode | null {
  const actor = all.find((s) => s.id === actorId);
  if (!actor?.active || actor.role !== 'admin') return 'rank';
  if (isOwner(all, targetId) && !actor.owner) return 'owner_only';
  if (actorId !== targetId) return null;
  if (isOwner(all, actorId)) return null;
  return all.some((s) => s.id !== actorId && s.active && s.role === 'admin') ? 'self_change' : null;
}

/**
 * 자기 요청을 스스로 결정(승인·거부·취소)하지 못한다 — 다른 관리자가 있을 때만 막는다.
 * 관리자가 혼자면 그 사람의 요청을 처리할 사람이 없으므로 허용한다 (화면에는 "본인 요청"으로 표시된다).
 */
export function selfDecisionBlocked(actorId: string, employeeId: string, all: Staff[]): boolean {
  if (actorId !== employeeId) return false;
  if (isOwner(all, actorId)) return false;
  return all.some((s) => s.id !== actorId && s.active && s.role === 'admin');
}

/**
 * 권한 변경에 두 번째 관리자의 확인이 필요한가 (R-2의 8) — 요청자 말고 다른 활성 관리자가 있으면 필요하다.
 * 관리자가 혼자면 확인해 줄 사람이 없으므로 바로 반영한다 (그래야 첫 두 번째 관리자를 지정할 수 있다).
 */
/**
 * 요청 승인 · 거절 · 취소를 이 사람이 할 수 있는가 (권한-10)
 *   최고관리자(관리자 전원) · 대표자: 누구 것이든 (본인 것도)
 *   팀장 · 사업부장: 일반직원 것 + 사업부장은 팀장 것도 (맡은 지점인지는 scope.ts가 본다). 본인 것은 못 함
 */
export function approvalBlocked(actor: Staff, target: Staff, all: Staff[]): 'self_decision' | 'rank' | null {
  if (!actor.active) return 'rank';
  if (actor.role === 'admin' && actor.owner) return null;
  if (actor.role === 'admin') {
    if (target.id !== actor.id && target.owner) return 'rank';
    return selfDecisionBlocked(actor.id, target.id, all) ? 'self_decision' : null;
  }
  if (actor.role === 'manager') {
    if (target.id === actor.id) return 'self_decision';
    if (target.role === 'employee') return null;
    // 사업부장은 팀장 본인의 요청도 확인한다 (권한-14: 팀장 본인 → 사업부장 → 최고관리자)
    return target.role === 'manager' && stepOf(actor.mlevel) > stepOf(target.mlevel) ? null : 'rank';
  }
  return 'rank';
}

/** 관리자 구분(최고관리자 · 대표자) 바꾸기 — 자기 것은 못 바꾼다(스스로 잠김 방지) */
export function checkLevelChange(actor: Staff, target: Staff, level: AdminLevel): StaffRuleCode | null {
  if (!actor.active || !actor.owner || actor.role !== 'admin') return 'owner_only';
  if (target.id === actor.id) return 'self_change';
  if (!target.active) return 'employee_inactive';
  if (target.role !== 'admin') return 'rank';
  if ((target.level === 'ceo' ? 'ceo' : 'super') === level) return 'already';
  return null;
}

export function needsSecondAdmin(actorId: string, all: Staff[]): boolean {
  if (isOwner(all, actorId)) return false;
  return all.some((s) => s.id !== actorId && s.active && s.role === 'admin');
}

export function cleanReason(v: unknown): string | null {
  if (typeof v !== 'string') return null;
  const s = v.replace(/[\u0000-\u0009\u000B-\u001F\u007F]/g, '').trim();
  return s.length >= REASON_MIN && s.length <= REASON_MAX ? s : null;
}

/** 퇴사 · 복직 때 직원 비고에 자동으로 남기는 한 줄 (2026-10-25 의뢰인: 아이디 · 날짜 · 사유). 비고는 500자까지라 사유는 200자 제한 안에서 그대로 들어간다 */
export function statusNote(kind: 'resign' | 'reinstate', employeeNo: string, on: string, reason: string): string {
  return `[${kind === 'resign' ? '퇴사 처리' : '복직 처리'}] 아이디 ${employeeNo} · ${on} · 사유: ${reason}`;
}
