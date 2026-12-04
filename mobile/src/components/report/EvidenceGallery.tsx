import { Image } from 'expo-image';
import { Eye, EyeOff, ImageOff, Maximize2, X } from 'lucide-react-native';
import { useState } from 'react';
import { ActivityIndicator, FlatList, Modal, Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { ReportImage } from '@/lib/types';
import { useTheme } from '~/components/providers/ThemeProvider';
import { IconButton } from '~/components/ui/Button';
import { Text } from '~/components/ui/Text';
import { signMedia } from '~/lib/data';
import { radius, space } from '~/lib/theme';

/**
 * Privacy-first evidence photos. Until the viewer chooses to see a photo, only
 * the tiny preview made at upload is shown, blurred; the full image is not even
 * requested. Revealing fetches a short-lived signed link (storage rules decide
 * access). A revealed photo can be hidden again or opened full screen.
 */
export function EvidenceGallery({ images, title }: { images: ReportImage[]; title: string }) {
  const { width } = useWindowDimensions();
  const [index, setIndex] = useState(0);
  const itemWidth = width - space.lg * 2;
  if (images.length === 0) return null;
  return (
    <View>
      <FlatList
        data={images}
        horizontal
        pagingEnabled
        snapToInterval={itemWidth + space.sm}
        decelerationRate="fast"
        showsHorizontalScrollIndicator={false}
        keyExtractor={(i) => i.id}
        contentContainerStyle={{ gap: space.sm, paddingHorizontal: space.lg }}
        onMomentumScrollEnd={(e) => setIndex(Math.round(e.nativeEvent.contentOffset.x / (itemWidth + space.sm)))}
        renderItem={({ item, index: i }) => (
          <EvidencePhoto image={item} width={itemWidth} label={`${item.kind === 'resolution' ? 'Photo of the fix' : 'Evidence photo'} ${i + 1} of ${images.length}, ${title}`} />
        )}
      />
      {images.length > 1 ? (
        <View style={styles.dots} accessibilityLabel={`Photo ${index + 1} of ${images.length}`}>
          {images.map((img, i) => <Dot key={img.id} active={i === index} />)}
        </View>
      ) : null}
    </View>
  );
}

function Dot({ active }: { active: boolean }) {
  const { colors } = useTheme();
  return <View style={{ width: active ? 16 : 6, height: 6, borderRadius: 3, backgroundColor: active ? colors.accent : colors.mutedStronger }} />;
}

function EvidencePhoto({ image, width, label }: { image: ReportImage; width: number; label: string }) {
  const { colors } = useTheme();
  const [revealed, setRevealed] = useState(false);
  const [url, setUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [full, setFull] = useState(false);
  const height = Math.round(width * 0.62);

  async function reveal() {
    setRevealed(true);
    if (url || loading) return;
    setLoading(true);
    setFailed(false);
    try {
      const urls = await signMedia([image.storage_path]);
      if (!urls[image.storage_path]) throw new Error('missing');
      setUrl(urls[image.storage_path]);
    } catch {
      setFailed(true);
      setRevealed(false);
    } finally {
      setLoading(false);
    }
  }

  const showPhoto = revealed && url && !failed;
  return (
    <View style={[styles.photo, { width, height, backgroundColor: colors.mutedStrong }]}>
      {image.blur_data_url ? (
        <Image source={{ uri: image.blur_data_url }} style={StyleSheet.absoluteFill} blurRadius={14} contentFit="cover" />
      ) : null}
      {showPhoto ? (
        <Pressable style={StyleSheet.absoluteFill} onPress={() => setFull(true)} accessibilityRole="imagebutton" accessibilityLabel={`${label}. Open full screen`}>
          <Image source={{ uri: url }} style={StyleSheet.absoluteFill} contentFit="cover" transition={250} onError={() => { setFailed(true); setRevealed(false); }} />
        </Pressable>
      ) : (
        <Pressable
          onPress={reveal}
          accessibilityRole="button"
          accessibilityLabel={`${label}. Hidden for privacy. Show photo`}
          style={({ pressed }) => [StyleSheet.absoluteFill, styles.cover, { backgroundColor: pressed ? colors.imageScrim : colors.imageScrimLight }]}
        >
          {loading ? <ActivityIndicator color={colors.overlayText} /> : failed ? <ImageOff size={22} color={colors.overlayText} /> : <Eye size={22} color={colors.overlayText} />}
          <Text variant="smallStrong" color={colors.overlayText}>{loading ? 'Loading photo' : failed ? 'Could not load. Tap to retry' : 'Tap to see the photo'}</Text>
          <Text variant="caption" color={colors.overlayText} style={{ opacity: 0.85 }}>Photos are hidden until you choose to see them</Text>
        </Pressable>
      )}
      {showPhoto ? (
        <View style={styles.tools}>
          <IconButton icon={EyeOff} tone="onImage" size={40} accessibilityLabel="Hide photo" onPress={() => setRevealed(false)} />
          <IconButton icon={Maximize2} tone="onImage" size={40} accessibilityLabel="Open full screen" onPress={() => setFull(true)} />
        </View>
      ) : null}
      {image.kind === 'resolution' ? (
        <View style={[styles.kind, { backgroundColor: colors.success }]}>
          <Text variant="caption" color={colors.surface} style={{ fontWeight: '700' }}>Fix photo</Text>
        </View>
      ) : null}
      <FullScreen url={full ? url : null} onClose={() => setFull(false)} label={label} />
    </View>
  );
}

function FullScreen({ url, onClose, label }: { url: string | null; onClose: () => void; label: string }) {
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  return (
    <Modal visible={Boolean(url)} onRequestClose={onClose} animationType="fade" statusBarTranslucent navigationBarTranslucent>
      <View style={{ flex: 1, backgroundColor: colors.mediaBackground }}>
        {url ? <Image source={{ uri: url }} style={StyleSheet.absoluteFill} contentFit="contain" accessibilityLabel={label} /> : null}
        <View style={{ position: 'absolute', top: insets.top + space.sm, right: space.md }}>
          <IconButton icon={X} tone="onImage" accessibilityLabel="Close photo" onPress={onClose} />
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  photo: { borderRadius: radius.card, overflow: 'hidden' },
  cover: { alignItems: 'center', justifyContent: 'center', gap: 6, paddingHorizontal: space.xl },
  tools: { position: 'absolute', right: space.sm, bottom: space.sm, flexDirection: 'row', gap: space.sm },
  kind: { position: 'absolute', left: space.sm, top: space.sm, paddingHorizontal: 8, paddingVertical: 3, borderRadius: radius.pill },
  dots: { flexDirection: 'row', justifyContent: 'center', gap: 6, marginTop: space.sm },
});
