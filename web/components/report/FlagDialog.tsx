'use client';

import { useState } from 'react';
import toast from 'react-hot-toast';
import { flagContent } from '@/lib/data/client';
import { errorMessage } from '@/lib/format';
import { useAuth } from '@/components/providers/AuthProvider';
import { Modal, Spinner } from '@/components/ui/primitives';
import type { FlagReason } from '@/lib/types';

const REASONS: { value: FlagReason; label: string; hint: string }[] = [
  { value: 'duplicate', label: 'Duplicate', hint: 'The same issue is already reported' },
  { value: 'spam', label: 'Spam', hint: 'Advertising or unrelated content' },
  { value: 'abusive', label: 'Abusive', hint: 'Harassment, hate or threats' },
  { value: 'irrelevant', label: 'Not a civic issue', hint: 'Private dispute or unrelated matter' },
  { value: 'misleading', label: 'Misleading', hint: 'False or manipulated information' },
  { value: 'privacy', label: 'Privacy concern', hint: 'Shows faces, number plates or personal data' },
  { value: 'other', label: 'Other', hint: 'Something else moderators should know' },
];

export function FlagDialog({ open, onClose, targetType, targetId }: { open: boolean; onClose: () => void; targetType: 'report' | 'comment'; targetId: string }) {
  const { user } = useAuth();
  const [reason, setReason] = useState<FlagReason>('duplicate');
  const [details, setDetails] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit() {
    if (!user) return;
    setBusy(true);
    try {
      await flagContent({ userId: user.id, targetType, targetId, reason, details });
      toast.success('Thanks — moderators will review this.');
      onClose();
    } catch (err) {
      toast.error(errorMessage(err, 'Could not send your flag.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal open={open} onClose={onClose} title={`Flag this ${targetType}`}>
      <fieldset className="space-y-1.5">
        <legend className="sr-only">Reason</legend>
        {REASONS.map((r) => (
          <label key={r.value} className="flex items-start gap-3 p-2 rounded hover:bg-base-700 cursor-pointer">
            <input type="radio" name="flag-reason" value={r.value} checked={reason === r.value} onChange={() => setReason(r.value)} className="mt-1 accent-civic-400" />
            <span>
              <span className="block text-sm text-text-primary">{r.label}</span>
              <span className="block text-xs text-text-muted">{r.hint}</span>
            </span>
          </label>
        ))}
      </fieldset>
      <textarea className="textarea mt-3" rows={3} maxLength={1000} placeholder={reason === 'duplicate' ? 'Link or code of the existing report (optional)' : 'Details (optional)'} value={details} onChange={(e) => setDetails(e.target.value)} />
      <p className="text-xs text-text-muted mt-2">Flags are reviewed by people. Nothing is removed automatically.</p>
      <div className="flex justify-end gap-2 mt-4">
        <button className="btn-ghost-sm" onClick={onClose}>Cancel</button>
        <button className="btn-primary-sm" onClick={submit} disabled={busy}>{busy && <Spinner />} Send flag</button>
      </div>
    </Modal>
  );
}
