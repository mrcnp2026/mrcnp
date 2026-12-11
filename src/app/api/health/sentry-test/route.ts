// 임시 — Sentry 연결 시험용(로그인 검사 밖 주소). 확인 뒤 지운다
export function GET() {
  throw new Error(`Sentry test error ${Date.now()}`);
}
export const dynamic = 'force-dynamic'; // 빌드 때 미리 만들지 않고 부를 때마다 실행
