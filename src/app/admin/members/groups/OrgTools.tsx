'use client';
// 조직도 위 도구 — 팀원 포함 · 조직도 출력(엑셀 · PNG · PDF). 2026-12-14 의뢰인: 사진형 · 부서원 조회 · 조직 개편 저장은 필요 없다, 출력에서 형식만 고르면 된다 (개발-72).
// 팀원 포함은 주소(members=1)로 — 서버가 그려서 PDF · PNG가 화면과 같다. 메뉴 모양은 「급여대장 받기」(DownloadMenu)와 같다.
import { ChevronDown, Printer } from 'lucide-react';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { ErrorNote } from '@/components/ErrorNote';

const chip = 'inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-button border px-3.5 text-sm font-semibold lg:min-h-9';
const item = 'flex min-h-11 w-full items-center rounded-button px-2 text-left text-sm font-semibold hover:bg-surface';

/** pay: 인건비 표시(pay=1) — null이면 급여를 볼 수 없는 사람이라 버튼이 없다 (2026-12-23 의뢰인: 연봉까지 나오는 조직도 · 팀원만 나오는 조직도를 골라서) */
export function OrgTools({ members, pay, today }: { members: boolean; pay: boolean | null; today: string }) {
  const href = (m: boolean, p: boolean) => { const q = new URLSearchParams({ ...(m ? { members: '1' } : {}), ...(p ? { pay: '1' } : {}) }).toString(); return '/admin/members/groups' + (q ? '?' + q : ''); };
  const t = useTranslations('admin.org');
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const off = (e: Event) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('pointerdown', off);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('pointerdown', off); document.removeEventListener('keydown', esc); };
  }, [open]);
  const png = async () => {
    setOpen(false);
    const el = document.getElementById('org-diagram');
    if (!el) return;
    setBusy(true);
    try {
      const { toPng } = await import('html-to-image');
      const node = el.firstElementChild as HTMLElement;
      // 화면에 보이는 폭이 아니라 그림 전체 크기로 (넓은 조직도는 옆으로 밀려 있다)
      const w = node.scrollWidth + 48, h = node.scrollHeight + 48;
      const url = await toPng(node, { backgroundColor: getComputedStyle(el).backgroundColor, pixelRatio: 2, cacheBust: true, width: w, height: h, style: { margin: '0', padding: '24px', width: `${w}px`, height: `${h}px` } });
      const a = document.createElement('a');
      a.href = url;
      a.download = t('pngFile', { date: today });
      a.click();
    } catch {
      setErr('png_failed');
    }
    setBusy(false);
  };
  return (
    <div data-noprint className="flex flex-col items-end gap-2">
      <div className="flex items-center gap-2">
        {/* 조직도 그림은 넓은 화면에만 있다 — 팀원 포함도 거기서만 */}
        <Link prefetch={false} href={href(!members, !!pay)} aria-pressed={members}
          className={`${chip} max-lg:hidden ${members ? 'border-primary bg-primary-tint text-primary' : 'border-border bg-bg text-text hover:bg-surface'}`}>
          {t('withMembers')}
        </Link>
        {pay !== null && (
          <Link prefetch={false} href={href(members, !pay)} aria-pressed={pay}
            className={`${chip} ${pay ? 'border-primary bg-primary-tint text-primary' : 'border-border bg-bg text-text hover:bg-surface'}`}>
            {t('withPay')}
          </Link>
        )}
        <div ref={box} className="relative">
          <button type="button" aria-haspopup="menu" aria-expanded={open} disabled={busy} onClick={() => setOpen((o) => !o)} className={`${chip} border-border bg-bg text-text hover:bg-surface`}>
            <Printer aria-hidden size={16} />
            {t('print')}
            <ChevronDown aria-hidden size={14} className={`text-muted transition-transform ${open ? 'rotate-180' : ''}`} />
          </button>
          {open && (
            <div role="menu" className="absolute top-full right-0 z-30 mt-1 w-44 rounded-card border border-border bg-bg p-2 shadow-pop">
              <a href="/api/admin/org/export" role="menuitem" onClick={() => setOpen(false)} className={item}>{t('excel')}</a>
              {/* PNG는 조직도 그림을 찍는다 — 그림이 없는 폰에서는 뺀다 */}
              <button type="button" role="menuitem" onClick={png} className={`${item} max-lg:hidden`}>{t('png')}</button>
              {/* PDF는 브라우저 인쇄 창에서 「PDF로 저장」 — 메뉴 · 단추는 인쇄에서 빠진다(globals.css print 규칙) */}
              <button type="button" role="menuitem" onClick={() => { setOpen(false); setTimeout(() => window.print(), 0); }} className={item}>{t('pdf')}</button>
            </div>
          )}
        </div>
      </div>
      {err && <ErrorNote code={err} namespace="admin.org" />}
    </div>
  );
}
