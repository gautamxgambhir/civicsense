import type { LucideIcon } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View, type PressableProps, type StyleProp, type ViewStyle } from 'react-native';
import { useTheme } from '~/components/providers/ThemeProvider';
import { radius, type Palette } from '~/lib/theme';
import { Text } from './Text';

export type ButtonVariant = 'primary' | 'secondary' | 'tonal' | 'ghost' | 'danger';
export type ButtonSize = 'lg' | 'md' | 'sm';

interface ButtonProps extends Omit<PressableProps, 'children' | 'style'> {
  label: string;
  variant?: ButtonVariant;
  size?: ButtonSize;
  icon?: LucideIcon;
  /** A custom mark before the label (e.g. a brand logo) */
  leading?: ReactNode;
  /** Icon after the label */
  trailingIcon?: LucideIcon;
  loading?: boolean;
  /** Label shown while loading, e.g. "Submitting" */
  loadingLabel?: string;
  fullWidth?: boolean;
  style?: StyleProp<ViewStyle>;
}

function colorsFor(variant: ButtonVariant, c: Palette, pressed: boolean) {
  switch (variant) {
    case 'primary': return { bg: pressed ? c.accentPressed : c.accent, fg: c.onAccent, border: 'transparent' };
    case 'tonal': return { bg: pressed ? c.accentTintStrong : c.accentTint, fg: c.accentText, border: 'transparent' };
    case 'ghost': return { bg: pressed ? c.pressed : 'transparent', fg: c.text, border: 'transparent' };
    case 'danger': return { bg: pressed ? c.dangerText : c.danger, fg: c.onDanger, border: 'transparent' };
    default: return { bg: pressed ? c.pressed : c.surface, fg: c.text, border: pressed ? c.borderStrong : c.border };
  }
}

const HEIGHT: Record<ButtonSize, number> = { lg: 52, md: 48, sm: 40 };

/** Pill buttons, as on the website. Every state is drawn: pressed, disabled, loading. */
export function Button({
  label, variant = 'secondary', size = 'md', icon: Icon, leading, trailingIcon: Trailing, loading, loadingLabel, fullWidth, disabled, style, ...rest
}: ButtonProps) {
  const { colors } = useTheme();
  const inactive = disabled || loading;
  const iconSize = size === 'sm' ? 16 : 18;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={rest.accessibilityLabel ?? label}
      accessibilityState={{ disabled: Boolean(inactive), busy: Boolean(loading) }}
      disabled={inactive}
      hitSlop={size === 'sm' ? 4 : 0}
      {...rest}
      style={({ pressed }) => {
        const c = colorsFor(variant, colors, pressed);
        return [
          styles.base,
          { height: HEIGHT[size], paddingHorizontal: size === 'sm' ? 14 : 20, backgroundColor: c.bg, borderColor: c.border },
          fullWidth && styles.full,
          inactive && !loading && styles.disabled,
          style,
        ];
      }}
    >
      {({ pressed }) => {
        const c = colorsFor(variant, colors, pressed);
        return (
          <View style={styles.row}>
            {loading ? <ActivityIndicator size="small" color={c.fg} /> : Icon ? <Icon size={iconSize} color={c.fg} strokeWidth={2.1} /> : leading ?? null}
            <Text variant={size === 'sm' ? 'smallStrong' : 'button'} color={c.fg} numberOfLines={1}>
              {loading && loadingLabel ? loadingLabel : label}
            </Text>
            {Trailing && !loading ? <Trailing size={iconSize} color={c.fg} strokeWidth={2.1} /> : null}
          </View>
        );
      }}
    </Pressable>
  );
}

interface IconButtonProps extends Omit<PressableProps, 'children' | 'style'> {
  icon: LucideIcon;
  accessibilityLabel: string;
  active?: boolean;
  tone?: 'default' | 'accent' | 'onImage';
  size?: number;
  style?: StyleProp<ViewStyle>;
}

/** A 44dp round icon control with a 48dp touch area. Always carries a spoken label. */
export function IconButton({ icon: Icon, active, tone = 'default', size = 44, disabled, style, ...rest }: IconButtonProps) {
  const { colors } = useTheme();
  const fg = tone === 'onImage' ? colors.overlayText : active || tone === 'accent' ? colors.accent : colors.text;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: Boolean(disabled), selected: active }}
      disabled={disabled}
      hitSlop={Math.max(0, (48 - size) / 2)}
      {...rest}
      style={({ pressed }) => [
        styles.icon,
        { width: size, height: size },
        tone === 'onImage' && { backgroundColor: pressed ? colors.imageScrimStrong : colors.imageScrim },
        tone !== 'onImage' && { backgroundColor: pressed ? colors.pressed : active ? colors.accentTint : 'transparent' },
        disabled && styles.disabled,
        style,
      ]}
    >
      <Icon size={Math.round(size * 0.5)} color={fg} strokeWidth={2} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: { borderRadius: radius.pill, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  full: { alignSelf: 'stretch' },
  disabled: { opacity: 0.5 },
  icon: { borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
});
