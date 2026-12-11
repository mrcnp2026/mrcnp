'use client';
// 직원 사진 (개발-70) — 누르면 사진 고르기. 사진형 조직도 · 부서원 조회에 쓰인다. 관리자만 올린다.
import { Camera } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { ErrorNote } from '@/components/ErrorNote';

export function StaffPhoto({ employeeId, name, url }: { employeeId: string; name: string; url: string | null }) {
  const t = useTranslations('admin.org');
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<{ code: string; requestId?: string } | null>(null);
  const send = async (fd: FormData) => {
    setBusy(true);
    setErr(null);
    const r = await fetch(`/api/admin/employees/${employeeId}/photo`, { method: 'POST', body: fd });
    setBusy(false);
    if (!r.ok) {
      const j = await r.json().catch(() => null);
      return setErr({ code: j?.error ?? 'generic', requestId: r.headers.get('x-request-id') ?? undefined });
    }
    router.refresh();
  };
  return (
    <span className="flex shrink-0 flex-col items-center gap-1">
      <button type="button" disabled={busy} onClick={() => input.current?.click()} aria-label={t(url ? 'photoChange' : 'photoAdd')} className="group relative size-14 overflow-hidden rounded-chip bg-primary-tint">
        {url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={url} alt="" className="size-full object-cover" />
        ) : (
          <span aria-hidden className="flex size-full items-center justify-center text-xl font-extrabold text-primary">{name.slice(0, 1)}</span>
        )}
        <span aria-hidden className="absolute right-0 bottom-0 flex size-5 items-center justify-center rounded-tl-md bg-bg/90 text-muted">
          <Camera size={12} />
        </span>
      </button>
      {url && (
        <button type="button" disabled={busy} className="text-xs text-faint" onClick={() => { const fd = new FormData(); fd.set('remove', '1'); send(fd); }}>
          {t('photoRemove')}
        </button>
      )}
      <input
        ref={input}
        type="file"
        accept="image/jpeg,image/png"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (!f) return;
          const fd = new FormData();
          fd.set('file', f);
          send(fd);
        }}
      />
      {err && <ErrorNote code={err.code} requestId={err.requestId} namespace="admin.org" />}
    </span>
  );
}
