import { expect, test } from 'vitest';
import { AWAY_MS, needsRefresh } from '@/lib/app-version';

const base = { mine: 'old', server: 'new', awayMs: AWAY_MS, busy: false, tried: null };
test('새 버전이 나왔고 오래 떠났다 돌아오면 새로고침', () => expect(needsRefresh(base)).toBe(true));
test.each([
  ['같은 버전', { server: 'old' }],
  ['버전을 모름(개발 서버 · 연결 끊김)', { mine: '' }],
  ['서버 버전을 못 받음', { server: '' }],
  ['잠깐 나갔다 옴', { awayMs: AWAY_MS - 1 }],
  ['적던 것이 있음', { busy: true }],
  ['그 버전으로 이미 해 봄', { tried: 'new' }],
])('%s → 새로고침하지 않음', (_n, x) => expect(needsRefresh({ ...base, ...x })).toBe(false));
