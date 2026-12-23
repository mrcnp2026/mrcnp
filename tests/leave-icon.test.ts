import { describe, expect, it } from 'vitest';

// 휴가 카드 아이콘 고르기 — 회사가 지은 이름의 낱말로 (LeaveTypePicker ICONS와 같은 규칙을 이름으로 검사)
const pick = async (name: string) => {
  const src = (await import('node:fs')).readFileSync('src/app/punch/leave/LeaveTypePicker.tsx', 'utf8');
  const rules = [...src.matchAll(/\[\/(.+?)\/, (\w+)\]/g)].map((m) => [new RegExp(m[1]), m[2]] as const);
  return rules.find(([re]) => re.test(name))?.[1] ?? 'CalendarDays';
};

describe('휴가 카드 아이콘', () => {
  it('실제 휴가 종류 이름마다 맞는 그림', async () => {
    expect(await pick('연차8H')).toBe('Sun');
    expect(await pick('반차4H')).toBe('Sun');
    expect(await pick('외출/조퇴 2H')).toBe('Clock');
    expect(await pick('무급 지각/외출 1H')).toBe('Clock');
    expect(await pick('병가 8H [유급]')).toBe('Pill');
    expect(await pick('출산 / 육아 / 유산')).toBe('Baby');
    expect(await pick('장례-1촌 부모, 배우자, 배우자의 부모 및 자녀')).toBe('Flower2');
    expect(await pick('본인결혼')).toBe('Gem');
    expect(await pick('하계 8H')).toBe('TreePalm');
    expect(await pick('포상 8H')).toBe('Award');
    expect(await pick('알 수 없는 휴가')).toBe('CalendarDays');
  });
});
