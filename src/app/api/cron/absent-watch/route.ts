// 출퇴근 폰 알림 — 직원 본인 미출근 · 미퇴근 · 어제 빠진 기록, 관리자 미출근 · 어제 미기록 묶음 (판정 lib/punch-alerts.ts, 보내기 lib/push-events.ts notifyPunchAlerts).
// vercel.json의 crons — Vercel 무료 요금제는 하루 한 번씩만 돼서 지금은 아침 09시대 · 밤 21시대(한국 시간) 두 번. Pro로 바꾸면 10분마다(*/10 * * * *) 하나로 바꾼다(2026-10-16).
// 같은 알림은 한 번만. 연습 모드에서는 보내지 않는다.
import { cron } from '@/lib/cron';
import { punchWatch } from '@/lib/punch-watch';

export const maxDuration = 300; // 직원 · 기록이 늘어도 시간 제한에 조용히 끊기지 않게 (2026-11-04, Fluid는 실제 계산 시간만 과금)
export const dynamic = 'force-dynamic';

export const GET = cron('absent-watch', punchWatch);
