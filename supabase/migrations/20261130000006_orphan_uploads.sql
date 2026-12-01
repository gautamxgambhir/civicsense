-- Photos uploaded during an abandoned report draft are never attached to a report.
-- The cron endpoint /api/cron/cleanup-uploads lists them with this function and
-- removes them through the Storage API (service role only).
create or replace function public.list_orphan_uploads(p_older_than_hours integer default 24, p_limit integer default 500)
returns table (name text) language sql stable security definer set search_path = public, storage as $$
  select o.name
  from storage.objects o
  where o.bucket_id = 'report-media'
    and o.created_at < now() - make_interval(hours => greatest(p_older_than_hours, 1))
    and not exists (select 1 from public.report_images ri where ri.storage_path = o.name)
  order by o.created_at
  limit least(greatest(p_limit, 1), 1000);
$$;
revoke execute on function public.list_orphan_uploads(integer, integer) from public, anon, authenticated;
grant execute on function public.list_orphan_uploads(integer, integer) to service_role;
