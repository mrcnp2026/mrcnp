// 오류 기록 (② 7-16) — 서버 API 공통 처리(src/lib/api.ts)가 부른다. 화면은 ②-5(서비스 상태).
// ★ detail에는 "넣어도 되는 칸" 목록만 (B-40): 오류 종류 이름·HTTP 상태·DB 오류 코드·걸린 시간·앱 버전.
//   요청 본문·헤더(IP)·환경변수·이름·사번·외부 서비스 원문은 넣지 않는다. 빼야 할 것 목록이 아니라 넣을 것 목록이다.
// ★ 같은 오류는 한 줄로 묶는다 (B-41): 코드 + 경로 + 1시간 단위. DB 함수 log_app_error가 한 번에 처리한다.
import 'server-only';
import { ERROR_CATALOG, type ErrorCode } from '@/config/error-catalog';
import { OFFICE } from '@/config/office';
import { createAdminClient } from '@/lib/supabase/admin';

export type SafeDetail = {
  errorName?: string; // Error, TypeError 등 — 메시지 원문이 아니라 종류 이름만
  httpStatus?: number;
  dbCode?: string; // PostgREST/Postgres 오류 코드 (예: 23505). DB가 코드를 안 줬으면 'unknown'
  fn?: string; // 실패한 곳의 이름 — 코드에 미리 적어 둔 고정 이름(예: saveItem)이라 개인정보가 없다
  ms?: number;
  requestId?: string;
  digest?: string; // 화면 오류의 문의번호(Next가 붙인 숫자) — 직원이 보는 번호와 같다
};

/** 허용 칸만 골라 담는다 — 모르는 칸이 들어와도 버린다 */
export function safeDetail(d: SafeDetail): Record<string, string | number> {
  const out: Record<string, string | number> = { appVersion: OFFICE.calcVersion };
  if (d.errorName && /^[A-Za-z]{1,40}$/.test(d.errorName)) out.errorName = d.errorName;
  if (typeof d.httpStatus === 'number') out.httpStatus = d.httpStatus;
  if (d.dbCode && /^([A-Z0-9]{2,10}|unknown)$/.test(d.dbCode)) out.dbCode = d.dbCode;
  if (d.fn && /^[A-Za-z][A-Za-z0-9_.]{0,39}$/.test(d.fn)) out.fn = d.fn;
  if (typeof d.ms === 'number') out.ms = Math.round(d.ms);
  if (d.requestId && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(d.requestId)) out.requestId = d.requestId;
  if (d.digest && /^\d{4,20}$/.test(d.digest)) out.digest = d.digest;
  return out;
}

/** 던져진 오류에서 남겨도 되는 것만 — 「함수이름: DB코드」 꼴이면 함수 이름과 코드 (2026-10-27 의뢰인: 오류만 보고 고칠 수 있게) */
export function errorDetail(e: unknown): SafeDetail {
  if (e === undefined) return {};
  const msg = String((e as Error)?.message ?? '');
  const m = /^([A-Za-z][A-Za-z0-9_.]{0,39}):\s*([A-Za-z0-9]{2,10})$/.exec(msg);
  const dbCode = m ? (m[2] === 'unknown' || /^[A-Z0-9]{2,10}$/.test(m[2]) ? m[2] : undefined) : /:\s*([A-Z0-9]{2,10})$/.exec(msg)?.[1];
  return { errorName: (e as Error)?.name, dbCode, fn: m?.[1] };
}

/** 같은 오류 묶음 키: 코드 + 경로 + 1시간 단위 시각 (UTC 시) */
export function dedupKey(code: string, route: string, at: Date): string {
  return `${code}|${route}|${at.toISOString().slice(0, 13)}`;
}

export async function logError(e: { code: ErrorCode; route: string; employeeId?: string | null; detail?: SafeDetail }): Promise<void> {
  try {
    const { error } = await createAdminClient().rpc('log_app_error', {
      p_code: e.code,
      p_severity: ERROR_CATALOG[e.code].severity,
      p_route: e.route,
      p_dedup: dedupKey(e.code, e.route, new Date()),
      p_employee: e.employeeId ?? null,
      p_detail: safeDetail(e.detail ?? {}),
    });
    if (error) throw new Error(error.code);
  } catch (err) {
    // ★ B-42: 오류를 적다가 난 오류가 원래 요청(출근 등)을 막으면 안 된다 — 여기서만 삼키고 서버 로그에만 남긴다.
    console.error(JSON.stringify({ route: 'error-log', code: 'ERROR_LOG_FAILED', reason: String((err as Error)?.message ?? err).slice(0, 40) }));
  }
}
