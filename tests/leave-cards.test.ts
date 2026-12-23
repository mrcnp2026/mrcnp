import { describe, expect, it, vi } from 'vitest';
vi.mock('server-only', () => ({}));
import { pickByUsage } from '@/lib/leave-cards';

describe('휴가 카드 자동 순서 (2026-12-23)', () => {
  it('많이 쓴 순서, 같으면 원래 순서, 6개까지', () => {
    const codes = ['a', 'b', 'c', 'd', 'e', 'f', 'g'];
    expect(pickByUsage(codes, ['g', 'g', 'c', 'g', 'c', 'e'])).toEqual(['g', 'c', 'e', 'a', 'b', 'd']);
  });
  it('쓴 기록이 없으면 정렬 순서 앞 6개', () => {
    expect(pickByUsage(['a', 'b', 'c'], [])).toEqual(['a', 'b', 'c']);
  });
});
