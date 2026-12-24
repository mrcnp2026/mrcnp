// 앱 버전 — 폰에 켜 둔 옛 화면을 앱을 다시 열 때 새 버전으로 바꾼다 (2026-12-24 의뢰인). 쓰는 곳: components/Alerts.tsx · api/me/alerts
/** 만들 때 새긴 커밋 번호(next.config env). 화면 쪽은 화면을 받은 때의 값, 서버 쪽은 지금 배포된 값이다. 내 컴퓨터 개발 서버는 빈 값 */
export const APP_VERSION = process.env.NEXT_PUBLIC_APP_VERSION ?? '';
export const VERSION_HEADER = 'x-app-version';
/** 이만큼 떠나 있다가 돌아왔을 때만 — 사진 고르기 · 지문 창처럼 잠깐 나갔다 온 것은 건드리지 않는다. 숫자 다시 세는 간격과 같다 */
export const AWAY_MS = 180_000;

/** 새로고침할까. busy = 적던 것 · 열린 창이 있다, tried = 이미 새로고침해 본 버전 */
export function needsRefresh(x: { mine: string; server: string; awayMs: number; busy: boolean; tried: string | null }): boolean {
  return !!x.mine && !!x.server && x.mine !== x.server && x.awayMs >= AWAY_MS && !x.busy && x.tried !== x.server;
}
