import {
  Car, CircleHelp, CloudRain, Construction, Droplets, GlassWater, Landmark, Lightbulb, Signpost,
  SprayCan, TrafficCone, Trash2, Trees, Waves, type LucideIcon,
} from 'lucide-react';
import { cn } from '@/lib/format';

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

export function CategoryIcon({ icon, color, className }: { icon?: string | null; color?: string | null; className?: string }) {
  const Icon = (icon && ICONS[icon]) || CircleHelp;
  return <Icon className={cn('w-4 h-4 flex-shrink-0', className)} style={color ? { color } : undefined} aria-hidden />;
}
