// 조직도 그룹 고치기: 이름 바꾸기 · 숨기기/다시 쓰기. 지우지 않는다 (4-6).
// 직원이 속해 있거나 쓰는 팀이 남은 그룹은 숨길 수 없다 — 먼저 직원 소속을 옮긴다.
import { api, ApiError, readJson } from '@/lib/api';
import { requireAdmin } from '@/lib/auth';
import { cleanPlaceText } from '@/lib/geo';
import { cleanGroupName, ORG_KINDS } from '@/lib/org';
import { createAdminClient } from '@/lib/supabase/admin';

export const POST = api<{ params: Promise<{ id: string }> }>('admin.groups.update', async (req, ctx) => {
  const me = await requireAdmin();
  if (!me) throw new ApiError(403, 'forbidden');
  const { id } = await ctx.params;
  const b = await readJson(req);
  const db = createAdminClient();
  const { data: g } = await db.from('org_groups').select('id, parent_id, active').eq('id', id).maybeSingle();
  if (!g) throw new ApiError(404, 'not_found');

  // 지우기 (2026-10-25 의뢰인: 숨김이 아니라 삭제). 쓰이지 않는 그룹만 — 직원(숨긴 직원 포함) · 하위 그룹 · 출퇴근 장소 연결 · 지점관리자 범위가 있으면 막는다
  if (b.delete === true) {
    const [{ count: members }, { count: kids }, { count: places }, { count: scopes }] = await Promise.all([
      db.from('profiles').select('id', { count: 'exact', head: true }).eq('group_id', id),
      db.from('org_groups').select('id', { count: 'exact', head: true }).eq('parent_id', id),
      db.from('group_locations').select('id', { count: 'exact', head: true }).eq('group_id', id),
      db.from('staff_manager_scopes').select('id', { count: 'exact', head: true }).eq('group_id', id).eq('active', true),
    ]);
    if ((members ?? 0) > 0) throw new ApiError(409, 'group_has_members');
    if ((kids ?? 0) > 0) throw new ApiError(409, 'group_has_children');
    if ((places ?? 0) > 0) throw new ApiError(409, 'group_has_places');
    if ((scopes ?? 0) > 0) throw new ApiError(409, 'group_has_managers');
    const { error } = await db.from('org_groups').delete().eq('id', id);
    if (error?.code === '23503') throw new ApiError(409, 'group_in_use_elsewhere'); // 마감 기록 등 다른 곳에서 쓰는 그룹
    if (error) throw new ApiError(409, 'group_delete_blocked'); // 삭제 금지 장치가 아직 켜져 있을 때(DB 변경 전)
    return { ok: true };
  }

  const patch: Record<string, unknown> = { updated_by: me.id };
  if (b.name !== undefined) {
    const name = cleanGroupName(b.name);
    if (!name) throw new ApiError(400, 'invalid_group_name');
    patch.name = name;
  }
  if (b.active !== undefined) {
    if (typeof b.active !== 'boolean') throw new ApiError(400, 'invalid_input');
    if (!b.active) {
      const [{ count: members }, { count: teams }] = await Promise.all([
        db.from('profiles').select('id', { count: 'exact', head: true }).eq('group_id', id).eq('active', true),
        db.from('org_groups').select('id', { count: 'exact', head: true }).eq('parent_id', id).eq('active', true),
      ]);
      if ((members ?? 0) > 0 || (teams ?? 0) > 0) throw new ApiError(409, 'group_in_use');
    } else if (g.parent_id) {
      const { data: parent } = await db.from('org_groups').select('active').eq('id', g.parent_id).maybeSingle();
      if (!parent?.active) throw new ApiError(409, 'parent_hidden');
    }
    patch.active = b.active;
  }
  // 부서 유형 · 시작일 · 종료일 (개발-70). 비우면 null
  const day = (v: unknown) => (v === null || v === '' ? null : typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) ? v : undefined);
  if (b.kind !== undefined) {
    if (b.kind !== null && b.kind !== '' && !(ORG_KINDS as readonly string[]).includes(b.kind as string)) throw new ApiError(400, 'invalid_input');
    patch.kind = b.kind || null;
  }
  if (b.validFrom !== undefined || b.validTo !== undefined) {
    const from = day(b.validFrom ?? null), to = day(b.validTo ?? null);
    if (from === undefined || to === undefined || (from && to && to < from)) throw new ApiError(400, 'invalid_dates');
    patch.valid_from = from;
    patch.valid_to = to;
  }
  if (b.memo !== undefined) {
    const memo = cleanPlaceText(b.memo, 500);
    if (memo === undefined) throw new ApiError(400, 'invalid_input');
    patch.memo = memo;
  }
  // 이 지점에서 쓰는 출퇴근 장소 (2026-10-10) — 보낸 목록으로 통째로 맞춘다. 빈 목록이면 "켜진 장소 전체"로 돌아간다
  let places: string[] | null = null;
  if (b.locationIds !== undefined) {
    if (!Array.isArray(b.locationIds) || b.locationIds.length > 50 || b.locationIds.some((x) => typeof x !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(x))) throw new ApiError(400, 'invalid_input');
    places = [...new Set(b.locationIds as string[])];
    if (places.length) {
      const { data: found } = await db.from('office_locations').select('id').in('id', places);
      if ((found?.length ?? 0) !== places.length) throw new ApiError(400, 'invalid_input');
    }
  }
  if (Object.keys(patch).length === 1 && places === null) throw new ApiError(400, 'invalid_input');
  if (Object.keys(patch).length > 1) {
    const { error } = await db.from('org_groups').update(patch).eq('id', id);
    if (error?.code === '23505') throw new ApiError(409, 'duplicate_group');
    if (error) throw new Error(`groups.update: ${error.code}`);
  }
  if (places !== null) {
    const { data: now } = await db.from('group_locations').select('id, location_id').eq('group_id', id);
    const drop = (now ?? []).filter((k) => !places.includes(k.location_id)).map((k) => k.id);
    const add = places.filter((p) => !(now ?? []).some((k) => k.location_id === p));
    if (drop.length) {
      const { error } = await db.from('group_locations').delete().in('id', drop);
      if (error) throw new Error(`groups.places.drop: ${error.code}`);
    }
    if (add.length) {
      const { error } = await db.from('group_locations').insert(add.map((location_id) => ({ group_id: id, location_id, created_by: me.id, updated_by: me.id })));
      if (error) throw new Error(`groups.places.add: ${error.code}`);
    }
  }
  return { ok: true };
});
