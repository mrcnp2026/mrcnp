-- 20261219000099_signup_photo_family.sql — 이메일 가입 신청에 사진 · 부양가족 (2026-12-19 의뢰인 「그렇게 진행해」)
-- 1) signup_requests.photo_path: 신청할 때 올린 얼굴 사진(선택). 저장소는 직원 사진과 같은 비공개 staff-photos, 경로는 {신청 id}/… (승인하면 같은 id로 직원이 생긴다)
-- 2) signup_requests.family: 신청할 때 넣은 부양가족(선택) — { self, dependents } 그대로. 승인할 때 staff_dependents로 옮긴다
-- 두 칸 다 앱 서버(관리자 열쇠)만 쓴다. 표의 RLS는 51번 그대로(anon · authenticated 모두 막힘).
--
-- 되돌리는 방법 (앱 코드를 먼저 예전으로 돌린다):
--   alter table public.signup_requests drop column photo_path, drop column family;

alter table public.signup_requests
  add column photo_path text check (photo_path is null or char_length(photo_path) <= 300),
  add column family jsonb check (family is null or jsonb_typeof(family) = 'object');
