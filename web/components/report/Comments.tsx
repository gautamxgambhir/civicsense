'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import toast from 'react-hot-toast';
import { BadgeCheck, CornerDownRight, Flag, Trash2 } from 'lucide-react';
import { deleteComment, fetchComments, postComment } from '@/lib/data/client';
import { errorMessage, timeAgo } from '@/lib/format';
import { useAuth } from '@/components/providers/AuthProvider';
import { Avatar, ErrorState, SignInPrompt, Spinner } from '@/components/ui/primitives';
import { FlagDialog } from './FlagDialog';
import type { Comment } from '@/lib/types';

export function Comments({ reportId, onCount }: { reportId: string; onCount?: (n: number) => void }) {
  const { user } = useAuth();
  const [comments, setComments] = useState<Comment[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [flagId, setFlagId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const rows = await fetchComments(reportId);
      setComments(rows);
      onCount?.(rows.filter((c) => c.moderation_state === 'visible').length);
    } catch (err) {
      setError(errorMessage(err, 'Could not load comments.'));
    }
  }, [reportId, onCount]);

  useEffect(() => {
    load();
  }, [load]);

  const roots = (comments ?? []).filter((c) => !c.parent_id);
  const replies = (id: string) => (comments ?? []).filter((c) => c.parent_id === id);

  async function remove(id: string) {
    if (!confirm('Delete this comment?')) return;
    try {
      await deleteComment(id);
      setComments((prev) => (prev ?? []).filter((c) => c.id !== id && c.parent_id !== id));
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }

  return (
    <section id="comments" className="scroll-mt-20" aria-label="Discussion">
      <h2 className="text-[15px] font-semibold mb-3">Discussion {comments ? <span className="text-text-muted font-normal">({comments.length})</span> : null}</h2>
      {user ? <Composer reportId={reportId} onPosted={(c) => setComments((prev) => [...(prev ?? []), c])} /> : <SignInPrompt what="join the discussion" next={`/issues/${reportId}#comments`} />}
      <div className="mt-4 space-y-4">
        {error ? <ErrorState message={error} onRetry={load} />
          : comments === null ? <div className="flex items-center gap-2 text-xs text-text-muted"><Spinner /> Loading comments…</div>
            : roots.length === 0 ? <p className="text-xs text-text-muted">No comments yet. Add context, confirm the issue, or share updates.</p>
              : roots.map((c) => (
                <div key={c.id}>
                  <CommentItem c={c} mine={c.author_id === user?.id} onDelete={remove} onFlag={setFlagId} />
                  <div className="ml-8 mt-2 space-y-2 border-l border-border-subtle pl-3">
                    {replies(c.id).map((r) => <CommentItem key={r.id} c={r} mine={r.author_id === user?.id} onDelete={remove} onFlag={setFlagId} />)}
                    {user && <ReplyBox reportId={reportId} parentId={c.id} onPosted={(r) => setComments((prev) => [...(prev ?? []), r])} />}
                  </div>
                </div>
              ))}
      </div>
      {flagId && <FlagDialog open onClose={() => setFlagId(null)} targetType="comment" targetId={flagId} />}
    </section>
  );
}

function CommentItem({ c, mine, onDelete, onFlag }: { c: Comment; mine: boolean; onDelete: (id: string) => void; onFlag: (id: string) => void }) {
  const held = c.moderation_state !== 'visible';
  return (
    <article className={held ? 'opacity-70' : undefined}>
      <div className="flex items-center gap-2 text-xs">
        <Avatar name={c.author?.display_name} url={c.author?.avatar_url} size={22} />
        {c.author ? <Link href={`/profile/${c.author.username}`} className="font-semibold text-text-secondary hover:text-civic-300">{c.author.display_name}</Link> : <span>Deleted user</span>}
        {c.is_official && <span className="inline-flex items-center gap-1 text-[12px] font-semibold text-amber-700 dark:text-amber-300 bg-amber-500/10 border border-amber-500/30 rounded px-1.5"><BadgeCheck className="w-3 h-3" aria-hidden /> Official</span>}
        <span className="text-text-muted">{timeAgo(c.created_at)}{c.edited_at ? ' · edited' : ''}</span>
        <div className="ml-auto flex items-center gap-1">
          {mine ? (
            <button onClick={() => onDelete(c.id)} className="p-1 text-text-muted hover:text-red-300" aria-label="Delete comment"><Trash2 className="w-3.5 h-3.5" /></button>
          ) : (
            <button onClick={() => onFlag(c.id)} className="p-1 text-text-muted hover:text-text-primary" aria-label="Flag comment"><Flag className="w-3.5 h-3.5" /></button>
          )}
        </div>
      </div>
      <p className="text-sm text-text-secondary mt-1 whitespace-pre-line break-words">{c.body}</p>
      {held && <p className="text-[12px] text-amber-700 dark:text-amber-300 mt-0.5">Only you and moderators can see this until it is reviewed.</p>}
    </article>
  );
}

function Composer({ reportId, onPosted, parentId, compact, onDone }: { reportId: string; onPosted: (c: Comment) => void; parentId?: string; compact?: boolean; onDone?: () => void }) {
  const { profile } = useAuth();
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!body.trim()) return;
    setBusy(true);
    try {
      const { comment, held } = await postComment(reportId, body.trim(), parentId);
      onPosted({ ...comment, author: profile ? { id: profile.id, username: profile.username, display_name: profile.display_name, avatar_url: profile.avatar_url, role: profile.role } : null });
      setBody('');
      if (held) toast('Your comment is waiting for moderator review.', { icon: '⏳' });
      onDone?.();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }
  return (
    <form onSubmit={submit} className="space-y-2">
      <textarea className="textarea" rows={compact ? 2 : 3} maxLength={2000} value={body} onChange={(e) => setBody(e.target.value)}
        placeholder={parentId ? 'Write a reply…' : 'Add context, confirm the issue, or share an update…'} aria-label={parentId ? 'Reply' : 'Comment'} />
      <div className="flex justify-end gap-2">
        {onDone && <button type="button" className="btn-ghost-sm" onClick={onDone}>Cancel</button>}
        <button className="btn-primary-sm" disabled={busy || !body.trim()}>{busy && <Spinner />} {parentId ? 'Reply' : 'Comment'}</button>
      </div>
    </form>
  );
}

function ReplyBox({ reportId, parentId, onPosted }: { reportId: string; parentId: string; onPosted: (c: Comment) => void }) {
  const [open, setOpen] = useState(false);
  if (!open) return <button onClick={() => setOpen(true)} className="text-[12px] text-text-muted hover:text-text-primary inline-flex items-center gap-1"><CornerDownRight className="w-3 h-3" /> Reply</button>;
  return <Composer reportId={reportId} parentId={parentId} compact onPosted={onPosted} onDone={() => setOpen(false)} />;
}
