// 오류가 났을 때 할 일을 한 곳에서 (운영-15, 2026-12-15): 앱 오류 장부(app_errors) + 시스템관리자 폰 알림 + Sentry.
// ★ 어느 하나가 실패해도 던지지 않는다 (B-42) — 오류를 알리다가 출근 · 정기 작업이 막히면 안 된다.
import 'server-only';
import * as Sentry from '@sentry/nextjs';
import { after } from 'next/server';
import { ERROR_CATALOG, codeForRequest, type ErrorCode } from '@/config/error-catalog';
import { errorDetail, logError, type SafeDetail } from '@/lib/error-log';
import { createAdminClient } from '@/lib/supabase/admin';
import { SYSTEM_ADMIN_NO } from '@/lib/system-admin';
import { toKstDate } from '@/lib/time';
import ko from '../../messages/ko.json';

type Report = { code: ErrorCode; route: string; error?: unknown; detail?: SafeDetail };

/** 같은 알림 묶음 — 출퇴근 저장 실패는 1시간에 한 번, 나머지는 같은 오류 하루(한국)에 한 번 */
export function alertKey(code: ErrorCode, route: string, now: Date): string {
  return `ops:${code}:${route}:${code === 'PUNCH_SAVE_FAILED' ? now.toISOString().slice(0, 13) : toKstDate(now)}`;
}

/** 시스템관리자 폰으로. 이름 · 사번은 넣지 않는다. 관리자 알림 규칙(알림-9, 기본 끔)을 거치지 않고 바로 보낸다 */
async function alertOps(code: ErrorCode, route: string): Promise<void> {
  if (ERROR_CATALOG[code].severity !== 'error') return;
  const { firstTime, pushConfigured, sendPush } = await import('@/lib/push'); // api.ts와 서로 부르지 않게 쓸 때 읽는다
  if (!pushConfigured() || !(await firstTime(alertKey(code, route, new Date())))) return;
  const { data } = await createAdminClient().from('profiles').select('id').eq('employee_no', SYSTEM_ADMIN_NO).maybeSingle();
  if (!data) return;
  const m = ko.admin.ops;
  // tag가 같으면 폰에서 앞 알림을 덮는다 — 여러 곳이 한꺼번에 실패해도 줄줄이 쌓이지 않는다
  await sendPush([data.id as string], { title: m.err[code].name, body: m.alertBody.replace('{route}', route), url: '/admin/ops', tag: `ops-${code}` });
}

async function toSentry(r: Report): Promise<void> {
  if (!process.env.NEXT_PUBLIC_SENTRY_DSN) return;
  Sentry.withScope((scope) => {
    scope.setTags({ code: r.code, route: r.route, requestId: r.detail?.requestId, fn: r.detail?.fn });
    Sentry.captureException(r.error ?? new Error(r.code));
  });
  await Sentry.flush(2000);
}

const quiet = (e: unknown) => console.error(JSON.stringify({ route: 'report-error', code: 'ALERT_FAILED', reason: String((e as Error)?.name ?? 'unknown').slice(0, 40) }));

export async function reportError(r: Report): Promise<void> {
  await Promise.all([
    logError({ code: r.code, route: r.route, detail: { ...errorDetail(r.error), ...r.detail } }),
    alertOps(r.code, r.route).catch(quiet),
    toSentry(r).catch(quiet),
  ]);
}

/** 응답을 먼저 돌려주고 나서 알린다 */
export function reportLater(r: Report): void {
  try {
    after(() => reportError(r));
  } catch {
    void reportError(r); // 요청 밖(시험 등)
  }
}

/** 공통 처리(api · cron)를 거치지 않고 터진 것 — 화면 그리기 · 파일 내려받기. instrumentation이 부른다(Sentry는 거기서 이미 보냈다) */
export async function reportRequestError(error: unknown, ctx: { routePath: string; routeType: string }): Promise<void> {
  const code = codeForRequest(ctx.routePath, ctx.routeType);
  const digest = (error as { digest?: unknown } | null)?.digest;
  await Promise.all([
    logError({ code, route: ctx.routePath, detail: { ...errorDetail(error), digest: typeof digest === 'string' ? digest : undefined } }),
    alertOps(code, ctx.routePath).catch(quiet),
  ]);
}
