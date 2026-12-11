// 외부교육 수료증 파일 (개발-70) — POST: 올리기(관리자, id · file) · GET ?id=: 보기(관리자). 비공개 저장소에서 서버가 내려 준다.
import { api, ApiError } from '@/lib/api';
import { getMe, requireAdmin } from '@/lib/auth';
import { deny } from '@/lib/csv-response';
import { externalFile, setExternalFile } from '@/lib/training-data';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const POST = api('admin.training.externalFile', async (req) => {
  const me = await requireAdmin();
  if (!me) throw new ApiError(403, 'forbidden');
  const form = await req.formData().catch(() => null);
  const id = form?.get('id');
  const file = form?.get('file');
  if (typeof id !== 'string' || !UUID.test(id) || !(file instanceof File)) throw new ApiError(400, 'invalid_input');
  await setExternalFile({ id, file, me });
  return { ok: true };
});

export async function GET(req: Request): Promise<Response> {
  const me = await getMe();
  const id = new URL(req.url).searchParams.get('id');
  if (!me || me.role !== 'admin' || !id || !UUID.test(id)) return deny(403, 'forbidden');
  const f = await externalFile(id);
  if (!f) return deny(404, 'not_found');
  return new Response(f.body, { headers: { 'content-type': f.mime, 'cache-control': 'private, max-age=300' } });
}
