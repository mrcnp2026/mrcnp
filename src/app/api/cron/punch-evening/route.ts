// 출퇴근 폰 알림 — 밤 한 번 더 (Vercel 무료 요금제는 정기 작업 하나가 하루 한 번이라, 퇴근 미기록 알림을 위해 밤 21시대에 같은 일을 한 번 더 부른다, 2026-10-16).
// 하는 일은 /api/cron/absent-watch와 같다. Pro로 바꾸면 absent-watch를 10분마다로 바꾸고 이것은 vercel.json에서 뺀다.
import { cron } from '@/lib/cron';
import { punchWatch } from '@/lib/punch-watch';

export const maxDuration = 300; // 직원 · 기록이 늘어도 시간 제한에 조용히 끊기지 않게 (2026-11-04, Fluid는 실제 계산 시간만 과금)
export const dynamic = 'force-dynamic';

export const GET = cron('punch-evening', punchWatch);
