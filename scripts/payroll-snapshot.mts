// 급여 계산 결과를 사번별 · 줄별로 떠 둔다 — 코드를 바꾸기 전후에 떠서 1원이라도 달라졌는지 본다. 개발 DB, 읽기만.
//   node --conditions=react-server --import ./scripts/lib/server-stub-hooks.mjs --import tsx scripts/payroll-snapshot.mts <저장할 파일> [2026-09,2026-10,2026-11]
//   두 파일 비교: 같은 명령에 --diff <앞 파일> <뒤 파일>
import { config } from 'dotenv';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
if (args[0] === '--diff') {
  const [a, b] = [args[1], args[2]].map((f) => JSON.parse(readFileSync(f, 'utf8')) as Record<string, string[]>);
  let diff = 0;
  for (const k of [...new Set([...Object.keys(a), ...Object.keys(b)])].sort()) {
    const x = (a[k] ?? []).join('\n'), y = (b[k] ?? []).join('\n');
    if (x !== y) { diff++; console.log(`\n## ${k}\n- 앞\n${x}\n- 뒤\n${y}`); }
  }
  console.log(`\n다른 사람 · 달: ${diff} / ${Object.keys(a).length}`);
  process.exit(diff ? 1 : 0);
}

const root = path.join(import.meta.dirname, '..');
const live = config({ path: path.join(root, '.env.local'), quiet: true, processEnv: {} }).parsed ?? {};
const dev = config({ path: path.join(root, '.env.dev'), quiet: true, processEnv: {} }).parsed ?? {};
if (!dev.DEV_SUPABASE_URL || dev.DEV_SUPABASE_URL === live.NEXT_PUBLIC_SUPABASE_URL) throw new Error('개발 DB 주소가 없거나 운영과 같아서 멈춥니다');
Object.assign(process.env, { NEXT_PUBLIC_SUPABASE_URL: dev.DEV_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY: dev.DEV_SUPABASE_SERVICE_ROLE_KEY });
const { previewMonth } = await import('../src/lib/payroll/run-data.ts');
const { createAdminClient } = await import('../src/lib/supabase/admin.ts');

const out = args[0];
if (!out) throw new Error('저장할 파일을 주세요');
const months = (args[1] ?? '2026-09,2026-10,2026-11').split(',');
const { data: ppl } = await createAdminClient().from('profiles').select('id, employee_no');
const noOf = new Map((ppl ?? []).map((p) => [p.id as string, (p.employee_no as string | null) ?? p.id]));
const snap: Record<string, string[]> = {};
for (const ym of months) {
  for (const r of await previewMonth(ym, false)) {
    const key = `${ym} ${noOf.get(r.employeeId)}`;
    snap[key] = r.result.state !== 'OK'
      ? ['막힘 ' + JSON.stringify(r.result.blockers)]
      : r.result.lines.map((l) => `${l.kind} ${l.code} ${l.quantity ?? ''} ${l.unitPrice ?? ''} = ${l.amount}`);
  }
}
writeFileSync(out, JSON.stringify(snap, null, 1));
console.log(`저장 ${Object.keys(snap).length}건 → ${out}`);
