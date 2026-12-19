'use client';
// 로그인 화면 오른쪽 칸을 로그인 ↔ 가입 신청으로 같은 자리에서 바꾼다 — 왼쪽 소개 면은 그대로 (2026-12-19 의뢰인: 가입이 전체 화면일 이유가 없다, 좌우 2분할로)
import { useEffect, useState, type ReactNode } from 'react';

const AUTH_MODE_EVENT = 'auth-mode';
type Mode = 'login' | 'signup';

export function AuthSwitch({ login, signup, start }: { login: ReactNode; signup: ReactNode; start: Mode }) {
  const [mode, setMode] = useState<Mode>(start);
  useEffect(() => {
    const on = (e: Event) => {
      setMode((e as CustomEvent<Mode>).detail);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    };
    window.addEventListener(AUTH_MODE_EVENT, on);
    return () => window.removeEventListener(AUTH_MODE_EVENT, on);
  }, []);
  return (
    <div key={mode} className="fade-from flex flex-col gap-3">
      {mode === 'signup' ? signup : login}
    </div>
  );
}

export function AuthModeButton({ to, label, className = '' }: { to: Mode; label: string; className?: string }) {
  return (
    <button type="button" onClick={() => window.dispatchEvent(new CustomEvent(AUTH_MODE_EVENT, { detail: to }))} className={`inline-flex min-h-11 items-center px-2 font-semibold text-primary ${className}`}>
      {label}
    </button>
  );
}
