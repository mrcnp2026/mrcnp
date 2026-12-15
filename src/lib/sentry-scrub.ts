// Sentry로 보내기 직전에 오류 문장을 거른다 (운영-15, 2026-12-15). 오류 문장에는 DB가 돌려준 값(중복된 전화번호 등)이 섞일 수 있다.
// 빼야 할 것 목록이 아니라 남길 것 목록이다(error-log의 safeDetail과 같은 원칙).
const KEEP_TYPES = new Set(['ReferenceError', 'ChunkLoadError']);
const CODE_ONLY = /^[A-Za-z][A-Za-z0-9_.]{0,39}: [A-Za-z0-9]{2,10}$/; // 우리 코드가 던지는 「함수이름: DB코드」
const READ_NULL = /^(Cannot read properties of (undefined|null) \(reading '[A-Za-z0-9_$]{1,40}'\)|[A-Za-z0-9_$.]{1,60} is not (a function|defined|iterable))$/;

export function safeMessage(type: string | undefined, text: string | undefined): string {
  const s = (text ?? '').trim();
  return KEEP_TYPES.has(type ?? '') || CODE_ONLY.test(s) || READ_NULL.test(s) ? s.slice(0, 200) : '(내용 가림)';
}

type Scrubbable = { message?: string; logentry?: unknown; breadcrumbs?: unknown; extra?: unknown; request?: { url?: string; query_string?: unknown }; exception?: { values?: { type?: string; value?: string }[] } };

export function scrubEvent<T extends Scrubbable>(event: T): T {
  if (event.message) event.message = safeMessage(undefined, event.message);
  delete event.logentry;
  delete event.breadcrumbs; // 서버 기록(console) · 누른 단추의 글자가 따라간다
  delete event.extra;
  if (event.request) {
    event.request.url = event.request.url?.split(/[?#]/)[0]; // 검색어 · 초대 열쇠가 주소 뒤에 붙는다
    delete event.request.query_string;
  }
  for (const v of event.exception?.values ?? []) v.value = safeMessage(v.type, v.value);
  return event;
}
