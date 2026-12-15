// 바깥 감시용 — 백업이 이틀 안에 있으면 200, 멈췄거나 확인하지 못하면 503 (운영-15). 매일 백업은 Vercel 정기 작업이라 정기 작업이 통째로 멈춘 것도 여기서 드러난다.
// 로그인 없이 열리므로 날짜 · 개수 · 이유는 돌려주지 않는다. 하루 한 번 .github/workflows/uptime.yml이 부른다.
import { backupAge } from '@/lib/backup/run';

export const dynamic = 'force-dynamic';
export const maxDuration = 15;

export async function GET(): Promise<Response> {
  const ok = await backupAge().then((a) => !a.stale, () => false);
  return Response.json({ ok }, { status: ok ? 200 : 503, headers: { 'Cache-Control': 'no-store' } });
}
