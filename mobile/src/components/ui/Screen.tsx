import { router } from 'expo-router';
import { ChevronLeft } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '~/components/providers/ThemeProvider';
import { space } from '~/lib/theme';
import { IconButton } from './Button';
import { Text } from './Text';

/** The page background with the status-bar inset. Tab screens leave the bottom to the tab bar. */
export function Screen({ children, style, edges = ['top'] }: { children: ReactNode; style?: StyleProp<ViewStyle>; edges?: ('top' | 'bottom')[] }) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <View
      style={[
        { flex: 1, backgroundColor: colors.page, paddingTop: edges.includes('top') ? insets.top : 0, paddingBottom: edges.includes('bottom') ? insets.bottom : 0 },
        style,
      ]}
    >
      {children}
    </View>
  );
}

/** A top bar with a back button, a title and optional actions. */
export function ScreenHeader({ title, subtitle, right, onBack, back = true }: { title?: string; subtitle?: string; right?: ReactNode; onBack?: () => void; back?: boolean }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.bar, { borderBottomColor: colors.borderSubtle, backgroundColor: colors.page }]}>
      {back ? (
        <IconButton
          icon={ChevronLeft}
          accessibilityLabel="Go back"
          onPress={onBack ?? (() => (router.canGoBack() ? router.back() : router.replace('/')))}
        />
      ) : <View style={{ width: space.sm }} />}
      <View style={{ flex: 1, minWidth: 0 }}>
        {title ? <Text variant="heading" numberOfLines={1} accessibilityRole="header">{title}</Text> : null}
        {subtitle ? <Text variant="caption" tone="muted" numberOfLines={1}>{subtitle}</Text> : null}
      </View>
      {right ? <View style={styles.right}>{right}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'center', gap: space.xs, minHeight: 56, paddingHorizontal: space.xs, borderBottomWidth: StyleSheet.hairlineWidth },
  right: { flexDirection: 'row', alignItems: 'center', gap: 2, paddingRight: space.xs },
});
