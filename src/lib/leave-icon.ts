// 휴가 카드 왼쪽 위 아이콘 고르기 (2026-12-23 의뢰인: 플렉스 「내 휴가」처럼 종류마다 그림).
// 휴가 종류는 회사가 이름을 지어 만들므로 이름의 낱말로 고른다 — 먼저 맞는 것부터. 화면 코드에는 한글을 쓰지 않으므로(B-17) 낱말 규칙은 여기에 둔다.
export type LeaveIconKey = 'clock' | 'pill' | 'pulse' | 'baby' | 'flower' | 'gem' | 'cake' | 'users' | 'palm' | 'award' | 'gift' | 'sparkles' | 'sun' | 'calendar';

const RULES: [RegExp, LeaveIconKey][] = [
  [/외출|조퇴|지각/, 'clock'],
  [/병가|아픔/, 'pill'],
  [/보건|건강/, 'pulse'],
  [/출산|육아|유산|산전|태아/, 'baby'],
  [/장례|조의|조문|사망/, 'flower'],
  [/결혼|혼례/, 'gem'],
  [/생일/, 'cake'],
  [/가족|돌봄|패밀리/, 'users'],
  [/하계|여름|바캉스|휴양/, 'palm'],
  [/포상|표창/, 'award'],
  [/선물|특별/, 'gift'],
  [/리프레시|안식/, 'sparkles'],
  [/연차|반차|월차/, 'sun'],
];

export const leaveIconKey = (name: string): LeaveIconKey => RULES.find(([re]) => re.test(name))?.[1] ?? 'calendar';
