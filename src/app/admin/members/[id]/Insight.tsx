// 직원 상세 인사이트 · 급여 탭의 내용 (2026-12-23 의뢰인 · 플렉스 비교: 「탭에 들어가서 텍스트로 뽑아내지 말고 한눈에」, 「한 화면에 다 보여주지 말 것」).
// 플렉스처럼 상자(카드)를 겹겹이 두지 않는다 — 흰 종이 한 장 안에서 가는 선으로만 나눈다. 부르는 쪽(page)이 종이(Sheet)를 깔고 이 칸(Pane)들을 넣는다.
// 숫자는 이미 있는 계산을 모아 보일 뿐 새로 계산하지 않는다. 근무 막대는 달마다의 근태 리포트(회사 전체, 보관본 같이 씀)에서 이 사람 줄 — 느려서 Suspense + 같은 높이 빈 틀.
import { getFormatter, getTranslations } from 'next-intl/server';
import { annualMonths } from '@/lib/report-annual';
import { monthReport } from '@/lib/report-month-cache';
import type { MySlip } from '@/lib/payroll/publish-data';
import { Pane } from './Pane';

const BAR_H = 'h-40';
const h1 = (m: number) => Math.round(m / 6) / 10;

/** 빈 틀 — InsightWork와 같은 높이 */
export function InsightWorkSkeleton({ title }: { title: string }) {
  return (
    <Pane title={title}>
      <div className={`${BAR_H} rounded-button bg-surface`} />
      <div className="h-4 w-2/3 rounded bg-surface" />
    </Pane>
  );
}

/** 근무 · 휴가 — 달마다 근무(초록) · 연장(주황) 쌓은 막대 + 옆에 휴가(회색, 1일 = 8시간). 왼쪽 눈금 · 점선 눈금줄 (플렉스 근태 카드) */
export async function InsightWork({ employeeId, year, practice, title }: { employeeId: string; year: number; practice: boolean; title: string }) {
  const [t, f] = await Promise.all([getTranslations('admin.members.insight'), getFormatter()]);
  // 달마다 회사 전체 근태 리포트를 받아 이 사람 줄만 쓴다 (2026-12-23 의뢰인: 「그래프가 너무 늦게 작동」).
  //   예전엔 직원마다 따로 계산해서(employeeId) 다음 직원으로 넘어가면 12달을 다시 셌다. 회사 전체 리포트는 지난 달을 10분 보관하고,
  //   인건비 현황 「변동 인건비」와 같은 조건(groupId null · at_month_end)이라 서로 보관본을 같이 쓴다.
  const months = await annualMonths(year);
  // 이번 달은 1분 보관 (그래프라 1분 늦어도 된다)
  const reports = await Promise.all(months.map((ym) => monthReport({ ym, practice, groupId: null, basis: 'at_month_end' }, 60_000).catch(() => null)));
  const byMonth = new Map(months.map((ym, i) => [Number(ym.slice(5, 7)), reports[i]?.employees.find((x) => x.employeeId === employeeId) ?? null]));
  const e = [...byMonth.values()].some(Boolean);
  const rows = Array.from({ length: 12 }, (_, i) => {
    const c = byMonth.get(i + 1) ?? null;
    return { m: i + 1, base: c ? c.regularMinutes + c.holidayMinutes : 0, ot: c ? c.overtimeMinutes : 0, leave: c ? c.paidLeaveDays + c.unpaidLeaveDays : 0 };
  });
  const sum = rows.reduce((a, x) => ({ base: a.base + x.base, ot: a.ot + x.ot, leave: a.leave + x.leave }), { base: 0, ot: 0, leave: 0 });
  // 눈금: 가장 큰 달(근무 + 연장, 휴가 × 8시간)을 4칸으로 — 칸 크기는 5시간 단위로 올림
  const peakH = Math.max(1, ...rows.map((x) => Math.max((x.base + x.ot) / 60, x.leave * 8)));
  const step = Math.max(5, Math.ceil(peakH / 4 / 5) * 5);
  const topH = step * 4;
  const pct = (hours: number) => `${Math.min(100, (hours / topH) * 100)}%`;
  const n = (v: number) => f.number(v, { maximumFractionDigits: 1 });
  return (
    <Pane title={title}>
      {!e || sum.base + sum.ot === 0 ? (
        <p className={`${BAR_H} flex items-center justify-center rounded-button bg-surface text-sm text-faint`}>{t('workEmpty')}</p>
      ) : (
        <>
          <p className="num flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
            <span className="flex items-center gap-1.5"><span aria-hidden className="size-2 rounded-full bg-primary" />{t('legendWork')} <b className="text-text">{t('hours', { h: n(h1(sum.base)) })}</b></span>
            <span className="flex items-center gap-1.5"><span aria-hidden className="size-2 rounded-full bg-chart-extra" />{t('legendOt')} <b className="text-text">{t('hours', { h: n(h1(sum.ot)) })}</b></span>
            <span className="flex items-center gap-1.5"><span aria-hidden className="size-2 rounded-full bg-chart-idle" />{t('legendLeave')} <b className="text-text">{t('days', { d: n(sum.leave) })}</b></span>
          </p>
          <div className="flex gap-2">
            {/* 왼쪽 눈금 (시간) */}
            <div aria-hidden className={`${BAR_H} num relative w-7 shrink-0 text-right text-xs text-faint`}>
              {[0, 1, 2, 3, 4].map((k) => (
                <span key={k} className="absolute right-0 translate-y-1/2" style={{ bottom: `${k * 25}%` }}>{step * k}</span>
              ))}
            </div>
            <div className="flex min-w-0 flex-1 flex-col gap-1.5">
              <div className={`${BAR_H} relative`}>
                {[1, 2, 3, 4].map((k) => (
                  <span key={k} aria-hidden className="absolute inset-x-0 border-t border-dashed border-border" style={{ bottom: `${k * 25}%` }} />
                ))}
                <ul className="absolute inset-0 flex items-end gap-1 border-b border-border sm:gap-2" aria-label={title}>
                  {rows.map((x, i) => (
                    <li key={x.m} title={t('monthTip', { m: x.m, w: n(h1(x.base)), o: n(h1(x.ot)), l: n(x.leave) })} className="flex h-full min-w-0 flex-1 items-end justify-center gap-0.5">
                      {x.base + x.ot > 0 && (
                        <span className="fx-grow flex w-full max-w-5 flex-col-reverse gap-0.5 overflow-hidden rounded-t" style={{ height: pct((x.base + x.ot) / 60), animationDelay: `${i * 50}ms` }}>
                          <span className="bg-primary" style={{ flexGrow: x.base }} />
                          {x.ot > 0 && <span className="min-h-1 bg-chart-extra" style={{ flexGrow: x.ot }} />}
                        </span>
                      )}
                      {x.leave > 0 && <span className="fx-grow w-1.5 shrink-0 rounded-t bg-chart-idle" style={{ height: pct(x.leave * 8), animationDelay: `${i * 50}ms` }} />}
                    </li>
                  ))}
                </ul>
              </div>
              <ul className="num flex gap-1 sm:gap-2" aria-hidden>
                {rows.map((x) => (
                  <li key={x.m} className="flex-1 text-center text-xs text-muted"><span className="sm:hidden">{x.m}</span><span className="hidden sm:inline">{t('monthShort', { m: x.m })}</span></li>
                ))}
              </ul>
            </div>
          </div>
        </>
      )}
    </Pane>
  );
}

export type ContractPoint = { from: string; type: 'MONTHLY' | 'HOURLY' | 'ANNUAL'; amount: number };

/** 계약 금액 변화 — 계약 구간마다 가로선(계단), 바뀐 곳에 점과 금액 (2026-12-23 의뢰인 · 플렉스 「계약 금액 변화」).
 *  급여 형태가 섞이면 같은 축에 놓으려고 월 환산: 연봉 ÷ 12, 시급 × 월 소정시간(근로시간 설정, 없으면 209). 선은 SVG(비율 고정 안 함), 글자는 HTML이라 폰에서도 크기가 그대로다 */
async function ContractSteps({ points, monthlyHours, today }: { points: ContractPoint[]; monthlyHours: number; today: string }) {
  const [t, f] = await Promise.all([getTranslations('admin.members.insight'), getFormatter()]);
  const won = (p: ContractPoint) => Math.round(p.type === 'ANNUAL' ? p.amount / 12 : p.type === 'HOURLY' ? p.amount * monthlyHours : p.amount);
  const pts = points.map((p) => ({ ...p, m: won(p) }));
  const day = (s: string) => Date.parse(`${s}T00:00:00Z`);
  const x0 = day(pts[0].from), x1 = Math.max(day(today), x0 + 30 * 864e5);
  const lo = Math.min(...pts.map((p) => p.m)), hi = Math.max(...pts.map((p) => p.m));
  const pad = Math.max((hi - lo) * 0.25, hi * 0.08, 1);
  const y = (v: number) => 88 - ((v - (lo - pad)) / (hi + pad - (lo - pad))) * 72; // 위아래 여백 (글자 자리)
  const x = (s: string) => 2 + ((day(s) - x0) / (x1 - x0)) * 94;
  const short = (v: number) => (v >= 100_000_000 ? `${f.number(Math.round(v / 10_000_000) / 10)}${t('unitEok')}` : v >= 10_000 ? `${f.number(Math.round(v / 1_000) / 10)}${t('unitMan')}` : f.number(v));
  const path = pts.map((p, i) => `${i ? `L${x(p.from)} ${y(pts[i - 1].m)} L${x(p.from)} ${y(p.m)}` : `M${x(p.from)} ${y(p.m)}`} L${i < pts.length - 1 ? x(pts[i + 1].from) : 98} ${y(p.m)}`).join(' ');
  return (
    <div className="flex flex-col gap-1.5">
      <p className="text-xs text-muted">{t('contractTitle')}</p>
      <div className="relative h-32" role="img" aria-label={t('contractAria', { list: pts.map((p) => `${p.from} ${short(p.m)}`).join(', ') })}>
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden className="absolute inset-0 size-full overflow-visible">
          <line x1="0" x2="100" y1="96" y2="96" className="stroke-border" strokeWidth="1" vectorEffect="non-scaling-stroke" />
          <path d={path} fill="none" className="stroke-primary" strokeWidth="2" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
        </svg>
        {pts.map((p, i) => (
          <span key={`${p.from}${i}`} className="absolute -translate-x-1/2 -translate-y-1/2" style={{ left: `${x(p.from)}%`, top: `${y(p.m)}%` }}>
            <span aria-hidden className="block size-2.5 rounded-full bg-primary ring-2 ring-bg" />
            <span className={`num absolute bottom-3 whitespace-nowrap text-xs font-semibold text-text ${i === 0 ? 'left-0' : i === pts.length - 1 ? 'right-0' : 'left-1/2 -translate-x-1/2'}`}>{short(p.m)}</span>
          </span>
        ))}
      </div>
      <p className="num flex justify-between text-xs text-faint">
        <span>{pts[0].from.replaceAll('-', '.')}</span>
        <span>{t('today')}</span>
      </p>
      {pts.some((p) => p.type !== 'MONTHLY') && <p className="text-xs text-faint">{t('contractNote', { h: monthlyHours })}</p>}
    </div>
  );
}

/** 인사이트 탭의 급여 칸 — 계약 금액 변화 그래프 (플렉스 「급여 · 평가」) */
export async function InsightContract({ contracts, monthlyHours, today, href }: { contracts: ContractPoint[]; monthlyHours: number; today: string; href: string }) {
  const t = await getTranslations('admin.members.insight');
  return (
    <Pane title={t('contractCard')} action={{ href, label: t('payMore'), tab: true }}>
      {contracts.length > 0 ? <ContractSteps points={contracts} monthlyHours={monthlyHours} today={today} /> : <p className="text-sm text-faint">{t('contractEmpty')}</p>}
    </Pane>
  );
}

/** 급여 탭 오른쪽 — 올해 공개된 명세서의 누적 · 가장 최근 달의 실수령 · 지난번 대비 (플렉스 「2026년 누적 수령액」) */
export async function PaySummary({ slips, year }: { slips: MySlip[]; year: number }) {
  const [t, f] = await Promise.all([getTranslations('admin.members.insight'), getFormatter()]);
  const mine = slips.filter((x) => x.payDate.startsWith(String(year)));
  const total = mine.reduce((a, x) => ({ pay: a.pay + x.pay, ded: a.ded + x.deduction, net: a.net + x.net }), { pay: 0, ded: 0, net: 0 });
  const regular = slips.filter((x) => x.kind !== 'BONUS'); // 상여는 달끼리 견주지 않는다
  const [last, prev] = regular;
  const diff = last && prev && prev.net > 0 ? Math.round(((last.net - prev.net) / prev.net) * 1000) / 10 : null;
  const won = (v: number) => f.number(v);
  return (
    <Pane title={t('payTitle', { y: year })}>
      {mine.length === 0 ? (
        <p className="text-sm text-faint">{t('payEmpty')}</p>
      ) : (
        <>
          <dl className="num flex flex-col gap-2">
            {([['paySum', total.pay, 'text-text'], ['payDed', total.ded, 'text-muted'], ['payNet', total.net, 'text-primary-ink']] as const).map(([k, v, tone]) => (
              <div key={k} className="flex min-w-0 items-baseline justify-between gap-3">
                <dt className="text-sm text-muted">{t(k)}</dt>
                <dd className={`text-base font-bold tracking-tight ${tone}`}>{t('won', { n: won(v) })}</dd>
              </div>
            ))}
          </dl>
          {last && (
            <p className="num flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted">
              {t('payLatest', { month: last.month, net: won(last.net) })}
              {diff !== null && diff !== 0 && <span className={`rounded-chip px-2 py-0.5 text-xs font-semibold ${diff > 0 ? 'bg-ok-tint text-ok' : 'bg-surface text-muted'}`}>{t('vsPrev', { p: `${diff > 0 ? '+' : ''}${f.number(diff)}` })}</span>}
            </p>
          )}
        </>
      )}
    </Pane>
  );
}
