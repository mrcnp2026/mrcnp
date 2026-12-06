-- 20261206000096_team_division.sql
-- 네 등급과 단계 승인 (결정 사항 권한-14, 2026-12-06 의뢰인 — 권한-13을 바꿈).
--   등급: 일반직원 · 팀장 · 사업부장 · 최고관리자. 팀장 · 사업부장은 지금의 지점관리자(role = 'manager')를 둘로 나눈 것 —
--   맡은 지점(staff_manager_scopes) · 보는 범위는 그대로 쓰고, 「관리 등급」 칸으로 승인 순서만 가른다.
--   승인: 팀장 1차(step 1) → 사업부장 2차(step 2) → 최고관리자 최종. 맡은 사람이 없는 단계는 건너뛴다.
-- 1) profiles.manager_level: 'team' | 'division' (팀장 · 사업부장이 아니면 비워 둔다). 지금 지점관리자 = 사업부장
-- 2) first_approvals.step: 1 = 팀장 확인, 2 = 사업부장 확인. 같은 요청에 단계마다 한 번씩 남는다. 지금까지 남은 것은 1
-- 3) role_request_scopes.manager_level: 다른 관리자 확인을 기다리는 등급 변경에 팀장 · 사업부장을 같이 남긴다
-- 기록은 지우거나 고치지 않는다. 칸만 더한다 (first_approvals는 지금처럼 덧붙이기만).
--
-- 되돌리는 방법 (앱 코드를 먼저 예전으로 돌린다):
--   drop index public.first_approvals_one;
--   (같은 요청에 2단계 기록이 생긴 뒤라면 그 행이 남아 아래 고유 조건이 실패한다 — 그때는 되돌리지 않는다)
--   create unique index first_approvals_one on public.first_approvals (subject_table, subject_id);
--   alter table public.first_approvals drop column step;
--   alter table public.profiles drop column manager_level;
--   alter table public.role_request_scopes drop column manager_level;

alter table public.profiles add column manager_level text check (manager_level in ('team', 'division'));
update public.profiles set manager_level = 'division' where role = 'manager';

-- 덧붙이기만 하는 표라 forbid_change 트리거가 있다 — 칸 추가(기본값 1)는 행을 고치지 않는다
alter table public.first_approvals add column step smallint not null default 1 check (step in (1, 2));
drop index public.first_approvals_one;
create unique index first_approvals_one on public.first_approvals (subject_table, subject_id, step);

alter table public.role_request_scopes add column manager_level text check (manager_level in ('team', 'division'));
