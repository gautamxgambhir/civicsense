import * as Clipboard from 'expo-clipboard';
import * as WebBrowser from 'expo-web-browser';
import { BadgeCheck, Building2, Copy, ExternalLink, Phone, ShieldAlert } from 'lucide-react-native';
import { useState } from 'react';
import { Linking, StyleSheet, View } from 'react-native';
import { METHOD_LABEL, SUBMISSION_META } from '@/lib/domain/submission';
import { formatDateTime } from '@/lib/format-core';
import type { Authority, AuthorityDepartment, AuthoritySubmission } from '@/lib/types';
import { useTheme } from '~/components/providers/ThemeProvider';
import { SubmissionBadge } from '~/components/ui/Badges';
import { Button } from '~/components/ui/Button';
import { TextField } from '~/components/ui/Field';
import { Card, Divider, Notice } from '~/components/ui/Surface';
import { Text } from '~/components/ui/Text';
import { useToast } from '~/components/ui/Toast';
import { recordExternalSubmission } from '~/lib/data';
import { friendlyError } from '~/lib/errors';
import { radius, space } from '~/lib/theme';

/**
 * Where the report stands with the authority. Never claims more than is known:
 * a reference the reporter typed in is labelled as unverified.
 */
export function SubmissionPanel({ submissions, authority, department, isOwner, routingExplanation, onChanged }: {
  submissions: AuthoritySubmission[]; authority: Authority | null; department: AuthorityDepartment | null;
  isOwner: boolean; routingExplanation: string | null; onChanged: () => void;
}) {
  const { colors } = useTheme();
  const primary = submissions.filter((s) => !s.authority_id || s.authority_id === authority?.id);
  const escalations = submissions.filter((s) => s.authority_id && s.authority_id !== authority?.id);
  return (
    <Card>
      <View style={styles.head}>
        <View style={[styles.well, { backgroundColor: colors.input }]}><Building2 size={18} color={colors.textMuted} strokeWidth={2} /></View>
        <View style={{ flex: 1, gap: 2 }}>
          <Text variant="caption" tone="muted">Responsible authority</Text>
          <Text variant="bodyStrong">{authority?.name ?? 'No registered authority'}</Text>
          {department ? <Text variant="small" tone="muted">{department.name}</Text> : null}
          {routingExplanation ? <Text variant="small" tone="muted" style={{ marginTop: 2 }}>{routingExplanation}</Text> : null}
        </View>
      </View>
      {primary.length === 0 ? <Text variant="small" tone="muted" style={{ marginTop: space.md }}>Routing to an authority is pending.</Text> : null}
      {primary.slice(0, 1).map((s) => (
        <View key={s.id} style={{ marginTop: space.md }}>
          <SubmissionBlock submission={s} authority={authority} isOwner={isOwner} onChanged={onChanged} />
        </View>
      ))}
      {escalations.map((s) => (
        <View key={s.id} style={{ marginTop: space.lg, gap: space.md }}>
          <Divider />
          <Text variant="smallStrong" tone="secondary">Escalation</Text>
          <SubmissionBlock submission={s} authority={null} isOwner={isOwner} onChanged={onChanged} />
        </View>
      ))}
    </Card>
  );
}

function SubmissionBlock({ submission, authority, isOwner, onChanged }: { submission: AuthoritySubmission; authority: Authority | null; isOwner: boolean; onChanged: () => void }) {
  const { colors } = useTheme();
  const toast = useToast();
  const [ref, setRef] = useState('');
  const [refUrl, setRefUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [showComplaint, setShowComplaint] = useState(false);
  const meta = SUBMISSION_META[submission.state];
  const channelUrl = submission.official_url ?? authority?.website_url ?? null;
  const isPhone = channelUrl?.startsWith('tel:') ?? false;
  const needsUserAction = ['awaiting_user_submission', 'redirected', 'failed'].includes(submission.state);
  const validUrl = !refUrl.trim() || /^https:\/\/\S+$/i.test(refUrl.trim());

  async function openChannel() {
    if (!channelUrl) return;
    recordExternalSubmission(submission.id, 'opened').then(onChanged).catch(() => undefined);
    if (isPhone) await Linking.openURL(channelUrl);
    else await WebBrowser.openBrowserAsync(channelUrl).catch(() => Linking.openURL(channelUrl));
  }

  async function copyComplaint() {
    if (!submission.complaint_text) return;
    await Clipboard.setStringAsync(submission.complaint_text);
    toast('Complaint copied. Paste it on the official channel.', 'success');
  }

  async function saveReference() {
    setBusy(true);
    try {
      await recordExternalSubmission(submission.id, 'reference', ref, refUrl);
      toast('Reference number saved', 'success');
      setRef('');
      setRefUrl('');
      onChanged();
    } catch (err) {
      toast(friendlyError(err), 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={{ gap: space.md }}>
      <View style={styles.row}>
        <SubmissionBadge state={submission.state} />
        {submission.method ? <Text variant="caption" tone="muted">via {METHOD_LABEL[submission.method]}</Text> : null}
      </View>
      <Text variant="small" tone="secondary">{meta.explain}</Text>

      {submission.external_reference ? (
        <View style={[styles.refBox, { backgroundColor: colors.surfaceSunken, borderColor: colors.border }]}>
          <View style={styles.row}>
            {meta.confirmed ? <BadgeCheck size={15} color={colors.success} strokeWidth={2} /> : <ShieldAlert size={15} color={colors.info} strokeWidth={2} />}
            <Text variant="caption" tone="muted" style={{ flex: 1 }}>
              {meta.confirmed ? 'Authority reference' : 'Reference recorded by the reporter (not verified by the authority)'}
            </Text>
          </View>
          <Text variant="mono" selectable style={{ fontSize: 15 }}>{submission.external_reference}</Text>
          {submission.external_url ? (
            <Button label="Track on the official site" size="sm" variant="ghost" icon={ExternalLink} style={{ alignSelf: 'flex-start', marginLeft: -12 }}
              onPress={() => WebBrowser.openBrowserAsync(submission.external_url!)} />
          ) : null}
          {submission.confirmed_at ? <Text variant="caption" tone="muted">Confirmed {formatDateTime(submission.confirmed_at)}</Text> : null}
          {submission.external_status ? <Text variant="caption" tone="muted">Authority status: {submission.external_status}</Text> : null}
        </View>
      ) : null}

      {submission.error ? <Notice tone="danger">{submission.error}</Notice> : null}

      {isOwner && needsUserAction ? (
        <View style={{ gap: space.md }}>
          <Divider />
          <Text variant="smallStrong">File it with the authority</Text>
          <View style={{ gap: 4 }}>
            <Text variant="small" tone="secondary">1. Copy the complaint CivicSense prepared.</Text>
            <Text variant="small" tone="secondary">2. File it on the official {isPhone ? 'helpline' : 'channel'} (you may need to sign in there with your own details).</Text>
            <Text variant="small" tone="secondary">3. Enter the complaint number they give you below.</Text>
          </View>
          <View style={styles.wrap}>
            <Button label="Copy complaint" icon={Copy} size="sm" variant="secondary" onPress={copyComplaint} />
            <Button label={showComplaint ? 'Hide' : 'Preview'} size="sm" variant="ghost" onPress={() => setShowComplaint((v) => !v)} accessibilityState={{ expanded: showComplaint }} />
          </View>
          {channelUrl ? (
            <Button
              label={isPhone ? `Call ${channelUrl.replace('tel:', '')}` : 'Open official channel'}
              icon={isPhone ? Phone : ExternalLink}
              variant="primary"
              onPress={openChannel}
              fullWidth
            />
          ) : null}
          {authority?.helpline && !isPhone ? (
            <Button label={`Call ${authority.helpline}`} icon={Phone} variant="secondary" onPress={() => Linking.openURL(`tel:${authority.helpline}`)} fullWidth />
          ) : null}
          {showComplaint && submission.complaint_text ? (
            <View style={[styles.refBox, { backgroundColor: colors.surfaceSunken, borderColor: colors.border }]}>
              <Text variant="small" tone="secondary" selectable>{submission.complaint_text}</Text>
            </View>
          ) : null}
          <TextField label="Complaint or reference number" value={ref} onChangeText={setRef} maxLength={80} autoCapitalize="characters" placeholder="e.g. BBMP/2026/104233" />
          <TextField label="Tracking link (optional)" value={refUrl} onChangeText={setRefUrl} keyboardType="url" autoCapitalize="none" placeholder="https://"
            error={validUrl ? null : 'Use a full https:// link, or leave it empty.'} />
          <Button label="Save reference" variant="primary" disabled={ref.trim().length < 3 || !validUrl} loading={busy} onPress={saveReference} style={{ alignSelf: 'flex-start' }} />
          {authority && !authority.contact_verified_at ? (
            <Text variant="caption" tone="muted">CivicSense has not yet verified this authority's contact details. If the link or number has changed, use the authority's official website.</Text>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', gap: space.md, alignItems: 'flex-start' },
  well: { width: 38, height: 38, borderRadius: radius.control, alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm, flexWrap: 'wrap' },
  wrap: { flexDirection: 'row', gap: space.sm, flexWrap: 'wrap' },
  refBox: { gap: 6, padding: space.md, borderRadius: radius.control, borderWidth: 1 },
});
