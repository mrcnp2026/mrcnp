// 오류가 조용히 새지 않는가 (운영-15): 정기 작업 실패 기록 · 알림 빈도 · Sentry로 나가는 문장 가리기 · 알리다 실패해도 막지 않기
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ rpc: vi.fn(), firstTime: vi.fn(), sendPush: vi.fn(), capture: vi.fn() }));
vi.mock('server-only', () => ({}));
vi.mock('@sentry/nextjs', () => ({ withScope: (f: (s: unknown) => void) => f({ setTags: () => {} }), captureException: h.capture, flush: async () => true }));
vi.mock('@/lib/push', () => ({ pushConfigured: () => true, firstTime: h.firstTime, sendPush: h.sendPush }));
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({ rpc: h.rpc, from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { id: 'sys' } }) }) }) }) }),
}));

import { ERROR_CATALOG, codeForRequest } from '@/config/error-catalog';
import { cron } from '@/lib/cron';
import { errorDetail, safeDetail } from '@/lib/error-log';
import { alertKey, reportError, reportRequestError } from '@/lib/report-error';
import { scrubEvent } from '@/lib/sentry-scrub';
import en from '../messages/en.json';
import ko from '../messages/ko.json';

const call = (g: (r: Request) => Promise<Response>, key = 's3') => g(new Request('http://x/api/cron/t', { headers: { authorization: `Bearer ${key}` } }));

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv('CRON_SECRET', 's3');
  vi.stubEnv('NEXT_PUBLIC_SENTRY_DSN', 'https://x@y/1');
  vi.spyOn(console, 'error').mockImplementation(() => {});
  h.rpc.mockResolvedValue({ error: null });
  h.firstTime.mockResolvedValue(true);
});

describe('정기 작업 공통', () => {
  it('비밀값이 틀리면 일을 시작하지 않는다', async () => {
    const job = vi.fn();
    expect((await call(cron('t', job), 'no')).status).toBe(403);
    expect(job).not.toHaveBeenCalled();
  });
  it('성공하면 결과를 그대로 주고 아무것도 알리지 않는다', async () => {
    const r = await call(cron('t', async () => ({ sent: 3 })));
    expect([r.status, await r.json()]).toEqual([200, { sent: 3 }]);
    expect(h.rpc).not.toHaveBeenCalled();
  });
  it('실패하면 500 + 장부 + 폰 + Sentry', async () => {
    const r = await call(cron('t', async () => { throw new Error('load: 42P01'); }));
    expect(r.status).toBe(500);
    expect(h.rpc.mock.calls[0][1]).toMatchObject({ p_code: 'CRON_FAILED', p_route: 'cron.t', p_detail: { fn: 'load', dbCode: '42P01' } });
    expect(h.sendPush).toHaveBeenCalledWith(['sys'], expect.objectContaining({ title: '자동 작업 실패', url: '/admin/ops' }));
    expect(h.capture).toHaveBeenCalledTimes(1);
  });
  it('part 하나가 실패해도 나머지는 돌고, 실패는 기록된다', async () => {
    const r = await call(cron('t', async (part) => ({ a: await part('a', async () => { throw new Error('x'); }), b: await part('b', async () => 1) })));
    expect(await r.json()).toEqual({ a: { error: 'failed' }, b: 1 });
    expect(h.rpc.mock.calls[0][1].p_route).toBe('cron.t.a');
  });
  it('vercel.json의 정기 작업은 모두 공통 처리를 쓴다', () => {
    const root = path.join(import.meta.dirname, '..');
    const { crons } = JSON.parse(readFileSync(path.join(root, 'vercel.json'), 'utf8')) as { crons: { path: string }[] };
    for (const c of crons) expect(readFileSync(path.join(root, 'src/app', c.path, 'route.ts'), 'utf8'), c.path).toContain(`export const GET = cron('${c.path.split('/').pop()}'`);
  });
});

describe('오류 알리기', () => {
  it('장부 · 폰 · Sentry가 모두 실패해도 던지지 않는다 (B-42)', async () => {
    h.rpc.mockRejectedValue(new Error('down'));
    h.firstTime.mockRejectedValue(new Error('down'));
    h.capture.mockImplementationOnce(() => { throw new Error('down'); });
    await expect(reportError({ code: 'PUNCH_SAVE_FAILED', route: 'punch' })).resolves.toBeUndefined();
  });
  it('이미 알린 것 · 주의 등급은 폰으로 보내지 않는다', async () => {
    await reportError({ code: 'PASSKEY_VERIFY_FAILED', route: 'passkey.verify' });
    h.firstTime.mockResolvedValue(false);
    await reportError({ code: 'UNKNOWN', route: 'x' });
    expect(h.sendPush).not.toHaveBeenCalled();
  });
  it('출퇴근은 1시간, 나머지는 한국 날짜로 하루에 한 번', () => {
    const a = new Date('2026-12-15T14:10:00Z'), b = new Date('2026-12-15T15:10:00Z'); // 한국 23:10 · 다음 날 00:10
    expect(alertKey('PUNCH_SAVE_FAILED', 'punch', a)).toBe('ops:PUNCH_SAVE_FAILED:punch:2026-12-15T14');
    expect([alertKey('UNKNOWN', 'r', a), alertKey('UNKNOWN', 'r', b)]).toEqual(['ops:UNKNOWN:r:2026-12-15', 'ops:UNKNOWN:r:2026-12-16']);
  });
  it('화면 오류는 직원이 보는 문의번호와 함께 남고, Sentry에 두 번 보내지 않는다', async () => {
    await reportRequestError(Object.assign(new Error('x'), { digest: '1234567890' }), { routePath: '/admin/members/[id]', routeType: 'render' });
    expect(h.rpc.mock.calls[0][1]).toMatchObject({ p_code: 'SCREEN_FAILED', p_route: '/admin/members/[id]', p_detail: { digest: '1234567890' } });
    expect(h.capture).not.toHaveBeenCalled();
    expect(codeForRequest('/api/admin/payroll/runs/[id]/pdf', 'route')).toBe('EXPORT_FAILED');
  });
  it('모든 오류 코드에 이름 · 설명 · 할 일이 두 언어로 있다', () => {
    for (const c of Object.keys(ERROR_CATALOG) as (keyof typeof ERROR_CATALOG)[])
      for (const m of [ko, en]) expect(Object.keys(m.admin.ops.err[c]).sort()).toEqual(['name', 'todo', 'what']);
  });
});

describe('개인정보가 나가지 않는다', () => {
  it('Sentry 문장은 안전한 꼴만 남긴다', () => {
    const e = scrubEvent({ message: '김직원 저장 실패', breadcrumbs: [1], extra: { a: 1 }, request: { url: 'http://x/register?token=abc', query_string: 'token=abc' }, exception: { values: [
      { type: 'Error', value: 'Key (phone)=(01012345678) already exists' }, { type: 'TypeError', value: 'Cannot read properties of undefined (reading \'id\')' },
      { type: 'Error', value: 'loadRun: 42P01' }, { type: 'SyntaxError', value: 'Unexpected token 김' },
    ] } });
    expect(e.exception.values.map((v) => v.value)).toEqual(['(내용 가림)', 'Cannot read properties of undefined (reading \'id\')', 'loadRun: 42P01', '(내용 가림)']);
    expect(JSON.stringify(e)).not.toMatch(/김직원|breadcrumbs|extra|token/);
  });
  it('장부에도 문장은 남지 않는다', () => {
    const d = safeDetail({ ...errorDetail(new Error('Key (phone)=(01012345678) exists')), digest: '홍길동' });
    expect(Object.keys(d).sort()).toEqual(['appVersion', 'errorName']);
  });
});
