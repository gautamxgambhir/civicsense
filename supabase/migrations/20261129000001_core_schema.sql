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
