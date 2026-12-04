import { Image } from 'expo-image';
import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { useAuth } from '~/components/providers/AuthProvider';
import { useTheme } from '~/components/providers/ThemeProvider';
import { Avatar } from '~/components/ui/Avatar';
import { Button } from '~/components/ui/Button';
import { Text } from '~/components/ui/Text';
import { radius, space, withAlpha } from '~/lib/theme';

const ART_LIGHT = require('../../../assets/brand/banner-india-gate.webp');
const ART_DARK = require('../../../assets/brand/banner-india-gate-dusk.webp');
const MARK = require('../../../assets/brand/civicsense-mark.png');

/**
 * The home header: the CivicSense mark, then the website's banner (a sky gradient
 * with the India Gate illustration fading in from the right).
 */
export function FeedBanner({ heading, subheading, children }: { heading: string; subheading: string; children?: ReactNode }) {
  const { colors, scheme } = useTheme();
  const { user, profile } = useAuth();
  return (
    <View style={{ paddingHorizontal: space.lg, paddingTop: space.sm, gap: space.md }}>
      <View style={styles.top}>
        <Image source={MARK} style={styles.mark} tintColor={colors.accent} contentFit="contain" accessibilityIgnoresInvertColors />
        <Text variant="headline" style={{ fontWeight: '800', flex: 1 }} accessibilityRole="header">CivicSense</Text>
        {user ? (
          <Avatar name={profile?.display_name ?? user.email} url={profile?.avatar_url} size={34} />
        ) : (
          <Button label="Sign in" size="sm" variant="secondary" onPress={() => router.push('/auth/sign-in')} />
        )}
      </View>

      <View style={[styles.banner, { borderColor: colors.borderSubtle, backgroundColor: colors.skyA }]}>
        <View style={styles.artWrap} pointerEvents="none">
          <Image source={scheme === 'dark' ? ART_DARK : ART_LIGHT} style={StyleSheet.absoluteFill} contentFit="cover" contentPosition="right bottom" accessibilityIgnoresInvertColors />
          {/* The art melts into the sky from its left edge, as the website's mask does. The fade starts
              from the banner's own colour, so the edge of the art never shows as a line. */}
          <View style={[StyleSheet.absoluteFill, { backgroundImage: `linear-gradient(90deg, ${colors.skyA} 0%, ${withAlpha(colors.skyA, 0)} 48%)` }]} />
        </View>
        <Text variant="title" style={{ maxWidth: '62%' }}>{heading}</Text>
        <Text variant="small" tone="secondary" style={{ marginTop: 4, maxWidth: '56%' }}>{subheading}</Text>
      </View>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  top: { flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 48 },
  mark: { width: 32, height: 32 },
  banner: { borderRadius: radius.card, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden', paddingHorizontal: space.xl, paddingVertical: space.xl, minHeight: 132, justifyContent: 'center' },
  artWrap: { position: 'absolute', top: 0, bottom: 0, right: 0, width: '74%' },
});
