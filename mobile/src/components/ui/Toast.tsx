import { CircleAlert, CircleCheck, Info } from 'lucide-react-native';
import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { FadeInDown, FadeOutDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '~/components/providers/ThemeProvider';
import { radius, space } from '~/lib/theme';
import { Text } from './Text';

type ToastTone = 'neutral' | 'success' | 'error';
interface ToastItem { id: number; message: string; tone: ToastTone }

const ToastContext = createContext<((message: string, tone?: ToastTone) => void) | null>(null);

/** Short confirmations above the tab bar, read out by screen readers. */
export function ToastProvider({ children }: { children: ReactNode }) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const [toast, setToast] = useState<ToastItem | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const counter = useRef(0);

  const show = useCallback((message: string, tone: ToastTone = 'neutral') => {
    if (timer.current) clearTimeout(timer.current);
    counter.current += 1;
    setToast({ id: counter.current, message, tone });
    timer.current = setTimeout(() => setToast(null), tone === 'error' ? 5000 : 3500);
  }, []);

  const value = useMemo(() => show, [show]);
  const Icon = toast?.tone === 'success' ? CircleCheck : toast?.tone === 'error' ? CircleAlert : Info;
  const bg = colors.inverse;
  const fg = colors.onInverse;
  const iconColor = toast?.tone === 'success' ? colors.inverseSuccess : toast?.tone === 'error' ? colors.inverseDanger : fg;

  return (
    <ToastContext.Provider value={value}>
      {children}
      <View pointerEvents="box-none" style={[StyleSheet.absoluteFill, { justifyContent: 'flex-end', paddingBottom: insets.bottom + 92 }]}>
        {toast ? (
          <Animated.View
            key={toast.id}
            entering={FadeInDown.duration(180)}
            exiting={FadeOutDown.duration(160)}
            accessibilityLiveRegion="polite"
            accessibilityRole="alert"
            style={[styles.toast, { backgroundColor: bg, boxShadow: colors.shadowPop }]}
          >
            <Icon size={18} color={iconColor} strokeWidth={2.2} />
            <Text variant="small" color={fg} style={{ flex: 1, fontWeight: '500' }}>{toast.message}</Text>
          </Animated.View>
        ) : null}
      </View>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used inside ToastProvider');
  return ctx;
}

const styles = StyleSheet.create({
  toast: { flexDirection: 'row', alignItems: 'center', gap: space.md, marginHorizontal: space.lg, paddingHorizontal: space.lg, paddingVertical: 14, borderRadius: radius.control },
});
