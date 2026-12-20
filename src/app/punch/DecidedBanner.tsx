// 요청 결과 한 줄 (2026-12-20 의뢰인: 상급자가 승인하면 직원이 바로 알아야 하는데 새소식이 아래에 있어 찾기 힘들다) — 홈 맨 위.
// 종 숫자와 같은 기준(「요청」 화면을 마지막으로 연 뒤 처리된 것, my-decided)으로 띄우고, 글은 가장 최근 결과 알림의 제목. 요청 화면을 열면 사라진다.
import { Bell } from 'lucide-react';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { myDecidedCount } from '@/lib/my-decided';
import { createAdminClient } from '@/lib/supabase/admin';

export async function DecidedBanner({ employeeId }: { employeeId: string }) {
  const n = await myDecidedCount(employeeId);
  if (n === 0) return null;
  const t = await getTranslations('home.decided');
  const { data } = await createAdminClient()
    .from('work_message_recipients')
    .select('work_messages!inner(title)')
    .eq('employee_id', employeeId)
    .eq('work_messages.related->>type', 'decision')
    .order('created_at', { ascending: false })
    .limit(1);
  const title = (data?.[0] as unknown as { work_messages: { title: string } } | undefined)?.work_messages.title;
  if (!title) return null;
  return (
    <Link prefetch={false} href="/punch/requests?tab=done" role="status" className="flex min-h-11 items-center justify-between gap-2 rounded-card border border-primary bg-primary-tint px-4 py-3 text-sm" data-decided-banner>
      <span className="flex min-w-0 items-center gap-2">
        <Bell aria-hidden size={18} strokeWidth={1.75} className="shrink-0 text-primary" />
        <span className="truncate">{title}{n > 1 ? ` ${t('more', { n: n - 1 })}` : ''}</span>
      </span>
      <span className="shrink-0 font-semibold text-primary">{t('link')} ›</span>
    </Link>
  );
}
