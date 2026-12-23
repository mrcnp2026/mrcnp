// 직원 휴가 신청 화면에 카드로 먼저 보일 휴가 종류 (2026-12-23 의뢰인: 드롭다운 대신 카드, 몇 개 · 어떤 것을 보일지는 관리자 설정).
// 관리자가 고른 것(회사 정보 leaveCards — DB 변경 없음)이 있으면 그것, 없으면 지난 1년 회사 전체에서 많이 신청한 순서로 6개.
import 'server-only';
import { companyProfile } from '@/lib/company';
import { createAdminClient } from '@/lib/supabase/admin';

export const LEAVE_CARD_COUNT = 6; // 폰 2열 × 3줄 — 한 화면에 들어가는 수
export const LEAVE_CARD_MAX = 12;

/** 많이 쓴 순서 → 같으면 원래 순서(codes 순서 = 종류 정렬 순서). 순수 함수 — 시험용 */
export function pickByUsage(codes: string[], used: string[], n = LEAVE_CARD_COUNT): string[] {
  const count = new Map<string, number>();
  for (const c of used) count.set(c, (count.get(c) ?? 0) + 1);
  return [...codes].sort((a, b) => (count.get(b) ?? 0) - (count.get(a) ?? 0) || codes.indexOf(a) - codes.indexOf(b)).slice(0, n);
}

/** codes: 이 직원이 고를 수 있는 종류(정렬 순서대로) */
export async function featuredLeaveCodes(codes: string[], today: string): Promise<string[]> {
  const picked = (await companyProfile()).leaveCards;
  if (picked?.length) return picked.filter((c) => codes.includes(c));
  const from = `${Number(today.slice(0, 4)) - 1}${today.slice(4)}`;
  const { data } = await createAdminClient().from('leave_requests').select('type_code').in('status', ['approved', 'pending']).gte('start_date', from).limit(5000);
  return pickByUsage(codes, (data ?? []).map((r) => r.type_code as string));
}
