'use client';
// 직원 상세 탭 — 누르면 브라우저 안에서 바로 바뀐다 (2026-12-23 의뢰인: 「정보나 급여를 누르면 반응이 엄청 느려」).
// 예전엔 탭마다 서버가 화면 전체를 다시 만들었고 그동안 눌린 표시도 없었다. 이제 네 탭을 한 번에 받아 두고 보이는 것만 바꾼다.
// 주소(?tab=)는 그대로 바뀌어 새로 고침 · 뒤로 가기 · 바깥에서 오는 링크가 같은 탭을 연다.
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import type { ComponentProps, ReactNode } from 'react';

const TABS = ['insight', 'info', 'pay', 'manage'] as const;
export type Tab = (typeof TABS)[number];

/** 주소 → 탭. 휴게 고치기 링크는 관리, 명세서 쪽 넘김(sp)은 급여, 예전 ?tab=notes 등 모르는 값은 인사이트 */
function useTab(seePay: boolean): Tab {
  const q = useSearchParams();
  if (q.get('edit') === 'break') return 'manage';
  const tab = TABS.find((k) => k === q.get('tab')) ?? (q.get('sp') ? 'pay' : 'insight');
  return tab === 'pay' && !seePay ? 'insight' : tab;
}

/** 이 화면 안의 다른 탭으로 — 서버에 다시 묻지 않는다. 새 창으로 열기(Ctrl+클릭)는 보통 링크처럼 */
export function TabLink({ href, ...rest }: Omit<ComponentProps<typeof Link>, 'href'> & { href: string }) {
  return <Link {...rest} prefetch={false} href={href} onNavigate={(e) => { e.preventDefault(); window.history.pushState(null, '', href); }} />;
}

/** 이전 · 다음 직원 — 보던 탭 그대로 */
export function StepLink({ href, seePay, ...rest }: Omit<ComponentProps<typeof Link>, 'href'> & { href: string; seePay: boolean }) {
  const tab = useTab(seePay);
  return <Link {...rest} prefetch={false} href={tab === 'insight' ? href : `${href}?tab=${tab}`} />;
}

/** pay가 null이면(급여를 볼 수 없는 관리자) 급여 탭이 없다 */
export function MemberTabs({ base, label, names, panes }: { base: string; label: string; names: Record<Tab, string>; panes: Record<Tab, ReactNode> }) {
  const tab = useTab(panes.pay !== null);
  const edit = useSearchParams().get('edit');
  const tabs = TABS.filter((k) => panes[k] !== null);
  return (
    <>
      {/* 폰에서도 한 줄에 들어가게 짧은 이름 — 가로로 넘치지 않는다 */}
      <nav aria-label={label} className="flex gap-5 border-b border-border px-1 lg:gap-7">
        {tabs.map((k) => (
          <TabLink key={k} href={k === 'insight' ? base : `${base}?tab=${k}`} scroll={false} aria-current={tab === k ? 'page' : undefined} className={`-mb-px inline-flex min-h-11 items-center border-b-2 text-sm font-semibold whitespace-nowrap ${tab === k ? 'border-text text-text' : 'border-transparent text-muted hover:text-text'}`}>
            {names[k]}
          </TabLink>
        ))}
      </nav>
      {tabs.map((k) => (
        // 관리 탭은 휴게 고치기 링크(edit=break)로 오면 새로 그려 그 칸을 펼친 채 연다
        <div key={k === 'manage' ? `manage-${edit ?? ''}` : k} hidden={tab !== k}>
          {panes[k]}
        </div>
      ))}
    </>
  );
}
