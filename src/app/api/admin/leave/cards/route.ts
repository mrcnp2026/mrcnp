// 직원 휴가 신청 화면에 카드로 먼저 보일 종류 저장 (2026-12-23 의뢰인). 빈 목록이면 자동(많이 쓴 순서)으로 되돌린다.
// 회사 정보 이력 줄에 함께 남긴다(lib/company.ts — DB 변경 없음). 통합설정 잠금을 연 관리자만.
import { api, ApiError, readJson } from '@/lib/api';
import { requireAdmin } from '@/lib/auth';
import { putCompanyProfile } from '@/lib/company';
import { requireConsole } from '@/lib/console-pin';
import { LEAVE_CARD_MAX } from '@/lib/leave-cards';
import { createAdminClient } from '@/lib/supabase/admin';

export const POST = api('admin.leaveCards', async (req) => {
  await requireConsole();
  const me = await requireAdmin();
  if (!me) throw new ApiError(403, 'forbidden');
  const { codes } = (await readJson(req)) as { codes?: unknown };
  if (!Array.isArray(codes) || codes.length > LEAVE_CARD_MAX || !codes.every((c) => typeof c === 'string')) throw new ApiError(400, 'invalid_input');
  const uniq = [...new Set(codes as string[])];
  if (uniq.length) {
    const { data } = await createAdminClient().from('leave_types').select('code').eq('active', true).in('code', uniq);
    if ((data ?? []).length !== uniq.length) throw new ApiError(400, 'invalid_input');
  }
  await putCompanyProfile({ leaveCards: uniq }, me.id);
  return { ok: true };
});
