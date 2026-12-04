import { Search, X } from 'lucide-react-native';
import { useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, TextInput, View, type TextInputInstance } from 'react-native';
import { useTheme } from '~/components/providers/ThemeProvider';
import { FONT, radius, space } from '~/lib/theme';
import { IconButton } from './Button';

/** A pill-shaped search field, as on the website. Clearing it is one tap. */
export function SearchBar({ value, onChangeText, onSubmit, placeholder, busy, accessibilityLabel }: {
  value: string;
  onChangeText: (text: string) => void;
  onSubmit?: () => void;
  placeholder: string;
  busy?: boolean;
  accessibilityLabel: string;
}) {
  const { colors } = useTheme();
  const [focused, setFocused] = useState(false);
  const input = useRef<TextInputInstance>(null);

  // Clearing the native field too drops the keyboard's half-typed word, which would otherwise be
  // put back by Android's keyboard after the app empties the value.
  function clear() {
    input.current?.clear();
    onChangeText('');
  }

  return (
    <View
      accessibilityRole="search"
      style={[
        styles.bar,
        { backgroundColor: colors.surface, borderColor: focused ? colors.accent : colors.border },
        focused && { boxShadow: `0px 0px 0px 3px ${colors.accentTint}` },
      ]}
    >
      <Search size={18} color={colors.textMuted} strokeWidth={2.1} />
      <TextInput
        ref={input}
        value={value}
        onChangeText={onChangeText}
        onSubmitEditing={onSubmit}
        placeholder={placeholder}
        placeholderTextColor={colors.textDisabled}
        accessibilityLabel={accessibilityLabel}
        returnKeyType="search"
        autoCorrect={false}
        autoCapitalize="none"
        selectionColor={colors.accent}
        cursorColor={colors.accent}
        maxFontSizeMultiplier={1.5}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        style={[styles.input, { color: colors.text, fontFamily: FONT }]}
      />
      {busy ? (
        <ActivityIndicator size="small" color={colors.accent} accessibilityLabel="Searching" />
      ) : value ? (
        <IconButton icon={X} size={34} accessibilityLabel="Clear search" onPress={clear} />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'center', gap: space.sm, height: 48, paddingLeft: space.lg, paddingRight: space.xs, borderRadius: radius.pill, borderWidth: 1 },
  input: { flex: 1, fontSize: 15, height: 46, paddingVertical: 0 },
});
