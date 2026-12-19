// 직원 사진 저장 (개발-70 · 개발-71) — 관리자(직원 화면)와 직원 본인(내 정보)이 같이 쓴다. 비공개 저장소 staff-photos.
// form: file(사진) 올리기 · remove=1 지우기. 받은 사진은 400×400 JPEG로 줄여 저장한다(위치 정보 등 사진 속 정보는 이때 빠진다). 옛 사진 파일은 지운다.
import { randomUUID } from 'node:crypto';
import sharp from 'sharp';
import { ApiError } from '@/lib/api';
import { sniffEvidence } from '@/lib/leave-evidence';
import { createAdminClient } from '@/lib/supabase/admin';

export const PHOTO_BUCKET = 'staff-photos';

/** 사진 파일 검사 · 400×400 JPEG로 줄여 {id}/… 에 올리고 경로를 돌려준다 — 직원 사진 · 가입 신청 사진(signup.ts)이 같이 쓴다 */
export async function uploadPhoto(id: string, file: unknown): Promise<string> {
  if (!(file instanceof File)) throw new ApiError(400, 'invalid_input');
  if (file.size === 0 || file.size > 10 * 1024 * 1024) throw new ApiError(400, 'evidence_too_big');
  const buf = new Uint8Array(await file.arrayBuffer());
  const mime = sniffEvidence(buf);
  if (mime !== 'image/jpeg' && mime !== 'image/png') throw new ApiError(400, 'photo_type'); // HEIC는 sharp가 못 읽는다
  const jpg = await sharp(buf).rotate().resize(400, 400, { fit: 'cover' }).jpeg({ quality: 82 }).toBuffer().catch(() => null);
  if (!jpg) throw new ApiError(400, 'photo_type');
  const path = `${id}/${randomUUID()}.jpg`;
  const up = await createAdminClient().storage.from(PHOTO_BUCKET).upload(path, jpg, { contentType: 'image/jpeg', upsert: false });
  if (up.error) throw new Error(`photo.upload: ${up.error.message}`);
  return path;
}

export async function saveStaffPhoto(employeeId: string, form: FormData | null, by: string): Promise<void> {
  const db = createAdminClient();
  const { data: cur } = await db.from('staff_details').select('photo_path').eq('id', employeeId).maybeSingle();
  let path: string | null = null;
  if (form?.get('remove') !== '1') path = await uploadPhoto(employeeId, form?.get('file'));
  const { error } = await db.from('staff_details').upsert({ id: employeeId, photo_path: path, updated_by: by, updated_at: new Date().toISOString() });
  if (error) {
    if (path) await db.storage.from(PHOTO_BUCKET).remove([path]);
    throw new Error(`photo.row: ${error.code}`);
  }
  if (cur?.photo_path) await db.storage.from(PHOTO_BUCKET).remove([cur.photo_path as string]);
}
