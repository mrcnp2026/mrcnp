// 퇴직소득원천징수영수증 한 건의 PDF — 관리자 내려받기(api/admin/payroll/retirement/[id]/receipt)와 직원 본인 내려받기(api/payslips/retirement)가 같이 쓴다. 서버 전용.
import 'server-only';
import { getTranslations } from 'next-intl/server';
import { companyName, companyProfile } from '@/lib/company';
import { createAdminClient } from '@/lib/supabase/admin';
import { buildRetirementReceiptPdf, type ReceiptCopy } from './retirement-receipt-pdf';
import type { RetirementCase } from './retirement-data';
import { receiptTax } from './retirement-tax';

export async function receiptPdf(k: RetirementCase, copy: ReceiptCopy): Promise<{ bytes: Uint8Array; file: string }> {
  if (k.amount === null) throw new Error('retirement amount missing');
  const c = createAdminClient();
  const [{ data: p }, { data: ids }, { data: db }, t, co, name] = await Promise.all([
    c.from('profiles').select('name').eq('id', k.employeeId).maybeSingle(),
    // 주민번호는 가려진 값의 앞 6자리만 (원문은 풀지 않는다)
    c.from('payroll_sensitive_records').select('record_kind, masked').eq('employee_id', k.employeeId).eq('active', true).in('record_kind', ['RRN', 'FOREIGN_NO']),
    // ⑩ 확정급여형(DB) 가입일 — 퇴직연금 가입 기록에서
    c.from('payroll_pension_members').select('joined_on').eq('employee_id', k.employeeId).eq('is_test', k.isTest).eq('plan_kind', 'DB').order('joined_on').limit(1).maybeSingle(),
    getTranslations({ locale: 'ko', namespace: 'paperPdf' }),
    companyProfile(),
    companyName(),
  ]);
  const idRow = ids?.find((x) => x.record_kind === 'RRN') ?? ids?.[0];
  const masked = (idRow?.masked as string | undefined) ?? '';
  const who = (p?.name as string | undefined) ?? '';
  const mark = [k.state === 'DRAFT' ? t('draft') : k.state === 'WITHDRAWN' ? t('r.withdrawn') : null, k.isTest ? t('practice') : null].filter(Boolean).join(' · ') || null;
  const bytes = await buildRetirementReceiptPdf({
    copy, mark, company: { name, bizNo: co.bizNo, ceo: co.ceo, address: co.address },
    earner: { name: who, rrn: /^\d{6}-/.test(masked) ? `${masked.slice(0, 6)}-*******` : '', foreigner: idRow?.record_kind === 'FOREIGN_NO' },
    periodFrom: k.periodFrom, periodTo: k.periodTo, pay: k.amount, tax: receiptTax(k.amount, k.periodFrom, k.periodTo, k.receipt), receipt: k.receipt, // 임원은 한도를 넣어야 세금 칸이 찬다
    dbJoinedOn: (db?.joined_on as string | undefined) ?? null,
  });
  return { bytes, file: `퇴직소득원천징수영수증_${who}_${k.periodTo.replace(/-/g, '')}.pdf` };
}
