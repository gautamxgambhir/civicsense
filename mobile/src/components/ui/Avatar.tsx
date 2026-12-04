import { Image } from 'expo-image';
import { View } from 'react-native';
import { initials } from '@/lib/format-core';
import { useTheme } from '~/components/providers/ThemeProvider';
import { Text } from './Text';

export function Avatar({ name, url, size = 28 }: { name?: string | null; url?: string | null; size?: number }) {
  const { colors } = useTheme();
  if (url && /^https:\/\//.test(url)) {
    return <Image source={{ uri: url }} style={{ width: size, height: size, borderRadius: size / 2 }} accessibilityIgnoresInvertColors />;
  }
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: colors.accentTint, alignItems: 'center', justifyContent: 'center' }}>
      <Text variant="caption" tone="accent" style={{ fontSize: Math.max(10, Math.round(size * 0.38)), lineHeight: Math.round(size * 0.5), fontWeight: '700' }}>
        {initials(name)}
      </Text>
    </View>
  );
}
