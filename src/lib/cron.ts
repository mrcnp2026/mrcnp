// 정기 작업(Vercel crons) 공통 — 비밀값 확인 · 실패 기록을 한 곳에서 (운영-15, 2026-12-15. 그 전에는 14개 파일에 복사돼 있었고 실패가 서버 로그에만 남았다).
// part()로 감싼 일은 실패해도 나머지가 돌고, 실패는 똑같이 기록 · 알림된다.
import 'server-only';
import { timingSafeEqual } from 'node:crypto';
import { reportError } from '@/lib/report-error';

export type Part = <T>(name: string, run: () => Promise<T>) => Promise<T | { error: 'failed' }>;

export function cron(name: string, job: (part: Part) => Promise<unknown>) {
  const route = `cron.${name}`;
  const failed = async (error: unknown, fn?: string) => {
    console.error(JSON.stringify({ route, code: fn ?? 'unhandled', detail: String((error as Error)?.message ?? error).slice(0, 300) }));
    await reportError({ code: 'CRON_FAILED', route: fn ? `${route}.${fn}` : route, error });
  };
  const part: Part = async (fn, run) => {
    try {
      return await run();
    } catch (e) {
      await failed(e, fn);
      return { error: 'failed' };
    }
  };
  return async (req: Request): Promise<Response> => {
    const secret = process.env.CRON_SECRET;
    if (!secret) return Response.json({ error: 'cron_not_configured' }, { status: 503 });
    const got = Buffer.from(req.headers.get('authorization') ?? '');
    const want = Buffer.from(`Bearer ${secret}`);
    if (got.length !== want.length || !timingSafeEqual(got, want)) return Response.json({ error: 'forbidden' }, { status: 403 });
    try {
      return Response.json((await job(part)) ?? { ok: true });
    } catch (e) {
      await failed(e);
      return Response.json({ error: 'generic' }, { status: 500 });
    }
  };
}
