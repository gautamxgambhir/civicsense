import { useQuery, useQueryClient } from '@tanstack/react-query';
import { BadgeCheck, MessageSquare, Send, Trash2 } from 'lucide-react-native';
import { useState } from 'react';
import { Alert, StyleSheet, View } from 'react-native';
import { timeAgo } from '@/lib/format-core';
import type { Comment } from '@/lib/types';
import { useAuth } from '~/components/providers/AuthProvider';
import { useTheme } from '~/components/providers/ThemeProvider';
import { Avatar } from '~/components/ui/Avatar';
import { Button, IconButton } from '~/components/ui/Button';
import { TextField } from '~/components/ui/Field';
import { Skeleton } from '~/components/ui/States';
import { Text } from '~/components/ui/Text';
import { useToast } from '~/components/ui/Toast';
import { deleteComment, fetchComments, postComment } from '~/lib/data';
import { friendlyError } from '~/lib/errors';
import { keys } from '~/lib/query';
import { radius, space } from '~/lib/theme';

/** The discussion under a report. Posting goes through the website, which moderates first. */
export function Comments({ reportId, onSignIn }: { reportId: string; onSignIn: () => void }) {
  const { colors } = useTheme();
  const { user } = useAuth();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);
  const q = useQuery({ queryKey: keys.comments(reportId), queryFn: () => fetchComments(reportId) });

  async function send() {
    const text = body.trim();
    if (!text) return;
    setBusy(true);
    try {
      const res = await postComment(reportId, text);
      setBody('');
      toast(res.held ? 'Your comment is waiting for a moderator before it appears.' : 'Comment posted', res.held ? 'neutral' : 'success');
      await queryClient.invalidateQueries({ queryKey: keys.comments(reportId) });
    } catch (err) {
      toast(friendlyError(err, 'Could not post your comment.'), 'error');
    } finally {
      setBusy(false);
    }
  }

  function remove(c: Comment) {
    Alert.alert('Delete comment?', 'This removes your comment for everyone.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete comment',
        style: 'destructive',
        onPress: async () => {
          try {
            await deleteComment(c.id);
            await queryClient.invalidateQueries({ queryKey: keys.comments(reportId) });
          } catch (err) {
            toast(friendlyError(err), 'error');
          }
        },
      },
    ]);
  }

  const visible = (q.data ?? []).filter((c) => c.moderation_state === 'visible' || c.author_id === user?.id);

  return (
    <View style={{ gap: space.lg }}>
      {q.isLoading ? (
        <View style={{ gap: space.md }}>
          <Skeleton width="60%" />
          <Skeleton width="90%" />
        </View>
      ) : visible.length === 0 ? (
        <View style={styles.empty}>
          <MessageSquare size={18} color={colors.textMuted} strokeWidth={2} />
          <Text variant="small" tone="muted">No comments yet. Add what you know: how long it has been like this, or who it affects.</Text>
        </View>
      ) : (
        visible.map((c) => (
          <View key={c.id} style={styles.comment}>
            <Avatar name={c.author?.display_name} url={c.author?.avatar_url} size={30} />
            <View style={{ flex: 1, gap: 2 }}>
              <View style={styles.who}>
                <Text variant="smallStrong" numberOfLines={1} style={{ flexShrink: 1 }}>{c.author?.display_name ?? 'Citizen'}</Text>
                {c.is_official ? (
                  <View style={[styles.official, { backgroundColor: colors.accentTint }]}>
                    <BadgeCheck size={12} color={colors.accent} strokeWidth={2.2} />
                    <Text variant="caption" tone="accent" style={{ fontWeight: '700' }}>Official</Text>
                  </View>
                ) : null}
                <Text variant="caption" tone="muted">{timeAgo(c.created_at)}</Text>
              </View>
              {c.moderation_state === 'pending_review' ? <Text variant="caption" tone="warning">Waiting for moderator review. Only you can see it.</Text> : null}
              <Text variant="body" tone="secondary" style={{ fontSize: 14, lineHeight: 21 }} selectable>{c.body}</Text>
            </View>
            {c.author_id === user?.id ? <IconButton icon={Trash2} size={36} accessibilityLabel="Delete your comment" onPress={() => remove(c)} /> : null}
          </View>
        ))
      )}

      {user ? (
        <View style={{ gap: space.sm }}>
          <TextField label="Add a comment" multiline value={body} onChangeText={setBody} maxLength={2000} placeholder="Be specific and kind. No phone numbers or personal details." />
          <Button label="Post comment" icon={Send} variant="primary" size="sm" disabled={!body.trim()} loading={busy} onPress={send} style={{ alignSelf: 'flex-end' }} />
        </View>
      ) : (
        <Button label="Sign in to comment" variant="secondary" size="sm" onPress={onSignIn} style={{ alignSelf: 'flex-start' }} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  empty: { flexDirection: 'row', gap: space.sm, alignItems: 'flex-start' },
  comment: { flexDirection: 'row', gap: space.md, alignItems: 'flex-start' },
  who: { flexDirection: 'row', alignItems: 'center', gap: space.sm, flexWrap: 'wrap' },
  official: { flexDirection: 'row', alignItems: 'center', gap: 3, paddingHorizontal: 6, paddingVertical: 1, borderRadius: radius.pill },
});
