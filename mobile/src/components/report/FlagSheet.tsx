import { useState } from 'react';
import { View } from 'react-native';
import type { FlagReason } from '@/lib/types';
import { useAuth } from '~/components/providers/AuthProvider';
import { Button } from '~/components/ui/Button';
import { TextField } from '~/components/ui/Field';
import { Sheet, SheetOption } from '~/components/ui/Sheet';
import { Text } from '~/components/ui/Text';
import { useToast } from '~/components/ui/Toast';
import { flagContent } from '~/lib/data';
import { friendlyError } from '~/lib/errors';
import { space } from '~/lib/theme';

const REASONS: { value: FlagReason; label: string; description: string }[] = [
  { value: 'duplicate', label: 'Duplicate', description: 'The same problem is already reported' },
  { value: 'spam', label: 'Spam', description: 'Advertising or nonsense' },
  { value: 'abusive', label: 'Abusive', description: 'Insults, threats or hate' },
  { value: 'privacy', label: 'Privacy', description: 'Shows faces, number plates or personal details' },
  { value: 'misleading', label: 'Misleading', description: 'Wrong place, wrong facts or a fake photo' },
  { value: 'irrelevant', label: 'Not a civic issue', description: 'A private dispute or unrelated' },
  { value: 'other', label: 'Something else', description: 'Tell the moderators below' },
];

/** "Report a problem" with a report: goes to the moderators, who decide. */
export function FlagSheet({ visible, onClose, targetId, targetType = 'report' }: { visible: boolean; onClose: () => void; targetId: string; targetType?: 'report' | 'comment' }) {
  const { user } = useAuth();
  const toast = useToast();
  const [reason, setReason] = useState<FlagReason | null>(null);
  const [details, setDetails] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit() {
    if (!user || !reason) return;
    setBusy(true);
    try {
      await flagContent({ userId: user.id, targetType, targetId, reason, details });
      toast('Thanks. A moderator will look at it.', 'success');
      setReason(null);
      setDetails('');
      onClose();
    } catch (err) {
      toast(friendlyError(err), 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet visible={visible} onClose={onClose} title="What is wrong with this report?">
      {REASONS.map((r) => (
        <SheetOption key={r.value} label={r.label} description={r.description} selected={reason === r.value} onPress={() => setReason(r.value)} />
      ))}
      <View style={{ paddingHorizontal: space.md, paddingTop: space.md, gap: space.md }}>
        <TextField label="Details (optional)" multiline value={details} onChangeText={setDetails} maxLength={500} placeholder="Anything that helps the moderators" />
        <Text variant="caption" tone="muted">Moderators see who flagged a report. Flags never remove anything on their own.</Text>
        <Button label="Send to moderators" variant="primary" disabled={!reason} loading={busy} onPress={submit} fullWidth />
      </View>
    </Sheet>
  );
}
