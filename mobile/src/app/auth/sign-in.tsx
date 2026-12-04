import { router, useLocalSearchParams } from 'expo-router';
import { Eye, EyeOff, LogIn } from 'lucide-react-native';
import { useRef, useState } from 'react';
import { View, type TextInputInstance } from 'react-native';
import { AuthLayout, OrDivider, safeNext } from '~/components/auth/AuthLayout';
import { GoogleButton } from '~/components/auth/GoogleButton';
import { Button, IconButton } from '~/components/ui/Button';
import { TextField } from '~/components/ui/Field';
import { Notice } from '~/components/ui/Surface';
import { Text } from '~/components/ui/Text';
import { signInWithPassword } from '~/lib/auth';
import { space } from '~/lib/theme';

export default function SignInScreen() {
  const params = useLocalSearchParams<{ next?: string }>();
  const next = safeNext(params.next);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const passwordRef = useRef<TextInputInstance>(null);

  function done() {
    if (router.canGoBack()) router.back();
    if (next !== '/') router.push(next as never);
  }

  async function submit() {
    if (!email.trim() || !password) {
      setError('Enter your email and password.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await signInWithPassword(email, password);
      done();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthLayout title="Sign in to CivicSense" subtitle="Report issues near you and follow them until they are fixed.">
      <View style={{ gap: space.lg }}>
        <TextField label="Email" value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" autoComplete="email"
          textContentType="emailAddress" returnKeyType="next" onSubmitEditing={() => passwordRef.current?.focus()} placeholder="you@example.com" />
        <TextField ref={passwordRef} label="Password" value={password} onChangeText={setPassword} secureTextEntry={!show} autoCapitalize="none"
          autoComplete="current-password" textContentType="password" returnKeyType="go" onSubmitEditing={submit}
          right={<IconButton icon={show ? EyeOff : Eye} size={36} accessibilityLabel={show ? 'Hide password' : 'Show password'} onPress={() => setShow((v) => !v)} />} />
        <Button label="Forgot password?" variant="ghost" size="sm" onPress={() => router.push('/auth/forgot-password')} style={{ alignSelf: 'flex-end', marginTop: -space.sm }} />
        {error ? <Notice tone="danger">{error}</Notice> : null}
        <Button label="Sign in" icon={LogIn} variant="primary" size="lg" loading={busy} loadingLabel="Signing in" onPress={submit} fullWidth />
        <OrDivider />
        <GoogleButton onSignedIn={done} />
        <View style={{ flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 4 }}>
          <Text variant="small" tone="secondary">New to CivicSense?</Text>
          <Button label="Create an account" variant="ghost" size="sm" onPress={() => router.replace({ pathname: '/auth/sign-up', params: { next } })} />
        </View>
      </View>
    </AuthLayout>
  );
}
