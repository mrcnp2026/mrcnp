// 매일 09시 10분(한국) — 팀장 · 사업부장이 하루(24시간) 넘게 확인하지 않은 요청을 바로 위 단계에게 폰 알림 (권한-14, 2026-12-06 의뢰인 — 권한-13을 바꿈).
// vercel.json: 10 0 * * * (UTC 0시 10분 = 한국 9시 10분). 같은 요청은 한 번만. 판단 · 보내기는 lib/first-approval.ts notifyFirstDelays.
import { cron } from '@/lib/cron';
import { notifyFirstDelays } from '@/lib/first-approval';

export const maxDuration = 300; // 직원 · 기록이 늘어도 시간 제한에 조용히 끊기지 않게 (2026-11-04, Fluid는 실제 계산 시간만 과금)
export const dynamic = 'force-dynamic';

export const GET = cron('first-approval-delay', async () => ({ sent: await notifyFirstDelays() }));
