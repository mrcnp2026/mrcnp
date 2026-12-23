// 조직도 도형 (2026-10-06 의뢰인: PC에서는 조직도가 도형으로 / 2026-10-25 3단계까지) — 회사 › 맨 위 조직 › 하위 조직을 상자와 선으로 그린다. 보기 전용.
// 넓은 화면(또는 인쇄)에서만 보인다 — 폰은 가로로 넘치므로 아래 목록(GroupManager)만 쓴다 (가로 스크롤 금지, 4-9).
// 고치기(추가·이름 바꾸기·삭제)는 아래 목록에서 한다.
import { leaderTitleOf } from '@/lib/org';
import type { TreeRow } from './GroupManager';

import { FitOnPrint } from './FitOnPrint';

/** 얼굴 동그라미 (팀원 포함일 때) — 2026-12-14 의뢰인: 얼굴이 너무 작으면 안 된다 → size-12(이 앱 글자 크기로 약 38px). 사진이 없으면 첫 글자 */
function Face({ src, name }: { src: string | null; name: string }) {
  // eslint-disable-next-line @next/next/no-img-element
  if (src) return <img src={src} alt="" crossOrigin="anonymous" className="size-12 shrink-0 rounded-full object-cover" />;
  return <span aria-hidden className="flex size-12 shrink-0 items-center justify-center rounded-full bg-primary-tint text-base font-bold text-primary">{name.slice(0, 1)}</span>;
}

const box = 'flex min-w-28 flex-col items-center rounded-button px-4 py-3 text-center';

/** 월 계약 합계 칩 (2026-12-23 의뢰인: 이름 · 인원만이 아니라 관리자가 볼 숫자를 상자 안에). 시급제는 금액 없이 사람 수만 */
function PayLine({ pay, dark }: { pay: NonNullable<TreeRow['pay']>; dark: boolean }) {
  const chip = `num mt-1.5 inline-flex rounded-chip px-2 py-0.5 text-xs whitespace-nowrap ${dark ? 'bg-white/15' : 'bg-bg/80 text-muted'}`;
  return (
    <span className="flex flex-col items-center">
      {pay.won && <span title={pay.full} className={`${chip} font-semibold`}>{pay.won}</span>}
      {pay.hourly && <span className={`${chip} mt-1`}>{pay.hourly}</span>}
    </span>
  );
}
const TONE = ['bg-primary text-on-primary', 'bg-primary-tint text-text', 'bg-surface text-text'] as const; // 1 · 2 · 3단계

function Branch({ n, i, of, depth, countLabel, leaderTitle }: { n: TreeRow; i: number; of: number; depth: number; countLabel: (n: number) => string; leaderTitle: (l: 'team' | 'division') => string }) {
  return (
    <li className="relative flex flex-col items-center px-2 pt-6">
      {/* 형제들을 잇는 가로선 — 첫째는 오른쪽 절반, 마지막은 왼쪽 절반만 */}
      {of > 1 && <span aria-hidden className={`absolute top-0 h-px bg-border ${i === 0 ? 'right-0 left-1/2' : i === of - 1 ? 'right-1/2 left-0' : 'inset-x-0'}`} />}
      <span aria-hidden className="absolute top-0 left-1/2 h-6 w-px bg-border" />
      <div className={`${box} ${TONE[Math.min(depth, 3) - 1]}`}>
        <span className={depth === 1 ? 'font-bold' : 'font-medium'}>{n.name}</span>
        {n.leader && (
          <span className="flex items-center gap-2 text-xs">
            {n.leader.photo !== undefined && <Face src={n.leader.photo} name={n.leader.name} />}
            {n.leader.name}
            {leaderTitleOf(n.leader.level, depth) && <span className="opacity-80">{leaderTitle(leaderTitleOf(n.leader.level, depth)!)}</span>}
          </span>
        )}
        <span className={`num text-xs ${depth === 1 ? '' : 'text-muted'}`}>{countLabel(n.total)}</span>
        {n.pay && <PayLine pay={n.pay} dark={depth === 1} />}
      </div>
      {/* 팀원 포함 (개발-70) — 부서장은 위 상자에 있으므로 뺀다 */}
      {n.members && n.members.length > 0 && (
        <ul className="mt-1 flex min-w-28 flex-col gap-1.5 rounded-button bg-bg px-2 py-2 text-left text-xs">
          {n.members.map((m) => (
            <li key={m.id} className="flex items-center gap-2">
              {m.photo !== undefined && <Face src={m.photo} name={m.name} />}
              <span className="flex flex-col">
                <span className="text-sm font-medium">{m.name}</span>
                {m.title && <span className="text-muted">{m.title}</span>}
              </span>
            </li>
          ))}
        </ul>
      )}
      {n.children.length > 0 && (
        <>
          <span aria-hidden className="h-4 w-px bg-border" />
          <ul className="flex items-start">
            {n.children.map((c, k) => (
              <Branch key={c.id} n={c} i={k} of={n.children.length} depth={depth + 1} countLabel={countLabel} leaderTitle={leaderTitle} />
            ))}
          </ul>
        </>
      )}
    </li>
  );
}

export function OrgDiagram({ root, rootPay, tree, countLabel, leaderTitle }: { root: string; rootPay?: TreeRow['pay']; tree: TreeRow[]; countLabel: (n: number) => string; leaderTitle: (l: 'team' | 'division') => string }) {
  if (tree.length === 0) return null;
  return (
    <div id="org-diagram" className="hidden overflow-x-auto rounded-card bg-bg p-6 lg:block print:block print:overflow-visible print:p-0 [-webkit-print-color-adjust:exact] [print-color-adjust:exact]">
      <FitOnPrint className="mx-auto flex w-max flex-col items-center print:break-inside-avoid">
        <div className={`${box} bg-primary-deep text-on-primary`}>
          <span className="font-bold">{root}</span>
          {rootPay && <PayLine pay={rootPay} dark />}
        </div>
        <span aria-hidden className="h-6 w-px bg-border" />
        <ul className="flex items-start">
          {tree.map((d, i) => (
            <Branch key={d.id} n={d} i={i} of={tree.length} depth={1} countLabel={countLabel} leaderTitle={leaderTitle} />
          ))}
        </ul>
      </FitOnPrint>
    </div>
  );
}
