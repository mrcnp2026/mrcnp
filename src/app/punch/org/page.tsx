// 조직도 (직원용) — 부서 › 팀 › 사람, 오늘 자리에 없는 사람 표시 (PRD v1.3 37.4, L18 · L20).
// ★ 보이는 것: 이름 · 직책 · 소속, 그리고 「오늘 휴가」 / 「오늘 외근 · 출장 · 재택」뿐이다(승인된 것만).
// ★ 보이지 않는 것: 휴가 종류 · 사유 · 잔여 · 증빙 · 전화번호 · 급여. 하루보다 짧은 휴가는 「부분 휴가」로만 보인다.
// 폰에서 가로로 넘치지 않게 한 줄씩 쌓는다.
// 2026-12-23 의뢰인: 「사업부장이 어떻게 나오는지 팀장이 어떻게 나오는지」 — 관리자 조직도(12-20)와 같은 기준으로: 부서 · 팀 맨 위에 부서장(+ 권한 직책),
//   겸직(다른 소속의 최고관리자가 부서장)도 그 부서 맨 위에. 이름 아래 직책은 사업부장 · 팀장 권한이 있으면 권한 직책(손으로 적은 직책 칸보다 먼저).
import { getTranslations } from 'next-intl/server';
import { HelpTip } from '@/components/Help';
import { redirect } from 'next/navigation';
import { Chip, PageShell } from '@/components/ui';
import { OFFICE } from '@/config/office';
import { getMe } from '@/lib/auth';
import { groupPeople, leaderTitleOf, wantLevel, type LeaderLevel } from '@/lib/org';
import { loadLeaders, loadOrgGroups } from '@/lib/org-data';
import { createAdminClient } from '@/lib/supabase/admin';
import { toKstDate } from '@/lib/time';

export default async function OrgPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const me = await getMe();
  if (!me) redirect('/login');
  const [t, ta, sp] = await Promise.all([getTranslations('org'), getTranslations('admin.org'), searchParams]);
  const today = toKstDate(new Date());
  const db = createAdminClient();
  // 조직도는 전 직원이 본다(지점관리자의 열람 범위와 무관한 공개 정보) — 그래서 범위를 거는 읽기 함수를 쓰지 않고, 필요한 칸만 직접 읽는다
  const [groups, { data: people }, { data: leaves }, { data: works }, leaders] = await Promise.all([
    loadOrgGroups(),
    db.from('profiles').select('id, name, employee_no, job_title, group_id, role, manager_level, admin_level').eq('active', true).order('name'),
    db.from('leave_requests').select('employee_id, days').eq('status', 'approved').eq('is_test', OFFICE.practiceMode).lte('start_date', today).gte('end_date', today),
    db.from('work_requests').select('employee_id').eq('status', 'approved').eq('is_test', OFFICE.practiceMode).lte('start_date', today).gte('end_date', today),
    loadLeaders(today),
  ]);
  const q = (sp.q ?? '').trim().slice(0, 40).toLowerCase();
  const list = (people ?? [])
    .filter((p) => !(p.employee_no as string | null)?.startsWith('e2e-') && p.employee_no !== OFFICE.ownerEmployeeNo) // 시스템관리자는 직원이 아니다 (2026-10-17)
    .filter((p) => !q || (p.name as string).toLowerCase().includes(q) || ((p.job_title as string | null) ?? '').toLowerCase().includes(q))
    .map((p) => ({ id: p.id as string, name: p.name as string, title: (p.role === 'manager' ? ta(`leaderTitle.${(p.manager_level as string | null) === 'team' ? 'team' : 'division'}`) : null) ?? (p.job_title as string | null) ?? '', groupId: p.group_id as string | null, teamLead: p.role === 'manager' && ((p.manager_level as string | null) ?? 'team') === 'team' }));
  // 부서장의 권한 등급 — 관리자 조직도와 같은 판단(lib/org leaderTitleOf). 대표는 직책 없음, 최고관리자는 자리 직책
  const levelOf = (id: string): LeaderLevel => {
    const p = (people ?? []).find((x) => x.id === id);
    if (!p || (p.role === 'admin' && p.admin_level === 'ceo')) return null;
    if (p.role === 'admin') return 'admin';
    return p.role === 'manager' ? ((p.manager_level as 'team' | 'division' | null) ?? 'team') : 'employee';
  };
  // 부서장 = 조직도에서 지정한 사람. 지정이 없으면 그 조직에 그 자리 권한(맨 위 = 사업부장, 팀 = 팀장)을 가진 사람 —
  //   2026-12-23 의뢰인: 「2공장은 사업부장이 이형국처럼 위로 안 올라가고 가나다순」(운영엔 부서장 지정이 아직 없었다). 여럿이면 이름순 첫 사람
  const leaderOf = (groupId: string, depth: number) => {
    const l = leaders.get(groupId);
    if (l) {
      const title = leaderTitleOf(levelOf(l.employeeId), depth);
      return { id: l.employeeId, name: l.name, title: title ? ta(`leaderTitle.${title}`) : '' };
    }
    const want = wantLevel(depth);
    const p = (people ?? []).find((x) => x.group_id === groupId && x.role === 'manager' && ((x.manager_level as string | null) ?? 'team') === want && list.some((y) => y.id === x.id));
    return p ? { id: p.id as string, name: p.name as string, title: ta(`leaderTitle.${want}`) } : null;
  };
  const away = new Map<string, 'leave' | 'partLeave' | 'out'>();
  for (const w of works ?? []) away.set(w.employee_id as string, 'out');
  for (const l of leaves ?? []) away.set(l.employee_id as string, Number(l.days) >= 1 ? 'leave' : 'partLeave');
  const sections = groupPeople(groups, list).filter((s) => s.count > 0);
  const person = (p: (typeof list)[number]) => (
    <li key={p.id} className="flex min-h-11 min-w-0 items-center gap-2 border-b border-border py-1.5">
      {/* 이름 앞 파스텔 네모 — 사람마다 같은 색 (2026-10-28 키트) */}
      <span aria-hidden className={`flex size-8 shrink-0 items-center justify-center rounded-chip text-xs font-bold bg-primary-tint text-primary`}>{p.name.slice(0, 1)}</span>
      <span className="min-w-0 flex-1">
        <span className="block truncate font-bold">{p.name}</span>
        {p.title && <span className="block truncate text-xs text-muted">{p.title}</span>}
      </span>
      {away.has(p.id) && <Chip tone={away.get(p.id) === 'out' ? 'info' : 'warn'}>{t(`away.${away.get(p.id)}`)}</Chip>}
    </li>
  );

  const deptLeader = (sec: (typeof sections)[number]) => (sec.dept ? leaderOf(sec.dept.id, 1) : null);
  const directLeads = (sec: (typeof sections)[number]) => sec.direct.filter((p) => p.teamLead && p.id !== deptLeader(sec)?.id);
  const directRest = (sec: (typeof sections)[number]) => sec.direct.filter((p) => !p.teamLead && p.id !== deptLeader(sec)?.id);
  const leaderRow = (l: { id: string; name: string; title: string }) => (
    <div className="mt-2 flex min-h-12 items-center gap-3 rounded-button bg-primary-tint px-3 py-2">
      <span aria-hidden className="flex size-8 shrink-0 items-center justify-center rounded-chip bg-bg text-xs font-bold text-primary">{l.name.slice(0, 1)}</span>
      <span className="min-w-0 flex-1">
        <span className="block truncate font-bold">{l.name}</span>
        <span className="block truncate text-xs text-primary-ink">{l.title ? `${t('leader')} · ${l.title}` : t('leader')}</span>
      </span>
      {away.has(l.id) && <Chip tone={away.get(l.id) === 'out' ? 'info' : 'warn'}>{t(`away.${away.get(l.id)}`)}</Chip>}
    </div>
  );

  return (
    <PageShell>
      <div>
        <h1 className="flex flex-wrap items-center gap-x-1 text-2xl font-bold">{t('title')}<HelpTip>{t('intro')}</HelpTip></h1>
      </div>
      <form action="/punch/org" className="flex gap-2">
        <input name="q" defaultValue={sp.q ?? ''} placeholder={t('search')} aria-label={t('search')} className="min-h-11 min-w-0 flex-1 rounded-button border border-border bg-bg px-3" autoComplete="off" />
        <button type="submit" className="inline-flex min-h-11 items-center rounded-button bg-primary px-4 font-bold text-on-primary">
          {t('find')}
        </button>
      </form>
      {sections.length === 0 && <p className="rounded-card bg-bg p-5 text-sm text-faint">{t('empty')}</p>}
      {sections.map((s) => (
        <section key={s.dept?.id ?? 'none'} className="rounded-card border border-border bg-bg p-4">
          <h2 className="flex items-center justify-between gap-2 text-lg font-bold">
            <span className="truncate">{s.dept?.name ?? t('unassigned')}</span>
            <span className="num text-sm font-normal text-muted">{t('count', { n: s.count })}</span>
          </h2>
          {/* 부서장 — 부서 맨 위에 따로 (겸직이면 다른 소속이어도) */}
          {deptLeader(s) && leaderRow(deptLeader(s)!)}
          {/* 팀 없이 부서에 바로 있는 팀장 — 팀 안의 팀장(이름 옆 초록 칩)과 같은 모양으로 부서장 아래에 (2026-12-23 의뢰인: 「3공장 이택준은 팀장이 맞는데 왜 1 · 2공장 팀장이랑 다르게」) */}
          {directLeads(s).length > 0 && (
            <p className="flex flex-wrap items-center gap-2 pt-2">
              {directLeads(s).map((p) => (
                <span key={p.id} className="inline-flex items-center gap-1 rounded-chip bg-primary-tint px-2 py-0.5 text-xs font-semibold text-primary-ink">{p.name} · {p.title}</span>
              ))}
            </p>
          )}
          {/* 두 줄로 나란히 — 한 사람 한 줄이면 1공장(12명)만으로 화면이 다 찼다 (2026-10-17 디자인). 부서장 · 팀장은 위에 있으므로 뺀다 */}
          {directRest(s).length > 0 && <ul className="grid grid-cols-2 gap-x-4 pt-1 lg:grid-cols-3">{directRest(s).map(person)}</ul>}
          {s.teams.filter((x) => x.people.length > 0).map((x) => {
            const lead = leaderOf(x.team.id, x.team.depth);
            const rest = x.people.filter((p) => p.id !== lead?.id);
            return (
              <div key={x.team.id} className="pt-3">
                {/* 팀 이름 옆에 팀장 (이름 · 직책) */}
                <h3 className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-sm">
                  <span className="truncate font-bold text-muted">{x.team.label}</span>
                  {lead && <span className="inline-flex items-center gap-1 rounded-chip bg-primary-tint px-2 py-0.5 text-xs font-semibold text-primary-ink">{lead.name}{lead.title && ` · ${lead.title}`}</span>}
                </h3>
                {rest.length > 0 && <ul className="grid grid-cols-2 gap-x-4 lg:grid-cols-3">{rest.map(person)}</ul>}
              </div>
            );
          })}
        </section>
      ))}
    </PageShell>
  );
}
