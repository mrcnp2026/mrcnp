// 근로소득 원천징수영수증/지급명세서 PDF — 소득세법 시행규칙 [별지 제24호서식(1)] 1 · 2 · 3쪽 (2026-12-09 급여-82).
// 3쪽(소득 · 세액공제 명세)은 가족 주민번호 칸을 비운다 — 가족 주민번호는 받지 않는다(2026-12-09 의뢰인). 국세청 제출(보고용)은 세무사.
// 고객사가 준 세무사 영수증(루트 「강호수근로소득.pdf」)의 칸 배치를 따라 그렸다. 값은 year-end.ts 정산 결과 그대로 — 여기서 다시 계산하지 않는다.
// ★ 법정 서식이라 칸 이름은 한국어 고정(messages/로 옮기지 않는다). 주민번호는 가려진 값(앞 6자리)만. 로마 숫자는 글꼴에 없어 I~IV로 적는다.
import 'server-only';
import type { ReceiptCopy } from './retirement-receipt-pdf';
import { formPdf, GREY, L, R, RED, won, type G } from './retirement-receipt-pdf';
import { eligible, type Dependent, type YearEndResult } from './year-end';

export type EarnedWork = { name: string; bizNo: string; from: string; to: string; pay: number; bonus: number; nontax: number; tax: number; local: number };
export type EarnedReceiptData = {
  copy: ReceiptCopy; mark: string | null; issuedOn: string | null;
  company: { name: string; bizNo: string; ceo: string; address: string };
  earner: { name: string; rrn: string; foreigner: boolean; address: string | null };
  year: number; midyear: boolean; // 연말정산 구분: 중도퇴사면 true
  current: EarnedWork;            // 주(현) — 우리 회사(앱 이전 달 포함)
  previous: EarnedWork[];         // 종(전) — 최대 2곳
  paid: { pension: number; health: number; ltc: number; employment: number }; // 직원이 낸 4대보험 (아래 줄 · 공제 금액)
  result: YearEndResult;
  family?: { year: number; self: { name: string }; dependents: readonly (Dependent & { name?: string })[] }; // 3쪽 — 정산에 쓴 부양가족
};

const pct = (r: YearEndResult) => (r.totalPay > 0 ? `${(Math.round((r.decidedTax / r.totalPay) * 1000) / 10).toFixed(1)}%` : '');
const dot = (d: string) => d.replace(/-/g, '.');

export const buildEarnedReceiptPdf = (d: EarnedReceiptData): Promise<Uint8Array> =>
  formPdf([(g) => page1(d, g), (g) => page2(d, g), (g) => page3(d, g)], { title: `근로소득원천징수영수증 ${d.earner.name} ${d.year}`, author: d.company.name });

function page1(d: EarnedReceiptData, { text, cell, circleAround, bold }: G) {
  const r = d.result;
  text('■ 소득세법 시행규칙 [별지 제24호서식(1)] <개정 2026. 3. 20.>', L, 22, { size: 6.5 });
  text('(1쪽)', R, 22, { size: 6.5, align: 'right' });
  if (d.mark) text(d.mark, L, 12, { size: 8, f: bold, color: RED });
  // ── 머리: 관리번호 · 제목 · 오른쪽 9칸
  cell(L, 30, 300, 112);
  cell(L + 8, 52, 24, 34, '관리\n번호', { size: 7 });
  cell(L + 32, 52, 34, 34);
  text('[√]  근로소득  원천징수영수증', 200, 58, { size: 12, f: bold, align: 'center' });
  text('[  ]  근로소득  지 급 명 세 서', 200, 80, { size: 12, f: bold, align: 'center' });
  text(`(${['소득자 보관용', '발행자 보관용', '발행자 보고용'].map((s, i) => `[${d.copy === i + 1 ? '√' : ' '}]${s}`).join(' ')})`, 200, 104, { size: 7.5, align: 'center' });
  const bx = L + 300, bw = R - bx, bh = 112 / 9, lw = 108;
  const right: [string, string[] | string, number][] = [
    ['거주구분', ['거주자1', '비거주자2'], 0], ['거주지국 대한민국 · 코드 KR', '', -1], ['내, 외국인', ['내국인1', '외국인9'], d.earner.foreigner ? 1 : 0],
    ['외국인단일세율적용', ['여1', '부2'], 1], ['외국법인소속 파견근로자여부', ['여1', '부2'], 1], ['종교관련종사자여부', ['여1', '부2'], 1],
    ['국적 대한민국 · 코드 KR', '', -1], ['세대주여부', '세대주1, 세대원2', -1], ['연말정산구분', ['계속근로1', '중도퇴사2'], d.midyear ? 1 : 0],
  ];
  right.forEach(([k, v, sel], i) => {
    const top = 30 + i * bh;
    cell(bx, top, lw, bh, k, { size: 6 });
    cell(bx + lw, top, bw - lw, bh, typeof v === 'string' ? v : '', { size: 6 });
    if (typeof v !== 'string') circleAround(v, sel, bx + lw + (bw - lw) / 2, top + bh / 2, 6);
  });
  // ── 징수의무자 · 소득자
  const x0 = L + 34, rh = 15, half = (R - x0) / 2;
  let top = 146;
  cell(L, top, 34, rh * 4, '징 수\n의무자', { size: 7 });
  const pair = (k1: string, v1: string, k2: string, v2: string, grey2 = false) => {
    cell(x0, top, 90, rh, k1, { align: 'left' });
    cell(x0 + 90, top, half - 90, rh, v1, { size: 8, align: 'left' });
    cell(x0 + half, top, 90, rh, k2, { align: 'left' });
    cell(x0 + half + 90, top, half - 90, rh, v2, { size: 8, align: 'left', fill: grey2 ? GREY : undefined });
    top += rh;
  };
  pair('{1} 법인명(상호)', d.company.name, '{2} 대표자(성 명)', d.company.ceo);
  pair('{3} 사업자등록번호', d.company.bizNo, '{4} 주민등록번호', '', true);
  pair('{3}-1 사업자단위과세자 여부', '', '{3}-2 종사업장 일련번호', '');
  circleAround(['여1', '부2'], 1, x0 + 90 + (half - 90) / 2, top - rh / 2, 7);
  cell(x0, top, 90, rh, '{5} 소재지(주소)', { align: 'left' });
  cell(x0 + 90, top, R - x0 - 90, rh, d.company.address, { size: 7.5, align: 'left' });
  top += rh;
  cell(L, top, 34, rh * 2, '소득자', { size: 7 });
  pair('{6} 성 명', d.earner.name, '{7} 주민(외국인)등록번호', d.earner.rrn);
  cell(x0, top, 90, rh, '{8} 주 소', { align: 'left' });
  cell(x0 + 90, top, R - x0 - 90, rh, d.earner.address ?? '', { size: 7.5, align: 'left' });
  top += rh;

  // ── Ⅰ 근무처별 소득명세
  const cols = [x0, x0 + 118, x0 + 208, x0 + 288, x0 + 368, x0 + 438, R];
  const rh1 = 14;
  const works = [d.current, d.previous[0], d.previous[1]];
  const sum = (f: (w: EarnedWork) => number) => works.reduce((a, w) => a + (w ? f(w) : 0), 0);
  const rows1: [string, (w: EarnedWork) => string, string][] = [
    ['{9} 근 무 처 명', (w) => w.name, ''],
    ['{10} 사업자등록번호', (w) => w.bizNo, ''],
    ['{11} 근 무 기 간', (w) => `${dot(w.from)} ~ ${dot(w.to)}`, ''],
    ['{12} 감 면 기 간', () => '~', ''],
    ['{13} 급 여', (w) => won(w.pay - w.nontax), won(sum((w) => w.pay - w.nontax))],
    ['{14} 상 여', (w) => won(w.bonus), won(sum((w) => w.bonus))],
    ['{15} 인 정 상 여', () => '', ''],
    ['{15}-1 주식매수선택권 행사이익', () => '', ''],
    ['{15}-2 우리사주조합 인출금', () => '', ''],
    ['{15}-3 임원 퇴직소득금액 한도초과액', () => '', ''],
    ['{15}-4 직무발명보상금', () => '', ''],
    ['{16} 계', (w) => won(w.pay - w.nontax + w.bonus), won(r.totalPay)],
  ];
  cell(L, top, 34, rh1 * (rows1.length + 1), 'I\n근무처별\n소득명세', { size: 6.5 });
  ['구 분', '주(현)', '종(전)', '종(전)', '{16}-1 납세조합', '합 계'].forEach((h, i) => cell(cols[i], top, cols[i + 1] - cols[i], rh1, h, { size: 7 }));
  top += rh1;
  for (const [k, f, total] of rows1) {
    cell(cols[0], top, cols[1] - cols[0], rh1, k, { align: 'left', size: 6.8 });
    works.forEach((w, i) => cell(cols[i + 1], top, cols[i + 2] - cols[i + 1], rh1, w ? f(w) : '', { size: 7, align: k.includes('기 간') || k.includes('명') || k.includes('번호') ? 'center' : 'right', f: k.startsWith('{16}') ? bold : undefined }));
    cell(cols[4], top, cols[5] - cols[4], rh1, '');
    cell(cols[5], top, R - cols[5], rh1, total, { size: 7.5, align: 'right', f: bold });
    top += rh1;
  }

  // ── Ⅱ 비과세 및 감면소득 명세 (비과세 합계만 — 항목별 코드는 세무사)
  const blank = 9, rh2 = 12;
  cell(L, top, 34, rh2 * (blank + 2), 'II\n비과세\n및\n감면소득\n명세', { size: 6.5 });
  for (let i = 0; i < blank; i++) cols.slice(0, -1).forEach((x, c) => cell(x, top + i * rh2, cols[c + 1] - x, rh2));
  top += rh2 * blank;
  cell(cols[0], top, cols[1] - cols[0], rh2, '{20} 비과세소득 계', { align: 'left', size: 6.8 });
  works.forEach((w, i) => cell(cols[i + 1], top, cols[i + 2] - cols[i + 1], rh2, w ? won(w.nontax) : '', { size: 7, align: 'right' }));
  cell(cols[4], top, cols[5] - cols[4], rh2, '');
  cell(cols[5], top, R - cols[5], rh2, won(sum((w) => w.nontax)), { size: 7, align: 'right' });
  top += rh2;
  cell(cols[0], top, cols[1] - cols[0], rh2, '{20}-1 감면소득 계', { align: 'left', size: 6.8 });
  cols.slice(1, -1).forEach((x, c) => cell(x, top, cols[c + 2] - x, rh2));
  top += rh2;

  // ── Ⅲ 세액명세
  const tc = [x0, x0 + 230, x0 + 320, x0 + 410, R], rh3 = 15;
  const prevTax = d.previous.reduce((a, w) => a + w.tax, 0), prevLocal = d.previous.reduce((a, w) => a + w.local, 0);
  const rows3: [string, number | null, number | null, number][] = [
    ['{73} 결 정 세 액', r.decidedTax, r.decidedLocal, rh3],
    ['기납부 세액 {74} 종(전) 근무지 (결정세액란의 세액을 적습니다)', prevTax || null, prevLocal || null, rh3 * 1.4],
    ['기납부 세액 {75} 주(현) 근무지', d.current.tax, d.current.local, rh3],
    ['{76} 납부특례세액', null, null, rh3],
    ['{77} 차감징수세액({73}-{74}-{75}-{76})', r.diffTax, r.diffLocal, rh3],
  ];
  cell(L, top, 34, rh3 * 5.4 + rh3, 'III\n세액\n명세', { size: 6.5 });
  ['구 분', '{79} 소 득 세', '{80} 지방소득세', '{81} 농어촌특별세'].forEach((h, i) => cell(tc[i], top, tc[i + 1] - tc[i], rh3, h));
  top += rh3;
  for (const [k, a, b, h] of rows3) {
    cell(tc[0], top, tc[1] - tc[0], h, k, { align: 'left', size: 6.8 });
    cell(tc[1], top, tc[2] - tc[1], h, a === null ? '' : won(a) || '0', { size: 8, align: 'right' });
    cell(tc[2], top, tc[3] - tc[2], h, b === null ? '' : won(b) || '0', { size: 8, align: 'right' });
    cell(tc[3], top, tc[4] - tc[3], h, '');
    top += h;
  }

  // ── 끝
  text('위의 원천징수액(근로소득)을 정히 영수(지급)합니다.', L + 20, top + 12, { size: 8.5 });
  const iss = d.issuedOn;
  text(iss ? `${iss.slice(0, 4)}   년    ${Number(iss.slice(5, 7))}  월    ${Number(iss.slice(8, 10))}  일` : '        년        월        일', R - 10, top + 28, { size: 8.5, align: 'right' });
  const ins: [string, number][] = [['국민건강보험료', d.paid.health], ['장기요양보험료', d.paid.ltc], ['고 용 보 험 료', d.paid.employment], ['국민연금보험료', d.paid.pension]];
  ins.forEach(([k, v], i) => text(`${k}: ${won(v) || '0'} 원`, L + 10 + (i % 2) * 150, top + 28 + Math.floor(i / 2) * 12, { size: 7.5 }));
  text(d.company.name, 410, top + 44, { size: 8, align: 'center' });
  text('징수(보고)의무자', 300, top + 58, { size: 8.5 });
  text(d.company.ceo, 410, top + 58, { size: 8, align: 'center' });
  text('(서명 또는 인)', R - 10, top + 58, { size: 8.5, align: 'right' });
  text(`${d.earner.name}     귀하`, L + 120, top + 76, { size: 9.5, f: bold });
  text('210mm×297mm[백상지80g/m²]', R, top + 90, { size: 6.5, align: 'right' });
}

function page2(d: EarnedReceiptData, { text, cell, bold }: G) {
  const r = d.result, p = r.personal, c = r.credits;
  text('(2쪽)', R, 22, { size: 6.5, align: 'right' });
  if (d.mark) text(d.mark, L, 12, { size: 8, f: bold, color: RED });
  const mid = (L + R) / 2, sec = 16, grp = 40, val = 70, rh = 22;
  // 쪽 왼쪽 띠: Ⅳ 정산명세
  cell(L, 30, sec, rh * 27, 'IV\n정\n산\n명\n세', { size: 7, f: bold });
  type Row = [string, string, number | string | null];
  const side = (x1: number, x2: number, rows: Row[]) => {
    let top = 30;
    let i = 0;
    while (i < rows.length) {
      const g = rows[i][0];
      let n = 1;
      while (g && i + n < rows.length && rows[i + n][0] === g) n++;
      if (g) cell(x1, top, grp, rh * n, g, { size: 6.3 });
      for (let k = 0; k < n; k++) {
        const [, label, v] = rows[i + k];
        const lx = g ? x1 + grp : x1;
        cell(lx, top, x2 - val - lx, rh, label, { align: 'left', size: 6.8 });
        cell(x2 - val, top, val, rh, typeof v === 'number' ? won(v) : (v ?? ''), { size: 7.5, align: 'right' });
        top += rh;
      }
      i += n;
    }
  };
  side(L + sec, mid, [
    ['', '{21} 총급여({16}, 다만 외국인단일세율 적용 시 연간 근로소득)', r.totalPay],
    ['', '{22} 근로소득공제', r.earnedDeduction],
    ['', '{23} 근로소득금액', r.earnedIncome],
    ['기본공제', '{24} 본 인', p.self],
    ['기본공제', '{25} 배 우 자', p.spouse],
    ['기본공제', `{26} 부양가족( ${p.dependentCount} 명)`, p.dependents],
    ['추가공제', `{27} 경로우대( ${p.seniorCount} 명)`, p.senior],
    ['추가공제', `{28} 장 애 인( ${p.disabledCount} 명)`, p.disabled],
    ['추가공제', '{29} 부 녀 자', p.womanHead],
    ['추가공제', '{30} 한부모가족', p.singleParent],
    ['연금보험료\n공제', '{31} 국민연금보험료', r.pension],
    ['연금보험료\n공제', '{32} 공적연금보험료 공제', null],
    ['특별소득\n공제', '{33} 보험료 가. 건강보험료(노인장기요양보험료 포함)', r.special ? d.paid.health + d.paid.ltc : null],
    ['특별소득\n공제', '{33} 보험료 나. 고용보험료', r.special ? d.paid.employment : null],
    ['특별소득\n공제', '{34} 주택자금', null],
    ['특별소득\n공제', '{35} 계', r.insurance],
    ['', '{36} 차감소득금액', r.base],
    ['그 밖의\n소득공제', '{37} 개인연금저축', null],
    ['그 밖의\n소득공제', '{38} 소기업 · 소상공인 공제부금', null],
    ['그 밖의\n소득공제', '{39} 주택마련저축 소득공제', null],
    ['그 밖의\n소득공제', '{40} 투자조합출자 등', null],
    ['그 밖의\n소득공제', '{41} 신용카드 등 사용액', null],
    ['그 밖의\n소득공제', '{42} 우리사주조합 출연금', null],
    ['그 밖의\n소득공제', '{43} 고용유지 중소기업 근로자', null],
    ['그 밖의\n소득공제', '{44} 청년형 장기집합투자증권저축', null],
    ['그 밖의\n소득공제', '{45} 그 밖의 소득공제 계', null],
    ['', '{46} 소득공제 종합한도 초과액', null],
  ]);
  side(mid, R, [
    ['', '{47} 종합소득 과세표준', r.base],
    ['', '{48} 산 출 세 액', r.calculatedTax],
    ['세액감면', '{49} 「소득세법」', null],
    ['세액감면', '{50} 「조세특례제한법」({51} 제외)', null],
    ['세액감면', '{51} 「조세특례제한법」 제30조', null],
    ['세액감면', '{52} 조세조약', null],
    ['세액감면', '{53} 세액감면 계', null],
    ['세액공제', '{54} 근로소득', c.earned],
    ['세액공제', '{55} 혼인세액공제', null],
    ['세액공제', `{56} 자녀 — 공제대상자녀( ${c.childCount} 명)`, c.child],
    ['세액공제', '{56} 자녀 — 출산 · 입양자( 0 명)', null],
    ['세액공제', '{57}~{59}-1 연금계좌', null],
    ['세액공제', '{60} 보험료(보장성 · 장애인전용)', null],
    ['세액공제', '{61} 의료비', null],
    ['세액공제', '{62} 교육비', null],
    ['세액공제', '{63} 기부금', null],
    ['세액공제', '{64} 특별세액공제 계', null],
    ['세액공제', '{65} 표준세액공제', c.standard],
    ['세액공제', '{66} 납세조합공제', null],
    ['세액공제', '{67} 주택차입금', null],
    ['세액공제', '{68} 외국납부', null],
    ['세액공제', '{69} 월세액', null],
    ['세액공제', '{70} 세액공제 계', c.total],
    ['', '{71} 결정세액({48}-{53}-{70})', r.decidedTax],
    ['', '{80} 실효세율(%)({71}/{21})×100', pct(r)],
  ]);
  text('210mm×297mm[백상지80g/m²]', R, 30 + rh * 27 + 12, { size: 6.5, align: 'right' });
}

// 3쪽: ⑯소득 · 세액공제 명세 — 사람마다 두 줄(국세청 / 기타). 회사가 가진 자료(건강 · 고용보험)는 본인 「기타」 줄에. 주민번호 칸은 비운다
function page3(d: EarnedReceiptData, { text, cell, bold }: G) {
  const r = d.result, fam = d.family;
  text('(3쪽)', R, 22, { size: 6.5, align: 'right' });
  if (d.mark) text(d.mark, L, 12, { size: 8, f: bold, color: RED });
  let top = 30;
  cell(L, top, R - L, 16, '{76} 소득 · 세액공제 명세 [인적공제항목은 해당란에 "○" 표시(장애인 해당 시 해당 코드를 기재)를 하며, 각종 소득 · 세액공제 항목은 공제를 위하여 실제 지출한 금액을 적습니다.]', { size: 6.3, align: 'left', fill: GREY });
  top += 16;
  // 칸: 관계 · 성명 | 기본 · 경로 · 혼인 · 출산 | 자료구분 | 보험료 건강 · 고용 · 보장성 · 장애인전용 | 의료비 일반 · 미숙아 · 난임 · 65세이상 등 · 실손 | 교육비 일반 · 장애인
  const x = [L, L + 22, L + 88, L + 106, L + 124, L + 140, L + 156, L + 180, L + 226, L + 266, L + 296, L + 326, L + 356, L + 386, L + 416, L + 446, L + 476, L + 506, R];
  const heads2 = ['관계\n코드', '성 명', '기본\n공제', '경로\n우대', '혼인', '출산\n입양', '자료\n구분', '건강', '고용', '보장성', '장애인\n전용', '일반', '미숙아 ·\n선천성', '난임\n시술비', '65세이상 ·\n장애인 등', '실손의료\n보험금', '일반', '장애인\n특수교육'];
  const hh = 26;
  cell(L, top, x[2] - L, 13, '인적공제 항목', { size: 6.5 });
  cell(x[2], top, x[6] - x[2], 13, '', {});
  cell(x[6], top, R - x[6], 13, '각종 소득공제 · 세액공제 항목', { size: 6.5 });
  top += 13;
  cell(x[7], top, x[11] - x[7], 11, '보험료', { size: 6 });
  cell(x[11], top, x[16] - x[11], 11, '의료비', { size: 6 });
  cell(x[16], top, R - x[16], 11, '교육비', { size: 6 });
  heads2.forEach((h, i) => cell(x[i], i >= 7 ? top + 11 : top, x[i + 1] - x[i], i >= 7 ? hh - 11 : hh, h, { size: 5.5 }));
  top += hh;
  const rh = 12;
  const yes = (b: boolean) => (b ? '○' : '');
  const person = (rel: string, name: string, flags: string[], second: string[], ins: [number, number] | null) => {
    // 첫 줄: 관계 · 성명 · 기본 · 경로 · 혼인 · 출산 · 「국세청」 / 둘째 줄: 내외국인 · 주민번호(빈칸) · 부녀자 · 한부모 · 장애인 · 자녀 · 「기타」
    cell(x[0], top, x[1] - x[0], rh, rel, { size: 6.5 });
    cell(x[1], top, x[2] - x[1], rh, name, { size: 6.5 });
    flags.forEach((v, i) => cell(x[2 + i], top, x[3 + i] - x[2 + i], rh, v, { size: 6.5 }));
    cell(x[6], top, x[7] - x[6], rh, '국세청', { size: 5.5 });
    for (let i = 7; i < 18; i++) cell(x[i], top, x[i + 1] - x[i], rh);
    cell(x[0], top + rh, x[1] - x[0], rh, '1', { size: 6.5 });
    cell(x[1], top + rh, x[2] - x[1], rh, '', { fill: GREY }); // 주민등록번호 — 받지 않는다
    second.forEach((v, i) => cell(x[2 + i], top + rh, x[3 + i] - x[2 + i], rh, v, { size: 6.5 }));
    cell(x[6], top + rh, x[7] - x[6], rh, '기타', { size: 5.5 });
    for (let i = 7; i < 18; i++) cell(x[i], top + rh, x[i + 1] - x[i], rh, i === 7 && ins ? won(ins[0]) : i === 8 && ins ? won(ins[1]) : '', { size: 6, align: 'right' });
    top += rh * 2;
  };
  const deps = fam?.dependents ?? [];
  const ok = deps.filter((p) => eligible(p, fam!.year));
  const ins: [number, number] = [d.paid.health + d.paid.ltc, d.paid.employment];
  // 인원 합계 줄
  person('', '인원수', [String(r.counts.basic), String(r.counts.senior), '0', '0'], [yes(false), '', String(r.counts.disabled || ''), String(r.counts.childCredit || '')], ins);
  person('0', `${d.earner.name}`, ['○', '', '', ''], [yes(r.personal.womanHead > 0), yes(r.personal.singleParent > 0), r.personal.disabledCount && fam && deps.length < r.personal.disabledCount ? '1' : '', ''], ins);
  for (const p of deps) {
    const age = fam!.year - p.birthYear, on = ok.includes(p);
    const kid = (p.relation === 4 || p.relation === 5 || p.relation === 8) && age >= 8;
    person(String(p.relation), p.name ?? '', [yes(on), yes(on && age >= 70), '', ''], ['', '', on && p.disabled ? '1' : '', yes(on && kid)], null);
  }
  for (let i = deps.length; i < 5; i++) person('', '', ['', '', '', ''], ['', '', '', ''], null);
  // 아래: 신용카드 등 사용액공제 · 기부금 (회사 자료 없음 — 빈칸)
  top += 8;
  const cx = [L, L + 60, L + 100, L + 160, L + 220, L + 280, L + 360, L + 440, L + 500, R];
  cell(L, top, R - L, 13, '각종 소득공제 · 세액공제 항목', { size: 6.5 });
  top += 13;
  ['성명', '자료\n구분', '신용카드', '직불카드등', '현금영수증', '문화체육사용분', '전통시장사용분', '대중교통이용분', '기부금'].forEach((h, i) => cell(cx[i], top, cx[i + 1] - cx[i], 22, h, { size: 6 }));
  top += 22;
  for (const n of ['합계', d.earner.name, ...deps.map((p) => p.name ?? '')]) {
    cell(cx[0], top, cx[1] - cx[0], rh * 2, n, { size: 6.5 });
    for (const [k, lab] of [[0, '국세청계'], [1, '기타계']] as const) {
      cell(cx[1], top + rh * k, cx[2] - cx[1], rh, lab, { size: 5.5 });
      for (let i = 2; i < 9; i++) cell(cx[i], top + rh * k, cx[i + 1] - cx[i], rh);
    }
    top += rh * 2;
  }
  text('※ 가족 주민등록번호는 이 앱에서 받지 않아 비워 둡니다. 국세청에 내는 지급명세서(발행자 보고용)는 세무사가 채웁니다.', L, top + 12, { size: 6.5 });
}
