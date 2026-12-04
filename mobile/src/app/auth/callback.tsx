import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { useTheme } from '~/components/providers/ThemeProvider';
import { Button } from '~/components/ui/Button';
import { Screen } from '~/components/ui/Screen';
import { Notice } from '~/components/ui/Surface';
import { Text } from '~/components/ui/Text';
import { exchangeCodeOnce } from '~/lib/auth';
import { space } from '~/lib/theme';

/**
 * Lands here when the website hands a Google sign-in back to the app
 * (civicsense://auth/callback?code=...). Usually the sign-in screen has already
 * finished the exchange; exchangeCodeOnce makes the second attempt a no-op.
 */
export default function AuthCallback() {
  const { colors } = useTheme();
  const { code, error } = useLocalSearchParams<{ code?: string; error?: string }>();
  const [problem, setProblem] = useState<string | null>(error ? 'Google sign-in did not finish. Try again.' : null);

  useEffect(() => {
    if (!code) {
      if (!error) router.replace('/');
      return;
    }
    exchangeCodeOnce(code)
      .then(() => router.replace('/'))
      .catch((err: Error) => setProblem(err.message));
  }, [code, error]);

  return (
    <Screen>
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: space.xl, gap: space.lg }}>
        {problem ? (
          <>
            <Notice tone="danger" style={{ alignSelf: 'stretch' }}>{problem}</Notice>
            <Button label="Back to sign in" variant="primary" onPress={() => router.replace('/auth/sign-in')} />
          </>
        ) : (
          <>
            <ActivityIndicator color={colors.accent} size="large" />
            <Text variant="body" tone="secondary">Signing you in</Text>
          </>
        )}
      </View>
    </Screen>
  );
}
