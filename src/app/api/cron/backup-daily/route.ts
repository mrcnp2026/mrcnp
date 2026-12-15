// 매일 새벽 2시(한국) 자동 백업 (vercel.json의 crons, 2026-10-25 의뢰인). 다른 크론과 같은 방식으로 CRON_SECRET이 맞아야 돈다.
import { cron } from '@/lib/cron';
import { runBackup } from '@/lib/backup/run';

export const maxDuration = 300;
export const dynamic = 'force-dynamic';

export const GET = cron('backup-daily', async () => {
  const r = await runBackup(); // 설정이 없어도 여기서 던져 실패로 기록된다
  console.log(JSON.stringify({ route: 'cron.backup-daily', ...r }));
  return { ok: true, ...r };
});
