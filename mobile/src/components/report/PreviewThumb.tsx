import { Image } from 'expo-image';
import { Images } from 'lucide-react-native';
import { StyleSheet, View } from 'react-native';
import { useTheme } from '~/components/providers/ThemeProvider';
import { radius } from '~/lib/theme';
import { Text } from '~/components/ui/Text';

/**
 * The feed's photo preview: only the ~24px preview made at upload, heavily
 * blurred. The full photo is never fetched until someone opens the report and
 * chooses to see it.
 */
export function PreviewThumb({ blur, count, width = 84, height = 66 }: { blur: string | null; count: number; width?: number; height?: number }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.box, { width, height, backgroundColor: colors.mutedStrong }]} accessibilityLabel={count > 1 ? `${count} photos, hidden until opened` : 'Photo, hidden until opened'}>
      {blur ? <Image source={{ uri: blur }} style={StyleSheet.absoluteFill} blurRadius={8} contentFit="cover" /> : null}
      {count > 1 ? (
        <View style={[styles.chip, { backgroundColor: colors.imageScrimStrong }]}>
          <Images size={11} color={colors.overlayText} strokeWidth={2.2} />
          <Text variant="caption" color={colors.overlayText} style={{ fontSize: 11, lineHeight: 13 }}>{count}</Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { borderRadius: radius.thumb, overflow: 'hidden' },
  chip: { position: 'absolute', right: 4, bottom: 4, flexDirection: 'row', alignItems: 'center', gap: 3, paddingHorizontal: 5, paddingVertical: 2, borderRadius: radius.pill },
});
