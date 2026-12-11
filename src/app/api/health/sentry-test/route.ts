// 임시 — Sentry 연결 시험용(로그인 검사 밖 주소). 확인 뒤 지운다
export function GET() {
  throw new Error(`Sentry test error ${Date.now()}`);
}
