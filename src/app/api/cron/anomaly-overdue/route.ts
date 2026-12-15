// 매일 09시 5분(한국) — 처리 기한이 지난 이상 기록을 담당자에게 폰 알림 (2026-10-19 의뢰인) + 외국인 체류 기간 알림 (2026-10-20, lib/stay-alerts.ts) + 퇴직금 지급 기한 알림 (2026-12-09, lib/retirement-alerts.ts). 판단 · 보내기는 lib/anomaly-tasks.ts notifyOverdueAnomalies.
// vercel.json: 5 0 * * * (UTC 0시 5분 = 한국 9시 5분). 같은 건(직원 · 날짜 · 기한)은 한 번만.
import { cron } from '@/lib/cron';
import { notifyOverdueAnomalies } from '@/lib/anomaly-tasks';
import { notifyRetirementPay } from '@/lib/retirement-alerts';
import { notifyStayEnding } from '@/lib/stay-alerts';

export const maxDuration = 300; // 직원 · 기록이 늘어도 시간 제한에 조용히 끊기지 않게 (2026-11-04, Fluid는 실제 계산 시간만 과금)
export const dynamic = 'force-dynamic';

// 외국인 직원 체류 기간 · 퇴직금 알림도 같은 시각에 (묶음 31) — 한쪽이 실패해도 다른 쪽은 돈다
export const GET = cron('anomaly-overdue', async (part) => {
  const [anomaly, stay, retirePay] = await Promise.all([
    part('anomaly', notifyOverdueAnomalies),
    part('stay', () => notifyStayEnding()),
    part('retirePay', () => notifyRetirementPay()),
  ]);
  return { anomaly, stay, retirePay };
});
