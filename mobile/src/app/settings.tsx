import Constants from 'expo-constants';
import { router } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { ExternalLink, Globe, LogOut, Moon, Shield, Smartphone, Sun, type LucideIcon } from 'lucide-react-native';
import { useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useAuth } from '~/components/providers/AuthProvider';
import { useTheme, type ThemePreference } from '~/components/providers/ThemeProvider';
import { Button } from '~/components/ui/Button';
import { TextField } from '~/components/ui/Field';
import { Screen, ScreenHeader } from '~/components/ui/Screen';
import { Card, Section } from '~/components/ui/Surface';
import { Text } from '~/components/ui/Text';
import { useToast } from '~/components/ui/Toast';
import { SITE_URL } from '~/lib/config';
import { updateProfile } from '~/lib/data';
import { friendlyError } from '~/lib/errors';
import { radius, space } from '~/lib/theme';

const THEMES: { value: ThemePreference; label: string; icon: LucideIcon }[] = [
  { value: 'system', label: 'Match phone', icon: Smartphone },
  { value: 'light', label: 'Light', icon: Sun },
  { value: 'dark', label: 'Dark', icon: Moon },
];

export default function SettingsScreen() {
  const { colors, preference, setPreference } = useTheme();
  const { user, profile, signOut, refreshProfile } = useAuth();
  const toast = useToast();
  const [name, setName] = useState(profile?.display_name ?? '');
  const [city, setCity] = useState(profile?.home_city ?? '');
  const [saving, setSaving] = useState(false);
  const changed = Boolean(profile) && (name.trim() !== (profile?.display_name ?? '') || (city.trim() || null) !== (profile?.home_city ?? null));

  async function save() {
    if (!user) return;
    if (name.trim().length < 2) {
      toast('Your name needs at least 2 characters.', 'error');
      return;
    }
    setSaving(true);
    try {
      await updateProfile(user.id, { display_name: name.trim(), home_city: city.trim() || null });
      refreshProfile();
      toast('Profile saved', 'success');
    } catch (err) {
      toast(friendlyError(err), 'error');
    } finally {
      setSaving(false);
    }
  }

  function confirmSignOut() {
    Alert.alert('Sign out?', 'Your unsent report draft on this phone will be deleted.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Sign out', style: 'destructive', onPress: async () => { await signOut(); router.replace('/'); } },
    ]);
  }

  return (
    <Screen>
      <ScreenHeader title="Settings" />
      <ScrollView contentContainerStyle={{ padding: space.lg, gap: space.lg, paddingBottom: space.xxxl }} keyboardShouldPersistTaps="handled">
        {user ? (
          <Section title="Your profile" hint={user.email ?? undefined}>
            <View style={{ gap: space.lg }}>
              <TextField label="Name" value={name} onChangeText={setName} maxLength={60} hint="Shown on your reports, unless you post anonymously" />
              <TextField label="City" value={city} onChangeText={setCity} maxLength={80} placeholder="e.g. Pune" />
              <Button label="Save profile" variant="primary" disabled={!changed} loading={saving} onPress={save} style={{ alignSelf: 'flex-start' }} />
            </View>
          </Section>
        ) : null}

        <Section title="Appearance">
          <View style={styles.themes} accessibilityRole="radiogroup" accessibilityLabel="Theme">
            {THEMES.map((t) => {
              const on = preference === t.value;
              return (
                <Pressable key={t.value} onPress={() => setPreference(t.value)} accessibilityRole="radio" accessibilityState={{ checked: on }}
                  style={({ pressed }) => [styles.theme, { borderColor: on ? colors.accent : colors.border, backgroundColor: on ? colors.accentTint : pressed ? colors.pressed : colors.surface }]}>
                  <t.icon size={20} color={on ? colors.accent : colors.textSecondary} strokeWidth={2} />
                  <Text variant="smallStrong" color={on ? colors.accentText : colors.text}>{t.label}</Text>
                </Pressable>
              );
            })}
          </View>
        </Section>

        <Card padded={false}>
          <Row icon={Globe} label="CivicSense on the web" onPress={() => WebBrowser.openBrowserAsync(SITE_URL)} />
          <Row icon={Shield} label="Privacy" onPress={() => WebBrowser.openBrowserAsync(`${SITE_URL}/privacy`)} />
          <Row icon={ExternalLink} label="About CivicSense" onPress={() => WebBrowser.openBrowserAsync(`${SITE_URL}/about`)} last />
        </Card>

        {user ? <Button label="Sign out" icon={LogOut} variant="danger" onPress={confirmSignOut} fullWidth /> : null}

        <Text variant="caption" tone="muted" style={{ textAlign: 'center' }}>
          CivicSense for Android {Constants.expoConfig?.version ?? ''}. Map data from OpenStreetMap contributors.
        </Text>
      </ScrollView>
    </Screen>
  );
}

function Row({ icon: Icon, label, onPress, last }: { icon: LucideIcon; label: string; onPress: () => void; last?: boolean }) {
  const { colors } = useTheme();
  return (
    <Pressable onPress={onPress} accessibilityRole="link"
      style={({ pressed }) => [styles.row, { backgroundColor: pressed ? colors.pressed : 'transparent', borderBottomColor: colors.borderSubtle, borderBottomWidth: last ? 0 : StyleSheet.hairlineWidth }]}>
      <Icon size={19} color={colors.textSecondary} strokeWidth={2} />
      <Text variant="bodyStrong" style={{ flex: 1, fontWeight: '500' }}>{label}</Text>
      <ExternalLink size={16} color={colors.textMuted} strokeWidth={2} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  themes: { flexDirection: 'row', gap: space.sm },
  theme: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: space.md, borderRadius: radius.control, borderWidth: 1, minHeight: 72 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 56, paddingHorizontal: space.lg },
});
