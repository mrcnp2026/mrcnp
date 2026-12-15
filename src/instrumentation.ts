// 서버 쪽 오류를 Sentry로 보낸다 — 설정은 lib/sentry-options
import * as Sentry from '@sentry/nextjs';
import { sentryOptions } from '@/lib/sentry-options';

export function register() {
  Sentry.init(sentryOptions);
}

export const onRequestError: typeof Sentry.captureRequestError = async (error, request, context) => {
  Sentry.captureRequestError(error, request, context);
  // 앱 장부에도 남긴다 — 화면 그리기 · 파일 내려받기는 lib/api의 공통 처리를 거치지 않는다 (운영-15)
  if (process.env.NEXT_RUNTIME === 'nodejs') await (await import('@/lib/report-error')).reportRequestError(error, context);
};
