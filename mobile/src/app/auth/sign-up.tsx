import { router, useLocalSearchParams } from 'expo-router';
import { Eye, EyeOff, MailCheck, UserPlus } from 'lucide-react-native';
import { useState } from 'react';
import { View } from 'react-native';
import { AuthLayout, OrDivider, safeNext } from '~/components/auth/AuthLayout';
import { GoogleButton } from '~/components/auth/GoogleButton';
import { Button, IconButton } from '~/components/ui/Button';
import { TextField } from '~/components/ui/Field';
import { Notice } from '~/components/ui/Surface';
import { Text } from '~/components/ui/Text';
import { signUp } from '~/lib/auth';
import { space } from '~/lib/theme';

export default function SignUpScreen() {
  const params = useLocalSearchParams<{ next?: string }>();
  const next = safeNext(params.next);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [city, setCity] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [checkEmail, setCheckEmail] = useState(false);

  function done() {
    if (router.canGoBack()) router.back();
    if (next !== '/') router.push(next as never);
  }

  async function submit() {
    const e: Record<string, string> = {};
    if (name.trim().length < 2) e.name = 'Enter your name (shown on your reports unless you post anonymously).';
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) e.email = 'Enter a valid email address.';
    if (password.length < 8) e.password = 'Use at least 8 characters.';
    setErrors(e);
    if (Object.keys(e).length) return;
    setBusy(true);
    setError(null);
    try {
      const needsConfirmation = await signUp({ name, email, password, city });
      if (needsConfirmation) setCheckEmail(true);
      else done();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (checkEmail) {
    return (
      <AuthLayout title="Check your email" subtitle={`We sent a confirmation link to ${email.trim()}.`}>
        <Notice tone="success" icon={MailCheck}>Open the link on this phone to confirm your account, then come back and sign in.</Notice>
        <Button label="Go to sign in" variant="primary" size="lg" onPress={() => router.replace({ pathname: '/auth/sign-in', params: { next } })} fullWidth />
      </AuthLayout>
    );
  }

  return (
    <AuthLayout title="Create your account" subtitle="Free. Your reports go to the authority responsible, and you can follow them.">
      <View style={{ gap: space.lg }}>
        <TextField label="Your name" value={name} onChangeText={setName} autoComplete="name" textContentType="name" error={errors.name} placeholder="e.g. Asha Rao" />
        <TextField label="Email" value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" autoComplete="email" error={errors.email} placeholder="you@example.com" />
        <TextField label="Password" value={password} onChangeText={setPassword} secureTextEntry={!show} autoCapitalize="none" autoComplete="new-password"
          textContentType="newPassword" error={errors.password} hint="At least 8 characters"
          right={<IconButton icon={show ? EyeOff : Eye} size={36} accessibilityLabel={show ? 'Hide password' : 'Show password'} onPress={() => setShow((v) => !v)} />} />
        <TextField label="City (optional)" value={city} onChangeText={setCity} autoComplete="postal-address-locality" placeholder="e.g. Pune" />
        {error ? <Notice tone="danger">{error}</Notice> : null}
        <Button label="Create account" icon={UserPlus} variant="primary" size="lg" loading={busy} loadingLabel="Creating account" onPress={submit} fullWidth />
        <OrDivider />
        <GoogleButton onSignedIn={done} />
        <Text variant="caption" tone="muted" style={{ textAlign: 'center' }}>By creating an account you agree that your reports are public. You can post anonymously.</Text>
        <View style={{ flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 4 }}>
          <Text variant="small" tone="secondary">Have an account?</Text>
          <Button label="Sign in" variant="ghost" size="sm" onPress={() => router.replace({ pathname: '/auth/sign-in', params: { next } })} />
        </View>
      </View>
    </AuthLayout>
  );
}
