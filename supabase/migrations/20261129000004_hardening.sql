-- =====================================================================
-- CivicSense hardening (from Supabase security advisors)
--  * my_reports view (SECURITY DEFINER) -> authenticated-only RPC
--  * Trigger functions are not callable through the API at all
--  * Action RPCs are not callable by anon (they also check auth inside)
--  * Read-only helpers used inside RLS policies stay executable: policies are
--    evaluated with the caller's privileges, including for anon visitors.
-- =====================================================================

drop view if exists public.my_reports;

create or replace function public.get_my_reports(p_status public.report_status default null, p_limit integer default 20, p_offset integer default 0)
returns table (
  id uuid, public_code text, title text, category_slug text, severity public.report_severity, status public.report_status,
  status_changed_at timestamptz, city text, locality text, address text, support_count integer, comment_count integer,
  image_count integer, is_anonymous boolean, moderation_state public.moderation_state, moderation_reason text,
  authority_id uuid, created_at timestamptz, updated_at timestamptz, resolved_at timestamptz
) language sql stable security definer set search_path = public as $$
  select r.id, r.public_code, r.title, r.category_slug, r.severity, r.status, r.status_changed_at,
         r.city, r.locality, r.address, r.support_count, r.comment_count, r.image_count,
         r.is_anonymous, r.moderation_state, r.moderation_reason, r.authority_id,
         r.created_at, r.updated_at, r.resolved_at
  from public.reports r
  where r.reporter_id = auth.uid()
    and (p_status is null or r.status = p_status)
  order by r.created_at desc
  limit least(greatest(p_limit, 1), 50) offset greatest(p_offset, 0);
$$;
revoke execute on function public.get_my_reports(public.report_status, integer, integer) from public, anon;
grant execute on function public.get_my_reports(public.report_status, integer, integer) to authenticated;

-- Trigger functions: never callable as RPCs
do $$
declare
  f text;
begin
  foreach f in array array[
    'bump_report_counter()', 'comments_before_insert()', 'comments_guard_update()', 'enforce_rate_limit()',
    'handle_new_user()', 'on_comment_insert()', 'on_report_update_insert()', 'on_status_history()',
    'on_submission_change()', 'on_support_insert()', 'profiles_guard()', 'reports_guard()', 'reports_guard_delete()',
    'touch_updated_at()'
  ] loop
    execute format('revoke execute on function public.%s from public, anon, authenticated', f);
  end loop;
end $$;

-- Action RPCs: signed-in users only (each also enforces role/ownership internally)
revoke execute on function public.admin_set_user_role(uuid, public.user_role, uuid) from public, anon;
revoke execute on function public.assign_report(uuid, uuid, uuid, text) from public, anon;
revoke execute on function public.change_report_status(uuid, public.report_status, text, text[]) from public, anon;
revoke execute on function public.confirm_external_submission(uuid, boolean, text) from public, anon;
revoke execute on function public.decide_duplicate(uuid, public.duplicate_decision) from public, anon;
revoke execute on function public.mark_notifications_read(uuid[]) from public, anon;
revoke execute on function public.moderate_content(text, uuid, public.moderation_state, text) from public, anon;
revoke execute on function public.record_external_submission(uuid, text, text, text) from public, anon;
revoke execute on function public.respond_to_info_request(uuid, text) from public, anon;
revoke execute on function public.verify_resolution(uuid, public.verification_verdict, text) from public, anon;
