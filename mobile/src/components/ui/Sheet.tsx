import type { LucideIcon } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '~/components/providers/ThemeProvider';
import { radius, space } from '~/lib/theme';
import { Text } from './Text';

/**
 * A bottom sheet for menus and short forms. Back button and tapping outside close
 * it; focus moves into it while open (Android dialog semantics).
 */
export function Sheet({ visible, onClose, title, children }: { visible: boolean; onClose: () => void; title?: string; children: ReactNode }) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
        <Pressable style={[StyleSheet.absoluteFill, { backgroundColor: colors.scrim }]} onPress={onClose} accessibilityLabel="Close" accessibilityRole="button" />
        <View style={{ flex: 1 }} pointerEvents="box-none" />
        <View
          accessibilityViewIsModal
          style={[styles.sheet, { backgroundColor: colors.surface, paddingBottom: insets.bottom + space.lg, boxShadow: colors.shadowPop }]}
        >
          <View style={[styles.handle, { backgroundColor: colors.mutedStrong }]} />
          {title ? <Text variant="heading" accessibilityRole="header" style={styles.title}>{title}</Text> : null}
          <ScrollView bounces={false} keyboardShouldPersistTaps="handled" style={{ maxHeight: 560 }}>
            {children}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

/** One option in a sheet menu: icon, label, optional description. Destructive options are red. */
export function SheetOption({ icon: Icon, label, description, onPress, destructive, selected }: {
  icon?: LucideIcon; label: string; description?: string; onPress: () => void; destructive?: boolean; selected?: boolean;
}) {
  const { colors } = useTheme();
  const fg = destructive ? colors.dangerText : colors.text;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: Boolean(selected) }}
      onPress={onPress}
      style={({ pressed }) => [styles.option, { backgroundColor: pressed ? colors.pressed : selected ? colors.accentTint : 'transparent' }]}
    >
      {Icon ? <Icon size={20} color={destructive ? colors.dangerText : selected ? colors.accent : colors.textSecondary} strokeWidth={2} /> : null}
      <View style={{ flex: 1 }}>
        <Text variant="bodyStrong" color={fg} style={{ fontWeight: '500' }}>{label}</Text>
        {description ? <Text variant="small" tone="muted">{description}</Text> : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  sheet: { borderTopLeftRadius: radius.sheet, borderTopRightRadius: radius.sheet, paddingHorizontal: space.sm, paddingTop: space.sm },
  handle: { alignSelf: 'center', width: 36, height: 4, borderRadius: 2, marginBottom: space.md },
  title: { paddingHorizontal: space.md, marginBottom: space.sm },
  option: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 52, paddingHorizontal: space.md, paddingVertical: space.sm, borderRadius: radius.control },
});
