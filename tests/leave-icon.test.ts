import { describe, expect, it } from 'vitest';
import { leaveIconKey } from '@/lib/leave-icon';

describe('휴가 카드 아이콘 (2026-12-23)', () => {
  it('실제 휴가 종류 이름마다 맞는 그림', () => {
    expect(leaveIconKey('연차8H')).toBe('sun');
    expect(leaveIconKey('반차4H')).toBe('sun');
    expect(leaveIconKey('외출/조퇴 2H')).toBe('clock');
    expect(leaveIconKey('무급 지각/외출 1H')).toBe('clock');
    expect(leaveIconKey('병가 8H [유급]')).toBe('pill');
    expect(leaveIconKey('출산 / 육아 / 유산')).toBe('baby');
    expect(leaveIconKey('장례-1촌 부모, 배우자, 배우자의 부모 및 자녀')).toBe('flower');
    expect(leaveIconKey('본인결혼')).toBe('gem');
    expect(leaveIconKey('하계 8H')).toBe('palm');
    expect(leaveIconKey('포상 8H')).toBe('award');
    expect(leaveIconKey('알 수 없는 휴가')).toBe('calendar');
  });
});
