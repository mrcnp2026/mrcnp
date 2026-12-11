// 조직 개편 저장 (개발-70) — { effectiveOn, memo } : 지금 조직 모양(부서 · 상위 · 유형 · 부서장 · 인원)을 그 날짜 판으로 남긴다. 관리자만.
import { api, ApiError, readJson } from '@/lib/api';
import { requireAdmin } from '@/lib/auth';
import { currentNodes, saveRevision } from '@/lib/org-data';
import { toKstDate } from '@/lib/time';

export const POST = api('admin.org.revision', async (req) => {
  const me = await requireAdmin();
  if (!me) throw new ApiError(403, 'forbidden');
  const b = await readJson(req);
  const on = typeof b.effectiveOn === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(b.effectiveOn) && !Number.isNaN(Date.parse(b.effectiveOn)) ? b.effectiveOn : null;
  const memo = b.memo === undefined || b.memo === null || b.memo === '' ? null : typeof b.memo === 'string' && b.memo.trim().length <= 200 ? b.memo.trim() : undefined;
  if (!on || memo === undefined) throw new ApiError(400, 'invalid_input');
  try {
    return { id: await saveRevision({ effectiveOn: on, memo, me }, await currentNodes(toKstDate(new Date()))) };
  } catch (e) {
    if ((e as { code?: string }).code === '23505') throw new ApiError(409, 'duplicate_revision');
    throw e;
  }
});
