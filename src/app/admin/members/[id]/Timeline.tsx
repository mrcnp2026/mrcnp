'use client';
// 이력 — 플렉스 인사이트 왼쪽처럼: 위에 거르기(전체 · 급여 · 인사 · 기록), 연도 묶음, 줄마다 왼쪽 날짜 · 아이콘 · 제목(+증감률) · 아랫줄.
// 2026-12-23 의뢰인: 「전체 · 급여 · 인사 누르면 반응이 엄청 느리거나 안 눌린다」 — 예전엔 누를 때마다 화면 전체를 서버에서 다시 만들었다(1년치 근태 계산까지).
//   이제 이 부품 안에서 바로 거른다. 「기록」을 고르면 관리자 기록 글 쓰기 · 지우기 칸(notesPane)이 이 자리에 (인사 기록 탭과 합침).
//   「전체」는 그 직원의 기록을 모두 이 자리에서 펼친다 — 길면 15건 뒤를 접는다(폰 세로 길이).
import { Download, LogIn, NotebookPen, UserCog, Wallet } from 'lucide-react';
import { useFormatter, useTranslations } from 'next-intl';
import { useState, type ReactNode } from 'react';
import { Pane } from './Pane';

export type TimelineItem = { key: string; on: string; title: string; sub: string; tone: 'pay' | 'hr' | 'join' | 'note' | 'etc'; change?: number | null };
export type TimelineFilter = 'all' | 'pay' | 'hr' | 'note';

const FIRST = 15;
const ICON = { pay: [Wallet, 'bg-primary-tint text-primary'], hr: [UserCog, 'bg-tile-3 text-shift-blue'], join: [LogIn, 'bg-surface text-muted'], note: [NotebookPen, 'bg-tile-4 text-shift-orange'], etc: [Download, 'bg-surface text-muted'] } as const;

export function InsightTimeline({ items, initial, notesPane }: { items: TimelineItem[]; initial: TimelineFilter; notesPane: ReactNode }) {
  const t = useTranslations('admin.members.insight');
  const f = useFormatter();
  const [filter, setFilter] = useState<TimelineFilter>(initial);
  const [more, setMore] = useState(false);
  const shown = items.filter((x) => filter === 'all' || (filter === 'pay' ? x.tone === 'pay' : x.tone === 'hr' || x.tone === 'join'));
  const groups = (list0: TimelineItem[]) =>
    [...new Set(list0.map((x) => x.on.slice(0, 4)))].map((yy) => {
      const list = list0.filter((x) => x.on.startsWith(yy));
      return (
        <div key={yy} className="flex flex-col gap-1">
          <h3 className="num pt-2 pb-1 text-sm font-bold">{yy}</h3>
          <ol className="flex flex-col">
            {list.map((x, i) => {
              const [Icon, tone] = ICON[x.tone];
              return (
                <li key={x.key} className="flex gap-3">
                  <span className="num w-12 shrink-0 pt-1 text-sm whitespace-nowrap text-muted">{`${Number(x.on.slice(5, 7))}.${Number(x.on.slice(8, 10))}`}</span>
                  {/* 아이콘 + 아래로 잇는 선 (마지막 줄은 선 없음) */}
                  <span className="relative flex w-7 shrink-0 justify-center">
                    <span className={`relative z-10 flex size-7 items-center justify-center rounded-full ${tone}`}>
                      <Icon aria-hidden size={14} strokeWidth={2} />
                    </span>
                    {i < list.length - 1 && <span aria-hidden className="absolute top-7 bottom-0 w-px bg-border" />}
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5 pb-5">
                    <span className="flex flex-wrap items-baseline gap-x-2 pt-1 text-sm font-semibold">
                      <span className="break-keep">{x.title}</span>
                      {x.change != null && <span className={`num text-xs font-bold ${x.change > 0 ? 'text-ok' : 'text-muted'}`}>{`${x.change > 0 ? '+' : ''}${f.number(x.change)}%`}</span>}
                    </span>
                    <span className="num text-xs text-muted">{x.sub}</span>
                  </span>
                </li>
              );
            })}
          </ol>
        </div>
      );
    });
  return (
    <Pane title={t('timelineTitle')}>
      <div role="tablist" aria-label={t('filterLabel')} className="flex gap-1 self-start rounded-button bg-surface p-1">
        {(['all', 'pay', 'hr', 'note'] as const).map((k) => (
          <button key={k} type="button" role="tab" aria-selected={filter === k} onClick={() => setFilter(k)} className={`inline-flex min-h-9 items-center rounded-button px-3 text-sm transition-colors duration-150 ${filter === k ? 'bg-bg font-semibold text-text shadow-card' : 'text-muted hover:text-text'}`}>
            {t(`filter.${k}`)}
          </button>
        ))}
      </div>
      {filter === 'note' ? (
        notesPane
      ) : shown.length === 0 ? (
        <p className="py-6 text-sm text-faint">{t('timelineEmpty')}</p>
      ) : (
        <>
          {groups(more ? shown : shown.slice(0, FIRST))}
          {shown.length > FIRST && (
            <button type="button" aria-expanded={more} onClick={() => setMore(!more)} className="inline-flex min-h-11 items-center self-start text-sm font-semibold text-primary">
              {more ? t('timelineLess') : t('timelineMore', { n: shown.length - FIRST })}
            </button>
          )}
        </>
      )}
    </Pane>
  );
}
