-- CivicSense: all migrations combined (generated from supabase/migrations). Paste into Supabase SQL Editor and Run.

-- ===== migrations/20261129000001_core_schema.sql =====
-- =====================================================================
-- CivicSense core schema
-- Relational model for civic issue reporting, authority routing,
-- community interaction, AI audit records, moderation and notifications.
--
-- Security model
--   * Every table has RLS enabled. Clients use the anon key + user JWT.
--   * Report creation and AI/authority records are written by the Next.js
--     server with the service role after validation; clients cannot insert
--     reports directly.
--   * Authority/staff actions go through SECURITY DEFINER RPCs that check
--     the caller's role and jurisdiction inside the database.
--   * Roles live in public.profiles and can only be changed by admins.
-- =====================================================================

create extension if not exists pg_trgm with schema extensions;

-- ---------------------------------------------------------------------
-- Enums
-- ---------------------------------------------------------------------
create type public.user_role as enum ('citizen', 'authority', 'moderator', 'admin');

create type public.report_status as enum (
  'draft', 'submitted', 'acknowledged', 'in_review', 'assigned', 'in_progress',
  'needs_info', 'resolved', 'verified', 'rejected', 'duplicate', 'closed'
);

create type public.report_severity as enum ('low', 'medium', 'high', 'critical');
create type public.report_urgency as enum ('routine', 'soon', 'urgent', 'emergency');
create type public.moderation_state as enum ('visible', 'pending_review', 'hidden', 'removed');
create type public.field_source as enum ('user', 'ai_accepted', 'ai_edited', 'system');
create type public.image_kind as enum ('evidence', 'resolution');

create type public.authority_level as enum (
  'national', 'state_department', 'state_utility', 'municipal_corporation',
  'municipal_council', 'development_authority', 'traffic_police', 'other'
);

create type public.submission_method as enum (
  'api', 'open311', 'web_portal', 'mobile_app', 'email', 'phone', 'in_person'
);

create type public.submission_state as enum (
  'not_routable',                 -- no registered authority for this location/category
  'awaiting_user_submission',     -- complaint prepared, user must file it on the official channel
  'redirected',                   -- user opened the official channel from CivicSense
  'pending',                      -- queued for a direct (API) submission
  'submitted_api',                -- authority integration accepted the complaint
  'reference_received',           -- an official ticket/reference number is recorded
  'confirmed',                    -- submission confirmed by authority staff or API response
  'status_synced',                -- status is being synced from the authority integration
  'manual_verification_required', -- reference could not be verified automatically
  'failed'                        -- direct submission failed
);

create type public.flag_reason as enum ('duplicate', 'spam', 'abusive', 'irrelevant', 'misleading', 'privacy', 'other');
create type public.flag_status as enum ('open', 'actioned', 'dismissed');
create type public.update_kind as enum ('note', 'info_request', 'info_response', 'assignment', 'resolution');
create type public.verification_verdict as enum ('confirmed', 'disputed');
create type public.duplicate_decision as enum ('pending', 'confirmed', 'rejected');

-- ---------------------------------------------------------------------
-- Generic helpers
-- ---------------------------------------------------------------------
create or replace function public.touch_updated_at()
returns trigger language plpgsql set search_path = public as $$
begin
  new.updated_at := now();
  return new;
end $$;

-- True when the request runs with the service role (trusted server code) or a
-- direct database session (migrations / SQL editor).
-- NOTE: current_user cannot be used here: inside SECURITY DEFINER functions it is
-- the function owner. The "role" setting reflects the role PostgREST switched to.
create or replace function public.is_service()
returns boolean language sql stable set search_path = public as $$
  select coalesce(auth.jwt() ->> 'role', '') = 'service_role'
      or coalesce(current_setting('role', true), 'none') in ('none', 'postgres', 'service_role', 'supabase_admin');
$$;

-- ---------------------------------------------------------------------
-- Reference data: categories
-- ---------------------------------------------------------------------
create table public.categories (
  slug              text primary key check (slug ~ '^[a-z][a-z0-9_]{1,40}$'),
  name              text not null,
  description       text not null default '',
  icon              text not null default 'circle-alert',   -- lucide icon name
  color             text not null default '#2DD4BF',
  department_type   text not null,                          -- matches authority_departments.department_type
  default_severity  public.report_severity not null default 'medium',
  sla_days          integer not null default 14 check (sla_days between 1 and 365),
  keywords          text[] not null default '{}',
  sort_order        integer not null default 100,
  is_active         boolean not null default true,
  created_at        timestamptz not null default now()
);

create table public.subcategories (
  slug          text primary key,
  category_slug text not null references public.categories(slug) on delete cascade,
  name          text not null,
  sort_order    integer not null default 100
);
create index subcategories_category_idx on public.subcategories(category_slug);

-- ---------------------------------------------------------------------
-- Authority registry
-- ---------------------------------------------------------------------
create table public.authorities (
  id               uuid primary key default gen_random_uuid(),
  slug             text not null unique check (slug ~ '^[a-z0-9-]{2,80}$'),
  name             text not null,
  short_name       text not null,
  level            public.authority_level not null,
  state            text,                       -- null = national
  district         text,
  cities           text[] not null default '{}', -- normalised lower-case names and aliases
  jurisdiction_note text not null default '',
  website_url      text,
  helpline         text,
  email            text,
  is_fallback      boolean not null default false, -- national/state catch-all channel
  is_active        boolean not null default true,
  contact_verified_at date,                   -- when the contact details were last checked by a human
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create index authorities_state_idx on public.authorities(lower(state));
create index authorities_cities_idx on public.authorities using gin(cities);
create trigger authorities_touch before update on public.authorities
  for each row execute function public.touch_updated_at();

create table public.authority_departments (
  id               uuid primary key default gen_random_uuid(),
  authority_id     uuid not null references public.authorities(id) on delete cascade,
  name             text not null,
  department_type  text not null,       -- roads, water, drainage, sanitation, electricity, traffic, general ...
  handles_categories text[] not null default '{}',
  email            text,
  helpline         text,
  is_active        boolean not null default true,
  created_at       timestamptz not null default now(),
  unique (authority_id, name)
);
create index authority_departments_authority_idx on public.authority_departments(authority_id);
create index authority_departments_handles_idx on public.authority_departments using gin(handles_categories);

create table public.authority_integrations (
  id                uuid primary key default gen_random_uuid(),
  authority_id      uuid not null references public.authorities(id) on delete cascade,
  adapter_key       text not null,          -- maps to a code adapter: web_portal, email, phone, open311, ...
  method            public.submission_method not null,
  label             text not null,
  official_url      text,
  api_endpoint      text,                   -- only for api/open311 adapters
  requires_auth     boolean not null default false,
  auth_type         text,                   -- e.g. api_key, oauth2
  credential_env    text,                   -- name of the server env var holding the credential (never the secret itself)
  required_fields   text[] not null default '{}',
  status_mapping    jsonb not null default '{}'::jsonb, -- external status -> internal report_status
  supports_status_sync boolean not null default false,
  config            jsonb not null default '{}'::jsonb, -- adapter config, e.g. {"jurisdiction_id": "...", "service_codes": {"pothole": "PTH"}}
  is_enabled        boolean not null default true,
  priority          integer not null default 100,
  notes             text not null default '',
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);
create index authority_integrations_authority_idx on public.authority_integrations(authority_id);
create trigger authority_integrations_touch before update on public.authority_integrations
  for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------------
-- Profiles
-- ---------------------------------------------------------------------
create table public.profiles (
  id            uuid primary key references auth.users(id) on delete cascade,
  username      text not null unique check (username ~ '^[a-z0-9_]{3,30}$'),
  display_name  text not null check (char_length(display_name) between 1 and 60),
  avatar_url    text,
  bio           text not null default '' check (char_length(bio) <= 280),
  home_city     text,
  home_state    text,
  role          public.user_role not null default 'citizen',
  authority_id  uuid references public.authorities(id) on delete set null,
  is_suspended  boolean not null default false,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  constraint authority_role_requires_authority
    check (role <> 'authority' or authority_id is not null)
);
create index profiles_authority_idx on public.profiles(authority_id) where authority_id is not null;
create trigger profiles_touch before update on public.profiles
  for each row execute function public.touch_updated_at();

create table public.notification_preferences (
  user_id          uuid primary key references public.profiles(id) on delete cascade,
  status_changes   boolean not null default true,
  comments         boolean not null default true,
  supports         boolean not null default true,
  followed_updates boolean not null default true,
  authority_updates boolean not null default true,
  email_digest     boolean not null default false,
  updated_at       timestamptz not null default now()
);

-- Role helpers (SECURITY DEFINER so they can be used inside RLS policies)
create or replace function public.current_app_role()
returns public.user_role language sql stable security definer set search_path = public as $$
  select coalesce((select role from public.profiles where id = auth.uid() and not is_suspended), 'citizen'::public.user_role);
$$;

create or replace function public.current_authority_id()
returns uuid language sql stable security definer set search_path = public as $$
  select authority_id from public.profiles
  where id = auth.uid() and role = 'authority' and not is_suspended;
$$;

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select public.current_app_role() = 'admin';
$$;

create or replace function public.is_moderator()
returns boolean language sql stable security definer set search_path = public as $$
  select public.current_app_role() in ('moderator', 'admin');
$$;

-- New auth user -> profile row
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  base_name text;
  candidate text;
  n integer := 0;
begin
  base_name := lower(regexp_replace(
    coalesce(new.raw_user_meta_data ->> 'username', split_part(coalesce(new.email, 'user'), '@', 1)),
    '[^a-zA-Z0-9_]', '', 'g'));
  if char_length(base_name) < 3 then base_name := 'citizen'; end if;
  base_name := left(base_name, 24);
  candidate := base_name;
  while exists (select 1 from public.profiles where username = candidate) loop
    n := n + 1;
    candidate := base_name || n::text;
  end loop;

  insert into public.profiles (id, username, display_name, home_city, home_state)
  values (
    new.id,
    candidate,
    left(coalesce(nullif(trim(new.raw_user_meta_data ->> 'display_name'), ''),
                  nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''),
                  candidate), 60),
    nullif(trim(new.raw_user_meta_data ->> 'home_city'), ''),
    nullif(trim(new.raw_user_meta_data ->> 'home_state'), '')
  );
  insert into public.notification_preferences (user_id) values (new.id);
  return new;
end $$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Prevent privilege escalation through profile updates
create or replace function public.profiles_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if public.is_service() or public.is_admin() then
    return new;
  end if;
  if new.role is distinct from old.role
     or new.authority_id is distinct from old.authority_id
     or new.is_suspended is distinct from old.is_suspended
     or new.id is distinct from old.id then
    raise exception 'Not allowed to change role, authority or suspension status'
      using errcode = '42501';
  end if;
  return new;
end $$;
create trigger profiles_guard_update before update on public.profiles
  for each row execute function public.profiles_guard();

-- ---------------------------------------------------------------------
-- Reports
-- ---------------------------------------------------------------------
create sequence public.report_code_seq start 1001;

create or replace function public.next_report_code()
returns text language sql volatile set search_path = public as $$
  select 'CS-' || to_char(now(), 'YY') || '-' || lpad(nextval('public.report_code_seq')::text, 6, '0');
$$;

create table public.reports (
  id                   uuid primary key default gen_random_uuid(),
  public_code          text not null unique default public.next_report_code(),
  reporter_id          uuid not null references public.profiles(id) on delete cascade,
  is_anonymous         boolean not null default false,
  reporter_public_id   uuid generated always as (case when is_anonymous then null else reporter_id end) stored,

  title                text not null check (char_length(title) between 8 and 140),
  description          text not null check (char_length(description) between 20 and 5000),
  category_slug        text not null references public.categories(slug),
  subcategory_slug     text references public.subcategories(slug),
  severity             public.report_severity not null default 'medium',
  urgency              public.report_urgency not null default 'routine',
  category_source      public.field_source not null default 'user',
  severity_source      public.field_source not null default 'user',
  title_source         public.field_source not null default 'user',

  status               public.report_status not null default 'submitted',
  status_changed_at    timestamptz not null default now(),

  latitude             double precision not null check (latitude between 6 and 38),     -- India bounding box
  longitude            double precision not null check (longitude between 68 and 98),
  location_source      text not null default 'manual' check (location_source in ('gps', 'search', 'manual', 'map')),
  location_accuracy_m  integer,
  address              text not null default '' check (char_length(address) <= 400),
  landmark             text not null default '' check (char_length(landmark) <= 200),
  locality             text,
  ward                 text,
  city                 text,
  district             text,
  state                text,
  pincode              text check (pincode is null or pincode ~ '^[1-9][0-9]{5}$'),

  authority_id         uuid references public.authorities(id) on delete set null,
  authority_department_id uuid references public.authority_departments(id) on delete set null,
  routing_confidence   numeric(4,3) check (routing_confidence between 0 and 1),
  routing_explanation  text,
  assigned_to          uuid references public.profiles(id) on delete set null,

  ai_summary           text,          -- AI-structured summary, never shown as user text
  ai_structured        jsonb,         -- what/where/impact extracted by AI (see report_ai_analyses for the audit trail)
  duplicate_of         uuid references public.reports(id) on delete set null,
  moderation_state     public.moderation_state not null default 'visible',
  moderation_reason    text,

  support_count        integer not null default 0 check (support_count >= 0),
  comment_count        integer not null default 0 check (comment_count >= 0),
  follower_count       integer not null default 0 check (follower_count >= 0),
  image_count          integer not null default 0 check (image_count >= 0),
  verify_confirm_count integer not null default 0,
  verify_dispute_count integer not null default 0,

  acknowledged_at      timestamptz,
  in_progress_at       timestamptz,
  resolved_at          timestamptz,
  verified_at          timestamptz,
  closed_at            timestamptz,
  sla_due_at           timestamptz,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),

  search_vector        tsvector generated always as (
    setweight(to_tsvector('simple', coalesce(title, '')), 'A') ||
    setweight(to_tsvector('simple', coalesce(locality, '') || ' ' || coalesce(city, '') || ' ' || coalesce(landmark, '')), 'B') ||
    setweight(to_tsvector('simple', coalesce(description, '')), 'C')
  ) stored
);

create index reports_feed_latest_idx on public.reports(created_at desc) where moderation_state = 'visible' and status <> 'draft';
create index reports_feed_support_idx on public.reports(support_count desc, created_at desc) where moderation_state = 'visible';
create index reports_category_idx on public.reports(category_slug, created_at desc);
create index reports_status_idx on public.reports(status, created_at desc);
create index reports_reporter_idx on public.reports(reporter_id, created_at desc);
create index reports_authority_idx on public.reports(authority_id, status, created_at desc);
create index reports_geo_idx on public.reports(latitude, longitude);
create index reports_city_idx on public.reports(lower(city));
create index reports_search_idx on public.reports using gin(search_vector);
create index reports_title_trgm_idx on public.reports using gin(title extensions.gin_trgm_ops);
create index reports_resolved_idx on public.reports(resolved_at desc) where status in ('resolved', 'verified');
create index reports_department_idx on public.reports(authority_department_id);
create index reports_assigned_idx on public.reports(assigned_to) where assigned_to is not null;
create index reports_duplicate_of_idx on public.reports(duplicate_of) where duplicate_of is not null;
create index reports_subcategory_idx on public.reports(subcategory_slug) where subcategory_slug is not null;
create trigger reports_touch before update on public.reports
  for each row execute function public.touch_updated_at();

-- The reporter identity of anonymous reports must never be readable by other users.
-- Column privileges hide reporter_id; reporter_public_id is null for anonymous reports.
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
revoke insert, delete on public.reports from anon, authenticated;
revoke update on public.reports from anon, authenticated;
grant update (title, description, landmark, is_anonymous) on public.reports to authenticated;
grant delete on public.reports to authenticated;

create or replace function public.can_manage_report(p_report_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.is_admin() or exists (
    select 1 from public.reports r
    where r.id = p_report_id
      and r.authority_id is not null
      and r.authority_id = public.current_authority_id()
  );
$$;

create or replace function public.is_report_owner(p_report_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.reports where id = p_report_id and reporter_id = auth.uid());
$$;

-- Visible to the public, or to the reporter, or to staff/managing authority
create or replace function public.can_view_report(p_report_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.reports r
    where r.id = p_report_id
      and (
        (r.moderation_state = 'visible' and r.status <> 'draft')
        or r.reporter_id = auth.uid()
        or public.is_moderator()
        or (r.authority_id is not null and r.authority_id = public.current_authority_id())
      )
  );
$$;

-- Reporters may only edit text fields while the report is still early in its lifecycle
create or replace function public.reports_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if public.is_service() or current_setting('civicsense.trusted_rpc', true) = 'on' then
    return new;
  end if;
  if old.reporter_id <> auth.uid() then
    raise exception 'Only the reporter can edit this report' using errcode = '42501';
  end if;
  if old.status not in ('submitted', 'needs_info') then
    raise exception 'This report can no longer be edited (status: %)', old.status using errcode = '42501';
  end if;
  return new;
end $$;
create trigger reports_guard_update before update on public.reports
  for each row execute function public.reports_guard();

create or replace function public.reports_guard_delete()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if public.is_service() or public.is_admin() then
    return old;
  end if;
  if old.reporter_id <> auth.uid() or old.status <> 'submitted' then
    raise exception 'Reports can only be withdrawn by their reporter before an authority acts on them'
      using errcode = '42501';
  end if;
  return old;
end $$;
create trigger reports_guard_delete before delete on public.reports
  for each row execute function public.reports_guard_delete();

-- The reporter's own reports (includes anonymous ones and those under moderation review)
create view public.my_reports with (security_invoker = false) as
  select r.id, r.public_code, r.title, r.category_slug, r.severity, r.status, r.status_changed_at,
         r.city, r.locality, r.address, r.support_count, r.comment_count, r.image_count,
         r.is_anonymous, r.moderation_state, r.moderation_reason, r.authority_id,
         r.created_at, r.updated_at, r.resolved_at
  from public.reports r
  where r.reporter_id = auth.uid();
revoke all on public.my_reports from anon;
grant select on public.my_reports to authenticated;

-- ---------------------------------------------------------------------
-- Report media
-- ---------------------------------------------------------------------
create table public.report_images (
  id            uuid primary key default gen_random_uuid(),
  report_id     uuid not null references public.reports(id) on delete cascade,
  uploader_id   uuid references public.profiles(id) on delete set null,
  kind          public.image_kind not null default 'evidence',
  storage_path  text not null unique,
  mime_type     text not null check (mime_type in ('image/jpeg', 'image/png', 'image/webp')),
  size_bytes    integer not null check (size_bytes between 1 and 8388608),
  width         integer,
  height        integer,
  blur_data_url text check (blur_data_url is null or (blur_data_url like 'data:image/%' and char_length(blur_data_url) <= 4096)),
  position      smallint not null default 0,
  created_at    timestamptz not null default now()
);
create index report_images_report_idx on public.report_images(report_id, kind, position);
create index report_images_uploader_idx on public.report_images(uploader_id);

-- ---------------------------------------------------------------------
-- AI audit trail
-- ---------------------------------------------------------------------
create table public.report_ai_analyses (
  id            uuid primary key default gen_random_uuid(),
  report_id     uuid references public.reports(id) on delete cascade,
  user_id       uuid references public.profiles(id) on delete set null,
  task          text not null check (task in ('intake', 'duplicate_rerank', 'moderation', 'resolution_check', 'comment_moderation')),
  provider      text not null,
  model         text,
  status        text not null check (status in ('success', 'failed', 'unavailable')),
  input_summary jsonb not null default '{}'::jsonb,   -- what was sent (no secrets, no raw images)
  output        jsonb,                               -- validated model output
  error         text,
  latency_ms    integer,
  created_at    timestamptz not null default now()
);
create index report_ai_analyses_report_idx on public.report_ai_analyses(report_id, created_at desc);
create index report_ai_analyses_user_idx on public.report_ai_analyses(user_id, created_at desc);

create table public.report_duplicates (
  id            uuid primary key default gen_random_uuid(),
  report_id     uuid not null references public.reports(id) on delete cascade,
  candidate_id  uuid not null references public.reports(id) on delete cascade,
  similarity    numeric(4,3) not null check (similarity between 0 and 1),
  distance_m    integer,
  method        text not null check (method in ('geo_text', 'ai_rerank')),
  rationale     text,
  decision      public.duplicate_decision not null default 'pending',
  decided_by    uuid references public.profiles(id) on delete set null,
  decided_at    timestamptz,
  created_at    timestamptz not null default now(),
  unique (report_id, candidate_id),
  check (report_id <> candidate_id)
);
create index report_duplicates_candidate_idx on public.report_duplicates(candidate_id);

-- ---------------------------------------------------------------------
-- Authority submissions & lifecycle
-- ---------------------------------------------------------------------
create table public.report_authority_submissions (
  id                 uuid primary key default gen_random_uuid(),
  report_id          uuid not null references public.reports(id) on delete cascade,
  authority_id       uuid references public.authorities(id) on delete set null,
  integration_id     uuid references public.authority_integrations(id) on delete set null,
  method             public.submission_method,
  state              public.submission_state not null,
  complaint_text     text,                 -- structured complaint prepared for the official channel
  official_url       text,
  external_reference text check (external_reference is null or char_length(external_reference) between 3 and 80),
  external_url       text,
  external_status    text,
  response           jsonb,                -- raw integration response (api/open311 only)
  error              text,
  attempted_at       timestamptz,
  submitted_at       timestamptz,
  confirmed_at       timestamptz,
  confirmed_by       uuid references public.profiles(id) on delete set null,
  last_synced_at     timestamptz,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);
create index report_authority_submissions_report_idx on public.report_authority_submissions(report_id, created_at desc);
create index report_authority_submissions_authority_idx on public.report_authority_submissions(authority_id);
create index report_authority_submissions_integration_idx on public.report_authority_submissions(integration_id);
create trigger report_authority_submissions_touch before update on public.report_authority_submissions
  for each row execute function public.touch_updated_at();

create table public.report_status_history (
  id           uuid primary key default gen_random_uuid(),
  report_id    uuid not null references public.reports(id) on delete cascade,
  from_status  public.report_status,
  to_status    public.report_status not null,
  changed_by   uuid references public.profiles(id) on delete set null,
  actor_role   text not null check (actor_role in ('citizen', 'authority', 'moderator', 'admin', 'system', 'integration')),
  source       text not null default 'civicsense' check (source in ('civicsense', 'external_sync')),
  note         text check (note is null or char_length(note) <= 2000),
  created_at   timestamptz not null default now()
);
create index report_status_history_report_idx on public.report_status_history(report_id, created_at);

create table public.report_updates (
  id          uuid primary key default gen_random_uuid(),
  report_id   uuid not null references public.reports(id) on delete cascade,
  author_id   uuid references public.profiles(id) on delete set null,
  kind        public.update_kind not null,
  body        text not null check (char_length(body) between 1 and 3000),
  is_public   boolean not null default true,
  created_at  timestamptz not null default now()
);
create index report_updates_report_idx on public.report_updates(report_id, created_at);

create table public.report_verifications (
  report_id   uuid not null references public.reports(id) on delete cascade,
  user_id     uuid not null references public.profiles(id) on delete cascade,
  verdict     public.verification_verdict not null,
  note        text check (note is null or char_length(note) <= 500),
  created_at  timestamptz not null default now(),
  primary key (report_id, user_id)
);

-- ---------------------------------------------------------------------
-- Community
-- ---------------------------------------------------------------------
create table public.comments (
  id               uuid primary key default gen_random_uuid(),
  report_id        uuid not null references public.reports(id) on delete cascade,
  author_id        uuid not null references public.profiles(id) on delete cascade,
  parent_id        uuid references public.comments(id) on delete cascade,
  body             text not null check (char_length(trim(body)) between 1 and 2000),
  is_official      boolean not null default false,
  moderation_state public.moderation_state not null default 'visible',
  edited_at        timestamptz,
  created_at       timestamptz not null default now()
);
create index comments_report_idx on public.comments(report_id, created_at);
create index comments_author_idx on public.comments(author_id, created_at desc);
create index comments_parent_idx on public.comments(parent_id) where parent_id is not null;

create table public.report_supports (
  report_id  uuid not null references public.reports(id) on delete cascade,
  user_id    uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (report_id, user_id)
);
create index report_supports_user_idx on public.report_supports(user_id, created_at desc);
create index report_supports_recent_idx on public.report_supports(created_at desc, report_id);

create table public.report_follows (
  report_id  uuid not null references public.reports(id) on delete cascade,
  user_id    uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (report_id, user_id)
);
create index report_follows_user_idx on public.report_follows(user_id, created_at desc);

create table public.saved_reports (
  report_id  uuid not null references public.reports(id) on delete cascade,
  user_id    uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (report_id, user_id)
);
create index saved_reports_user_idx on public.saved_reports(user_id, created_at desc);

create table public.content_flags (
  id           uuid primary key default gen_random_uuid(),
  reporter_id  uuid not null references public.profiles(id) on delete cascade,
  target_type  text not null check (target_type in ('report', 'comment')),
  target_id    uuid not null,
  reason       public.flag_reason not null,
  details      text check (details is null or char_length(details) <= 1000),
  duplicate_of uuid references public.reports(id) on delete set null,
  status       public.flag_status not null default 'open',
  reviewed_by  uuid references public.profiles(id) on delete set null,
  reviewed_at  timestamptz,
  created_at   timestamptz not null default now(),
  unique (reporter_id, target_type, target_id)
);
create index content_flags_open_idx on public.content_flags(status, created_at desc);
create index content_flags_target_idx on public.content_flags(target_type, target_id);

-- ---------------------------------------------------------------------
-- Notifications & audit
-- ---------------------------------------------------------------------
create table public.notifications (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references public.profiles(id) on delete cascade,
  type       text not null check (type in (
               'report_submitted', 'status_changed', 'comment', 'reply', 'support_milestone',
               'submission_update', 'info_requested', 'resolved', 'verification', 'moderation', 'assigned')),
  report_id  uuid references public.reports(id) on delete cascade,
  actor_id   uuid references public.profiles(id) on delete set null,
  title      text not null,
  body       text not null default '',
  read_at    timestamptz,
  created_at timestamptz not null default now()
);
create index notifications_user_idx on public.notifications(user_id, created_at desc);
create index notifications_unread_idx on public.notifications(user_id) where read_at is null;
create index notifications_report_idx on public.notifications(report_id);

create table public.audit_logs (
  id          bigint generated always as identity primary key,
  actor_id    uuid,
  action      text not null,
  entity_type text not null,
  entity_id   uuid,
  metadata    jsonb not null default '{}'::jsonb,
  created_at  timestamptz not null default now()
);
create index audit_logs_entity_idx on public.audit_logs(entity_type, entity_id, created_at desc);

create or replace function public.write_audit(p_action text, p_entity_type text, p_entity_id uuid, p_metadata jsonb default '{}'::jsonb)
returns void language sql security definer set search_path = public as $$
  insert into public.audit_logs(actor_id, action, entity_type, entity_id, metadata)
  values (auth.uid(), p_action, p_entity_type, p_entity_id, coalesce(p_metadata, '{}'::jsonb));
$$;
revoke execute on function public.write_audit(text, text, uuid, jsonb) from public, anon, authenticated;

-- ===== migrations/20261129000002_logic_and_policies.sql =====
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

-- ===== migrations/20261129000003_reference_data.sql =====
-- =====================================================================
-- CivicSense reference data: categories and the Indian authority registry.
--
-- This is production reference data, not demo content. Contact details are
-- the official public websites / helplines of each body. contact_verified_at
-- is intentionally NULL: an operator must confirm each channel before setting
-- it, and the UI tells citizens to confirm details on the official site.
--
-- No Indian civic body listed here exposes a public complaint-filing API, so
-- every integration is a web_portal or phone channel. Direct API (api/open311)
-- adapters exist in code and can be enabled per authority once access exists.
-- =====================================================================

insert into public.categories (slug, name, description, icon, color, department_type, default_severity, sla_days, keywords, sort_order) values
  ('pothole',               'Pothole',                 'Potholes and craters on roads',                            'construction',   '#F59E0B', 'roads',        'high',   7,  array['pothole','crater','gaddha','road hole'], 10),
  ('road_damage',           'Damaged road / footpath', 'Broken road surface, footpaths, speed breakers, manholes', 'traffic-cone',   '#FB923C', 'roads',        'medium', 14, array['road','footpath','pavement','manhole','speed breaker'], 20),
  ('water_leakage',         'Water leakage',           'Leaking or burst water pipelines',                         'droplets',       '#38BDF8', 'water',        'high',   3,  array['leak','pipeline','burst','water wastage'], 30),
  ('water_supply',          'Water supply',            'No supply, low pressure or contaminated water',            'glass-water',    '#0EA5E9', 'water',        'high',   3,  array['no water','supply','pressure','dirty water','contaminated'], 40),
  ('drainage',              'Drainage & sewage',       'Blocked drains, open manholes, sewage overflow',           'waves',          '#22D3EE', 'drainage',     'high',   5,  array['drain','sewage','gutter','nala','overflow','manhole'], 50),
  ('flooding',              'Waterlogging',            'Waterlogged roads and flooding after rain',                'cloud-rain',     '#60A5FA', 'drainage',     'high',   2,  array['flood','waterlogging','rain','stagnant water'], 60),
  ('waste',                 'Garbage & waste',         'Uncollected garbage, dumping, overflowing bins',           'trash-2',        '#A3E635', 'sanitation',   'medium', 3,  array['garbage','waste','dump','bin','kachra','debris'], 70),
  ('sanitation',            'Public sanitation',       'Public toilets, open urination, dead animals, cleanliness','spray-can',      '#84CC16', 'sanitation',   'medium', 5,  array['toilet','urinal','sanitation','dead animal','cleanliness'], 80),
  ('streetlight',           'Streetlight',             'Streetlights not working or damaged poles',                'lightbulb',      '#FACC15', 'streetlights', 'medium', 7,  array['streetlight','light','lamp','pole','dark'], 90),
  ('signage',               'Road signs & markings',   'Missing or damaged signboards, faded road markings',       'signpost',       '#F472B6', 'traffic',      'low',    21, array['sign','signboard','marking','zebra crossing'], 100),
  ('traffic',               'Traffic & signals',       'Broken traffic signals, illegal parking, congestion points','car', '#EF4444', 'traffic',      'medium', 7,  array['signal','traffic','parking','jam'], 110),
  ('tree_hazard',           'Trees & parks',           'Fallen trees, dangerous branches, park maintenance',       'trees',          '#4ADE80', 'parks',        'medium', 7,  array['tree','branch','park','garden'], 120),
  ('public_infrastructure', 'Public infrastructure',   'Bus stops, benches, public buildings, encroachments',      'landmark',       '#A78BFA', 'general',      'medium', 21, array['bus stop','bench','encroachment','public property','wall'], 130),
  ('other',                 'Other civic issue',       'Anything else that the civic body should know about',      'circle-help',    '#94A3B8', 'general',      'low',    30, array[]::text[], 999)
on conflict (slug) do update set
  name = excluded.name, description = excluded.description, icon = excluded.icon, color = excluded.color,
  department_type = excluded.department_type, default_severity = excluded.default_severity,
  sla_days = excluded.sla_days, keywords = excluded.keywords, sort_order = excluded.sort_order;

insert into public.subcategories (slug, category_slug, name, sort_order) values
  ('pothole_single',      'pothole',       'Single pothole', 10),
  ('pothole_cluster',     'pothole',       'Stretch with many potholes', 20),
  ('road_surface',        'road_damage',   'Broken road surface', 10),
  ('footpath',            'road_damage',   'Damaged or blocked footpath', 20),
  ('manhole_cover',       'road_damage',   'Missing / broken manhole cover', 30),
  ('pipeline_burst',      'water_leakage', 'Burst pipeline', 10),
  ('valve_leak',          'water_leakage', 'Leaking valve or connection', 20),
  ('no_supply',           'water_supply',  'No water supply', 10),
  ('contaminated',        'water_supply',  'Contaminated water', 20),
  ('blocked_drain',       'drainage',      'Blocked drain', 10),
  ('sewage_overflow',     'drainage',      'Sewage overflow', 20),
  ('open_drain',          'drainage',      'Open / uncovered drain', 30),
  ('uncollected',         'waste',         'Garbage not collected', 10),
  ('illegal_dumping',     'waste',         'Illegal dumping / debris', 20),
  ('burning',             'waste',         'Garbage burning', 30),
  ('light_off',           'streetlight',   'Light not working', 10),
  ('pole_damaged',        'streetlight',   'Damaged / leaning pole', 20),
  ('signal_failure',      'traffic',       'Traffic signal not working', 10),
  ('illegal_parking',     'traffic',       'Illegal parking', 20),
  ('fallen_tree',         'tree_hazard',   'Fallen tree', 10),
  ('encroachment',        'public_infrastructure', 'Encroachment on public space', 10),
  ('bus_stop',            'public_infrastructure', 'Damaged bus stop', 20)
on conflict (slug) do nothing;

-- ---------------------------------------------------------------------
-- Authorities
-- ---------------------------------------------------------------------
insert into public.authorities (slug, name, short_name, level, state, district, cities, jurisdiction_note, website_url, helpline, is_fallback) values
  ('cpgrams', 'Centralised Public Grievance Redress and Monitoring System', 'CPGRAMS', 'national', null, null, '{}',
   'National grievance portal run by DARPG. Grievances are forwarded to the concerned ministry, state or local body. Used when no city-level body is registered for a location.',
   'https://pgportal.gov.in/', null, true),
  ('nhai', 'National Highways Authority of India', 'NHAI', 'national', null, null, '{}',
   'Responsible for National Highways (NH). Used for road defects on roads identified as National Highways.',
   'https://nhai.gov.in/', '1033', false),

  ('mcgm', 'Brihanmumbai Municipal Corporation', 'BMC', 'municipal_corporation', 'Maharashtra', 'Mumbai',
   array['mumbai','greater mumbai','brihanmumbai','bombay','mumbai suburban','mumbai city'],
   'Civic body for Greater Mumbai, including roads, storm water drains, solid waste, water supply and street lighting.',
   'https://portal.mcgm.gov.in/', '1916', false),

  ('mcd', 'Municipal Corporation of Delhi', 'MCD', 'municipal_corporation', 'Delhi', null,
   array['delhi','new delhi','north delhi','south delhi','east delhi','west delhi','central delhi','shahdara'],
   'Civic body for most of Delhi. Areas under NDMC or the Delhi Cantonment Board have separate bodies; arterial roads may be under PWD Delhi.',
   'https://mcdonline.nic.in/', '155305', false),
  ('djb', 'Delhi Jal Board', 'DJB', 'state_utility', 'Delhi', null,
   array['delhi','new delhi','north delhi','south delhi','east delhi','west delhi','central delhi','shahdara'],
   'Water supply and sewerage for the National Capital Territory of Delhi.',
   'https://delhijalboard.delhi.gov.in/', '1916', false),
  ('delhi-traffic-police', 'Delhi Traffic Police', 'Delhi Traffic Police', 'traffic_police', 'Delhi', null,
   array['delhi','new delhi','north delhi','south delhi','east delhi','west delhi','central delhi','shahdara'],
   'Traffic signals, enforcement and traffic management in Delhi.',
   'https://traffic.delhipolice.gov.in/', null, false),

  ('gba', 'Greater Bengaluru Authority (formerly BBMP)', 'GBA / BBMP', 'municipal_corporation', 'Karnataka', 'Bengaluru Urban',
   array['bengaluru','bangalore','bengaluru urban','bangalore urban'],
   'Civic administration for Bengaluru: roads, storm water drains, solid waste, street lighting and trees. Water and sewerage are handled by BWSSB.',
   'https://site.bbmp.gov.in/', '1533', false),
  ('bwssb', 'Bangalore Water Supply and Sewerage Board', 'BWSSB', 'state_utility', 'Karnataka', 'Bengaluru Urban',
   array['bengaluru','bangalore','bengaluru urban','bangalore urban'],
   'Water supply and sewerage for Bengaluru.',
   'https://bwssb.karnataka.gov.in/', '1916', false),
  ('bengaluru-traffic-police', 'Bengaluru Traffic Police', 'BTP', 'traffic_police', 'Karnataka', 'Bengaluru Urban',
   array['bengaluru','bangalore','bengaluru urban','bangalore urban'],
   'Traffic signals, enforcement and traffic management in Bengaluru.',
   'https://btp.karnataka.gov.in/', null, false),

  ('ghmc', 'Greater Hyderabad Municipal Corporation', 'GHMC', 'municipal_corporation', 'Telangana', 'Hyderabad',
   array['hyderabad','secunderabad','greater hyderabad'],
   'Civic body for Greater Hyderabad: roads, drains, sanitation, street lighting.',
   'https://www.ghmc.gov.in/', '155304', false),
  ('hmwssb', 'Hyderabad Metropolitan Water Supply and Sewerage Board', 'HMWSSB', 'state_utility', 'Telangana', 'Hyderabad',
   array['hyderabad','secunderabad','greater hyderabad'],
   'Water supply and sewerage for Hyderabad.',
   'https://www.hyderabadwater.gov.in/', '155313', false),

  ('gcc', 'Greater Chennai Corporation', 'GCC', 'municipal_corporation', 'Tamil Nadu', 'Chennai',
   array['chennai','madras','greater chennai'],
   'Civic body for Chennai: roads, storm water drains, solid waste, street lighting.',
   'https://chennaicorporation.gov.in/', '1913', false),
  ('cmwssb', 'Chennai Metropolitan Water Supply and Sewerage Board', 'Chennai Metrowater', 'state_utility', 'Tamil Nadu', 'Chennai',
   array['chennai','madras','greater chennai'],
   'Water supply and sewerage for Chennai.',
   'https://chennaimetrowater.tn.gov.in/', null, false),

  ('kmc', 'Kolkata Municipal Corporation', 'KMC', 'municipal_corporation', 'West Bengal', 'Kolkata',
   array['kolkata','calcutta'],
   'Civic body for Kolkata, including water supply, drainage, roads and conservancy.',
   'https://www.kmcgov.in/', null, false),

  ('pmc', 'Pune Municipal Corporation', 'PMC', 'municipal_corporation', 'Maharashtra', 'Pune',
   array['pune','poona'],
   'Civic body for Pune city including water supply, roads, drainage and solid waste. Pimpri-Chinchwad has a separate corporation.',
   'https://www.pmc.gov.in/', null, false),

  ('amc', 'Amdavad Municipal Corporation', 'AMC', 'municipal_corporation', 'Gujarat', 'Ahmedabad',
   array['ahmedabad','amdavad'],
   'Civic body for Ahmedabad including water supply, roads, drainage and solid waste.',
   'https://ahmedabadcity.gov.in/', '155303', false)
on conflict (slug) do update set
  name = excluded.name, short_name = excluded.short_name, level = excluded.level, state = excluded.state,
  district = excluded.district, cities = excluded.cities, jurisdiction_note = excluded.jurisdiction_note,
  website_url = excluded.website_url, helpline = excluded.helpline, is_fallback = excluded.is_fallback;

-- ---------------------------------------------------------------------
-- Departments
-- ---------------------------------------------------------------------
with dept(authority_slug, name, department_type, handles) as (values
  ('cpgrams', 'Public Grievances', 'general',
     array['pothole','road_damage','water_leakage','water_supply','drainage','flooding','waste','sanitation','streetlight','signage','traffic','tree_hazard','public_infrastructure','other']),
  ('nhai', 'Highway Operations', 'roads', array['pothole','road_damage','signage']),

  -- Municipal corporations that also run water supply
  ('mcgm', 'Roads & Traffic', 'roads', array['pothole','road_damage','signage']),
  ('mcgm', 'Storm Water Drains', 'drainage', array['drainage','flooding']),
  ('mcgm', 'Solid Waste Management', 'sanitation', array['waste','sanitation']),
  ('mcgm', 'Hydraulic Engineering (Water Supply)', 'water', array['water_leakage','water_supply']),
  ('mcgm', 'Street Lighting', 'streetlights', array['streetlight']),
  ('mcgm', 'Gardens & Tree Authority', 'parks', array['tree_hazard']),
  ('mcgm', 'Ward Office', 'general', array['traffic','public_infrastructure','other']),

  ('kmc', 'Roads', 'roads', array['pothole','road_damage','signage']),
  ('kmc', 'Drainage & Sewerage', 'drainage', array['drainage','flooding']),
  ('kmc', 'Solid Waste Management', 'sanitation', array['waste','sanitation']),
  ('kmc', 'Water Supply', 'water', array['water_leakage','water_supply']),
  ('kmc', 'Lighting', 'streetlights', array['streetlight']),
  ('kmc', 'Parks & Squares', 'parks', array['tree_hazard']),
  ('kmc', 'Borough Office', 'general', array['traffic','public_infrastructure','other']),

  ('pmc', 'Road Department', 'roads', array['pothole','road_damage','signage']),
  ('pmc', 'Drainage Department', 'drainage', array['drainage','flooding']),
  ('pmc', 'Solid Waste Management', 'sanitation', array['waste','sanitation']),
  ('pmc', 'Water Supply Department', 'water', array['water_leakage','water_supply']),
  ('pmc', 'Electrical Department', 'streetlights', array['streetlight']),
  ('pmc', 'Garden Department', 'parks', array['tree_hazard']),
  ('pmc', 'Ward Office', 'general', array['traffic','public_infrastructure','other']),

  ('amc', 'Engineering (Roads)', 'roads', array['pothole','road_damage','signage']),
  ('amc', 'Drainage', 'drainage', array['drainage','flooding']),
  ('amc', 'Solid Waste Management', 'sanitation', array['waste','sanitation']),
  ('amc', 'Water Supply', 'water', array['water_leakage','water_supply']),
  ('amc', 'Light Department', 'streetlights', array['streetlight']),
  ('amc', 'Parks & Gardens', 'parks', array['tree_hazard']),
  ('amc', 'Ward Office', 'general', array['traffic','public_infrastructure','other']),

  -- Municipal corporations with separate water boards
  ('mcd', 'Engineering (Roads)', 'roads', array['pothole','road_damage','signage']),
  ('mcd', 'Engineering (Drains)', 'drainage', array['drainage','flooding']),
  ('mcd', 'Department of Environment Management Services', 'sanitation', array['waste','sanitation']),
  ('mcd', 'Electrical (Street Lighting)', 'streetlights', array['streetlight']),
  ('mcd', 'Horticulture', 'parks', array['tree_hazard']),
  ('mcd', 'Zonal Office', 'general', array['traffic','public_infrastructure','other']),
  ('djb', 'Water Supply', 'water', array['water_leakage','water_supply']),
  ('djb', 'Sewerage', 'drainage', array['drainage']),
  ('delhi-traffic-police', 'Traffic Management', 'traffic', array['traffic','signage']),

  ('gba', 'Road Infrastructure', 'roads', array['pothole','road_damage','signage']),
  ('gba', 'Storm Water Drains', 'drainage', array['drainage','flooding']),
  ('gba', 'Solid Waste Management', 'sanitation', array['waste','sanitation']),
  ('gba', 'Electrical (Street Lighting)', 'streetlights', array['streetlight']),
  ('gba', 'Forest Cell', 'parks', array['tree_hazard']),
  ('gba', 'Ward Office', 'general', array['public_infrastructure','other']),
  ('bwssb', 'Water Supply', 'water', array['water_leakage','water_supply']),
  ('bwssb', 'Sewerage', 'drainage', array['drainage']),
  ('bengaluru-traffic-police', 'Traffic Management', 'traffic', array['traffic','signage']),

  ('ghmc', 'Engineering (Roads)', 'roads', array['pothole','road_damage','signage']),
  ('ghmc', 'Storm Water Drains', 'drainage', array['drainage','flooding']),
  ('ghmc', 'Sanitation', 'sanitation', array['waste','sanitation']),
  ('ghmc', 'Street Lighting', 'streetlights', array['streetlight']),
  ('ghmc', 'Urban Biodiversity', 'parks', array['tree_hazard']),
  ('ghmc', 'Circle Office', 'general', array['traffic','public_infrastructure','other']),
  ('hmwssb', 'Water Supply', 'water', array['water_leakage','water_supply']),
  ('hmwssb', 'Sewerage', 'drainage', array['drainage']),

  ('gcc', 'Bus Route Roads & Interior Roads', 'roads', array['pothole','road_damage','signage']),
  ('gcc', 'Storm Water Drains', 'drainage', array['drainage','flooding']),
  ('gcc', 'Solid Waste Management', 'sanitation', array['waste','sanitation']),
  ('gcc', 'Electrical (Street Lighting)', 'streetlights', array['streetlight']),
  ('gcc', 'Parks', 'parks', array['tree_hazard']),
  ('gcc', 'Zonal Office', 'general', array['traffic','public_infrastructure','other']),
  ('cmwssb', 'Water Supply', 'water', array['water_leakage','water_supply']),
  ('cmwssb', 'Sewerage', 'drainage', array['drainage'])
)
insert into public.authority_departments (authority_id, name, department_type, handles_categories)
select a.id, d.name, d.department_type, d.handles
from dept d join public.authorities a on a.slug = d.authority_slug
on conflict (authority_id, name) do update set
  department_type = excluded.department_type, handles_categories = excluded.handles_categories;

-- ---------------------------------------------------------------------
-- Integrations: official channels (no fabricated APIs)
-- ---------------------------------------------------------------------
insert into public.authority_integrations (authority_id, adapter_key, method, label, official_url, required_fields, priority, notes)
select a.id, 'web_portal', 'web_portal', 'Official complaint portal', a.website_url,
       array['name','mobile','location','description'], 10,
       'Citizen files the prepared complaint on the official website and records the reference number in CivicSense.'
from public.authorities a
where a.website_url is not null
  and not exists (select 1 from public.authority_integrations i where i.authority_id = a.id and i.adapter_key = 'web_portal');

insert into public.authority_integrations (authority_id, adapter_key, method, label, official_url, priority, notes)
select a.id, 'phone', 'phone', 'Helpline ' || a.helpline, 'tel:' || a.helpline, 20,
       'Citizen calls the official helpline, reads out the prepared complaint and records the complaint number.'
from public.authorities a
where a.helpline is not null
  and not exists (select 1 from public.authority_integrations i where i.authority_id = a.id and i.adapter_key = 'phone');

-- ===== migrations/20261129000004_hardening.sql =====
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

-- ===== migrations/20261130000005_citizen_tracking.sql =====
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

-- ===== migrations/20261130000006_orphan_uploads.sql =====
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

-- ===== migrations/20261201000007_anonymous_actor_privacy.sql =====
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

-- ===== migrations/20261201000008_ai_refine_task.sql =====
-- "Refine with AI": rewrites a citizen's description into a formal complaint.
-- Every AI call is audited, so the audit table must accept the new task name.
alter table public.report_ai_analyses drop constraint if exists report_ai_analyses_task_check;
alter table public.report_ai_analyses add constraint report_ai_analyses_task_check
  check (task in ('intake', 'duplicate_rerank', 'moderation', 'resolution_check', 'comment_moderation', 'refine_description'));

-- ===== migrations/20261204000009_report_client_request_id.sql =====
-- Safe retries for "Submit report" (used by the Android app).
-- A client picks one random id per report and sends it with every submit attempt.
-- The same (reporter, client_request_id) pair can create at most one report, so a
-- retry after a dropped connection returns the first report instead of a duplicate.
-- Clients have no column grant on this field; only the server (service role) uses it.
alter table public.reports add column if not exists client_request_id uuid;

create unique index if not exists reports_reporter_client_request_uidx
  on public.reports (reporter_id, client_request_id)
  where client_request_id is not null;
