import { CircleCheck, ExternalLink, Megaphone, MessageSquareReply, RadioTower, Sparkles, ThumbsDown } from 'lucide-react-native';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { STATUS_META, canTransition } from '@/lib/domain/status';
import type { ResolutionCheck } from '@/lib/ai/schemas';
import type { Report, ReportStatus, ReportUpdate } from '@/lib/types';
import { useTheme } from '~/components/providers/ThemeProvider';
import { Button } from '~/components/ui/Button';
import { TextField } from '~/components/ui/Field';
import { Pill } from '~/components/ui/Pill';
import { Card, Notice } from '~/components/ui/Surface';
import { Text } from '~/components/ui/Text';
import { useToast } from '~/components/ui/Toast';
import { compareResolutionPhotos, reporterStatusUpdate, requestEscalation, respondToInfoRequest, verifyResolution } from '~/lib/data';
import { friendlyError } from '~/lib/errors';
import { success } from '~/lib/feedback';
import { radius, space } from '~/lib/theme';

/** The authority asked the reporter for more information. */
export function InfoRequestPanel({ report, request, onChanged }: { report: Report; request?: ReportUpdate; onChanged: () => void }) {
  const toast = useToast();
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);
  async function send() {
    setBusy(true);
    try {
      await respondToInfoRequest(report.id, body.trim());
      success();
      toast('Sent to the authority', 'success');
      setBody('');
      onChanged();
    } catch (err) {
      toast(friendlyError(err), 'error');
    } finally {
      setBusy(false);
    }
  }
  return (
    <Notice tone="warning" icon={MessageSquareReply} title="The authority needs more information">
      <View style={{ gap: space.md }}>
        {request ? <Text variant="small" tone="secondary">"{request.body}"</Text> : null}
        <TextField label="Your answer" multiline value={body} onChangeText={setBody} maxLength={3000} placeholder="Answer their question. You can also edit the report text." />
        <Button label="Send response" variant="primary" size="sm" disabled={body.trim().length < 5} loading={busy} onPress={send} style={{ alignSelf: 'flex-start' }} />
      </View>
    </Notice>
  );
}

/** "Is it actually fixed?" The reporter's answer closes the report as verified or reopens it. */
export function VerifyPanel({ report, isOwner, myVerdict, signedIn, canCompare, onChanged, onSignIn }: {
  report: Report; isOwner: boolean; myVerdict: 'confirmed' | 'disputed' | null; signedIn: boolean; canCompare: boolean; onChanged: () => void; onSignIn: () => void;
}) {
  const { colors } = useTheme();
  const toast = useToast();
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState<'confirmed' | 'disputed' | null>(null);
  const [check, setCheck] = useState<ResolutionCheck | null>(null);
  const [checking, setChecking] = useState(false);
  const [noteError, setNoteError] = useState<string | null>(null);

  async function verdict(v: 'confirmed' | 'disputed') {
    if (v === 'disputed' && note.trim().length < 5) {
      setNoteError('Say briefly what is still wrong.');
      return;
    }
    setNoteError(null);
    setBusy(v);
    try {
      await verifyResolution(report.id, v, note.trim() || null);
      success();
      toast(v === 'confirmed' ? 'Thanks for confirming the fix' : 'Dispute recorded. The authority has been notified.', 'success');
      setNote('');
      onChanged();
    } catch (err) {
      toast(friendlyError(err), 'error');
    } finally {
      setBusy(null);
    }
  }

  async function runCheck() {
    setChecking(true);
    try {
      const res = await compareResolutionPhotos(report.id);
      setCheck(res.analysis);
    } catch (err) {
      toast(friendlyError(err), 'error');
    } finally {
      setChecking(false);
    }
  }

  return (
    <Card style={{ backgroundColor: colors.successTint, borderColor: colors.successBorder }}>
      <View style={styles.titleRow}>
        <CircleCheck size={18} color={colors.success} strokeWidth={2.2} />
        <Text variant="heading" color={colors.success}>{report.status === 'verified' ? 'Fix verified' : 'Is it actually fixed?'}</Text>
      </View>
      <Text variant="small" tone="secondary" style={{ marginTop: 4 }}>
        {report.verify_confirm_count} confirmed, {report.verify_dispute_count} disputed by citizens.
        {isOwner && report.status === 'resolved' ? ' As the reporter, your answer decides whether this is closed as verified or reopened.' : ''}
      </Text>
      {signedIn ? (
        <View style={{ gap: space.md, marginTop: space.md }}>
          {myVerdict ? <Text variant="small" tone="muted">You said: {myVerdict === 'confirmed' ? 'fixed' : 'not fixed'}. You can change it.</Text> : null}
          <TextField label="Note" hint="Required if it is not fixed" multiline value={note} onChangeText={(t) => { setNote(t); setNoteError(null); }} maxLength={500}
            placeholder="What did you see at the spot?" error={noteError} />
          <View style={styles.buttons}>
            <Button label="Yes, it is fixed" icon={CircleCheck} variant="primary" loading={busy === 'confirmed'} disabled={busy !== null} onPress={() => verdict('confirmed')} style={{ flex: 1 }} />
            <Button label="Not fixed" icon={ThumbsDown} variant="secondary" loading={busy === 'disputed'} disabled={busy !== null} onPress={() => verdict('disputed')} style={{ flex: 1 }} />
          </View>
          {canCompare ? <Button label="Compare photos with AI" icon={Sparkles} variant="tonal" size="sm" loading={checking} loadingLabel="Comparing" onPress={runCheck} style={{ alignSelf: 'flex-start' }} /> : null}
        </View>
      ) : (
        <Button label="Sign in to confirm or dispute" variant="secondary" size="sm" onPress={onSignIn} style={{ alignSelf: 'flex-start', marginTop: space.md }} />
      )}
      {check ? (
        <View style={[styles.check, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <View style={styles.titleRow}>
            <Sparkles size={15} color={colors.accent} strokeWidth={2} />
            <Text variant="smallStrong" style={{ flex: 1 }}>
              Photo comparison (AI, advisory): {check.appears_resolved === null ? 'not conclusive' : check.appears_resolved ? 'looks resolved' : 'does not look resolved'} ({Math.round(check.confidence * 100)}%)
            </Text>
          </View>
          {check.after_observations.length ? <Text variant="small" tone="muted">After: {check.after_observations.join('; ')}</Text> : null}
          {check.same_location_likely === false ? <Text variant="small" tone="warning">The photos may not show the same place.</Text> : null}
          {check.concerns.map((c, i) => <Text key={i} variant="small" tone="warning">{c}</Text>)}
          <Text variant="caption" tone="muted">This does not change the report's status.</Text>
        </View>
      ) : null}
    </Card>
  );
}

/** The reporter records what the official channel told them; it shows on the timeline as theirs. */
export function ReporterUpdatePanel({ report, onChanged }: { report: Report; onChanged: () => void }) {
  const { colors } = useTheme();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState<ReportStatus | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const options = (['acknowledged', 'in_progress', 'resolved'] as ReportStatus[]).filter((s) => canTransition(report.status, s));
  if (options.length === 0) return null;

  async function save() {
    if (!status) return;
    setBusy(true);
    try {
      await reporterStatusUpdate(report.id, status, note.trim());
      success();
      toast('Update recorded on the timeline', 'success');
      setOpen(false);
      setStatus(null);
      setNote('');
      onChanged();
    } catch (err) {
      toast(friendlyError(err), 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <View style={styles.titleRow}>
        <RadioTower size={18} color={colors.textMuted} strokeWidth={2} />
        <View style={{ flex: 1 }}>
          <Text variant="bodyStrong">Heard back from the authority?</Text>
          <Text variant="small" tone="muted">Record what the official channel told you. It shows on the timeline as reported by you.</Text>
        </View>
      </View>
      {!open ? (
        <Button label="Add update" size="sm" variant="secondary" onPress={() => setOpen(true)} style={{ alignSelf: 'flex-start', marginTop: space.md }} />
      ) : (
        <View style={{ gap: space.md, marginTop: space.md }}>
          <Text variant="smallStrong">What did they say?</Text>
          <View style={styles.buttons}>
            {options.map((o) => <Pill key={o} label={STATUS_META[o].label} selected={status === o} onPress={() => setStatus(o)} variant="sort" />)}
          </View>
          <TextField label="Details" multiline value={note} onChangeText={setNote} maxLength={1500} placeholder="e.g. Helpline said the ward engineer has been assigned" />
          <View style={styles.buttons}>
            <Button label="Save update" variant="primary" size="sm" disabled={!status || note.trim().length < 5} loading={busy} onPress={save} />
            <Button label="Cancel" variant="ghost" size="sm" onPress={() => setOpen(false)} />
          </View>
        </View>
      )}
    </Card>
  );
}

/** Shown to the reporter once a report is past its expected resolution date. */
export function EscalationPanel({ report, onChanged }: { report: Report; onChanged: () => void }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  async function escalate() {
    setBusy(true);
    try {
      await requestEscalation(report.id);
      toast('Escalation ready. File it on the national grievance portal.', 'success');
      onChanged();
    } catch (err) {
      toast(friendlyError(err, 'Could not prepare the escalation.'), 'error');
    } finally {
      setBusy(false);
    }
  }
  return (
    <Notice tone="warning" icon={Megaphone} title="This report is past its expected resolution date">
      <View style={{ gap: space.sm }}>
        <Text variant="small" tone="secondary">CivicSense can prepare an escalation for CPGRAMS, the national grievance portal, citing your original complaint.</Text>
        <Button label="Prepare escalation" icon={ExternalLink} size="sm" variant="secondary" loading={busy} onPress={escalate} style={{ alignSelf: 'flex-start' }} />
      </View>
    </Notice>
  );
}

const styles = StyleSheet.create({
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  buttons: { flexDirection: 'row', gap: space.sm, flexWrap: 'wrap' },
  check: { gap: 6, padding: space.md, borderRadius: radius.control, borderWidth: 1, marginTop: space.md },
});
