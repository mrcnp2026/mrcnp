// 조직도 — 최대 3단계 (2026-10-05 2단계 → 2026-10-25 3단계, 의뢰인). 직원을 묶어 보는 용도다. 승인 권한은 조직과 무관하게 관리자에게만 있다.
// 숫자는 그 조직에 속한 재직 직원 수 (위 조직 줄은 하위 조직 직원까지 더한 수).
import { getFormatter, getTranslations } from 'next-intl/server';
import { getMe } from '@/lib/auth';
import { HelpTip } from '@/components/Help';
import Link from 'next/link';
import { PageShell } from '@/components/ui';
import { companyName } from '@/lib/company'; // 통합설정 › 회사 기본설정의 회사명 (2026-10-18)
import { buildNested, groupPath, type LeaderLevel, type OrgNode } from '@/lib/org';
import { loadLeaders, loadOrgGroups, photoUrls } from '@/lib/org-data';
import { createAdminClient } from '@/lib/supabase/admin';
import { toKstDate } from '@/lib/time';
import { GroupManager, type TreeRow } from './GroupManager';
import { OrgDiagram } from './OrgDiagram';
import { OrgTools } from './OrgTools';
import { adminPage } from '@/lib/admin-gate';
import { NOT_SYSTEM_ADMIN } from '@/lib/system-admin'; // 시스템관리자는 목록에 보이지 않는다 (2026-10-18)

// members=1 팀원 포함 — 부서장 · 팀원 이름 옆에 얼굴 사진 (개발-70 → 개발-72: 사진형 · 개편 판은 뺐다)
export default async function OrgPage({ searchParams }: { searchParams: Promise<{ members?: string; pay?: string }> }) {
  await adminPage(); // 관리 화면 이중 확인 (lib/admin-gate)
  const t = await getTranslations('admin.org');
  const sp = await searchParams;
  const today = toKstDate(new Date());
  const withMembers = sp.members === '1';
  const [groups, { data: people }, leaders] = await Promise.all([
    loadOrgGroups(),
    createAdminClient().from('profiles').select('id, name, group_id, job_title, role, manager_level, admin_level').or(NOT_SYSTEM_ADMIN).eq('active', true).order('name'),
    loadLeaders(today),
  ]);
  const staff = people ?? [];
  const faces = withMembers ? await photoUrls(staff.map((p) => p.id)) : new Map<string, string>();
  const face = (id: string) => (withMembers ? (faces.get(id) ?? null) : undefined);
  const countOf = new Map<string, number>();
  for (const p of staff) if (p.group_id) countOf.set(p.group_id, (countOf.get(p.group_id) ?? 0) + 1);
  // 부서장의 권한 등급 — 조직도에 직책으로 붙이고, 자리(맨 위 = 사업부장, 팀 = 팀장)와 다르면 알린다 (2026-12-20 의뢰인). 대표는 null, 최고관리자는 겸직(admin)
  const levelOf = (id: string): LeaderLevel => {
    const p = staff.find((x) => x.id === id);
    if (!p || (p.role === 'admin' && p.admin_level === 'ceo')) return null;
    if (p.role === 'admin') return 'admin';
    return p.role === 'manager' ? ((p.manager_level as 'team' | 'division' | null) ?? 'team') : 'employee';
  };
  // 조직별 월 계약 합계 (2026-12-23 의뢰인: 플렉스처럼 조직도에서 인건비가 바로 보이게) — 급여를 볼 수 있는 관리자만.
  // 월급제 금액 + 연봉제 ÷ 12. 시급제는 월 금액이 정해져 있지 않아 더하지 않고 사람 수만 따로 보인다(추정 금액을 만들지 않는다).
  const me = await getMe();
  const canPay = !!me && me.role === 'admin' && me.canViewPayroll;
  // 기본은 끔 — 켜면(pay=1) 화면 · PNG · PDF에 금액이 함께 나간다. 화면 공유 · 출력 때 금액이 실수로 나가지 않게 (2026-12-23 의뢰인: 골라서 보기)
  const seePay = canPay && sp.pay === '1';
  const monthly = new Map<string, number>();
  const hourlyIds = new Set<string>();
  if (seePay) {
    const { data: cs } = await createAdminClient().from('payroll_contract_versions').select('employee_id, pay_type, amount').eq('status', 'active').lte('valid_from', today).or(`valid_to.is.null,valid_to.gt.${today}`);
    for (const c of cs ?? []) {
      if (c.pay_type === 'HOURLY') hourlyIds.add(c.employee_id as string);
      else monthly.set(c.employee_id as string, Math.round(Number(c.amount) / (c.pay_type === 'ANNUAL' ? 12 : 1)));
    }
  }
  const f = await getFormatter();
  const short = (v: number) => (v >= 100_000_000 ? `${f.number(Math.round(v / 10_000_000) / 10)}${t('unitEok')}` : `${f.number(Math.round(v / 10_000))}${t('unitMan')}`);
  type Sum = { won: number; hourly: number };
  const sumOf = new Map<string, Sum>();
  const rowOf = (n: OrgNode): TreeRow => {
    const children = n.children.map(rowOf);
    const count = countOf.get(n.id) ?? 0;
    const l = leaders.get(n.id);
    const mine = staff.filter((p) => p.group_id === n.id);
    const s: Sum = { won: mine.reduce((a, p) => a + (monthly.get(p.id) ?? 0), 0), hourly: mine.filter((p) => hourlyIds.has(p.id)).length };
    for (const c of children) {
      const cs = sumOf.get(c.id)!;
      s.won += cs.won;
      s.hourly += cs.hourly;
    }
    sumOf.set(n.id, s);
    return {
      pay: seePay && (s.won > 0 || s.hourly > 0) ? { won: s.won > 0 ? t('payMonthly', { v: short(s.won) }) : null, hourly: s.hourly > 0 ? t('payHourly', { n: s.hourly }) : null, full: f.number(s.won) } : undefined,
      id: n.id, name: n.name, active: n.active, count, total: count + children.reduce((a, c) => a + c.total, 0), children,
      kind: n.kind ?? null, validFrom: n.validFrom ?? null, validTo: n.validTo ?? null,
      leader: l ? { id: l.employeeId, name: l.name, photo: face(l.employeeId), level: levelOf(l.employeeId) } : null,
      members: withMembers ? staff.filter((p) => p.group_id === n.id && p.id !== l?.employeeId).map((p) => ({ id: p.id, name: p.name, title: p.job_title ?? null, photo: face(p.id) })) : undefined,
    };
  };
  const tree = buildNested(groups).map(rowOf);
  const rootPay = seePay ? tree.reduce((a, d) => ({ won: a.won + sumOf.get(d.id)!.won, hourly: a.hourly + sumOf.get(d.id)!.hourly }), { won: 0, hourly: 0 }) : null;
  // 검사 스크립트가 만든 그룹(e2e-…)은 숨긴 목록에도 보이지 않게 (검사 계정과 같은 규칙)
  const hidden = groups.filter((g) => !g.active && !g.name.startsWith('e2e-')).map((g) => ({ id: g.id, name: g.name, active: false, count: 0, path: groupPath(groups, g.id) ?? g.name }));

  return (
    <PageShell wide>
      {/* 인쇄: 가로 A4 한 장에 조직도 도형만 (메뉴 · 단추는 globals.css의 print 규칙으로 빠진다) */}
      <style>{'@media print { @page { size: A4 landscape; margin: 12mm; } }'}</style>
      <Link prefetch={false} href="/admin/members" data-noprint className="-mb-2 inline-flex min-h-11 items-center self-start text-sm font-medium text-muted">
        ‹ {t('back')}
      </Link>
      <div className="flex flex-wrap items-center justify-between gap-2 px-1">
        <h1 className="flex flex-wrap items-center gap-x-1 text-2xl font-bold">{t('title')}<HelpTip>{t('intro')}</HelpTip></h1>
        <span className="hidden text-sm text-muted print:inline">{today}</span>
        <OrgTools members={withMembers} pay={canPay ? seePay : null} today={today} />
      </div>
      <OrgDiagram root={await companyName()} rootPay={rootPay && rootPay.won > 0 ? { won: t('payMonthly', { v: short(rootPay.won) }), hourly: rootPay.hourly > 0 ? t('payHourly', { n: rootPay.hourly }) : null, full: f.number(rootPay.won) } : undefined} tree={tree} countLabel={(n) => t('count', { n })} leaderTitle={(l) => t(`leaderTitle.${l}`)} />
      <div data-noprint className="flex flex-col gap-3">
        <GroupManager tree={tree} hidden={hidden} people={staff.map((p) => ({ id: p.id, label: p.name }))} today={today} />
      </div>
    </PageShell>
  );
}
