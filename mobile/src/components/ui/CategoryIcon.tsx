import {
  Car, CircleHelp, CloudRain, Construction, Droplets, GlassWater, Landmark, Lightbulb, Signpost,
  SprayCan, TrafficCone, Trash2, Trees, Waves, type LucideIcon,
} from 'lucide-react-native';
import { View } from 'react-native';
import { useTheme } from '~/components/providers/ThemeProvider';
import { categoryInk, categoryTile, radius } from '~/lib/theme';

/** The website's category icons (the `icon` column holds lucide names). */
const ICONS: Record<string, LucideIcon> = {
  construction: Construction,
  'traffic-cone': TrafficCone,
  droplets: Droplets,
  'glass-water': GlassWater,
  waves: Waves,
  'cloud-rain': CloudRain,
  'trash-2': Trash2,
  'spray-can': SprayCan,
  lightbulb: Lightbulb,
  signpost: Signpost,
  car: Car,
  trees: Trees,
  landmark: Landmark,
  'circle-help': CircleHelp,
};

export function categoryIcon(icon: string | null | undefined): LucideIcon {
  return (icon && ICONS[icon]) || CircleHelp;
}

export function CategoryIcon({ icon, color, size = 16 }: { icon?: string | null; color?: string; size?: number }) {
  const { colors } = useTheme();
  const Icon = categoryIcon(icon);
  return <Icon size={size} color={color ?? colors.textMuted} strokeWidth={2} />;
}

/** The icon in a tinted square well, coloured by its category. */
export function CategoryTile({ icon, color, size = 36 }: { icon?: string | null; color?: string | null; size?: number }) {
  const { scheme } = useTheme();
  const Icon = categoryIcon(icon);
  return (
    <View style={{ width: size, height: size, borderRadius: radius.thumb, backgroundColor: categoryTile(color, scheme), alignItems: 'center', justifyContent: 'center' }}>
      <Icon size={Math.round(size * 0.5)} color={categoryInk(color, scheme)} strokeWidth={2} />
    </View>
  );
}
