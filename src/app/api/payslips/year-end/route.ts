// 내 근로소득 원천징수영수증 PDF (2026-12-09) — 본인 것 · 확정한 정산만(소득자 보관용). 아니면 「없음」.
import { randomUUID } from 'node:crypto';
import { OFFICE } from '@/config/office';
import { getMe } from '@/lib/auth';
import { deny } from '@/lib/csv-response';
import { earnedReceiptPdf } from '@/lib/payroll/earned-receipt';
import { pdfResponse } from '@/lib/payroll/paper-pdf';
import { payrollAudit } from '@/lib/payroll/staff-data';
import { loadSettlement } from '@/lib/payroll/year-end-data';

export const maxDuration = 60;

export async function GET(req: Request): Promise<Response> {
  const me = await getMe();
  if (!me) return deny(401, 'not_signed_in');
  const id = new URL(req.url).searchParams.get('id') ?? '';
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) return deny(404, 'not_found');
  const k = await loadSettlement(id);
  if (!k || k.employeeId !== me.id || k.state !== 'FINALIZED' || k.isTest !== OFFICE.practiceMode) return deny(404, 'not_found');
  const requestId = randomUUID();
  await payrollAudit({ actorId: me.id, action: 'yearEnd.receipt.self', table: 'payroll_year_end_settlements', subjectId: k.id, employeeId: me.id, requestId });
  const { bytes, file } = await earnedReceiptPdf(k, 1);
  return pdfResponse(bytes, file, `earned_receipt_${k.year}.pdf`, requestId);
}
