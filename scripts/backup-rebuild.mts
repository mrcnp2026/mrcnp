// 비상용: 빈 DB에 백업을 통째로 되살린다 — 앱이나 DB가 사라져 화면의 「되돌리기」를 쓸 수 없을 때 (2026-12-16)
//   npx tsx scripts/backup-rebuild.mts <받은 파일.jsonl.gz.enc>            파일이 열리는지 · 무엇이 들었는지만 본다
//   npx tsx scripts/backup-rebuild.mts <받은 파일.jsonl.gz.enc> --apply    RESTORE_DB_URL의 빈 DB에 표를 만들고 전부 넣는다
// 값: BACKUP_PASSWORD(백업 비밀번호) · RESTORE_DB_URL(새로 만든 빈 Supabase 프로젝트의 Session pooler 주소) — .env.restore 파일이나 환경 변수로. 화면에 찍지 않는다.
// 이미 표나 계정이 있는 DB면 멈춘다. 사진 · 증빙 파일은 백업에 없다(저장공간은 따로 옮긴다).
import { config } from 'dotenv';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import pg from 'pg';
import { decryptFile } from '../src/lib/backup/crypto.ts';
import { checkLogical } from '../src/lib/backup/logical.ts';
import { rebuild } from '../src/lib/backup/rebuild.ts';

const root = path.join(import.meta.dirname, '..');
config({ path: path.join(root, '.env.restore'), quiet: true });
const [src, flag] = process.argv.slice(2);
const { BACKUP_PASSWORD, RESTORE_DB_URL } = process.env;
if (!src?.endsWith('.jsonl.gz.enc')) throw new Error('백업 파일(.jsonl.gz.enc) 경로를 적어 주세요');
if (!BACKUP_PASSWORD) throw new Error('BACKUP_PASSWORD(백업 비밀번호)가 없습니다');
const dir = mkdtempSync(path.join(tmpdir(), 'rebuild-'));
try {
  const file = path.join(dir, 'a.jsonl.gz');
  await decryptFile(src, file, BACKUP_PASSWORD).catch(() => { throw new Error('파일을 열지 못했습니다 — 비밀번호가 다르거나 파일이 깨졌습니다'); });
  const ok = await checkLogical(file);
  if (!ok.ok) throw new Error(`백업 파일이 온전하지 않습니다: ${ok.reason}`);
  console.log(`열림: ${ok.manifest!.createdAt} · ${ok.manifest!.source} · 표 ${ok.manifest!.tables.length}개 · ${ok.manifest!.tables.reduce((a, x) => a + x.n, 0)}행`);
  if (flag !== '--apply') {
    console.log('확인만 했습니다. 넣으려면 --apply를 붙이세요.');
  } else {
    if (!RESTORE_DB_URL) throw new Error('RESTORE_DB_URL(새 빈 DB 주소)이 없습니다');
    const c = new pg.Client({ connectionString: RESTORE_DB_URL, ssl: { rejectUnauthorized: false } });
    await c.connect();
    try {
      const r = await rebuild(c, file, path.join(root, 'supabase', 'migrations'));
      console.log(`되살림: 표 파일 ${r.migrations}개 적용 · 표 ${r.tables}개 · ${r.rows}행`);
      console.log(r.diff.length ? `⚠ 백업과 다른 표: ${JSON.stringify(r.diff)}` : '백업과 한 줄씩 견줌: 모두 같음');
      console.log(r.orphans.length ? `⚠ 이어짐이 끊긴 자료: ${JSON.stringify(r.orphans)}` : '이어짐 검사: 문제 없음');
      if (r.diff.length || r.orphans.length) process.exitCode = 1;
    } finally {
      await c.end();
    }
  }
} finally {
  rmSync(dir, { recursive: true, force: true }); // 푼 파일에는 개인정보가 있다
}
