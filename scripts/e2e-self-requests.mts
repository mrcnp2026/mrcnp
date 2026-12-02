// 최고관리자 본인 요청 검사 (2026-12-02 의뢰인: 본인 요청을 스스로 승인 · 고치기 · 취소 · 숨기기).
//   npx tsx scripts/e2e-self-requests.mts [사진 폴더]   (npm run dev:devdb로 앱이 localhost:4123에 켜져 있어야 한다)
// ★ 개발 DB(.env.dev)에만 쓴다 — 운영 주소와 같으면 멈춘다. 검사 계정(e2e-audit)을 잠시 최고관리자로 올리고 끝나면 원래대로 되돌린다.
//   만든 휴가 · 외근은 지우지 않고 취소로 닫는다(기록은 덧붙이기만).
import { createClient } from '@supabase/supabase-js';
import { config } from 'dotenv';
import { createHash, randomBytes } from 'node:crypto';
import path from 'node:path';
import { chromium, type Page } from 'playwright-core';
import { createPassword } from './lib/e2e-password.ts';

const root = path.join(import.meta.dirname, '..');
const prod = config({ path: path.join(root, '.env.local'), quiet: true, processEnv: {} }).parsed ?? {};
const dev = config({ path: path.join(root, '.env.dev'), quiet: true, processEnv: {} }).parsed ?? {};
if (!dev.DEV_SUPABASE_URL || dev.DEV_SUPABASE_URL === prod.NEXT_PUBLIC_SUPABASE_URL) throw new Error('개발 DB 주소가 없거나 운영 주소와 같아서 멈춥니다');
const BASE = 'http://localhost:4123';
const SHOTS = process.argv[2];
const db = createClient(dev.DEV_SUPABASE_URL, dev.DEV_SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });

const { data: me } = await db.from('profiles').select('id, active, role, admin_level, locale').eq('employee_no', 'e2e-audit').single();
if (!me) throw new Error('검사 계정 e2e-audit이 없습니다');
const before = { active: me.active, role: me.role, admin_level: me.admin_level, locale: me.locale };
const { data: types } = await db.from('leave_types').select('code').eq('active', true).eq('deducts_balance', false).eq('day_unit', 1).order('sort');
const typeCode = types?.[0]?.code as string;

let fails = 0;
const check = (ok: boolean, what: string, extra = '') => {
  console.log(`${ok ? '✅' : '❌'} ${what}${extra ? ` — ${extra}` : ''}`);
  if (!ok) fails++;
};
const made: { leave?: string; work?: string } = {};

// admin_level은 비워 둔다 — super · ceo는 3명 제한(0046)이 있고, 앱은 role = admin이면 최고관리자로 본다(권한-10, staff-data.ts)
{
  const { error } = await db.from('profiles').update({ active: true, role: 'admin', admin_level: null, locale: 'ko' }).eq('id', me.id);
  if (error) throw new Error(`검사 계정을 관리자로 올리지 못함: ${error.message}`);
}
{
  const { data: live } = await db.from('notices').select('id, version').eq('status', 'published');
  for (const n of live ?? []) await db.from('notice_reads').upsert({ notice_id: n.id, employee_id: me.id, version: n.version, shown_locale: 'ko' }, { onConflict: 'notice_id,employee_id,version', ignoreDuplicates: true });
}
const token = randomBytes(32).toString('base64url');
await db.from('invites').insert({ employee_id: me.id, token_hash: createHash('sha256').update(token).digest('hex'), issued_via: 'emergency', expires_at: new Date(Date.now() + 3600e3).toISOString() });

// 앞날 평일 하나 — 마감 · 확정과 겹치지 않는다
const kst = (d: Date) => new Date(d.getTime() + 9 * 3600e3).toISOString().slice(0, 10);
let D = '';
for (let i = 20; i < 60 && !D; i++) {
  const d = kst(new Date(Date.now() + i * 86400e3));
  const wd = new Date(`${d}T12:00:00Z`).getUTCDay();
  if (wd !== 0 && wd !== 6) D = d;
}

const browser = await chromium.launch({ channel: 'chrome', headless: true });
try {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: 'ko-KR' });
  const p = await ctx.newPage();
  const errors: string[] = [];
  p.on('pageerror', (e) => errors.push(e.message));
  const shot = async (pg: Page, name: string) => {
    if (!SHOTS) return;
    await pg.waitForLoadState('networkidle');
    await pg.waitForTimeout(500);
    await pg.screenshot({ path: path.join(SHOTS, `${name}.png`), fullPage: true });
  };
  const post = (url: string, body: unknown) => p.evaluate(async ([u, b]) => { const r = await fetch(u as string, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) }); return { status: r.status, json: await r.json().catch(() => ({})) }; }, [url, body] as const);
  await p.goto(`${BASE}/register?token=${token}`);
  await createPassword(p);

  // ── 본인 요청을 내고 스스로 승인 ──
  const lv = await post('/api/leave', { typeCode, startDate: D, endDate: D, reason: 'e2e 본인 요청 검사' });
  made.leave = lv.json?.id;
  check(lv.status === 200 && !!made.leave, '본인 휴가 신청', `${lv.status} ${typeCode} ${D}`);
  const wk = await post('/api/work', { kind: 'outside', startDate: D, endDate: D, place: 'e2e 검사', reason: 'e2e 본인 요청 검사' });
  made.work = wk.json?.id;
  check(wk.status === 200 && !!made.work, '본인 외근 신청', String(wk.status));
  // 휴가 승인은 DB 검사(assert_staff_approver)가 등급 super · ceo만 본인 것을 허용한다 — 검사 계정은 등급이 없어 403이 정상.
  //   실제 최고관리자 4명이 허용되는지는 개발 DB에서 따로 확인함(2026-12-02). 여기서는 승인 상태를 DB로 넣고 화면만 본다
  const a1 = await post(`/api/admin/leave/${made.leave}/decide`, { decision: 'approved' });
  check(a1.status === 403 && a1.json?.error === 'self_decision', '등급 없는 관리자는 본인 휴가를 승인 못 함(DB 검사)', `${a1.status} ${a1.json?.error ?? ''}`);
  await db.from('leave_requests').update({ status: 'approved', approved_by: me.id, decided_at: new Date().toISOString() }).eq('id', made.leave!);
  const a2 = await post(`/api/admin/work/${made.work}/decide`, { decision: 'approved' });
  check(a2.status === 200, '본인 외근을 스스로 승인', String(a2.status));

  // ── 휴가 · 외근 화면: 승인된 본인 것에 「고치기」 · 「취소」 ──
  for (const [w, h, tag] of [[1280, 900, 'pc'], [360, 780, 'm']] as const) {
    await p.setViewportSize({ width: w, height: h });
    await p.goto(`${BASE}/punch/leave`);
    await p.waitForLoadState('networkidle');
    const edit = p.locator(`a[href*="/admin/leave/emp/${me.id}?edit=${made.leave}"]`);
    check(await edit.first().isVisible() && (await edit.first().innerText()).trim() === '고치기', `[${tag}] 승인된 본인 휴가에 「고치기」`, (await edit.first().innerText().catch(() => '')).trim());
    check(await p.locator('li', { hasText: 'e2e 검사' }).getByRole('button', { name: '신청 취소' }).first().isVisible(), `[${tag}] 승인된 본인 외근에 「신청 취소」`);
    const over = await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    check(over <= 0, `[${tag}] 가로로 넘치지 않음`, `${over}px`);
    await shot(p, `self-1-leave-${tag}`);
  }

  // 외근 취소를 화면에서 누른다 (폰 폭)
  await p.locator('li', { hasText: 'e2e 검사' }).getByRole('button', { name: '신청 취소' }).first().click();
  await Promise.all([p.waitForResponse((r) => r.url().includes(`/api/admin/work/${made.work}/decide`), { timeout: 60000 }), p.locator('li', { hasText: 'e2e 검사' }).getByRole('button', { name: '취소하기' }).first().click()]);
  await p.waitForTimeout(1500);
  const { data: w2 } = await db.from('work_requests').select('status').eq('id', made.work!).single();
  check(w2?.status === 'cancelled', '화면에서 승인된 본인 외근 취소됨', w2?.status);

  // 「고치기」를 누르면 관리자 휴가 화면의 그 휴가가 열린다
  await p.locator(`a[href*="?edit=${made.leave}"]`).first().click();
  await p.waitForURL(/\/admin\/leave\/emp\//, { timeout: 60000 });
  await p.waitForLoadState('networkidle');
  check(await p.locator(`#leave-${made.leave}`).isVisible(), '「고치기」 → 관리자 휴가 화면에서 그 휴가 줄이 열림');
  await shot(p, 'self-2-admin-leave-m');

  // ── 내 요청: 처리된 본인 휴가를 누르면 관리자 화면으로 ──
  await p.setViewportSize({ width: 1280, height: 900 });
  await p.goto(`${BASE}/punch/requests?tab=done`);
  await p.waitForLoadState('networkidle');
  check((await p.locator(`a[href*="/admin/leave/emp/${me.id}?edit=${made.leave}"]`).count()) > 0, '내 요청의 처리된 본인 휴가 → 관리자 고치기 화면 링크');
  await shot(p, 'self-3-requests-pc');

  // 휴가 취소 (관리자 결정 API — 화면의 취소와 같은 길)
  check(errors.length === 0, '화면 스크립트 오류 없음', errors.slice(0, 2).join(' | '));
} finally {
  await browser.close();
  // 되돌리기: 남은 요청은 취소로 닫고, 검사 계정은 원래 권한으로
  const now = new Date().toISOString();
  if (made.leave) await db.from('leave_requests').update({ status: 'cancelled', decided_at: now }).eq('id', made.leave);
  if (made.work) await db.from('work_requests').update({ status: 'cancelled', decided_at: now }).eq('id', made.work).neq('status', 'cancelled');
  await db.from('profiles').update(before).eq('id', me.id);
  console.log('되돌림: 검사 계정 권한 원래대로, 만든 요청은 취소로 닫음');
}
process.exit(fails ? 1 : 0);
