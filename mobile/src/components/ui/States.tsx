import { CloudOff, type LucideIcon } from 'lucide-react-native';
import { useEffect, type ReactNode } from 'react';
import { StyleSheet, View, type DimensionValue, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import { useTheme } from '~/components/providers/ThemeProvider';
import { friendlyError, isNetworkError } from '~/lib/errors';
import { radius, space } from '~/lib/theme';
import { Button } from './Button';
import { Text } from './Text';

/** A placeholder block for content that is loading. Holds still when the system asks for reduced motion. */
export function Skeleton({ width = '100%', height = 14, round = radius.sm, style }: { width?: DimensionValue; height?: number; round?: number; style?: StyleProp<ViewStyle> }) {
  const { colors } = useTheme();
  const reduced = useReducedMotion();
  const opacity = useSharedValue(1);
  useEffect(() => {
    if (!reduced) opacity.value = withRepeat(withTiming(0.45, { duration: 850 }), -1, true);
  }, [reduced, opacity]);
  const animated = useAnimatedStyle(() => ({ opacity: opacity.value }));
  return <Animated.View style={[{ width, height, borderRadius: round, backgroundColor: colors.muted }, animated, style]} />;
}

export function EmptyState({ icon: Icon, title, body, action }: { icon: LucideIcon; title: string; body?: string; action?: ReactNode }) {
  const { colors } = useTheme();
  return (
    <View style={styles.empty} accessibilityRole="summary">
      <View style={[styles.well, { backgroundColor: colors.accentTint }]}>
        <Icon size={26} color={colors.accent} strokeWidth={1.9} />
      </View>
      <Text variant="heading" style={{ textAlign: 'center' }}>{title}</Text>
      {body ? <Text variant="body" tone="secondary" style={{ textAlign: 'center', maxWidth: 320 }}>{body}</Text> : null}
      {action ? <View style={{ marginTop: space.sm }}>{action}</View> : null}
    </View>
  );
}

/** What went wrong and how to fix it, with a retry. */
export function ErrorState({ error, onRetry, title }: { error: unknown; onRetry?: () => void; title?: string }) {
  const offline = isNetworkError(error);
  return (
    <EmptyState
      icon={CloudOff}
      title={title ?? (offline ? 'You are offline' : 'This did not load')}
      body={friendlyError(error, 'Something went wrong while loading. Try again.')}
      action={onRetry ? <Button label="Try again" variant="secondary" onPress={onRetry} /> : undefined}
    />
  );
}

const styles = StyleSheet.create({
  empty: { alignItems: 'center', justifyContent: 'center', gap: space.sm, paddingHorizontal: space.xxl, paddingVertical: 48 },
  well: { width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center', marginBottom: space.xs },
});
