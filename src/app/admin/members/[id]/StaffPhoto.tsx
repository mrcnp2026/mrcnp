'use client';
// 직원 사진 (개발-70) — 누르면 사진 고르기. 사진형 조직도 · 부서원 조회 · 위 띠 동그라미에 쓰인다.
// 관리자는 직원 화면에서, 직원 본인은 내 정보에서(endpoint=/api/me/photo, 개발-71) 같은 사진 한 장을 올린다.
// 폰에서는 누르면 「사진 찍기 · 앨범에서 고르기」를 고른다(2026-12-14 의뢰인). PC는 카메라 앱이 없으니 바로 파일 고르기.
import { Camera, Image as ImageIcon } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { ErrorNote } from '@/components/ErrorNote';

export function StaffPhoto({ employeeId, name, url, endpoint, className = 'size-14 rounded-chip text-xl', popClass = 'left-0' }: { employeeId: string; name: string; url: string | null; endpoint?: string; className?: string; popClass?: string }) {
  const t = useTranslations('admin.org');
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const shot = useRef<HTMLInputElement>(null);
  const box = useRef<HTMLSpanElement>(null);
  const [menu, setMenu] = useState(false);
  const [busy, setBusy] = useState(false);
  // 메뉴는 「급여대장 받기」 메뉴와 같다 — 바깥을 누르거나 Esc면 닫힌다
  useEffect(() => {
    if (!menu) return;
    const off = (e: Event) => { if (!box.current?.contains(e.target as Node)) setMenu(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setMenu(false); };
    document.addEventListener('pointerdown', off);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('pointerdown', off); document.removeEventListener('keydown', esc); };
  }, [menu]);
  const pick = (el: HTMLInputElement | null) => { setMenu(false); el?.click(); };
  const onFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    const fd = new FormData();
    fd.set('file', f);
    send(fd);
  };
  const [err, setErr] = useState<{ code: string; requestId?: string } | null>(null);
  const send = async (fd: FormData) => {
    setBusy(true);
    setErr(null);
    const r = await fetch(endpoint ?? `/api/admin/employees/${employeeId}/photo`, { method: 'POST', body: fd });
    setBusy(false);
    if (!r.ok) {
      const j = await r.json().catch(() => null);
      return setErr({ code: j?.error ?? 'generic', requestId: r.headers.get('x-request-id') ?? undefined });
    }
    router.refresh();
  };
  return (
    <span ref={box} className="relative flex shrink-0 flex-col items-center gap-1">
      <button type="button" disabled={busy} aria-haspopup="menu" aria-expanded={menu}
        onClick={() => (matchMedia('(pointer: coarse)').matches ? setMenu((o) => !o) : input.current?.click())} aria-label={t(url ? 'photoChange' : 'photoAdd')} className={`group relative shrink-0 bg-primary-tint ${className}`}>
        {/* 사진은 동그라미 안으로 자르고, 카메라 표시는 그 밖 모서리에 걸친다 */}
        <span className="block size-full overflow-hidden rounded-full">
          {url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={url} alt="" className="size-full object-cover" />
          ) : (
            <span aria-hidden className="flex size-full items-center justify-center font-extrabold text-primary">{name.slice(0, 1)}</span>
          )}
        </span>
        <span aria-hidden className="absolute -right-1 -bottom-1 flex size-6 items-center justify-center rounded-full border border-border bg-bg text-muted shadow-card group-hover:text-primary">
          <Camera size={12} />
        </span>
      </button>
      {url && (
        <button type="button" disabled={busy} className="text-xs text-faint" onClick={() => { const fd = new FormData(); fd.set('remove', '1'); send(fd); }}>
          {t('photoRemove')}
        </button>
      )}
      {menu && (
        <span role="menu" className={`absolute top-full z-30 mt-2 flex w-52 flex-col rounded-card border border-border bg-bg p-2 shadow-pop ${popClass}`}>
          <button type="button" role="menuitem" onClick={() => pick(shot.current)} className="flex min-h-11 items-center gap-2 rounded-button px-2 text-sm font-semibold hover:bg-surface">
            <Camera aria-hidden size={16} className="text-muted" />{t('photoTake')}
          </button>
          <button type="button" role="menuitem" onClick={() => pick(input.current)} className="flex min-h-11 items-center gap-2 rounded-button px-2 text-sm font-semibold hover:bg-surface">
            <ImageIcon aria-hidden size={16} className="text-muted" />{t('photoPick')}
          </button>
        </span>
      )}
      <input ref={input} type="file" accept="image/jpeg,image/png" className="hidden" onChange={onFile} />
      {/* 내 사진은 앞 카메라, 관리자가 직원을 찍을 땐 뒤 카메라 */}
      <input ref={shot} type="file" accept="image/jpeg,image/png" capture={endpoint ? 'user' : 'environment'} className="hidden" onChange={onFile} />
      {/* 안내는 사진 아래에 겹쳐 띄운다 — 좁은 사진 칸에 넣으면 옆 이름까지 밀려났다 (2026-12-14). 누르면 닫힌다 */}
      {err && (
        <span role="presentation" onClick={() => setErr(null)} className={`absolute top-full z-10 mt-2 w-64 cursor-pointer rounded-card shadow-pop ${popClass}`}>
          <ErrorNote code={err.code} requestId={err.requestId} namespace="admin.org" />
        </span>
      )}
    </span>
  );
}
