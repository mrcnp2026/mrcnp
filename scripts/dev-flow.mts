// 단계 승인 흐름 검사 (2026-12-20, 권한-15) — 개발 DB 전용. 앱은 `npm run dev:devdb`(localhost:4123)로 켜 둔다.
//   npx tsx scripts/dev-flow.mts
// 직원 E(e2e-audit2) · 팀장 T(e2e-audit3) · 사업부장 D(e2e-audit4, 없으면 만든다) · 최고관리자 A(e2e-audit)를 'e2e-부서' › 'e2e-팀'에 둔다.
//   ① 근무일정 변경(최고관리자까지 꺼짐): 팀장 확인 → 사업부장 승인으로 끝, 직원에게 결과 알림 한 번
//   ② 휴가(켜짐): 팀장 확인 → 사업부장 확인 → 최고관리자 거절 → 직원 · 팀장 · 사업부장에게 거절 알림
//   ③ 통합설정 스위치를 켰다 끄면 저장된 값이 바뀌는지
// 끝나면 네 계정을 직원 · 꺼짐 · 소속 없음으로 되돌리고 맡은 부서 줄과 만든 일정은 끈다(지우지 않는 표). 운영 DB에는 쓰지 않는다.
import { createClient } from '@supabase/supabase-js';
import { config } from 'dotenv';
import { createHash, randomBytes } from 'node:crypto';
import path from 'node:path';
import { chromium, type Page } from 'playwright-core';
import { createPassword } from './lib/e2e-password.ts';
import { CONSENT } from '../src/config/consent.ts';

const root = path.join(import.meta.dirname, '..');
const prod = config({ path: path.join(root, '.env.local'), quiet: true, processEnv: {} }).parsed ?? {};
const dev = config({ path: path.join(root, '.env.dev'), quiet: true, processEnv: {} }).parsed ?? {};
if (!dev.DEV_SUPABASE_URL || !dev.DEV_SUPABASE_SERVICE_ROLE_KEY) throw new Error('.env.dev 값이 비어 있습니다');
if (dev.DEV_SUPABASE_URL === prod.NEXT_PUBLIC_SUPABASE_URL) throw new Error('개발 주소가 운영 주소와 같아서 멈춥니다');
const BASE = 'http://localhost:4123';
const db = createClient(dev.DEV_SUPABASE_URL, dev.DEV_SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const STARTED = new Date().toISOString();
let fails = 0;
let finished = false;
const must = async (q: PromiseLike<{ error: { code?: string; message: string } | null }>, what: string) => {
  const { error } = await q;
  if (error) throw new Error(`${what}: ${error.code} ${error.message}`);
};
const check = (ok: boolean, what: string, extra = '') => {
  console.log(`${ok ? '✅' : '❌'} ${what}${extra ? ` — ${extra}` : ''}`);
  if (!ok) fails++;
};

async function account(no: string, name: string): Promise<string> {
  const { data } = await db.from('profiles').select('id').eq('employee_no', no).maybeSingle();
  if (data) return data.id as string;
  const { data: u, error } = await db.auth.admin.createUser({ email: `${no}@staff.invalid`, email_confirm: true });
  if (error || !u.user) throw new Error(`계정 만들기 실패: ${error?.message}`);
  const r = await db.from('profiles').insert({ id: u.user.id, name, employee_no: no, role: 'employee', locale: 'ko', active: false });
  if (r.error) throw new Error(`계정 만들기 실패: ${r.error.code}`);
  return u.user.id;
}
/** 검사 부서 — 없으면 만들고, 검사 동안만 켠다(끝나면 끈다) */
async function grp(name: string, parentId: string | null): Promise<string> {
  const { data } = await db.from('org_groups').select('id').eq('name', name).limit(1);
  const id = (data?.[0]?.id as string | undefined) ?? ((await db.from('org_groups').insert({ name, parent_id: parentId, sort_order: 9999 }).select('id').single()).data?.id as string);
  await db.from('org_groups').update({ active: true, parent_id: parentId }).eq('id', id);
  return id;
}
const [A, E, T, D] = [await account('e2e-audit', '검사 관리자'), await account('e2e-audit2', '검사 직원'), await account('e2e-audit3', '검사 팀장'), await account('e2e-audit4', '검사 사업부장')];
const gDept = await grp('e2e-부서', null);
const gTeam = await grp('e2e-팀', gDept);
const ids = [A, E, T, D];
const day = (n: number) => new Date(Date.now() + 9 * 3600e3 + n * 86400e3).toISOString().slice(0, 10);

/** 그 사람이 이번 검사 동안 받은 알림 제목 */
async function inbox(id: string): Promise<string[]> {
  const { data } = await db.from('work_message_recipients').select('work_messages(title, created_at)').eq('employee_id', id);
  return ((data ?? []) as unknown as { work_messages: { title: string; created_at: string } | null }[]).filter((r) => r.work_messages && r.work_messages.created_at >= STARTED).map((r) => r.work_messages!.title);
}
const statusOf = async (table: string, id: string) => (await db.from(table).select('status').eq('id', id).single()).data?.status as string;

async function login(browser: import('playwright-core').Browser, id: string): Promise<Page> {
  await db.from('consents').upsert({ employee_id: id, kind: CONSENT.kind, version: CONSENT.version, locale: 'ko', client_ip: null }, { onConflict: 'employee_id,kind,version', ignoreDuplicates: true });
  const token = randomBytes(32).toString('base64url');
  await db.from('invites').insert({ employee_id: id, token_hash: createHash('sha256').update(token).digest('hex'), issued_via: 'emergency', expires_at: new Date(Date.now() + 3600e3).toISOString() });
  const p = await (await browser.newContext()).newPage();
  await p.goto(`${BASE}/register?token=${token}`);
  await createPassword(p).catch(async (e) => {
    await p.screenshot({ path: path.join(process.env.SHOT ?? '.', `login-fail-${id.slice(0, 4)}.png`) });
    throw e;
  });
  await p.goto(`${BASE}/admin`);
  return p;
}
// 브라우저 안에서 도는 코드는 글자로 넘긴다(tsx가 함수에 붙이는 __name이 브라우저에 없다)
const post = async (p: Page, url: string, body: unknown) =>
  (await p.evaluate(`fetch(${JSON.stringify(url)}, { method: 'POST', headers: { 'content-type': 'application/json' }, body: ${JSON.stringify(JSON.stringify(body))} }).then(async (r) => ({ status: r.status, body: await r.json().catch(() => null) }))`)) as { status: number; body: { result?: string } | null };

const browser = await chromium.launch({ channel: 'chrome', headless: true });
const made: { table: string; id: string }[] = [];
try {
  // ── 준비 ──
  await must(db.from('profiles').update({ active: true, role: 'admin', locale: 'ko', group_id: null }).eq('id', A), 'prep A');
  await must(db.from('profiles').update({ active: true, role: 'employee', locale: 'ko', group_id: gTeam }).eq('id', E), 'prep E');
  await must(db.from('profiles').update({ active: true, role: 'manager', manager_level: 'team', locale: 'ko', group_id: gTeam }).eq('id', T), 'prep T');
  await must(db.from('profiles').update({ active: true, role: 'manager', manager_level: 'division', locale: 'ko', group_id: gDept }).eq('id', D), 'prep D');
  for (const [m, g] of [[T, gTeam], [D, gDept]]) {
    const { data: sc } = await db.from('staff_manager_scopes').select('id').eq('manager_id', m).eq('group_id', g).eq('active', true);
    if (!sc?.length) await db.from('staff_manager_scopes').insert({ manager_id: m, group_id: g });
  }
  const [pT, pD, pA, pE] = [await login(browser, T), await login(browser, D), await login(browser, A), await login(browser, E)];
  // 결정 알림은 e2e- 계정을 건너뛴다 — 검사 동안만 번호를 바꾼다(로그인은 번호로 하므로 로그인한 뒤에)
  await must(db.from('profiles').update({ employee_no: 'flow-audit2' }).eq('id', E), 'prep E no');

  // ── ① 근무일정 변경: 사업부장에서 끝 ──
  const sr = await db.from('shift_requests').insert({ employee_id: E, work_date: day(30), start_time: '09:00', end_time: '18:00', kind: 'normal', reason: 'e2e-단계승인', is_test: false }).select('id').single();
  if (sr.error) throw new Error(sr.error.message);
  made.push({ table: 'shift_requests', id: sr.data.id });
  const s1 = await post(pT, `/api/admin/schedule-requests/${sr.data.id}/decide`, { decision: 'approved' });
  check(s1.body?.result === 'first_ok' && (await statusOf('shift_requests', sr.data.id)) === 'pending', '근무일정: 팀장 승인 = 확인만, 아직 대기', JSON.stringify(s1));
  await new Promise((r) => setTimeout(r, 1500));
  check((await inbox(E)).length === 0, '근무일정: 팀장 확인 때 직원에게 알림 없음', (await inbox(E)).join(' | '));
  const s2 = await post(pD, `/api/admin/schedule-requests/${sr.data.id}/decide`, { decision: 'approved' });
  check(s2.body?.result === 'ok' && (await statusOf('shift_requests', sr.data.id)) === 'approved', '근무일정: 사업부장 승인으로 최종 승인', JSON.stringify(s2));
  await new Promise((r) => setTimeout(r, 2500));
  const e1 = await inbox(E);
  check(e1.length === 1, '근무일정: 직원에게 결과 알림 한 번', e1.join(' | '));
  check((await inbox(T)).length === 0, '근무일정: 승인이면 팀장에게 알림 없음', (await inbox(T)).join(' | '));

  // ── ② 휴가: 최고관리자까지 → 거절 ──
  const lr = await db.from('leave_requests').insert({ employee_id: E, type_code: 'sick', start_date: day(31), end_date: day(31), work_dates: [day(31)], days: 1, status: 'pending', is_test: false, reason: 'e2e-단계승인', requested_by: E }).select('id').single();
  if (lr.error) throw new Error(lr.error.message);
  made.push({ table: 'leave_requests', id: lr.data.id });
  const l1 = await post(pT, `/api/admin/leave/${lr.data.id}/decide`, { decision: 'approved' });
  const l2 = await post(pD, `/api/admin/leave/${lr.data.id}/decide`, { decision: 'approved' });
  check(l1.body?.result === 'first_ok' && l2.body?.result === 'first_ok' && (await statusOf('leave_requests', lr.data.id)) === 'pending', '휴가: 팀장 · 사업부장 승인 = 확인만, 최고관리자 대기', `${JSON.stringify(l1)} ${JSON.stringify(l2)}`);
  const l3 = await post(pA, `/api/admin/leave/${lr.data.id}/decide`, { decision: 'rejected', reason: 'e2e 거절 시험' });
  check(l3.status === 200 && (await statusOf('leave_requests', lr.data.id)) === 'rejected', '휴가: 최고관리자 거절', JSON.stringify(l3));
  await new Promise((r) => setTimeout(r, 2500));
  const [iE, iT, iD, iA] = [await inbox(E), await inbox(T), await inbox(D), await inbox(A)];
  check(iE.length === 2, '휴가 거절: 직원에게 알림', iE.join(' | '));
  check(iT.length === 1, '휴가 거절: 팀장에게 알림', iT.join(' | '));
  check(iD.length === 1, '휴가 거절: 사업부장에게 알림', iD.join(' | '));
  check(iA.length === 0, '휴가 거절: 거절한 최고관리자 본인은 안 받음', iA.join(' | '));

  // ── 직원 홈 맨 위 결과 한 줄 (SHOT=폴더면 폰 · PC 화면도 찍는다) ──
  for (const [tag, width] of [['phone', 360], ['pc', 1440]] as const) {
    await pE.setViewportSize({ width, height: 800 });
    await pE.goto(`${BASE}/punch`, { waitUntil: 'networkidle' });
    const line = (await pE.locator('[data-decided-banner]').first().textContent().catch(() => null)) ?? '';
    check(line.includes('거절되었습니다') && line.includes('외 '), `직원 홈 결과 한 줄 (${tag})`, line);
    if (process.env.SHOT) await pE.screenshot({ path: path.join(process.env.SHOT, `home-decided-${tag}.png`) });
  }
  await pE.goto(`${BASE}/punch/requests?tab=done`, { waitUntil: 'networkidle' });
  await pE.goto(`${BASE}/punch`, { waitUntil: 'networkidle' });
  check((await pE.locator('[data-decided-banner]').count()) === 0, '요청 화면을 열면 결과 한 줄이 사라짐');

  // ── ③ 스위치 저장 (통합설정 숫자 4자리는 매번 무작위로 정하고 남기지 않는다) ──
  await db.from('console_pins').delete().eq('employee_id', A);
  let opened = false;
  for (let i = 0; i < 20 && !opened; i++) {
    const pin = String(randomBytes(2).readUInt16BE(0) % 10000).padStart(4, '0');
    if ((await post(pA, '/api/console/pin', { action: 'set', pin, again: pin })).status !== 200) continue;
    opened = (await post(pA, '/api/console/pin', { action: 'open', pin })).status === 200;
  }
  check(opened, '통합설정 열기');
  const saved = async () => {
    const { data } = await db.from('company_profile_versions').select('value').order('created_at', { ascending: false }).limit(1);
    return ((data?.[0]?.value as { switches?: Record<string, boolean> } | undefined)?.switches ?? {})['approval.top.shift'];
  };
  const before = await saved();
  const on = await post(pA, '/api/admin/switches', { key: 'approval.top.shift', on: true });
  const afterOn = await saved();
  const off = await post(pA, '/api/admin/switches', { key: 'approval.top.shift', on: false });
  finished = true;
  check(on.status === 200 && afterOn === true && off.status === 200 && (await saved()) === false, '스위치: 근무일정 최고관리자까지 켜기 · 끄기 저장', `처음 ${before} → 켬 ${afterOn} → 끔 ${await saved()}`);
} finally {
  // ── 정리 ──
  for (const m of made) await db.from(m.table).update({ status: 'cancelled' }).eq('id', m.id).eq('status', 'pending');
  await db.from('shifts').update({ active: false }).eq('employee_id', E).eq('active', true);
  await db.from('staff_manager_scopes').update({ active: false }).in('manager_id', [T, D]).eq('active', true);
  await db.from('console_pins').delete().eq('employee_id', A);
  await db.from('org_groups').update({ active: false }).in('id', [gTeam, gDept]);
  await db.from('profiles').update({ employee_no: 'e2e-audit2' }).eq('id', E);
  await db.from('profiles').update({ role: 'employee', manager_level: null, locale: 'en', active: false, group_id: null }).in('id', ids);
  await db.from('invites').update({ revoked_at: new Date().toISOString() }).in('employee_id', ids).is('used_at', null).is('revoked_at', null);
  await browser.close();
  console.log(!finished ? '❌ 끝까지 못 감' : fails ? `❌ ${fails}개 실패` : '✅ 모두 통과');
}
