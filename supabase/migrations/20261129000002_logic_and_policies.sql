-- =====================================================================
-- CivicSense: lifecycle logic, counters, notifications, RLS, RPCs
-- =====================================================================

-- ---------------------------------------------------------------------
-- Status lifecycle
-- ---------------------------------------------------------------------
-- Mirrors web/lib/domain/status.ts (keep in sync; covered by tests on both sides)
create or replace function public.is_valid_status_transition(p_from public.report_status, p_to public.report_status)
returns boolean language sql immutable set search_path = public as $$
  select case p_from
    when 'draft'        then p_to in ('submitted')
    when 'submitted'    then p_to in ('acknowledged', 'in_review', 'assigned', 'in_progress', 'needs_info', 'resolved', 'rejected', 'duplicate', 'closed')
    when 'acknowledged' then p_to in ('in_review', 'assigned', 'in_progress', 'needs_info', 'resolved', 'rejected', 'duplicate', 'closed')
    when 'in_review'    then p_to in ('acknowledged', 'assigned', 'in_progress', 'needs_info', 'resolved', 'rejected', 'duplicate', 'closed')
    when 'assigned'     then p_to in ('in_progress', 'needs_info', 'resolved', 'rejected', 'in_review')
    when 'in_progress'  then p_to in ('assigned', 'needs_info', 'resolved', 'in_review')
    when 'needs_info'   then p_to in ('in_review', 'in_progress', 'assigned', 'rejected', 'closed')
    when 'resolved'     then p_to in ('verified', 'in_progress', 'in_review', 'closed')
    when 'verified'     then p_to in ('closed', 'in_review')
    when 'rejected'     then p_to in ('in_review', 'closed')
    when 'duplicate'    then p_to in ('in_review', 'closed')
    when 'closed'       then p_to in ('in_review')
    else false
  end;
$$;

-- Internal: apply a status change, write history, set timestamps.
create or replace function public._apply_status(
  p_report_id uuid, p_to public.report_status, p_actor uuid, p_actor_role text, p_note text,
  p_source text default 'civicsense'
) returns void language plpgsql security definer set search_path = public as $$
declare
  v_from public.report_status;
begin
  select status into v_from from public.reports where id = p_report_id for update;
  if v_from is null then
    raise exception 'Report not found' using errcode = 'P0002';
  end if;
  if v_from = p_to then
    return;
  end if;
  if not public.is_valid_status_transition(v_from, p_to) then
    raise exception 'Invalid status transition % -> %', v_from, p_to using errcode = '22023';
  end if;

  perform set_config('civicsense.trusted_rpc', 'on', true);
  update public.reports set
    status = p_to,
    status_changed_at = now(),
    acknowledged_at = case when p_to = 'acknowledged' and acknowledged_at is null then now() else acknowledged_at end,
    in_progress_at  = case when p_to = 'in_progress' and in_progress_at is null then now() else in_progress_at end,
    resolved_at     = case when p_to = 'resolved' then now() when p_to in ('in_progress', 'in_review') then null else resolved_at end,
    verified_at     = case when p_to = 'verified' then now() else verified_at end,
    closed_at       = case when p_to = 'closed' then now() else closed_at end
  where id = p_report_id;
  perform set_config('civicsense.trusted_rpc', 'off', true);

  insert into public.report_status_history(report_id, from_status, to_status, changed_by, actor_role, source, note)
  values (p_report_id, v_from, p_to, p_actor, p_actor_role, p_source, nullif(trim(p_note), ''));

  perform public.write_audit('report.status_changed', 'report', p_report_id,
    jsonb_build_object('from', v_from, 'to', p_to, 'actor_role', p_actor_role));
end $$;
revoke execute on function public._apply_status(uuid, public.report_status, uuid, text, text, text) from public, anon, authenticated;

-- Status sync from a direct authority integration (service role only)
create or replace function public._apply_status_sync(p_report_id uuid, p_status public.report_status, p_note text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_service() then
    raise exception 'Service role required' using errcode = '42501';
  end if;
  perform public._apply_status(p_report_id, p_status, null, 'integration', p_note, 'external_sync');
end $$;
revoke execute on function public._apply_status_sync(uuid, public.report_status, text) from public, anon, authenticated;
grant execute on function public._apply_status_sync(uuid, public.report_status, text) to service_role;

-- Authority/admin status change with optional resolution evidence.
create or replace function public.change_report_status(
  p_report_id uuid,
  p_status public.report_status,
  p_note text default null,
  p_resolution_paths text[] default null
) returns void language plpgsql security definer set search_path = public as $$
declare
  v_role text;
  v_path text;
  v_pos smallint := 0;
begin
  if auth.uid() is null then
    raise exception 'Sign in required' using errcode = '42501';
  end if;
  if not public.can_manage_report(p_report_id) then
    raise exception 'You are not authorised to manage this report' using errcode = '42501';
  end if;
  if p_status in ('needs_info', 'rejected', 'duplicate') and coalesce(trim(p_note), '') = '' then
    raise exception 'A note explaining this status is required' using errcode = '22023';
  end if;
  if p_status = 'resolved' and coalesce(trim(p_note), '') = '' and coalesce(array_length(p_resolution_paths, 1), 0) = 0 then
    raise exception 'Resolving requires a resolution note or evidence photo' using errcode = '22023';
  end if;
  v_role := case when public.is_admin() then 'admin' else 'authority' end;

  if p_resolution_paths is not null then
    foreach v_path in array p_resolution_paths loop
      if v_path !~ ('^resolution/' || p_report_id::text || '/[A-Za-z0-9._-]+$') then
        raise exception 'Invalid resolution evidence path' using errcode = '22023';
      end if;
      insert into public.report_images(report_id, uploader_id, kind, storage_path, mime_type, size_bytes, position)
      select p_report_id, auth.uid(), 'resolution', o.name,
             coalesce(o.metadata ->> 'mimetype', 'image/jpeg'),
             greatest(coalesce((o.metadata ->> 'size')::int, 1), 1), v_pos
      from storage.objects o
      where o.bucket_id = 'report-media' and o.name = v_path
      on conflict (storage_path) do nothing;
      if not found then
        raise exception 'Resolution evidence not found in storage: %', v_path using errcode = '22023';
      end if;
      v_pos := v_pos + 1;
    end loop;
  end if;

  perform public._apply_status(p_report_id, p_status, auth.uid(), v_role, p_note);

  if p_status = 'needs_info' then
    insert into public.report_updates(report_id, author_id, kind, body)
    values (p_report_id, auth.uid(), 'info_request', trim(p_note));
  elsif p_status = 'resolved' and coalesce(trim(p_note), '') <> '' then
    insert into public.report_updates(report_id, author_id, kind, body)
    values (p_report_id, auth.uid(), 'resolution', trim(p_note));
  end if;
end $$;
grant execute on function public.change_report_status(uuid, public.report_status, text, text[]) to authenticated;

-- Assign to a department of the managing authority and/or an officer
create or replace function public.assign_report(
  p_report_id uuid, p_department_id uuid default null, p_assignee_id uuid default null, p_note text default null
) returns void language plpgsql security definer set search_path = public as $$
declare
  v_authority uuid;
  v_status public.report_status;
  v_dept_name text;
begin
  if not public.can_manage_report(p_report_id) then
    raise exception 'You are not authorised to manage this report' using errcode = '42501';
  end if;
  select authority_id, status into v_authority, v_status from public.reports where id = p_report_id;

  if p_department_id is not null then
    select name into v_dept_name from public.authority_departments
     where id = p_department_id and (authority_id = v_authority or public.is_admin());
    if v_dept_name is null then
      raise exception 'Department does not belong to the managing authority' using errcode = '22023';
    end if;
  end if;
  if p_assignee_id is not null and not exists (
    select 1 from public.profiles where id = p_assignee_id and role = 'authority' and authority_id = v_authority
  ) then
    raise exception 'Assignee must be an officer of the managing authority' using errcode = '22023';
  end if;

  perform set_config('civicsense.trusted_rpc', 'on', true);
  update public.reports set
    authority_department_id = coalesce(p_department_id, authority_department_id),
    assigned_to = coalesce(p_assignee_id, assigned_to)
  where id = p_report_id;
  perform set_config('civicsense.trusted_rpc', 'off', true);

  insert into public.report_updates(report_id, author_id, kind, body)
  values (p_report_id, auth.uid(), 'assignment',
          coalesce(nullif(trim(p_note), ''), 'Assigned to ' || coalesce(v_dept_name, 'an officer')));

  if v_status in ('submitted', 'acknowledged', 'in_review') then
    perform public._apply_status(p_report_id, 'assigned', auth.uid(),
      case when public.is_admin() then 'admin' else 'authority' end, p_note);
  end if;
end $$;
grant execute on function public.assign_report(uuid, uuid, uuid, text) to authenticated;

-- Reporter answers an information request: moves the report back into review
create or replace function public.respond_to_info_request(p_report_id uuid, p_body text)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_status public.report_status;
begin
  if not public.is_report_owner(p_report_id) then
    raise exception 'Only the reporter can respond' using errcode = '42501';
  end if;
  if coalesce(char_length(trim(p_body)), 0) < 5 then
    raise exception 'Response is too short' using errcode = '22023';
  end if;
  select status into v_status from public.reports where id = p_report_id;
  if v_status <> 'needs_info' then
    raise exception 'This report is not waiting for information' using errcode = '22023';
  end if;
  insert into public.report_updates(report_id, author_id, kind, body)
  values (p_report_id, auth.uid(), 'info_response', trim(p_body));
  perform public._apply_status(p_report_id, 'in_review', auth.uid(), 'citizen', 'Reporter provided the requested information');
end $$;
grant execute on function public.respond_to_info_request(uuid, text) to authenticated;

-- Citizens verify the outcome of a resolved report.
-- The reporter's verdict is decisive; others' verdicts are counted as community signal.
create or replace function public.verify_resolution(p_report_id uuid, p_verdict public.verification_verdict, p_note text default null)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_status public.report_status;
  v_owner boolean;
begin
  if auth.uid() is null then
    raise exception 'Sign in required' using errcode = '42501';
  end if;
  if not public.can_view_report(p_report_id) then
    raise exception 'Report not found' using errcode = 'P0002';
  end if;
  select status into v_status from public.reports where id = p_report_id;
  if v_status not in ('resolved', 'verified') then
    raise exception 'Only resolved reports can be verified' using errcode = '22023';
  end if;
  insert into public.report_verifications(report_id, user_id, verdict, note)
  values (p_report_id, auth.uid(), p_verdict, nullif(trim(p_note), ''))
  on conflict (report_id, user_id) do update set verdict = excluded.verdict, note = excluded.note, created_at = now();

  perform set_config('civicsense.trusted_rpc', 'on', true);
  update public.reports r set
    verify_confirm_count = (select count(*) from public.report_verifications v where v.report_id = r.id and v.verdict = 'confirmed'),
    verify_dispute_count = (select count(*) from public.report_verifications v where v.report_id = r.id and v.verdict = 'disputed')
  where r.id = p_report_id;
  perform set_config('civicsense.trusted_rpc', 'off', true);

  v_owner := public.is_report_owner(p_report_id);
  if v_owner and p_verdict = 'confirmed' and v_status = 'resolved' then
    perform public._apply_status(p_report_id, 'verified', auth.uid(), 'citizen', 'Reporter confirmed the fix');
  elsif v_owner and p_verdict = 'disputed' then
    perform public._apply_status(p_report_id, 'in_review', auth.uid(), 'citizen',
      coalesce('Reporter disputed the resolution: ' || nullif(trim(p_note), ''), 'Reporter disputed the resolution'));
  end if;
end $$;
grant execute on function public.verify_resolution(uuid, public.verification_verdict, text) to authenticated;

-- Reporter records what happened on the official channel.
create or replace function public.record_external_submission(
  p_submission_id uuid, p_action text, p_reference text default null, p_reference_url text default null
) returns void language plpgsql security definer set search_path = public as $$
declare
  v_report uuid;
  v_state public.submission_state;
begin
  select report_id, state into v_report, v_state from public.report_authority_submissions where id = p_submission_id;
  if v_report is null then
    raise exception 'Submission not found' using errcode = 'P0002';
  end if;
  if not (public.is_report_owner(v_report) or public.can_manage_report(v_report)) then
    raise exception 'Not authorised' using errcode = '42501';
  end if;
  if v_state in ('submitted_api', 'confirmed', 'status_synced') then
    raise exception 'This submission is already confirmed' using errcode = '22023';
  end if;

  if p_action = 'opened' then
    update public.report_authority_submissions
       set state = case when state = 'awaiting_user_submission' then 'redirected' else state end,
           attempted_at = coalesce(attempted_at, now())
     where id = p_submission_id;
  elsif p_action = 'reference' then
    if p_reference is null or p_reference !~ '^[A-Za-z0-9][A-Za-z0-9/_.: -]{2,79}$' then
      raise exception 'Enter the reference number exactly as the authority issued it' using errcode = '22023';
    end if;
    if p_reference_url is not null and p_reference_url !~ '^https://' then
      raise exception 'Reference link must be an https URL' using errcode = '22023';
    end if;
    -- A user-entered reference is recorded but stays unverified until authority staff confirm it.
    update public.report_authority_submissions
       set state = 'manual_verification_required',
           external_reference = trim(p_reference),
           external_url = p_reference_url,
           submitted_at = coalesce(submitted_at, now())
     where id = p_submission_id;
  else
    raise exception 'Unknown action' using errcode = '22023';
  end if;
  perform public.write_audit('submission.' || p_action, 'submission', p_submission_id,
    jsonb_build_object('reference', p_reference));
end $$;
grant execute on function public.record_external_submission(uuid, text, text, text) to authenticated;

-- Authority staff confirm (or reject) a user-recorded external reference
create or replace function public.confirm_external_submission(p_submission_id uuid, p_confirmed boolean, p_note text default null)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_report uuid;
begin
  select report_id into v_report from public.report_authority_submissions where id = p_submission_id;
  if v_report is null or not public.can_manage_report(v_report) then
    raise exception 'Not authorised' using errcode = '42501';
  end if;
  update public.report_authority_submissions set
    state = case when p_confirmed then 'confirmed'::public.submission_state else 'awaiting_user_submission'::public.submission_state end,
    confirmed_at = case when p_confirmed then now() else null end,
    confirmed_by = case when p_confirmed then auth.uid() else null end,
    external_reference = case when p_confirmed then external_reference else null end,
    error = case when p_confirmed then null else nullif(trim(p_note), '') end
  where id = p_submission_id;
  perform public.write_audit('submission.confirm', 'submission', p_submission_id, jsonb_build_object('confirmed', p_confirmed));
end $$;
grant execute on function public.confirm_external_submission(uuid, boolean, text) to authenticated;

-- Duplicate decisions by managing authority / moderators
create or replace function public.decide_duplicate(p_duplicate_id uuid, p_decision public.duplicate_decision)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_report uuid;
  v_candidate uuid;
begin
  select report_id, candidate_id into v_report, v_candidate from public.report_duplicates where id = p_duplicate_id;
  if v_report is null then raise exception 'Not found' using errcode = 'P0002'; end if;
  if not (public.can_manage_report(v_report) or public.is_moderator()) then
    raise exception 'Not authorised' using errcode = '42501';
  end if;
  update public.report_duplicates set decision = p_decision, decided_by = auth.uid(), decided_at = now()
  where id = p_duplicate_id;
  if p_decision = 'confirmed' then
    perform set_config('civicsense.trusted_rpc', 'on', true);
    update public.reports set duplicate_of = v_candidate where id = v_report;
    perform set_config('civicsense.trusted_rpc', 'off', true);
    perform public._apply_status(v_report, 'duplicate', auth.uid(),
      case when public.is_moderator() then 'moderator' else 'authority' end,
      'Marked as duplicate of an existing report');
  end if;
end $$;
grant execute on function public.decide_duplicate(uuid, public.duplicate_decision) to authenticated;

-- Moderation actions
create or replace function public.moderate_content(
  p_target_type text, p_target_id uuid, p_state public.moderation_state, p_reason text default null
) returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_moderator() then
    raise exception 'Moderator role required' using errcode = '42501';
  end if;
  if p_target_type = 'report' then
    perform set_config('civicsense.trusted_rpc', 'on', true);
    update public.reports set moderation_state = p_state, moderation_reason = nullif(trim(p_reason), '') where id = p_target_id;
    perform set_config('civicsense.trusted_rpc', 'off', true);
  elsif p_target_type = 'comment' then
    update public.comments set moderation_state = p_state where id = p_target_id;
  else
    raise exception 'Unknown target type' using errcode = '22023';
  end if;
  update public.content_flags set status = case when p_state = 'visible' then 'dismissed'::public.flag_status else 'actioned'::public.flag_status end,
         reviewed_by = auth.uid(), reviewed_at = now()
   where target_type = p_target_type and target_id = p_target_id and status = 'open';
  perform public.write_audit('moderation.' || p_state, p_target_type, p_target_id, jsonb_build_object('reason', p_reason));
end $$;
grant execute on function public.moderate_content(text, uuid, public.moderation_state, text) to authenticated;

-- Admin: role management
create or replace function public.admin_set_user_role(p_user_id uuid, p_role public.user_role, p_authority_id uuid default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then
    raise exception 'Admin role required' using errcode = '42501';
  end if;
  if p_user_id = auth.uid() and p_role <> 'admin' then
    raise exception 'Admins cannot demote themselves' using errcode = '22023';
  end if;
  update public.profiles set role = p_role,
         authority_id = case when p_role = 'authority' then p_authority_id else null end
   where id = p_user_id;
  if not found then raise exception 'User not found' using errcode = 'P0002'; end if;
  perform public.write_audit('profile.role_changed', 'profile', p_user_id,
    jsonb_build_object('role', p_role, 'authority_id', p_authority_id));
end $$;
grant execute on function public.admin_set_user_role(uuid, public.user_role, uuid) to authenticated;

-- ---------------------------------------------------------------------
-- Counters (SECURITY DEFINER so they work under RLS)
-- ---------------------------------------------------------------------
create or replace function public.bump_report_counter()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_report uuid := coalesce(new.report_id, old.report_id);
  v_delta integer := case when tg_op = 'INSERT' then 1 else -1 end;
begin
  perform set_config('civicsense.trusted_rpc', 'on', true);
  if tg_table_name = 'report_supports' then
    update public.reports set support_count = greatest(support_count + v_delta, 0) where id = v_report;
  elsif tg_table_name = 'report_follows' then
    update public.reports set follower_count = greatest(follower_count + v_delta, 0) where id = v_report;
  elsif tg_table_name = 'comments' then
    update public.reports set comment_count = greatest(comment_count + v_delta, 0) where id = v_report;
  elsif tg_table_name = 'report_images' then
    if coalesce(new.kind, old.kind) = 'evidence' then
      update public.reports set image_count = greatest(image_count + v_delta, 0) where id = v_report;
    end if;
  end if;
  perform set_config('civicsense.trusted_rpc', 'off', true);
  return null;
end $$;

create trigger report_supports_count after insert or delete on public.report_supports
  for each row execute function public.bump_report_counter();
create trigger report_follows_count after insert or delete on public.report_follows
  for each row execute function public.bump_report_counter();
create trigger comments_count after insert or delete on public.comments
  for each row execute function public.bump_report_counter();
create trigger report_images_count after insert or delete on public.report_images
  for each row execute function public.bump_report_counter();

-- ---------------------------------------------------------------------
-- Rate limiting (database-enforced)
-- ---------------------------------------------------------------------
create or replace function public.enforce_rate_limit()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_count integer;
begin
  if public.is_service() or public.is_moderator() then
    return new;
  end if;
  if tg_table_name = 'comments' then
    select count(*) into v_count from public.comments where author_id = new.author_id and created_at > now() - interval '10 minutes';
    if v_count >= 15 then raise exception 'You are commenting too fast. Please wait a few minutes.' using errcode = 'P0001', hint = 'rate_limited'; end if;
  elsif tg_table_name = 'content_flags' then
    select count(*) into v_count from public.content_flags where reporter_id = new.reporter_id and created_at > now() - interval '1 hour';
    if v_count >= 20 then raise exception 'Too many flags in the last hour.' using errcode = 'P0001', hint = 'rate_limited'; end if;
  elsif tg_table_name = 'report_supports' then
    select count(*) into v_count from public.report_supports where user_id = new.user_id and created_at > now() - interval '1 minute';
    if v_count >= 30 then raise exception 'Slow down a little.' using errcode = 'P0001', hint = 'rate_limited'; end if;
  end if;
  return new;
end $$;
create trigger comments_rate_limit before insert on public.comments for each row execute function public.enforce_rate_limit();
create trigger flags_rate_limit before insert on public.content_flags for each row execute function public.enforce_rate_limit();
create trigger supports_rate_limit before insert on public.report_supports for each row execute function public.enforce_rate_limit();

-- Server-side helper used by the report API before inserting with the service role
create or replace function public.report_rate_limit_ok(p_user_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select (select count(*) from public.reports where reporter_id = p_user_id and created_at > now() - interval '1 hour') < 6
     and (select count(*) from public.reports where reporter_id = p_user_id and created_at > now() - interval '1 day') < 20;
$$;
revoke execute on function public.report_rate_limit_ok(uuid) from public, anon, authenticated;
grant execute on function public.report_rate_limit_ok(uuid) to service_role;

-- ---------------------------------------------------------------------
-- Comments: official badge + guard
-- ---------------------------------------------------------------------
create or replace function public.comments_before_insert()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  new.body := trim(new.body);
  new.is_official := public.can_manage_report(new.report_id) and public.current_app_role() in ('authority', 'admin');
  new.moderation_state := 'visible';
  if new.parent_id is not null and not exists (
      select 1 from public.comments where id = new.parent_id and report_id = new.report_id) then
    raise exception 'Reply must belong to the same report' using errcode = '22023';
  end if;
  return new;
end $$;
create trigger comments_before_insert before insert on public.comments
  for each row execute function public.comments_before_insert();

create or replace function public.comments_guard_update()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if public.is_service() or public.is_moderator() then
    return new;
  end if;
  if new.author_id <> old.author_id or new.report_id <> old.report_id or new.is_official <> old.is_official
     or new.moderation_state <> old.moderation_state or new.parent_id is distinct from old.parent_id then
    raise exception 'Only the comment text can be edited' using errcode = '42501';
  end if;
  new.edited_at := now();
  return new;
end $$;
create trigger comments_guard_update before update on public.comments
  for each row execute function public.comments_guard_update();

-- ---------------------------------------------------------------------
-- Notifications (generated from real events only)
-- ---------------------------------------------------------------------
create or replace function public.notify_user(
  p_user uuid, p_type text, p_report uuid, p_actor uuid, p_title text, p_body text, p_pref text default null
) returns void language plpgsql security definer set search_path = public as $$
declare
  v_allowed boolean := true;
begin
  if p_user is null or p_user = p_actor then
    return;
  end if;
  if p_pref is not null then
    execute format('select coalesce((select %I from public.notification_preferences where user_id = $1), true)', p_pref)
      into v_allowed using p_user;
  end if;
  if v_allowed then
    insert into public.notifications(user_id, type, report_id, actor_id, title, body)
    values (p_user, p_type, p_report, p_actor, left(p_title, 200), left(coalesce(p_body, ''), 500));
  end if;
end $$;
revoke execute on function public.notify_user(uuid, text, uuid, uuid, text, text, text) from public, anon, authenticated;

create or replace function public.status_label(p public.report_status)
returns text language sql immutable set search_path = public as $$
  select case p
    when 'draft' then 'Draft' when 'submitted' then 'Submitted' when 'acknowledged' then 'Acknowledged'
    when 'in_review' then 'In review' when 'assigned' then 'Assigned' when 'in_progress' then 'In progress'
    when 'needs_info' then 'Needs information' when 'resolved' then 'Resolved' when 'verified' then 'Verified'
    when 'rejected' then 'Rejected' when 'duplicate' then 'Duplicate' when 'closed' then 'Closed' end;
$$;

create or replace function public.on_status_history()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  r record;
  f record;
  v_type text;
  v_title text;
begin
  select id, reporter_id, title, public_code, moderation_state into r from public.reports where id = new.report_id;
  if new.from_status is null then
    perform public.notify_user(r.reporter_id, 'report_submitted', r.id, null,
      case when r.moderation_state = 'visible' then 'Your report ' || r.public_code || ' is live'
           else 'Your report ' || r.public_code || ' is waiting for moderator review' end,
      r.title, null);
    return null;
  end if;
  v_type := case new.to_status when 'needs_info' then 'info_requested' when 'resolved' then 'resolved' else 'status_changed' end;
  v_title := case new.to_status
    when 'needs_info' then 'The authority needs more information'
    when 'resolved' then 'Marked resolved — please verify the fix'
    else 'Status: ' || public.status_label(new.to_status) end;

  perform public.notify_user(r.reporter_id, v_type, r.id, new.changed_by, v_title,
    r.public_code || ' · ' || r.title || coalesce(' — ' || new.note, ''), 'status_changes');

  for f in select user_id from public.report_follows where report_id = r.id and user_id <> r.reporter_id loop
    perform public.notify_user(f.user_id, 'status_changed', r.id, new.changed_by,
      'Followed report: ' || public.status_label(new.to_status), r.public_code || ' · ' || r.title, 'followed_updates');
  end loop;
  return null;
end $$;
create trigger report_status_history_notify after insert on public.report_status_history
  for each row execute function public.on_status_history();

create or replace function public.on_comment_insert()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  r record;
  v_parent_author uuid;
  v_name text;
begin
  select id, reporter_id, title into r from public.reports where id = new.report_id;
  select display_name into v_name from public.profiles where id = new.author_id;
  if new.parent_id is not null then
    select author_id into v_parent_author from public.comments where id = new.parent_id;
    perform public.notify_user(v_parent_author, 'reply', r.id, new.author_id,
      v_name || ' replied to your comment', left(new.body, 160), 'comments');
  end if;
  if v_parent_author is distinct from r.reporter_id then
    perform public.notify_user(r.reporter_id, 'comment', r.id, new.author_id,
      case when new.is_official then 'Official response on your report' else v_name || ' commented on your report' end,
      left(new.body, 160), 'comments');
  end if;
  return null;
end $$;
create trigger comments_notify after insert on public.comments
  for each row execute function public.on_comment_insert();

create or replace function public.on_support_insert()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  r record;
begin
  select id, reporter_id, title, support_count into r from public.reports where id = new.report_id;
  if r.support_count in (1, 5, 10, 25, 50, 100, 250, 500, 1000) then
    perform public.notify_user(r.reporter_id, 'support_milestone', r.id, null,
      r.support_count || case when r.support_count = 1 then ' person supports' else ' people support' end || ' your report',
      r.title, 'supports');
  end if;
  return null;
end $$;
create trigger report_supports_notify after insert on public.report_supports
  for each row execute function public.on_support_insert();

create or replace function public.on_submission_change()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  r record;
  v_title text;
begin
  if tg_op = 'UPDATE' and new.state = old.state then
    return null;
  end if;
  select id, reporter_id, title into r from public.reports where id = new.report_id;
  v_title := case new.state
    when 'submitted_api' then 'Submitted to the authority'
    when 'confirmed' then 'Authority submission confirmed'
    when 'reference_received' then 'Authority reference received'
    when 'failed' then 'Direct submission failed — action needed'
    when 'awaiting_user_submission' then 'File your complaint on the official channel'
    when 'manual_verification_required' then 'Reference recorded — awaiting verification'
    when 'not_routable' then 'No registered authority found for this location'
    else null end;
  if v_title is not null then
    perform public.notify_user(r.reporter_id, 'submission_update', r.id, null, v_title, r.title, 'authority_updates');
  end if;
  return null;
end $$;
create trigger submissions_notify after insert or update of state on public.report_authority_submissions
  for each row execute function public.on_submission_change();

create or replace function public.on_report_update_insert()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  r record;
begin
  if new.kind = 'assignment' then
    select id, reporter_id, title, assigned_to into r from public.reports where id = new.report_id;
    if r.assigned_to is not null then
      perform public.notify_user(r.assigned_to, 'assigned', r.id, new.author_id, 'Report assigned to you', r.title, null);
    end if;
  elsif new.kind = 'note' and new.is_public then
    select id, reporter_id, title into r from public.reports where id = new.report_id;
    perform public.notify_user(r.reporter_id, 'status_changed', r.id, new.author_id, 'Official update on your report', left(new.body, 160), 'authority_updates');
  end if;
  return null;
end $$;
create trigger report_updates_notify after insert on public.report_updates
  for each row execute function public.on_report_update_insert();

create or replace function public.mark_notifications_read(p_ids uuid[] default null)
returns integer language plpgsql security definer set search_path = public as $$
declare
  v integer;
begin
  update public.notifications set read_at = now()
   where user_id = auth.uid() and read_at is null and (p_ids is null or id = any(p_ids));
  get diagnostics v = row_count;
  return v;
end $$;
revoke execute on function public.mark_notifications_read(uuid[]) from anon;
grant execute on function public.mark_notifications_read(uuid[]) to authenticated;

-- ---------------------------------------------------------------------
-- Read models (SECURITY INVOKER: RLS applies)
-- ---------------------------------------------------------------------
create or replace function public.distance_km(lat1 double precision, lng1 double precision, lat2 double precision, lng2 double precision)
returns double precision language sql immutable parallel safe set search_path = public as $$
  select 6371.0 * 2 * asin(sqrt(
    power(sin(radians(lat2 - lat1) / 2), 2) +
    cos(radians(lat1)) * cos(radians(lat2)) * power(sin(radians(lng2 - lng1) / 2), 2)));
$$;

create or replace function public.status_group(p public.report_status)
returns text language sql immutable set search_path = public as $$
  select case
    when p in ('submitted', 'acknowledged', 'in_review', 'assigned', 'needs_info') then 'open'
    when p = 'in_progress' then 'in_progress'
    when p in ('resolved', 'verified') then 'resolved'
    else 'closed' end;
$$;

create or replace function public.get_feed(
  p_tab text default 'latest',          -- latest | supported | nearby | following | trending
  p_category text default null,
  p_status text default null,           -- open | in_progress | resolved | closed | specific status
  p_lat double precision default null,
  p_lng double precision default null,
  p_radius_km double precision default 5,
  p_search text default null,
  p_city text default null,
  p_limit integer default 20,
  p_offset integer default 0
) returns table (
  id uuid, public_code text, title text, description text, category_slug text, severity public.report_severity,
  urgency public.report_urgency, status public.report_status, latitude double precision, longitude double precision,
  address text, landmark text, locality text, city text, state text, created_at timestamptz, updated_at timestamptz,
  resolved_at timestamptz, support_count integer, comment_count integer, follower_count integer, image_count integer,
  is_anonymous boolean, reporter_public_id uuid, reporter_name text, reporter_username text, reporter_avatar text,
  authority_name text, authority_short_name text, submission_state public.submission_state, distance_km double precision,
  cover_path text, cover_blur text, has_supported boolean, has_saved boolean, is_following boolean, trend_score double precision
) language sql stable set search_path = public, extensions as $$
  with base as (
    select r.id, r.public_code, r.title, r.description, r.category_slug, r.severity, r.urgency, r.status,
      r.latitude, r.longitude, r.address, r.landmark, r.locality, r.city, r.state, r.created_at, r.updated_at,
      r.resolved_at, r.support_count, r.comment_count, r.follower_count, r.image_count, r.is_anonymous,
      r.reporter_public_id, r.authority_id,
      case when p_lat is not null and p_lng is not null then public.distance_km(p_lat, p_lng, r.latitude, r.longitude) end as dist
    from public.reports r
    where r.moderation_state = 'visible'
      and r.status <> 'draft'
      and (p_category is null or r.category_slug = p_category)
      and (p_status is null
           or (p_status in ('open', 'in_progress', 'resolved', 'closed') and public.status_group(r.status) = p_status)
           or r.status::text = p_status)
      and (p_city is null or lower(r.city) = lower(p_city))
      and (p_search is null or r.search_vector @@ websearch_to_tsquery('simple', p_search) or r.title ilike '%' || p_search || '%')
      and (p_tab <> 'nearby' or (
            p_lat is not null and p_lng is not null
            and r.latitude between p_lat - (p_radius_km / 111.0) and p_lat + (p_radius_km / 111.0)
            and r.longitude between p_lng - (p_radius_km / (111.0 * greatest(cos(radians(p_lat)), 0.1)))
                                and p_lng + (p_radius_km / (111.0 * greatest(cos(radians(p_lat)), 0.1)))))
      and (p_tab <> 'following' or exists (
            select 1 from public.report_follows f where f.report_id = r.id and f.user_id = auth.uid()))
  ),
  scored as (
    select b.*,
      case when p_tab = 'trending' then (
        (select count(*) from public.report_supports s where s.report_id = b.id and s.created_at > now() - interval '7 days') * 1.0
        + (select count(*) from public.comments c where c.report_id = b.id and c.created_at > now() - interval '7 days') * 1.5
      ) / power(extract(epoch from (now() - b.created_at)) / 3600.0 + 2, 0.8) end as trend
    from base b
    where p_tab <> 'nearby' or b.dist <= p_radius_km
  )
  select s.id, s.public_code, s.title, s.description, s.category_slug, s.severity, s.urgency, s.status,
         s.latitude, s.longitude, s.address, s.landmark, s.locality, s.city, s.state, s.created_at, s.updated_at,
         s.resolved_at, s.support_count, s.comment_count, s.follower_count, s.image_count,
         s.is_anonymous, s.reporter_public_id,
         case when s.is_anonymous then null else p.display_name end,
         case when s.is_anonymous then null else p.username end,
         case when s.is_anonymous then null else p.avatar_url end,
         a.name, a.short_name,
         (select sub.state from public.report_authority_submissions sub where sub.report_id = s.id order by sub.created_at desc limit 1),
         s.dist,
         img.storage_path, img.blur_data_url,
         exists (select 1 from public.report_supports x where x.report_id = s.id and x.user_id = auth.uid()),
         exists (select 1 from public.saved_reports x where x.report_id = s.id and x.user_id = auth.uid()),
         exists (select 1 from public.report_follows x where x.report_id = s.id and x.user_id = auth.uid()),
         s.trend
  from scored s
  left join public.profiles p on p.id = s.reporter_public_id
  left join public.authorities a on a.id = s.authority_id
  left join lateral (
    select ri.storage_path, ri.blur_data_url from public.report_images ri
    where ri.report_id = s.id and ri.kind = 'evidence' order by ri.position limit 1
  ) img on true
  where p_tab <> 'trending' or s.trend > 0
  order by
    case when p_tab = 'trending' then s.trend end desc nulls last,
    case when p_tab = 'supported' then s.support_count end desc nulls last,
    case when p_tab = 'nearby' then s.dist end asc nulls last,
    s.created_at desc
  limit least(greatest(p_limit, 1), 50) offset greatest(p_offset, 0);
$$;
grant execute on function public.get_feed(text, text, text, double precision, double precision, double precision, text, text, integer, integer) to anon, authenticated;

create or replace function public.get_category_counts(p_days integer default 30, p_city text default null)
returns table (category_slug text, total bigint, open_count bigint, resolved_count bigint)
language sql stable set search_path = public as $$
  select r.category_slug,
         count(*),
         count(*) filter (where public.status_group(r.status) in ('open', 'in_progress')),
         count(*) filter (where public.status_group(r.status) = 'resolved')
  from public.reports r
  where r.moderation_state = 'visible' and r.status <> 'draft'
    and r.created_at > now() - make_interval(days => greatest(p_days, 1))
    and (p_city is null or lower(r.city) = lower(p_city))
  group by r.category_slug
  order by count(*) desc;
$$;
grant execute on function public.get_category_counts(integer, text) to anon, authenticated;

create or replace function public.get_platform_stats()
returns table (total_reports bigint, open_reports bigint, resolved_reports bigint, resolved_last_30d bigint, median_days_to_resolve numeric)
language sql stable set search_path = public as $$
  select count(*),
         count(*) filter (where public.status_group(status) in ('open', 'in_progress')),
         count(*) filter (where public.status_group(status) = 'resolved'),
         count(*) filter (where resolved_at > now() - interval '30 days'),
         round((percentile_cont(0.5) within group (order by extract(epoch from (resolved_at - created_at)) / 86400.0)
                filter (where resolved_at is not null))::numeric, 1)
  from public.reports where moderation_state = 'visible' and status <> 'draft';
$$;
grant execute on function public.get_platform_stats() to anon, authenticated;

-- Map: individual points when zoomed in, grid clusters when zoomed out
create or replace function public.get_map_reports(
  p_min_lat double precision, p_min_lng double precision, p_max_lat double precision, p_max_lng double precision,
  p_zoom integer default 12, p_category text default null, p_status text default null
) returns table (
  kind text, id uuid, latitude double precision, longitude double precision, count bigint,
  title text, category_slug text, status public.report_status, severity public.report_severity, support_count integer
) language sql stable set search_path = public as $$
  with pts as (
    select r.id, r.latitude, r.longitude, r.title, r.category_slug, r.status, r.severity, r.support_count
    from public.reports r
    where r.moderation_state = 'visible' and r.status <> 'draft'
      and r.latitude between p_min_lat and p_max_lat
      and r.longitude between p_min_lng and p_max_lng
      and (p_category is null or r.category_slug = p_category)
      and (p_status is null or public.status_group(r.status) = p_status or r.status::text = p_status)
  ),
  cell as (select 360.0 / power(2, greatest(least(p_zoom, 20), 1)) / 4.0 as size)
  select 'point', p.id, p.latitude, p.longitude, 1::bigint, p.title, p.category_slug, p.status, p.severity, p.support_count
  from pts p where p_zoom >= 15
  union all
  select case when count(*) = 1 then 'point' else 'cluster' end,
         case when count(*) = 1 then (array_agg(p.id))[1] end,
         avg(p.latitude), avg(p.longitude), count(*),
         case when count(*) = 1 then (array_agg(p.title))[1] end,
         case when count(*) = 1 then (array_agg(p.category_slug))[1] end,
         case when count(*) = 1 then (array_agg(p.status))[1] end,
         case when count(*) = 1 then (array_agg(p.severity))[1] end,
         sum(p.support_count)::integer
  from pts p, cell c
  where p_zoom < 15
  group by floor(p.latitude / c.size), floor(p.longitude / c.size)
  limit 2000;
$$;
grant execute on function public.get_map_reports(double precision, double precision, double precision, double precision, integer, text, text) to anon, authenticated;

-- Duplicate candidates near a location (visible reports only, RLS applies)
create or replace function public.find_duplicate_candidates(
  p_lat double precision, p_lng double precision, p_category text, p_text text,
  p_exclude uuid default null, p_radius_m integer default 400, p_days integer default 90
) returns table (id uuid, public_code text, title text, category_slug text, status public.report_status,
                 distance_m integer, text_similarity real, created_at timestamptz, support_count integer)
language sql stable set search_path = public, extensions as $$
  select r.id, r.public_code, r.title, r.category_slug, r.status,
         round(public.distance_km(p_lat, p_lng, r.latitude, r.longitude) * 1000)::integer,
         extensions.similarity(lower(r.title || ' ' || left(r.description, 400)), lower(coalesce(p_text, ''))),
         r.created_at, r.support_count
  from public.reports r
  where r.moderation_state = 'visible'
    and r.status not in ('draft', 'closed', 'rejected', 'duplicate')
    and (p_exclude is null or r.id <> p_exclude)
    and r.created_at > now() - make_interval(days => p_days)
    and r.latitude between p_lat - (p_radius_m / 111000.0) and p_lat + (p_radius_m / 111000.0)
    and r.longitude between p_lng - (p_radius_m / (111000.0 * greatest(cos(radians(p_lat)), 0.1)))
                        and p_lng + (p_radius_m / (111000.0 * greatest(cos(radians(p_lat)), 0.1)))
    and public.distance_km(p_lat, p_lng, r.latitude, r.longitude) * 1000 <= p_radius_m
    and (p_category is null or r.category_slug = p_category
         or extensions.similarity(lower(r.title), lower(coalesce(p_text, ''))) > 0.3)
  order by public.distance_km(p_lat, p_lng, r.latitude, r.longitude) asc
  limit 10;
$$;
grant execute on function public.find_duplicate_candidates(double precision, double precision, text, text, uuid, integer, integer) to anon, authenticated;

-- ---------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------
alter table public.categories enable row level security;
alter table public.subcategories enable row level security;
alter table public.authorities enable row level security;
alter table public.authority_departments enable row level security;
alter table public.authority_integrations enable row level security;
alter table public.profiles enable row level security;
alter table public.notification_preferences enable row level security;
alter table public.reports enable row level security;
alter table public.report_images enable row level security;
alter table public.report_ai_analyses enable row level security;
alter table public.report_duplicates enable row level security;
alter table public.report_authority_submissions enable row level security;
alter table public.report_status_history enable row level security;
alter table public.report_updates enable row level security;
alter table public.report_verifications enable row level security;
alter table public.comments enable row level security;
alter table public.report_supports enable row level security;
alter table public.report_follows enable row level security;
alter table public.saved_reports enable row level security;
alter table public.content_flags enable row level security;
alter table public.notifications enable row level security;
alter table public.audit_logs enable row level security;

-- Reference data: public read, admin write
create policy categories_read on public.categories for select using (true);
create policy categories_admin on public.categories for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy subcategories_read on public.subcategories for select using (true);
create policy subcategories_admin on public.subcategories for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy authorities_read on public.authorities for select using (true);
create policy authorities_admin on public.authorities for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy authority_departments_read on public.authority_departments for select using (true);
create policy authority_departments_admin on public.authority_departments for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy authority_integrations_read on public.authority_integrations for select using (true);
create policy authority_integrations_admin on public.authority_integrations for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- Profiles: public read (no private data lives here), self update (guarded by trigger)
create policy profiles_read on public.profiles for select using (true);
create policy profiles_update_self on public.profiles for update to authenticated
  using (id = auth.uid() or public.is_admin()) with check (id = auth.uid() or public.is_admin());

create policy notification_prefs_self on public.notification_preferences for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Reports
create policy reports_read on public.reports for select using (
  (moderation_state = 'visible' and status <> 'draft')
  or reporter_id = auth.uid()
  or public.is_moderator()
  or (authority_id is not null and authority_id = public.current_authority_id())
);
create policy reports_update_owner on public.reports for update to authenticated
  using (reporter_id = auth.uid()) with check (reporter_id = auth.uid());
create policy reports_delete_owner on public.reports for delete to authenticated
  using (reporter_id = auth.uid() or public.is_admin());

-- Report children: visibility follows the parent report
create policy report_images_read on public.report_images for select using (public.can_view_report(report_id));
create policy report_status_history_read on public.report_status_history for select using (public.can_view_report(report_id));
create policy report_submissions_read on public.report_authority_submissions for select using (public.can_view_report(report_id));
create policy report_duplicates_read on public.report_duplicates for select using (public.can_view_report(report_id));
create policy report_updates_read on public.report_updates for select using (
  (is_public and public.can_view_report(report_id)) or public.is_report_owner(report_id) or public.can_manage_report(report_id)
);
create policy report_updates_insert_staff on public.report_updates for insert to authenticated
  with check (kind = 'note' and author_id = auth.uid() and public.can_manage_report(report_id));

create policy ai_analyses_read on public.report_ai_analyses for select to authenticated using (
  user_id = auth.uid()
  or (report_id is not null and (public.is_report_owner(report_id) or public.can_manage_report(report_id)))
  or public.is_moderator()
);

create policy verifications_read on public.report_verifications for select to authenticated
  using (user_id = auth.uid() or public.can_manage_report(report_id) or public.is_moderator());

-- Comments
create policy comments_read on public.comments for select using (
  public.can_view_report(report_id)
  and (moderation_state = 'visible' or author_id = auth.uid() or public.is_moderator())
);
create policy comments_insert on public.comments for insert to authenticated with check (
  author_id = auth.uid()
  and public.can_view_report(report_id)
  and not exists (select 1 from public.profiles where id = auth.uid() and is_suspended)
);
create policy comments_update_own on public.comments for update to authenticated
  using (author_id = auth.uid() or public.is_moderator()) with check (author_id = auth.uid() or public.is_moderator());
create policy comments_delete_own on public.comments for delete to authenticated
  using (author_id = auth.uid() or public.is_moderator());

-- Supports / follows / saves: own rows only
create policy supports_own_read on public.report_supports for select to authenticated using (user_id = auth.uid());
create policy supports_own_insert on public.report_supports for insert to authenticated
  with check (user_id = auth.uid() and public.can_view_report(report_id));
create policy supports_own_delete on public.report_supports for delete to authenticated using (user_id = auth.uid());

create policy follows_own_read on public.report_follows for select to authenticated using (user_id = auth.uid());
create policy follows_own_insert on public.report_follows for insert to authenticated
  with check (user_id = auth.uid() and public.can_view_report(report_id));
create policy follows_own_delete on public.report_follows for delete to authenticated using (user_id = auth.uid());

create policy saved_own_read on public.saved_reports for select to authenticated using (user_id = auth.uid());
create policy saved_own_insert on public.saved_reports for insert to authenticated
  with check (user_id = auth.uid() and public.can_view_report(report_id));
create policy saved_own_delete on public.saved_reports for delete to authenticated using (user_id = auth.uid());

-- Flags
create policy flags_read on public.content_flags for select to authenticated
  using (reporter_id = auth.uid() or public.is_moderator());
create policy flags_insert on public.content_flags for insert to authenticated
  with check (reporter_id = auth.uid() and status = 'open' and reviewed_by is null);

-- Notifications: own rows; updates only through mark_notifications_read
create policy notifications_read on public.notifications for select to authenticated using (user_id = auth.uid());
create policy notifications_delete on public.notifications for delete to authenticated using (user_id = auth.uid());

-- Audit logs: admins only
create policy audit_logs_admin on public.audit_logs for select to authenticated using (public.is_admin());

-- Table privileges (RLS still applies on top)
-- Explicit list: never touch unrelated tables that may live in the same schema.
grant select on public.categories, public.subcategories, public.authorities, public.authority_departments,
  public.authority_integrations, public.profiles, public.notification_preferences, public.report_images,
  public.report_ai_analyses, public.report_duplicates, public.report_authority_submissions,
  public.report_status_history, public.report_updates, public.report_verifications, public.comments,
  public.report_supports, public.report_follows, public.saved_reports, public.content_flags,
  public.notifications, public.audit_logs to anon, authenticated;
revoke select on public.reports from anon, authenticated;
grant select (
  id, public_code, is_anonymous, reporter_public_id, title, description, category_slug, subcategory_slug,
  severity, urgency, category_source, severity_source, title_source, status, status_changed_at,
  latitude, longitude, location_source, location_accuracy_m, address, landmark, locality, ward, city,
  district, state, pincode, authority_id, authority_department_id, routing_confidence, routing_explanation,
  assigned_to, ai_summary, ai_structured, duplicate_of, moderation_state, moderation_reason,
  support_count, comment_count, follower_count, image_count, verify_confirm_count, verify_dispute_count,
  acknowledged_at, in_progress_at, resolved_at, verified_at, closed_at, sla_due_at, created_at, updated_at, search_vector
) on public.reports to anon, authenticated;
-- Hide credential_env (name of the server env var) from clients: column-level grant
revoke select on public.authority_integrations from anon, authenticated;
grant select (id, authority_id, adapter_key, method, label, official_url, api_endpoint, requires_auth, auth_type,
  required_fields, status_mapping, supports_status_sync, config, is_enabled, priority, notes, created_at, updated_at)
  on public.authority_integrations to anon, authenticated;
grant insert, update, delete on public.comments, public.report_supports, public.report_follows,
  public.saved_reports, public.content_flags, public.notification_preferences to authenticated;
-- Supabase grants ALL on new tables by default: narrow writes to what clients actually need.
revoke insert, update, delete on public.profiles, public.categories, public.subcategories, public.authorities,
  public.authority_departments, public.authority_integrations, public.report_images, public.report_ai_analyses,
  public.report_duplicates, public.report_authority_submissions, public.report_status_history,
  public.report_verifications, public.audit_logs from anon, authenticated;
revoke insert, update, delete on public.comments, public.report_supports, public.report_follows,
  public.saved_reports, public.content_flags, public.notification_preferences, public.report_updates,
  public.notifications from anon;
revoke update on public.notifications from authenticated;
grant update (display_name, username, bio, avatar_url, home_city, home_state) on public.profiles to authenticated;
grant insert, update, delete on public.categories, public.subcategories, public.authorities,
  public.authority_departments, public.authority_integrations to authenticated; -- RLS: admins only
grant insert on public.report_updates to authenticated;
grant delete on public.notifications to authenticated;
grant usage, select on sequence public.report_code_seq to service_role;

-- ---------------------------------------------------------------------
-- Storage: private bucket for evidence and resolution photos
--   evidence/{user_id}/{uuid}.{ext}      uploaded by the reporter
--   resolution/{report_id}/{uuid}.{ext}  uploaded by the managing authority
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('report-media', 'report-media', false, 8388608, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

create policy report_media_insert_evidence on storage.objects for insert to authenticated with check (
  bucket_id = 'report-media'
  and (storage.foldername(name))[1] = 'evidence'
  and (storage.foldername(name))[2] = auth.uid()::text
);
create policy report_media_insert_resolution on storage.objects for insert to authenticated with check (
  bucket_id = 'report-media'
  and (storage.foldername(name))[1] = 'resolution'
  and (storage.foldername(name))[2] ~ '^[0-9a-f-]{36}$'
  and public.can_manage_report(((storage.foldername(name))[2])::uuid)
);
create policy report_media_read on storage.objects for select using (
  bucket_id = 'report-media' and (
    ((storage.foldername(name))[1] = 'evidence' and (storage.foldername(name))[2] = auth.uid()::text)
    or exists (
      select 1 from public.report_images ri
      where ri.storage_path = storage.objects.name and public.can_view_report(ri.report_id)
    )
  )
);
create policy report_media_delete_own on storage.objects for delete to authenticated using (
  bucket_id = 'report-media'
  and (storage.foldername(name))[1] = 'evidence'
  and (storage.foldername(name))[2] = auth.uid()::text
  and not exists (select 1 from public.report_images ri where ri.storage_path = storage.objects.name)
);

-- ---------------------------------------------------------------------
-- Realtime: live notification badge
-- ---------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.notifications;
  end if;
end $$;
