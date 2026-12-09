// 부양가족(관리자 대신 입력) · 앱 이전 소득 · 중도퇴사 정산 (DB 묶음 41, 2026-12-09). 급여 담당 관리자만. 연습/운영은 서버가 정한다.
import { api, ApiError, readJson } from '@/lib/api';
import { OFFICE } from '@/config/office';
import { requirePayroll } from '@/lib/payroll/data';
import { addPrior, cleanFamily, cleanPrior, disablePrior, draftSettlement, finalizeSettlement, loadSettlement, saveFamily, withdrawSettlement } from '@/lib/payroll/year-end-data';
import { createAdminClient } from '@/lib/supabase/admin';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const clean = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/[\u0000-\u001F\u007F]/g, '').trim().slice(0, max) : '');

export const POST = api('admin.payroll.yearEnd', async (req, ctx) => {
  const me = await requirePayroll();
  const b = await readJson(req);
  const practice = OFFICE.practiceMode;
  // 검사 계정의 자료는 검사 계정에게만 (다른 급여 화면과 같다)
  const same = async (employeeId: unknown) => {
    if (typeof employeeId !== 'string' || !UUID.test(employeeId)) throw new ApiError(400, 'invalid_input');
    const { data: p } = await createAdminClient().from('profiles').select('employee_no').eq('id', employeeId).maybeSingle();
    if (!p || !!(p.employee_no as string | null)?.startsWith('e2e-') !== !!me.employeeNo?.startsWith('e2e-')) throw new ApiError(404, 'not_found');
    return employeeId;
  };
  const extra = () => ({ address: clean(b.address, 200) || null, issuedOn: typeof b.issuedOn === 'string' && DAY.test(b.issuedOn) ? b.issuedOn : null });
  switch (b.action) {
    case 'family': {
      const employeeId = await same(b.employeeId), input = cleanFamily(b);
      if (!input) throw new ApiError(400, 'invalid_input');
      return saveFamily({ employeeId, input, me, requestId: ctx.requestId });
    }
    case 'prior.add': {
      const employeeId = await same(b.employeeId), input = cleanPrior(b);
      if (!input) throw new ApiError(400, 'invalid_input');
      await addPrior({ employeeId, input, practice, me, requestId: ctx.requestId });
      return { ok: true };
    }
    case 'prior.disable': {
      const employeeId = await same(b.employeeId);
      if (typeof b.id !== 'string' || !UUID.test(b.id)) throw new ApiError(400, 'invalid_input');
      await disablePrior({ id: b.id, employeeId, me, requestId: ctx.requestId });
      return { ok: true };
    }
    case 'settle.create': {
      const employeeId = await same(b.employeeId);
      if (typeof b.periodTo !== 'string' || !DAY.test(b.periodTo)) throw new ApiError(400, 'invalid_input');
      return draftSettlement({ employeeId, periodTo: b.periodTo, extra: extra(), practice, me, requestId: ctx.requestId });
    }
  }
  if (typeof b.id !== 'string' || !UUID.test(b.id)) throw new ApiError(400, 'invalid_input');
  const k = await loadSettlement(b.id);
  if (!k) throw new ApiError(404, 'not_found');
  await same(k.employeeId);
  if (b.action === 'settle.recalc') {
    if (k.state !== 'DRAFT') throw new ApiError(409, 'year_end_locked');
    return draftSettlement({ employeeId: k.employeeId, periodTo: k.periodTo, extra: extra(), practice: k.isTest, me, id: k.id, requestId: ctx.requestId });
  }
  if (b.action === 'settle.finalize') {
    await finalizeSettlement({ id: k.id, me, requestId: ctx.requestId });
    return { ok: true };
  }
  if (b.action === 'settle.withdraw') {
    const reason = clean(b.reason, 500);
    if (reason.length < 2) throw new ApiError(400, 'year_end_reason');
    await withdrawSettlement({ id: k.id, reason, me, requestId: ctx.requestId });
    return { ok: true };
  }
  throw new ApiError(400, 'invalid_input');
});
