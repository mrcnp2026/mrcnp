// 퇴직소득원천징수영수증/지급명세서 PDF — 소득세법 시행규칙 [별지 제24호서식(2)] 앞쪽 (2026-12-09 의뢰인: 세무사와 협의한 영수증 그대로 내려받기 · 출력).
// 세무사가 만든 영수증(루트 「퇴직소득원천징수영수증(…).pdf」)의 칸 배치를 따라 그렸다. 뒤쪽(작성방법)은 넣지 않는다.
// ★ 법정 서식이라 칸 이름은 한국어 고정이다(messages/로 옮기지 않는다 — 서식 글자를 바꾸면 안 된다).
// ★ 값은 저장된 퇴직급여 건과 retirement-tax의 계산 그대로 적는다. 주민번호는 앞 6자리만(가려진 값).
// ★ 글꼴에 ①② 같은 동그라미 숫자가 없어 {12}처럼 적은 자리에 동그라미를 직접 그린다.
import 'server-only';
import fontkit from '@pdf-lib/fontkit';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { PDFDocument, rgb as ink, type PDFFont, type PDFPage } from 'pdf-lib'; // 종이에 찍는 먹색 — 화면 색(theme.ts)과 따로다
import type { ReceiptInput, RetirementTax } from './retirement-tax';
import { slim } from './slip-pdf';

export type ReceiptCopy = 1 | 2 | 3; // 소득자 보관용 · 발행자 보관용 · 발행자 보고용
export type ReceiptPdfData = {
  copy: ReceiptCopy; mark: string | null; // 검토용 · 연습 · 거둔 것
  company: { name: string; bizNo: string; ceo: string; address: string };
  earner: { name: string; rrn: string; foreigner: boolean };
  periodFrom: string; periodTo: string; pay: number; tax: RetirementTax | null; receipt: ReceiptInput;
  dbJoinedOn?: string | null; // ⑩ 확정급여형(DB) 퇴직연금 가입일 — 퇴직연금 가입 기록에서
};

export const W = 595.28, H = 841.89, L = 28, R = W - 28;
const INK = ink(0, 0, 0);
export const GREY = ink(0.82, 0.82, 0.82), RED = ink(0.72, 0.1, 0.1);
let serif: Promise<[Buffer, Buffer]> | null = null;
const loadSerif = () => (serif ??= Promise.all(['NanumMyeongjo-Regular.ttf', 'NanumMyeongjo-Bold.ttf'].map((f) => readFile(path.join(process.cwd(), 'src', 'assets', 'fonts', f)))) as Promise<[Buffer, Buffer]>);

const nf = new Intl.NumberFormat('ko-KR');
export const won = (v: number | null | undefined) => (v ? nf.format(v) : ''); // 0 · 빈 값은 칸을 비운다(세무사 영수증과 같게)
export const slash = (d: string | null) => (d ? d.replace(/-/g, '/') : '');
const ymd = (d: string) => `${d.slice(0, 4)}년${d.slice(5, 7)}월${d.slice(8, 10)}일`;

export const buildRetirementReceiptPdf = (d: ReceiptPdfData): Promise<Uint8Array> => formPdf([(g) => layout(d, g)], { title: `퇴직소득원천징수영수증 ${d.earner.name}`, author: d.company.name });

/** 법정 서식 PDF — 쪽마다 그리는 함수. 한 번은 글자만 모으고(쓴 글자만 심는다), 그 글꼴로 다시 그린다. 근로소득 영수증(earned-receipt-pdf)도 쓴다 */
export async function formPdf(pages: ((g: G) => void)[], meta: { title: string; author: string }): Promise<Uint8Array> {
  const seen: string[] = [];
  for (const p of pages) p(recorder(seen));
  const pdf = await PDFDocument.create();
  pdf.registerFontkit(fontkit);
  const [regFile, boldFile] = await loadSerif();
  const used = [...new Set(seen.join(''))].join('') + '0123456789';
  const font = await pdf.embedFont(await slim(regFile, used), { subset: false });
  const bold = await pdf.embedFont(await slim(boldFile, used), { subset: false });
  pdf.setTitle(meta.title);
  pdf.setAuthor(meta.author);
  for (const p of pages) p(draw(pdf.addPage([W, H]), font, bold));
  return pdf.save();
}

export type G = ReturnType<typeof draw>;
const recorder = (seen: string[]): G => {
  const add = (s: string) => void seen.push(s);
  return { text: add, cell: (_x: number, _t: number, _w: number, _h: number, s = '') => add(s), circleAround: (opts: string[]) => add(opts.join(' / ')), bold: undefined as unknown as PDFFont } as unknown as G;
};

function layout(d: ReceiptPdfData, { text, cell, circleAround, bold }: G) {
  const t = d.tax, r = d.receipt;
  const irp = r.irpAmount ?? 0;
  const year = d.periodTo.slice(0, 4);
  const issued = r.issuedOn;

  // ── 머리
  text('[별지 제24호서식(2)] <개정 2026. 5. 22.>', L, 22, { size: 6.5 });
  text('(앞쪽)', R, 22, { size: 6.5, align: 'right' });
  if (d.mark) text(d.mark, L, 12, { size: 8, f: bold, color: RED });
  cell(L, 36, 38, 40, '관리번호', { size: 7 });
  cell(L + 38, 36, 30, 40);
  text('퇴직소득원천징수영수증/지급명세서', 230, 56, { size: 12.5, f: bold, align: 'center' });
  const copies = ['소득자 보관용', '발행자 보관용', '발행자 보고용'].map((s, i) => `[${d.copy === i + 1 ? '√' : ' '}]${s}`).join(' ');
  text(`(${copies})`, 230, 72, { size: 7.5, align: 'center' });
  // 오른쪽 상자: 거주구분 · 내외국인 · 종교 · 거주지국 · 징수의무자구분
  const bx = 382, bl = 66, bh = 11.6;
  const opts: [string, string[], number][] = [['거주구분', ['거주자1', '비거주자2'], 0], ['내 · 외국인', ['내국인1', '외국인9'], d.earner.foreigner ? 1 : 0], ['종교관련종사자 여부', ['여1', '부2'], 1]];
  opts.forEach(([k, parts, sel], i) => {
    cell(bx, 30 + i * bh, bl, bh, k, { size: 6.5 });
    cell(bx + bl, 30 + i * bh, R - bx - bl, bh);
    circleAround(parts, sel, bx + bl + (R - bx - bl) / 2, 30 + i * bh + bh / 2, 7);
  });
  cell(bx, 30 + 3 * bh, bl, bh, '거주지국', { size: 6.5 });
  cell(bx + bl, 30 + 3 * bh, 40, bh, '대한민국', { size: 6.5 });
  cell(bx + bl + 40, 30 + 3 * bh, 48, bh, '거주지국코드', { size: 6.5 });
  cell(bx + bl + 88, 30 + 3 * bh, R - bx - bl - 88, bh, 'KR', { size: 7 });
  cell(bx, 30 + 4 * bh, bl, bh, '징수의무자구분', { size: 6.5 });
  cell(bx + bl, 30 + 4 * bh, R - bx - bl, bh);
  circleAround(['사업장1', '공적연금사업자3'], 0, bx + bl + (R - bx - bl) / 2, 30 + 4 * bh + bh / 2, 7);

  // ── 징수의무자 · 소득자
  const x0 = L + 38, rh = 15;
  let top = 92;
  cell(L, top, 38, rh * 2, '징수\n의무자');
  cell(x0, top, 90, rh, '{1} 사업자등록번호');
  cell(x0 + 90, top, 100, rh, d.company.bizNo, { size: 8 });
  cell(x0 + 190, top, 70, rh, '{2} 법인명(상호)');
  cell(x0 + 260, top, 95, rh, d.company.name, { size: 8 });
  cell(x0 + 355, top, 62, rh, '{3} 대표자(성명)');
  cell(x0 + 417, top, R - x0 - 417, rh, d.company.ceo, { size: 8 });
  top += rh;
  cell(x0, top, 90, rh, '{4} 법인(주민)등록번호');
  cell(x0 + 90, top, 100, rh, '', { fill: GREY });
  cell(x0 + 190, top, 70, rh, '{5} 소재지(주소)');
  cell(x0 + 260, top, R - x0 - 260, rh, d.company.address, { size: 7.5, align: 'left' });
  top += rh;
  cell(L, top, 38, rh * 3, '소득자');
  cell(x0, top, 90, rh, '{6} 성          명');
  cell(x0 + 90, top, 100, rh, d.earner.name, { size: 8 });
  cell(x0 + 190, top, 70, rh, '{7} 주민등록번호');
  cell(x0 + 260, top, R - x0 - 260, rh, d.earner.rrn, { size: 8, align: 'left' });
  top += rh;
  cell(x0, top, 90, rh, '{8} 주          소');
  cell(x0 + 90, top, 265, rh, r.address ?? '', { size: 7.5, align: 'left' });
  cell(x0 + 355, top, 62, rh, '{9} 임원여부');
  cell(x0 + 417, top, R - x0 - 417, rh, `[${r.executive ? '√' : ' '}]여  [${r.executive ? ' ' : '√'}]부`, { size: 7.5 });
  top += rh;
  cell(x0, top, 190, rh, '{10} 확정급여형 퇴직연금제도 가입일', { align: 'left' });
  cell(x0 + 190, top, 165, rh, d.dbJoinedOn ? slash(d.dbJoinedOn) : '', { size: 8 });
  cell(x0 + 355, top, 62, rh, '{11} 2011.12.31 퇴직금', { size: 6.3 });
  cell(x0 + 417, top, R - x0 - 417, rh);
  top += rh + 6;

  // ── 귀속연도 · 퇴직사유
  const yh = 32;
  cell(L, top, 90, yh, '귀  속  연  도');
  cell(L + 90, top, 160, yh);
  text(`${ymd(`${year}-01-01`)}    부터`, L + 170, top + 12, { size: 7.5, align: 'center' });
  text(`${ymd(d.periodTo)}    까지`, L + 170, top + 24, { size: 7.5, align: 'center' });
  cell(L + 250, top, 60, yh, '{12} 퇴직사유');
  cell(L + 310, top, R - L - 310, yh);
  const reasons: [ReceiptInput['reason'], string][] = [['AGE', '정년퇴직'], ['LAYOFF', '정리해고'], ['VOLUNTARY', '자발적 퇴직'], ['EXECUTIVE', '임원퇴직'], ['INTERIM', '중간정산'], ['OTHER', '기 타']];
  reasons.forEach(([k, s], i) => text(`${r.reason === k ? '√' : '□'} ${s}`, L + 320 + (i % 3) * 75, top + 12 + Math.floor(i / 3) * 12, { size: 7.5 }));
  top += yh + 6;

  // ── 퇴직급여 현황
  const c1 = x0 + 145, c2 = c1 + 140, c3 = c2 + 128, rh2 = 14.5;
  cell(L, top, c1 - L, rh2, '근 무 처 구 분');
  cell(c1, top, c2 - c1, rh2, '중간지급 등');
  cell(c2, top, c3 - c2, rh2, '최종');
  cell(c3, top, R - c3, rh2, '정산');
  top += rh2;
  cell(L, top, 38, rh2 * 6, '퇴직\n급여\n현황');
  // 중간지급 등: 같은 해 먼저 받은 퇴직소득(영수증 칸에 넣었을 때만). 정산 = 최종 + 중간지급, 임원은 한도까지
  const ip = r.interimPay && r.interimFrom && r.interimTo ? r.interimPay : 0;
  const total = d.pay + ip, taxable = t?.pay ?? total;
  const payRows: [string, string, string, string, boolean][] = [
    ['{13} 근무처명', ip ? d.company.name : '', d.company.name, '', true],
    ['{14} 사업자등록번호', ip ? d.company.bizNo : '', d.company.bizNo, '', true],
    ['{15} 퇴직급여', won(ip), won(d.pay), won(total), false],
    ['{16} 비과세 퇴직급여', '', '', '', false],
    ['{17} 과세대상 퇴직급여 ({15}-{16})', won(ip), won(d.pay), won(taxable), false],
  ];
  for (const [k, mid, last, sum, grey] of payRows) {
    cell(x0, top, c1 - x0, rh2, k, { align: 'left' });
    cell(c1, top, c2 - c1, rh2, mid, { size: 8, align: grey ? 'center' : 'right' });
    cell(c2, top, c3 - c2, rh2, last, { size: 8, align: grey ? 'center' : 'right' });
    cell(c3, top, R - c3, rh2, sum, { size: 8, align: 'right', fill: grey ? GREY : undefined });
    top += rh2;
  }
  cell(x0, top, c1 - x0, rh2, '{18} 과세이연 여부', { align: 'left' });
  cell(c1, top, c2 - c1, rh2, `[${irp > 0 ? '√' : ' '}]해당   [${irp > 0 ? ' ' : '√'}]미해당`, { size: 7.5 });
  cell(c2, top, R - c2, rh2, '', { fill: GREY });
  top += rh2;

  // ── 근속연수
  const yc = [x0, x0 + 78, x0 + 128, x0 + 178, x0 + 228, x0 + 278, x0 + 323, x0 + 368, x0 + 413, x0 + 458, R];
  const heads = ['구   분', '{19} 입사일', '{20} 기산일', '{21} 퇴사일', '{22} 지급일', '{23} 근속월수', '{24} 제외월수', '{25} 가산월수', '{26} 중복월수', '근속연수'];
  cell(L, top, 38, rh2 * 4, '근속\n연수');
  heads.forEach((h, i) => cell(yc[i], top, yc[i + 1] - yc[i], rh2, h, { size: i ? 6.3 : 7 }));
  top += rh2;
  const nz = (v: number | null | undefined) => (v ? String(v) : '');
  const svc = (k: string, paid: boolean, overlapGrey: boolean, v: (string | null | undefined)[] | null) => {
    const vals = [k, ...(v ?? ['', '', '', '', '', '', '', '', ''])].map((x) => x ?? '');
    vals.forEach((x, i) => cell(yc[i], top, yc[i + 1] - yc[i], rh2, x, { size: i ? 7.5 : 7, align: i ? 'center' : 'left', fill: (i === 8 && overlapGrey) || (i === 4 && !paid) ? GREY : undefined }));
    top += rh2;
  };
  const first = ip && r.interimFrom! < d.periodFrom ? r.interimFrom! : d.periodFrom, last = ip && r.interimTo! > d.periodTo ? r.interimTo! : d.periodTo;
  svc('중간지급 근속연수', true, true, ip && t?.interimMonths ? [slash(r.interimFrom), slash(r.interimFrom), slash(r.interimTo), slash(r.interimPaidOn), String(t.interimMonths), '', '', '', String(Math.ceil(t.interimMonths / 12))] : null);
  svc('최종 근속연수', true, false, t ? [slash(d.periodFrom), slash(d.periodFrom), slash(d.periodTo), slash(r.paidOn), String(t.finalMonths), '', '', '', String(Math.ceil(t.finalMonths / 12))] : null);
  svc('정산 근속연수', false, false, t ? [slash(first), slash(first), slash(last), '', String(t.finalMonths + (t.interimMonths ?? 0)), nz(r.excludedMonths), nz(r.addedMonths), nz(t.overlapMonths), String(t.years)] : null);

  // ── 과세표준 계산 · 퇴직소득 세액계산 (계산 내용 | 금액)
  const lx = L + 80, vx = c2;
  const calc = (label: string, rows: [string, number | null | undefined][]) => {
    cell(L, top, lx - L, rh2 * (rows.length + 1), label);
    cell(lx, top, vx - lx, rh2, '계 산 내 용');
    cell(vx, top, R - vx, rh2, '금 액');
    top += rh2;
    for (const [k, v] of rows) {
      cell(lx, top, vx - lx, rh2, k, { align: 'left' });
      cell(vx, top, R - vx, rh2, won(v), { size: 8, align: 'right' });
      top += rh2;
    }
  };
  calc('과세표준\n계산', [['{28} 퇴직소득({17})', taxable], ['{29} 근속연수공제', t?.yearsDeduction], ['{30} 환산급여[({28}-{29})×12배/정산근속연수]', t?.converted], ['{31} 환산급여별공제', t?.convertedDeduction], ['{32} 퇴직소득과세표준({30}-{31})', t?.base]]);
  calc('퇴직소득\n세액계산', [['{33} 환산산출세액({32}×세율)', t?.convertedTax], ['{34} 퇴직소득 산출세액({33}×정산근속연수/12배)', t?.incomeTax], ['{35} 세액공제', null], ['{36} 기납부(또는 기과세이연) 세액', t?.prepaidTax], ['{37} 신고대상세액({34}-{35}-{36})', t?.reportTax]]);

  // ── 이연퇴직소득세액계산
  const ic = [x0, x0 + 80, x0 + 142, x0 + 202, x0 + 264, x0 + 312, x0 + 380, x0 + 440, R];
  cell(L, top, 38, rh2 * 5, '이연\n퇴직\n소득\n세액\n계산', { size: 6.5 });
  cell(ic[0], top, ic[1] - ic[0], rh2 * 2, '{38} 신고대상세액({37})');
  cell(ic[1], top, ic[6] - ic[1], rh2, '연금계좌 입금내역');
  cell(ic[6], top, ic[7] - ic[6], rh2 * 2, '{40} 퇴직급여({17})');
  cell(ic[7], top, R - ic[7], rh2 * 2, '{41} 이연 퇴직소득세\n({38}×{39}/{40})', { size: 6.3 });
  ['연금계좌취급자', '사업자등록번호', '계좌번호', '입금일', '{39} 계좌입금금액'].forEach((h, i) => cell(ic[i + 1], top + rh2, ic[i + 2] - ic[i + 1], rh2, h, { size: 6.5 }));
  top += rh2 * 2;
  cell(ic[0], top, ic[1] - ic[0], rh2 * 3, won(t?.reportTax), { size: 8 });
  const acc = irp > 0 ? [r.irpInstitution ?? '', r.irpBizNo ?? '', r.irpAccount ?? '', slash(r.irpDepositedOn), won(irp)] : ['', '', '', '', ''];
  acc.forEach((v, i) => cell(ic[i + 1], top, ic[i + 2] - ic[i + 1], rh2, v, { size: i === 4 ? 8 : 6.5, align: i === 4 ? 'right' : 'center' }));
  for (let i = 1; i < 6; i++) cell(ic[i], top + rh2, ic[i + 1] - ic[i], rh2);
  cell(ic[1], top + rh2 * 2, ic[5] - ic[1], rh2, '{42} 합계');
  cell(ic[5], top + rh2 * 2, ic[6] - ic[5], rh2, won(irp), { size: 8, align: 'right' });
  cell(ic[6], top, ic[7] - ic[6], rh2 * 3, won(taxable), { size: 8 });
  cell(ic[7], top, R - ic[7], rh2 * 3, irp > 0 ? won(t?.deferredIncomeTax) : '', { size: 8 });
  top += rh2 * 3;

  // ── 납부명세
  const pc = [x0, x0 + 150, x0 + 225, x0 + 300, x0 + 360, x0 + 420, R];
  const lastH = 20, payH = rh2 * 4 + lastH;
  cell(L, top, 38, payH, '납\n부\n명\n세');
  ['구   분', '소득세', '지방소득세', '농어촌특별세', '계'].forEach((h, i) => cell(pc[i], top, pc[i + 1] - pc[i], rh2, h));
  cell(pc[5], top, R - pc[5], rh2 * 2, '부표 작성 여부', { f: bold });
  cell(pc[5], top + rh2 * 2, R - pc[5], payH - rh2 * 2, '※(뒤쪽) 작성방법 제\n13호에 해당하는\n경우 "○" 표시를\n합니다.', { size: 5.5 });
  top += rh2;
  const sum3 = (a?: number, b?: number) => ((a ?? 0) + (b ?? 0)) || null;
  const pays: [string, number | undefined, number | undefined, number][] = [
    ['{43} 신고대상세액({37})', t?.reportTax, t?.localTax, rh2],
    ['{44} 이연퇴직소득세({41})', irp > 0 ? t?.deferredIncomeTax : undefined, irp > 0 ? t?.deferredLocalTax : undefined, rh2],
    ['{45} 기원천징수세액', undefined, undefined, rh2],
    ['{46} 차감원천징수세액\n({43}-{44} 또는 -{45})', t?.withheldIncomeTax, t?.withheldLocalTax, lastH],
  ];
  for (const [k, a, b, h] of pays) {
    cell(pc[0], top, pc[1] - pc[0], h, k, { align: 'left', size: 6.8 });
    cell(pc[1], top, pc[2] - pc[1], h, won(a), { size: 8, align: 'right' });
    cell(pc[2], top, pc[3] - pc[2], h, won(b), { size: 8, align: 'right' });
    cell(pc[3], top, pc[4] - pc[3], h, '');
    cell(pc[4], top, pc[5] - pc[4], h, won(sum3(a, b)), { size: 8, align: 'right' });
    top += h;
  }

  // ── 끝
  text('위의 원천징수세액(퇴직소득)을 정히 영수(지급)합니다.', L, top + 12, { size: 8 });
  text(issued ? `${issued.slice(0, 4)}   년    ${Number(issued.slice(5, 7))}  월    ${Number(issued.slice(8, 10))}  일` : '        년        월        일', R - 10, top + 26, { size: 8.5, align: 'right' });
  text('징수(보고)의무자', 300, top + 66, { size: 8.5 });
  text(d.company.name, 410, top + 60, { size: 8, align: 'center' });
  text(d.company.ceo, 410, top + 72, { size: 8, align: 'center' });
  text('(서명 또는 인)', R - 10, top + 66, { size: 8.5, align: 'right' });
  text(`${d.earner.name}     귀하`, L + 20, top + 96, { size: 9.5, f: bold });
  cell(L, top + 106, R - L, 0); // 높이 0인 칸 = 가로줄
  text('210mm×297mm[백상지80g/m² 또는 중질지80g/m²]', R, top + 116, { size: 6.5, align: 'right' });
}

function draw(page: PDFPage, font: PDFFont, bold: PDFFont) {
  type O = { size?: number; f?: PDFFont; color?: ReturnType<typeof ink>; align?: 'left' | 'center' | 'right' };
  // {12} → 동그라미 숫자. 글자 조각과 동그라미를 차례로 놓는다
  const parts = (s: string) => s.split(/(\{\d+\})/).filter(Boolean);
  const CIRCLE = (size: number) => size * 1.25;
  const widthOf = (s: string, size: number, f: PDFFont) => parts(s).reduce((w, p) => w + (/^\{\d+\}$/.test(p) ? CIRCLE(size) + 1 : f.widthOfTextAtSize(p, size)), 0);
  const rich = (s: string, x: number, top: number, o: O = {}) => {
    const size = o.size ?? 7, f = o.f ?? font, color = o.color ?? INK;
    let cx = o.align === 'center' ? x - widthOf(s, size, f) / 2 : o.align === 'right' ? x - widthOf(s, size, f) : x;
    const y = H - top - size * 0.35; // top = 글자 줄의 가운데
    for (const p of parts(s)) {
      const m = /^\{(\d+)\}$/.exec(p);
      if (m) {
        const r = CIRCLE(size) / 2, n = m[1], ns = n.length > 1 ? size * 0.55 : size * 0.7;
        page.drawCircle({ x: cx + r, y: H - top, size: r, borderColor: color, borderWidth: 0.4 });
        page.drawText(n, { x: cx + r - font.widthOfTextAtSize(n, ns) / 2, y: H - top - ns * 0.36, size: ns, font, color });
        cx += r * 2 + 1;
      } else {
        page.drawText(p, { x: cx, y, size, font: f, color });
        cx += f.widthOfTextAtSize(p, size);
      }
    }
  };
  const text = (s: string, x: number, top: number, o: O = {}) => rich(s, x, top, o);
  /** 칸: 테두리 + 글자(여러 줄이면 \n). 칸보다 길면 글자를 줄인다 */
  const cell = (x: number, top: number, w: number, h: number, s = '', o: O & { fill?: ReturnType<typeof ink> } = {}) => {
    page.drawRectangle({ x, y: H - top - h, width: w, height: h, color: o.fill, borderColor: INK, borderWidth: 0.5 });
    if (!s) return;
    const lines = s.split('\n'), f = o.f ?? font;
    let size = o.size ?? 7;
    while (size > 4.5 && Math.max(...lines.map((l) => widthOf(l, size, f))) > w - 5) size -= 0.25;
    const lh = size * 1.25, first = top + h / 2 - ((lines.length - 1) * lh) / 2;
    const align = o.align ?? 'center', ax = align === 'left' ? x + 3 : align === 'right' ? x + w - 3 : x + w / 2;
    lines.forEach((l, i) => rich(l, ax, first + i * lh, { ...o, size, align }));
  };
  /** 「a / b」를 적고 고른 쪽에 타원을 두른다 */
  const circleAround = (opts: string[], sel: number, cx: number, top: number, size: number) => {
    const sep = ' / ', full = opts.join(sep), w = font.widthOfTextAtSize(full, size);
    let x = cx - w / 2;
    rich(full, cx, top, { size, align: 'center' });
    for (let i = 0; i < sel; i++) x += font.widthOfTextAtSize(opts[i] + sep, size);
    const ow = font.widthOfTextAtSize(opts[sel], size);
    page.drawEllipse({ x: x + ow / 2, y: H - top, xScale: ow / 2 + 3, yScale: size * 0.75, borderColor: INK, borderWidth: 0.5 });
  };
  return { text, cell, circleAround, bold };
}
