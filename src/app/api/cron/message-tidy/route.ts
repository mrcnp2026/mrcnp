// 매일 09시 20분(한국) — 7일 지난 요청 처리 결과 글(「○○가 승인되었습니다」)을 전달함에서 숨긴다 (2026-11-03 의뢰인). 지우지 않는다(0085).
// vercel.json: 20 0 * * * (UTC 0시 20분 = 한국 9시 20분). 판단은 lib/work-messages.ts hideOldDecisionMessages.
import { cron } from '@/lib/cron';
import { hideOldDecisionMessages } from '@/lib/work-messages';

export const maxDuration = 300; // 직원 · 기록이 늘어도 시간 제한에 조용히 끊기지 않게 (2026-11-04, Fluid는 실제 계산 시간만 과금)
export const dynamic = 'force-dynamic';

export const GET = cron('message-tidy', async () => ({ hidden: await hideOldDecisionMessages() }));
