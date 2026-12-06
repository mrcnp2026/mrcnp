// 공식자료 출처 실제 점검 (2026-12-06) — 기관 사이트에서 지금 받아 읽어 본다. DB에는 쓰지 않는다.
//   저장해 둔 원문으로 도는 시험(tests/payroll-collector)은 사이트가 바뀐 것을 잡지 못한다 → 수집기를 고친 뒤 · 배포 전에 이것을 돌린다.
//   npm run check:sources            전부
//   npm run check:sources -- accident 그 출처만
import { collectOne, SOURCES } from '../src/lib/payroll/collector/sources.ts';

const only = process.argv.slice(2);
const done = await Promise.all(SOURCES.filter((s) => !only.length || only.includes(s.id)).map(collectOne));
for (const d of done) console.log(`${d.result.ok ? '받음  ' : '못 받음'} ${d.result.source.padEnd(15)} ${d.result.ok ? d.candidates.map((c) => `${c.kind}${c.validFrom ? ` ${c.validFrom}~` : ''}`).join(', ') : d.result.error} (${d.result.ms}ms)`);
const failed = done.filter((d) => !d.result.ok).length;
console.log(failed ? `\n${failed}곳을 받지 못했습니다` : `\n${done.length}곳 모두 받았습니다`);
process.exit(failed ? 1 : 0);
