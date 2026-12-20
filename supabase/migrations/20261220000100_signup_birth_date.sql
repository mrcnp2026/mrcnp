-- 20261220000100_signup_birth_date.sql — 이메일 가입 신청에 생년월일 (2026-12-20 의뢰인: 사번 = 이름 이니셜 3글자 + 생일 4자리, 예 lsj-0304)
-- signup_requests.birth_date: 신청할 때 직원이 넣는 생년월일. 승인 칸의 사번을 미리 채우고, 승인하면 staff_details.birth_date로 옮긴다.
-- 앱 서버(관리자 열쇠)만 쓴다. 표의 RLS는 51번 그대로(anon · authenticated 모두 막힘). 예전 신청 줄은 비어 있다(null).
--
-- 되돌리는 방법 (앱 코드를 먼저 예전으로 돌린다):
--   alter table public.signup_requests drop column birth_date;

alter table public.signup_requests
  add column birth_date date check (birth_date is null or (birth_date >= '1900-01-01' and birth_date <= current_date));
