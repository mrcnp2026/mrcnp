// 공식자료 수집기의 읽기 검사 — 실제로 받아 둔 공식 원문으로 (PRD v1.3 29.3: 기관별 실제 성공 원문을 fixture로).
//   · 고용보험: tests/fixtures/payroll/employment-law.html (2026-12-06 국가법령정보센터 시행령 제12조 원문) · employment-revisions.html (같은 날 받은 제정·개정문 목록) · 건강보험 상하한: 같은 폴더 (2026-10-13 받은 원문)
//   · 나머지: `공식자료 수집 검증/data/raw/` (2026-10-12 시험 프로그램이 받은 원문) — 폴더가 없으면 그 검사는 건너뛴다
// 기대값은 원문을 사람이 읽어 확인한 값이다(교차검수 보고서 · 고시 원문). 읽기 함수가 낸 값을 그대로 옮기지 않았다.
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { ediPopups, ediRatePopup, findAccidentNotice, findHwpxLink, findMinimumWagePost, findPensionLimitsPost, lawUrls, pageText, ParseError, parseAccident, parseEmployment, parseEmploymentAmendments, parseHealth, parseHealthLimits, parseMaternity, parseMinimumWage, parsePension, parsePensionLimits, parseTaxAmendment, parseTaxTable, pct } from '@/lib/payroll/collector/parse';
import { asChildRule, asTaxRules, estimateTax, hideFixedFailures } from '@/lib/payroll/reference';

const FIX = path.join(import.meta.dirname, 'fixtures', 'payroll');
const RAW = path.join(import.meta.dirname, '..', '..', '..', '공식자료 수집 검증');
const latestPath = path.join(RAW, 'data', 'latest.json');
const has = existsSync(latestPath);
type Req = { raw_file: string; content_type: string };
const reqs = (id: string): Req[] => (JSON.parse(readFileSync(latestPath, 'utf8')).results as { source_id: string; requests: Req[] }[]).find((r) => r.source_id === id)!.requests;
const bytes = (r: Req) => new Uint8Array(readFileSync(path.join(RAW, r.raw_file.replace(/\\/g, '/'))));
const text = (r: Req) => new TextDecoder(/charset=([\w-]+)/i.exec(r.content_type)?.[1] ?? 'utf-8').decode(bytes(r));

describe('고용보험 · 건강보험 상하한 (새로 넣은 출처)', () => {
  it('고용보험: 실업급여 근로자 0.9% · 사업주 0.9%, 고용안정 · 직능 4구간', () => {
    const [c] = parseEmployment(readFileSync(path.join(FIX, 'employment-law.html'), 'utf8'));
    expect(c.kind).toBe('employment.rate');
    expect(c.payload).toEqual({ employeeRate: '0.009', employerRate: '0.009', stabilityUnder150: '0.0025', stabilityPriority150: '0.0045', stability150to1000: '0.0065', stabilityOver1000: '0.0085' });
    expect(c.validFrom).toBeNull(); // 원문에 시행일이 없다 — 관리자가 넣어야 한다
  });
  it('고용보험: 법령 조문 화면의 현행 판 번호로 본문 · 개정문 목록 주소를 만든다 (법이 고쳐지면 판 번호가 바뀐다)', () => {
    expect(lawUrls('<input type="hidden" id="frm_lsiSeq" name="lsiSeq" value="280527" /><input type="hidden" id="frm_efYd" name="efYd" value="20251223" /><input type="hidden" id="lsId" name="lsId" value="009842" />')).toEqual({ body: '/LSW/lsInfoR.do?lsiSeq=280527&efYd=20251223&chrClsCd=010202&ancYnChk=0', revisions: '/LSW/lsRvsDocListP.do?lsId=009842' });
    expect(() => lawUrls('<html>점검 중</html>')).toThrow(ParseError);
  });
  describe('고용보험: 공포됐지만 시행 전인 요율 개정을 미리 올린다 (실제 개정문 목록으로 그때로 돌아가 본다)', () => {
    const html = readFileSync(path.join(FIX, 'employment-revisions.html'), 'utf8');
    const tiers = { stabilityUnder150: '0.0025', stabilityPriority150: '0.0045', stability150to1000: '0.0065', stabilityOver1000: '0.0085' };
    it('2022-06-01에 돌았다면: 실업급여 1.6% → 1.8%, 시행일은 영 전체(2022-01-01)가 아니라 부칙 단서의 2022-07-01', () => {
      const out = parseEmploymentAmendments(html, { employeeRate: '0.008', employerRate: '0.008', ...tiers }, '2022-06-01');
      expect(out).toHaveLength(1);
      expect(out[0]).toMatchObject({ kind: 'employment.rate', validFrom: '2022-07-01', payload: { employeeRate: '0.009', employerRate: '0.009', ...tiers }, warnings: ['rate_from_amendment'] });
    });
    it('2019-09-01에 돌았다면: 1.3% → 1.6%(2019-10-01), 이어서 1.8%(2022-07-01)까지 차례로', () => {
      const out = parseEmploymentAmendments(html, { employeeRate: '0.0065', employerRate: '0.0065', ...tiers }, '2019-09-01');
      expect(out.map((c) => [c.validFrom, c.payload.employeeRate])).toEqual([['2019-10-01', '0.008'], ['2022-07-01', '0.009']]);
    });
    it('지금(2026-12-06)은 시행 전 개정이 없다 → 후보 없음', () => {
      expect(parseEmploymentAmendments(html, { employeeRate: '0.009', employerRate: '0.009', ...tiers }, '2026-12-06')).toEqual([]);
    });
    it('고치기 전 값이 지금 값과 다르거나 읽지 못하는 고침이면 짐작하지 않고 멈춘다', () => {
      expect(() => parseEmploymentAmendments(html, { employeeRate: '0.0085', employerRate: '0.0085', ...tiers }, '2022-06-01')).toThrow('employment:amendment_base');
      const odd = '<p>고용보험 및 산업재해보상보험의 보험료징수 등에 관한 법률 시행령 [시행 2099. 1. 1.] [대통령령 제1호] 제12조제1항제2호 중 "1천분의 18"을 "1천분의 20"으로 하고, 같은 항 제1호가목 중 "1만분의 25"를 "1만분의 30"으로 한다. 부칙 이 영은 2099년 1월 1일부터 시행한다.</p>';
      expect(() => parseEmploymentAmendments(odd, { employeeRate: '0.009', employerRate: '0.009', ...tiers }, '2026-12-06')).toThrow('employment:amendment_unknown');
      expect(() => parseEmploymentAmendments('<p>점검 중</p>', {}, '2026-12-06')).toThrow('employment:revisions');
    });
  });
  it('건강보험료 상하한: 고시 제2025-222호 · 2026-01-01 시행 · 상한 9,183,480원(근로자 4,591,740원) · 하한 20,160원', () => {
    const [c] = parseHealthLimits(readFileSync(path.join(FIX, 'health-limits.html'), 'utf8'));
    expect(c).toMatchObject({ kind: 'health.limit', validFrom: '2026-01-01', payload: { premiumUpper: 9183480, premiumUpperEmployee: 4591740, premiumLower: 20160, incomePremiumUpper: 4591740, noticeNo: '2025-222' } });
  });
  it('글 모양이 달라지면 값을 추정하지 않고 멈춘다', () => {
    expect(() => parseEmployment('<html><body>점검 중입니다</body></html>')).toThrow(ParseError);
    // 2027년 안내는 장기요양을 「옛 값(2026년) ⇨ 새 값(2027년)」으로 적는다 — 새 값을 읽는다
    const care = (y: number) => { const [h, l] = parseHealth(readFileSync(path.join(FIX, `health-longdesc-${y}.html`), 'utf8')); return [h.payload.totalRate, l.payload.incomeRate, l.payload.documentYear]; };
    expect([care(2026), care(2027)]).toEqual([['0.0719', '0.009448', 2026], ['0.0719', '0.009994', 2027]]);
    expect(() => parseHealthLimits('<html><body>로그인이 필요합니다</body></html>')).toThrow(ParseError);
    expect(() => parseHealth('<p>2026년도 보험료율 직장가입자 건강보험료율: 7.19%</p>')).toThrow(ParseError); // 장기요양 · 분담 문구가 없다
    expect(() => pct('719')).toThrow(ParseError); // 100배 틀린 값
  });
});

describe('해마다 새로 올라오는 글을 목록에서 찾기 (2026-11-16)', () => {
  it('최저임금: 보도자료 목록에서 결정 글만 · 최근 연도 → 2027년 시간급 10,700원 · 월 2,236,300원', () => {
    const list = '<a href="enewsView.do?news_seq=19744">2027년도 적용 최저임금 시간급 10,700원</a><a href="enewsView.do?news_seq=19659">2027년 적용 최저임금안 시간급 10,700원</a><a href="enewsView.do?news_seq=18144">2026년 적용 최저임금 시간급 10,320원</a>';
    expect(findMinimumWagePost(list)).toEqual({ year: 2027, href: 'enewsView.do?news_seq=19744' });
    expect(parseMinimumWage(readFileSync(path.join(FIX, 'minimum-wage-2027.html'), 'utf8'))[0]).toMatchObject({ validFrom: '2027-01-01', validTo: '2028-01-01', payload: { hourly: 10700, monthly209: 2236300 } });
  });
  it('국민연금 기준소득월액: 공지 목록에서 「상·하한액 조정 안내」만 (임의가입자 정기결정 글은 고르지 않는다)', () => {
    const list = '<a href="/pnsgdnc/newgdnc/getOHAE0001M1.do?pstId=A">2026년도 임의가입자 및 기타임의계속가입자 기준소득월액 정기결정 안내</a><a href="/pnsgdnc/newgdnc/getOHAE0001M1.do?pstId=B">2026년도 국민연금 기준소득월액 상·하한액 조정 안내</a>';
    expect(findPensionLimitsPost(list)).toEqual({ year: 2026, href: '/pnsgdnc/newgdnc/getOHAE0001M1.do?pstId=B' });
  });
  it('건강보험: EDI 첫 화면의 팝업 → 「YYYY년도 보험료율」 팝업의 본문 주소', () => {
    expect(ediPopups(`<a onclick="open('/portal/images/popup/20251203_pop01.html')"></a><a onclick="open('/portal/images/popup/20260929_pop01.html')"></a>`)).toEqual(['/portal/images/popup/20251203_pop01.html', '/portal/images/popup/20260929_pop01.html']);
    expect(ediRatePopup(readFileSync(path.join(FIX, 'health-popup-2026.html'), 'utf8'))).toEqual({ year: 2026, href: '/portal/images/popup/20251204_pop01longdesc.html' });
    expect(ediRatePopup('<title>건강보험 이의신청 이제, 모바일로!</title><img longdesc="/x.html">')).toBeNull();
  });
});

describe.skipIf(!has)('시험 프로그램이 받아 둔 원문', () => {
  it('건강보험 · 장기요양', () => {
    const [h, l] = parseHealth(text(reqs('health')[0]));
    expect(h.payload).toMatchObject({ totalRate: '0.0719', employeeRate: '0.03595', employerRate: '0.03595', documentYear: 2026 });
    expect(l.payload).toMatchObject({ incomeRate: '0.009448', healthRate: '0.0719' });
  });
  it('국민연금 요율과 기간별 상하한', () => {
    expect(parsePension(text(reqs('pension')[0]))[0].payload).toEqual({ employeeRate: '0.0475', employerRate: '0.0475' });
    expect(parsePensionLimits(text(reqs('pension_limits')[0])).map((c) => [c.validFrom, c.validTo, c.payload.lower, c.payload.upper])).toEqual([['2025-07-01', '2026-07-01', 400000, 6370000], ['2026-07-01', '2027-07-01', 410000, 6590000]]);
  });
  it('최저임금 · 출산전후휴가 상한', () => {
    expect(parseMinimumWage(text(reqs('minimum_wage')[0]))[0]).toMatchObject({ validFrom: '2026-01-01', validTo: '2027-01-01', payload: { hourly: 10320, monthly209: 2156880 } });
    expect(parseMaternity(text(reqs('maternity')[0]))[0]).toMatchObject({ validFrom: '2026-01-01', payload: { monthlyLimit: 2200000 } });
  });
  it('산재보험: 목록에서 최신 고시 찾기 → 첨부 → 출퇴근 재해 0.6/1,000', async () => {
    const r = reqs('accident');
    const notice = findAccidentNotice(text(r[0]));
    expect(notice?.year).toBe(2026);
    expect(findHwpxLink(text(r[1]))).toContain('file_ext=hwpx');
    expect((await parseAccident(bytes(r.at(-1)!), 2026))[0]).toMatchObject({ validFrom: '2026-01-01', payload: { perThousand: '0.6', rate: '0.0006' } });
    expect(findAccidentNotice('<a href="view.do?x=1">2019년도 다른 고시</a>')).toBeNull();
    // 2026-11 실제 글: 같은 글에 「예시」 첨부가 더 붙음 + 「다운로드」 버튼 링크
    const two = ['a', 'b'].map((k, i) => `<a href="/d?f=${k}&file_ext=hwpx">2026년도 사업종류별 산재보험료율${i ? ' 및 사업종류 예시' : ''}.hwpx</a><a href="/d?f=${k}&file_ext=hwpx">다운로드</a>`).join('');
    expect(findHwpxLink(two)).toBe('/d?f=a&file_ext=hwpx');
  });
  it('개정문: 자녀 공제 1명 20,830원 · 2명 45,830원 · 3명부터 1명당 33,330원, 2026-03-01 시행', () => {
    expect(parseTaxAmendment(text(reqs('tax_amendment_probe')[0]))[0]).toMatchObject({ validFrom: '2026-03-01', payload: { child1: 20830, child2: 45830, perExtraChild: 33330, previousChild1: 12500, previousChild2: 29160, previousPerExtraChild: 25000 } });
  });

  it('간이세액표: 646구간 + 1,000만원 줄 + 고액 6구간 식 + 가족 11명 초과 규칙 + 표 원문의 자녀 공제(2024)', async () => {
    const [table, child] = await parseTaxTable(bytes(reqs('tax').at(-1)!), '20240229');
    expect(table.bands?.length).toBe(646);
    expect(table.bands!.find((b) => b.wageFrom === 1060000)?.taxes[0]).toBe(1040); // 교차검수 보고서의 표 값
    const p = table.payload;
    expect(p).toMatchObject({ wageMin: 770000, wageMaxExclusive: 10000000, family11Rule: true, revisedOn: '2024-02-29' });
    expect(p.topRow).toEqual([1507400, 1431570, 1200840, 1170840, 1140840, 1110840, 1080840, 1050840, 1020840, 990840, 960840]); // 원문 「10,000천원」 줄
    expect(p.highBands).toEqual([
      { over: 10000000, upTo: 14000000, fixed: 25000, pct98: true, ratePct: 35 },
      { over: 14000000, upTo: 28000000, fixed: 1397000, pct98: true, ratePct: 38 },
      { over: 28000000, upTo: 30000000, fixed: 6610600, pct98: true, ratePct: 40 },
      { over: 30000000, upTo: 45000000, fixed: 7394600, pct98: false, ratePct: 40 },
      { over: 45000000, upTo: 87000000, fixed: 13394600, pct98: false, ratePct: 42 },
      { over: 87000000, upTo: null, fixed: 31034600, pct98: false, ratePct: 45 },
    ]);
    expect(child).toMatchObject({ kind: 'income-tax.child-adjust', validFrom: null, payload: { child1: 12500, child2: 29160, perExtraChild: 25000 } });

    // 읽은 규칙으로 조회 — 기대값은 원문의 식을 손으로 계산한 것
    const rules = asTaxRules(p)!;
    const band = (w: number) => table.bands!.find((b) => b.wageFrom <= w && w < b.wageTo!)?.taxes ?? null;
    const rule2026 = asChildRule({ child1: 20830, child2: 45830, perExtraChild: 33330 });
    const q = (wage: number, family: number, children = 0, ratio = 100) => estimateTax({ wage, family, children, ratio, bandTaxes: band(wage), rules, childRule: rule2026 });
    expect(q(3370000, 3, 1, 80)).toMatchObject({ ok: true, baseTax: 51510, incomeTax: 24540 }); // 교차검수 보고서의 재현 예
    expect(q(10000000, 1)).toMatchObject({ ok: true, incomeTax: 1507400, how: 'top_row' });
    // 1,200만원 · 가족 1: 1,507,400 + 25,000 + 2,000,000 × 98% × 35% = 2,218,400
    expect(q(12000000, 1)).toMatchObject({ ok: true, incomeTax: 2218400, how: 'high_band' });
    // 1,400만원(둘째 구간 시작 전 끝): 1,507,400 + 25,000 + 4,000,000 × 0.98 × 0.35 = 2,904,400 / 둘째 구간의 시작값 1,507,400 + 1,397,000 = 2,904,400 — 경계에서 이어진다
    expect(q(14000000, 1)).toMatchObject({ ok: true, incomeTax: 2904400 });
    expect(q(14000001, 1)).toMatchObject({ ok: true, incomeTax: 2904400 }); // +1원 × 0.98 × 0.38 = 0.37원 → 10원 미만 버림
    // 5,000만원 · 가족 4: 1,170,840 + 13,394,600 + 5,000,000 × 42% = 16,665,440
    expect(q(50000000, 4)).toMatchObject({ ok: true, incomeTax: 16665440 });
    // 1억원 · 가족 1: 1,507,400 + 31,034,600 + 13,000,000 × 45% = 38,392,000
    expect(q(100000000, 1)).toMatchObject({ ok: true, incomeTax: 38392000 });
    // 가족 13명 · 500만원: (11명 세액) − (10명 − 11명) × 2
    const t = band(5000000)!;
    expect(q(5000000, 13)).toMatchObject({ ok: true, baseTax: Math.max(0, t[10] - (t[9] - t[10]) * 2) });
    expect(q(500000, 1)).toMatchObject({ ok: true, incomeTax: 0, how: 'below_table' });
  });

  it('원문 글에서 보이는 글자만 읽는다 (스크립트 · 주석 제외, 그림의 대체 글 포함)', () => {
    expect(pageText('<p>가<script>var x="나"</script><!-- 다 --><img alt="라" src="a.png">&amp;마</p>')).toBe('가 라 &마');
  });
});

describe('이력: 나중에 다시 받은 출처의 지난 실패는 화면에서 숨긴다 (2026-12-06)', () => {
  const ok = (source: string) => ({ source, ok: true });
  const bad = (source: string) => ({ source, ok: false, error: 'missing:x' });
  it('12-06 성공 뒤로 11-16의 고용보험 · 산재 실패는 숨기고, 상태도 남은 줄로 다시 정한다', () => {
    const out = hideFixedFailures([
      { id: 'c', status: 'done', results: [ok('employment'), ok('accident')] }, // 12-06 지금 업데이트
      { id: 'b', status: 'partial', results: [ok('health'), bad('employment'), bad('accident')] }, // 11-16 오후
      { id: 'a', status: 'partial', results: [bad('health'), ok('employment')] }, // 그 전
    ]);
    expect(out.map((r) => [r.id, r.status, r.results.map((x) => x.source)])).toEqual([
      ['c', 'done', ['employment', 'accident']],
      ['b', 'done', ['health']],
      ['a', 'done', ['employment']], // health는 b에서 다시 받았다
    ]);
  });
  it('아직 다시 받지 못한 실패는 그대로 보인다', () => {
    const out = hideFixedFailures([{ id: 'b', status: 'partial', results: [ok('health'), bad('accident')] }, { id: 'a', status: 'failed', results: [bad('accident')] }]);
    expect(out.map((r) => [r.status, r.results.length])).toEqual([['partial', 2], ['failed', 1]]);
  });
});
