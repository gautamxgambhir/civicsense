import { StyleSheet, View } from 'react-native';
import { useTheme } from '~/components/providers/ThemeProvider';
import { Skeleton } from '~/components/ui/States';
import { radius, space } from '~/lib/theme';

/** Card-shaped placeholders while the feed loads. */
export function FeedSkeleton({ count = 3 }: { count?: number }) {
  const { colors } = useTheme();
  return (
    <View style={{ gap: space.md }} accessibilityLabel="Loading reports" accessibilityState={{ busy: true }}>
      {Array.from({ length: count }, (_, i) => (
        <View key={i} style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <View style={styles.row}>
            <Skeleton width={26} height={26} round={13} />
            <Skeleton width={120} height={12} />
            <View style={{ flex: 1 }} />
            <Skeleton width={76} height={22} round={11} />
          </View>
          <Skeleton width="85%" height={16} style={{ marginTop: space.md }} />
          <Skeleton width="100%" height={12} style={{ marginTop: space.sm }} />
          <Skeleton width="70%" height={12} style={{ marginTop: 6 }} />
          <View style={[styles.row, { marginTop: space.md }]}>
            <Skeleton width={90} height={12} />
            <Skeleton width={60} height={12} />
            <Skeleton width={100} height={12} />
          </View>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { marginHorizontal: space.lg, padding: space.lg, borderRadius: radius.card, borderWidth: StyleSheet.hairlineWidth },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
});
