// 급여대장 상세 — 대상자마다 계산 결과(또는 차단 사유)를 보고 계산 → 검토 → 확정한다 (PRD v1.3 18.3 · 19장). 급여 담당 관리자만.
// 초안 합계와 확정 합계를 섞지 않는다: 위의 합계는 이 대장이 지금 가리키는 계산 결과의 것이고, 상태를 같이 보여 준다.
import { getFormatter, getTranslations } from 'next-intl/server';
import { Steps } from '@/components/listframe';
import { ChevronDown } from 'lucide-react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Card, Chip, PageShell } from '@/components/ui';
import { getMe } from '@/lib/auth';
import { groupPath } from '@/lib/org';
import { loadOrgGroups } from '@/lib/org-data';
import { loadRevisions, loadRun, loadRunBoard } from '@/lib/payroll/run-data';
import { createAdminClient } from '@/lib/supabase/admin';
import { toKstDate } from '@/lib/time';
import { loadPublication } from '@/lib/payroll/publish-data';
import { CorrectionStart, MemberToggle, PublishAll, PublishToggle, RunActions } from '../RunForms';
import { BulkAdjust } from '../BulkAdjust';
import { DownloadMenu } from '../DownloadMenu';
import { SwitchToggle } from '@/components/SwitchToggle';
import { SLIP_CALC, slipCalcShown } from '@/lib/switches';
import { bulkContext } from '@/lib/payroll/bulk-data';
import { blockerText } from '@/lib/payroll/blocker-text';
import { lastMonthLines } from '@/lib/payroll/check';

const INFO = new Set(['overtime_unreviewed', 'employer_rate_missing', 'basis_unverified']); // 참고 안내 — 조치가 필요 없다
const TONE = { DRAFT: 'neutral', CALCULATED: 'info', REVIEWED: 'warn', FINALIZED: 'ok' } as const;

export default async function PayRunPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ existed?: string }> }) {
  const [t, f, me, { id }, tf] = await Promise.all([getTranslations('admin.payRuns'), getFormatter(), getMe(), params, getTranslations('admin.monthFlow')]);
  if (!me || me.role !== 'admin' || !me.canViewPayroll) return <PageShell><p className="rounded-card bg-warn-tint p-4 text-sm text-warn">{t('forbidden')}</p></PageShell>;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) notFound();
  const run = await loadRun(id);
  if (!run || run.kind === 'DAILY') notFound(); // 일용 대장은 일용직 화면에서 연다
  const [{ lines, stale }, groups, { data: who }] = await Promise.all([loadRunBoard(run), loadOrgGroups(), createAdminClient().from('profiles').select('id, name').in('id', [run.createdBy, run.reviewedBy, run.finalizedBy].filter((x): x is string => !!x))]);
  const nameOf = new Map((who ?? []).map((p) => [p.id as string, p.name as string]));
  const won = (v: unknown) => t('won', { n: f.number(Number(v ?? 0)) });
  const included = lines.filter((l) => l.included);
  const blocked = included.filter((l) => l.state === 'BLOCKED').length;
  const okCount = included.filter((l) => l.state === 'OK').length; // 명세서 PDF는 계산된(OK) 사람만 — 0명이면 단추를 막고 이유를 보인다 (2026-10-19: 누르면 오류 글자만 떴다)
  const missing = Array.isArray(run.totals.missing) ? (run.totals.missing as unknown as string[]) : [];
  const final = run.status === 'FINALIZED';
  // 같은 대장의 다른 판 (정정)
  const revs = await loadRevisions(run);
  const newer = revs.filter((r) => r.revision > run.revision).at(-1) ?? null;
  const original = revs.find((r) => r.id === run.supersedesId) ?? null;
  const replaced = !!newer && newer.status === 'FINALIZED'; // 정정본이 확정됐다 — 이 판은 더 공개하지 않는다
  // 정정 차액 (2026-10-14, 미구현 목록 9번): 바로 앞 판과 이 판의 직원별 지급 · 공제 · 실지급 차이. 계산하지 않은 사람 · 막힌 사람은 비교하지 않는다
  const diff = original?.generationId && run.generationId ? await (async () => {
    const { data } = await createAdminClient().from('payroll_statements').select('employee_id, generation_id, state, pay_total, deduction_total, net_total').in('generation_id', [original.generationId!, run.generationId!]);
    const by = (g: string) => new Map((data ?? []).filter((x) => x.generation_id === g && x.state === 'OK').map((x) => [x.employee_id as string, { pay: Number(x.pay_total), deduction: Number(x.deduction_total), net: Number(x.net_total) }]));
    const before = by(original.generationId!), after = by(run.generationId!);
    return lines.filter((l) => before.has(l.employeeId) || after.has(l.employeeId)).map((l) => ({ id: l.employeeId, name: l.name, before: before.get(l.employeeId) ?? null, after: after.get(l.employeeId) ?? null })).filter((x) => !x.before || !x.after || x.before.net !== x.after.net || x.before.pay !== x.after.pay || x.before.deduction !== x.after.deduction);
  })() : null;
  // 확정한 대장: 직원별 공개 상태 (공개는 확정과 따로 한다)
  const pub: Map<string, { statementId: string; published: boolean; at: string | null }> = final ? await loadPublication(run.id, run.generationId) : new Map();
  const waiting = [...pub.values()].filter((x) => !x.published).length;
  const dk = (d: string) => d.replace(/[.-]/g, '_'); // 번역 열쇠에는 점 · 줄표를 쓸 수 없다
  const why = await blockerText();
  // 실지급 전월 차이 (개발-68 ②): 지난달 확정한 정규 대장의 같은 사람
  const last = run.kind === 'REGULAR' ? (await lastMonthLines(run.periodFrom.slice(0, 7), run.isTest)).byEmployee : null;
  const te = await getTranslations('payExplain');
  const netDelta = (id: string, now: number) => {
    const b = last?.get(id)?.net ?? null;
    return b === null || b === now ? '' : `${now > b ? '▲' : '▼'}${f.number(Math.abs(now - b))}`;
  };

  // 모든 직원에게 똑같이 붙는 참고 안내(예: 기준값 검증 전)는 한 번만 보여 준다 — 줄마다 되풀이하면 관리자가 읽지 않는다 (2026-10-25 의뢰인)
  const okLines = lines.filter((l) => l.included && l.state === 'OK');
  const warnKey = (b: { code: string; detail?: string }) => `${b.code}|${b.detail ?? ''}`;
  const commonWarn = okLines.length >= 2 ? [...new Map(okLines.flatMap((l) => l.blockers.filter((b) => b.warning)).map((b) => [warnKey(b), b])).values()].filter((b) => okLines.every((l) => l.blockers.some((x) => x.warning && warnKey(x) === warnKey(b)))) : [];
  const commonKeys = new Set(commonWarn.map(warnKey));

  const notClosed = lines.filter((l) => l.included && !l.closed).length;
  // 표(PC)와 펼침 목록(폰)이 같이 쓰는 칸 내용
  type Line = (typeof lines)[number];
  const closeChip = (l: Line) => (l.closed ? <Chip tone="ok">{t('closed')}</Chip> : <Chip>{t('notClosed')}</Chip>);
  const result = (l: Line) =>
    !l.included ? (
      <span>
        <Chip>{t('excluded')}</Chip>
        <span className="block pt-1 text-xs">{l.exclusionReason}</span>
      </span>
    ) : l.state === null ? (
      <span className="text-faint">{t('notCalculated')}</span>
    ) : l.state === 'OK' ? (
      <span>
        <Chip tone="ok">{t('resultOk')}</Chip>
        {l.blockers.filter((b) => b.warning && !commonKeys.has(warnKey(b))).map((b, i) => (
          <span key={i} className={`block pt-1 text-xs ${INFO.has(b.code) ? 'text-muted' : 'text-warn'}`}>
            {why(b)}
          </span>
        ))}
      </span>
    ) : (
      <span className="flex flex-col gap-1">
        <Chip tone="danger">{t('resultBlocked', { n: l.blockers.filter((b) => !b.warning).length })}</Chip>
        {l.blockers.filter((b) => !b.warning).map((b, i) => (
          <span key={i} className="text-xs font-semibold text-danger">
            {why(b)}
          </span>
        ))}
      </span>
    );
  const manage = (l: Line) => (
    <>
      {!final && <MemberToggle id={run.id} employeeId={l.employeeId} included={l.included} name={l.name} />}
      {final && pub.has(l.employeeId) && (
        <span className="flex flex-col gap-1">
          {pub.get(l.employeeId)!.published ? <Chip tone="ok">{t('pubOn', { date: toKstDate(new Date(pub.get(l.employeeId)!.at ?? 0)) })}</Chip> : <Chip>{t(pub.get(l.employeeId)!.at ? 'pubWithdrawn' : 'pubOff')}</Chip>}
          {(!replaced || pub.get(l.employeeId)!.published) && <PublishToggle id={run.id} employeeId={l.employeeId} published={pub.get(l.employeeId)!.published} name={l.name} />}
        </span>
      )}
    </>
  );

  return (
    <PageShell wide>
      <Link prefetch={false} href={`/admin/payroll/runs${run.isTest ? '' : '?live=1'}`} className="inline-flex min-h-9 items-center self-start text-sm font-medium text-muted">
        ‹ {t('back')}
      </Link>
      <div>
        <h1 className="flex flex-wrap items-center gap-2 text-2xl font-bold">
          {t('runTitle', { month: run.periodFrom.slice(0, 7) })}
          <Chip tone={TONE[run.status]}>{t(`status.${run.status}`)}</Chip>
          {run.kind !== 'REGULAR' && <Chip tone="info">{t('kindSeq', { kind: t(`kind.${run.kind}`), n: run.sequence })}</Chip>}
          {run.isTest && <Chip>{t('practiceChip')}</Chip>}
        </h1>
        <p className="num pt-1 text-sm text-faint">
          {t('runMeta', { from: run.periodFrom, to: toKstDate(new Date(Date.parse(`${run.periodTo}T00:00:00Z`) - 86400000)), pay: run.payDate })}
          {run.reviewedAt && run.status !== 'DRAFT' && run.status !== 'CALCULATED' && ` · ${t('reviewedBy', { name: nameOf.get(run.reviewedBy ?? '') ?? '', date: toKstDate(new Date(run.reviewedAt)) })}`}
          {run.finalizedAt && ` · ${t('finalizedBy', { name: nameOf.get(run.finalizedBy ?? '') ?? '', date: toKstDate(new Date(run.finalizedAt)) })}`}
        </p>
      </div>
      {(await searchParams).existed === '1' && <p role="status" className="rounded-card bg-primary-tint p-3 text-sm font-semibold text-primary">{t('existedNote')}</p>}
      {/* 이 대장이 어디까지 왔는가 — 만들기 → 계산 → 검토 → 확정 → 공개 (2026-10-14 의뢰인).
          정규 대장은 앞에 근태 점검 · 근태 마감을 붙여 마감 화면에서 이어지게 한다 (2026-11-17 B5 이어짐, components/MonthFlow와 같은 순서) */}
      <Steps
        label={t('stepsLabel')}
        steps={[
          ...(run.kind === 'REGULAR'
            ? (['check', 'closing'] as const).map((k) => {
                const m = run.periodFrom.slice(0, 7);
                return { key: k, label: tf(k), href: `/admin/${k === 'check' ? 'attendance-check' : 'closing'}?m=${m}${run.isTest ? '' : '&live=1'}`, state: notClosed === 0 ? ('done' as const) : ('todo' as const), note: k === 'closing' && notClosed > 0 ? tf('notClosed', { n: notClosed }) : undefined };
              })
            : []),
          ...(['DRAFT', 'CALCULATED', 'REVIEWED', 'FINALIZED', 'PUBLISHED'] as const).map((k, i) => {
            const at = final ? (waiting === 0 && pub.size > 0 ? 5 : 4) : ['DRAFT', 'CALCULATED', 'REVIEWED'].indexOf(run.status) + 1;
            return { key: k, label: t(`flowStep.${k}`), state: i < at ? ('done' as const) : i === at ? ('now' as const) : ('todo' as const) };
          }),
        ]}
      />

      {run.revision > 1 && (
        <p className="rounded-card border border-border bg-surface p-3 text-sm">
          <b>{t('revision', { n: run.revision })}</b> · {t('correctionOf', { reason: run.correctionReason ?? '' })}{' '}
          {original && (
            <Link prefetch={false} href={`/admin/payroll/runs/${original.id}`} className="font-bold text-primary hover:underline">
              {t('toOriginal', { n: original.revision })}
            </Link>
          )}
        </p>
      )}
      {newer && (
        <p className="rounded-card border border-warn bg-warn-tint p-3 text-sm text-warn">
          {t(replaced ? 'replacedBy' : 'correctionOpen', { n: newer.revision })}{' '}
          <Link prefetch={false} href={`/admin/payroll/runs/${newer.id}`} className="font-bold underline">
            {t('toRevision', { n: newer.revision })}
          </Link>
        </p>
      )}
      {final ? (
        <Card className="flex flex-col gap-3">
          <p className="text-sm text-muted">{t('finalNote')}</p>
          <p className="text-xs text-faint">{t('correctWhen')}</p>
          <p className="num text-sm">{t('pubSummary', { on: pub.size - waiting, off: waiting })}</p>
          {/* 공개 단추 옆 산출방식 켜기 · 끄기 (2026-10-30 의뢰인) — 켜면 직원 명세서 화면 · PDF에 계산 방법이 나오고, 끄면 PDF에서 그 칸이 빠진다. 회사 전체 설정 */}
          {!replaced && (
            <PublishAll
              id={run.id}
              waiting={waiting}
              aside={
                <span className="inline-flex h-9 items-center gap-3 rounded-button border border-border bg-bg px-3 text-sm font-semibold whitespace-nowrap" data-calc-toggle>
                  {t('calcToggle')}
                  <SwitchToggle k={SLIP_CALC} on={await slipCalcShown()} label={t('calcToggle')} endpoint="/api/admin/payslip-calc" />
                </span>
              }
            />
          )}
          {!newer && <CorrectionStart id={run.id} />}
        </Card>
      ) : (
        <Card className="flex flex-col gap-3">
          {stale && <p className="rounded-button border border-warn bg-warn-tint p-2 text-sm text-warn">{t('stale')}</p>}
          {!stale && blocked > 0 && <p className="rounded-button border border-warn bg-warn-tint p-2 text-sm text-warn">{t('hasBlocked', { n: blocked })}</p>}
          {missing.length > 0 && <p className="text-sm text-warn">{t('missingRef', { list: missing.map((k) => (t.has(`detail.${dk(k)}`) ? t(`detail.${dk(k)}`) : k)).join(' · ') })}</p>}
          <RunActions id={run.id} version={run.version} status={run.status} stale={stale} blocked={blocked} />
          {/* 한꺼번에 넣기 (2026-10-20 노프로 비교): 엑셀로 여러 조정 · 같은 금액 여러 명 */}
          {await (async () => { const b = await bulkContext(run.id); return <BulkAdjust id={run.id} columns={b.columns} members={b.members} />; })()}
        </Card>
      )}

      {run.kind === 'BONUS' && !final && <p className="rounded-card border border-border bg-surface p-3 text-sm text-muted">{t('bonusNote')}</p>}
      {run.generationId && (
        <div className="flex flex-wrap gap-2">
          <DownloadMenu label={t('ledgerDl')} items={[
            { href: `/api/admin/payroll/runs/${run.id}/export`, title: t('ledgerXlsx'), desc: t('ledgerXlsxDesc') },
            { href: `/api/admin/payroll/runs/${run.id}/ledger-pdf`, title: t('ledgerPdf'), desc: t('ledgerPdfDesc') },
          ]} />
          {okCount > 0 ? (
            <a href={`/api/admin/payroll/runs/${run.id}/pdf-all`} className="inline-flex h-8 items-center gap-1 rounded-button border border-border bg-bg px-3.5 text-sm font-semibold text-text hover:bg-surface">
              {t(final ? 'pdfAll' : 'pdfAllDraft')}
            </a>
          ) : (
            <span aria-disabled className="inline-flex h-8 cursor-not-allowed items-center gap-1 rounded-button border border-border bg-surface px-3.5 text-sm font-semibold text-faint">
              {t(final ? 'pdfAll' : 'pdfAllDraft')}
            </span>
          )}
          {okCount === 0 && <p className="w-full text-sm text-warn">{t('pdfNone')}</p>}
        </div>
      )}
      {run.generationId && (
        <dl className="grid gap-3 text-sm md:grid-cols-5">
          {[
            ['sumMembers', t('membersValue', { ok: Number(run.totals.ok ?? 0), blocked: Number(run.totals.blocked ?? 0) })],
            ['colPay', won(run.totals.pay)],
            ['colDeduction', won(run.totals.deduction)],
            ['colNet', won(run.totals.net)],
            ['colEmployer', won(run.totals.employer)],
          ].map(([k, v]) => (
            <div key={k} className="rounded-card border border-border bg-bg p-3">
              <dt className="text-xs text-muted">{t(k)}</dt>
              <dd className="num pt-1 text-lg font-bold">{v}</dd>
            </div>
          ))}
        </dl>
      )}

      {diff && (
        <section className="rounded-card border border-border bg-bg px-4 py-3">
          <h2 className="font-bold">{t('diffTitle', { from: original!.revision, to: run.revision })}</h2>
          {diff.length === 0 ? (
            <p className="pt-1 text-sm text-faint">{t('diffNone')}</p>
          ) : (
            <div className="table-stack overflow-x-auto">
              <table className="mt-2 w-full text-sm" data-diff>
                <thead>
                  <tr className="border-b border-border text-left text-xs text-muted">
                    <th scope="col" className="py-2 pr-3">{t('colName')}</th>
                    {(['colPay', 'colDeduction', 'colNet'] as const).map((k) => (
                      <th key={k} scope="col" className="py-2 pr-3 text-right">{t(k)}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {diff.map((d) => (
                    <tr key={d.id} className="border-b border-border last:border-b-0">
                      <td data-wide className="py-2 pr-3 font-semibold">{d.name}</td>
                      {(['pay', 'deduction', 'net'] as const).map((k) => {
                        const a = d.before?.[k], b = d.after?.[k];
                        const gap = a !== undefined && b !== undefined ? b - a : null;
                        return (
                          <td key={k} data-wide data-label={t(k === 'pay' ? 'colPay' : k === 'deduction' ? 'colDeduction' : 'colNet')} className="num py-2 pr-3 text-right whitespace-nowrap max-md:text-left">
                            <span className="text-faint">{a === undefined ? '–' : won(a)}</span> → <span className="font-semibold">{b === undefined ? '–' : won(b)}</span>
                            {gap !== null && gap !== 0 && <span className={`ml-1 text-xs font-bold ${gap > 0 ? 'text-ok' : 'text-danger'}`}>({gap > 0 ? '+' : ''}{f.number(gap)})</span>}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <p className="pt-2 text-xs text-faint">{t('diffNote')}</p>
        </section>
      )}

      {commonWarn.length > 0 && (
        <section className="rounded-card border border-border bg-surface p-3 text-sm">
          <h2 className="font-bold">{t('commonTitle')}</h2>
          <ul className="flex flex-col gap-0.5 pt-1 text-muted">
            {commonWarn.map((b, i) => (
              <li key={i}>· {why(b)}</li>
            ))}
          </ul>
        </section>
      )}
      {!final && notClosed > 0 && (
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-card border border-warn bg-warn-tint p-3 text-sm text-warn">
          <span className="font-bold">{t('notClosedBanner', { n: notClosed })}</span>
          <Link prefetch={false} href={`/admin/closing?m=${run.periodFrom.slice(0, 7)}${run.isTest ? '' : '&live=1'}`} className="font-bold underline">{t('toClosing')} ›</Link>
        </p>
      )}
      {/* PC: 표 */}
      <div className="hidden overflow-x-auto table-ruled md:block">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border bg-surface text-left">
              {['colName', 'colGroup', 'colClose', 'colResult', 'colPay', 'colDeduction', 'colNet', final ? 'colPublish' : 'colManage'].map((k) => (
                <th key={k} scope="col" className="px-3 py-2.5 text-xs font-semibold whitespace-nowrap text-muted">
                  {t(k)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {lines.map((l) => (
              <tr key={l.employeeId} className={`border-b border-border align-top ${!l.included ? 'text-faint' : l.state === 'BLOCKED' ? 'bg-danger-tint' : ''}`}>
                <td className="px-3 py-3">
                  <Link prefetch={false} href={`/admin/payroll/runs/${run.id}/${l.employeeId}`} className="font-bold text-primary hover:underline">
                    {l.name}
                  </Link>
                  <span className="num block text-xs text-faint">{l.employeeNo}</span>
                </td>
                <td className="px-3 py-3 text-muted">{groupPath(groups, l.groupId) ?? ''}</td>
                <td className="px-3 py-3 whitespace-nowrap">{closeChip(l)}</td>
                <td className="px-3 py-3">{result(l)}</td>
                <td className="num px-3 py-3 whitespace-nowrap">{l.included && l.pay !== null ? won(l.pay) : ''}</td>
                <td className="num px-3 py-3 whitespace-nowrap">{l.included && l.deduction !== null ? won(l.deduction) : ''}</td>
                <td className="num px-3 py-3 font-bold whitespace-nowrap">
                  {l.included && l.net !== null ? won(l.net) : ''}
                  {last && last.size > 0 && l.included && l.net !== null && <span className="block text-xs font-normal text-muted">{netDelta(l.employeeId, l.net)}</span>}
                </td>
                <td className="px-3 py-3">{manage(l)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {/* 폰: 직원 한 명 = 한 줄 (이름 · 상태 한 줄 · 실지급). 누르면 펼쳐서 지급 · 공제 · 사유 · 관리 — 근태 기록 폰 목록과 같은 모양 (2026-12-14 의뢰인: 「길게 스크롤 다운」) */}
      <Card className="p-0 py-1 md:hidden">
        <ul className="divide-y divide-border">
          {lines.map((l) => {
            const ok = l.included && l.state === 'OK' && l.net !== null;
            const stop = l.blockers.filter((b) => !b.warning);
            return (
              <li key={l.employeeId}>
                <details className="group">
                  <summary className={`flex min-h-14 cursor-pointer list-none items-center gap-3 px-4 py-2 ${!l.included ? 'text-faint' : ''}`}>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">{l.name}</span>
                      <span className={`block truncate text-xs ${!l.included ? '' : l.state === 'BLOCKED' ? 'font-semibold text-danger' : 'text-faint'}`}>
                        {!l.included ? t('excluded') : l.state === 'BLOCKED' ? `${t('resultBlocked', { n: stop.length })} · ${stop.map((b) => why(b)).join(' · ')}` : l.state === null ? t('notCalculated') : (groupPath(groups, l.groupId) ?? l.employeeNo)}
                      </span>
                    </span>
                    {ok && (
                      <span className="num shrink-0 text-right">
                        <span className="block font-bold">{won(l.net!)}</span>
                        {last && last.size > 0 && <span className="block text-xs text-muted">{netDelta(l.employeeId, l.net!)}</span>}
                      </span>
                    )}
                    <ChevronDown aria-hidden size={18} strokeWidth={2} className="shrink-0 text-faint group-open:rotate-180" />
                  </summary>
                  <div className="flex flex-col gap-3 px-4 pb-4">
                    {/* 줄에 이미 보인 것(소속 · 실지급 · 첫 사유)은 되풀이하지 않는다 */}
                    <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
                      <span className="num">{l.employeeNo}</span>
                      {!ok && <span>{groupPath(groups, l.groupId) ?? ''}</span>}
                      {closeChip(l)}
                    </p>
                    {ok && (
                      <dl className="num flex flex-col gap-1 rounded-button bg-surface px-3 py-2 text-sm">
                        {([['colPay', l.pay], ['colDeduction', l.deduction]] as const).map(([k, v]) => (
                          <div key={k} className="flex items-center justify-between gap-3">
                            <dt className="text-muted">{t(k)}</dt>
                            <dd className="font-bold">{v === null ? '' : won(v)}</dd>
                          </div>
                        ))}
                      </dl>
                    )}
                    {ok && l.blockers.some((b) => b.warning && !commonKeys.has(warnKey(b))) && (
                      <ul className="flex flex-col gap-0.5 text-xs">
                        {l.blockers.filter((b) => b.warning && !commonKeys.has(warnKey(b))).map((b, i) => (
                          <li key={i} className={INFO.has(b.code) ? 'text-muted' : 'text-warn'}>{why(b)}</li>
                        ))}
                      </ul>
                    )}
                    {!l.included && l.exclusionReason && <p className="text-xs text-muted">{l.exclusionReason}</p>}
                    {l.included && l.state === 'BLOCKED' && stop.length > 1 && (
                      <ul className="flex flex-col gap-0.5 text-xs font-semibold text-danger">
                        {stop.map((b, i) => <li key={i}>{why(b)}</li>)}
                      </ul>
                    )}
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <Link prefetch={false} href={`/admin/payroll/runs/${run.id}/${l.employeeId}`} className="inline-flex min-h-11 items-center text-sm font-bold text-primary">
                        {t('openLine')} ›
                      </Link>
                      {manage(l)}
                    </div>
                  </div>
                </details>
              </li>
            );
          })}
        </ul>
      </Card>
      <p className="text-xs text-faint">{t('note')}</p>
    </PageShell>
  );
}
