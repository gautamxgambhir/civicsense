import { router } from 'expo-router';
import { MailCheck } from 'lucide-react-native';
import { useState } from 'react';
import { View } from 'react-native';
import { AuthLayout } from '~/components/auth/AuthLayout';
import { Button } from '~/components/ui/Button';
import { TextField } from '~/components/ui/Field';
import { Notice } from '~/components/ui/Surface';
import { sendPasswordReset } from '~/lib/auth';
import { space } from '~/lib/theme';

export default function ForgotPasswordScreen() {
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) {
      setError('Enter the email you signed up with.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await sendPasswordReset(email);
      setSent(true);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthLayout title="Reset your password" subtitle="We email you a link to set a new password on the CivicSense website.">
      <View style={{ gap: space.lg }}>
        {sent ? (
          <>
            <Notice tone="success" icon={MailCheck}>If an account exists for {email.trim()}, a reset link is on its way. Set a new password from the link, then sign in here.</Notice>
            <Button label="Back to sign in" variant="primary" size="lg" onPress={() => router.back()} fullWidth />
          </>
        ) : (
          <>
            <TextField label="Email" value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" autoComplete="email" placeholder="you@example.com" error={error} />
            <Button label="Send reset link" variant="primary" size="lg" loading={busy} onPress={submit} fullWidth />
          </>
        )}
      </View>
    </AuthLayout>
  );
}
