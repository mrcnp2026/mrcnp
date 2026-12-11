// 브라우저 쪽 오류를 Sentry로 보낸다 — 설정은 lib/sentry-options
import * as Sentry from '@sentry/nextjs';
import { sentryOptions } from '@/lib/sentry-options';

Sentry.init(sentryOptions);
