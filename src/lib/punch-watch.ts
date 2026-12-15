// 출퇴근 폰 알림 정기 작업의 내용 — 아침 · 10시대 · 밤 세 번 같은 일을 한다(absent-watch · absent-late · punch-evening).
// 하나가 실패해도 나머지는 돈다 (운영-15) — 계약 알림 때문에 미출근 알림이 막히지 않게.
import 'server-only';
import type { Part } from '@/lib/cron';
import { notifyContractRenewal, notifyPunchAlerts, notifyStartedNotices, notifyWeekLimit } from '@/lib/push-events';

export async function punchWatch(part: Part): Promise<unknown> {
  await part('notices', () => notifyStartedNotices()); // 앞날로 잡아 둔 공지의 폰 알림 (2026-10-21)
  await part('contract', () => notifyContractRenewal()); // 근로계약 만료 30일 전 · 만료 — 최고관리자에게 (2026-11-04 의뢰인)
  await part('week52', () => notifyWeekLimit()); // 정정 · 승인으로 늘어난 주 합계도 본다 — 주 52시간 「주의」 · 초과 (2026-11-02, 급여-21)
  return notifyPunchAlerts();
}
