// 직원 상세 흰 종이 안의 한 칸 — 제목 줄(왼쪽 제목 · 오른쪽 바로가기) + 내용. 상자 없음 (2026-12-23 플렉스 짜임).
// 서버 · 브라우저 부품 둘 다 쓰므로 서버 전용 코드를 넣지 않는다.
import Link from 'next/link';
import type { ReactNode } from 'react';
import { TabLink } from './Tabs';

export function Pane({ title, action, children }: { title: string; action?: { href: string; label: string; tab?: boolean }; children: ReactNode }) {
  const ActionLink = action?.tab ? TabLink : Link; // tab: 이 화면 안의 다른 탭으로
  return (
    <section className="flex min-w-0 flex-col gap-3 p-5 lg:p-6">
      <div className="flex min-h-9 items-center justify-between gap-2">
        <h2 className="text-base font-bold">{title}</h2>
        {action && <ActionLink prefetch={false} href={action.href} className="inline-flex min-h-9 items-center text-sm font-semibold text-primary">{action.label} ›</ActionLink>}
      </div>
      {children}
    </section>
  );
}
