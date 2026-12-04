import * as Haptics from 'expo-haptics';
import { Platform } from 'react-native';

/** A light tap for toggles (support, follow, save). */
export function tap(): void {
  if (Platform.OS === 'web') return;
  void Haptics.selectionAsync().catch(() => undefined);
}

/** Confirms a completed action such as submitting a report. */
export function success(): void {
  if (Platform.OS === 'web') return;
  void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
}

export function warn(): void {
  if (Platform.OS === 'web') return;
  void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => undefined);
}
