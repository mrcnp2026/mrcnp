// 이메일 가입 → 승인 칸 사번 자동 제안 검사 (2026-12-20) — 개발 DB 전용. 앱은 `npm run dev:devdb`(localhost:4123), 관리자 상태 파일은 dev-look login으로 만든다.
//   npx tsx scripts/dev-signup.mts <관리자 상태파일> [사진 폴더]
// 가입 화면에서 「이상준」(생일 1980-03-04)으로 신청 → 직원 화면에서 [승인]을 눌러 사번 칸이 lsj-0304로 채워졌는지 본다 → 신청은 거절해서 지운다(계정 · 사진도 지워진다).
import { createClient } from '@supabase/supabase-js';
import { config } from 'dotenv';
import { randomBytes } from 'node:crypto';
import path from 'node:path';
import { chromium } from 'playwright-core';

const root = path.join(import.meta.dirname, '..');
const prod = config({ path: path.join(root, '.env.local'), quiet: true, processEnv: {} }).parsed ?? {};
const dev = config({ path: path.join(root, '.env.dev'), quiet: true, processEnv: {} }).parsed ?? {};
if (!dev.DEV_SUPABASE_URL || !dev.DEV_SUPABASE_SERVICE_ROLE_KEY) throw new Error('.env.dev 값이 비어 있습니다');
if (dev.DEV_SUPABASE_URL === prod.NEXT_PUBLIC_SUPABASE_URL) throw new Error('개발 주소가 운영 주소와 같아서 멈춥니다');
const db = createClient(dev.DEV_SUPABASE_URL, dev.DEV_SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const BASE = 'http://localhost:4123';
const [state, shots] = process.argv.slice(2);
if (!state) throw new Error('관리자 상태 파일을 적어 주세요');
const email = `signup-test-${randomBytes(3).toString('hex')}@example.com`;
// 1×1 흰 점 PNG — 얼굴 사진 칸 채우기용
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/5+hHgAHggJ/PchI7wAAAABJRU5ErkJggg==', 'base64');

const browser = await chromium.launch({ channel: 'chrome', headless: true });
let fails = 0;
try {
  const p = await (await browser.newContext({ viewport: { width: 360, height: 800 } })).newPage();
  await p.goto(`${BASE}/signup`, { waitUntil: 'networkidle' });
  await p.locator('input[type="file"]').setInputFiles({ name: 'face.png', mimeType: 'image/png', buffer: png });
  await p.getByLabel('이름').fill('이상준');
  await p.getByLabel('이메일 (로그인 아이디)').fill(email);
  await p.getByLabel('휴대폰 번호').fill('01012345678');
  await p.getByLabel('생년월일').fill('1980-03-04');
  const pw = `T${randomBytes(9).toString('base64url')}9!`;
  const fields = p.locator('input[type="password"]');
  await fields.nth(0).fill(pw);
  await fields.nth(1).fill(pw);
  if (shots) await p.screenshot({ path: path.join(shots, 'signup-phone.png'), fullPage: true });
  await p.getByRole('button', { name: '가입 신청' }).click();
  await p.getByText('가입 신청을 보냈습니다').waitFor({ timeout: 30000 });
  const { data: req } = await db.from('signup_requests').select('id, birth_date').eq('email', email).single();
  console.log(req?.birth_date === '1980-03-04' ? '✅ 신청에 생년월일 저장' : `❌ 생년월일 ${req?.birth_date}`);
  if (req?.birth_date !== '1980-03-04') fails++;

  for (const [tag, width] of [['phone', 360], ['pc', 1440]] as const) {
    const a = await (await browser.newContext({ storageState: state, viewport: { width, height: 900 } })).newPage();
    await a.goto(`${BASE}/admin/members`, { waitUntil: 'networkidle' });
    const row = a.locator('#signups li', { hasText: email });
    await row.getByRole('button', { name: '승인', exact: true }).click();
    const no = await row.locator('input[name="employeeNo"]').inputValue();
    console.log(no === 'lsj-0304' ? `✅ 승인 칸 사번 자동 (${tag}) ${no}` : `❌ 승인 칸 사번 (${tag}) ${no}`);
    if (no !== 'lsj-0304') fails++;
    if (shots) await row.screenshot({ path: path.join(shots, `signup-approve-${tag}.png`) });
    await a.context().close();
  }
  // 정리 — 거절하면 신청 줄은 거절로 남고 로그인 계정 · 사진은 지워진다(rejectSignup과 같게)
  if (req) {
    await db.from('signup_requests').update({ status: 'rejected', decided_at: new Date().toISOString(), reason: 'dev-signup 검사', photo_path: null }).eq('id', req.id);
    const { data: files } = await db.storage.from('staff-photos').list(req.id);
    if (files?.length) await db.storage.from('staff-photos').remove(files.map((f) => `${req.id}/${f.name}`));
    await db.auth.admin.deleteUser(req.id);
  }
} finally {
  await browser.close();
  console.log(fails ? `❌ ${fails}개 실패` : '✅ 모두 통과');
}
