-- Safe retries for "Submit report" (used by the Android app).
-- A client picks one random id per report and sends it with every submit attempt.
-- The same (reporter, client_request_id) pair can create at most one report, so a
-- retry after a dropped connection returns the first report instead of a duplicate.
-- Clients have no column grant on this field; only the server (service role) uses it.
alter table public.reports add column if not exists client_request_id uuid;

create unique index if not exists reports_reporter_client_request_uidx
  on public.reports (reporter_id, client_request_id)
  where client_request_id is not null;
