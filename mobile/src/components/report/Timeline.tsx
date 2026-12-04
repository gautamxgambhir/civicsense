import { Check, MessageSquareReply, ShieldCheck, UserCog, Wrench } from 'lucide-react-native';
import { StyleSheet, View } from 'react-native';
import { LIFECYCLE_RAIL, STATUS_META, railIndex } from '@/lib/domain/status';
import { formatDateTime, timeAgo } from '@/lib/format-core';
import type { ReportStatus, ReportUpdate, StatusHistoryEntry } from '@/lib/types';
import { useTheme } from '~/components/providers/ThemeProvider';
import { Text } from '~/components/ui/Text';
import type { ReportDetail } from '~/lib/data';
import { space, statusTone } from '~/lib/theme';

const SHORT: Partial<Record<ReportStatus, string>> = { submitted: 'Sent', acknowledged: 'Seen', assigned: 'Assigned', in_progress: 'Work', resolved: 'Fixed', verified: 'Verified' };

/** Progress along the happy path, with the current step's plain-language meaning. */
export function StatusRail({ status }: { status: ReportStatus }) {
  const { colors } = useTheme();
  const idx = railIndex(status);
  const off = status === 'rejected' || status === 'duplicate';
  return (
    <View>
      <View style={styles.rail} accessibilityRole="progressbar" accessibilityLabel={`Progress: ${STATUS_META[status].label}`}>
        {LIFECYCLE_RAIL.map((s, i) => {
          const done = !off && idx >= i;
          const current = !off && idx === i;
          return (
            <View key={s} style={[styles.step, i === LIFECYCLE_RAIL.length - 1 && { flex: 0 }]}>
              <View style={[
                styles.node,
                done ? { backgroundColor: colors.accent, borderColor: colors.accent } : { backgroundColor: colors.surface, borderColor: colors.borderStrong },
                current && { boxShadow: `0px 0px 0px 4px ${colors.accentTint}` },
              ]}>
                {done ? <Check size={12} color={colors.onAccent} strokeWidth={3} /> : <Text variant="caption" tone="muted" style={{ fontSize: 11, lineHeight: 13 }}>{i + 1}</Text>}
              </View>
              {i < LIFECYCLE_RAIL.length - 1 ? <View style={[styles.line, { backgroundColor: !off && idx > i ? colors.accent : colors.border }]} /> : null}
            </View>
          );
        })}
      </View>
      <View style={styles.labels}>
        {LIFECYCLE_RAIL.map((s, i) => (
          <Text key={s} variant="caption" tone={!off && idx === i ? 'accent' : 'muted'} style={{ fontSize: 11, fontWeight: !off && idx === i ? '700' : '500' }}>
            {SHORT[s]}
          </Text>
        ))}
      </View>
      <Text variant="small" tone="secondary" style={{ marginTop: space.sm }}>{STATUS_META[status].explain}</Text>
    </View>
  );
}

type Entry = { kind: 'status'; at: string; h: StatusHistoryEntry } | { kind: 'update'; at: string; u: ReportUpdate };

const UPDATE_LABEL: Record<ReportUpdate['kind'], string> = {
  note: 'Official update', info_request: 'Information requested', info_response: 'Reporter responded',
  assignment: 'Assignment', resolution: 'Resolution note',
};

/** Everything that happened to the report, oldest first. */
export function Timeline({ detail }: { detail: ReportDetail }) {
  const { colors, scheme } = useTheme();
  const entries: Entry[] = [
    ...detail.history.map((h) => ({ kind: 'status' as const, at: h.created_at, h })),
    ...detail.updates.filter((u) => u.kind !== 'info_request' && u.kind !== 'resolution').map((u) => ({ kind: 'update' as const, at: u.created_at, u })),
  ].sort((a, b) => new Date(a.at).getTime() - new Date(b.at).getTime());

  if (entries.length === 0) return <Text variant="small" tone="muted">No activity recorded yet.</Text>;

  return (
    <View style={{ gap: space.lg }}>
      {entries.map((e, i) => {
        const last = i === entries.length - 1;
        if (e.kind === 'status') {
          const actor = e.h.changed_by_public ? detail.actors[e.h.changed_by_public] : null;
          const who = e.h.actor_role === 'integration' ? 'Authority system (synced)'
            : e.h.actor_role === 'system' ? 'CivicSense'
              : e.h.actor_role === 'citizen' ? (detail.report.is_anonymous && !detail.reporter ? 'Reporter' : actor?.display_name ?? 'Reporter')
                : actor ? `${actor.display_name}, ${e.h.actor_role}` : e.h.actor_role;
          const t = statusTone(e.h.to_status, scheme);
          return (
            <View key={`s-${e.h.id}`} style={styles.entry}>
              <View style={styles.gutter}>
                <View style={[styles.dot, { backgroundColor: t.dot, borderColor: colors.surface }]} />
                {!last ? <View style={[styles.stem, { backgroundColor: colors.border }]} /> : null}
              </View>
              <View style={{ flex: 1, gap: 2 }}>
                <Text variant="smallStrong">{e.h.from_status ? `Status changed to ${STATUS_META[e.h.to_status].label}` : 'Report submitted'}</Text>
                <Text variant="caption" tone="muted" accessibilityLabel={`${who}, ${formatDateTime(e.at)}`}>{who} · {timeAgo(e.at)}</Text>
                {e.h.note ? <Text variant="small" tone="secondary" style={{ marginTop: 2 }}>{e.h.note}</Text> : null}
              </View>
            </View>
          );
        }
        const actor = e.u.author_public_id ? detail.actors[e.u.author_public_id] : null;
        const Icon = e.u.kind === 'info_response' ? MessageSquareReply : e.u.kind === 'assignment' ? UserCog : e.u.kind === 'resolution' ? Wrench : ShieldCheck;
        return (
          <View key={`u-${e.u.id}`} style={styles.entry}>
            <View style={styles.gutter}>
              <View style={[styles.iconDot, { backgroundColor: colors.warningTint }]}>
                <Icon size={11} color={colors.warning} strokeWidth={2.4} />
              </View>
              {!last ? <View style={[styles.stem, { backgroundColor: colors.border }]} /> : null}
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              <Text variant="smallStrong">{UPDATE_LABEL[e.u.kind]}</Text>
              <Text variant="caption" tone="muted">{actor?.display_name ?? (e.u.kind === 'info_response' ? 'Reporter' : 'Authority')} · {timeAgo(e.at)}</Text>
              <Text variant="small" tone="secondary" style={{ marginTop: 2 }}>{e.u.body}</Text>
            </View>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  rail: { flexDirection: 'row', alignItems: 'center' },
  step: { flex: 1, flexDirection: 'row', alignItems: 'center' },
  node: { width: 22, height: 22, borderRadius: 11, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  line: { flex: 1, height: 2, marginHorizontal: 4, borderRadius: 1 },
  labels: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 6 },
  entry: { flexDirection: 'row', gap: space.md },
  gutter: { width: 16, alignItems: 'center' },
  dot: { width: 12, height: 12, borderRadius: 6, borderWidth: 2, marginTop: 3 },
  iconDot: { width: 18, height: 18, borderRadius: 9, alignItems: 'center', justifyContent: 'center', marginTop: 1 },
  stem: { position: 'absolute', top: 18, bottom: -space.lg, width: 1.5 },
});
