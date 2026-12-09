// 퇴직금 지급 기한 알림 단계 (2026-12-09) — 마지막 근무일 + 14일이 기한
import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
const { payStage } = await import('@/lib/retirement-alerts');

describe('payStage', () => {
  it('재직이 끝난 다음날부터 알리고, 3일 전 · 지남 단계로 바뀐다', () => {
    expect(payStage('2026-11-30', '2026-11-30')).toBeNull(); // 아직 재직
    expect(payStage('2026-11-30', '2026-12-01')).toBe('start');
    expect(payStage('2026-11-30', '2026-12-10')).toBe('start');
    expect(payStage('2026-11-30', '2026-12-11')).toBe('d3'); // 기한 12-14의 3일 전
    expect(payStage('2026-11-30', '2026-12-14')).toBe('d3');
    expect(payStage('2026-11-30', '2026-12-15')).toBe('over');
    expect(payStage('2026-11-30', '2027-01-13')).toBe('over');
    expect(payStage('2026-11-30', '2027-01-14')).toBeNull(); // 지난 지 30일이 넘으면 그만
  });
});
