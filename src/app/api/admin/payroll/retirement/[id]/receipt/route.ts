// 퇴직소득원천징수영수증/지급명세서 PDF (2026-12-09). 급여 담당 관리자만. 추계는 내지 않는다.
// ?copy=1|2|3 (소득자 보관용 · 발행자 보관용 · 발행자 보고용), ?inline=1이면 브라우저에서 바로 열어 인쇄한다.
import { randomUUID } from 'node:crypto';
import { ApiError } from '@/lib/api';
import { deny } from '@/lib/csv-response';
import { requirePayroll } from '@/lib/payroll/data';
import { pdfResponse } from '@/lib/payroll/paper-pdf';
import { loadCase } from '@/lib/payroll/retirement-data';
import { receiptPdf } from '@/lib/payroll/retirement-receipt';
import type { ReceiptCopy } from '@/lib/payroll/retirement-receipt-pdf';
import { payrollAudit } from '@/lib/payroll/staff-data';
import { createAdminClient } from '@/lib/supabase/admin';

export const maxDuration = 60;

export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }): Promise<Response> {
  let me;
  try {
    me = await requirePayroll();
  } catch (e) {
    return deny(e instanceof ApiError ? e.status : 500, e instanceof ApiError ? e.code : 'generic');
  }
  const { id } = await ctx.params;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) return deny(400, 'invalid_input');
  const k = await loadCase(id);
  if (!k) return deny(404, 'not_found');
  const { data: p } = await createAdminClient().from('profiles').select('employee_no').eq('id', k.employeeId).maybeSingle();
  if (!p || !!(p.employee_no as string | null)?.startsWith('e2e-') !== !!me.employeeNo?.startsWith('e2e-')) return deny(404, 'not_found');
  if (k.amount === null || k.kind === 'ESTIMATE') return deny(409, 'retirement_no_amount');
  const url = new URL(req.url);
  const copy = (['1', '2', '3'].includes(url.searchParams.get('copy') ?? '') ? Number(url.searchParams.get('copy')) : 1) as ReceiptCopy;
  const requestId = randomUUID();
  await payrollAudit({ actorId: me.id, action: 'retirement.receipt', table: 'payroll_retirement_cases', subjectId: k.id, employeeId: k.employeeId, requestId, detail: { state: k.state, revision: k.revision, copy } });
  const { bytes, file } = await receiptPdf(k, copy);
  const res = pdfResponse(bytes, file, `retirement_receipt_${k.periodTo.replace(/-/g, '')}_rev${k.revision}.pdf`, requestId);
  if (url.searchParams.get('inline') === '1') res.headers.set('content-disposition', res.headers.get('content-disposition')!.replace('attachment', 'inline'));
  return res;
}
