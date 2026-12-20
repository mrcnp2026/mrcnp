// 새 사번 자동 제안 (2026-12-20 의뢰인: 이름 이니셜 3글자 + 생일 4자리, 예 이상준 3월 4일생 → lsj-0304 — 생일은 바뀌지 않으니까).
// 가입 승인 칸에 미리 채우고 관리자가 고칠 수 있다. 이니셜은 한글 첫소리를 영문 한 글자로, 성은 흔히 쓰는 영문 표기(이 Lee → l, 박 Park → p 등)를 따른다.

// 첫소리 19개 순서(ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ) — ㅇ은 모음으로 정한다
const CHO = ['k', 'k', 'n', 'd', 'd', 'r', 'm', 'b', 'b', 's', 's', '', 'j', 'j', 'c', 'k', 't', 'p', 'h'];
// ㅇ으로 시작하는 글자: 모음 21개 순서(ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ) — 아 a · 어 e · 오 o · 우 u · 유 y · 은 e · 인 i
const VOWEL = ['a', 'a', 'y', 'y', 'e', 'e', 'y', 'y', 'o', 'w', 'w', 'o', 'y', 'u', 'w', 'w', 'w', 'y', 'e', 'e', 'i'];
const SURNAME: Record<string, string> = { 이: 'l', 리: 'l', 임: 'l', 림: 'l', 박: 'p', 유: 'y', 류: 'r', 윤: 'y', 양: 'y', 여: 'y', 연: 'y', 우: 'w', 왕: 'w', 오: 'o', 안: 'a', 엄: 'e', 원: 'w', 육: 'y' };

function letterOf(ch: string, first: boolean): string {
  if (first && SURNAME[ch]) return SURNAME[ch];
  const code = ch.charCodeAt(0) - 0xac00;
  if (code < 0 || code > 11171) return /[a-z0-9]/i.test(ch) ? ch.toLowerCase() : '';
  const cho = Math.floor(code / 588);
  return cho === 11 ? VOWEL[Math.floor((code % 588) / 28)] : CHO[cho];
}

/** 이름 → 이니셜 3글자까지 (한글은 글자마다, 영문 이름은 낱말 첫 글자) */
export function initialsOf(name: string): string {
  const n = name.trim();
  const parts = /[가-힣]/.test(n) ? [...n.replace(/[^가-힣]/g, '')] : n.split(/\s+/).map((w) => w[0] ?? '');
  return parts.map((ch, i) => letterOf(ch, i === 0)).join('').slice(0, 3);
}

/** 제안 사번 — 이니셜-생일(월일 4자리). 생년월일(YYYY-MM-DD)이 없으면 null(관리자가 직접 넣는다) */
export function suggestEmployeeNo(name: string, birthDate: string | null): string | null {
  const ini = initialsOf(name);
  const m = /^\d{4}-(\d{2})-(\d{2})$/.exec(birthDate ?? '');
  return ini && m ? `${ini}-${m[1]}${m[2]}` : null;
}
