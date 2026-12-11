// 서버 쪽 오류를 Sentry로 보낸다 — 설정은 lib/sentry-options
import * as Sentry from '@sentry/nextjs';
import { sentryOptions } from '@/lib/sentry-options';

export function register() {
  Sentry.init(sentryOptions);
}

export const onRequestError = Sentry.captureRequestError;
