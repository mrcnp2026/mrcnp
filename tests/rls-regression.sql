-- 권한 회귀 검사 (부록 R-12-6) — 마이그레이션을 적용할 때마다 돌린다.
-- 직원·관리자·비로그인 세션과 서버 권한을 흉내 내어 기록 표에 직접 쓰기를 시도하고, 전부 거부되는지 본다.
-- ★ 마지막 줄에서 일부러 오류를 내서 이 안에서 만든 시험 데이터를 전부 되돌린다. DB에 아무것도 남지 않는다.
-- 결과는 오류 메시지 안에 "PASS|번호|설명" / "FAIL|번호|설명" 줄로 담긴다.
do $$
declare
  adm uuid := gen_random_uuid();
  emp uuid := gen_random_uuid();
  pe_emp uuid; n int;
  out text := '';
begin
  insert into auth.users (id, email, aud, role) values
    (adm, 'rls-admin-' || adm || '@test.invalid', 'authenticated', 'authenticated'),
    (emp, 'rls-emp-'   || emp || '@test.invalid', 'authenticated', 'authenticated');
  insert into public.profiles (id, name, role) values (adm, 'RLS-A', 'admin'), (emp, 'RLS-E', 'employee');
  insert into public.punch_events (employee_id, kind, work_date) values (emp, 'in', '2026-10-02') returning id into pe_emp;
  insert into public.punch_events (employee_id, kind, work_date) values (adm, 'in', '2026-10-02');

  -- ── 직원 세션 ──
  perform set_config('request.jwt.claims', json_build_object('sub', emp, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
  begin insert into public.punch_events (employee_id, kind, work_date, is_test, ip_verified) values (emp, 'in', '2026-10-01', false, true); out := out || E'FAIL|01|employee insert punch_events\n';
  exception when others then out := out || E'PASS|01|employee insert punch_events denied\n'; end;
  begin insert into public.punch_corrections (employee_id, work_date, reason, requested_by, correction_type, kind, new_punched_at, status) values (emp, '2026-10-02', 'x', emp, 'add_missing', 'out', now(), 'approved'); out := out || E'FAIL|02|employee insert punch_corrections\n';
  exception when others then out := out || E'PASS|02|employee insert punch_corrections denied\n'; end;
  begin insert into public.overtime_requests (employee_id, work_date, overtime_minutes) values (emp, '2026-10-02', 600); out := out || E'FAIL|03|employee insert overtime_requests\n';
  exception when others then out := out || E'PASS|03|employee insert overtime_requests denied\n'; end;
  select count(*) into n from public.punch_events;
  out := out || case when n = 1 then 'PASS' else 'FAIL' end || '|04|employee sees only own punch_events (' || n || E')\n';
  begin update public.profiles set can_view_payroll = true where id = emp; out := out || E'FAIL|05|employee update own profile\n';
  exception when others then out := out || E'PASS|05|employee update own profile denied\n'; end;

  -- ── 관리자 세션 ──
  perform set_config('request.jwt.claims', json_build_object('sub', adm, 'role', 'authenticated')::text, true);
  -- 표에 다른 직원의 연습 기록이 있을 수 있으므로 이 검사가 만든 두 직원 것만 센다
  select count(*) into n from public.punch_events where employee_id in (adm, emp);
  out := out || case when n = 2 then 'PASS' else 'FAIL' end || '|06|admin sees all punch_events with RLS on (' || n || E')\n';
  begin insert into public.punch_events (employee_id, kind, work_date) values (emp, 'out', '2026-10-02'); out := out || E'FAIL|07|admin insert punch_events\n';
  exception when others then out := out || E'PASS|07|admin insert punch_events denied\n'; end;
  begin insert into public.punch_corrections (employee_id, work_date, reason, requested_by, correction_type, target_id) values (emp, '2026-10-02', 'x', adm, 'void', pe_emp); out := out || E'FAIL|08|admin insert punch_corrections\n';
  exception when others then out := out || E'PASS|08|admin insert punch_corrections denied\n'; end;
  begin insert into public.overtime_requests (employee_id, work_date, overtime_minutes) values (emp, '2026-10-02', 60); out := out || E'FAIL|09|admin insert overtime_requests\n';
  exception when others then out := out || E'PASS|09|admin insert overtime_requests denied\n'; end;
  begin update public.punch_events set punched_at = now() where id = pe_emp; out := out || E'FAIL|10|admin update punch_events\n';
  exception when others then out := out || E'PASS|10|admin update punch_events denied\n'; end;
  begin delete from public.punch_events where id = pe_emp; out := out || E'FAIL|11|admin delete punch_events\n';
  exception when others then out := out || E'PASS|11|admin delete punch_events denied\n'; end;
  begin update public.profiles set can_view_payroll = true where id = adm; out := out || E'FAIL|12|admin self-grant payroll\n';
  exception when others then out := out || E'PASS|12|admin self-grant payroll denied\n'; end;

  -- ── 비로그인 ──
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  perform set_config('role', 'anon', true);
  begin select count(*) into n from public.profiles; out := out || E'FAIL|13|anon select profiles\n';
  exception when others then out := out || E'PASS|13|anon select profiles denied\n'; end;

  -- ── 서버 최고 권한(service_role도 RLS를 건너뛴다)에서도 막혀야 하는 것 ──
  perform set_config('role', 'postgres', true);
  begin update public.punch_events set punched_at = now() where id = pe_emp; out := out || E'FAIL|14|server update punch_events\n';
  exception when others then out := out || E'PASS|14|server update punch_events denied\n'; end;
  begin delete from public.punch_events where id = pe_emp; out := out || E'FAIL|15|server delete punch_events\n';
  exception when others then out := out || E'PASS|15|server delete punch_events denied\n'; end;
  begin insert into public.punch_corrections (employee_id, work_date, reason, requested_by, correction_type, new_punched_at) values (emp, '2026-10-02', 'x', emp, 'add_missing', now()); out := out || E'FAIL|16|add_missing without kind\n';
  exception when others then out := out || E'PASS|16|add_missing without kind denied\n'; end;
  begin insert into public.punch_corrections (employee_id, work_date, reason, requested_by, correction_type, kind) values (emp, '2026-10-02', 'x', emp, 'add_missing', 'out'); out := out || E'FAIL|17|add_missing without time\n';
  exception when others then out := out || E'PASS|17|add_missing without time denied\n'; end;
  insert into public.punch_corrections (employee_id, work_date, reason, requested_by, correction_type, kind, new_punched_at, status, approved_by)
    values (emp, '2026-10-02', 'a', emp, 'add_missing', 'out', '2026-10-02 09:40:00+00', 'approved', adm);
  begin insert into public.punch_corrections (employee_id, work_date, reason, requested_by, correction_type, kind, new_punched_at, status, approved_by)
    values (emp, '2026-10-02', 'b', emp, 'add_missing', 'out', '2026-10-02 10:00:00+00', 'approved', adm); out := out || E'FAIL|18|second approved add_missing same day/kind\n';
  exception when others then out := out || E'PASS|18|second approved add_missing same day/kind denied\n'; end;
  insert into public.overtime_requests (employee_id, work_date, overtime_minutes, night_minutes) values (emp, '2026-10-02', 60, 30);
  begin update public.overtime_requests set approved_minutes = 90 where employee_id = emp; out := out || E'FAIL|19|approved > counted\n';
  exception when others then out := out || E'PASS|19|approved > counted denied\n'; end;
  begin update public.overtime_requests set overtime_minutes = 10 where employee_id = emp; out := out || E'FAIL|20|edit counted overtime (fact)\n';
  exception when others then out := out || E'PASS|20|edit counted overtime (fact) denied\n'; end;
  begin update public.overtime_requests set status = 'approved', approved_minutes = 45, approved_by = adm, decided_at = now() where employee_id = emp; out := out || E'PASS|21|partial approval 45/60 allowed\n';
  exception when others then out := out || 'FAIL|21|partial approval blocked: ' || sqlerrm || E'\n'; end;
  -- 실제 근무규칙이 이미 있으면 그것이 '첫 번째 활성 규칙'이다 (2026-10-02 의뢰인 규칙 입력 후)
  if not exists (select 1 from public.work_rules where active) then
    insert into public.work_rules (name, start_time, end_time, effective_from) values ('r1', '09:00', '18:00', '2026-10-01');
  end if;
  -- 같은 날 시작하는 두 번째 규칙(2026-10-16: 실제 규칙 시작일이 8/1로 바뀌어 날짜를 고정하지 않는다)
  begin insert into public.work_rules (name, start_time, end_time, effective_from) values ('r2', '10:00', '19:00', (select min(effective_from) from public.work_rules where active)); out := out || E'FAIL|22|second active work rule\n';
  exception when others then out := out || E'PASS|22|second active work rule denied\n'; end;
  begin delete from public.profiles where id = emp; out := out || E'FAIL|23|delete profile\n';
  exception when others then out := out || E'PASS|23|delete profile denied\n'; end;
  select count(*) into n from public.punch_events where employee_id in (adm, emp);
  out := out || case when n = 2 then 'PASS' else 'FAIL' end || '|24|punch_events row count unchanged (' || n || E')\n';

  -- ── 게이트 3: 초대·챌린지·패스키 (0004) ──
  insert into public.invites (employee_id, token_hash, expires_at) values (emp, 'rls-hash-' || emp, now() + interval '1 hour');
  insert into public.webauthn_challenges (challenge, purpose, expires_at) values ('rls-ch-' || emp, 'login', now() + interval '5 minutes');
  -- 서버 함수로 등록: 1번째는 되고, 같은 직원의 2번째 활성 패스키는 거부 (4-11)
  begin perform public.register_passkey('rls-hash-' || emp, 'cred-1-' || emp, '\x01'::bytea, 0, null, 'singleDevice', false, 'test');
    out := out || E'PASS|25|first passkey registered via invite\n';
  exception when others then out := out || 'FAIL|25|first passkey: ' || sqlerrm || E'\n'; end;
  begin perform public.register_passkey('rls-hash-' || emp, 'cred-2-' || emp, '\x02'::bytea, 0, null, 'singleDevice', false, 'test');
    out := out || E'FAIL|26|used invite accepted again\n';
  exception when others then out := out || E'PASS|26|used invite rejected\n'; end;
  insert into public.invites (employee_id, token_hash, expires_at) values (emp, 'rls-hash2-' || emp, now() + interval '1 hour');
  begin perform public.register_passkey('rls-hash2-' || emp, 'cred-3-' || emp, '\x03'::bytea, 0, null, 'singleDevice', false, 'test');
    out := out || E'FAIL|27|second active passkey for one employee\n';
  exception when others then out := out || E'PASS|27|second active passkey denied\n'; end;

  perform set_config('request.jwt.claims', json_build_object('sub', emp, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
  begin select count(*) into n from public.invites; out := out || E'FAIL|28|employee reads invites\n';
  exception when others then out := out || E'PASS|28|employee reads invites denied\n'; end;
  begin select count(*) into n from public.webauthn_challenges; out := out || E'FAIL|29|employee reads challenges\n';
  exception when others then out := out || E'PASS|29|employee reads challenges denied\n'; end;
  begin perform public.register_passkey('rls-hash2-' || emp, 'cred-4-' || emp, '\x04'::bytea, 0, null, 'singleDevice', false, 'test');
    out := out || E'FAIL|30|employee calls register_passkey directly\n';
  exception when others then out := out || E'PASS|30|employee calls register_passkey denied\n'; end;
  perform set_config('role', 'postgres', true);

  -- ── 게이트 4: 출퇴근 기록 함수·근무노트 (0005) ── 시각은 2026-11-02(월) KST 기준
  declare r1 record; r2 record; r3 record; r4 record; r5 record; r6 record; v_wd date; v_note text;
  begin
    select * into r1 from public.record_punch(emp, 'in', '2026-11-02 13:00:00+00', 'Asia/Seoul', '203.0.113.5', false, 'web', true, null, 60, 24);
    select * into r2 from public.record_punch(emp, 'in', '2026-11-02 13:00:30+00', 'Asia/Seoul', '203.0.113.5', false, 'web', true, null, 60, 24);
    out := out || case when r2.deduped and r2.event_id = r1.event_id then 'PASS' else 'FAIL' end || E'|31|second tap within 60s returns same record\n';
    select * into r3 from public.record_punch(emp, 'out', '2026-11-02 21:00:00+00', 'Asia/Seoul', null, false, 'web', true, null, 60, 24);
    select work_date into v_wd from public.punch_events where id = r3.event_id;
    out := out || case when v_wd = '2026-11-02' then 'PASS' else 'FAIL' end || '|32|overnight out inherits in work_date (' || v_wd || E')\n';
    select * into r4 from public.record_punch(emp, 'out', '2026-11-04 09:00:00+00', 'Asia/Seoul', null, false, 'web', true, null, 60, 24);
    select work_date, note into v_wd, v_note from public.punch_events where id = r4.event_id;
    out := out || case when v_wd = '2026-11-04' and v_note = '짝 없는 퇴근' then 'PASS' else 'FAIL' end || E'|33|orphan out gets own date + note\n';
    select * into r5 from public.record_punch(emp, 'in', '2026-11-05 00:00:00+00', 'Asia/Seoul', null, false, 'web', true, null, 60, 24);
    select * into r6 from public.record_punch(emp, 'in', '2026-11-05 00:05:00+00', 'Asia/Seoul', null, false, 'web', true, null, 60, 24);
    select note into v_note from public.punch_events where id = r6.event_id;
    out := out || case when not r6.deduped and v_note = '중복 출근' then 'PASS' else 'FAIL' end || E'|34|second in same day recorded with note\n';
    select count(*) into n from public.punch_events where employee_id = emp and is_test;
    out := out || case when n = 6 then 'PASS' else 'FAIL' end || '|35|punches stored as practice (5 + 1 from #01 setup)  (' || n || E')\n';
  end;
  insert into public.work_notes (employee_id, work_date, body) values (emp, '2026-11-02', 'note');
  begin update public.work_notes set body = 'x' where employee_id = emp; out := out || E'FAIL|36|server update work_notes\n';
  exception when others then out := out || E'PASS|36|server update work_notes denied\n'; end;
  begin insert into public.work_notes (employee_id, work_date, body) values (emp, '2026-11-02', repeat('a', 201)); out := out || E'FAIL|37|201-char note\n';
  exception when others then out := out || E'PASS|37|201-char note denied\n'; end;

  perform set_config('request.jwt.claims', json_build_object('sub', emp, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
  begin perform public.record_punch(emp, 'in', now(), 'Asia/Seoul', null, true, 'web', false, null, 60, 24); out := out || E'FAIL|38|employee calls record_punch directly\n';
  exception when others then out := out || E'PASS|38|employee calls record_punch denied\n'; end;
  begin insert into public.work_notes (employee_id, work_date, body) values (emp, '2026-11-02', 'x'); out := out || E'FAIL|39|employee insert work_notes\n';
  exception when others then out := out || E'PASS|39|employee insert work_notes denied\n'; end;
  select count(*) into n from public.work_notes;
  out := out || case when n = 1 then 'PASS' else 'FAIL' end || '|40|employee reads own work_notes (' || n || E')\n';
  perform set_config('role', 'postgres', true);


  -- ── 게이트 7·8: 결정 함수 (0006) ──
  declare v_ot uuid; v_c1 uuid; v_c2 uuid; v_res text; v_res2 text;
  begin
    insert into public.overtime_requests (employee_id, work_date, overtime_minutes, night_minutes) values (emp, '2026-11-09', 90, 0) returning id into v_ot;
    v_res := public.decide_overtime(v_ot, 'approved', 60, null, null, adm, null, 'rid-1');
    v_res2 := public.decide_overtime(v_ot, 'rejected', null, null, null, adm, null, 'rid-2');
    out := out || case when v_res = 'ok' and v_res2 = 'already' then 'PASS' else 'FAIL' end || '|41|second decision on same overtime = already (' || v_res || '/' || v_res2 || E')\n';
    select count(*) into n from public.decision_log where subject_id = v_ot;
    out := out || case when n = 1 then 'PASS' else 'FAIL' end || '|42|one decision_log row with actor (' || n || E')\n';
    update public.overtime_requests set needs_review = true, recomputed_overtime_minutes = 30 where id = v_ot;
    v_res := public.decide_overtime(v_ot, 'approved', 30, null, null, adm, 're-check', 'rid-3');
    out := out || case when v_res = 'ok' then 'PASS' else 'FAIL' end || E'|43|needs_review request can be re-decided\n';
    begin update public.overtime_requests set overtime_minutes = 30 where id = v_ot; out := out || E'FAIL|44|recompute overwrote fact column\n';
    exception when others then out := out || E'PASS|44|fact column still immutable after 0006\n'; end;
    insert into public.punch_corrections (employee_id, work_date, reason, requested_by, correction_type, kind, new_punched_at)
      values (emp, '2026-11-09', 'a', emp, 'add_missing', 'out', '2026-11-09 09:00:00+00') returning id into v_c1;
    insert into public.punch_corrections (employee_id, work_date, reason, requested_by, correction_type, kind, new_punched_at)
      values (emp, '2026-11-09', 'b', emp, 'add_missing', 'out', '2026-11-09 10:00:00+00') returning id into v_c2;
    v_res := public.decide_correction(v_c1, 'approved', adm, null, 'rid-4');
    v_res2 := public.decide_correction(v_c2, 'approved', adm, null, 'rid-5');
    out := out || case when v_res = 'ok' and v_res2 = 'conflict' then 'PASS' else 'FAIL' end || '|45|second add_missing approval = conflict (' || v_res || '/' || v_res2 || E')\n';
    begin update public.decision_log set decision = 'rejected' where subject_id = v_ot; out := out || E'FAIL|46|decision_log updated\n';
    exception when others then out := out || E'PASS|46|decision_log update denied\n'; end;
  end;
  perform set_config('request.jwt.claims', json_build_object('sub', adm, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
  begin perform public.decide_overtime(gen_random_uuid(), 'approved', null, null, null, adm, null, null); out := out || E'FAIL|47|admin session calls decide_overtime directly\n';
  exception when others then out := out || E'PASS|47|admin session calls decide_overtime denied (server API only)\n'; end;
  perform set_config('role', 'postgres', true);

  -- ── 공지 (0008): 직원·관리자 세션은 읽기·쓰기 모두 서버 API만, 공지 삭제·확인 기록 수정은 서버도 불가 ──
  declare v_n uuid;
  begin
    insert into public.notices (title, body, created_by, updated_by) values ('t', 'b', adm, adm) returning id into v_n;
    insert into public.notice_reads (notice_id, employee_id, version, shown_locale) values (v_n, emp, 1, 'ko');
    begin delete from public.notices where id = v_n; out := out || E'FAIL|48|server delete notices\n';
    exception when others then out := out || E'PASS|48|server delete notices denied (archive only)\n'; end;
    begin update public.notice_reads set version = 2 where notice_id = v_n; out := out || E'FAIL|49|server update notice_reads\n';
    exception when others then out := out || E'PASS|49|server update notice_reads denied\n'; end;
    perform set_config('request.jwt.claims', json_build_object('sub', emp, 'role', 'authenticated')::text, true);
    perform set_config('role', 'authenticated', true);
    begin select count(*) into n from public.notices; out := out || E'FAIL|50|employee select notices directly\n';
    exception when others then out := out || E'PASS|50|employee select notices denied (server API only)\n'; end;
    begin insert into public.notice_reads (notice_id, employee_id, version, shown_locale) values (v_n, emp, 9, 'ko'); out := out || E'FAIL|51|employee insert notice_reads\n';
    exception when others then out := out || E'PASS|51|employee insert notice_reads denied\n'; end;
    perform set_config('request.jwt.claims', json_build_object('sub', adm, 'role', 'authenticated')::text, true);
    begin insert into public.notices (title, body, created_by, updated_by) values ('x', 'y', adm, adm); out := out || E'FAIL|52|admin session insert notices\n';
    exception when others then out := out || E'PASS|52|admin session insert notices denied (server API only)\n'; end;
    perform set_config('role', 'postgres', true);
  end;

  -- ── 연차 (0011): 직원이 스스로 승인된 연차를 넣지 못한다 (B-29), 신청 사실 칸 고정, 결정은 서버 함수만 ──
  declare v_l uuid; v_lr text; v_lr2 text;
  begin
    insert into public.leave_requests (employee_id, type_code, start_date, end_date, days, requested_by, work_dates)
      values (emp, 'annual', '2026-11-10', '2026-11-10', 1, emp, array['2026-11-10'::date]) returning id into v_l;
    begin update public.leave_requests set days = 0.5 where id = v_l; out := out || E'FAIL|53|server update leave days\n';
    exception when others then out := out || E'PASS|53|leave request facts immutable\n'; end;
    begin delete from public.leave_requests where id = v_l; out := out || E'FAIL|54|server delete leave_requests\n';
    exception when others then out := out || E'PASS|54|leave_requests delete denied\n'; end;
    v_lr := public.decide_leave(v_l, 'approved', adm, null, 'rid-l1');
    v_lr2 := public.decide_leave(v_l, 'rejected', adm, null, 'rid-l2');
    out := out || case when v_lr = 'ok' and v_lr2 = 'already' then 'PASS' else 'FAIL' end || '|55|leave decided once (' || v_lr || '/' || v_lr2 || E')\n';
    out := out || case when public.decide_leave(v_l, 'cancelled', adm, null, 'rid-l3') = 'ok' then 'PASS' else 'FAIL' end || E'|56|approved leave can be cancelled by admin\n';
    perform set_config('request.jwt.claims', json_build_object('sub', emp, 'role', 'authenticated')::text, true);
    perform set_config('role', 'authenticated', true);
    begin insert into public.leave_requests (employee_id, type_code, start_date, end_date, days, requested_by, status, work_dates) values (emp, 'annual', '2026-11-11', '2026-11-11', 1, emp, 'approved', array['2026-11-11'::date]);
      out := out || E'FAIL|57|employee insert approved leave\n';
    exception when others then out := out || E'PASS|57|employee insert leave_requests denied (B-29)\n'; end;
    begin insert into public.leave_grants (employee_id, period_label, granted_days, basis, effective_from) values (emp, 'x', 99, 'hire_date', '2026-01-01');
      out := out || E'FAIL|58|employee insert leave_grants\n';
    exception when others then out := out || E'PASS|58|employee insert leave_grants denied\n'; end;
    begin perform public.decide_leave(v_l, 'approved', emp, null, null); out := out || E'FAIL|59|employee calls decide_leave\n';
    exception when others then out := out || E'PASS|59|employee calls decide_leave denied\n'; end;
    perform set_config('role', 'postgres', true);
  end;

  -- ── 외근 (0012): 직원이 스스로 승인된 외근을 넣지 못한다, 장소 필수, 결정은 서버 함수만 ──
  declare v_w uuid;
  begin
    begin insert into public.work_requests (employee_id, kind, start_date, end_date, place, requested_by) values (emp, 'outside', '2026-11-12', '2026-11-12', '', emp);
      out := out || E'FAIL|60|empty place accepted\n';
    exception when others then out := out || E'PASS|60|place required\n'; end;
    insert into public.work_requests (employee_id, kind, start_date, end_date, place, requested_by) values (emp, 'outside', '2026-11-12', '2026-11-12', 'client', emp) returning id into v_w;
    begin update public.work_requests set place = 'x' where id = v_w; out := out || E'FAIL|61|work request facts changed\n';
    exception when others then out := out || E'PASS|61|work request facts immutable\n'; end;
    out := out || case when public.decide_work(v_w, 'approved', adm, null, 'rid-w1') = 'ok' and public.decide_work(v_w, 'rejected', adm, null, 'rid-w2') = 'already' then 'PASS' else 'FAIL' end || E'|62|work decided once\n';
    perform set_config('request.jwt.claims', json_build_object('sub', emp, 'role', 'authenticated')::text, true);
    perform set_config('role', 'authenticated', true);
    begin insert into public.work_requests (employee_id, kind, start_date, end_date, place, requested_by, status) values (emp, 'outside', '2026-11-13', '2026-11-13', 'c', emp, 'approved');
      out := out || E'FAIL|63|employee insert approved work request\n';
    exception when others then out := out || E'PASS|63|employee insert work_requests denied\n'; end;
    perform set_config('role', 'postgres', true);
  end;

  -- ── 민감정보 (0039 · 0093, 급여-36): 로그인 세션으로는 읽기 · 쓰기 모두 막힘, 암호문 · 기록은 고치지 못함, 스스로 허락 못 줌 ──
  declare v_s uuid;
  begin
    insert into public.payroll_sensitive_records (employee_id, record_kind, ciphertext, key_version, masked, need_basis, created_by)
      values (emp, 'PASSPORT', repeat('A', 40), 1, 'M******78', 'test', adm) returning id into v_s;
    out := out || E'PASS|64|passport kind accepted
';
    begin update public.payroll_sensitive_records set ciphertext = repeat('B', 40) where id = v_s; out := out || E'FAIL|65|server update sensitive ciphertext
';
    exception when others then out := out || E'PASS|65|sensitive ciphertext immutable
'; end;
    insert into public.payroll_sensitive_access_logs (actor_id, record_id, action, reason) values (adm, v_s, 'VIEW', 'test');
    begin delete from public.payroll_sensitive_access_logs where record_id = v_s; out := out || E'FAIL|66|server delete sensitive access log
';
    exception when others then out := out || E'PASS|66|sensitive access log delete denied
'; end;
    begin insert into public.payroll_sensitive_grants (admin_id, granted_by, reason, expires_at) values (adm, adm, 'self', now() + interval '1 day'); out := out || E'FAIL|67|self grant accepted
';
    exception when others then out := out || E'PASS|67|self grant denied
'; end;
    perform set_config('request.jwt.claims', json_build_object('sub', adm, 'role', 'authenticated')::text, true);
    perform set_config('role', 'authenticated', true);
    begin select count(*) into n from public.payroll_sensitive_records; out := out || E'FAIL|68|admin session select sensitive records
';
    exception when others then out := out || E'PASS|68|admin session select sensitive records denied (server only)
'; end;
    begin select count(*) into n from public.payroll_sensitive_grants; out := out || E'FAIL|69|admin session select sensitive grants
';
    exception when others then out := out || E'PASS|69|admin session select sensitive grants denied
'; end;
    perform set_config('request.jwt.claims', json_build_object('sub', emp, 'role', 'authenticated')::text, true);
    begin select count(*) into n from public.payroll_sensitive_access_logs; out := out || E'FAIL|70|employee select sensitive access logs
';
    exception when others then out := out || E'PASS|70|employee select sensitive access logs denied
'; end;
    perform set_config('role', 'postgres', true);
  end;

  -- ── 다른 직원 기록 읽기 (2026-12-17 보안 점검): 직원 세션은 이 검사가 만든 두 사람 중 본인 줄 1개만 본다 ──
  insert into public.leave_requests (employee_id, type_code, start_date, end_date, days, requested_by, work_dates)
    values (adm, 'annual', '2026-11-20', '2026-11-20', 1, adm, array['2026-11-20'::date]);
  insert into public.work_requests (employee_id, kind, start_date, end_date, place, requested_by) values (adm, 'outside', '2026-11-20', '2026-11-20', 'client', adm);
  insert into public.leave_grants (employee_id, period_label, granted_days, basis, effective_from) values
    (emp, 'rls', 1, 'hire_date', '2026-01-01'), (adm, 'rls', 1, 'hire_date', '2026-01-01');
  perform set_config('request.jwt.claims', json_build_object('sub', emp, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
  select count(*) into n from public.profiles where id in (adm, emp);
  out := out || case when n = 1 then 'PASS' else 'FAIL' end || '|71|employee sees only own profiles (' || n || E')\n';
  select count(*) into n from public.leave_requests where employee_id in (adm, emp);
  out := out || case when n = 1 then 'PASS' else 'FAIL' end || '|72|employee sees only own leave_requests (' || n || E')\n';
  select count(*) into n from public.work_requests where employee_id in (adm, emp);
  out := out || case when n = 1 then 'PASS' else 'FAIL' end || '|73|employee sees only own work_requests (' || n || E')\n';
  select count(*) into n from public.leave_grants where employee_id in (adm, emp);
  out := out || case when n = 1 then 'PASS' else 'FAIL' end || '|74|employee sees only own leave_grants (' || n || E')\n';
  perform set_config('role', 'postgres', true);

  raise exception 'RLS_RESULTS_BEGIN%RLS_RESULTS_END', E'\n' || out;
end $$;
