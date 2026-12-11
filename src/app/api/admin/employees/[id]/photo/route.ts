// 직원 사진 (개발-70) — POST multipart: file(사진) 올리기 · remove=1 지우기. 관리자만. 비공개 저장소 staff-photos.
// 받은 사진은 400×400 JPEG로 줄여 저장한다(위치 정보 등 사진 속 정보는 이때 빠진다). 옛 사진 파일은 지운다.
import { randomUUID } from 'node:crypto';
import sharp from 'sharp';
import { api, ApiError } from '@/lib/api';
import { requireAdmin } from '@/lib/auth';
import { sniffEvidence } from '@/lib/leave-evidence';
import { createAdminClient } from '@/lib/supabase/admin';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const BUCKET = 'staff-photos';

export const POST = api<{ params: Promise<{ id: string }> }>('admin.employees.photo', async (req, ctx) => {
  const me = await requireAdmin();
  if (!me) throw new ApiError(403, 'forbidden');
  const { id } = await ctx.params;
  if (!UUID.test(id)) throw new ApiError(400, 'invalid_input');
  const db = createAdminClient();
  const { data: p } = await db.from('profiles').select('id').eq('id', id).maybeSingle();
  if (!p) throw new ApiError(404, 'not_found');
  const form = await req.formData().catch(() => null);
  const { data: cur } = await db.from('staff_details').select('photo_path').eq('id', id).maybeSingle();
  let path: string | null = null;
  if (form?.get('remove') !== '1') {
    const file = form?.get('file');
    if (!(file instanceof File)) throw new ApiError(400, 'invalid_input');
    if (file.size === 0 || file.size > 10 * 1024 * 1024) throw new ApiError(400, 'evidence_too_big');
    const buf = new Uint8Array(await file.arrayBuffer());
    const mime = sniffEvidence(buf);
    if (mime !== 'image/jpeg' && mime !== 'image/png') throw new ApiError(400, 'photo_type'); // HEIC는 sharp가 못 읽는다
    const jpg = await sharp(buf).rotate().resize(400, 400, { fit: 'cover' }).jpeg({ quality: 82 }).toBuffer().catch(() => null);
    if (!jpg) throw new ApiError(400, 'photo_type');
    path = `${id}/${randomUUID()}.jpg`;
    const up = await db.storage.from(BUCKET).upload(path, jpg, { contentType: 'image/jpeg', upsert: false });
    if (up.error) throw new Error(`photo.upload: ${up.error.message}`);
  }
  const { error } = await db.from('staff_details').upsert({ id, photo_path: path, updated_by: me.id, updated_at: new Date().toISOString() });
  if (error) {
    if (path) await db.storage.from(BUCKET).remove([path]);
    throw new Error(`photo.row: ${error.code}`);
  }
  if (cur?.photo_path) await db.storage.from(BUCKET).remove([cur.photo_path as string]);
  return { ok: true };
});
