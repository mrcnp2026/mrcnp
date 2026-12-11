// 조직도 — 최대 3단계 (2026-10-05 2단계 → 2026-10-25 3단계, 의뢰인). 직원을 묶어 보는 용도다. 승인 권한은 조직과 무관하게 관리자에게만 있다.
// 숫자는 그 조직에 속한 재직 직원 수 (위 조직 줄은 하위 조직 직원까지 더한 수).
import { getTranslations } from 'next-intl/server';
import { HelpTip } from '@/components/Help';
import Link from 'next/link';
import { PageShell } from '@/components/ui';
import { companyName } from '@/lib/company'; // 통합설정 › 회사 기본설정의 회사명 (2026-10-18)
import { buildNested, groupPath, type OrgNode } from '@/lib/org';
import { loadLeaders, loadOrgGroups, loadRevisions, loadRevisionSnapshot, photoUrls, type RevisionNode } from '@/lib/org-data';
import { createAdminClient } from '@/lib/supabase/admin';
import { toKstDate } from '@/lib/time';
import { GroupManager, type TreeRow } from './GroupManager';
import { OrgDiagram } from './OrgDiagram';
import { OrgTools } from './OrgTools';
import { PrintButton } from './PrintButton';
import { adminPage } from '@/lib/admin-gate';
import { NOT_SYSTEM_ADMIN } from '@/lib/system-admin'; // 시스템관리자는 목록에 보이지 않는다 (2026-10-18)

// ?rev= 개편 판으로 그 때 조직도 · photo=1 사진형 · members=1 팀원 포함 (개발-70)
export default async function OrgPage({ searchParams }: { searchParams: Promise<{ rev?: string; photo?: string; members?: string }> }) {
  await adminPage(); // 관리 화면 이중 확인 (lib/admin-gate)
  const t = await getTranslations('admin.org');
  const sp = await searchParams;
  const today = toKstDate(new Date());
  const photo = sp.photo === '1', withMembers = sp.members === '1';
  const [groups, { data: people }, leaders, revisions] = await Promise.all([
    loadOrgGroups(),
    createAdminClient().from('profiles').select('id, name, group_id, job_title').or(NOT_SYSTEM_ADMIN).eq('active', true).order('name'),
    loadLeaders(today),
    loadRevisions(),
  ]);
  const past = sp.rev && /^[0-9a-f-]{36}$/i.test(sp.rev) ? await loadRevisionSnapshot(sp.rev) : null;
  const staff = people ?? [];
  const faces = photo ? await photoUrls([...staff.map((p) => p.id)]) : new Map<string, string>();
  const face = (id: string) => (photo ? (faces.get(id) ?? null) : undefined);
  const countOf = new Map<string, number>();
  for (const p of staff) if (p.group_id) countOf.set(p.group_id, (countOf.get(p.group_id) ?? 0) + 1);
  const rowOf = (n: OrgNode): TreeRow => {
    const children = n.children.map(rowOf);
    const count = countOf.get(n.id) ?? 0;
    const l = leaders.get(n.id);
    return {
      id: n.id, name: n.name, active: n.active, count, total: count + children.reduce((a, c) => a + c.total, 0), children,
      kind: n.kind ?? null, validFrom: n.validFrom ?? null, validTo: n.validTo ?? null,
      leader: l ? { id: l.employeeId, name: l.name, photo: face(l.employeeId) } : null,
      members: withMembers ? staff.filter((p) => p.group_id === n.id && p.id !== l?.employeeId).map((p) => ({ id: p.id, name: p.name, title: p.job_title ?? null, photo: face(p.id) })) : undefined,
    };
  };
  const tree = buildNested(groups).map(rowOf);
  // 개편 판: 그 날 사본으로 그린다(사람 목록 · 고치기 없음)
  const pastRow = (nodes: RevisionNode[], parent: string | null): TreeRow[] =>
    nodes.filter((x) => x.parentId === parent).sort((a, b) => a.sortOrder - b.sortOrder).map((x) => {
      const children = pastRow(nodes, x.id);
      return { id: x.id, name: x.name, active: true, count: x.headcount, total: x.headcount + children.reduce((a, c) => a + c.total, 0), children, kind: x.kind, leader: x.leader ? { id: '', name: x.leader } : null };
    });
  const shown = past ? pastRow(past.nodes, null) : tree;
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
        <span className="hidden text-sm text-muted print:inline">{past ? past.effectiveOn : today}</span>
        <PrintButton />
      </div>
      <OrgTools revisions={revisions} rev={past?.id ?? null} photo={photo} members={withMembers} today={today} />
      {past && <p data-noprint className="rounded-card bg-warn-tint px-4 py-2 text-sm text-warn">{t('pastNote', { d: past.effectiveOn, memo: past.memo ?? '' })}</p>}
      <OrgDiagram root={await companyName()} tree={shown} countLabel={(n) => t('count', { n })} />
      {!past && (
        <div data-noprint className="flex flex-col gap-3">
          <GroupManager tree={tree} hidden={hidden} people={staff.map((p) => ({ id: p.id, label: p.name }))} today={today} />
        </div>
      )}
    </PageShell>
  );
}
