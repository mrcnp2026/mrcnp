// 운영 현황 (2026-10-24 의뢰인) — 시스템관리자(사번 admin)만 본다. 최고관리자도 열 수 없고, 메뉴도 시스템관리자에게만 나온다.
// 직원 화면이 아니라 운영하는 사람이 "소비자보다 먼저 아는" 화면: 사이트·DB · 마지막 백업 · 최근 오류 · 외부 연결.
// 여기서는 아무것도 저장하지 않는다. 오류 내용은 error-log가 허용한 칸(종류·상태·시간)만 쌓여 있어 개인정보가 없다.
import { ChevronDown } from 'lucide-react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getFormatter, getTranslations } from 'next-intl/server';
import { Card, CardTitle, Chip, PageShell } from '@/components/ui';
import { CopyReport } from './CopyReport';
import { ERROR_CATALOG } from '@/config/error-catalog';
import { OFFICE } from '@/config/office';
import { getMe } from '@/lib/auth';
import { backupAge, backupReady } from '@/lib/backup/run';
import { mailConfigured } from '@/lib/backup/mail';
import { createAdminClient } from '@/lib/supabase/admin';
import { isSystemAdminNo } from '@/lib/system-admin';
import { adminPage } from '@/lib/admin-gate';

export const dynamic = 'force-dynamic';

// 오류 알림(Sentry) 목록 — 로그인해야 열린다. 조직을 바꾸면 여기도 바꾼다
const SENTRY_URL = 'https://ondilabs.sentry.io/issues/?query=is%3Aunresolved&environment=production';

type ErrRow = { id: number; code: string; severity: 'info' | 'warn' | 'error'; route: string | null; occurrences: number; last_seen_at: string; resolved_at: string | null; detail: Record<string, string | number> | null };

export default async function OpsPage() {
  await adminPage(); // 관리 화면 이중 확인 (lib/admin-gate)
  const me = await getMe();
  if (!me || !isSystemAdminNo(me.employeeNo)) notFound(); // 있다는 것 자체를 알리지 않는다
  const [t, f] = await Promise.all([getTranslations('admin.ops'), getFormatter()]);
  const db = createAdminClient();

  // 사이트·DB — /api/health와 같은 질의
  const t0 = performance.now();
  const dbOk = !(await db.from('profiles').select('id', { head: true, count: 'exact' }).limit(1)).error;
  const ms = Math.round(performance.now() - t0);

  // 마지막 백업
  const backupOn = backupReady();
  const backup = backupOn ? await backupAge().catch(() => null) : null;
  const backupDate = backup?.date ?? null;
  const backupDays = backup?.days ?? null;
  const backupReadFailed = backupOn && !backup;
  const backupBad = !backup || backup.stale;

  // 급한 오류 알림(lib/report-error)이 갈 기기 — 0대면 오류가 나도 폰이 울리지 않는다
  const { count: alertDevices } = await db.from('push_subscriptions').select('id', { head: true, count: 'exact' }).eq('user_id', me.id);

  // 최근 7일 오류
  const since = new Date(Date.now() - 7 * 86_400_000).toISOString();
  const { data: errs, error: errRead } = await db
    .from('app_errors')
    .select('id, code, severity, route, occurrences, last_seen_at, resolved_at, detail')
    .gte('last_seen_at', since)
    .order('last_seen_at', { ascending: false })
    .limit(30);
  const rows = (errs ?? []) as ErrRow[];
  const openErrors = rows.filter((r) => !r.resolved_at && r.severity === 'error').length;

  // 외부 연결 — 값이 들어 있는지만 본다 (값 자체는 절대 보이지 않는다)
  const links: { k: string; on: boolean }[] = [
    { k: 'cron', on: !!process.env.CRON_SECRET },
    { k: 'mail', on: mailConfigured() },
    { k: 'backupRepo', on: backupOn },
    { k: 'alertDevice', on: !!alertDevices },
    { k: 'sentry', on: !!process.env.NEXT_PUBLIC_SENTRY_DSN },
    { k: 'push', on: !!process.env.VAPID_PRIVATE_KEY && !!process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY },
    { k: 'translate', on: !!process.env.GEMINI_API_KEY },
  ];
  links.sort((a, b) => Number(a.on) - Number(b.on)); // 안 된 것부터
  const offLinks = links.filter((l) => !l.on).length;

  const problems = (dbOk ? 0 : 1) + (backupBad ? 1 : 0) + openErrors + (errRead ? 1 : 0);
  const when = (iso: string) => f.dateTime(new Date(iso), { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'Asia/Seoul' });
  const day = (d: string) => f.dateTime(new Date(`${d}T12:00:00+09:00`), { year: 'numeric', month: 'long', day: 'numeric', weekday: 'short' });
  const known = (c: string): c is keyof typeof ERROR_CATALOG => c in ERROR_CATALOG;
  const DB_HINTS = ['unknown', '23505', '23503', '23502', '42501', '42P01', '42703', 'AC001', '40001', '57014', 'PGRST116'];
  const dbHint = (r: ErrRow) => DB_HINTS.includes(String(r.detail?.dbCode));
  // 직원 화면의 「문의번호」와 같은 모양 — 요청은 앞 8자 대문자(ErrorNote), 화면 오류는 숫자(ErrorScreen)
  const refOf = (r: ErrRow) => (r.detail?.requestId ? String(r.detail.requestId).slice(0, 8).toUpperCase() : r.detail?.digest ? String(r.detail.digest) : null);
  const report = (r: ErrRow) =>
    t('report', { name: known(r.code) ? t(`err.${r.code}.name`) : r.code, route: r.route ?? '-', fn: String(r.detail?.fn ?? '-'), kind: String(r.detail?.errorName ?? '-'), db: String(r.detail?.dbCode ?? '-'), req: refOf(r) ?? '-', ver: String(r.detail?.appVersion ?? '-'), n: r.occurrences, last: when(r.last_seen_at) });
  const tone = { error: 'danger', warn: 'warn', info: 'neutral' } as const;

  return (
    <PageShell wide>
      <h1 className="text-2xl font-bold">{t('title')}</h1>

      <div className={`rounded-card p-4 text-sm font-bold ${problems === 0 ? 'bg-ok-tint text-ok' : 'bg-danger-tint text-danger'}`} data-ops-state={problems === 0 ? 'ok' : 'check'}>
        {problems === 0 ? t('allGood') : t('needCheck', { n: problems })}
      </div>

      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        {[
          { k: 'site', v: dbOk ? t('siteOk', { ms }) : t('siteDown'), bad: !dbOk },
          { k: 'backup', v: backupDate ? `${day(backupDate)}${backupDays !== null ? ` · ${t('daysAgo', { n: backupDays })}` : ''}` : backupOn ? (backupReadFailed ? t('backupReadFailed') : t('backupNone')) : t('backupOff'), bad: backupBad },
          { k: 'errors', v: errRead ? t('errorsReadFailed') : t('errorsValue', { n: rows.length, open: openErrors }), bad: openErrors > 0 || !!errRead },
          { k: 'version', v: OFFICE.calcVersion, bad: false },
        ].map((x) => (
          <div key={x.k} className={`rounded-card p-3 ${x.bad ? 'bg-danger-tint' : 'bg-bg'}`}>
            <p className="text-xs text-muted">{t(`stat.${x.k}`)}</p>
            <p className={`num pt-1 font-bold ${x.bad ? 'text-danger' : ''}`}>{x.v}</p>
          </div>
        ))}
      </div>

      <Card className="flex flex-col gap-2">
        <CardTitle>{t('errorsTitle')}</CardTitle>
        {rows.length === 0 ? (
          <p className="rounded-card bg-surface p-4 text-sm text-faint">{t('errorsNone')}</p>
        ) : (
          <ul className="divide-y divide-border">
            {rows.map((r) => (
              <li key={r.id}>
                {/* 닫힌 채로는 무엇이 · 어디서 · 몇 번만 — 할 일과 복사는 눌렀을 때 (2026-12-16 의뢰인: 글이 너무 많다) */}
                <details className="group">
                  <summary className="flex min-h-11 cursor-pointer list-none items-center gap-3 py-3 [&::-webkit-details-marker]:hidden">
                    <span className="flex min-w-0 flex-1 flex-col gap-1">
                      <span className="flex items-center gap-2">
                        <Chip tone={r.resolved_at ? 'ok' : tone[r.severity]}>{r.resolved_at ? t('resolved') : t(`sev.${r.severity}`)}</Chip>
                        <span className="min-w-0 font-bold">{known(r.code) ? t(`err.${r.code}.name`) : r.code}</span>
                      </span>
                      <span className="num flex min-w-0 gap-1 text-sm text-muted">
                        {r.route && <span className="min-w-0 truncate">{r.route}</span>}
                        <span className="shrink-0 whitespace-nowrap">{r.route ? '· ' : ''}{t('times', { n: r.occurrences })} · {when(r.last_seen_at)}</span>
                      </span>
                    </span>
                    <ChevronDown aria-hidden size={18} className="shrink-0 text-muted transition-transform group-open:rotate-180" />
                  </summary>
                  <div className="flex flex-col items-start gap-2 pb-4 text-sm">
                    {known(r.code) && !r.resolved_at && <p className="font-medium text-primary">{t(`err.${r.code}.todo`)}</p>}
                    {dbHint(r) ? (
                      <p className="text-muted">{r.detail?.dbCode === 'unknown' ? t('db.unknown') : t('dbHint', { code: String(r.detail?.dbCode), text: t(`db.${r.detail?.dbCode}`) })}</p>
                    ) : (
                      known(r.code) && <p className="text-muted">{t(`err.${r.code}.what`)}</p>
                    )}
                    <p className="num max-w-full break-words text-xs text-faint">
                      {[r.route ? t('where', { route: r.route }) : null, r.detail?.fn ? t('fnLabel', { n: String(r.detail.fn) }) : null, refOf(r) ? t('reqId', { id: refOf(r)! }) : null].filter(Boolean).join(' · ')}
                    </p>
                    <CopyReport text={report(r)} />
                  </div>
                </details>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Link prefetch={false} href="/admin/ops/mail" className="flex min-h-12 items-center justify-between gap-3 rounded-card border border-border bg-bg px-4 py-3 text-sm font-bold text-primary">
        {t('toMail')}
        <span aria-hidden>›</span>
      </Link>

      <Card className="flex flex-col gap-2">
        <CardTitle>{t('linksTitle')}</CardTitle>
        <ul className="grid grid-cols-1 sm:grid-cols-2 sm:gap-x-8">
          {links.map((l) => (
            <li key={l.k} className="flex min-h-11 items-center justify-between gap-3 border-b border-border py-2">
              <span className="min-w-0 text-sm font-medium">{t(`link.${l.k}`)}</span>
              <Chip tone={l.on ? 'ok' : 'warn'}>{l.on ? t('on') : t('off')}</Chip>
            </li>
          ))}
        </ul>
        {!!process.env.NEXT_PUBLIC_SENTRY_DSN && (
          <a href={SENTRY_URL} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center self-start px-1 text-sm font-bold text-primary">{t('toSentry')} ›</a>
        )}
        {offLinks > 0 && <p className="px-1 text-xs text-muted">{t('linksOffNote')}</p>}
      </Card>
    </PageShell>
  );
}
