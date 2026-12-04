import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { Camera, CircleCheck, ImagePlus, RotateCcw, ShieldCheck, Trash2 } from 'lucide-react-native';
import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import { MAX_IMAGES } from '@/lib/validation/report';
import { useTheme } from '~/components/providers/ThemeProvider';
import { Button, IconButton } from '~/components/ui/Button';
import { Notice, ProgressBar } from '~/components/ui/Surface';
import { Text } from '~/components/ui/Text';
import { useToast } from '~/components/ui/Toast';
import { openAppSettings } from '~/lib/location';
import { radius, space } from '~/lib/theme';
import type { Composer, ComposerPhoto } from './useComposer';

/** Step 1: camera first. Photos are optional but make reports far more actionable. */
export function PhotosStep({ c }: { c: Composer }) {
  const { colors } = useTheme();
  const toast = useToast();
  const { width } = useWindowDimensions();
  const [cameraBlocked, setCameraBlocked] = useState(false);
  const room = MAX_IMAGES - c.photos.length;
  const tile = Math.floor((width - space.lg * 2 - space.sm * 2) / 3);

  async function takePhoto() {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) {
      setCameraBlocked(!perm.canAskAgain);
      if (perm.canAskAgain) toast('Camera permission is needed to take a photo. You can pick from the gallery instead.');
      return;
    }
    setCameraBlocked(false);
    const res = await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 1, exif: false });
    if (!res.canceled && res.assets?.length) await c.addAssets(res.assets);
  }

  async function pickFromGallery() {
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'], allowsMultipleSelection: true, selectionLimit: room, quality: 1, exif: false, orderedSelection: true,
    });
    if (!res.canceled && res.assets?.length) {
      const skipped = await c.addAssets(res.assets);
      if (skipped > 0) toast(`Only ${MAX_IMAGES} photos fit on a report, so ${skipped} ${skipped === 1 ? 'was' : 'were'} left out.`);
    }
  }

  return (
    <View style={{ gap: space.lg }}>
      <View style={{ gap: 6 }}>
        <Text variant="title" accessibilityRole="header">Photograph the problem</Text>
        <Text variant="body" tone="secondary">Clear photos help the authority act faster. Optional, but strongly recommended. Up to {MAX_IMAGES}.</Text>
      </View>

      {room > 0 ? (
        <View style={{ gap: space.sm }}>
          <Button label="Take a photo" icon={Camera} variant="primary" size="lg" onPress={takePhoto} fullWidth />
          <Button label="Choose from gallery" icon={ImagePlus} variant="secondary" size="lg" onPress={pickFromGallery} fullWidth />
        </View>
      ) : (
        <Notice tone="info">You have added the most photos a report can hold ({MAX_IMAGES}). Remove one to add another.</Notice>
      )}

      {cameraBlocked ? (
        <Notice tone="warning" title="Camera is turned off for CivicSense"
          action={<Button label="Open settings" size="sm" variant="secondary" onPress={openAppSettings} style={{ alignSelf: 'flex-start', marginTop: 4 }} />}>
          Allow the camera in Settings, or choose photos from your gallery.
        </Notice>
      ) : null}

      {c.photos.length > 0 ? (
        <View style={styles.grid}>
          {c.photos.map((p) => <PhotoTile key={p.localId} photo={p} size={tile} onRemove={() => c.removePhoto(p.localId)} onRetry={() => c.retryPhoto(p.localId)} />)}
        </View>
      ) : null}

      <View style={[styles.privacy, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <ShieldCheck size={18} color={colors.accent} strokeWidth={2} />
        <Text variant="small" tone="secondary" style={{ flex: 1 }}>
          Location data inside photos is removed on your phone before upload. Avoid faces and number plates. Photos stay hidden in the feed until someone chooses to see them.
        </Text>
      </View>
    </View>
  );
}

function PhotoTile({ photo, size, onRemove, onRetry }: { photo: ComposerPhoto; size: number; onRemove: () => void; onRetry: () => void }) {
  const { colors } = useTheme();
  const busy = photo.status === 'processing' || photo.status === 'uploading';
  return (
    <View style={[styles.tile, { width: size, height: size, backgroundColor: colors.muted }]}>
      <Image source={{ uri: photo.previewUri }} style={[StyleSheet.absoluteFill, busy && { opacity: 0.6 }]} contentFit="cover" accessibilityLabel="Selected photo" />
      {busy ? (
        <View style={[StyleSheet.absoluteFill, styles.overlay, { backgroundColor: colors.imageScrimLight }]}>
          <ActivityIndicator color={colors.overlayText} />
          <Text variant="caption" color={colors.overlayText}>{photo.status === 'processing' ? 'Preparing' : `Uploading ${Math.round(photo.progress * 100)}%`}</Text>
          {photo.status === 'uploading' ? <ProgressBar value={photo.progress} style={{ width: '70%' }} /> : null}
        </View>
      ) : null}
      {photo.status === 'error' ? (
        <Pressable onPress={onRetry} accessibilityRole="button" accessibilityLabel={`${photo.error ?? 'Upload failed'}. Retry`}
          style={[StyleSheet.absoluteFill, styles.overlay, { backgroundColor: colors.errorScrim }]}>
          <RotateCcw size={18} color={colors.overlayText} strokeWidth={2.2} />
          <Text variant="caption" color={colors.overlayText} style={{ textAlign: 'center' }} numberOfLines={3}>{photo.error ?? 'Upload failed'}. Tap to retry</Text>
        </Pressable>
      ) : null}
      {photo.status === 'done' ? (
        <View style={[styles.done, { backgroundColor: colors.success }]} accessibilityLabel="Uploaded">
          <CircleCheck size={14} color={colors.surface} strokeWidth={2.6} />
        </View>
      ) : null}
      <View style={styles.remove}>
        <IconButton icon={Trash2} tone="onImage" size={34} accessibilityLabel="Remove photo" onPress={onRemove} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  tile: { borderRadius: radius.thumb, overflow: 'hidden' },
  overlay: { alignItems: 'center', justifyContent: 'center', gap: 4, padding: 6 },
  done: { position: 'absolute', left: 6, bottom: 6, width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  remove: { position: 'absolute', top: 4, right: 4 },
  privacy: { flexDirection: 'row', gap: space.md, padding: space.md, borderRadius: radius.control, borderWidth: StyleSheet.hairlineWidth },
});
