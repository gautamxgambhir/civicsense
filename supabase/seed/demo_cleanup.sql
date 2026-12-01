-- Removes everything created by demo_seed.sql and demo_seed_more.sql.
-- Run `node supabase/seed/demo-photos/attach.js remove` first, so the demo
-- photos are deleted from storage too (rows alone would cascade, files would not).
-- Deleting the demo auth users cascades to their profiles, reports and
-- everything attached to those reports (images, history, submissions,
-- comments, supports, follows, saves, verifications, duplicates,
-- notifications), and to their supports/comments on other reports.
begin;
delete from auth.users
where email like '%@demo.civicsense.test'
  and raw_app_meta_data ->> 'civicsense_demo' = 'true';
commit;
