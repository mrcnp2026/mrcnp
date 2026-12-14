// 직원 사진 (개발-70) — POST multipart: file(사진) 올리기 · remove=1 지우기. 관리자만. 저장 방식은 lib/staff-photo (직원 본인 올리기와 같다).
import { api, ApiError } from '@/lib/api';
import { requireAdmin } from '@/lib/auth';
import { saveStaffPhoto } from '@/lib/staff-photo';
import { createAdminClient } from '@/lib/supabase/admin';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const POST = api<{ params: Promise<{ id: string }> }>('admin.employees.photo', async (req, ctx) => {
  const me = await requireAdmin();
  if (!me) throw new ApiError(403, 'forbidden');
  const { id } = await ctx.params;
  if (!UUID.test(id)) throw new ApiError(400, 'invalid_input');
  const { data: p } = await createAdminClient().from('profiles').select('id').eq('id', id).maybeSingle();
  if (!p) throw new ApiError(404, 'not_found');
  await saveStaffPhoto(id, await req.formData().catch(() => null), me.id);
  return { ok: true };
});
