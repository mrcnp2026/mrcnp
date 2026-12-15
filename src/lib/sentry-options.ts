// 오류 알림(Sentry) 공통 설정 — 오류만 보낸다(성능 추적 · 화면 녹화 끔, 2026-12-12 의뢰인 「오류만」).
// 직원 개인정보가 나가지 않게 사람 · 요청 내용 · 쿠키 · 주소 뒤 값 · DB 값 · 변수 값 수집을 모두 끈다.
// 주소(DSN)가 없으면(내 PC 기본) 아무것도 보내지 않는다.
import { scrubEvent } from './sentry-scrub';

export const sentryOptions = {
  dsn: process.env.NEXT_PUBLIC_SENTRY_DSN,
  environment: process.env.NEXT_PUBLIC_VERCEL_ENV ?? 'local', // production = 운영, preview = 개발 사이트
  beforeSend: scrubEvent, // 오류 문장 속 값 가리기 (운영-15)
  dataCollection: {
    userInfo: false,
    cookies: false,
    httpHeaders: false,
    httpBodies: [],
    urlQueryParams: false,
    databaseQueryData: false,
    stackFrameVariables: false,
  },
};
