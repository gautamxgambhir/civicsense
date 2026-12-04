import { Text as RNText, type TextProps, type TextStyle } from 'react-native';
import { useTheme } from '~/components/providers/ThemeProvider';
import { FONT, type Palette, type TypeVariant, type as typeScale } from '~/lib/theme';

export type TextTone = 'primary' | 'secondary' | 'muted' | 'disabled' | 'accent' | 'danger' | 'success' | 'warning' | 'onAccent';

export function toneColor(colors: Palette, tone: TextTone): string {
  switch (tone) {
    case 'secondary': return colors.textSecondary;
    case 'muted': return colors.textMuted;
    case 'disabled': return colors.textDisabled;
    case 'accent': return colors.accentText;
    case 'danger': return colors.dangerText;
    case 'success': return colors.success;
    case 'warning': return colors.warning;
    case 'onAccent': return colors.onAccent;
    default: return colors.text;
  }
}

export interface AppTextProps extends TextProps {
  variant?: TypeVariant;
  tone?: TextTone;
  /** Overrides tone */
  color?: string;
}

/** All text in the app: Inter at a size from the type scale, in a colour from the theme. */
export function Text({ variant = 'body', tone = 'primary', color, style, maxFontSizeMultiplier, ...rest }: AppTextProps) {
  const { colors } = useTheme();
  return (
    <RNText
      {...rest}
      maxFontSizeMultiplier={maxFontSizeMultiplier ?? 1.5}
      style={[{ fontFamily: FONT, color: color ?? toneColor(colors, tone) }, typeScale[variant] as TextStyle, style]}
    />
  );
}
