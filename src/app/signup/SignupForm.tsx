'use client';
// 가입 신청 입력 — 이름 · 이메일(칸 하나 + 도메인 단추) · 휴대폰(필수) · 비밀번호 두 번.
// 2026-12-19 의뢰인: 아이디 · 도메인 · 고르기 세 칸이 불편하다 → 한 칸에 쓰고, 도메인은 단추로 채운다. 휴대폰은 필수로
// 같은 날: 얼굴 사진(12-20부터 필수, 승인할 때 본인 확인용 · 승인하면 직원 사진) · 부양가족(선택, 접어 둠, 승인하면 내 부양가족 신고) — lib/signup.ts
import { Camera, Check, Send } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { AddToHomeAndContinue } from '@/components/AddToHome';
import { callApi } from '@/components/client-api';
import { ErrorNote } from '@/components/ErrorNote';
import { FamilyForm, type FamilyValue } from '@/components/FamilyForm';
import { PasswordField } from '@/components/PasswordField';
import { Button } from '@/components/ui';
import { EMAIL_DOMAINS } from '@/lib/email-rules';

const NO_FAMILY = { self: { birthYear: null, disabled: false, womanHead: false, singleParent: false }, reportedOn: null, dependents: [] };
const input = 'min-h-12 w-full min-w-0 rounded-button border border-border bg-bg px-3 text-base text-text';

export function SignupForm() {
  const t = useTranslations();
  const locale = useLocale();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [birthDate, setBirthDate] = useState(''); // 사번 = 이니셜 + 생일 4자리 (2026-12-20 의뢰인)
  const [password, setPassword] = useState('');
  const [again, setAgain] = useState('');
  const [photo, setPhoto] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [family, setFamily] = useState<FamilyValue | null>(null); // null = 다 채우지 않은 줄이 있음
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [err, setErr] = useState<{ code: string; requestId?: string } | null>(null);
  const [local, typed = ''] = email.split('@');
  // 아무것도 넣지 않았으면 부양가족을 보내지 않는다(빈 신고로 「신고함」이 되지 않게)
  const familyTouched = family === null || family.dependents.length > 0 || family.self.birthYear !== null || family.self.disabled || family.self.womanHead || family.self.singleParent;
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);
  const hints = EMAIL_DOMAINS.filter((d) => d.startsWith(typed.toLowerCase()));

  if (done) {
    return (
      <div className="flex flex-col gap-3">
        <p className="flex items-center gap-2 rounded-card border border-ok bg-ok-tint p-3 font-semibold text-ok">
          <Check aria-hidden size={20} strokeWidth={1.75} />
          {t('signup.done')}
        </p>
        <p className="text-sm text-muted">{t('signup.doneNote', { email: email.toLowerCase() })}</p>
        <p className="text-sm text-muted">{t('install.why')}</p>
        <AddToHomeAndContinue next="/login" />
      </div>
    );
  }
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={async (e) => {
        e.preventDefault();
        setErr(null);
        if (password !== again) return setErr({ code: 'password_mismatch' });
        if (familyTouched && !family) return setErr({ code: 'family_incomplete' });
        setBusy(true);
        const fd = new FormData();
        fd.set('data', JSON.stringify({ name, email, phone, birthDate, password, locale, family: familyTouched ? family : null }));
        if (photo) fd.set('photo', photo);
        const r = await callApi('/api/auth/signup', fd);
        setBusy(false);
        if (!r.ok) return setErr(r);
        setDone(true);
      }}
    >
      <div className="flex items-end gap-3">
        {/* 얼굴 사진(필수) — 동그라미를 누르면 고르기. 폰은 사진 찍기 · 앨범이 뜬다 */}
        <label className="group flex shrink-0 cursor-pointer flex-col items-center gap-1 text-xs text-muted">
          <span className="relative flex size-16 items-center justify-center overflow-hidden rounded-full border border-dashed border-border bg-surface text-muted transition-[border-color,transform] duration-200 group-hover:border-primary group-hover:text-primary group-active:scale-95">
            {preview ? (
              // eslint-disable-next-line @next/next/no-img-element -- 고른 파일의 blob: 미리보기라 이미지 최적화 대상이 아니다
              <img src={preview} alt="" className="size-full object-cover" />
            ) : (
              <Camera aria-hidden size={22} strokeWidth={1.75} />
            )}
          </span>
          {t('signup.photo')}
          <input
            type="file"
            accept="image/jpeg,image/png"
            className="sr-only"
            onChange={(e) => {
              const f = e.target.files?.[0] ?? null;
              setPhoto(f);
              setPreview(f ? URL.createObjectURL(f) : null);
            }}
          />
        </label>
        <label className="flex min-w-0 flex-1 flex-col gap-1 text-sm text-muted">
          {t('signup.name')}
          <input value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" maxLength={50} required className={input} />
        </label>
      </div>

      <div className="flex flex-col gap-1.5">
        <label className="flex flex-col gap-1 text-sm text-muted">
          {t('signup.email')}
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value.replace(/\s/g, ''))}
            autoComplete="email"
            autoCapitalize="none"
            spellCheck={false}
            inputMode="email"
            maxLength={254}
            required
            className={input}
          />
        </label>
        {/* 도메인 단추 — 「@」 앞까지 쓰면 뜨고, 누르면 뒤를 채운다. 쓰는 글자에 맞는 것만 남는다 */}
        {local && !EMAIL_DOMAINS.includes(typed as (typeof EMAIL_DOMAINS)[number]) && hints.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {hints.map((d) => (
              <button key={d} type="button" onClick={() => setEmail(`${local}@${d}`)} className="min-h-9 rounded-chip border border-border bg-bg px-3 text-sm text-text transition-colors duration-200 hover:border-primary hover:text-primary">
                @{d}
              </button>
            ))}
          </div>
        )}
        <p className="text-xs text-faint">{t('signup.emailHint')}</p>
      </div>

      <label className="flex flex-col gap-1 text-sm text-muted">
        {t('signup.phone')}
        <input value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" autoComplete="tel" maxLength={20} required className={input} />
      </label>

      <label className="flex flex-col gap-1 text-sm text-muted">
        {t('signup.birthDate')}
        <input type="date" value={birthDate} onChange={(e) => setBirthDate(e.target.value)} min="1900-01-01" max={new Date().toISOString().slice(0, 10)} autoComplete="bday" required className={input} />
      </label>

      <PasswordField label={t('register.passwordLabel')} value={password} onChange={setPassword} autoComplete="new-password" showLabel={t('login.showPassword')} hideLabel={t('login.hidePassword')} hint={t('register.passwordHint')} />
      <PasswordField label={t('register.confirmLabel')} value={again} onChange={setAgain} autoComplete="new-password" showLabel={t('login.showPassword')} hideLabel={t('login.hidePassword')} />

      <details className="rounded-card border border-border">
        <summary className="flex min-h-12 cursor-pointer items-center justify-between gap-2 px-3 text-sm font-semibold">
          {t('signup.family')}
          {family && family.dependents.length > 0 && <span className="num text-xs font-normal text-muted">{t('signup.familyN', { n: family.dependents.length })}</span>}
        </summary>
        <div className="border-t border-border p-3">
          <FamilyForm initial={NO_FAMILY} year={new Date().getFullYear()} onChange={setFamily} />
        </div>
      </details>

      <p className="text-xs text-faint">{t('signup.approveNote')}</p>
      {err && <ErrorNote code={err.code} requestId={err.requestId} />}
      <Button type="submit" disabled={busy || !photo || !name.trim() || !email.includes('@') || !phone.trim() || !birthDate || !password || !again} className="min-h-14 w-full">
        <Send aria-hidden size={20} strokeWidth={1.75} />
        {busy ? t('common.working') : t('signup.submit')}
      </Button>
    </form>
  );
}
