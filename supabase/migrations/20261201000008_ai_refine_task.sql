-- "Refine with AI": rewrites a citizen's description into a formal complaint.
-- Every AI call is audited, so the audit table must accept the new task name.
alter table public.report_ai_analyses drop constraint if exists report_ai_analyses_task_check;
alter table public.report_ai_analyses add constraint report_ai_analyses_task_check
  check (task in ('intake', 'duplicate_rerank', 'moderation', 'resolution_check', 'comment_moderation', 'refine_description'));
