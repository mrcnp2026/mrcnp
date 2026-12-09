// 중도퇴사 정산 한 건의 근로소득 원천징수영수증 PDF — 관리자(api/admin/payroll/year-end/[id]/receipt) · 직원 본인(api/payslips/year-end)이 같이 쓴다. 서버 전용.
import 'server-only';
import { getTranslations } from 'next-intl/server';
import { companyName, companyProfile } from '@/lib/company';
import { createAdminClient } from '@/lib/supabase/admin';
import { buildEarnedReceiptPdf, type EarnedWork } from './earned-receipt-pdf';
import type { ReceiptCopy } from './retirement-receipt-pdf';
import type { Settlement } from './year-end-data';

export async function earnedReceiptPdf(k: Settlement, copy: ReceiptCopy): Promise<{ bytes: Uint8Array; file: string }> {
  const c = createAdminClient();
  const [{ data: p }, { data: ids }, t, co, name] = await Promise.all([
    c.from('profiles').select('name').eq('id', k.employeeId).maybeSingle(),
    c.from('payroll_sensitive_records').select('record_kind, masked').eq('employee_id', k.employeeId).eq('active', true).in('record_kind', ['RRN', 'FOREIGN_NO']),
    getTranslations({ locale: 'ko', namespace: 'paperPdf' }),
    companyProfile(),
    companyName(),
  ]);
  const idRow = ids?.find((x) => x.record_kind === 'RRN') ?? ids?.[0];
  const masked = (idRow?.masked as string | undefined) ?? '';
  const who = (p?.name as string | undefined) ?? '';
  const inc = k.income, before = inc.prior.filter((x) => x.source === 'BEFORE_APP');
  const add = (f: (x: (typeof before)[number]) => number) => before.reduce((a, x) => a + f(x), 0);
  // 주(현) = 앱 명세 + 앱 이전 달(우리 회사). 종(전) = 종전 근무지
  const current: EarnedWork = {
    name, bizNo: co.bizNo, from: k.periodFrom, to: k.periodTo,
    pay: inc.app.pay + add((x) => x.pay), bonus: inc.app.bonus + add((x) => x.bonus), nontax: inc.app.nontax + add((x) => x.nontax),
    tax: inc.app.incomeTax + add((x) => x.incomeTax), local: inc.app.localTax + add((x) => x.localTax),
  };
  const previous: EarnedWork[] = inc.prior.filter((x) => x.source === 'PREVIOUS_EMPLOYER').slice(0, 2).map((x) => ({ name: x.companyName ?? '', bizNo: x.bizNo ?? '', from: x.periodFrom, to: x.periodTo, pay: x.pay, bonus: x.bonus, nontax: x.nontax, tax: x.incomeTax, local: x.localTax }));
  const mark = [k.state === 'DRAFT' ? t('draft') : k.state === 'WITHDRAWN' ? t('r.withdrawn') : null, k.isTest ? t('practice') : null].filter(Boolean).join(' · ') || null;
  const sumPrior = (f: (x: (typeof inc.prior)[number]) => number) => inc.prior.reduce((a, x) => a + f(x), 0);
  const bytes = await buildEarnedReceiptPdf({
    copy, mark, issuedOn: k.extra.issuedOn, company: { name, bizNo: co.bizNo, ceo: co.ceo, address: co.address },
    earner: { name: who, rrn: /^\d{6}-/.test(masked) ? `${masked.slice(0, 6)}-*******` : '', foreigner: idRow?.record_kind === 'FOREIGN_NO', address: k.extra.address },
    year: k.year, midyear: true, current, previous,
    // 아래 줄 4대보험: 앱 명세는 건강 · 장기요양을 나눠 갖고, 손 입력 소득은 건강에 장기요양이 들어 있다
    paid: { pension: inc.app.pension + sumPrior((x) => x.pension), health: inc.app.health + sumPrior((x) => x.health), ltc: inc.app.ltc, employment: inc.app.employment + sumPrior((x) => x.employment) },
    result: k.result,
    family: { year: k.year, self: { name: who }, dependents: k.input.dependents }, // 3쪽 — 정산에 쓴 부양가족(이름은 신고한 값)
  });
  return { bytes, file: `근로소득원천징수영수증_${who}_${k.year}.pdf` };
}
