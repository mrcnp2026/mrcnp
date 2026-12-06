// 공식자료 수집 실행 — 「지금 업데이트」와 정기 실행이 같은 길을 쓴다 (PRD v1.3 6.1 · 31장).
// 수집은 「검토 대기」 후보를 만드는 데까지만 한다. 지금 쓰는 값 · 승인 상태는 건드리지 않는다.
import 'server-only';
import { ApiError } from '@/lib/api';
import type { Me } from '@/lib/auth';
import { mailer, smtpReady } from '@/lib/mail';
import { createAdminClient } from '@/lib/supabase/admin';
import { stageCandidates } from '../data';
import { collectOne, SOURCES, type SourceResult } from './sources';

/** 앞선 실행이 끝나지 않았으면(5분 안) 새로 시작하지 않는다 — 같은 자료가 두 번 후보로 들어가지 않게 */
const LOCK_MS = 5 * 60 * 1000;

/** only: 이 출처들만 받는다 (통합설정의 탭마다 그 탭 자료만 — 사회보험 요율표 / 간이세액표). 비우면 전부 */
/** before: 실행 기록을 연 뒤(앞선 실행이 없을 때만) 수집 전에 할 일 — 「검토 대기 비우고 다시 받기」의 거두기 */
export async function runCollector(actor: Me | null, trigger: 'manual' | 'scheduled', only?: readonly string[], before?: () => Promise<unknown>): Promise<{ runId: string; status: string; results: SourceResult[] }> {
  const db = createAdminClient();
  const { data: busy } = await db.from('payroll_refresh_runs').select('id').eq('status', 'running').in('trigger', ['manual', 'scheduled']).gte('started_at', new Date(Date.now() - LOCK_MS).toISOString()).limit(1);
  if (busy?.length) throw new ApiError(409, 'payroll_refresh_running');
  const { data: run, error } = await db.from('payroll_refresh_runs').insert({ trigger, actor_id: actor?.id ?? null, status: 'running' }).select('id').single();
  if (error || !run) throw new Error(`runCollector.start: ${error?.code}`);
  const results: SourceResult[] = [];
  try {
    await before?.();
    const done = await Promise.all(SOURCES.filter((x) => !only || only.includes(x.id)).map(collectOne));
    // 후보 넣기는 차례대로 (같은 종류의 중복 검사가 서로 엇갈리지 않게)
    for (const d of done) {
      if (d.result.ok && d.candidates.length) {
        try {
          const r = await stageCandidates(d.candidates, 'collected', actor, run.id);
          d.result.staged = r.staged;
          d.result.unchanged = r.unchanged;
        } catch {
          d.result.ok = false;
          d.result.error = 'stage_failed';
        }
      }
      results.push(d.result);
    }
  } finally {
    const failed = results.filter((r) => !r.ok).length;
    const status = results.length === 0 || failed === results.length ? 'failed' : failed ? 'partial' : 'done';
    await db.from('payroll_refresh_runs').update({ status, ended_at: new Date().toISOString(), source_results: results }).eq('id', run.id);
  }
  const failed = results.filter((r) => !r.ok).length;
  if (failed) await mailDeveloper(trigger, results);
  return { runId: run.id, status: failed === results.length ? 'failed' : failed ? 'partial' : 'done', results };
}

/**
 * 받지 못한 출처가 있으면 개발 담당에게 메일 (2026-12-06 의뢰인: 고객 관리자보다 개발 담당이 먼저 알고 고치게).
 * 받는 주소는 설정값 COLLECTOR_ALERT_EMAIL — 비어 있으면 보내지 않는다. 메일이 실패해도 수집 결과는 그대로 돌려준다.
 */
async function mailDeveloper(trigger: string, results: SourceResult[]): Promise<void> {
  const to = process.env.COLLECTOR_ALERT_EMAIL;
  if (!to || !smtpReady()) return;
  const failed = results.filter((r) => !r.ok);
  const m = mailer();
  try {
    await m.send({
      fromName: '근태관리 공식자료 수집',
      to,
      subject: `[근태관리] 공식자료 ${failed.length}곳을 받지 못했습니다 (${trigger === 'scheduled' ? '정기 수집' : '지금 업데이트'})`,
      text: [...failed.map((r) => `- ${r.source} (${r.authority}): ${r.error ?? ''}`), '', '지금 쓰는 값은 그대로입니다. 고친 뒤 배포하고 통합설정 › 급여 › 사회보험 요율표 · 간이세액표에서 「지금 업데이트」를 한 번 눌러 주세요.', '실제 사이트로 확인: npm run check:sources'].join('\n'),
    });
  } catch (e) {
    console.error(JSON.stringify({ route: 'collector.mail', detail: String((e as Error)?.message ?? e).slice(0, 200) }));
  } finally {
    m.close();
  }
}
