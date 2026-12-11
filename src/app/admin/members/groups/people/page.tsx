// 부서원 조회 (개발-70, withHR 소개서 20쪽) — 부서 고르기 → 부서장 · 인원 → 부서원 카드(사진 · 직함 · 연락처). 하위 조직 포함. 엑셀. 관리자만.
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { Card, Chip, PageShell } from '@/components/ui';
import { adminPage } from '@/lib/admin-gate';
import { groupPath, groupScope, orgOptions } from '@/lib/org';
import { loadLeaders, loadOrgGroups, photoUrls } from '@/lib/org-data';
import { createAdminClient } from '@/lib/supabase/admin';
import { NOT_SYSTEM_ADMIN } from '@/lib/system-admin';
import { toKstDate } from '@/lib/time';

export default async function OrgPeoplePage({ searchParams }: { searchParams: Promise<{ g?: string }> }) {
  await adminPage();
  const t = await getTranslations('admin.org');
  const sp = await searchParams;
  const today = toKstDate(new Date());
  const [groups, leaders, { data: people }] = await Promise.all([
    loadOrgGroups(),
    loadLeaders(today),
    createAdminClient().from('profiles').select('id, name, group_id, job_title, phone, email').or(NOT_SYSTEM_ADMIN).eq('active', true).order('name'),
  ]);
  const staff = people ?? [];
  const options = orgOptions(groups);
  const pick = sp.g && options.some((o) => o.id === sp.g) ? sp.g : null;
  const scope = pick ? groupScope(groups, pick) : null;
  const shown = staff.filter((p) => (scope ? !!p.group_id && scope.has(p.group_id) : true));
  const faces = await photoUrls(shown.map((p) => p.id));
  const headOf = (id: string) => staff.filter((p) => p.group_id && groupScope(groups, id).has(p.group_id)).length;
  const isLeader = (p: { id: string; group_id: string | null }) => [...leaders.values()].some((l) => l.employeeId === p.id && l.groupId === p.group_id);
  const list = (
            <ul className="flex flex-col">
              <li>
                <Link prefetch={false} href="/admin/members/groups/people" className={`flex min-h-11 items-center justify-between px-4 text-sm ${pick ? '' : 'bg-primary-tint font-bold text-primary'}`}>
                  <span>{t('allGroups')}</span>
                  <span className="num text-faint">{staff.length}</span>
                </Link>
              </li>
              {options.map((o) => (
                <li key={o.id}>
                  <Link prefetch={false} href={`/admin/members/groups/people?g=${o.id}`} className={`flex min-h-11 items-center justify-between gap-2 px-4 text-sm ${pick === o.id ? 'bg-primary-tint font-bold text-primary' : ''}`}>
                    <span className="min-w-0 truncate">{o.label}</span>
                    <span className="flex shrink-0 items-center gap-2 text-xs text-muted">
                      {leaders.get(o.id)?.name}
                      <span className="num text-faint">{headOf(o.id)}</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
  );
  const chip = 'inline-flex h-9 items-center rounded-button border border-border bg-bg px-3 text-sm font-semibold text-text hover:bg-surface';

  return (
    <PageShell wide>
      <Link prefetch={false} href="/admin/members/groups" className="-mb-2 inline-flex min-h-11 items-center self-start text-sm font-medium text-muted">‹ {t('title')}</Link>
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-bold">{t('peopleTitle')}</h1>
        <a href={`/api/admin/org/export${pick ? `?g=${pick}` : ''}`} className={chip}>{t('excel')}</a>
      </header>
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-[18rem_1fr]">
        {/* 부서 목록 — 폰: 접어 두고 고른 부서 이름만 / 넓은 화면: 늘 펼침 */}
        <Card className="p-0 py-1">
          <details className="lg:hidden">
            <summary className="flex min-h-12 cursor-pointer items-center px-4 text-sm font-semibold">{pick ? groupPath(groups, pick) : t('allGroups')}</summary>
            {list}
          </details>
          <div className="hidden lg:block">{list}</div>
        </Card>
        <div className="flex flex-col gap-2">
          <p className="px-1 text-sm text-muted">{t('peopleCount', { n: shown.length })}</p>
          {shown.length === 0 ? (
            <p className="px-1 text-sm text-faint">{t('peopleEmpty')}</p>
          ) : (
            <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-3">
              {shown.map((p) => (
                <li key={p.id}>
                  <Link prefetch={false} href={`/admin/members/${p.id}`} className="flex items-center gap-3 rounded-card bg-bg p-3 hover:bg-surface">
                    {faces.get(p.id) ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={faces.get(p.id)} alt="" className="size-14 shrink-0 rounded-full object-cover" />
                    ) : (
                      <span aria-hidden className="flex size-14 shrink-0 items-center justify-center rounded-full bg-surface text-lg font-bold text-muted">{p.name.slice(0, 1)}</span>
                    )}
                    <span className="flex min-w-0 flex-col text-sm">
                      <span className="flex items-center gap-1.5 font-bold">{p.name}{isLeader(p) && <Chip tone="info">{t('leader')}</Chip>}</span>
                      <span className="truncate text-muted">{groupPath(groups, p.group_id) ?? t('unassigned')}{p.job_title ? ` · ${p.job_title}` : ''}</span>
                      {p.phone && <span className="num text-xs text-muted">{p.phone}</span>}
                      {p.email && <span className="truncate text-xs text-faint">{p.email}</span>}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </PageShell>
  );
}
