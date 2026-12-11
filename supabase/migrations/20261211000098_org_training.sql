-- 20261211000098_org_training.sql — 조직 · 교육 보강 (결정 개발-70, 2026-12-11 의뢰인 「A·B 다 넣어」 · DB 7개 「승인, 진행」)
-- 설계: ../../설계 — 조직 · 교육 보강 (개발-70, 2026-12-11).md
-- 1) org_groups: 시작일 · 종료일 · 유형
-- 2) org_group_leaders: 부서장 (부서마다 기간이 겹치지 않음)
-- 3) org_revisions: 조직 개편 판 (개편일 · 메모 · 그날 조직 모양 사본) — 기준일로 과거 조직도를 본다
-- 4) staff_details.photo_path + 비공개 저장소 staff-photos (관리자만 올림)
-- 5) training_courses: 교육 방법 · 교육기관 · 교육비 · 수료증 발급 여부
-- 6) training_attendees: 이수시간 · 이수 여부 · 수료증번호 — 서명한 줄도 이 세 칸만은 고칠 수 있다
-- 7) external_trainings: 직원 외부 · 온라인 교육 이력
-- 모두 앱 서버(관리자 열쇠)만 쓴다. 조직 · 부서장은 지금 조직 표처럼 로그인한 사람이 읽을 수 있다.
--
-- 되돌리는 방법 (앱 코드를 먼저 예전으로 돌린다):
--   drop table public.external_trainings; drop table public.org_revisions; drop table public.org_group_leaders;
--   alter table public.org_groups drop column valid_from, drop column valid_to, drop column kind;
--   alter table public.staff_details drop column photo_path; delete from storage.buckets where id = 'staff-photos';
--   alter table public.training_courses drop column method, drop column provider, drop column fee, drop column certificate;
--   alter table public.training_attendees drop column completed_hours, drop column completed, drop column certificate_no;
--   (training_courses_guard · guard_training_attendee는 20261020000069의 정의로 다시 만든다)

-- 1) 부서 날짜 · 유형
alter table public.org_groups
  add column valid_from date,
  add column valid_to date,
  add column kind text check (kind in ('ceo', 'division', 'department', 'team', 'part', 'branch')),
  add constraint org_groups_valid_range check (valid_to is null or valid_from is null or valid_to >= valid_from);

-- 2) 부서장
create table public.org_group_leaders (
  id          uuid primary key default gen_random_uuid(),
  group_id    uuid not null references public.org_groups(id),
  employee_id uuid not null references public.profiles(id),
  valid_from  date not null,
  valid_to    date check (valid_to is null or valid_to >= valid_from),   -- null = 지금도 부서장
  active      boolean not null default true,                            -- 잘못 넣은 줄은 끈다(지우지 않음)
  created_by  uuid references public.profiles(id),
  updated_by  uuid references public.profiles(id),
  created_at  timestamptz not null default now(),
  exclude using gist (group_id with =, daterange(valid_from, valid_to, '[]') with &&) where (active)
);
create index on public.org_group_leaders (employee_id);
alter table public.org_group_leaders enable row level security;
create policy org_group_leaders_select on public.org_group_leaders for select to authenticated using (true);
revoke insert, update, delete, truncate on public.org_group_leaders from anon, authenticated;
revoke all on public.org_group_leaders from anon;
create trigger org_group_leaders_guard before update or delete on public.org_group_leaders
  for each row execute function public.guard_columns('valid_from', 'valid_to', 'active', 'updated_by');
create trigger org_group_leaders_audit after insert or update on public.org_group_leaders
  for each row execute function public.audit_row();

-- 3) 조직 개편 판. snapshot = [{ id, name, parent_id, kind, sort_order, leader: { id, name } | null, headcount }]
create table public.org_revisions (
  id           uuid primary key default gen_random_uuid(),
  effective_on date not null unique,
  memo         text check (memo is null or char_length(memo) <= 200),
  snapshot     jsonb not null check (jsonb_typeof(snapshot) = 'array'),
  created_by   uuid references public.profiles(id),
  updated_by   uuid references public.profiles(id),
  created_at   timestamptz not null default now()
);
alter table public.org_revisions enable row level security;
revoke all on public.org_revisions from anon, authenticated;
-- 사본은 고치지 않는다. 메모만
create trigger org_revisions_guard before update or delete on public.org_revisions
  for each row execute function public.guard_columns('memo', 'updated_by');
create trigger org_revisions_audit after insert or update on public.org_revisions
  for each row execute function public.audit_row();

-- 4) 직원 사진 (개인정보라 staff_details에)
alter table public.staff_details
  add column photo_path text unique check (photo_path is null or char_length(photo_path) <= 300);
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('staff-photos', 'staff-photos', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

-- 5) 교육 과정
alter table public.training_courses
  add column method text check (method in ('classroom', 'online', 'ojt', 'outsourced')),
  add column provider text check (provider is null or char_length(provider) <= 100),
  add column fee integer check (fee is null or fee >= 0),
  add column certificate boolean not null default false;
drop trigger training_courses_guard on public.training_courses;
create trigger training_courses_guard before update or delete on public.training_courses
  for each row execute function public.guard_columns('name', 'law', 'cycle', 'hours', 'targets', 'signature_required', 'needs_check', 'active', 'sort',
    'method', 'provider', 'fee', 'certificate', 'updated_by', 'updated_at');

-- 6) 참석자 이수 정보
alter table public.training_attendees
  add column completed_hours numeric(5,2) check (completed_hours is null or completed_hours >= 0),
  add column completed boolean,                                            -- null = 아직 확인 안 함
  add column certificate_no text check (certificate_no is null or char_length(certificate_no) <= 50);

create or replace function public.guard_training_attendee()
returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' then raise exception using errcode = '42501', message = 'training_attendees: delete not allowed'; end if;
  if new.id is distinct from old.id or new.session_id is distinct from old.session_id or new.employee_id is distinct from old.employee_id or new.created_at is distinct from old.created_at then
    raise exception using errcode = '42501', message = 'training_attendees: identity is immutable';
  end if;
  -- 서명은 고치지 못한다. 이수 정보(이수시간 · 이수 여부 · 수료증번호)는 교육 뒤에 채우므로 예외
  if old.signed_at is not null
     and (to_jsonb(new) - 'completed_hours' - 'completed' - 'certificate_no') is distinct from (to_jsonb(old) - 'completed_hours' - 'completed' - 'certificate_no') then
    raise exception using errcode = '42501', message = 'training_attendees: signed rows are immutable';
  end if;
  if old.removed_at is not null and new.signed_at is not null then
    raise exception using errcode = 'P0001', message = 'removed';
  end if;
  return new;
end $$;
revoke all on function public.guard_training_attendee() from public, anon, authenticated;

-- 7) 외부 · 온라인 교육 이력
create table public.external_trainings (
  id             uuid primary key default gen_random_uuid(),
  employee_id    uuid not null references public.profiles(id),
  kind           text not null check (kind in ('external', 'online', 'license', 'past')),
  title          text not null check (char_length(title) between 1 and 100),
  provider       text check (provider is null or char_length(provider) <= 100),
  start_on       date,
  end_on         date check (end_on is null or start_on is null or end_on >= start_on),
  hours          numeric(5,2) check (hours is null or hours >= 0),
  fee            integer check (fee is null or fee >= 0),
  completed      boolean not null default true,
  certificate_no text check (certificate_no is null or char_length(certificate_no) <= 50),
  file_path      text unique check (file_path is null or char_length(file_path) <= 300),  -- 수료증 사진 · PDF (training-photos 저장소)
  removed_at     timestamptz,
  removed_by     uuid references public.profiles(id),
  is_test        boolean not null default false,
  created_by     uuid references public.profiles(id),
  updated_by     uuid references public.profiles(id),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  check ((removed_at is null) = (removed_by is null))
);
create index on public.external_trainings (employee_id, start_on desc);
alter table public.external_trainings enable row level security;
revoke all on public.external_trainings from anon, authenticated;
create trigger external_trainings_guard before update or delete on public.external_trainings
  for each row execute function public.guard_columns('kind', 'title', 'provider', 'start_on', 'end_on', 'hours', 'fee', 'completed', 'certificate_no', 'file_path',
    'removed_at', 'removed_by', 'updated_by', 'updated_at');
create trigger external_trainings_audit after insert or update on public.external_trainings
  for each row execute function public.audit_row();

-- 수료증 파일은 교육 사진 저장소에 같이 둔다 — PDF도 받도록
update storage.buckets set allowed_mime_types = array['image/jpeg', 'image/png', 'image/heic', 'image/heif', 'application/pdf']
where id = 'training-photos';
