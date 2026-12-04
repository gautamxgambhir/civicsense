import { CircleAlert } from 'lucide-react-native';
import { forwardRef, useState, type ReactNode } from 'react';
import { StyleSheet, TextInput, View, type StyleProp, type TextInputInstance, type TextInputProps, type ViewStyle } from 'react-native';
import { useTheme } from '~/components/providers/ThemeProvider';
import { FONT, radius } from '~/lib/theme';
import { Text } from './Text';

interface FieldProps extends TextInputProps {
  label: string;
  hint?: string;
  error?: string | null;
  /** Shows "n/max" under the field */
  counter?: boolean;
  right?: ReactNode;
  footer?: ReactNode;
  containerStyle?: StyleProp<ViewStyle>;
}

/** A labelled text input. The label sits above (placeholders are examples, never labels). */
export const TextField = forwardRef<TextInputInstance, FieldProps>(function TextField(
  { label, hint, error, counter, right, footer, containerStyle, multiline, editable = true, style, onFocus, onBlur, value, maxLength, ...rest },
  ref,
) {
  const { colors } = useTheme();
  const [focused, setFocused] = useState(false);
  const borderColor = error ? colors.danger : focused ? colors.accent : colors.border;
  return (
    <View style={[{ gap: 6 }, containerStyle]}>
      <Text variant="smallStrong" tone="primary" nativeID={`label-${label}`}>{label}</Text>
      <View
        style={[
          styles.box,
          { borderColor, backgroundColor: colors.surface, opacity: editable ? 1 : 0.55 },
          focused && !error && { boxShadow: `0px 0px 0px 3px ${colors.accentTint}` },
          multiline && styles.multiBox,
        ]}
      >
        <TextInput
          ref={ref}
          accessibilityLabel={label}
          accessibilityHint={hint}
          aria-invalid={Boolean(error)}
          placeholderTextColor={colors.textDisabled}
          selectionColor={colors.accent}
          cursorColor={colors.accent}
          editable={editable}
          multiline={multiline}
          value={value}
          maxLength={maxLength}
          textAlignVertical={multiline ? 'top' : 'center'}
          onFocus={(e) => { setFocused(true); onFocus?.(e); }}
          onBlur={(e) => { setFocused(false); onBlur?.(e); }}
          maxFontSizeMultiplier={1.5}
          {...rest}
          style={[styles.input, { color: colors.text, fontFamily: FONT }, multiline && styles.multiInput, style]}
        />
        {right}
      </View>
      {footer}
      {error ? (
        <View style={styles.errorRow} accessibilityLiveRegion="polite">
          <CircleAlert size={14} color={colors.dangerText} strokeWidth={2.2} />
          <Text variant="small" tone="danger" style={{ flex: 1 }}>{error}</Text>
        </View>
      ) : hint || counter ? (
        <View style={styles.hintRow}>
          {hint ? <Text variant="small" tone="muted" style={{ flex: 1 }}>{hint}</Text> : <View style={{ flex: 1 }} />}
          {counter && maxLength ? <Text variant="caption" tone="muted">{(value ?? '').length}/{maxLength}</Text> : null}
        </View>
      ) : null}
    </View>
  );
});

const styles = StyleSheet.create({
  box: { flexDirection: 'row', alignItems: 'center', minHeight: 48, borderWidth: 1, borderRadius: radius.control, paddingHorizontal: 14 },
  multiBox: { alignItems: 'flex-start', paddingVertical: 4 },
  input: { flex: 1, fontSize: 15, lineHeight: 21, paddingVertical: 12, minHeight: 46 },
  multiInput: { minHeight: 132, paddingTop: 10 },
  errorRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 6 },
  hintRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
});
