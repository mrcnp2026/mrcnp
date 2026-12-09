// 근로소득 원천징수영수증 PDF (2026-12-09 급여-82) — 1 · 2쪽, A4. 숫자는 세무사 영수증(2026 귀속 중도퇴사) 값 — 이름 · 주민번호는 가짜
import { writeFileSync } from 'node:fs';
import { PDFDocument } from 'pdf-lib';
import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
const { buildEarnedReceiptPdf } = await import('@/lib/payroll/earned-receipt-pdf');
const { calcYearEnd } = await import('@/lib/payroll/year-end');
type Relation = import('@/lib/payroll/year-end').Relation;

const result = calcYearEnd({
  year: 2026, pay: 64_401_200, bonus: 200_000, nontax: 0, pension: 2_187_900, health: 2_413_840, employment: 581_320, prepaidTax: 4_414_780, prepaidLocal: 441_470,
  self: { birthYear: 1972, disabled: false, womanHead: false, singleParent: false },
  dependents: [[1, 1952], [1, 1951], [4, 2007], [4, 2009]].map(([relation, birthYear]) => ({ relation: relation as Relation, birthYear, disabled: false, lowIncome: true })),
});

describe('근로소득 원천징수영수증 PDF', () => {
  it('A4 세 쪽 (3쪽은 가족 주민번호 칸을 비운다)', async () => {
    const bytes = await buildEarnedReceiptPdf({
      copy: 1, mark: null, issuedOn: '2026-12-31', company: { name: '(주)검사회사', bizNo: '123-45-67890', ceo: '홍대표', address: '경상북도 경주시 외동읍 검사길 1' },
      earner: { name: '홍길동', rrn: '900101-*******', foreigner: false, address: '경북 포항시 북구 검사로 2' }, year: 2026, midyear: true,
      current: { name: '(주)검사회사', bizNo: '123-45-67890', from: '2026-01-01', to: '2026-11-30', pay: 64_401_200, bonus: 200_000, nontax: 0, tax: 4_414_780, local: 441_470 }, previous: [],
      paid: { pension: 2_187_900, health: 2_139_830, ltc: 274_010, employment: 581_320 }, result,
      family: { year: 2026, self: { name: '홍길동' }, dependents: [[1, 1952, '부'], [1, 1951, '모'], [4, 2007, '자1'], [4, 2009, '자2']].map(([relation, birthYear, name]) => ({ relation: relation as Relation, birthYear: birthYear as number, name: name as string, disabled: false, lowIncome: true })) },
    });
    if (process.env.RECEIPT_OUT) writeFileSync(process.env.RECEIPT_OUT, bytes);
    const doc = await PDFDocument.load(bytes);
    expect(doc.getPageCount()).toBe(3);
  });
});
