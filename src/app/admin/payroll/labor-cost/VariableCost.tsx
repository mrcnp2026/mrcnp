// 변동 인건비 묶음 (2026-12-23 의뢰인 · 플렉스 인사이트 「변동 인건비」) — 서버에서 근태 연장시간까지 모아 카드 부품에 넘긴다.
// 급여 쪽(초과근무수당 · 지급 합계)은 인건비 현황 계산(buildLaborCost.variable)을 그대로 받는다 — 같은 확정 대장 · 같은 조직 거르기.
// 근태 쪽은 달마다의 근태 리포트(monthReport, 지난 달은 10분 보관)에서 직원별 인정 연장(분)을 맨 위 부서로 모은다. 느릴 수 있어 부르는 쪽이 Suspense로 감싼다.
import { getTranslations } from 'next-intl/server';
import { loadOrgGroups } from '@/lib/org-data';
import { buildSeries, type VarAtt, type VarPay } from '@/lib/payroll/variable-cost';
import { annualMonths } from '@/lib/report-annual';
import { monthReport } from '@/lib/report-month-cache';
import { VariableCards } from './VariableCards';

const MAX_LINES = 5; // 선 색은 5가지(series-1~5) — 넘치면 나머지를 「기타」로 묶는다 (dataviz: 색을 만들어 늘리지 않는다)

export async function VariableCost({ year, practice, groupId, pay, today }: { year: number; practice: boolean; groupId: string | null; pay: VarPay[]; today: string }) {
  const [t, months, groups] = await Promise.all([getTranslations('admin.laborCost.var'), annualMonths(year), loadOrgGroups()]);
  const topOf = (id: string | null): string | null => {
    let g = id ? groups.find((x) => x.id === id) : undefined;
    for (let n = 0; g?.parentId && n < 5; n++) g = groups.find((x) => x.id === g!.parentId) ?? g;
    return g?.id ?? null;
  };
  // 이번 달은 1분 보관 — 직원 상세 근무 막대와 보관본을 같이 쓴다
  const reports = await Promise.all(months.map((ym) => monthReport({ ym, practice, groupId, basis: 'at_month_end' }, 60_000).catch(() => null)));
  const att: VarAtt[] = [];
  reports.forEach((r, i) => {
    if (!r) return;
    const acc = new Map<string, VarAtt>();
    for (const e of r.employees) {
      if (e.presentDays <= 0) continue; // 그 달 일한 사람만 1인당 평균에 센다
      const dept = topOf(e.groupId);
      const k = dept ?? '';
      const x = acc.get(k) ?? acc.set(k, { month: months[i], dept, otMinutes: 0, people: 0 }).get(k)!;
      x.otMinutes += e.overtimeMinutes;
      x.people += 1;
    }
    att.push(...acc.values());
  });
  const allMonths = [...new Set([...months, ...pay.map((x) => x.month)])].filter((m) => m.startsWith(String(year))).sort();
  // 부서 순서 = 조직도 순서(색이 부서를 따라간다 — 걸러도 색이 바뀌지 않게). 5개를 넘으면 뒤는 「기타」
  const sorted = [...groups].sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name)); // 조직도와 같은 순서
  const order = (id: string | null) => (id ? sorted.findIndex((g) => g.id === id) : 9999);
  const ids = [...new Set([...pay.map((x) => x.dept), ...att.map((x) => x.dept)])].sort((a, b) => order(a) - order(b));
  const keep = ids.length > MAX_LINES ? ids.slice(0, MAX_LINES - 1) : ids;
  const fold = (d: string | null) => (keep.includes(d) ? d : 'other');
  const series = buildSeries(allMonths, pay.map((x) => ({ ...x, dept: fold(x.dept) })), att.map((x) => ({ ...x, dept: fold(x.dept) })), [...keep, 'other']);
  const names = Object.fromEntries(series.depts.map((d) => [d.id ?? '', d.id === 'other' ? t('other') : d.id ? (groups.find((g) => g.id === d.id)?.name ?? t('unassigned')) : t('unassigned')]));
  return <VariableCards series={series} names={names} current={today.slice(0, 7)} />;
}

/** 기다리는 동안 같은 높이의 빈 틀 (화면이 밀리지 않게) */
export function VariableSkeleton({ title }: { title: string }) {
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-lg font-bold">{title}</h2>
      <div className="grid gap-3 lg:grid-cols-2">
        {[0, 1, 2, 3].map((k) => (
          <div key={k} className="h-72 rounded-card border border-border bg-bg" />
        ))}
      </div>
    </section>
  );
}
