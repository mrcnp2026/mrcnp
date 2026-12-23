'use client';
// 휴가 종류 고르기 — 드롭다운 대신 카드 (2026-12-23 의뢰인, 플렉스 비교). 주요 종류만 먼저 보이고 나머지는 「더 보기」에서 묶음별로.
// 주요 종류는 서버가 정한다(lib/leave-cards.ts: 관리자 설정 → 없으면 많이 쓴 순서). 폰 2열 · 넓으면 3열, 가로로 넘치지 않는다.
import { Award, Baby, Cake, CalendarDays, Check, ChevronDown, Clock, Flower2, Gem, Gift, HeartPulse, Pill, Sparkles, Sun, TreePalm, Users, type LucideIcon } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';

type T = { code: string; name: string; unit: number; deducts: boolean; hours: number; group: string | null };

// 카드 왼쪽 위 아이콘 (2026-12-23 의뢰인: 플렉스 「내 휴가」처럼 종류마다 그림) — 휴가 종류는 회사가 이름을 지어 만들므로 이름의 낱말로 고른다. 먼저 맞는 것부터
const ICONS: [RegExp, LucideIcon][] = [
  [/외출|조퇴|지각/, Clock],
  [/병가|아픔/, Pill],
  [/보건|건강/, HeartPulse],
  [/출산|육아|유산|산전|태아|배우자.?출산/, Baby],
  [/장례|조의|조문|사망/, Flower2],
  [/결혼|혼례/, Gem],
  [/생일/, Cake],
  [/가족|돌봄|패밀리/, Users],
  [/하계|여름|바캉스|휴양/, TreePalm],
  [/포상|표창/, Award],
  [/선물|특별/, Gift],
  [/리프레시|안식/, Sparkles],
  [/연차|반차|월차/, Sun],
];
const iconOf = (name: string): LucideIcon => ICONS.find(([re]) => re.test(name))?.[1] ?? CalendarDays;

export function LeaveTypePicker({ types, value, onChange, featured }: { types: T[]; value: string; onChange: (code: string) => void; featured?: string[] }) {
  const t = useTranslations('leave');
  const main = (featured?.length ? featured : types.slice(0, 6).map((x) => x.code)).map((c) => types.find((x) => x.code === c)).filter((x): x is T => !!x);
  const rest = types.filter((x) => !main.includes(x));
  const [more, setMore] = useState(rest.some((x) => x.code === value)); // 고른 것이 「더 보기」 안이면 펼쳐 둔다
  const groups = [...new Set(rest.map((x) => x.group))];
  const grid = (list: T[]) => (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
      {list.map((x) => {
        const on = x.code === value;
        return (
          <button
            key={x.code}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => onChange(x.code)}
            className={`relative flex min-h-18 min-w-0 flex-col justify-between gap-1 rounded-button border px-3 py-2.5 text-left transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary ${on ? 'border-primary bg-primary-tint' : 'border-border bg-bg hover:border-primary/50'}`}
          >
            {(() => {
              const Icon = iconOf(x.name);
              return <Icon aria-hidden size={18} strokeWidth={1.75} className={`mb-1 ${on ? 'text-primary' : 'text-muted'}`} />;
            })()}
            <span className={`line-clamp-2 pr-5 text-sm leading-snug font-semibold break-keep ${on ? 'text-primary-ink' : 'text-text'}`}>{x.name}</span>
            <span className="num text-xs text-muted">{t(x.deducts ? 'cardDeducts' : 'cardNoDeduct', { h: x.hours })}</span>
            {on && <Check aria-hidden size={16} strokeWidth={2.5} className="absolute top-2.5 right-2.5 text-primary" />}
          </button>
        );
      })}
    </div>
  );

  return (
    <div role="radiogroup" aria-label={t('typeLabel')} className="flex flex-col gap-2">
      {grid(main)}
      {rest.length > 0 && (
        <>
          <button type="button" aria-expanded={more} onClick={() => setMore(!more)} className="inline-flex min-h-11 items-center gap-1 self-start text-sm font-semibold text-primary">
            {more ? t('cardsLess') : t('cardsMore', { n: rest.length })}
            <ChevronDown aria-hidden size={16} className={`transition-transform duration-150 ${more ? 'rotate-180' : ''}`} />
          </button>
          {more &&
            groups.map((g) => (
              <section key={g ?? ''} className="flex flex-col gap-2">
                {groups.length > 1 && <h3 className="pt-1 text-xs font-medium text-muted">{g ?? t('cardsOther')}</h3>}
                {grid(rest.filter((x) => x.group === g))}
              </section>
            ))}
        </>
      )}
    </div>
  );
}
