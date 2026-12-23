// 직원 상세 요약 (2026-12-23 의뢰인 · 플렉스 비교: 「탭에 들어가서 텍스트로 뽑아내지 말고 한눈에」).
// 근무 · 휴가(올해 월별 막대) · 급여(올해 누적 + 지난달 대비) · 이력(입사 · 급여 계약 증감 · 권한 변경). 숫자는 이미 있는 계산을 모아 보일 뿐 새로 계산하지 않는다.
// 근무 막대는 연간 리포트와 같은 계산(buildAnnualReport) — 느릴 수 있어 Suspense로 감싸고, 기다리는 동안 같은 높이의 빈 틀을 보인다(화면이 밀리지 않게).
import { getFormatter, getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { Card, CardTitle } from '@/components/ui';
import { buildAnnualReport } from '@/lib/report-annual';
import type { MySlip } from '@/lib/payroll/publish-data';

const BAR_H = 'h-36';
const h1 = (m: number) => Math.round(m / 6) / 10;

/** 빈 틀 — InsightWork와 같은 높이 */
export function InsightWorkSkeleton({ title }: { title: string }) {
  return (
    <Card className="flex flex-col gap-3">
      <CardTitle>{title}</CardTitle>
      <div className={`${BAR_H} rounded-button bg-surface`} />
      <div className="h-4 w-2/3 rounded bg-surface" />
    </Card>
  );
}

export async function InsightWork({ employeeId, year, practice, title }: { employeeId: string; year: number; practice: boolean; title: string }) {
  const [t, f] = await Promise.all([getTranslations('admin.members.insight'), getFormatter()]);
  const r = await buildAnnualReport({ year, practice, groupId: null, employeeId }).catch(() => null);
  const e = r?.employees.find((x) => x.employeeId === employeeId);
  const cells = e?.cells ?? [];
  const rows = Array.from({ length: 12 }, (_, i) => {
    const c = cells[i] ?? null;
    return { m: i + 1, base: c ? c.regularMinutes + c.holidayMinutes : 0, ot: c ? c.overtimeMinutes : 0, leave: c ? c.paidLeaveDays + c.unpaidLeaveDays : 0, has: !!c };
  });
  const top = Math.max(1, ...rows.map((x) => x.base + x.ot));
  const sum = rows.reduce((a, x) => ({ base: a.base + x.base, ot: a.ot + x.ot, leave: a.leave + x.leave }), { base: 0, ot: 0, leave: 0 });
  const n = (v: number) => f.number(v, { maximumFractionDigits: 1 });
  return (
    <Card className="flex flex-col gap-3">
      <CardTitle>{title}</CardTitle>
      {!e || sum.base + sum.ot === 0 ? (
        <p className={`${BAR_H} flex items-center justify-center rounded-button bg-surface text-sm text-faint`}>{t('workEmpty')}</p>
      ) : (
        <>
          <ul className={`${BAR_H} flex items-end gap-1 border-b border-border sm:gap-2`} aria-label={title}>
            {rows.map((x, i) => (
              <li key={x.m} title={t('monthTip', { m: x.m, w: n(h1(x.base)), o: n(h1(x.ot)), l: n(x.leave) })} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end">
                {x.base + x.ot > 0 && (
                  <span className="fx-grow flex w-full max-w-7 flex-col-reverse gap-0.5 overflow-hidden rounded-t" style={{ height: `${((x.base + x.ot) / top) * 100}%`, animationDelay: `${i * 50}ms` }}>
                    <span className="bg-primary" style={{ flexGrow: x.base }} />
                    {x.ot > 0 && <span className="min-h-1 bg-chart-extra" style={{ flexGrow: x.ot }} />}
                  </span>
                )}
              </li>
            ))}
          </ul>
          <ul className="num -mt-1.5 flex gap-1 sm:gap-2" aria-hidden>
            {rows.map((x) => (
              <li key={x.m} className="flex-1 text-center text-xs text-muted">{x.m}</li>
            ))}
          </ul>
          <p className="num flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted">
            <span className="flex items-center gap-1.5"><span aria-hidden className="size-2.5 rounded-sm bg-primary" />{t('legendWork')} <b className="text-text">{t('hours', { h: n(h1(sum.base)) })}</b></span>
            <span className="flex items-center gap-1.5"><span aria-hidden className="size-2.5 rounded-sm bg-chart-extra" />{t('legendOt')} <b className="text-text">{t('hours', { h: n(h1(sum.ot)) })}</b></span>
            <span>{t('legendLeave')} <b className="text-text">{t('days', { d: n(sum.leave) })}</b></span>
          </p>
        </>
      )}
    </Card>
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
      <p className="text-xs font-medium text-muted">{t('contractTitle')}</p>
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

/** 인사이트 탭의 급여 카드 — 계약 금액 변화 그래프 (플렉스 「급여 · 평가」 카드) */
export async function InsightContract({ contracts, monthlyHours, today, href }: { contracts: ContractPoint[]; monthlyHours: number; today: string; href: string }) {
  const t = await getTranslations('admin.members.insight');
  return (
    <Card className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <CardTitle>{t('contractCard')}</CardTitle>
        <Link prefetch={false} href={href} className="inline-flex min-h-9 items-center text-sm font-semibold text-primary">{t('payMore')} ›</Link>
      </div>
      {contracts.length > 0 ? <ContractSteps points={contracts} monthlyHours={monthlyHours} today={today} /> : <p className="text-sm text-faint">{t('contractEmpty')}</p>}
    </Card>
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
    <Card className="flex flex-col gap-3">
      <CardTitle>{t('payTitle', { y: year })}</CardTitle>
      {mine.length === 0 ? (
        <p className="text-sm text-faint">{t('payEmpty')}</p>
      ) : (
        <>
          {/* 이름 — 금액 한 줄씩 (급여 탭 오른쪽 좁은 칸 · 폰 모두) */}
          <dl className="num flex flex-col gap-2">
            {([['paySum', total.pay, 'text-text'], ['payDed', total.ded, 'text-muted'], ['payNet', total.net, 'text-primary-ink']] as const).map(([k, v, tone]) => (
              <div key={k} className="flex min-w-0 items-baseline justify-between gap-3">
                <dt className="text-sm text-muted">{t(k)}</dt>
                <dd className={`text-base font-bold tracking-tight lg:text-lg ${tone}`}>{t('won', { n: won(v) })}</dd>
              </div>
            ))}
          </dl>
          {last && (
            <p className="num flex flex-wrap items-center gap-x-2 gap-y-1 border-t border-border pt-3 text-sm text-muted">
              {t('payLatest', { month: last.month, net: won(last.net) })}
              {diff !== null && diff !== 0 && <span className={`rounded-chip px-2 py-0.5 text-xs font-semibold ${diff > 0 ? 'bg-ok-tint text-ok' : 'bg-surface text-muted'}`}>{t('vsPrev', { p: `${diff > 0 ? '+' : ''}${f.number(diff)}` })}</span>}
            </p>
          )}
        </>
      )}
    </Card>
  );
}

export type TimelineItem = { key: string; on: string; title: string; sub: string; tone: 'pay' | 'hr' | 'join'; change?: number | null };

/** 이력 — 최근 것부터. 급여 계약은 직전 계약 대비 증감률을 붙인다 */
export async function InsightTimeline({ items, allHref }: { items: TimelineItem[]; allHref: string }) {
  const [t, f] = await Promise.all([getTranslations('admin.members.insight'), getFormatter()]);
  const shown = items.slice(0, 12); // 탭 하나를 다 쓰므로 더 보인다 — 나머지는 인사 기록 탭
  const DOT = { pay: 'bg-primary', hr: 'bg-shift-blue', join: 'bg-chart-idle' } as const;
  return (
    <Card className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <CardTitle>{t('timelineTitle')}</CardTitle>
        <Link prefetch={false} href={allHref} className="inline-flex min-h-9 items-center text-sm font-semibold text-primary">{t('timelineAll')} ›</Link>
      </div>
      {shown.length === 0 ? (
        <p className="text-sm text-faint">{t('timelineEmpty')}</p>
      ) : (
        <ol className="relative flex flex-col gap-4 before:absolute before:top-1.5 before:bottom-1.5 before:left-1.5 before:w-px before:bg-border">
          {shown.map((x) => (
            <li key={x.key} className="relative flex gap-3 pl-0">
              <span aria-hidden className={`relative z-10 mt-1.5 size-3 shrink-0 rounded-full ring-2 ring-bg ${DOT[x.tone]}`} />
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="flex flex-wrap items-baseline gap-x-2 text-sm font-semibold">
                  <span className="break-keep">{x.title}</span>
                  {x.change != null && x.change !== 0 && <span className={`num text-xs font-bold ${x.change > 0 ? 'text-ok' : 'text-muted'}`}>{`${x.change > 0 ? '+' : ''}${f.number(x.change)}%`}</span>}
                </span>
                <span className="num text-xs text-muted">{x.sub}</span>
              </span>
              <span className="num shrink-0 pt-0.5 text-xs text-faint">{x.on.slice(2).replaceAll('-', '.')}</span>
            </li>
          ))}
        </ol>
      )}
    </Card>
  );
}
