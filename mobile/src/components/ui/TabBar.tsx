import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import type { BottomTabBarProps } from 'expo-router/js-tabs';
import { Bell, Camera, House, Map, User, type LucideIcon } from 'lucide-react-native';
import { Pressable, StyleSheet, View } from 'react-native';
import { useAuth } from '~/components/providers/AuthProvider';
import { useTheme } from '~/components/providers/ThemeProvider';
import { fetchUnreadCount } from '~/lib/data';
import { tap } from '~/lib/feedback';
import { keys } from '~/lib/query';
import { radius } from '~/lib/theme';
import { CountBubble } from './Badges';
import { Text } from './Text';

const ICONS: Record<string, LucideIcon> = { index: House, explore: Map, activity: Bell, profile: User };
const LABELS: Record<string, string> = { index: 'Home', explore: 'Explore', report: 'Report', activity: 'Activity', profile: 'Profile' };

/**
 * Bottom navigation. Reporting is the app's main job, so it sits in the middle as
 * the one filled button (thumb reach) and opens the camera-first report flow.
 */
export function TabBar({ state, descriptors, emitter, navigateToTab, insets }: BottomTabBarProps) {
  const { colors } = useTheme();
  const { user } = useAuth();
  const unread = useQuery({
    queryKey: keys.unread,
    queryFn: fetchUnreadCount,
    enabled: Boolean(user),
    refetchInterval: 60_000,
  });

  return (
    <View
      style={[styles.bar, { backgroundColor: colors.surface, borderTopColor: colors.border, paddingBottom: Math.max(insets.bottom, 8) }]}
      accessibilityRole="tablist"
    >
      {state.routes.map((route, index) => {
        const focused = index === state.index;
        const label = LABELS[route.name] ?? descriptors[route.key]?.options.title ?? route.name;

        if (route.name === 'report') {
          return (
            <View key={route.key} style={styles.item}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Report an issue"
                accessibilityHint="Opens the camera-first report form"
                onPress={() => {
                  tap();
                  router.push(user ? '/report/new' : { pathname: '/auth/sign-in', params: { next: '/report/new' } });
                }}
                style={({ pressed }) => [styles.report, { backgroundColor: pressed ? colors.accentPressed : colors.accent, boxShadow: colors.shadowPop }]}
              >
                <Camera size={24} color={colors.onAccent} strokeWidth={2.1} />
              </Pressable>
              <Text variant="caption" tone="secondary" style={styles.reportLabel}>{label}</Text>
            </View>
          );
        }

        const Icon = ICONS[route.name] ?? House;
        const badge = route.name === 'activity' ? unread.data ?? 0 : 0;
        return (
          <Pressable
            key={route.key}
            accessibilityRole="tab"
            accessibilityState={{ selected: focused }}
            accessibilityLabel={badge ? `${label}, ${badge} unread` : label}
            onPress={() => {
              const event = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
              if (!focused && !event.defaultPrevented) navigateToTab(route.key);
            }}
            onLongPress={() => emitter.emit({ type: 'tabLongPress', target: route.key })}
            style={styles.item}
          >
            {({ pressed }) => (
              <>
                <View style={[styles.indicator, { backgroundColor: focused ? colors.accentTint : pressed ? colors.pressed : 'transparent' }]}>
                  <View>
                    <Icon size={22} color={focused ? colors.accent : colors.textMuted} strokeWidth={focused ? 2.3 : 2} />
                    <CountBubble count={badge} />
                  </View>
                </View>
                <Text variant="caption" color={focused ? colors.accentText : colors.textMuted} style={{ fontWeight: focused ? '700' : '500' }}>
                  {label}
                </Text>
              </>
            )}
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 6 },
  item: { flex: 1, alignItems: 'center', justifyContent: 'flex-start', gap: 3, minHeight: 56 },
  indicator: { width: 58, height: 32, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  report: { width: 54, height: 54, borderRadius: 27, alignItems: 'center', justifyContent: 'center', marginTop: -20 },
  reportLabel: { fontWeight: '600', marginTop: -2 },
});
