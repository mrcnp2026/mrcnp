// 내 사진 (개발-71, 2026-12-14 의뢰인: 내 정보에서 얼굴 사진 등록) — 직원 본인만, 자기 사진만.
// POST multipart: file(사진) 올리기 · remove=1 지우기 (관리자 올리기와 같은 사진 한 장 — lib/staff-photo).
// GET: 위 띠 동그라미용 내 사진. 주소에 ?v=사진 경로가 붙어 사진이 바뀌면 주소도 바뀐다 → 브라우저가 오래 들고 있어도 된다(함수 사용량 절약).
import { api, ApiError } from '@/lib/api';
import { getMe } from '@/lib/auth';
import { myPhotoPath } from '@/lib/org-data';
import { PHOTO_BUCKET, saveStaffPhoto } from '@/lib/staff-photo';
import { createAdminClient } from '@/lib/supabase/admin';

export const POST = api('me.photo', async (req) => {
  const me = await getMe();
  if (!me) throw new ApiError(401, 'not_signed_in');
  await saveStaffPhoto(me.id, await req.formData().catch(() => null), me.id);
  return Response.json({ ok: true });
});

export async function GET(): Promise<Response> {
  const me = await getMe();
  if (!me) return new Response(null, { status: 401 });
  const path = await myPhotoPath(me.id);
  if (!path) return new Response(null, { status: 404 });
  const { data, error } = await createAdminClient().storage.from(PHOTO_BUCKET).download(path);
  if (error || !data) return new Response(null, { status: 404 });
  // private: 내 사진이므로 CDN이 다른 사람에게 나눠 주지 않게
  return new Response(data.stream(), { headers: { 'content-type': 'image/jpeg', 'cache-control': 'private, max-age=31536000, immutable', 'x-content-type-options': 'nosniff' } });
}
