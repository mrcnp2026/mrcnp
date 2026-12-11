// 부서장 바꾸기 (개발-70) — { employeeId: uuid | null, from: YYYY-MM-DD }. 지금 부서장은 from 전날로 끝난다. 관리자만.
import { api, ApiError, readJson } from '@/lib/api';
import { requireAdmin } from '@/lib/auth';
import { setLeader } from '@/lib/org-data';
import { createAdminClient } from '@/lib/supabase/admin';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const POST = api<{ params: Promise<{ id: string }> }>('admin.groups.leader', async (req, ctx) => {
  const me = await requireAdmin();
  if (!me) throw new ApiError(403, 'forbidden');
  const { id } = await ctx.params;
  const b = await readJson(req);
  const employeeId = b.employeeId === null || b.employeeId === '' ? null : typeof b.employeeId === 'string' && UUID.test(b.employeeId) ? b.employeeId : undefined;
  const from = typeof b.from === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(b.from) && !Number.isNaN(Date.parse(b.from)) ? b.from : null;
  if (!UUID.test(id) || employeeId === undefined || !from) throw new ApiError(400, 'invalid_input');
  const db = createAdminClient();
  const { data: g } = await db.from('org_groups').select('id').eq('id', id).eq('active', true).maybeSingle();
  if (!g) throw new ApiError(404, 'not_found');
  if (employeeId) {
    const { data: p } = await db.from('profiles').select('id').eq('id', employeeId).eq('active', true).maybeSingle();
    if (!p) throw new ApiError(400, 'invalid_input');
  }
  await setLeader({ groupId: id, employeeId, from, me });
  return { ok: true };
});
