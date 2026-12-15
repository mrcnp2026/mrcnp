// 백업 감시 (매일 아침 9시, vercel.json의 crons) — 매일 백업이 돌지 않은 경우를 잡는다 (2026-10-25: 보관소가 GitHub에서 다른 프로젝트의 저장공간으로 바뀜).
// 마지막 백업이 2일보다 오래됐으면 문제로 본다. 메일 계정이 설정돼 있으면 최고관리자(BACKUP_ALERT_EMAIL)에게 보내고, 아니면 서버 기록에 남긴다
// (통합설정 › 데이터베이스 백업 화면에도 빨간 안내가 뜬다). 고쳐질 때까지 매일 확인한다.
import { cron } from '@/lib/cron';
import { reportError } from '@/lib/report-error';
import { backupAge } from '@/lib/backup/run';
import { sendBackupMail, mailConfigured, kstDate } from '@/lib/backup/mail';

export const maxDuration = 300; // 직원 · 기록이 늘어도 시간 제한에 조용히 끊기지 않게 (2026-11-04, Fluid는 실제 계산 시간만 과금)
export const dynamic = 'force-dynamic';

export const GET = cron('backup-watch', async (part) => {
  let last: string | null = null;
  let problem: string | null = null;
  try {
    const age = await backupAge();
    last = age.date;
    if (age.days === null) problem = '보관소에 백업이 하나도 없습니다.';
    else if (age.stale) problem = `마지막 백업이 ${age.days}일 전(${last})입니다. 매일 새벽에 돌아야 합니다.`;
  } catch {
    problem = '백업 보관소를 확인하지 못했습니다.';
  }
  if (!problem) return { ok: true, last };
  console.error(JSON.stringify({ route: 'cron.backup-watch', code: 'stale', detail: problem }));
  await reportError({ code: 'CRON_FAILED', route: 'cron.backup-watch', error: new Error('backup_stale') }); // 메일 설정이 없어도 장부 · 폰으로 안다 (운영-15)
  if (!mailConfigured()) return { ok: false, last, alerted: false };
  const text = problem;
  await part('mail', () => sendBackupMail(`⚠ 백업이 멈춘 것 같습니다 (${kstDate()})`, [
    text,
    '',
    '지금 서비스는 그대로 돌아가고 있습니다. 통합설정 › 데이터 보관 › 데이터베이스 백업에서 [지금 백업]을 눌러 직접 받을 수 있습니다.',
    '고쳐질 때까지 이 메일은 매일 아침 옵니다.',
  ]));
  return { ok: false, last, alerted: true };
});
