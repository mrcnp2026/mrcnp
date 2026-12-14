// 조직도 읽기. 서버 전용.
import 'server-only';
import { cache } from '@/lib/request-cache'; // API에서도 한 요청 한 번 (2026-11-05)
import type { OrgGroup, OrgKind } from '@/lib/org';
import { createAdminClient } from '@/lib/supabase/admin';
import { NOT_SYSTEM_ADMIN } from '@/lib/system-admin';

// 한 화면(요청) 안에서는 한 번만 읽는다 — 같은 화면이 여러 번 부르던 것 (2026-10-19 속도). 받는 쪽이 고쳐 써도 되게 복사본을 돌려준다
export async function loadOrgGroups(): Promise<OrgGroup[]> {
  return [...(await groupsOnce())];
}
const groupsOnce = cache(async (): Promise<OrgGroup[]> => {
  const { data, error } = await createAdminClient().from('org_groups').select('id, name, parent_id, sort_order, active, kind, valid_from, valid_to').order('sort_order').order('name');
  if (error) throw new Error(`loadOrgGroups: ${error.code}`);
  return (data ?? []).map((g) => ({ id: g.id, name: g.name, parentId: g.parent_id, sortOrder: g.sort_order, active: g.active, kind: g.kind, validFrom: g.valid_from, validTo: g.valid_to }));
});

/** 직원에게 줄 수 있는 그룹인가 (있는 그룹이고 숨기지 않았다). null은 미배정 */
export async function assignableGroup(id: unknown): Promise<string | null | undefined> {
  if (id === undefined || id === null || id === '') return null;
  if (typeof id !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) return undefined;
  const { data } = await createAdminClient().from('org_groups').select('id, active').eq('id', id).maybeSingle();
  return data?.active ? data.id : undefined;
}

// ── 부서장 · 조직 개편 판 · 직원 사진 (개발-70) ──
export type Leader = { id: string; groupId: string; employeeId: string; name: string; validFrom: string; validTo: string | null };
/** 그 날 부서장 (부서 id → 부서장). on을 비우면 오늘 */
export async function loadLeaders(on: string): Promise<Map<string, Leader>> {
  const { data, error } = await createAdminClient().from('org_group_leaders').select('id, group_id, employee_id, valid_from, valid_to, profiles!org_group_leaders_employee_id_fkey(name)').eq('active', true).lte('valid_from', on).or(`valid_to.is.null,valid_to.gte.${on}`);
  if (error) throw new Error(`loadLeaders: ${error.code}`);
  return new Map((data ?? []).map((r) => [r.group_id as string, { id: r.id as string, groupId: r.group_id as string, employeeId: r.employee_id as string, name: ((r.profiles as unknown as { name: string } | null)?.name ?? ''), validFrom: r.valid_from as string, validTo: (r.valid_to as string | null) ?? null }]));
}

/** 부서장 바꾸기 — 지금 부서장은 from 전날로 끝내고 새 부서장을 from부터. employeeId null = 부서장 없음 */
export async function setLeader(args: { groupId: string; employeeId: string | null; from: string; me: { id: string } }): Promise<void> {
  const db = createAdminClient();
  const { data: cur } = await db.from('org_group_leaders').select('id, employee_id, valid_from').eq('group_id', args.groupId).eq('active', true).or(`valid_to.is.null,valid_to.gte.${args.from}`).order('valid_from');
  for (const c of cur ?? []) {
    if (c.employee_id === args.employeeId && (c.valid_from as string) <= args.from) return; // 이미 그 사람
    // from보다 뒤에 시작한 줄은 끈다(미래로 넣어 둔 것), 앞이면 전날로 끝낸다
    const patch = (c.valid_from as string) >= args.from ? { active: false, updated_by: args.me.id } : { valid_to: dayBefore(args.from), updated_by: args.me.id };
    const { error } = await db.from('org_group_leaders').update(patch).eq('id', c.id);
    if (error) throw new Error(`setLeader.close: ${error.code}`);
  }
  if (!args.employeeId) return;
  const { error } = await db.from('org_group_leaders').insert({ group_id: args.groupId, employee_id: args.employeeId, valid_from: args.from, created_by: args.me.id, updated_by: args.me.id });
  if (error) throw new Error(`setLeader.insert: ${error.code}`);
}
const dayBefore = (d: string) => new Date(Date.parse(`${d}T00:00:00Z`) - 86400000).toISOString().slice(0, 10);

export type RevisionNode = { id: string; name: string; parentId: string | null; kind: OrgKind | null; sortOrder: number; leader: string | null; headcount: number };
export type Revision = { id: string; effectiveOn: string; memo: string | null };
export async function loadRevisions(): Promise<Revision[]> {
  const { data, error } = await createAdminClient().from('org_revisions').select('id, effective_on, memo').order('effective_on', { ascending: false });
  if (error) throw new Error(`loadRevisions: ${error.code}`);
  return (data ?? []).map((r) => ({ id: r.id as string, effectiveOn: r.effective_on as string, memo: (r.memo as string | null) ?? null }));
}
export async function loadRevisionSnapshot(id: string): Promise<(Revision & { nodes: RevisionNode[] }) | null> {
  const { data } = await createAdminClient().from('org_revisions').select('id, effective_on, memo, snapshot').eq('id', id).maybeSingle();
  return data ? { id: data.id as string, effectiveOn: data.effective_on as string, memo: (data.memo as string | null) ?? null, nodes: data.snapshot as RevisionNode[] } : null;
}

/** 지금 조직 모양을 개편 판으로 남긴다 (같은 날짜 판이 있으면 409) */
export async function saveRevision(args: { effectiveOn: string; memo: string | null; me: { id: string } }, nodes: RevisionNode[]): Promise<string> {
  const { data, error } = await createAdminClient().from('org_revisions').insert({ effective_on: args.effectiveOn, memo: args.memo, snapshot: nodes, created_by: args.me.id, updated_by: args.me.id }).select('id').single();
  if (error?.code === '23505') throw Object.assign(new Error('duplicate'), { code: '23505' });
  if (error || !data) throw new Error(`saveRevision: ${error?.code}`);
  return data.id as string;
}

/** 내 사진 경로 (없으면 null) — 위 띠 동그라미가 /api/me/photo?v=경로 로 부른다. 경로가 바뀌면 주소도 바뀌어 새 사진을 받는다 (개발-71) */
export async function myPhotoPath(employeeId: string): Promise<string | null> {
  const { data } = await createAdminClient().from('staff_details').select('photo_path').eq('id', employeeId).maybeSingle();
  return (data?.photo_path as string | null) ?? null;
}

/** 직원 사진 짧은 기한 주소 (직원 id → 주소). 비공개 저장소 staff-photos */
export async function photoUrls(employeeIds: string[]): Promise<Map<string, string>> {
  if (!employeeIds.length) return new Map();
  const db = createAdminClient();
  const { data } = await db.from('staff_details').select('id, photo_path').in('id', employeeIds).not('photo_path', 'is', null);
  const rows = (data ?? []) as { id: string; photo_path: string }[];
  if (!rows.length) return new Map();
  const { data: signed } = await db.storage.from('staff-photos').createSignedUrls(rows.map((r) => r.photo_path), 600);
  const out = new Map<string, string>();
  rows.forEach((r, i) => { const u = signed?.[i]?.signedUrl; if (u) out.set(r.id, u); });
  return out;
}

/** 지금 조직 모양 (개편 판 사본 · 조직도 공통) — 숨긴 부서 빼고, 인원 = 그 부서에 바로 속한 재직 직원 수 */
export async function currentNodes(today: string): Promise<RevisionNode[]> {
  const [groups, leaders, { data: people }] = await Promise.all([
    loadOrgGroups(),
    loadLeaders(today),
    createAdminClient().from('profiles').select('group_id').or(NOT_SYSTEM_ADMIN).eq('active', true).not('group_id', 'is', null),
  ]);
  const count = new Map<string, number>();
  for (const p of people ?? []) count.set(p.group_id as string, (count.get(p.group_id as string) ?? 0) + 1);
  return groups.filter((g) => g.active).map((g) => ({ id: g.id, name: g.name, parentId: g.parentId, kind: g.kind ?? null, sortOrder: g.sortOrder, leader: leaders.get(g.id)?.name ?? null, headcount: count.get(g.id) ?? 0 }));
}
