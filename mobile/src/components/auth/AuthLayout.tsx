import { Image } from 'expo-image';
import type { ReactNode } from 'react';
import { KeyboardAvoidingView, ScrollView, StyleSheet, View } from 'react-native';
import { useTheme } from '~/components/providers/ThemeProvider';
import { Screen, ScreenHeader } from '~/components/ui/Screen';
import { Text } from '~/components/ui/Text';
import { space } from '~/lib/theme';

const MARK = require('../../../assets/brand/civicsense-mark.png');

export function AuthLayout({ title, subtitle, children }: { title: string; subtitle: string; children: ReactNode }) {
  const { colors } = useTheme();
  return (
    <Screen>
      <ScreenHeader />
      <KeyboardAvoidingView behavior="height" style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
          <Image source={MARK} style={styles.mark} tintColor={colors.accent} contentFit="contain" accessibilityIgnoresInvertColors />
          <View style={{ gap: 6 }}>
            <Text variant="title" accessibilityRole="header">{title}</Text>
            <Text variant="body" tone="secondary">{subtitle}</Text>
          </View>
          {children}
        </ScrollView>
      </KeyboardAvoidingView>
    </Screen>
  );
}

export function OrDivider() {
  const { colors } = useTheme();
  return (
    <View style={styles.or} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <View style={[styles.line, { backgroundColor: colors.border }]} />
      <Text variant="caption" tone="muted">or</Text>
      <View style={[styles.line, { backgroundColor: colors.border }]} />
    </View>
  );
}

/** Only internal paths are accepted as a place to return to. */
export function safeNext(next: unknown): string {
  return typeof next === 'string' && next.startsWith('/') && !next.startsWith('//') ? next : '/';
}

const styles = StyleSheet.create({
  body: { paddingHorizontal: space.xl, paddingBottom: space.xxxl, gap: space.xl },
  mark: { width: 48, height: 48 },
  or: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  line: { flex: 1, height: StyleSheet.hairlineWidth },
});
