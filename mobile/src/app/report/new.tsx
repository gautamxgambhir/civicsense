import { Redirect, router } from 'expo-router';
import { ArrowLeft, ArrowRight, Send, X } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, ActivityIndicator, Alert, BackHandler, KeyboardAvoidingView, ScrollView, StyleSheet, View, type ScrollViewInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { DetailsStep } from '~/components/composer/DetailsStep';
import { PhotosStep } from '~/components/composer/PhotosStep';
import { PlaceStep } from '~/components/composer/PlaceStep';
import { ReviewStep } from '~/components/composer/ReviewStep';
import { useComposer } from '~/components/composer/useComposer';
import { useAuth } from '~/components/providers/AuthProvider';
import { useTheme } from '~/components/providers/ThemeProvider';
import { Button, IconButton } from '~/components/ui/Button';
import { Screen } from '~/components/ui/Screen';
import { Notice } from '~/components/ui/Surface';
import { Text } from '~/components/ui/Text';
import { useToast } from '~/components/ui/Toast';
import { ApiError, friendlyError, isNetworkError } from '~/lib/errors';
import { success, warn } from '~/lib/feedback';
import { space } from '~/lib/theme';

const STEPS = ['Photos', 'Place', 'Details', 'Review'] as const;

export default function NewReportScreen() {
  const { user, ready: authReady } = useAuth();
  if (authReady && !user) return <Redirect href={{ pathname: '/auth/sign-in', params: { next: '/report/new' } }} />;
  if (!user) return null;
  return <Composer />;
}

function Composer() {
  const { colors } = useTheme();
  const toast = useToast();
  const insets = useSafeAreaInsets();
  const c = useComposer();
  const [step, setStep] = useState(0);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [mapActive, setMapActive] = useState(false);
  const scroll = useRef<ScrollViewInstance>(null);
  const announced = useRef(false);

  useEffect(() => {
    if (c.restored && !announced.current) {
      announced.current = true;
      toast('Continuing your saved draft');
    }
  }, [c.restored, toast]);

  const hasContent = Boolean(c.photos.length || c.description.trim() || c.location);

  // Android back goes to the previous step before leaving the form; leaving keeps the draft.
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (submitting) return true;
      if (step > 0) {
        go(step - 1);
        return true;
      }
      if (hasContent) toast('Draft saved on this phone. Pick up where you left off any time.');
      return false;
    });
    return () => sub.remove();
  });

  function go(next: number) {
    setErrors({});
    setStep(next);
    scroll.current?.scrollTo({ y: 0, animated: false });
    AccessibilityInfo.announceForAccessibility(`Step ${next + 1} of 4, ${STEPS[next]}`);
  }

  function validate(target: number): boolean {
    const e: Record<string, string> = {};
    if (target >= 2) {
      if (!c.location) e.location = 'Set the place first: use your location, search, or drag the map.';
      else if (c.placeError?.includes('outside India')) e.location = c.placeError;
    }
    if (target >= 3 && c.description.trim().length < 20) e.description = 'Describe the issue in at least 20 characters.';
    if (target >= 4) {
      if (c.title.trim().length < 8) e.title = 'Add a clear title (at least 8 characters).';
      if (!c.category) e.category = 'Choose a category.';
    }
    setErrors(e);
    if (Object.keys(e).length) {
      warn();
      if (e.location && step !== 1) go(1);
      return false;
    }
    return true;
  }

  function next() {
    if (step === 0 && c.failed) {
      toast('Some photos did not upload. Retry them or remove them.', 'error');
      return;
    }
    if (!validate(step + 1)) return;
    go(step + 1);
  }

  async function submit() {
    if (!validate(4)) return;
    if (c.uploading) {
      toast('Waiting for photos to finish uploading.');
      return;
    }
    if (c.failed) {
      toast('Some photos did not upload. Go back to Photos to retry or remove them.', 'error');
      return;
    }
    setSubmitting(true);
    try {
      const result = await c.submit();
      success();
      router.replace({ pathname: '/issue/[id]', params: { id: result.id, new: '1' } });
    } catch (err) {
      warn();
      if (isNetworkError(err)) {
        toast('No connection. Your report is saved on this phone. Submit again when you are back online.', 'error');
      } else if (err instanceof ApiError && err.status === 401) {
        Alert.alert('Sign in again', 'Your session expired. Sign in again; your report is saved and will be here.', [
          { text: 'Sign in', onPress: () => router.push({ pathname: '/auth/sign-in', params: { next: '/report/new' } }) },
        ]);
      } else {
        toast(friendlyError(err, 'Could not submit your report. It is saved; try again.'), 'error');
      }
      setSubmitting(false);
    }
  }

  function close() {
    if (hasContent) toast('Draft saved on this phone. Pick up where you left off any time.');
    router.back();
  }

  function confirmStartOver() {
    Alert.alert('Start over?', 'This deletes the photos and text in this draft.', [
      { text: 'Keep draft', style: 'cancel' },
      { text: 'Delete draft', style: 'destructive', onPress: () => { void c.startOver(); go(0); } },
    ]);
  }

  if (!c.ready) {
    return (
      <Screen>
        <View style={styles.center}><ActivityIndicator color={colors.accent} /></View>
      </Screen>
    );
  }

  const last = step === STEPS.length - 1;
  return (
    <Screen>
      <View style={[styles.top, { borderBottomColor: colors.borderSubtle }]}>
        <IconButton icon={X} accessibilityLabel="Close. Your draft is kept" onPress={close} />
        <View style={{ flex: 1 }}>
          <Text variant="smallStrong" accessibilityRole="header">New report</Text>
          <Text variant="caption" tone="muted">Step {step + 1} of {STEPS.length} · {STEPS[step]}</Text>
        </View>
        {c.photos.length || c.description || c.location ? <Button label="Start over" variant="ghost" size="sm" onPress={confirmStartOver} /> : null}
      </View>
      <View style={styles.progress} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        {STEPS.map((s, i) => <View key={s} style={[styles.segment, { backgroundColor: i <= step ? colors.accent : colors.muted }]} />)}
      </View>

      <KeyboardAvoidingView behavior="height" style={{ flex: 1 }}>
        <ScrollView
          ref={scroll}
          scrollEnabled={!mapActive}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ padding: space.lg, paddingBottom: space.xxxl }}
        >
          {step === 0 ? <PhotosStep c={c} /> : null}
          {step === 1 ? <PlaceStep c={c} error={errors.location} onMapTouch={setMapActive} /> : null}
          {step === 2 ? <DetailsStep c={c} errors={errors} /> : null}
          {step === 3 ? <ReviewStep c={c} errors={errors} /> : null}
          {step === 3 && Object.keys(errors).length ? (
            <Notice tone="danger" style={{ marginTop: space.lg }} title="Fix these before submitting">{Object.values(errors).join(' ')}</Notice>
          ) : null}
        </ScrollView>

        <View style={[styles.bar, { backgroundColor: colors.surface, borderTopColor: colors.border, paddingBottom: Math.max(insets.bottom, space.md) }]}>
          {step > 0 ? <Button label="Back" icon={ArrowLeft} variant="secondary" onPress={() => go(step - 1)} disabled={submitting} /> : null}
          {last ? (
            <Button label="Submit report" icon={Send} variant="primary" loading={submitting} loadingLabel="Submitting" onPress={submit}
              disabled={c.uploading} style={{ flex: 1 }} />
          ) : (
            <Button
              label={step === 0 ? (c.photos.length ? 'Next: place' : 'Skip photos') : step === 2 ? 'Next: review' : 'Next: details'}
              trailingIcon={ArrowRight}
              variant="primary"
              onPress={next}
              style={{ flex: 1 }}
            />
          )}
        </View>
      </KeyboardAvoidingView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  top: { flexDirection: 'row', alignItems: 'center', gap: space.xs, minHeight: 56, paddingHorizontal: space.xs, paddingRight: space.md },
  progress: { flexDirection: 'row', gap: 4, paddingHorizontal: space.lg, paddingBottom: space.sm },
  segment: { flex: 1, height: 4, borderRadius: 2 },
  bar: { flexDirection: 'row', gap: space.sm, paddingHorizontal: space.lg, paddingTop: space.md, borderTopWidth: StyleSheet.hairlineWidth },
});
