-- 20261202000095_location_purge.sql
-- 1년 지난 위치 지우기 (2026-12-02 의뢰인, 결정 운영-3 · 운영-13 ②: 위치 보관 1년 — 처리방침 · 위치기반서비스 약관).
--   위치가 남는 곳: punch_events.geo_lat/geo_lng · punch_requests.lat/lng · work_requests.lat/lng · punch_corrections.lat/lng
--   + 그 행들의 변경 기록(audit_logs.before_data/after_data 안의 같은 칸).
-- ★ 기록 자체는 지우지 않는다 — 위치 칸만 비운다(null). 출퇴근 시각 · 상태 등 다른 칸은 그대로 잠겨 있다 (①-0 4-1).
--   잠금을 푸는 길은 하나뿐: public.purge_old_locations() 안에서만 켜지는 표시(app.location_purge, 이 트랜잭션 한정)가 있고,
--   바뀌는 것이 위치 칸을 비우는 것뿐일 때. 그 밖의 수정 · 삭제는 예전과 똑같이 막힌다.
--   마감된 달(attendance_lock_guard)도 같은 조건에서만 통과한다 — 1년 지난 기록은 거의 다 마감된 달이다.
-- 부르는 곳: /api/cron/location-purge (매일). 기준 = DB 시각으로 지금 - 1년.
-- 백업 파일(5년 보관) 안의 위치는 여기서 지우지 못한다 — 백업은 열지 않고 통째로 보관 기간이 지나면 지운다.
--
-- 되돌리는 방법 (비운 위치는 되돌릴 수 없다):
--   drop function public.purge_old_locations();
--   drop trigger punch_events_no_update on public.punch_events;
--   create trigger punch_events_no_update before update on public.punch_events for each row execute function public.forbid_change();
--   drop trigger audit_logs_no_change on public.audit_logs;
--   create trigger audit_logs_no_change before update or delete on public.audit_logs for each row execute function public.forbid_change();
--   drop function public.punch_events_no_update(), public.audit_logs_guard(), public.location_purge_only(jsonb, jsonb),
--     public.strip_location(jsonb), public.has_location(jsonb);
--   guard_columns · attendance_lock_guard는 0002 · 0034의 본문으로 다시 만든다.

-- 위치 칸 이름 — 네 표의 칸을 한 목록으로 (다른 표의 lat/lng(사무실 · 장소 좌표)는 purge 함수가 건드리지 않는다)
create or replace function public.strip_location(j jsonb)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select case when j is null then null
    else j || coalesce((select jsonb_object_agg(k, 'null'::jsonb) from unnest(array['lat', 'lng', 'geo_lat', 'geo_lng']) k where j ? k), '{}'::jsonb)
  end;
$$;

create or replace function public.has_location(j jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select j is not null and (j ->> 'lat' is not null or j ->> 'lng' is not null or j ->> 'geo_lat' is not null or j ->> 'geo_lng' is not null);
$$;

-- 이번 수정이 "purge 중 + 위치 칸을 비우는 것뿐"인가
create or replace function public.location_purge_only(o jsonb, n jsonb)
returns boolean
language sql
stable
set search_path = ''
as $$
  select coalesce(current_setting('app.location_purge', true), '') = 'on'
     and n = public.strip_location(n)
     and public.strip_location(o) = n;
$$;

-- 세 도우미는 자료를 읽지 않는 계산뿐이라 실행 권한을 막지 않는다 — guard_columns를 쓰는 다른 표의 수정 길이 이 함수를 부른다

-- punch_events: 여전히 수정 금지. 단 purge 중 위치 칸 비우기만 통과
create or replace function public.punch_events_no_update()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if public.location_purge_only(to_jsonb(old), to_jsonb(new)) then
    return new;
  end if;
  raise exception '%: % is not allowed — records are append-only (4-1). Use a correction record.', tg_table_name, tg_op
    using errcode = '42501';
end;
$$;
revoke all on function public.punch_events_no_update() from public, anon, authenticated;
drop trigger punch_events_no_update on public.punch_events;
create trigger punch_events_no_update before update on public.punch_events
  for each row execute function public.punch_events_no_update();

-- guard_columns (요청 · 정정 표 공통): 0002 본문 + purge 중 위치 칸 비우기 통과
create or replace function public.guard_columns()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  allowed text[] := coalesce(tg_argv, '{}'::text[]);
begin
  if tg_op = 'DELETE' then
    raise exception '%: DELETE is not allowed (4-1). Use active=false / revoked_at / a new record.', tg_table_name
      using errcode = '42501';
  end if;
  if public.location_purge_only(to_jsonb(old), to_jsonb(new)) then
    return new;
  end if;
  if (to_jsonb(new) - allowed) is distinct from (to_jsonb(old) - allowed) then
    raise exception '%: only % may change', tg_table_name, allowed
      using errcode = '42501';
  end if;
  return new;
end;
$$;

-- 마감 잠금: 0034 본문 + purge 중 위치 칸 비우기 통과 (기간 · 시각은 바뀌지 않으므로 마감한 숫자에 영향 없음)
create or replace function public.attendance_lock_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  j      jsonb;
  d_from date;
  d_to   date;
begin
  if tg_op = 'UPDATE' and public.location_purge_only(to_jsonb(old), to_jsonb(new)) then
    return new;
  end if;
  foreach j in array (case when tg_op = 'INSERT' then array[to_jsonb(new)] else array[to_jsonb(old), to_jsonb(new)] end)
  loop
    d_from := (j ->> tg_argv[0])::date;
    d_to   := (j ->> tg_argv[1])::date;
    if d_from is null or d_to is null then
      continue;
    end if;
    if exists (
      select 1 from public.attendance_closes c
      where c.employee_id = (j ->> 'employee_id')::uuid
        and c.state = 'CLOSED'
        and c.is_test = coalesce((j ->> 'is_test')::boolean, false)
        and c.period_from <= d_to
        and c.period_to > d_from
    ) then
      raise exception 'attendance period is closed: % (% ~ %)', tg_table_name, d_from, d_to using errcode = 'AC001';
    end if;
  end loop;
  return new;
end;
$$;

-- 변경 기록: 여전히 수정 · 삭제 금지. 단 purge 중 before/after 안의 위치 칸 비우기만 통과
create or replace function public.audit_logs_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE'
     and coalesce(current_setting('app.location_purge', true), '') = 'on'
     and new.before_data is not distinct from public.strip_location(old.before_data)
     and new.after_data is not distinct from public.strip_location(old.after_data)
     and (to_jsonb(new) - array['before_data', 'after_data']) = (to_jsonb(old) - array['before_data', 'after_data']) then
    return new;
  end if;
  raise exception '%: % is not allowed — records are append-only (4-1).', tg_table_name, tg_op
    using errcode = '42501';
end;
$$;
revoke all on function public.audit_logs_guard() from public, anon, authenticated;
drop trigger audit_logs_no_change on public.audit_logs;
create trigger audit_logs_no_change before update or delete on public.audit_logs
  for each row execute function public.audit_logs_guard();

-- 지우기: 지금으로부터 1년보다 오래된 행의 위치를 비운다 (기준을 밖에서 받지 않는다 — 더 짧게 지우는 실수를 막는다). 원본을 먼저 비운다 — 그때 생기는 변경 기록(before_data에 옛 위치)도 아래에서 함께 비운다
create or replace function public.purge_old_locations()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  p_before timestamptz := now() - interval '1 year';
  n_events int; n_punch int; n_work int; n_corr int; n_audit int;
begin
  perform set_config('app.location_purge', 'on', true);

  update public.punch_events set geo_lat = null, geo_lng = null
   where punched_at < p_before and (geo_lat is not null or geo_lng is not null);
  get diagnostics n_events = row_count;
  update public.punch_requests set lat = null, lng = null
   where created_at < p_before and (lat is not null or lng is not null);
  get diagnostics n_punch = row_count;
  update public.work_requests set lat = null, lng = null
   where created_at < p_before and (lat is not null or lng is not null);
  get diagnostics n_work = row_count;
  update public.punch_corrections set lat = null, lng = null
   where created_at < p_before and (lat is not null or lng is not null);
  get diagnostics n_corr = row_count;

  -- 변경 기록은 기록이 생긴 날이 아니라 원본 행의 날짜로 고른다 (1년 안에 결정된 옛 요청의 기록도 옛 위치를 들고 있다)
  update public.audit_logs a
     set before_data = public.strip_location(a.before_data), after_data = public.strip_location(a.after_data)
   where (public.has_location(a.before_data) or public.has_location(a.after_data))
     and (a.target_table, a.target_id) in (
       select 'punch_events', id::text from public.punch_events where punched_at < p_before
       union all select 'punch_requests', id::text from public.punch_requests where created_at < p_before
       union all select 'work_requests', id::text from public.work_requests where created_at < p_before
       union all select 'punch_corrections', id::text from public.punch_corrections where created_at < p_before
     );
  get diagnostics n_audit = row_count;

  perform set_config('app.location_purge', 'off', true);
  return jsonb_build_object('punch_events', n_events, 'punch_requests', n_punch, 'work_requests', n_work, 'punch_corrections', n_corr, 'audit_logs', n_audit);
end;
$$;
revoke all on function public.purge_old_locations() from public, anon, authenticated;
grant execute on function public.purge_old_locations() to service_role;
