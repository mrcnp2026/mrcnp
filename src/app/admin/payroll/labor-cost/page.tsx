// 인건비 현황 — 확정한 급여대장의 지급 · 공제 · 실지급 · 사업주 부담 · 총인건비를 달 · 부서 · 직원으로 본다 (PRD v1.3 18.6 W09). 급여 담당 관리자만.
// 숫자는 저장된 명세서의 합이다(여기서 다시 계산하지 않는다). 정정본이 확정되면 앞 판은 빠진다.
// 2026-10-25 의뢰인: 「대표자가 볼 화면이다 · 깔끔하고 심플하고 직관적으로 · 카드 크기와 정렬을 맞춰라 · 영어를 빼라」 →
//   큰 숫자 네 칸(크기 같음) → 월별 · 부서별 그래프(두 칸) → 구성 · 급여 항목(두 칸) → 자세한 숫자는 접어 둔다.
import { Select } from '@/components/Select';
import { getFormatter, getTranslations } from 'next-intl/server';
import { Download } from 'lucide-react';
import Link from 'next/link';
import { HelpTip } from '@/components/Help';
import { PartRing } from '@/components/charts/PartRing';
import { groupItems, type ItemGroupKey } from '@/lib/payroll/item-groups';
import { StackColumns } from '@/components/charts/StackColumns';
import { KpiStrip } from '@/components/report';
import { Card, CardTitle, Chip, PageShell } from '@/components/ui';
import { OFFICE } from '@/config/office';
import { getMe } from '@/lib/auth';
import { orgOptions } from '@/lib/org';
import { loadOrgGroups } from '@/lib/org-data';
import { buildLaborCost, type LaborKind, type LaborSum } from '@/lib/payroll/labor-cost';
import { toKstDate } from '@/lib/time';
import { Suspense } from 'react';
import { VariableCost, VariableSkeleton } from './VariableCost';

const field = 'min-h-9 rounded-button border border-border bg-bg px-3 text-sm';
const COLS = ['cStatements', 'cPay', 'cTaxable', 'cExempt', 'cDeduction', 'cNet', 'cEmployer', 'cTotal'] as const; // 과세 · 비과세는 지급 합계를 둘로 나눈 값 (2026-10-26 의뢰인)
const pct = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 1000) / 10 : 0);

export default async function LaborCostPage({ searchParams }: { searchParams: Promise<{ y?: string; k?: string; g?: string; draft?: string; live?: string }> }) {
  const [t, f, me, sp, groups] = await Promise.all([getTranslations('admin.laborCost'), getFormatter(), getMe(), searchParams, loadOrgGroups()]);
  if (!me || me.role !== 'admin' || !me.canViewPayroll) return <PageShell><p className="rounded-card bg-warn-tint p-4 text-sm text-warn">{t('forbidden')}</p></PageShell>;
  const thisYear = Number(toKstDate(new Date()).slice(0, 4));
  const year = /^\d{4}$/.test(sp.y ?? '') && Number(sp.y) >= 2000 && Number(sp.y) <= 2100 ? Number(sp.y) : thisYear;
  const kind: LaborKind | null = sp.k === 'REGULAR' || sp.k === 'BONUS' || sp.k === 'DAILY' ? sp.k : null;
  const options = orgOptions(groups);
  const groupId = options.some((o) => o.id === sp.g) ? sp.g! : null;
  const practice = OFFICE.practiceMode && sp.live !== '1';
  const withDraft = sp.draft === '1';
  const r = await buildLaborCost({ year, practice, kind, groupId, withDraft, testViewer: !!me.employeeNo?.startsWith('e2e-'), unassigned: t('unassigned'), daily: { group: t('daily.group'), wage: t('daily.wage'), nontax: t('daily.nontax'), incomeTax: t('daily.incomeTax'), localTax: t('daily.localTax'), other: t('daily.other') } });
  const won = (v: number) => f.number(v);
  // 큰 숫자는 억 · 만원으로 줄여 보인다(정확한 금액은 막대에 올리면 보인다)
  const short = (v: number) => (v >= 100_000_000 ? `${f.number(Math.round(v / 10_000_000) / 10)}${t('unitEok')}` : v >= 10_000 ? `${f.number(Math.round(v / 10_000))}${t('unitMan')}` : v ? `${f.number(v)}${t('unitWon')}` : '0');
  const cells = (s: LaborSum) => [f.number(s.statements), won(s.pay), won(s.pay - s.exempt), won(s.exempt), won(s.deduction), won(s.net), won(s.employer), won(s.total)];
  const filterQuery = new URLSearchParams({ y: String(year), ...(kind ? { k: kind } : {}), ...(groupId ? { g: groupId } : {}), ...(withDraft ? { draft: '1' } : {}), ...(sp.live === '1' ? { live: '1' } : {}) });
  const yearLink = (y: number) => `/admin/payroll/labor-cost?${new URLSearchParams({ ...Object.fromEntries(filterQuery), y: String(y) })}`;

  const byMonth = new Map(r.months.map((m) => [m.month, m]));
  const months12 = [...Array(12)].map((_, i) => ({ n: i + 1, m: byMonth.get(`${year}-${String(i + 1).padStart(2, '0')}`) ?? null }));
  const peak = months12.reduce<(typeof months12)[number] | null>((a, x) => (x.m && (!a || x.m.total > (a.m?.total ?? 0)) ? x : a), null);
  const T = r.total;
  const groupRows = [...r.groups].sort((a, b) => b.total - a.total);
  // 지급 = 초록 한 계열, 공제 = 파랑 한 계열 (칸마다 한 색의 진하기로)
  const RING: Record<ItemGroupKey, string> = { base: 'var(--t-color-primary)', overtime: 'var(--t-color-accent-2)', allowance: 'color-mix(in srgb, var(--t-color-accent-2) 38%, var(--t-color-bg))', insurance: 'var(--t-color-series-2)', tax: 'var(--t-color-series-1)', other: 'var(--t-color-chart-idle)' };
  const ring = (kind: 'PAYMENT' | 'DEDUCTION') => groupItems(r.items.filter((x) => x.kind === kind)).map((g) => {
    const rest = g.items.length > 5 ? g.items.slice(4) : []; // 항목이 많으면 넷까지, 나머지는 한 줄로
    const shown = rest.length ? g.items.slice(0, 4) : g.items;
    return {
      key: g.key, name: t(`itemGroup.${g.key}`), color: RING[g.key], n: g.amount, text: short(g.amount),
      items: [...shown.map((x) => ({ key: x.code, label: x.label, text: short(x.amount) })), ...(rest.length ? [{ key: 'rest', label: t('itemRest', { n: rest.length }), text: short(rest.reduce((a, x) => a + x.amount, 0)) }] : [])],
    };
  });
  const sumOf = (kind: 'PAYMENT' | 'DEDUCTION') => r.items.reduce((a, x) => a + (x.kind === kind ? x.amount : 0), 0);
  const subOf = (s: LaborSum) => t('subLine', { pay: short(s.pay), taxable: short(s.pay - s.exempt), exempt: short(s.exempt), deduction: short(s.deduction), net: short(s.net), employer: short(s.employer) });

  // 가로 막대 목록: 이름 · 금액 · 비중을 한 줄에, 막대를 아래에
  const BarList = ({ rows, total }: { rows: { key: string; label: string; value: number }[]; total: number }) => {
    const max = Math.max(1, ...rows.map((x) => x.value));
    return (
      <ul className="flex flex-col gap-3">
        {rows.map((x) => (
          <li key={x.key} className="flex flex-col gap-1.5" title={won(x.value)}>
            <div className="flex items-baseline gap-3 text-sm">
              <span className="min-w-0 flex-1 truncate font-semibold">{x.label}</span>
              <span className="num font-bold">{short(x.value)}</span>
              <span className="num w-12 text-right text-xs text-muted">{pct(x.value, total)}%</span>
            </div>
            {/* 2026-10-27 키트: 옅은 빈 막대 + 둥근 알약 */}
            <div className="h-2.5 overflow-hidden rounded-full bg-rail"><div className="fx-grow-x h-full rounded-full" style={{ width: `${Math.max(2, (x.value / max) * 100)}%`, background: 'linear-gradient(to right, var(--t-color-accent-2), var(--t-color-primary))' }} /></div>
          </li>
        ))}
      </ul>
    );
  };
  const head = (first: string) => (
    <thead>
      <tr className="border-b border-border bg-surface text-left">
        <th scope="col" className="px-3 py-2.5 text-xs font-semibold whitespace-nowrap text-muted">{first}</th>
        {COLS.map((k) => (
          <th key={k} scope="col" className="px-3 py-2 text-right whitespace-nowrap">{t(k)}</th>
        ))}
      </tr>
    </thead>
  );
  const row = (key: string, label: React.ReactNode, s: LaborSum, strong = false) => (
    <tr key={key} className={`border-b border-border ${strong ? 'bg-surface font-bold' : ''}`}>
      <td className="px-3 py-2 whitespace-nowrap">{label}</td>
      {cells(s).map((v, i) => (
        <td key={i} className={`num px-3 py-2 text-right whitespace-nowrap ${i === 7 ? 'font-bold' : ''}`}>{v}</td>
      ))}
    </tr>
  );
  // 큰 숫자는 셋 — 총인건비 · 지급 합계 · 사업주 부담. 실지급 · 공제 · 1인당 평균은 줄 아래에 붙여 같은 숫자를 두 번 보이지 않는다 (2026-10-26 의뢰인)
  // 지난달 대비 · 추이 (2026-12-23 의뢰인 · 플렉스 「변동 인건비」: 숫자 혼자 두지 말고 비교와 흐름을 같이) — 자료가 있는 마지막 달과 그 앞 달
  const filled = months12.filter((x) => x.m).map((x) => x.m!);
  const [lastM, prevM] = [filled[filled.length - 1], filled[filled.length - 2]];
  const delta = (k: 'total' | 'pay' | 'employer') => {
    if (!lastM || !prevM || prevM[k] <= 0) return null;
    const d = Math.round(((lastM[k] - prevM[k]) / prevM[k]) * 1000) / 10;
    return d === 0 ? null : { up: d > 0, text: t('vsPrevMonth', { p: `${d > 0 ? '+' : ''}${f.number(d)}`, m: Number(lastM.month.slice(5)) }) };
  };
  const trend = (k: 'total' | 'pay' | 'employer') => (filled.length >= 2 ? filled.map((m) => m[k]) : undefined);
  // 변동 인건비 — 근태 리포트 12달을 모아 느릴 수 있어 같은 높이 빈 틀을 먼저 보인다 (일용직만 고르면 초과근무수당이 없어 숨긴다)
  const tv = await getTranslations('admin.laborCost.var');
  const variable = kind === 'DAILY' ? null : (
    <Suspense fallback={<VariableSkeleton title={tv('title')} />}>
      <VariableCost year={year} practice={practice} groupId={groupId} pay={r.variable} today={toKstDate(new Date())} />
    </Suspense>
  );
  const kpis = [
    { k: 'cTotal', v: short(T.total), sub: t('kpiPeopleAvg', { n: f.number(T.people), avg: short(T.people > 0 ? Math.round(T.total / T.people) : 0) }), full: won(T.total), accent: true, d: delta('total'), tr: trend('total') },
    { k: 'cPay', v: short(T.pay), sub: t('kpiNetDed', { net: short(T.net), ded: short(T.deduction) }), full: won(T.pay), accent: false, d: delta('pay'), tr: trend('pay') },
    { k: 'cEmployer', v: short(T.employer), sub: t('kpiShare', { n: pct(T.employer, T.total) }), full: won(T.employer), accent: false, d: delta('employer'), tr: trend('employer') },
  ];

  return (
    <PageShell wide>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="flex flex-wrap items-center gap-x-1 text-2xl font-bold">
          {t('title')}
          {practice && <Chip>{t('practice')}</Chip>}
          {r.hasDraft && <Chip tone="warn">{t('draftChip')}</Chip>}
          <HelpTip>{t('intro')}</HelpTip>
        </h1>
        <div className="flex flex-wrap items-center gap-2">
          <nav className="flex gap-1.5" aria-label={t('fYear')}>
            {[thisYear - 2, thisYear - 1, thisYear].map((y) => (
            <Link prefetch={false} key={y} href={yearLink(y)} className={`inline-flex min-h-9 items-center rounded-button border px-3.5 text-sm font-semibold ${y === year ? 'border-primary bg-primary-tint text-primary' : 'border-border bg-bg text-muted hover:bg-surface'}`}>{y}</Link>
          ))}
        </nav>
          {r.rows > 0 && (
            <a href={`/api/admin/payroll/labor-cost?${filterQuery}`} className="inline-flex min-h-9 items-center gap-1.5 rounded-button bg-primary px-3.5 text-sm font-bold text-on-primary">
              <Download aria-hidden size={16} />
              {t('excel')}
            </a>
          )}
        </div>
      </div>
      {(kind || groupId || withDraft) && (
        <p className="flex flex-wrap items-center gap-2 text-sm">
          {kind && <Chip tone="info">{t(`kind.${kind}`)}</Chip>}
          {groupId && <Chip tone="info">{options.find((o) => o.id === groupId)?.label}</Chip>}
          {withDraft && <Chip tone="info">{t('fDraft')}</Chip>}
          <Link prefetch={false} href={`/admin/payroll/labor-cost?${new URLSearchParams({ y: String(year), ...(sp.live === '1' ? { live: '1' } : {}) })}`} className="font-bold text-primary underline">{t('clearFilters')}</Link>
        </p>
      )}
      <details className="rounded-card border border-border bg-bg px-4 py-2">
        <summary className="min-h-9 cursor-pointer py-1.5 text-sm font-semibold text-muted">{t('filters')}</summary>
        <form action="/admin/payroll/labor-cost" className="flex flex-wrap items-end gap-3 pt-2 pb-2 text-sm">
          {sp.live === '1' && <input type="hidden" name="live" value="1" />}
          <label className="flex flex-col gap-1">
            <span className="font-bold">{t('fYear')}</span>
            <Select name="y" defaultValue={String(year)} className={field}>
              {[...Array(6)].map((_, i) => thisYear + 1 - i).concat(year > thisYear + 1 || year < thisYear - 4 ? [year] : []).map((y) => (
                <option key={y} value={y}>{y}</option>
              ))}
            </Select>
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-bold">{t('fKind')}</span>
            <Select name="k" defaultValue={kind ?? ''} className={field}>
              <option value="">{t('all')}</option>
              <option value="REGULAR">{t('kind.REGULAR')}</option>
              <option value="BONUS">{t('kind.BONUS')}</option>
              <option value="DAILY">{t('kind.DAILY')}</option>
            </Select>
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-bold">{t('fGroup')}</span>
            <Select name="g" defaultValue={groupId ?? ''} className={field}>
              <option value="">{t('all')}</option>
              {options.map((o) => (
                <option key={o.id} value={o.id}>{o.label}</option>
              ))}
            </Select>
          </label>
          <label className="flex min-h-9 items-center gap-2">
            <input type="checkbox" name="draft" value="1" defaultChecked={withDraft} />
            {t('fDraft')}
          </label>
          <button type="submit" className="inline-flex min-h-9 items-center rounded-button bg-primary px-4 text-sm font-bold text-on-primary">{t('apply')}</button>
        </form>
      </details>
      {r.hasDraft && <p className="rounded-card border border-warn bg-warn-tint p-3 text-sm text-warn">{t('draftNote')}</p>}
      {r.blocked > 0 && <p className="rounded-card border border-warn bg-warn-tint p-3 text-sm text-warn">{t('blockedNote', { n: r.blocked })}</p>}
      {r.rows === 0 ? (
        <>
          <p className="rounded-card border border-border bg-bg p-4 text-sm text-faint">{t('empty')}</p>
          {/* 확정 대장이 없어도 연장시간(근태)은 있다 — 변동 인건비는 그대로 보인다 */}
          {variable}
        </>
      ) : (
        <>
          {/* ① 큰 숫자 네 칸 — 크기 · 모양이 모두 같다 */}
          <section aria-label={t('overview')}>
            {/* 2026-10-27 키트: 파스텔 지표 타일 (금액 전체는 칸에 마우스를 올리면 — title) */}
            <KpiStrip items={kpis.map((x) => ({ label: t(x.k), value: <span title={x.full}>{x.v}</span>, sub: x.sub, tone: x.accent ? 'primary' : 'default', delta: x.d, trend: x.tr }))} />
          </section>

          {/* ①-2 변동 인건비 (2026-12-23 의뢰인 · 플렉스 인사이트): 초과근무수당 · 연장시간을 부서별 선으로 */}
          {variable}

          {/* ② 월별 · 부서별 */}
          <div className="grid grid-cols-1 items-stretch gap-3 lg:grid-cols-2">
            <Card className="flex flex-col">
              <CardTitle aside={<span className="text-xs text-muted">{t('chartUnit')}</span>}>{t('chartMonth')}</CardTitle>
              {/* 지급 합계 위에 사업주 부담을 쌓는다 — 기둥 높이 = 총인건비 (2026-12-23) */}
              <ul className="flex flex-wrap gap-x-3 gap-y-1 pt-2 text-xs text-muted">
                <li className="flex items-center gap-1.5"><span aria-hidden className="size-2 rounded-full bg-primary" />{t('cPay')}</li>
                <li className="flex items-center gap-1.5"><span aria-hidden className="size-2 rounded-full bg-accent-2" />{t('cEmployer')}</li>
                {filled.length > 1 && <li className="num flex items-center gap-1.5"><span aria-hidden className="w-4 border-t-2 border-dashed border-text/60" />{t('avgMonth')} {short(T.total / filled.length)}</li>}
              </ul>
              <StackColumns
                ariaLabel={t('chartMonth')}
                refN={filled.length > 1 ? T.total / filled.length / 10_000 : undefined}
                columns={months12.map(({ n, m }) => ({ key: String(n), label: t('monthN', { n }), short: String(n), tip: m ? `${t('monthN', { n })} · ${won(m.total)}` : t('monthN', { n }), top: m && m === peak?.m ? short(m.total) : undefined, parts: m ? [{ key: 'pay', name: t('cPay'), color: 'var(--t-color-primary)', n: m.pay / 10_000, text: won(m.pay) }, { key: 'employer', name: t('cEmployer'), color: 'var(--t-color-accent-2)', n: m.employer / 10_000, text: won(m.employer) }] : [] }))}
              />
              {peak?.m && <p className="num pt-3 text-sm text-muted">{t('peak', { n: peak.n, amount: short(peak.m.total) })}</p>}
            </Card>
            <Card className="flex flex-col gap-3">
              <CardTitle>{t('byGroup')}</CardTitle>
              <BarList total={T.total} rows={groupRows.slice(0, 7).map((g) => ({ key: g.groupId ?? 'none', label: g.name, value: g.total }))} />
            </Card>
          </div>

          {/* ③ 지급 항목 · 공제 항목 */}
          <div className="grid grid-cols-1 items-stretch gap-3 lg:grid-cols-2">
            <Card className="flex flex-col gap-3">
              <CardTitle>{t('byPayItem')}</CardTitle>
              <PartRing ariaLabel={t('byPayItem')} centerLabel={t('cPay')} center={short(sumOf('PAYMENT'))} groups={ring('PAYMENT')} />
            </Card>
            <Card className="flex flex-col gap-3">
              <CardTitle>{t('byDeductionItem')}</CardTitle>
              <PartRing ariaLabel={t('byDeductionItem')} centerLabel={t('dedTotal')} center={short(sumOf('DEDUCTION'))} groups={ring('DEDUCTION')} />
            </Card>
          </div>

          {/* ④ 자세한 숫자 — 접어 둔다. 폰은 카드, PC는 표 */}
          <details className="rounded-card border border-border bg-bg px-4 py-2">
            <summary className="min-h-9 cursor-pointer py-1.5 text-sm font-semibold text-muted">{t('detail')}</summary>
            <div className="flex flex-col gap-6 pt-3 pb-2">
              {([['byMonth', t('cMonth'), r.months.map((m) => ({ key: m.month, label: m.month, s: m as LaborSum }))], ['byJob', t('cJob'), r.jobs.map((j) => ({ key: j.jobId ?? 'none', label: t('groupPeople', { name: j.name, n: j.people }), s: j as LaborSum }))], ['byEmployee', t('cEmployee'), r.employees.map((e) => ({ key: e.employeeId, label: e.name, s: e as LaborSum }))]] as const).map(([k, first, list]) => (
                <section key={k} className="flex flex-col gap-2">
                  <h2 className="text-base font-bold">{t(k)}</h2>
                  <ul className="flex flex-col divide-y divide-border lg:hidden">
                    {list.map((x) => (
                      <li key={x.key} className="flex flex-col gap-0.5 py-2">
                        <div className="flex items-baseline justify-between gap-3"><span className="font-semibold">{x.label}</span><span className="num font-bold">{won(x.s.total)}</span></div>
                        <span className="num text-xs text-muted">{subOf(x.s)}</span>
                      </li>
                    ))}
                  </ul>
                  <div className="table-ruled hidden overflow-x-auto lg:block">
                    <table className="w-full text-sm" data-labor={k}>
                      {head(first)}
                      <tbody>
                        {list.map((x) => row(x.key, x.label, x.s))}
                        {row('sum', t('sum'), T, true)}
                      </tbody>
                    </table>
                  </div>
                </section>
              ))}
              <section className="flex flex-col gap-2">
                <h2 className="text-base font-bold">{t('byPayItem')}</h2>
                <ul className="flex flex-col divide-y divide-border lg:hidden">
                  {r.items.filter((x) => x.kind === 'PAYMENT').map((x) => (
                    <li key={x.code} className="flex flex-col gap-0.5 py-2 text-sm">
                      <div className="flex items-baseline justify-between gap-3"><span className="font-semibold">{x.label} <span className="text-xs font-normal text-muted">{t('itemPeople', { n: x.people })}</span></span><span className="num font-bold">{won(x.amount)}</span></div>
                      <span className="num text-xs text-muted">{t('itemTaxLine', { taxable: short(x.amount - x.exempt), exempt: short(x.exempt) })}</span>
                    </li>
                  ))}
                </ul>
                <div className="table-ruled hidden overflow-x-auto lg:block">
                  <table className="w-full text-sm" data-labor="payItems">
                    <thead>
                      <tr className="border-b border-border bg-surface text-left">
                        {['cItem', 'cPay', 'cTaxable', 'cExempt', 'cPeople'].map((k, i) => (
                          <th key={k} scope="col" className={`px-3 py-2.5 text-xs font-semibold whitespace-nowrap text-muted ${i === 0 ? '' : 'text-right'}`}>{t(k)}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {r.items.filter((x) => x.kind === 'PAYMENT').map((x) => (
                        <tr key={x.code} className="border-b border-border">
                          <td className="px-3 py-2 whitespace-nowrap">{x.label}</td>
                          <td className="num px-3 py-2 text-right whitespace-nowrap font-bold">{won(x.amount)}</td>
                          <td className="num px-3 py-2 text-right whitespace-nowrap">{won(x.amount - x.exempt)}</td>
                          <td className="num px-3 py-2 text-right whitespace-nowrap">{x.exempt > 0 ? won(x.exempt) : <span className="text-faint">–</span>}</td>
                          <td className="num px-3 py-2 text-right whitespace-nowrap">{t('itemPeople', { n: x.people })}</td>
                        </tr>
                      ))}
                      <tr className="border-b border-border bg-surface font-bold">
                        <td className="px-3 py-2">{t('sum')}</td>
                        <td className="num px-3 py-2 text-right whitespace-nowrap">{won(r.items.filter((x) => x.kind === 'PAYMENT').reduce((a, x) => a + x.amount, 0))}</td>
                        <td className="num px-3 py-2 text-right whitespace-nowrap">{won(r.items.filter((x) => x.kind === 'PAYMENT').reduce((a, x) => a + x.amount - x.exempt, 0))}</td>
                        <td className="num px-3 py-2 text-right whitespace-nowrap">{won(r.items.filter((x) => x.kind === 'PAYMENT').reduce((a, x) => a + x.exempt, 0))}</td>
                        <td />
                      </tr>
                    </tbody>
                  </table>
                </div>
                <p className="text-xs text-faint">{t('taxNote')}</p>
              </section>
              <section className="flex flex-col gap-2">
                <h2 className="text-base font-bold">{t('byDeductionItem')}</h2>
                <ul className="flex flex-col divide-y divide-border">
                  {r.items.filter((x) => x.kind === 'DEDUCTION').map((x) => (
                    <li key={x.code} className="flex items-baseline justify-between gap-3 py-2 text-sm">
                      <span>{x.label} <span className="text-xs text-muted">{t('itemPeople', { n: x.people })}</span></span>
                      <span className="num font-bold">{won(x.amount)}</span>
                    </li>
                  ))}
                </ul>
              </section>
            </div>
          </details>
        </>
      )}
      <p className="text-xs text-faint">{t('note')}</p>
    </PageShell>
  );
}
