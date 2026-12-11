'use client';
// 명세의 지급 · 공제 · 사업주 부담 (2026-12-12 의뢰인: 「너무 밑으로 쭉 내려간다」)
//   PC: 지급 | 공제 좌우 나란히 — 맞춰 보며 읽는 두 묶음. 사업주 부담은 실지급과 상관없어 합계만 보이고 접어 둔다
//   폰: 좌우로 놓으면 글자가 좁아져 위 탭(합계 함께)으로 하나씩 본다
import { ChevronDown } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Card, CardTitle } from '@/components/ui';

type Key = 'PAYMENT' | 'DEDUCTION' | 'EMPLOYER';
export type StatementSection = { key: Key; title: string; tab: string; total: string; body: ReactNode };

export function StatementSections({ sections, group }: { sections: StatementSection[]; group: string }) {
  const [tab, setTab] = useState<Key>('PAYMENT');
  const [employerOpen, setEmployerOpen] = useState(false);
  const total = (s: StatementSection) => <span className="num text-sm font-bold text-text">{s.total}</span>;
  return (
    <div className="flex flex-col gap-3">
      <div role="tablist" aria-label={group} className="grid grid-cols-3 rounded-button border border-border bg-bg p-0.5 text-sm lg:hidden">
        {sections.map((s) => (
          <button key={s.key} type="button" role="tab" aria-selected={tab === s.key} onClick={() => setTab(s.key)} className={`flex min-h-12 flex-col items-center justify-center rounded-button px-1 ${tab === s.key ? 'bg-surface font-bold text-text' : 'text-muted'}`}>
            {s.tab}
            <span className="num text-xs">{s.total}</span>
          </button>
        ))}
      </div>
      <div className="grid gap-4 lg:grid-cols-2 lg:items-start">
        {sections.map((s) => {
          const shown = tab === s.key ? '' : 'hidden';
          if (s.key !== 'EMPLOYER')
            return (
              <Card key={s.key} className={`${shown} lg:block`}>
                <CardTitle aside={total(s)}>{s.title}</CardTitle>
                {s.body}
              </Card>
            );
          return (
            <Card key={s.key} className={`${shown} lg:col-span-2 lg:block`}>
              <div className="lg:hidden">
                <CardTitle aside={total(s)}>{s.title}</CardTitle>
              </div>
              <button type="button" aria-expanded={employerOpen} onClick={() => setEmployerOpen((v) => !v)} className="hidden min-h-9 w-full items-center gap-2 text-left lg:flex">
                <span className="text-base font-bold text-text">{s.title}</span>
                <span className="ml-auto">{total(s)}</span>
                <ChevronDown aria-hidden size={16} className={`text-muted transition-transform ${employerOpen ? 'rotate-180' : ''}`} />
              </button>
              <div className={employerOpen ? '' : 'lg:hidden'}>{s.body}</div>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
