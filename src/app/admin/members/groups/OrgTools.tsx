'use client';
// 조직도 위 도구 (개발-70) — 기준일(개편 판) · 사진형 · 팀원 포함 · PNG · 엑셀 · 조직 개편 저장.
// 보기 바꾸기는 주소(?rev= · photo=1 · members=1)로 — 서버가 그려서 인쇄 · PNG가 화면과 같다.
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { callApi } from '@/components/client-api';
import { ErrorNote } from '@/components/ErrorNote';
import { Select } from '@/components/Select';
import { Button } from '@/components/ui';

const chip = 'inline-flex h-9 items-center rounded-button border border-border bg-bg px-3 text-sm font-semibold text-text hover:bg-surface';
const on = 'inline-flex h-9 items-center rounded-button border border-primary bg-primary-tint px-3 text-sm font-semibold text-primary';

export function OrgTools({ revisions, rev, photo, members, today }: { revisions: { id: string; effectiveOn: string; memo: string | null }[]; rev: string | null; photo: boolean; members: boolean; today: string }) {
  const t = useTranslations('admin.org');
  const router = useRouter();
  const [saving, setSaving] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<{ code: string; requestId?: string } | null>(null);
  const href = (p: { rev?: string | null; photo?: boolean; members?: boolean }) => {
    const q = new URLSearchParams();
    const r = p.rev === undefined ? rev : p.rev;
    if (r) q.set('rev', r);
    if (p.photo ?? photo) q.set('photo', '1');
    if (p.members ?? members) q.set('members', '1');
    const s = q.toString();
    return `/admin/members/groups${s ? `?${s}` : ''}`;
  };
  const png = async () => {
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
      setErr({ code: 'png_failed' });
    }
    setBusy(false);
  };
  return (
    <div data-noprint className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <Select aria-label={t('asOf')} value={rev ?? ''} onChange={(e) => router.push(href({ rev: e.target.value || null }))} className="h-9 rounded-button border border-border bg-bg px-2 text-sm">
          <option value="">{t('asOfNow')}</option>
          {revisions.map((r) => (
            <option key={r.id} value={r.id}>{t('asOfRev', { d: r.effectiveOn, memo: r.memo ?? '' })}</option>
          ))}
        </Select>
        {/* 조직도 그림은 넓은 화면에만 있다 — 그림 보기 단추도 거기서만 */}
        <span className="hidden lg:contents">
          <Link prefetch={false} href={href({ photo: !photo })} className={photo ? on : chip}>{t('photoMode')}</Link>
          {!rev && <Link prefetch={false} href={href({ members: !members })} className={members ? on : chip}>{t('withMembers')}</Link>}
          <button type="button" className={chip} disabled={busy} onClick={png}>{t('png')}</button>
        </span>
        <a href="/api/admin/org/export" className={chip}>{t('excel')}</a>
        <Link prefetch={false} href="/admin/members/groups/people" className={chip}>{t('peopleLink')}</Link>
        {!rev && <button type="button" className={chip} onClick={() => setSaving((v) => !v)}>{t('saveRevision')}</button>}
      </div>
      {saving && (
        <form
          className="flex flex-wrap items-center gap-2 rounded-card bg-surface p-3 text-sm"
          onSubmit={async (e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            setBusy(true);
            setErr(null);
            const r = await callApi('/api/admin/org/revisions', { effectiveOn: f.get('on'), memo: f.get('memo') });
            setBusy(false);
            if (!r.ok) return setErr(r);
            setSaving(false);
            router.refresh();
          }}
        >
          <span className="basis-full text-muted">{t('saveRevisionHint')}</span>
          <input type="date" name="on" required defaultValue={today} aria-label={t('revisionDate')} className="num min-h-11 rounded-button border border-border bg-bg px-3" />
          <input name="memo" maxLength={200} placeholder={t('revisionMemo')} aria-label={t('revisionMemo')} className="min-h-11 min-w-0 flex-1 rounded-button border border-border bg-bg px-3" autoComplete="off" />
          <Button type="submit" disabled={busy} className="min-h-11 px-3 text-sm">{t('save')}</Button>
        </form>
      )}
      {err && <ErrorNote code={err.code} requestId={err.requestId} namespace="admin.org" />}
    </div>
  );
}
