-- =====================================================================
-- Anonymous reports must not reveal who the reporter is, anywhere.
--
-- reports.reporter_id was already hidden (column privileges + the
-- reporter_public_id generated column). The reporter's id was still
-- readable through:
--   * report_status_history.changed_by   (reporter-recorded status updates)
--   * report_updates.author_id           (resolution notes, info responses)
--   * report_images.uploader_id          (evidence photos)
--   * notifications.actor_id             (follower notifications)
--   * evidence storage paths "evidence/{uid}/…" (fixed in the app: attached
--     photos now move to "reports/{report_id}/…")
--
-- Approach: same as reports. The raw column stays for server code and the
-- audit trail; clients read a *_public column that is NULL when the actor is
-- the reporter of an anonymous report. Triggers keep it correct when rows are
-- added and when a reporter later switches anonymity on or off.
-- =====================================================================

create or replace function public.is_anonymous_reporter(p_report_id uuid, p_user uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select p_user is not null and exists (
    select 1 from public.reports r where r.id = p_report_id and r.is_anonymous and r.reporter_id = p_user
  );
$$;
revoke execute on function public.is_anonymous_reporter(uuid, uuid) from public, anon, authenticated;

-- ---------------------------------------------------------- public actor columns
alter table public.report_status_history add column if not exists changed_by_public uuid;
alter table public.report_updates add column if not exists author_public_id uuid;

create or replace function public.history_set_public_actor()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  new.changed_by_public := case when public.is_anonymous_reporter(new.report_id, new.changed_by) then null else new.changed_by end;
  return new;
end $$;

create or replace function public.updates_set_public_author()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  new.author_public_id := case when public.is_anonymous_reporter(new.report_id, new.author_id) then null else new.author_id end;
  return new;
end $$;

drop trigger if exists report_status_history_public_actor on public.report_status_history;
create trigger report_status_history_public_actor before insert or update of changed_by on public.report_status_history
  for each row execute function public.history_set_public_actor();
drop trigger if exists report_updates_public_author on public.report_updates;
create trigger report_updates_public_author before insert or update of author_id on public.report_updates
  for each row execute function public.updates_set_public_author();

-- Reporter switches anonymity (allowed while the report is still early): recompute.
create or replace function public.reports_anonymity_changed()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  update public.report_status_history h
     set changed_by_public = case when new.is_anonymous and h.changed_by = new.reporter_id then null else h.changed_by end
   where h.report_id = new.id;
  update public.report_updates u
     set author_public_id = case when new.is_anonymous and u.author_id = new.reporter_id then null else u.author_id end
   where u.report_id = new.id;
  if new.is_anonymous then
    update public.notifications n set actor_id = null
     where n.report_id = new.id and n.actor_id = new.reporter_id and n.user_id <> new.reporter_id;
  end if;
  return null;
end $$;
drop trigger if exists reports_anonymity_changed on public.reports;
create trigger reports_anonymity_changed after update of is_anonymous on public.reports
  for each row when (old.is_anonymous is distinct from new.is_anonymous)
  execute function public.reports_anonymity_changed();

revoke execute on function public.history_set_public_actor() from public, anon, authenticated;
revoke execute on function public.updates_set_public_author() from public, anon, authenticated;
revoke execute on function public.reports_anonymity_changed() from public, anon, authenticated;

-- Backfill existing rows
update public.report_status_history h
   set changed_by_public = case when public.is_anonymous_reporter(h.report_id, h.changed_by) then null else h.changed_by end;
update public.report_updates u
   set author_public_id = case when public.is_anonymous_reporter(u.report_id, u.author_id) then null else u.author_id end;
update public.notifications n set actor_id = null
  from public.reports r
 where n.report_id = r.id and r.is_anonymous and n.actor_id = r.reporter_id and n.user_id <> r.reporter_id;

-- ---------------------------------------------------------- column privileges
revoke select on public.report_status_history from anon, authenticated;
grant select (id, report_id, from_status, to_status, changed_by_public, actor_role, source, note, created_at)
  on public.report_status_history to anon, authenticated;

revoke select on public.report_updates from anon, authenticated;
grant select (id, report_id, author_public_id, kind, body, is_public, created_at)
  on public.report_updates to anon, authenticated;

revoke select on public.report_images from anon, authenticated;
grant select (id, report_id, kind, storage_path, mime_type, size_bytes, width, height, blur_data_url, position, created_at)
  on public.report_images to anon, authenticated;

-- ---------------------------------------------------------- notifications
-- Followers of an anonymous report get status notifications without an actor.
create or replace function public.on_status_history()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  r record;
  f record;
  v_type text;
  v_title text;
  v_actor uuid;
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

  v_actor := case when public.is_anonymous_reporter(r.id, new.changed_by) then null else new.changed_by end;
  for f in select user_id from public.report_follows where report_id = r.id and user_id <> r.reporter_id loop
    perform public.notify_user(f.user_id, 'status_changed', r.id, v_actor,
      'Followed report: ' || public.status_label(new.to_status), r.public_code || ' · ' || r.title, 'followed_updates');
  end loop;
  return null;
end $$;
