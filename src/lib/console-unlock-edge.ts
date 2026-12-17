// 통합설정 열림 표 확인 — 미들웨어(에지)용. lib/console-pin.ts의 makeUnlock과 같은 서명을 Web Crypto로 다시 계산한다.
// 표: 「직원 id . 끝나는 때(ms) . 서명(base64url)」, 서명 열쇠 = HMAC-SHA256(서명 비밀, 'console-pin-unlock')
const enc = new TextEncoder();

/** 서명 비밀 — 전용 값이 있으면 그것, 없으면 예전처럼 서비스 키 (2026-12-17 보안 점검: 서비스 키를 바꿀 때 잠금이 같이 흔들리지 않게 분리) */
export const consoleSecret = (): string | undefined => process.env.CONSOLE_SIGNING_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY;
const b64url = (buf: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

async function hmac(keyBytes: ArrayBuffer | Uint8Array<ArrayBuffer>, data: string): Promise<ArrayBuffer> {
  const k = await crypto.subtle.importKey('raw', keyBytes, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return crypto.subtle.sign('HMAC', k, enc.encode(data));
}

export async function unlockValidEdge(value: string | undefined, employeeId: string | undefined, pinHash: string | undefined, now = Date.now()): Promise<boolean> {
  const secret = consoleSecret();
  if (!value || !employeeId || !pinHash || !secret) return false;
  const [id, exp, sig, extra] = value.split('.');
  if (id !== employeeId || !exp || !sig || extra !== undefined || !Number.isFinite(Number(exp)) || Number(exp) <= now) return false;
  const key = await hmac(enc.encode(secret), 'console-pin-unlock');
  const want = b64url(await hmac(key, `${id}.${exp}.${pinHash}`));
  if (want.length !== sig.length) return false;
  let diff = 0;
  for (let i = 0; i < want.length; i++) diff |= want.charCodeAt(i) ^ sig.charCodeAt(i);
  return diff === 0;
}
