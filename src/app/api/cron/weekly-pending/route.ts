// 매주 월요일 09시(한국) — 처리하지 않은 요청이 남아 있으면 승인할 관리자에게 한 번 더 폰 알림 (2026-10-19 의뢰인). 판단 · 보내기는 lib/push-events.ts notifyWeeklyPending.
// vercel.json: 0 0 * * 1 (UTC 월요일 0시 = 한국 9시). 같은 알림은 그날 한 번만.
import { cron } from '@/lib/cron';
import { notifyWeeklyPending } from '@/lib/push-events';

export const maxDuration = 300; // 직원 · 기록이 늘어도 시간 제한에 조용히 끊기지 않게 (2026-11-04, Fluid는 실제 계산 시간만 과금)
export const dynamic = 'force-dynamic';

export const GET = cron('weekly-pending', () => notifyWeeklyPending());
