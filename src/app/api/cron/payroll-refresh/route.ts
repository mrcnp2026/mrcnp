// 공식자료 정기 수집 (매월 1일 · 16일, vercel.json의 crons) — 「지금 업데이트」와 같은 길을 쓴다 (PRD v1.3 31장).
// 사람의 로그인 대신 서버 전용 비밀값(CRON_SECRET)으로만 불린다. 비밀값이 없으면 돌지 않는다 — 밖에서 아무나 부를 수 없게.
// 정기 실행도 「검토 대기」 후보까지만 만든다. 승인 · 반영은 하지 않는다.
import { cron } from '@/lib/cron';
import { runCollector } from '@/lib/payroll/collector/run';
import { notifyReferenceRun } from '@/lib/push-events';

export const maxDuration = 300; // 직원 · 기록이 늘어도 시간 제한에 조용히 끊기지 않게 (2026-11-04, Fluid는 실제 계산 시간만 과금)
export const dynamic = 'force-dynamic';

export const GET = cron('payroll-refresh', async () => {
  const r = await runCollector(null, 'scheduled');
  await notifyReferenceRun(r.runId, r.results); // 못 받은 곳 · 새 후보가 있으면 관리자에게
  return { runId: r.runId, status: r.status, failed: r.results.filter((x) => !x.ok).map((x) => x.source) };
});
