-- 부양가족 · 앱 이전 근로소득 · 중도퇴사 정산 (DB 변경 목록 묶음 41, 2026-12-09 급여-80 · 81 · 82 · 83)
--   1. staff_dependents · staff_dependent_reports : 직원이 가입할 때 넣는 부양가족 · 본인 칸(관계 · 태어난 해 · 장애 · 소득 요건). 이름은 영수증 3쪽용. 주민번호는 넣지 않는다(급여-82: 3쪽 주민번호는 따로 정한다)
--   2. payroll_prior_income      : 앱을 쓰기 전 달(우리 회사) · 종전 근무지의 근로소득 합계 — 연간 집계 · 정산에 더한다
--   3. payroll_year_end_settlements : 중도퇴사(나중에 연말) 정산 결과 — 퇴직급여 건처럼 초안 → 확정 → 거두기 · 새 판
-- 네 표 모두 서버(service_role)만 읽고 쓴다(급여 표 규칙). 지우지 않는다 — 끄기 · 거두기만.
-- 되돌리기: drop table public.payroll_year_end_settlements; drop table public.payroll_prior_income; drop table public.staff_dependent_reports; drop table public.staff_dependents; drop function public.payroll_year_end_lock();

-- 1. 부양가족
create table public.staff_dependents (
  id           uuid primary key default gen_random_uuid(),
  employee_id  uuid not null references public.profiles(id),
  relation     int not null check (relation between 1 and 8),                    -- 국세청 관계 코드: 1 소득자 직계존속 · 2 배우자 직계존속 · 3 배우자 · 4 자녀 · 입양자 · 5 그 밖의 직계비속 · 6 형제자매 · 7 수급자 · 8 위탁아동
  name         text not null check (char_length(btrim(name)) between 1 and 40),
  birth_year   int not null check (birth_year between 1900 and 2100),
  disabled     boolean not null default false,
  low_income   boolean not null default true,                                     -- 연 소득금액 100만 원 이하(근로소득만이면 총급여 500만 원 이하)
  active       boolean not null default true,                                     -- 빠지면 끈다(지우지 않는다)
  created_by   uuid not null references public.profiles(id),
  updated_by   uuid references public.profiles(id),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index on public.staff_dependents (employee_id) where active;
-- 본인 칸: 부녀자 · 한부모 · 장애 · 태어난 해 · 신고한 날 (가족이 없는 직원도 「신고함」을 남긴다)
create table public.staff_dependent_reports (
  employee_id   uuid primary key references public.profiles(id),
  birth_year    int check (birth_year is null or birth_year between 1900 and 2100),
  disabled      boolean not null default false,
  woman_head    boolean not null default false,
  single_parent boolean not null default false,
  reported_on   date not null,
  updated_by    uuid not null references public.profiles(id),
  updated_at    timestamptz not null default now()
);

-- 2. 앱 이전 · 종전 근무지 근로소득 (해마다 한 줄 이상)
create table public.payroll_prior_income (
  id            uuid primary key default gen_random_uuid(),
  employee_id   uuid not null references public.profiles(id),
  year          int not null check (year between 2000 and 2100),
  source        text not null check (source in ('BEFORE_APP', 'PREVIOUS_EMPLOYER')),   -- 우리 회사 앱 이전 달 / 종(전) 근무지
  company_name  text check (company_name is null or char_length(company_name) <= 60),
  biz_no        text check (biz_no is null or biz_no ~ '^[0-9-]{10,12}$'),
  period_from   date not null,
  period_to     date not null check (period_to >= period_from),
  pay           numeric(18,0) not null default 0 check (pay >= 0),        -- 급여
  bonus         numeric(18,0) not null default 0 check (bonus >= 0),      -- 상여
  nontax        numeric(18,0) not null default 0 check (nontax >= 0),     -- 비과세
  pension       numeric(18,0) not null default 0 check (pension >= 0),
  health        numeric(18,0) not null default 0 check (health >= 0),     -- 장기요양 포함
  employment    numeric(18,0) not null default 0 check (employment >= 0),
  income_tax    numeric(18,0) not null default 0,                         -- 그 기간에 뗀(결정) 소득세
  local_tax     numeric(18,0) not null default 0,
  evidence      text check (evidence is null or char_length(evidence) <= 300),   -- 근거(세무사 자료 · 원천징수영수증 등)
  is_test       boolean not null default false,
  active        boolean not null default true,
  created_by    uuid not null references public.profiles(id),
  updated_by    uuid references public.profiles(id),
  created_at    timestamptz not null default now()
);
create index on public.payroll_prior_income (employee_id, year) where active;

-- 3. 중도퇴사 정산
create table public.payroll_year_end_settlements (
  id             uuid primary key default gen_random_uuid(),
  employee_id    uuid not null references public.profiles(id),
  year           int not null check (year between 2000 and 2100),
  kind           text not null check (kind in ('MIDYEAR')),               -- 중도퇴사. 계속근로자 연말정산은 세무사(2028.1 간편화)
  period_from    date not null,
  period_to      date not null check (period_to >= period_from),
  input_snapshot jsonb not null,                                          -- 계산에 쓴 값(급여 · 보험 · 기납부 · 부양가족) + 영수증 칸
  result         jsonb not null,                                          -- 계산 결과 전체
  decided_tax    numeric(18,0) not null,
  decided_local  numeric(18,0) not null,
  diff_tax       numeric(18,0) not null,                                  -- + 더 걷음 · − 돌려줌
  diff_local     numeric(18,0) not null,
  state          text not null default 'DRAFT' check (state in ('DRAFT', 'FINALIZED', 'WITHDRAWN')),
  revision       int not null default 1 check (revision >= 1),
  supersedes_id  uuid references public.payroll_year_end_settlements(id),
  reason         text check (reason is null or char_length(reason) <= 500),
  result_hash    text,
  is_test        boolean not null default false,
  created_by     uuid not null references public.profiles(id),
  created_at     timestamptz not null default now(),
  finalized_by   uuid references public.profiles(id),
  finalized_at   timestamptz
);
create unique index payroll_year_end_once on public.payroll_year_end_settlements (employee_id, year, kind, is_test) where state = 'FINALIZED';
create index on public.payroll_year_end_settlements (employee_id, created_at desc);

alter table public.staff_dependents              enable row level security;
alter table public.staff_dependent_reports       enable row level security;
alter table public.payroll_prior_income          enable row level security;
alter table public.payroll_year_end_settlements  enable row level security;
revoke all on public.staff_dependents, public.staff_dependent_reports, public.payroll_prior_income, public.payroll_year_end_settlements from anon, authenticated;

-- 지우지 않는다. 바꿀 수 있는 칸만 연다
create trigger staff_dependents_guard before update or delete on public.staff_dependents
  for each row execute function public.guard_columns('name', 'birth_year', 'disabled', 'low_income', 'relation', 'active', 'updated_by', 'updated_at');
create trigger staff_dependent_reports_guard before update or delete on public.staff_dependent_reports
  for each row execute function public.guard_columns('birth_year', 'disabled', 'woman_head', 'single_parent', 'reported_on', 'updated_by', 'updated_at');
create trigger payroll_prior_income_guard before update or delete on public.payroll_prior_income
  for each row execute function public.guard_columns('active', 'updated_by');   -- 숫자를 고치려면 끄고 새 줄
create trigger payroll_year_end_settlements_guard before update or delete on public.payroll_year_end_settlements
  for each row execute function public.guard_columns('input_snapshot', 'result', 'decided_tax', 'decided_local', 'diff_tax', 'diff_local', 'state', 'reason', 'result_hash', 'finalized_by', 'finalized_at');

-- 확정한 정산은 바뀌지 않는다 — 거두기(사유)만
create or replace function public.payroll_year_end_lock()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.state in ('FINALIZED', 'WITHDRAWN') and not (old.state = 'FINALIZED' and new.state = 'WITHDRAWN' and new.reason is not null
       and new.result = old.result and new.input_snapshot = old.input_snapshot and new.decided_tax = old.decided_tax and new.diff_tax = old.diff_tax) then
    raise exception 'payroll_year_end_settlements: a finalized settlement cannot change — withdraw it with a reason and create a new revision' using errcode = 'PX002';
  end if;
  return new;
end;
$$;
create trigger payroll_year_end_lock before update on public.payroll_year_end_settlements
  for each row execute function public.payroll_year_end_lock();
