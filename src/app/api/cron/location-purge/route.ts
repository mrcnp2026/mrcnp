// 매일 새벽 4시(한국) — 1년 지난 위치(출퇴근 GPS · 외근/출퇴근/정정 요청 위치 · 그 변경 기록 속 위치)를 비운다 (2026-12-02 의뢰인, 운영-13 ②).
// vercel.json: 0 19 * * * (UTC 19시 = 한국 4시). 기록은 지우지 않고 위치 칸만 비운다 — 판단 · 기준(DB 시각 - 1년)은 DB 함수 purge_old_locations(0095)가 한다.
import { timingSafeEqual } from 'node:crypto';
import { createAdminClient } from '@/lib/supabase/admin';

export const maxDuration = 300; // 직원 · 기록이 늘어도 시간 제한에 조용히 끊기지 않게 (2026-11-04, Fluid는 실제 계산 시간만 과금)
export const dynamic = 'force-dynamic';

export async function GET(req: Request): Promise<Response> {
  const secret = process.env.CRON_SECRET;
  if (!secret) return Response.json({ error: 'cron_not_configured' }, { status: 503 });
  const got = Buffer.from(req.headers.get('authorization') ?? '');
  const want = Buffer.from(`Bearer ${secret}`);
  if (got.length !== want.length || !timingSafeEqual(got, want)) return Response.json({ error: 'forbidden' }, { status: 403 });
  const { data, error } = await createAdminClient().rpc('purge_old_locations');
  if (error) {
    console.error(JSON.stringify({ route: 'cron.location-purge', code: error.code, detail: error.message.slice(0, 200) }));
    return Response.json({ error: 'generic' }, { status: 500 });
  }
  return Response.json({ purged: data });
}
