// 1년 지난 위치 지우기(0095) 확인 — 개발 DB에서 한 트랜잭션 안에 적용 · 시험 자료 · 지우기 · 확인을 하고 **전부 되돌린다**(아무것도 남지 않음).
//   npx tsx scripts/check-location-purge.mts
// 연결 주소는 .env.dev의 DEV_SUPABASE_DB_URL(운영 주소와 같으면 멈춘다). 주소 · 비밀번호는 화면에 찍지 않는다.
import { config } from 'dotenv';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import pg from 'pg';

const root = path.join(import.meta.dirname, '..');
const prodUrl = config({ path: path.join(root, '.env.local'), quiet: true, processEnv: {} }).parsed?.SUPABASE_DB_URL;
const url = config({ path: path.join(root, '.env.dev'), quiet: true, processEnv: {} }).parsed?.DEV_SUPABASE_DB_URL;
if (!url || url === prodUrl) throw new Error('개발 DB 주소가 없거나 운영 주소와 같아서 멈춥니다');

const db = new pg.Client({ connectionString: url, ssl: { rejectUnauthorized: false } });
await db.connect();
const results: [string, boolean][] = [];
const check = (name: string, ok: boolean) => results.push([name, ok]);
const fails = async (sql: string, params: unknown[] = []) => {
  await db.query('savepoint s');
  try {
    await db.query(sql, params);
    await db.query('release savepoint s');
    return false;
  } catch {
    await db.query('rollback to savepoint s');
    return true;
  }
};
try {
  await db.query('begin');
  await db.query(readFileSync(path.join(root, 'supabase/migrations/20261202000095_location_purge.sql'), 'utf8'));
  const emp = (await db.query(`select id from public.profiles where active order by created_at limit 1`)).rows[0].id as string;
  const ins = async (ago: string) =>
    (await db.query(
      `insert into public.punch_events (employee_id, kind, punched_at, work_date, ip_verified, verified_by, geo_lat, geo_lng, is_test)
       values ($1, 'in', now() - $2::interval, (now() - $2::interval)::date, true, 'gps', 35.1, 129.1, true) returning id`, [emp, ago])).rows[0].id as string;
  const oldEv = await ins('400 days');
  const newEv = await ins('30 days');
  const work = async (ago: string) =>
    (await db.query(
      `insert into public.work_requests (employee_id, kind, start_date, end_date, place, requested_by, is_test, lat, lng, created_at)
       values ($1, 'outside', (now() - $2::interval)::date, (now() - $2::interval)::date, '확인', $1, true, 35.1, 129.1, now() - $2::interval) returning id`, [emp, ago])).rows[0].id as string;
  const oldWork = await work('400 days');
  const newWork = await work('30 days');
  // 옛 외근을 승인 → 변경 기록(before/after)에 위치가 남는다
  await db.query(`update public.work_requests set status = 'approved', approved_by = $1, decided_at = now() where id = $2`, [emp, oldWork]);

  // 지우기 전: 평소 잠금은 그대로
  check('평소에는 출퇴근 기록 위치를 못 고친다', await fails(`update public.punch_events set geo_lat = null where id = $1`, [oldEv]));
  check('평소에는 변경 기록을 못 고친다', await fails(`update public.audit_logs set reason = 'x' where target_id = $1`, [oldWork]));
  await db.query(`select set_config('app.location_purge', 'on', true)`);
  check('지우기 표시가 있어도 시각은 못 고친다', await fails(`update public.punch_events set punched_at = now() where id = $1`, [oldEv]));
  check('지우기 표시가 있어도 위치를 다른 값으로 못 바꾼다', await fails(`update public.work_requests set lat = 1 where id = $1`, [oldWork]));
  check('지우기 표시가 있어도 출퇴근 기록은 못 지운다', await fails(`delete from public.punch_events where id = $1`, [oldEv]));
  await db.query(`select set_config('app.location_purge', 'off', true)`);

  const out = (await db.query(`select public.purge_old_locations() as r`)).rows[0].r;
  console.log('지운 건수:', JSON.stringify(out));
  const ev = async (id: string) => (await db.query(`select geo_lat, geo_lng from public.punch_events where id = $1`, [id])).rows[0];
  const wr = async (id: string) => (await db.query(`select lat, lng, status from public.work_requests where id = $1`, [id])).rows[0];
  check('1년 지난 출퇴근 기록의 위치가 비었다', (await ev(oldEv)).geo_lat === null && (await ev(oldEv)).geo_lng === null);
  check('최근 출퇴근 기록의 위치는 그대로', (await ev(newEv)).geo_lat !== null);
  check('1년 지난 외근의 위치가 비었다 · 상태는 그대로', (await wr(oldWork)).lat === null && (await wr(oldWork)).status === 'approved');
  check('최근 외근의 위치는 그대로', (await wr(newWork)).lat !== null);
  const audit = async (id: string) =>
    (await db.query(`select count(*)::int n from public.audit_logs where target_id = $1 and (public.has_location(before_data) or public.has_location(after_data))`, [id])).rows[0].n as number;
  check('1년 지난 행의 변경 기록에 위치가 없다', (await audit(oldWork)) === 0 && (await audit(oldEv)) === 0);
  check('최근 행의 변경 기록에는 위치가 남아 있다', (await audit(newWork)) > 0);
  check('지우기 뒤 표시는 꺼져 있다', (await db.query(`select coalesce(current_setting('app.location_purge', true), '') v`)).rows[0].v !== 'on');
  check('두 번째 실행은 아무것도 바꾸지 않는다(이 시험 자료 기준)', (await db.query(`select public.purge_old_locations() as r`)).rows[0].r.work_requests === 0);
} finally {
  await db.query('rollback').catch(() => {});
  await db.end();
}
for (const [name, ok] of results) console.log(`${ok ? '통과' : '실패'}  ${name}`);
console.log('되돌렸습니다 — 개발 DB에 남은 것 없음');
if (results.some(([, ok]) => !ok)) process.exit(1);
