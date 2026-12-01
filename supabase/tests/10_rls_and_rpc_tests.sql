-- CivicSense database tests: RLS, privilege escalation, lifecycle RPCs, storage, notifications.
-- Each check raises on failure (ON_ERROR_STOP=1 aborts the run).
\set QUIET on
\pset tuples_only on

create or replace function pg_temp.expect_error(p_sql text, p_label text) returns void language plpgsql as $$
begin
  begin
    execute p_sql;
  exception when others then
    raise notice 'ok (rejected): % -> %', p_label, sqlerrm;
    return;
  end;
  raise exception 'EXPECTED FAILURE BUT SUCCEEDED: %', p_label;
end $$;
grant execute on function pg_temp.expect_error(text, text) to public;

-- ------------------------------------------------------------------
-- Fixtures (as postgres)
-- ------------------------------------------------------------------
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-00000000000a', 'alice@example.test', '{"display_name":"Alice Rao"}'),
  ('00000000-0000-0000-0000-00000000000b', 'bob@example.test', '{"display_name":"Bob"}'),
  ('00000000-0000-0000-0000-00000000000c', 'olga@example.test', '{"display_name":"Officer Olga"}'),
  ('00000000-0000-0000-0000-00000000000d', 'adam@example.test', '{"display_name":"Admin Adam"}'),
  ('00000000-0000-0000-0000-00000000000e', 'eve@example.test', '{"display_name":"Eve (other city officer)"}');

do $$ begin
  assert (select count(*) from public.profiles) = 5, 'profiles auto-created';
  assert (select count(*) from public.notification_preferences) = 5, 'prefs auto-created';
  assert (select username from public.profiles where id = '00000000-0000-0000-0000-00000000000a') = 'alice', 'username derived';
end $$;

update public.profiles set role = 'authority', authority_id = (select id from public.authorities where slug = 'mcgm')
 where id = '00000000-0000-0000-0000-00000000000c';
update public.profiles set role = 'authority', authority_id = (select id from public.authorities where slug = 'gcc')
 where id = '00000000-0000-0000-0000-00000000000e';
update public.profiles set role = 'admin' where id = '00000000-0000-0000-0000-00000000000d';

-- Reports are created by the server with the service role
set role service_role;
select set_config('request.jwt.claims', '{"role":"service_role"}', false);
insert into public.reports (id, reporter_id, title, description, category_slug, severity, latitude, longitude, address, city, state, authority_id)
values
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a',
   'Deep pothole outside Andheri station', 'A deep pothole near the east exit is causing two-wheelers to swerve into traffic.',
   'pothole', 'high', 19.1197, 72.8468, 'Andheri East', 'Mumbai', 'Maharashtra', (select id from public.authorities where slug = 'mcgm')),
  ('10000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-00000000000b',
   'Garbage not collected for a week', 'The community bin at the corner has overflowed for seven days and smells badly.',
   'waste', 'medium', 19.1201, 72.8471, 'Andheri East', 'Mumbai', 'Maharashtra', (select id from public.authorities where slug = 'mcgm'));
update public.reports set is_anonymous = true where id = '10000000-0000-0000-0000-000000000002';
insert into storage.objects (bucket_id, name, owner, metadata) values
  ('report-media', 'evidence/00000000-0000-0000-0000-00000000000a/a1.jpg', '00000000-0000-0000-0000-00000000000a', '{"mimetype":"image/jpeg","size":12345}');
insert into public.report_images (report_id, uploader_id, storage_path, mime_type, size_bytes, blur_data_url)
values ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a',
        'evidence/00000000-0000-0000-0000-00000000000a/a1.jpg', 'image/jpeg', 12345, 'data:image/jpeg;base64,AAAA');
insert into public.report_authority_submissions (id, report_id, authority_id, method, state, official_url)
values ('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001',
        (select id from public.authorities where slug = 'mcgm'), 'web_portal', 'awaiting_user_submission', 'https://portal.mcgm.gov.in/');
do $$ begin
  assert (select image_count from public.reports where id = '10000000-0000-0000-0000-000000000001') = 1, 'image counter';
  assert (select public_code from public.reports where id = '10000000-0000-0000-0000-000000000001') ~ '^CS-[0-9]{2}-[0-9]{6}$', 'public code format';
  assert (select count(*) from public.notifications where user_id = '00000000-0000-0000-0000-00000000000a' and type = 'submission_update') = 1, 'submission notification';
end $$;
reset role;

-- ------------------------------------------------------------------
-- Anonymous visitor
-- ------------------------------------------------------------------
set role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', false);
do $$ begin
  assert (select count(*) from public.reports) = 2, 'anon sees visible reports';
  assert (select count(*) from public.get_feed()) = 2, 'feed returns reports';
  assert (select reporter_name from public.get_feed() where id = '10000000-0000-0000-0000-000000000002') is null, 'anonymous reporter hidden in feed';
  assert (select reporter_public_id from public.reports where id = '10000000-0000-0000-0000-000000000002') is null, 'anonymous public id null';
  assert (select reporter_name from public.get_feed() where id = '10000000-0000-0000-0000-000000000001') = 'Alice Rao', 'named reporter shown';
  assert (select count(*) from public.get_feed('nearby', null, null, 19.12, 72.847, 1)) = 2, 'nearby works';
  assert (select count(*) from public.get_feed('nearby', null, null, 28.6, 77.2, 5)) = 0, 'nearby excludes far';
  assert (select count(*) from public.get_feed('latest', null, null, null, null, 5, 'pothole')) = 1, 'search works';
  assert (select count(*) from public.notifications) = 0, 'anon sees no notifications';
end $$;
select pg_temp.expect_error($q$select reporter_id from public.reports$q$, 'anon reads reporter_id');
select pg_temp.expect_error($q$insert into public.comments(report_id, author_id, body) values ('10000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-00000000000a','hi')$q$, 'anon comments');
reset role;

-- ------------------------------------------------------------------
-- Citizen: Bob
-- ------------------------------------------------------------------
set role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000b","role":"authenticated"}', false);
select pg_temp.expect_error($q$select reporter_id from public.reports$q$, 'citizen reads reporter_id');
select pg_temp.expect_error($q$insert into public.reports (reporter_id, title, description, category_slug, latitude, longitude) values ('00000000-0000-0000-0000-00000000000b','Direct insert attempt','Trying to bypass the API validation layer.','other',19,72.8)$q$, 'direct report insert');
select pg_temp.expect_error($q$update public.reports set status = 'resolved' where id = '10000000-0000-0000-0000-000000000001'$q$, 'citizen sets status');
select pg_temp.expect_error($q$update public.profiles set role = 'admin' where id = '00000000-0000-0000-0000-00000000000b'$q$, 'self role escalation');
select pg_temp.expect_error($q$update public.profiles set authority_id = (select id from public.authorities limit 1) where id = '00000000-0000-0000-0000-00000000000b'$q$, 'self authority escalation');
select pg_temp.expect_error($q$select public.change_report_status('10000000-0000-0000-0000-000000000001', 'acknowledged', 'x')$q$, 'citizen status RPC');
select pg_temp.expect_error($q$select public.admin_set_user_role('00000000-0000-0000-0000-00000000000b', 'admin')$q$, 'citizen admin RPC');
select pg_temp.expect_error($q$select public.moderate_content('report', '10000000-0000-0000-0000-000000000001', 'hidden')$q$, 'citizen moderation');
select pg_temp.expect_error($q$insert into public.report_supports(report_id, user_id) values ('10000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-00000000000a')$q$, 'support as someone else');
select pg_temp.expect_error($q$select public.record_external_submission('20000000-0000-0000-0000-000000000001', 'reference', 'MCGM-123')$q$, 'record reference on others report');
select pg_temp.expect_error($q$insert into storage.objects(bucket_id, name) values ('report-media', 'evidence/00000000-0000-0000-0000-00000000000a/evil.jpg')$q$, 'upload into another user folder');
select pg_temp.expect_error($q$insert into public.notifications(user_id, type, title) values ('00000000-0000-0000-0000-00000000000b','comment','fake')$q$, 'fake notification');
select pg_temp.expect_error($q$insert into public.report_ai_analyses(task, provider, status) values ('intake','x','success')$q$, 'fake AI record');

update public.reports set title = 'Hijacked title by someone else' where id = '10000000-0000-0000-0000-000000000001';
insert into public.report_supports(report_id, user_id) values ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000b');
insert into public.report_follows(report_id, user_id) values ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000b');
insert into public.saved_reports(report_id, user_id) values ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000b');
insert into public.comments(report_id, author_id, body, is_official) values ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000b', 'Same here, nearly fell yesterday.', true);
insert into storage.objects(bucket_id, name, owner) values ('report-media', 'evidence/00000000-0000-0000-0000-00000000000b/b1.jpg', '00000000-0000-0000-0000-00000000000b');
insert into public.content_flags(reporter_id, target_type, target_id, reason) values ('00000000-0000-0000-0000-00000000000b', 'report', '10000000-0000-0000-0000-000000000001', 'duplicate');
do $$ begin
  assert (select count(*) from public.get_my_reports()) = 1, 'bob sees only his report in my reports (incl. anonymous)';
  assert (select support_count from public.reports where id = '10000000-0000-0000-0000-000000000001') = 1, 'support counter';
  assert (select comment_count from public.reports where id = '10000000-0000-0000-0000-000000000001') = 1, 'comment counter';
  assert (select is_official from public.comments limit 1) = false, 'citizen cannot self-mark official';
  assert (select has_supported and has_saved and is_following from public.get_feed() where id = '10000000-0000-0000-0000-000000000001'), 'feed per-user flags';
  assert (select count(*) from public.get_feed('following')) = 1, 'following tab';
  assert (select count(*) from public.notifications) = 0, 'bob cannot see alice notifications';
  assert (select count(*) from storage.objects where name like 'evidence/00000000-0000-0000-0000-00000000000a/%') = 1, 'visible report evidence readable';
end $$;
reset role;
do $$ begin
  assert (select title from public.reports where id = '10000000-0000-0000-0000-000000000001') = 'Deep pothole outside Andheri station', 'non-owner update had no effect';
  assert (select count(*) from public.notifications where user_id = '00000000-0000-0000-0000-00000000000a' and type = 'support_milestone') = 1, 'support milestone notification';
  assert (select count(*) from public.notifications where user_id = '00000000-0000-0000-0000-00000000000a' and type = 'comment') = 1, 'comment notification';
end $$;

-- ------------------------------------------------------------------
-- Reporter: Alice
-- ------------------------------------------------------------------
set role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}', false);
update public.reports set title = 'Deep pothole outside Andheri station east exit' where id = '10000000-0000-0000-0000-000000000001';
do $$ begin
  assert (select title from public.reports where id = '10000000-0000-0000-0000-000000000001') like '%east exit', 'owner can edit text';
  assert (select count(*) from public.notifications) = 3, 'alice sees her notifications';
  assert public.mark_notifications_read() = 3, 'mark all read';
  assert (select count(*) from public.notifications where read_at is null) = 0, 'all read';
  assert (select count(*) from public.get_my_reports()) = 1, 'alice my reports';
end $$;
select pg_temp.expect_error($q$update public.notifications set title = 'x'$q$, 'edit notification');
select public.record_external_submission('20000000-0000-0000-0000-000000000001', 'opened');
select public.record_external_submission('20000000-0000-0000-0000-000000000001', 'reference', 'MCGM/2026/00123');
select pg_temp.expect_error($q$select public.record_external_submission('20000000-0000-0000-0000-000000000001', 'reference', '<script>')$q$, 'malformed reference');
do $$ begin
  assert (select state from public.report_authority_submissions where id = '20000000-0000-0000-0000-000000000001') = 'manual_verification_required', 'user reference stays unverified';
end $$;
reset role;

-- ------------------------------------------------------------------
-- Officer of another city cannot act on Mumbai reports
-- ------------------------------------------------------------------
set role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000e","role":"authenticated"}', false);
select pg_temp.expect_error($q$select public.change_report_status('10000000-0000-0000-0000-000000000001', 'acknowledged', 'x')$q$, 'wrong-jurisdiction officer');
select pg_temp.expect_error($q$select public.confirm_external_submission('20000000-0000-0000-0000-000000000001', true)$q$, 'wrong-jurisdiction confirm');
reset role;

-- ------------------------------------------------------------------
-- Mumbai officer: Olga
-- ------------------------------------------------------------------
set role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000c","role":"authenticated"}', false);
select public.confirm_external_submission('20000000-0000-0000-0000-000000000001', true);
select public.change_report_status('10000000-0000-0000-0000-000000000001', 'acknowledged', 'Forwarded to K/East ward roads team');
select pg_temp.expect_error($q$select public.change_report_status('10000000-0000-0000-0000-000000000001', 'verified', 'x')$q$, 'invalid transition');
select pg_temp.expect_error($q$select public.change_report_status('10000000-0000-0000-0000-000000000001', 'needs_info', '')$q$, 'needs_info without note');
select public.change_report_status('10000000-0000-0000-0000-000000000001', 'needs_info', 'Please share the nearest shop name');
insert into public.comments(report_id, author_id, body) values ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000c', 'Our team will inspect tomorrow.');
do $$ begin
  assert (select state from public.report_authority_submissions where id = '20000000-0000-0000-0000-000000000001') = 'confirmed', 'officer confirmed reference';
  assert (select bool_or(is_official) from public.comments) = true, 'officer comment marked official';
  assert (select count(*) from public.report_status_history where report_id = '10000000-0000-0000-0000-000000000001') = 2, 'history written';
end $$;
reset role;

set role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}', false);
select public.respond_to_info_request('10000000-0000-0000-0000-000000000001', 'It is right in front of Sai Medical store.');
do $$ begin
  assert (select status from public.reports where id = '10000000-0000-0000-0000-000000000001') = 'in_review', 'info response moves to review';
  assert (select count(*) from public.notifications where type = 'info_requested') = 1, 'info request notification';
end $$;
select pg_temp.expect_error($q$select public.verify_resolution('10000000-0000-0000-0000-000000000001', 'confirmed')$q$, 'verify unresolved report');
reset role;

set role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000c","role":"authenticated"}', false);
select public.change_report_status('10000000-0000-0000-0000-000000000001', 'in_progress', 'Crew deployed');
select pg_temp.expect_error($q$select public.change_report_status('10000000-0000-0000-0000-000000000001', 'resolved', null, array['resolution/10000000-0000-0000-0000-000000000001/missing.jpg'])$q$, 'resolution evidence must exist');
select pg_temp.expect_error($q$insert into storage.objects(bucket_id, name) values ('report-media', 'resolution/10000000-0000-0000-0000-000000000002x/r.jpg')$q$, 'malformed resolution path');
insert into storage.objects(bucket_id, name, metadata) values ('report-media', 'resolution/10000000-0000-0000-0000-000000000001/after.jpg', '{"mimetype":"image/jpeg","size":2000}');
select public.change_report_status('10000000-0000-0000-0000-000000000001', 'resolved', 'Pothole patched with hot mix', array['resolution/10000000-0000-0000-0000-000000000001/after.jpg']);
reset role;

set role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000b","role":"authenticated"}', false);
select public.verify_resolution('10000000-0000-0000-0000-000000000001', 'confirmed', 'Looks fixed');
do $$ begin
  assert (select status from public.reports where id = '10000000-0000-0000-0000-000000000001') = 'resolved', 'non-reporter verification does not change status';
  assert (select verify_confirm_count from public.reports where id = '10000000-0000-0000-0000-000000000001') = 1, 'confirm count';
  assert (select count(*) from public.report_images where kind = 'resolution') = 1, 'resolution evidence visible publicly';
end $$;
reset role;

set role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}', false);
select public.verify_resolution('10000000-0000-0000-0000-000000000001', 'confirmed');
do $$ begin
  assert (select status from public.reports where id = '10000000-0000-0000-0000-000000000001') = 'verified', 'reporter confirmation verifies';
  assert (select verified_at is not null and resolved_at is not null from public.reports where id = '10000000-0000-0000-0000-000000000001'), 'timestamps set';
end $$;
select pg_temp.expect_error($q$delete from public.reports where id = '10000000-0000-0000-0000-000000000001'$q$, 'delete after authority acted');
reset role;

do $$ begin
  assert (select count(*) from public.notifications where user_id = '00000000-0000-0000-0000-00000000000b' and type = 'status_changed') >= 3, 'follower notified of status changes';
  assert (select count(*) from public.audit_logs where action = 'report.status_changed') >= 5, 'audit trail';
end $$;

-- ------------------------------------------------------------------
-- Moderation and admin
-- ------------------------------------------------------------------
set role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000d","role":"authenticated"}', false);
select public.moderate_content('report', '10000000-0000-0000-0000-000000000002', 'hidden', 'test');
select public.admin_set_user_role('00000000-0000-0000-0000-00000000000b', 'moderator');
select pg_temp.expect_error($q$select public.admin_set_user_role('00000000-0000-0000-0000-00000000000d', 'citizen')$q$, 'admin self-demotion');
do $$ begin
  assert (select count(*) from public.audit_logs) > 0, 'admin reads audit log';
  assert (select count(*) from public.content_flags) = 1, 'admin sees flags';
end $$;
reset role;

set role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', false);
do $$ begin
  assert (select count(*) from public.reports) = 1, 'hidden report not public';
  assert (select count(*) from public.audit_logs) = 0, 'anon cannot read audit';
  assert (select count(*) from public.get_category_counts()) = 1, 'category counts';
  assert (select count(*) from public.get_map_reports(18, 72, 20, 74, 12)) >= 1, 'map clusters';
  assert (select count(*) from public.get_map_reports(18, 72, 20, 74, 16)) = 1, 'map points';
  assert (select count(*) from public.find_duplicate_candidates(19.1198, 72.8469, 'pothole', 'pothole near andheri station')) = 1, 'recently fixed report surfaces as possible recurrence';
  assert (select total_reports from public.get_platform_stats()) = 1, 'stats';
end $$;
reset role;

set role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000b","role":"authenticated"}', false);
do $$ begin
  -- Bob is now a moderator, and still the reporter of the hidden report
  assert (select count(*) from public.reports) = 2, 'moderator sees hidden';
end $$;
reset role;

-- ------------------------------------------------------------------
-- Rate limit: comments
-- ------------------------------------------------------------------
set role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}', false);
do $$
declare i int;
begin
  for i in 1..15 loop
    insert into public.comments(report_id, author_id, body) values ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 'comment ' || i);
  end loop;
end $$;
select pg_temp.expect_error($q$insert into public.comments(report_id, author_id, body) values ('10000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-00000000000a','one too many')$q$, 'comment rate limit');
reset role;

do $$ begin
  assert public.is_valid_status_transition('submitted', 'acknowledged');
  assert not public.is_valid_status_transition('closed', 'resolved');
  assert not public.is_valid_status_transition('submitted', 'verified');
end $$;

\echo 'database tests finished'

-- Hardening: anon cannot call action RPCs or my reports
set role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', false);
select pg_temp.expect_error($q$select * from public.get_my_reports()$q$, 'anon my reports');
select pg_temp.expect_error($q$select public.mark_notifications_read()$q$, 'anon mark read');
reset role;
\echo 'hardening tests finished'

-- Citizen-side tracking (migration 5)
set role service_role;
select set_config('request.jwt.claims', '{"role":"service_role"}', false);
insert into public.reports (id, reporter_id, title, description, category_slug, severity, latitude, longitude, city, state)
values ('10000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-00000000000a', 'Streetlight off near park gate',
        'The streetlight at the park gate has been off for ten days, the lane is dark.', 'streetlight', 'medium', 19.2, 72.85, 'Mumbai', 'Maharashtra');
reset role;
set role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000e","role":"authenticated"}', false);
select pg_temp.expect_error($q$select public.reporter_status_update('10000000-0000-0000-0000-000000000003', 'in_progress', 'not my report')$q$, 'non-owner reporter update');
reset role;
set role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}', false);
select pg_temp.expect_error($q$select public.reporter_status_update('10000000-0000-0000-0000-000000000003', 'verified', 'trying to self-verify')$q$, 'reporter sets verified directly');
select pg_temp.expect_error($q$select public.reporter_status_update('10000000-0000-0000-0000-000000000003', 'in_progress', '')$q$, 'reporter update without note');
select public.reporter_status_update('10000000-0000-0000-0000-000000000003', 'in_progress', 'Helpline said a lineman is assigned');
do $$ begin
  assert (select status from public.reports where id = '10000000-0000-0000-0000-000000000003') = 'in_progress', 'reporter update applied';
  assert (select actor_role from public.report_status_history where report_id = '10000000-0000-0000-0000-000000000003' order by created_at desc limit 1) = 'citizen', 'recorded as citizen action';
  assert (select note from public.report_status_history where report_id = '10000000-0000-0000-0000-000000000003' order by created_at desc limit 1) like 'Reported by the reporter from the official channel:%', 'labelled as reporter-reported';
end $$;
insert into storage.objects(bucket_id, name, metadata) values ('report-media', 'resolution/10000000-0000-0000-0000-000000000003/after.jpg', '{"mimetype":"image/jpeg","size":900}');
select public.reporter_status_update('10000000-0000-0000-0000-000000000003', 'resolved', 'Light repaired, photo attached', array['resolution/10000000-0000-0000-0000-000000000003/after.jpg']);
do $$ begin
  assert (select count(*) from public.report_images where report_id = '10000000-0000-0000-0000-000000000003' and kind = 'resolution') = 1, 'reporter resolution photo attached';
end $$;
reset role;
set role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000b","role":"authenticated"}', false);
select pg_temp.expect_error($q$insert into storage.objects(bucket_id, name) values ('report-media', 'resolution/10000000-0000-0000-0000-000000000003/x.jpg')$q$, 'non-owner resolution upload');
reset role;
\echo 'citizen tracking tests finished'

-- Anonymous reporter privacy (migration 7): no client-readable column may
-- reveal who reported an anonymous report.
set role service_role;
select set_config('request.jwt.claims', '{"role":"service_role"}', false);
insert into public.reports (id, reporter_id, is_anonymous, title, description, category_slug, severity, latitude, longitude, city, state)
values ('10000000-0000-0000-0000-000000000004', '00000000-0000-0000-0000-00000000000a', true, 'Sewage overflowing near the school gate',
        'Sewage has been overflowing from the manhole at the school gate for a week now.', 'drainage', 'high', 19.21, 72.86, 'Mumbai', 'Maharashtra');
insert into public.report_status_history (report_id, from_status, to_status, changed_by, actor_role)
values ('10000000-0000-0000-0000-000000000004', null, 'submitted', '00000000-0000-0000-0000-00000000000a', 'citizen');
insert into public.report_images (report_id, uploader_id, storage_path, mime_type, size_bytes)
values ('10000000-0000-0000-0000-000000000004', '00000000-0000-0000-0000-00000000000a', 'reports/10000000-0000-0000-0000-000000000004/p1.jpg', 'image/jpeg', 2048);
reset role;
set role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000b","role":"authenticated"}', false);
insert into public.report_follows (report_id, user_id) values ('10000000-0000-0000-0000-000000000004', '00000000-0000-0000-0000-00000000000b');
reset role;
set role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}', false);
select public.reporter_status_update('10000000-0000-0000-0000-000000000004', 'acknowledged', 'Helpline registered the complaint');
select public.reporter_status_update('10000000-0000-0000-0000-000000000004', 'resolved', 'Manhole cleared and cover replaced');
reset role;
set role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000b","role":"authenticated"}', false);
do $$ begin
  assert (select count(*) from public.report_status_history where report_id = '10000000-0000-0000-0000-000000000004') = 3, 'anonymous report timeline visible';
  assert (select count(*) from public.report_status_history where report_id = '10000000-0000-0000-0000-000000000004' and changed_by_public is not null) = 0, 'anonymous reporter hidden in timeline';
  assert (select count(*) from public.report_updates where report_id = '10000000-0000-0000-0000-000000000004' and kind = 'resolution') = 1, 'resolution note visible';
  assert (select count(*) from public.report_updates where report_id = '10000000-0000-0000-0000-000000000004' and author_public_id is not null) = 0, 'anonymous reporter hidden on updates';
  assert (select count(*) from public.notifications where user_id = '00000000-0000-0000-0000-00000000000b' and report_id = '10000000-0000-0000-0000-000000000004') = 2, 'follower still notified';
  assert (select count(*) from public.notifications where user_id = '00000000-0000-0000-0000-00000000000b' and report_id = '10000000-0000-0000-0000-000000000004' and actor_id is not null) = 0, 'follower notifications carry no actor';
  assert (select count(*) from public.report_status_history where report_id = '10000000-0000-0000-0000-000000000003' and actor_role = 'citizen' and changed_by_public = '00000000-0000-0000-0000-00000000000a') >= 2, 'named reporter still shown on a public report';
end $$;
select pg_temp.expect_error($q$select changed_by from public.report_status_history$q$, 'read raw history actor');
select pg_temp.expect_error($q$select author_id from public.report_updates$q$, 'read raw update author');
select pg_temp.expect_error($q$select uploader_id from public.report_images$q$, 'read photo uploader');
reset role;
set role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', false);
select pg_temp.expect_error($q$select changed_by from public.report_status_history$q$, 'anon reads raw history actor');
do $$ begin
  assert (select count(*) from public.report_status_history where report_id = '10000000-0000-0000-0000-000000000004' and changed_by_public is not null) = 0, 'anon: reporter hidden';
end $$;
reset role;
-- Switching anonymity recomputes the public columns (and back)
update public.reports set is_anonymous = true where id = '10000000-0000-0000-0000-000000000003';
do $$ begin
  assert (select count(*) from public.report_status_history where report_id = '10000000-0000-0000-0000-000000000003' and changed_by_public is not null) = 0, 'going anonymous hides past actions';
  assert (select count(*) from public.report_updates where report_id = '10000000-0000-0000-0000-000000000003' and author_public_id is not null) = 0, 'going anonymous hides past notes';
end $$;
update public.reports set is_anonymous = false where id = '10000000-0000-0000-0000-000000000003';
do $$ begin
  assert (select count(*) from public.report_status_history where report_id = '10000000-0000-0000-0000-000000000003' and changed_by_public = '00000000-0000-0000-0000-00000000000a') >= 2, 'going public restores the name';
  assert (select count(*) from public.report_status_history where changed_by is not null and changed_by_public is distinct from changed_by
          and not public.is_anonymous_reporter(report_id, changed_by)) = 0, 'public column matches for everyone else';
end $$;
\echo 'anonymous privacy tests finished'
