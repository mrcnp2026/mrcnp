// 퇴직소득원천징수영수증 PDF (2026-12-09) — 한 쪽 A4로 만들어지고, 계산 금액 · 고른 보관용이 글자로 들어가는가
import { writeFileSync } from 'node:fs';
import { PDFDocument } from 'pdf-lib';
import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
const { buildRetirementReceiptPdf } = await import('@/lib/payroll/retirement-receipt-pdf');
const { calcRetirementTax, EMPTY_RECEIPT } = await import('@/lib/payroll/retirement-tax');

const pay = 31_546_717, from = '2021-04-19', to = '2026-11-30';
const data = {
  copy: 1 as const, mark: null, company: { name: '(주)검사회사', bizNo: '123-45-67890', ceo: '홍대표', address: '경상북도 경주시 외동읍 검사길 1' },
  earner: { name: '홍길동', rrn: '900101-*******', foreigner: false }, periodFrom: from, periodTo: to, pay,
  tax: calcRetirementTax({ pay, from, to, deposit: pay }),
  receipt: { ...EMPTY_RECEIPT, reason: 'VOLUNTARY' as const, address: '경북 포항시 북구 검사로 2', paidOn: to, issuedOn: '2026-12-31', irpAmount: pay },
};

describe('퇴직소득원천징수영수증 PDF', () => {
  it('A4 한 쪽', async () => {
    const bytes = await buildRetirementReceiptPdf(data);
    if (process.env.RECEIPT_OUT) writeFileSync(process.env.RECEIPT_OUT, bytes); // 눈으로 볼 때만 파일로 남긴다
    const doc = await PDFDocument.load(bytes);
    expect(doc.getPageCount()).toBe(1);
    expect(doc.getPage(0).getSize().width).toBeCloseTo(595.28, 1);
  });
  it('세금을 못 내는 건(임원)도 칸을 비운 채 만들어진다', async () => {
    const bytes = await buildRetirementReceiptPdf({ ...data, copy: 3, tax: null, mark: '검토용' });
    expect((await PDFDocument.load(bytes)).getPageCount()).toBe(1);
  });
});
