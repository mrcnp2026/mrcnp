// 로그인한 뒤의 화면 틀 — 직원 화면(/punch)과 관리 화면(/admin)이 같은 틀을 쓴다 (2026-10-10 의뢰인: 시프티처럼).
// 폰: 상단 바(메뉴 버튼 · 로고 · 공지 종) + 본문 + 하단 탭
// PC(1024px~): 위 띠 + 앱 띠 + 메뉴 판 + 본문 — 직원 · 관리자가 같은 틀, 공간은 셋(내 화면 / 관리자 화면 / 통합설정). 2026-10-14 결정 사항 개발-20 · 21 · 25, 메뉴는 config/nav.ts
import { PageEnter } from './PageEnter';
import { Activity } from 'lucide-react';
import { getLocale, getTranslations } from 'next-intl/server';
import { cookies } from 'next/headers';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { CONSENT } from '@/config/consent';
import { SYSTEM_ADMIN_NO as OFFICE_SYSTEM_NO } from '@/lib/system-admin';
import { OFFICE } from '@/config/office';
import { inquiryBadge } from '@/lib/inquiry-data';
import { languageOptions } from '@/i18n/locales';
import type { Me } from '@/lib/auth';
import { hasConsent } from '@/lib/consent';
import { visibleNoticesNow } from '@/lib/notices';
import { pendingCertCount } from '@/lib/certificates';
import { pendingCounts } from '@/lib/period-data';
import { pendingSignupCount } from '@/lib/signup';
import { switchOn } from '@/lib/switches';
import { myDecidedCount } from '@/lib/my-decided';
import { unreadCount } from '@/lib/work-messages';
import { AlertBell, AlertsProvider } from './Alerts';
import { SystemNavProvider } from './SystemNav';
import { canViewLogs } from '@/lib/log-access';
import { PhoneSearchLink } from './DeskTop';
import { BottomTabs } from './BottomTabs';
import { SpaceShell } from './ConsoleSheet';
import { ConsentGate } from './ConsentGate';
import { DeskNav } from './DeskNav';
import { AccountMenu, ConsoleGuide, ConsoleLink, Crumb, InquiryLink, MenuSearch, SpaceSwitch } from './DeskTop';
import { FrameHeader } from './FrameHeader';
import { LanguageSwitcher } from './LanguageSwitcher';
import { Logo } from './Logo';
import { MenuDrawer } from './MenuDrawer';
import { SignOutButton } from './SignOutButton';
import { TopBar } from './TopBar';
import { myPhotoPath } from '@/lib/org-data';

/** overlay: 동의를 마친 사람에게만 띄우는 것(공지 팝업) — 동의 창이 먼저다 (2026-10-05) */
export async function AppFrame({ me, children, overlay }: { me: Me; children: ReactNode; overlay?: ReactNode }) {
  const branchManager = me.role === 'manager'; // 팀장 · 사업부장(예전 지점관리자): 관리 화면 틀은 같고 메뉴만 허용한 것으로 줄인다 (manager-rules.ts)
  const isAdmin = me.role === 'admin' || branchManager;
  const ts = await getTranslations('side');
  const tf = await getTranslations('frame');
  const ops = me.employeeNo === OFFICE_SYSTEM_NO; // 운영 현황 메뉴는 시스템관리자에게만 (2026-10-24 의뢰인)
  const role = me.role === 'admin' ? 'admin' : branchManager ? 'manager' : 'employee';
  const [consented, inboxCount, notices, unreadMsg, decided, inquiry, photoPath] = await Promise.all([
    hasConsent(me.id), // 관리자도 직원이다 — 같은 동의 창
    // 통합설정 › 알림의 「요청 알림」을 끄면 요청 숫자를 보이지 않는다 (2026-10-19)
    isAdmin && (await switchOn('notify.request')) ? Promise.all([pendingCounts().then((c) => c.total), me.role === 'admin' ? pendingSignupCount() : 0, me.role === 'admin' ? pendingCertCount(OFFICE.practiceMode) : 0]).then(([a, b, c]) => a + b + c) : 0, // 증명서 신청도 (2026-10-30)
    visibleNoticesNow(me.id, await getLocale()),
    unreadCount(me.id),
    myDecidedCount(me.id),
    inquiryBadge(me, OFFICE.practiceMode).catch(() => ({ unseenAnswers: 0, waiting: 0 })), // 문의 표가 아직 없는 곳에서도 화면은 열린다
    myPhotoPath(me.id).catch(() => null), // 위 띠 동그라미에 얼굴 사진 (개발-71)
  ]);
  const unread = notices.filter((n) => !n.confirmed).length;
  const languages = languageOptions();
  return (
    <AlertsProvider initial={{ notices: unread, messages: unreadMsg, requests: inboxCount, decided, inquiry: inquiry.unseenAnswers + inquiry.waiting }}>
      <SystemNavProvider on={ops} logs={await canViewLogs(me)}>
      {/* PC 위 띠: 로고 · 메뉴 검색 · 공간 전환(내 화면 / 관리자 화면) · 알림 · 통합설정 · 내 메뉴 */}
      <header className="glass sticky top-0 z-20 hidden h-14 items-center gap-4 border-b px-5 lg:flex">
        <div className="flex w-66 shrink-0 items-center">
          <Logo height={28} priority />
        </div>
        {/* 검색창은 가운데 (2026-10-16 의뢰인: 직원 모드에서 오른쪽 버튼이 적어 왼쪽으로 쏠려 보였다) */}
        <div className="flex min-w-0 flex-1 justify-center">
          <MenuSearch role={role} />
        </div>
        <div className="flex shrink-0 items-center justify-end gap-1.5 lg:min-w-66">
          <SpaceSwitch role={role} />
          <span className="ml-1.5">
            <AlertBell approver={isAdmin} />
          </span>
          <InquiryLink />
          <ConsoleLink role={role} />
          <AccountMenu name={me.name} photo={photoPath ? `/api/me/photo?v=${encodeURIComponent(photoPath)}` : null} roleLabel={ts(me.employeeNo === OFFICE_SYSTEM_NO ? 'roleSystem' : branchManager ? (me.managerLevel === 'team' ? 'roleTeam' : 'roleDivision') : isAdmin ? 'roleAdmin' : 'roleEmployee')}>
            {ops && (
              <Link prefetch={false} href="/admin/ops" role="menuitem" className="flex min-h-9 items-center gap-2 rounded-button border border-border px-3 text-sm font-medium text-text hover:bg-surface">
                <Activity aria-hidden size={16} strokeWidth={1.75} />
                {tf('account.ops')}
              </Link>
            )}
            <LanguageSwitcher options={languages} />
            <SignOutButton />
          </AccountMenu>
        </div>
      </header>
      {/* 통합설정은 PC에서 보던 화면 위 판으로 (2026-10-22, components/ConsoleSheet) */}
      <SpaceShell role={role}>
        <DeskNav role={role} inboxCount={inboxCount} initialWide={(await cookies()).get('nav-wide')?.value === '1'} />
        {/* 폰에서는 하단 탭 바 높이 + 아이폰 하단 여백만큼 비운다 */}
        <div data-page-root className="min-w-0 flex-1 pb-[calc(4rem+env(safe-area-inset-bottom))] min-h-[calc(100dvh-3.5rem)] bg-bg lg:pb-0">
          <FrameHeader>
            <TopBar
              className="lg:hidden"
              left={<MenuDrawer name={me.name} role={role} mlevel={me.managerLevel} languages={languages} ops={ops} />}
              right={
                <>
                  <PhoneSearchLink />
                  <AlertBell approver={isAdmin} size="phone" />
                </>
              }
            />
          </FrameHeader>
          <ConsoleGuide role={role} />
          <Crumb role={role} />
          <PageEnter />
          {children}
        </div>
      </SpaceShell>
      <BottomTabs role={role} />
      {consented ? overlay : <ConsentGate version={CONSENT.version} languages={languages} />}
      </SystemNavProvider>
    </AlertsProvider>
  );
}
