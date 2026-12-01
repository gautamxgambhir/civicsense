-- =====================================================================
-- Citizen-side tracking (no authority dashboard in this release).
--  * The reporter records what the official channel told them
--    (acknowledged / in progress / resolved). Stored as a citizen action,
--    and shown in the UI as "reported by the reporter", never as an
--    authority statement.
--  * The reporter may upload "after" photos as resolution evidence.
--  * Escalation submissions are created by the server (service role).
-- =====================================================================

create or replace function public.reporter_status_update(
  p_report_id uuid, p_status public.report_status, p_note text, p_resolution_paths text[] default null
) returns void language plpgsql security definer set search_path = public as $$
declare
  v_from public.report_status;
  v_path text;
  v_pos smallint := 0;
begin
  if not public.is_report_owner(p_report_id) then
    raise exception 'Only the reporter can post updates from the official channel' using errcode = '42501';
  end if;
  if p_status not in ('acknowledged', 'in_progress', 'resolved') then
    raise exception 'Reporters can record: acknowledged, in progress or resolved' using errcode = '22023';
  end if;
  if coalesce(char_length(trim(p_note)), 0) < 5 then
    raise exception 'Say what the authority told you (at least a few words)' using errcode = '22023';
  end if;
  select status into v_from from public.reports where id = p_report_id;
  if not public.is_valid_status_transition(v_from, p_status) then
    raise exception 'This update does not fit the current status (%)', public.status_label(v_from) using errcode = '22023';
  end if;

  if p_resolution_paths is not null then
    foreach v_path in array p_resolution_paths loop
      if v_path !~ ('^resolution/' || p_report_id::text || '/[A-Za-z0-9._-]+$') then
        raise exception 'Invalid evidence path' using errcode = '22023';
      end if;
      insert into public.report_images(report_id, uploader_id, kind, storage_path, mime_type, size_bytes, position)
      select p_report_id, auth.uid(), 'resolution', o.name,
             coalesce(o.metadata ->> 'mimetype', 'image/jpeg'),
             greatest(coalesce((o.metadata ->> 'size')::int, 1), 1), v_pos
      from storage.objects o
      where o.bucket_id = 'report-media' and o.name = v_path
      on conflict (storage_path) do nothing;
      if not found then
        raise exception 'Photo not found in storage: %', v_path using errcode = '22023';
      end if;
      v_pos := v_pos + 1;
    end loop;
  end if;

  perform public._apply_status(p_report_id, p_status, auth.uid(), 'citizen',
    'Reported by the reporter from the official channel: ' || trim(p_note));
  if p_status = 'resolved' then
    insert into public.report_updates(report_id, author_id, kind, body)
    values (p_report_id, auth.uid(), 'resolution', trim(p_note));
  end if;
end $$;
revoke execute on function public.reporter_status_update(uuid, public.report_status, text, text[]) from public, anon;
grant execute on function public.reporter_status_update(uuid, public.report_status, text, text[]) to authenticated;

-- Reporter may upload "after" photos for their own report
drop policy if exists report_media_insert_resolution on storage.objects;
create policy report_media_insert_resolution on storage.objects for insert to authenticated with check (
  bucket_id = 'report-media'
  and (storage.foldername(name))[1] = 'resolution'
  and (storage.foldername(name))[2] ~ '^[0-9a-f-]{36}$'
  and (public.can_manage_report(((storage.foldername(name))[2])::uuid)
       or public.is_report_owner(((storage.foldername(name))[2])::uuid))
);
-- ...and remove their own not-yet-attached uploads (resolution folder of own report)
drop policy if exists report_media_delete_own on storage.objects;
create policy report_media_delete_own on storage.objects for delete to authenticated using (
  bucket_id = 'report-media'
  and not exists (select 1 from public.report_images ri where ri.storage_path = storage.objects.name)
  and (
    ((storage.foldername(name))[1] = 'evidence' and (storage.foldername(name))[2] = auth.uid()::text)
    or ((storage.foldername(name))[1] = 'resolution' and (storage.foldername(name))[2] ~ '^[0-9a-f-]{36}$'
        and public.is_report_owner(((storage.foldername(name))[2])::uuid))
  )
);
