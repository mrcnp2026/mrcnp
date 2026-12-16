// 앱 · DB가 통째로 사라졌을 때: 빈 DB에 표를 만들고 백업 전체를 넣는다 (2026-12-16 의뢰인).
// 화면의 「이 백업으로 되돌리기」(restore.ts)는 앱이 열려야 쓸 수 있다 — 이것은 내 PC에서 scripts/backup-rebuild.mts로 돌린다.
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import type { Client } from 'pg';
import { checkLogical } from './logical';
import { executeRestore, orphanCheck, planRestore } from './restore';

type Db = Pick<Client, 'query'>;

/** 이미 쓰고 있는 DB에 덮어쓰지 않는다 — 표도 직원 계정도 없어야 한다 */
export async function assertEmpty(c: Db): Promise<void> {
  const { rows } = await c.query(`select (select count(*)::int from information_schema.tables where table_schema = 'public' and table_type = 'BASE TABLE') t, (select count(*)::int from auth.users) u`);
  if (rows[0].t > 0 || rows[0].u > 0) throw new Error(`빈 DB가 아닙니다(표 ${rows[0].t}개 · 계정 ${rows[0].u}개) — 멈춥니다`);
}

export async function applyMigrations(c: Db, dir: string): Promise<number> {
  const files = readdirSync(dir).filter((f) => f.endsWith('.sql')).sort();
  for (const f of files) {
    await c.query('begin');
    try {
      await c.query(readFileSync(path.join(dir, f), 'utf8'));
      await c.query('commit');
    } catch (e) {
      await c.query('rollback').catch(() => {});
      throw new Error(`표 만들기 실패 ${f}: ${(e as Error).message}`);
    }
  }
  return files.length;
}

export type Rebuilt = { migrations: number; tables: number; rows: number; diff: { t: string; deleted: number; changed: number; added: number }[]; orphans: { table: string; fk: string; orphans: number }[] };

/** file = 암호를 푼 백업(.jsonl.gz). 넣은 뒤 백업과 한 줄씩 다시 견준다 — diff와 orphans가 비어야 성공이다 */
export async function rebuild(c: Db, file: string, migrationsDir: string): Promise<Rebuilt> {
  const ok = await checkLogical(file);
  if (!ok.ok) throw new Error(`백업 파일이 온전하지 않습니다: ${ok.reason}`);
  await assertEmpty(c);
  const migrations = await applyMigrations(c, migrationsDir);
  const tables = ok.manifest!.tables.map((x) => x.t);
  await executeRestore(c, file, tables, 'replace'); // 표를 만들 때 들어간 기본값도 백업 내용으로 바꾼다
  const diff = (await planRestore(c, file, tables)).filter((p) => p.deleted || p.changed || p.added).map(({ t, deleted, changed, added }) => ({ t, deleted, changed, added }));
  return { migrations, tables: tables.length, rows: ok.manifest!.tables.reduce((a, x) => a + x.n, 0), diff, orphans: await orphanCheck(c) };
}
