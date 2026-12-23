// 직원 상세 인사이트 · 급여 탭의 내용 (2026-12-23 의뢰인 · 플렉스 비교: 「탭에 들어가서 텍스트로 뽑아내지 말고 한눈에」, 「한 화면에 다 보여주지 말 것」).
// 플렉스처럼 상자(카드)를 겹겹이 두지 않는다 — 흰 종이 한 장 안에서 가는 선으로만 나눈다. 부르는 쪽(page)이 종이(Sheet)를 깔고 이 칸(Pane)들을 넣는다.
// 숫자는 이미 있는 계산을 모아 보일 뿐 새로 계산하지 않는다. 근무 막대는 연간 리포트와 같은 계산(buildAnnualReport) — 느려서 Suspense + 같은 높이 빈 틀.
import { Download, LogIn, NotebookPen, UserCog, Wallet } from 'lucide-react';
import { getFormatter, getTranslations } from 'next-intl/server';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { buildAnnualReport } from '@/lib/report-annual';
import type { MySlip } from '@/lib/payroll/publish-data';

const BAR_H = 'h-40';
const h1 = (m: number) => Math.round(m / 6) / 10;

/** 종이 안의 한 칸 — 제목 줄(왼쪽 제목 · 오른쪽 바로가기) + 내용. 상자 없음 */
export function Pane({ title, action, children }: { title: string; action?: { href: string; label: string }; children: ReactNode }) {
  return (
    <section className="flex min-w-0 flex-col gap-3 p-5 lg:p-6">
      <div className="flex min-h-9 items-center justify-between gap-2">
        <h2 className="text-base font-bold">{title}</h2>
        {action && <Link prefetch={false} href={action.href} className="inline-flex min-h-9 items-center text-sm font-semibold text-primary">{action.label} ›</Link>}
      </div>
      {children}
    </section>
  );
}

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
  const r = await buildAnnualReport({ year, practice, groupId: null, employeeId }).catch(() => null);
  const e = r?.employees.find((x) => x.employeeId === employeeId);
  const cells = e?.cells ?? [];
  const rows = Array.from({ length: 12 }, (_, i) => {
    const c = cells[i] ?? null;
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
    <Pane title={t('contractCard')} action={{ href, label: t('payMore') }}>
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

export type TimelineItem = { key: string; on: string; title: string; sub: string; tone: 'pay' | 'hr' | 'join' | 'note' | 'etc'; change?: number | null };
export type TimelineFilter = 'all' | 'pay' | 'hr' | 'note';

/** 이력 — 플렉스 인사이트 왼쪽처럼: 위에 거르기(전체 · 급여 · 인사 · 기록), 연도 묶음, 줄마다 왼쪽 날짜 · 아이콘 · 제목(+증감률) · 아랫줄.
 *  2026-12-23 의뢰인: 인사 기록 탭과 합침 — 「기록」을 고르면 관리자 기록 글 쓰기 · 지우기 칸(notesPane)이 이 자리에 */
// 「전체」는 그 직원의 기록을 모두 이 자리에서 펼친다(2026-12-23 의뢰인) — 다른 화면으로 가는 링크 없음. 길면 15건 뒤를 접는다(폰 세로 길이)
const FIRST = 15;
export async function InsightTimeline({ items, filter, hrefOf, notesPane }: { items: TimelineItem[]; filter: TimelineFilter; hrefOf: (f: TimelineFilter) => string; notesPane: ReactNode }) {
  const [t, f] = await Promise.all([getTranslations('admin.members.insight'), getFormatter()]);
  const shown = items.filter((x) => filter === 'all' || (filter === 'pay' ? x.tone === 'pay' : x.tone === 'hr' || x.tone === 'join'));
  const ICON = { pay: [Wallet, 'bg-primary-tint text-primary'], hr: [UserCog, 'bg-tile-3 text-shift-blue'], join: [LogIn, 'bg-surface text-muted'], note: [NotebookPen, 'bg-tile-4 text-shift-orange'], etc: [Download, 'bg-surface text-muted'] } as const;
  const groups = (list0: TimelineItem[]) =>
    [...new Set(list0.map((x) => x.on.slice(0, 4)))].map((yy) => {
          const list = list0.filter((x) => x.on.startsWith(yy));
          return (
            <div key={yy} className="flex flex-col gap-1">
              <h3 className="num pt-2 pb-1 text-sm font-bold">{yy}</h3>
              <ol className="flex flex-col">
                {list.map((x, i) => {
                  const [Icon, tone] = ICON[x.tone];
                  return (
                    <li key={x.key} className="flex gap-3">
                      <span className="num w-12 shrink-0 pt-1 text-sm whitespace-nowrap text-muted">{`${Number(x.on.slice(5, 7))}.${Number(x.on.slice(8, 10))}`}</span>
                      {/* 아이콘 + 아래로 잇는 선 (마지막 줄은 선 없음) */}
                      <span className="relative flex w-7 shrink-0 justify-center">
                        <span className={`relative z-10 flex size-7 items-center justify-center rounded-full ${tone}`}>
                          <Icon aria-hidden size={14} strokeWidth={2} />
                        </span>
                        {i < list.length - 1 && <span aria-hidden className="absolute top-7 bottom-0 w-px bg-border" />}
                      </span>
                      <span className="flex min-w-0 flex-1 flex-col gap-0.5 pb-5">
                        <span className="flex flex-wrap items-baseline gap-x-2 pt-1 text-sm font-semibold">
                          <span className="break-keep">{x.title}</span>
                          {x.change != null && <span className={`num text-xs font-bold ${x.change > 0 ? 'text-ok' : 'text-muted'}`}>{`${x.change > 0 ? '+' : ''}${f.number(x.change)}%`}</span>}
                        </span>
                        <span className="num text-xs text-muted">{x.sub}</span>
                      </span>
                    </li>
                  );
                })}
              </ol>
            </div>
          );
    });
  return (
    <Pane title={t('timelineTitle')}>
      <nav aria-label={t('filterLabel')} className="flex gap-1 self-start rounded-button bg-surface p-1">
        {(['all', 'pay', 'hr', 'note'] as const).map((k) => (
          <Link key={k} prefetch={false} href={hrefOf(k)} aria-current={filter === k ? 'true' : undefined} className={`inline-flex min-h-9 items-center rounded-button px-3 text-sm ${filter === k ? 'bg-bg font-semibold text-text shadow-card' : 'text-muted hover:text-text'}`}>
            {t(`filter.${k}`)}
          </Link>
        ))}
      </nav>
      {filter === 'note' ? (
        notesPane
      ) : shown.length === 0 ? (
        <p className="py-6 text-sm text-faint">{t('timelineEmpty')}</p>
      ) : (
        <>
          {groups(shown.slice(0, FIRST))}
          {shown.length > FIRST && (
            <details className="group">
              <summary className="inline-flex min-h-11 cursor-pointer list-none items-center text-sm font-semibold text-primary [&::-webkit-details-marker]:hidden">
                <span className="group-open:hidden">{t('timelineMore', { n: shown.length - FIRST })}</span>
                <span className="hidden group-open:inline">{t('timelineLess')}</span>
              </summary>
              {groups(shown.slice(FIRST))}
            </details>
          )}
        </>
      )}
    </Pane>
  );
}

