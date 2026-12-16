// 백업 되돌리기 연습 (2026-12-16) — `npx tsx scripts/backup-drill.mts`
// 개발 DB를 읽어 백업 파일을 만들고, 같은 서버 안의 연습용 빈 DB(restore_drill)에서 ① 통째로 되살리기 ② 일부 되돌리기 세 방식을 해 본 뒤 그 DB를 지운다.
// 개발 DB의 자료는 읽기만 한다. 운영에는 접속하지 않는다.
import { config } from 'dotenv';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import pg from 'pg';
import { decryptFile, encryptFile } from '../src/lib/backup/crypto.ts';
import { dumpLogical } from '../src/lib/backup/logical.ts';
import { rebuild } from '../src/lib/backup/rebuild.ts';
import { executeRestore, orphanCheck, planRestore } from '../src/lib/backup/restore.ts';

const DRILL = 'restore_drill';
const root = path.join(import.meta.dirname, '..');
const env = (f: string) => config({ path: path.join(root, f), quiet: true, processEnv: {} }).parsed ?? {};
const url = env('.env.dev').DEV_SUPABASE_DB_URL;
if (!url || url === env('.env.local').SUPABASE_DB_URL) throw new Error('개발 DB 주소가 없거나 운영 주소와 같아서 멈춥니다');
const connect = async (database?: string) => {
  const u = new URL(url);
  if (database) u.pathname = `/${database}`;
  const c = new pg.Client({ connectionString: u.toString(), ssl: { rejectUnauthorized: false } });
  await c.connect();
  return c;
};
let failed = 0;
const check = (name: string, ok: boolean, extra = '') => { console.log(`${ok ? '통과' : '실패'}  ${name}${extra ? ` — ${extra}` : ''}`); if (!ok) failed++; };

/** 새 Supabase 프로젝트에는 처음부터 있는 것(로그인 · 저장공간 틀)을 연습용 DB에 흉내 낸다. 모양은 개발 DB에서 읽는다 */
async function scaffold(dev: pg.Client, c: pg.Client) {
  await c.query('create schema auth; create schema storage; create schema if not exists extensions;');
  for (const t of ['auth.users', 'auth.identities', 'storage.buckets']) {
    const { rows } = await dev.query(
      `select a.attname n, format_type(a.atttypid, a.atttypmod) ty, a.attnotnull nn, a.attgenerated g, pg_get_expr(d.adbin, d.adrelid) e
         from pg_attribute a left join pg_attrdef d on d.adrelid = a.attrelid and d.adnum = a.attnum where a.attrelid = $1::regclass and a.attnum > 0 and not a.attisdropped order by a.attnum`, [t]);
    const pk = (await dev.query(`select pg_get_constraintdef(oid) d from pg_constraint where conrelid = $1::regclass and contype = 'p'`, [t])).rows[0].d;
    const cols = rows.map((r) => `"${r.n}" ${r.ty.startsWith('storage.') ? 'text' : r.ty}${r.g === 's' ? ` generated always as (${r.e}) stored` : r.e && !r.ty.startsWith('storage.') ? ` default ${r.e}` : ''}${r.nn && !r.ty.startsWith('storage.') ? ' not null' : ''}`);
    await c.query(`create table ${t} (${cols.join(', ')}, ${pk})`);
  }
  const fn = await dev.query(`select pg_get_functiondef(p.oid) d from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'auth' and p.proname in ('uid', 'role', 'jwt')`);
  for (const f of fn.rows) await c.query(f.d);
}

const dir = mkdtempSync(path.join(tmpdir(), 'drill-'));
const dev = await connect();
let c: pg.Client | null = null;
let made = false;
try {
  const plain = path.join(dir, 'a.jsonl.gz'), enc = path.join(dir, 'a.enc'), file = path.join(dir, 'b.jsonl.gz'), pw = randomBytes(24).toString('hex');
  await dev.query('begin isolation level repeatable read read only');
  const d = await dumpLogical(dev, plain, 'dev');
  await dev.query('commit');
  await encryptFile(plain, enc, pw);
  await decryptFile(enc, file, pw);
  console.log(`개발 DB 백업: 표 ${d.tables.length}개 · ${d.rows}행 · ${(statSync(enc).size / 1024 / 1024).toFixed(2)}MB`);
  await dev.query(`create database ${DRILL}`); // 이미 있으면 멈춘다 — 남의 것을 지우지 않는다
  made = true;
  c = await connect(DRILL);
  await scaffold(dev, c);

  console.log('\n[1] 빈 DB에 통째로 되살리기');
  const t0 = Date.now();
  const r = await rebuild(c, file, path.join(root, 'supabase', 'migrations'));
  check('표를 만들고 전부 넣음', r.rows === d.rows, `표 파일 ${r.migrations}개 · ${r.rows}행 · ${Math.round((Date.now() - t0) / 1000)}초`);
  check('백업과 한 줄씩 같음', r.diff.length === 0, JSON.stringify(r.diff).slice(0, 400));
  check('이어짐이 끊긴 자료 없음', r.orphans.length === 0, JSON.stringify(r.orphans).slice(0, 400));
  const login = (await c.query(`select count(*)::int n from public.profiles p join auth.users u on u.id = p.id where u.encrypted_password <> ''`)).rows[0].n;
  check('로그인 비밀번호도 돌아옴', login > 0, `${login}명`);
  check('이미 쓰는 DB에는 다시 넣지 않음', await rebuild(c, file, '').then(() => false, (e: Error) => e.message.startsWith('빈 DB가 아닙니다')));

  console.log('\n[2] 일부 되돌리기 — 출퇴근 기록 3건 삭제 · 2건 수정 · 1건 추가한 뒤');
  const T = 'public.punch_events';
  const damage = async () => {
    await c!.query(`begin; set local session_replication_role = replica`);
    await c!.query(`delete from ${T} where id in (select id from ${T} order by id limit 3)`);
    await c!.query(`update ${T} set created_at = created_at + interval '1 hour' where id in (select id from ${T} order by id limit 2)`);
    await c!.query(`insert into ${T} select (jsonb_populate_record(x, jsonb_build_object('id', $1::text, 'import_key', null))).* from ${T} x order by id desc limit 1`, [await newId()]);
    await c!.query('commit');
  };
  const newId = async () => {
    const ty = (await c!.query(`select format_type(atttypid, atttypmod) ty from pg_attribute where attrelid = $1::regclass and attname = 'id'`, [T])).rows[0].ty;
    return ty === 'uuid' ? crypto.randomUUID() : String((await c!.query(`select max(id) + 1000 n from ${T}`)).rows[0].n);
  };
  const state = async () => { const [p] = await planRestore(c!, file, [T]); return `삭제${p.deleted} 수정${p.changed} 추가${p.added}`; };
  for (const [mode, want] of [['missing', '삭제0 수정2 추가1'], ['revert', '삭제0 수정0 추가1'], ['replace', '삭제0 수정0 추가0']] as const) {
    await executeRestore(c, file, [T], 'replace');
    await damage();
    const before = await state();
    await executeRestore(c, file, [T], mode);
    const after = await state();
    check(`${{ missing: '지워진 것만 되살리기', revert: '바뀐 것도 백업 때 값으로', replace: '백업과 똑같이 만들기' }[mode]}`, before === '삭제3 수정2 추가1' && after === want, `${before} → ${after}`);
  }
  check('되돌린 뒤 이어짐', (await orphanCheck(c)).length === 0);
  const guarded = await c.query(`delete from ${T} where id in (select id from ${T} limit 1)`).then(() => false, () => true);
  check('기록 삭제를 막는 장치가 다시 켜져 있음', guarded);
} catch (e) {
  failed++;
  console.log('멈춤:', (e as Error).message);
} finally {
  await c?.end().catch(() => {});
  if (made) { await dev.query(`drop database ${DRILL} with (force)`); console.log('\n연습용 DB를 지웠습니다'); }
  await dev.end();
  rmSync(dir, { recursive: true, force: true });
}
process.exit(failed ? 1 : 0);
