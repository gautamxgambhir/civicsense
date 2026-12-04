import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { ArrowBigUp, Bell, BellOff, Bookmark, CircleCheck, Ellipsis, FileQuestion, Flag, Share2, Sparkles, Trash2, Wrench } from 'lucide-react-native';
import { useState, type ReactNode } from 'react';
import { Alert, Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SEVERITY_META, URGENCY_LABEL } from '@/lib/domain/severity';
import { formatDateTime, landmarkLabel, placeLabel, timeAgo } from '@/lib/format-core';
import { MiniMap } from '~/components/map/MiniMap';
import { useAuth } from '~/components/providers/AuthProvider';
import { useCategories } from '~/components/providers/useCategories';
import { useTheme } from '~/components/providers/ThemeProvider';
import { EscalationPanel, InfoRequestPanel, ReporterUpdatePanel, VerifyPanel } from '~/components/report/CitizenPanels';
import { Comments } from '~/components/report/Comments';
import { EvidenceGallery } from '~/components/report/EvidenceGallery';
import { FlagSheet } from '~/components/report/FlagSheet';
import { SubmissionPanel } from '~/components/report/SubmissionPanel';
import { StatusRail, Timeline } from '~/components/report/Timeline';
import { useInteraction } from '~/components/report/useInteraction';
import { Avatar } from '~/components/ui/Avatar';
import { SeverityTag, StatusBadge } from '~/components/ui/Badges';
import { IconButton } from '~/components/ui/Button';
import { CategoryTile } from '~/components/ui/CategoryIcon';
import { Screen, ScreenHeader } from '~/components/ui/Screen';
import { Sheet, SheetOption } from '~/components/ui/Sheet';
import { Skeleton, EmptyState, ErrorState } from '~/components/ui/States';
import { Card, Notice, Section } from '~/components/ui/Surface';
import { Text } from '~/components/ui/Text';
import { useToast } from '~/components/ui/Toast';
import { fetchMyInteractions, fetchReportDetail, isMyReport, withdrawReport } from '~/lib/data';
import { friendlyError } from '~/lib/errors';
import { keys } from '~/lib/query';
import { shareReport } from '~/lib/share';
import { radius, space } from '~/lib/theme';

const OPEN = ['submitted', 'acknowledged', 'in_review', 'assigned', 'in_progress', 'needs_info'];

export default function IssueScreen() {
  const { id, new: isNew } = useLocalSearchParams<{ id: string; new?: string }>();
  const { colors } = useTheme();
  const { user } = useAuth();
  const { bySlug } = useCategories();
  const toast = useToast();
  const queryClient = useQueryClient();
  const insets = useSafeAreaInsets();
  const [menu, setMenu] = useState(false);
  const [flag, setFlag] = useState(false);

  const detailQ = useQuery({ queryKey: keys.report(id), queryFn: () => fetchReportDetail(id), enabled: Boolean(id) });
  const ownerQ = useQuery({ queryKey: keys.owner(id), queryFn: () => isMyReport(id), enabled: Boolean(user && id) });
  const interQ = useQuery({ queryKey: keys.interactions(id, user?.id ?? ''), queryFn: () => fetchMyInteractions(id, user!.id), enabled: Boolean(user && id) });

  const detail = detailQ.data;
  const r = detail?.report;
  const mine = Boolean(ownerQ.data);
  const support = useInteraction('report_supports', id, interQ.data?.supported ?? false, r?.support_count ?? 0);
  const follow = useInteraction('report_follows', id, interQ.data?.following ?? false);
  const save = useInteraction('saved_reports', id, interQ.data?.saved ?? false);

  const reload = () => {
    void queryClient.invalidateQueries({ queryKey: keys.report(id) });
    void queryClient.invalidateQueries({ queryKey: ['interactions', id] });
    void queryClient.invalidateQueries({ queryKey: ['feed'] });
    void queryClient.invalidateQueries({ queryKey: ['my-reports'] });
  };
  const signIn = () => router.push({ pathname: '/auth/sign-in', params: { next: `/issue/${id}` } });

  function withdraw() {
    setMenu(false);
    Alert.alert(
      'Withdraw this report?',
      'This permanently deletes the report, its photos, comments and timeline. This cannot be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Withdraw report',
          style: 'destructive',
          onPress: async () => {
            try {
              await withdrawReport(id);
              toast('Report withdrawn', 'success');
              void queryClient.invalidateQueries({ queryKey: ['feed'] });
              void queryClient.invalidateQueries({ queryKey: ['my-reports'] });
              router.back();
            } catch (err) {
              toast(friendlyError(err, 'Could not withdraw the report.'), 'error');
            }
          },
        },
      ],
    );
  }

  if (detailQ.isLoading) {
    return (
      <Screen>
        <ScreenHeader title="Report" />
        <View style={{ padding: space.lg, gap: space.md }} accessibilityLabel="Loading report" accessibilityState={{ busy: true }}>
          <Skeleton height={200} round={radius.card} />
          <Skeleton width="40%" height={22} round={11} />
          <Skeleton width="90%" height={22} />
          <Skeleton width="70%" height={22} />
          <Skeleton height={120} round={radius.card} />
        </View>
      </Screen>
    );
  }
  if (detailQ.isError || !detail || !r) {
    return (
      <Screen>
        <ScreenHeader title="Report" />
        {detailQ.isError ? (
          <ErrorState error={detailQ.error} onRetry={() => void detailQ.refetch()} />
        ) : (
          <EmptyState icon={FileQuestion} title="This report is not available" body="It may have been withdrawn, is waiting for a moderator, or the link is wrong." />
        )}
      </Screen>
    );
  }

  const category = bySlug(r.category_slug);
  const evidence = detail.images.filter((i) => i.kind === 'evidence');
  const resolution = detail.images.filter((i) => i.kind === 'resolution');
  const infoRequest = [...detail.updates].reverse().find((u) => u.kind === 'info_request');
  const slaPassed = r.sla_due_at && new Date(r.sla_due_at) < new Date();
  const hasEscalation = detail.submissions.some((x) => x.authority_id && x.authority_id !== r.authority_id);
  const reporterName = r.is_anonymous && !detail.reporter ? 'Anonymous' : detail.reporter?.display_name ?? 'Anonymous';

  return (
    <Screen>
      <ScreenHeader
        title={r.public_code}
        subtitle={category?.name}
        right={
          <>
            <IconButton icon={Share2} accessibilityLabel="Share report" onPress={() => shareReport(r.id, r.title)} />
            <IconButton icon={Ellipsis} accessibilityLabel="More actions" onPress={() => setMenu(true)} />
          </>
        }
      />
      <ScrollView
        contentContainerStyle={{ paddingBottom: 96 + insets.bottom, gap: space.lg, paddingTop: space.md }}
        refreshControl={<RefreshControl refreshing={detailQ.isRefetching} onRefresh={reload} colors={[colors.accent]} progressBackgroundColor={colors.surface} />}
      >
        {isNew ? (
          <View style={styles.pad}>
            <Notice tone="success" title={`Report ${r.public_code} submitted`}>
              {r.moderation_state === 'visible'
                ? 'It is public now. Below is who is responsible and what happens next.'
                : 'It is waiting for a quick moderator review before it appears publicly. You will be notified.'}
            </Notice>
          </View>
        ) : r.moderation_state !== 'visible' ? (
          <View style={styles.pad}>
            <Notice tone="warning" title={r.moderation_state === 'pending_review' ? 'Waiting for moderator review' : 'Hidden by a moderator'}>
              {r.moderation_reason ?? 'Only you and the moderators can see this report right now.'}
            </Notice>
          </View>
        ) : null}

        <EvidenceGallery images={evidence} title={r.title} />

        <View style={[styles.pad, { gap: space.md }]}>
          <View style={styles.badges}>
            <StatusBadge status={r.status} />
            <SeverityTag severity={r.severity} />
            {r.urgency !== 'routine' ? <Text variant="small" tone="muted">{URGENCY_LABEL[r.urgency]}</Text> : null}
          </View>
          <Text variant="title" accessibilityRole="header" selectable>{r.title}</Text>
          <View style={styles.byline}>
            <Avatar name={reporterName} url={detail.reporter?.avatar_url} size={28} />
            <Text variant="small" tone="secondary" style={{ flex: 1 }}>
              <Text variant="smallStrong">{reporterName}</Text>
              {` · reported ${timeAgo(r.created_at)}`}
            </Text>
          </View>
          {r.sla_due_at && OPEN.includes(r.status) ? (
            <Text variant="small" tone={slaPassed ? 'danger' : 'muted'}>
              {slaPassed ? 'Past the expected resolution time' : `Expected to be resolved by ${new Date(r.sla_due_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}`}
            </Text>
          ) : null}
        </View>

        <View style={[styles.pad, { gap: space.lg }]}>
          {mine && r.status === 'needs_info' ? <InfoRequestPanel report={r} request={infoRequest} onChanged={reload} /> : null}
          {mine && slaPassed && OPEN.includes(r.status) && r.status !== 'needs_info' && !hasEscalation ? <EscalationPanel report={r} onChanged={reload} /> : null}

          <Card><StatusRail status={r.status} /></Card>

          {r.status === 'resolved' || r.status === 'verified' ? (
            <>
              {resolution.length > 0 ? (
                <Section title="Proof of resolution" right={<Wrench size={18} color={colors.success} strokeWidth={2} />}>
                  <View style={{ marginHorizontal: -space.lg }}>
                    <EvidenceGallery images={resolution} title={r.title} />
                  </View>
                </Section>
              ) : null}
              <VerifyPanel
                report={r} isOwner={mine} myVerdict={interQ.data?.verification ?? null} signedIn={Boolean(user)}
                canCompare={evidence.length > 0 && resolution.length > 0} onChanged={reload} onSignIn={signIn}
              />
            </>
          ) : null}

          <Section title="What is wrong">
            <Text variant="body" tone="secondary" selectable>{r.description}</Text>
            {r.ai_structured && (r.ai_structured.what_happened || r.ai_structured.public_impact || r.ai_structured.hazards?.length) ? (
              <View style={[styles.ai, { backgroundColor: colors.surfaceSunken, borderColor: colors.border }]}>
                <View style={styles.badges}>
                  <Sparkles size={14} color={colors.accent} strokeWidth={2} />
                  <Text variant="caption" tone="accent" style={{ fontWeight: '700' }}>Structured by AI from the report</Text>
                </View>
                {r.ai_structured.public_impact ? <Fact label="Public impact" value={r.ai_structured.public_impact} /> : null}
                {r.ai_structured.affected_infrastructure ? <Fact label="Infrastructure" value={r.ai_structured.affected_infrastructure} /> : null}
                {r.ai_structured.hazards?.length ? <Fact label="Hazards" value={r.ai_structured.hazards.join(', ')} /> : null}
                {r.ai_structured.image_observations?.length ? <Fact label="Seen in photos" value={r.ai_structured.image_observations.join('; ')} /> : null}
              </View>
            ) : null}
          </Section>

          <Section title="Where">
            <View style={{ gap: space.md }}>
              <MiniMap latitude={r.latitude} longitude={r.longitude} label={r.title} />
              <View style={{ gap: 4 }}>
                <Text variant="bodyStrong">{placeLabel(r)}</Text>
                {r.address ? <Text variant="small" tone="secondary" selectable>{r.address}</Text> : null}
                {r.landmark ? <Text variant="small" tone="secondary">{landmarkLabel(r.landmark)}</Text> : null}
                {r.ward ? <Text variant="small" tone="muted">Ward: {r.ward}</Text> : null}
              </View>
            </View>
          </Section>

          <View style={styles.factsRow}>
            <CategoryTile icon={category?.icon} color={category?.color} size={40} />
            <View style={{ flex: 1 }}>
              <Text variant="bodyStrong">{category?.name ?? r.category_slug}</Text>
              <Text variant="small" tone="muted">{SEVERITY_META[r.severity].hint} · reported {formatDateTime(r.created_at)}</Text>
            </View>
          </View>

          <SubmissionPanel submissions={detail.submissions} authority={detail.authority} department={detail.department} isOwner={mine} routingExplanation={r.routing_explanation} onChanged={reload} />

          {mine && OPEN.includes(r.status) ? <ReporterUpdatePanel report={r} onChanged={reload} /> : null}

          {detail.duplicates.length > 0 ? (
            <Section title="Possibly the same issue" hint="Linked by CivicSense for the authority. Never merged automatically.">
              <View style={{ gap: space.sm }}>
                {detail.duplicates.filter((d) => d.candidate).map((d) => (
                  <Text key={d.id} variant="small" tone="accent" onPress={() => router.push(`/issue/${d.candidate!.id}`)} accessibilityRole="link">
                    {d.candidate!.public_code}: {d.candidate!.title}
                  </Text>
                ))}
              </View>
            </Section>
          ) : null}

          <Section title="Timeline"><Timeline detail={detail} /></Section>
          <Section title={`Comments${r.comment_count ? ` (${r.comment_count})` : ''}`}><Comments reportId={r.id} onSignIn={signIn} /></Section>
        </View>
      </ScrollView>

      <View style={[styles.bar, { backgroundColor: colors.surface, borderTopColor: colors.border, paddingBottom: Math.max(insets.bottom, space.sm) }]}>
        <BarButton icon={ArrowBigUp} label={support.on ? `Supported · ${support.count}` : `Support · ${support.count}`} active={support.on} onPress={support.toggle}
          accessibilityLabel={`${support.on ? 'Remove your support' : 'Support this report'}, ${support.count} supporters`} />
        <BarButton icon={follow.on ? BellOff : Bell} label={follow.on ? 'Following' : 'Follow'} active={follow.on} onPress={follow.toggle}
          accessibilityLabel={follow.on ? 'Stop following' : 'Follow updates'} />
        <BarButton icon={Bookmark} label={save.on ? 'Saved' : 'Save'} active={save.on} onPress={save.toggle}
          accessibilityLabel={save.on ? 'Remove from saved' : 'Save'} />
      </View>

      <Sheet visible={menu} onClose={() => setMenu(false)}>
        <SheetOption icon={Share2} label="Share report" onPress={() => { setMenu(false); void shareReport(r.id, r.title); }} />
        {user && !mine ? <SheetOption icon={Flag} label="Report a problem" description="Duplicate, spam, privacy or wrong facts" onPress={() => { setMenu(false); setFlag(true); }} /> : null}
        {!user ? <SheetOption icon={CircleCheck} label="Sign in to follow and support" onPress={() => { setMenu(false); signIn(); }} /> : null}
        {mine && r.status === 'submitted' ? (
          <SheetOption icon={Trash2} label="Withdraw report" description="Deletes it permanently" destructive onPress={withdraw} />
        ) : null}
      </Sheet>
      <FlagSheet visible={flag} onClose={() => setFlag(false)} targetId={r.id} />
    </Screen>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ gap: 2 }}>
      <Text variant="caption" tone="muted">{label}</Text>
      <Text variant="small" tone="secondary">{value}</Text>
    </View>
  );
}

function BarButton({ icon: Icon, label, active, onPress, accessibilityLabel }: { icon: typeof Bell; label: string; active: boolean; onPress: () => void; accessibilityLabel: string }) {
  const { colors } = useTheme();
  const fg = active ? colors.accent : colors.text;
  return (
    <View style={{ flex: 1 }}>
      <IconlessButton onPress={onPress} active={active} accessibilityLabel={accessibilityLabel}>
        <Icon size={19} color={fg} strokeWidth={2.1} fill={active && Icon !== BellOff ? fg : 'transparent'} />
        <Text variant="smallStrong" color={fg} numberOfLines={1}>{label}</Text>
      </IconlessButton>
    </View>
  );
}

function IconlessButton({ children, onPress, active, accessibilityLabel }: { children: ReactNode; onPress: () => void; active: boolean; accessibilityLabel: string }) {
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ selected: active }}
      style={({ pressed }) => [styles.barButton, { backgroundColor: active ? colors.accentTint : pressed ? colors.pressed : 'transparent' }]}
    >
      {children}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pad: { paddingHorizontal: space.lg },
  badges: { flexDirection: 'row', alignItems: 'center', gap: space.md, flexWrap: 'wrap' },
  byline: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  ai: { marginTop: space.md, padding: space.md, gap: space.sm, borderRadius: radius.control, borderWidth: 1 },
  factsRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.xs },
  bar: { position: 'absolute', left: 0, right: 0, bottom: 0, flexDirection: 'row', gap: space.xs, paddingHorizontal: space.sm, paddingTop: space.sm, borderTopWidth: StyleSheet.hairlineWidth },
  barButton: { height: 48, borderRadius: radius.pill, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingHorizontal: space.sm },
});
