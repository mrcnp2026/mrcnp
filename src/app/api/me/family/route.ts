// 내 부양가족 신고 (2026-12-09 급여-80: 가입할 때 직원이 직접 넣는다). 본인 것만. 저장하면 간이세액 가족 수 · 자녀 수가 바뀐다.
import { api, ApiError, readJson } from '@/lib/api';
import { getMe } from '@/lib/auth';
import { cleanFamily, loadFamily, saveFamily } from '@/lib/payroll/year-end-data';

export const POST = api('me.family', async (req, ctx) => {
  const me = await getMe();
  if (!me) throw new ApiError(401, 'not_signed_in');
  const b = await readJson(req);
  if (b.action === 'load') return loadFamily(me.id);
  const input = cleanFamily(b);
  if (!input) throw new ApiError(400, 'invalid_input');
  return saveFamily({ employeeId: me.id, input, me, requestId: ctx.requestId });
});
