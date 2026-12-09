// 내 퇴직소득원천징수영수증 PDF (2026-12-09) — 본인 것 · 확정한 퇴직 정산 · 중간정산만(소득자 보관용). 아니면 「없음」으로 답한다.
import { randomUUID } from 'node:crypto';
import { getMe } from '@/lib/auth';
import { deny } from '@/lib/csv-response';
import { pdfResponse } from '@/lib/payroll/paper-pdf';
import { loadCase } from '@/lib/payroll/retirement-data';
import { receiptPdf } from '@/lib/payroll/retirement-receipt';
import { payrollAudit } from '@/lib/payroll/staff-data';
import { OFFICE } from '@/config/office';

export const maxDuration = 60;

export async function GET(req: Request): Promise<Response> {
  const me = await getMe();
  if (!me) return deny(401, 'not_signed_in');
  const id = new URL(req.url).searchParams.get('id') ?? '';
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) return deny(404, 'not_found');
  const k = await loadCase(id);
  if (!k || k.employeeId !== me.id || k.state !== 'FINALIZED' || k.kind === 'ESTIMATE' || k.amount === null || k.isTest !== OFFICE.practiceMode) return deny(404, 'not_found');
  const requestId = randomUUID();
  await payrollAudit({ actorId: me.id, action: 'retirement.receipt.self', table: 'payroll_retirement_cases', subjectId: k.id, employeeId: me.id, requestId, detail: { revision: k.revision } });
  const { bytes, file } = await receiptPdf(k, 1);
  return pdfResponse(bytes, file, `retirement_receipt_${k.periodTo.replace(/-/g, '')}.pdf`, requestId);
}
