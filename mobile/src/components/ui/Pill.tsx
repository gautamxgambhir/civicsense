import type { LucideIcon } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, type StyleProp, type ViewStyle } from 'react-native';
import { useTheme } from '~/components/providers/ThemeProvider';
import { radius, space } from '~/lib/theme';
import { Text } from './Text';

/**
 * A choice in a row of options (sort tabs, filters): a 36dp pill with a 48dp
 * touch area. Selected is the near-black teal chip, as on the website.
 */
export function Pill({ label, selected, onPress, icon: Icon, leading, accessibilityLabel, variant = 'filter', style }: {
  label: string; selected?: boolean; onPress?: () => void; icon?: LucideIcon; leading?: ReactNode; accessibilityLabel?: string;
  /** 'sort' tabs select in the teal action colour; 'filter' chips in near-black, so they never read as a second sort */
  variant?: 'filter' | 'sort';
  style?: StyleProp<ViewStyle>;
}) {
  const { colors } = useTheme();
  const onBg = variant === 'sort' ? colors.accent : colors.chipOn;
  const onFg = variant === 'sort' ? colors.onAccent : colors.onChipOn;
  const fg = selected ? onFg : colors.text;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: Boolean(selected) }}
      accessibilityLabel={accessibilityLabel ?? label}
      onPress={onPress}
      hitSlop={6}
      style={({ pressed }) => [
        styles.pill,
        selected
          ? { backgroundColor: onBg, borderColor: onBg }
          : { backgroundColor: pressed ? colors.pressed : colors.surface, borderColor: pressed ? colors.borderStrong : colors.border },
        style,
      ]}
    >
      {leading}
      {Icon ? <Icon size={15} color={fg} strokeWidth={2.1} /> : null}
      <Text variant="smallStrong" color={fg} style={{ fontWeight: selected && variant === 'sort' ? '600' : '500' }} numberOfLines={1}>{label}</Text>
    </Pressable>
  );
}

/** A horizontally scrolling row of pills with page-edge padding. */
export function PillRow({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={[styles.row, style]} keyboardShouldPersistTaps="handled">
      {children}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  pill: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 36, paddingHorizontal: 14, borderRadius: radius.pill, borderWidth: 1 },
  row: { gap: space.sm, paddingHorizontal: space.lg, alignItems: 'center' },
});
