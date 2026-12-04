import { TransformRequestManager, type StyleSpecification } from '@maplibre/maplibre-react-native';
import { Platform } from 'react-native';
import { MAP_ATTRIBUTION, MAP_TILE_URL, SITE_URL } from '~/lib/config';
import type { ColorScheme, Palette } from '~/lib/theme';

let headersSet = false;

/**
 * OpenStreetMap's tile servers ask every app to identify itself. Called once
 * before the first map renders.
 */
export function prepareMapRequests(): void {
  if (headersSet || Platform.OS === 'web') return;
  headersSet = true;
  TransformRequestManager.addHeader({
    id: 'civicsense-user-agent',
    match: 'tile\\.openstreetmap\\.org',
    name: 'User-Agent',
    value: `CivicSense-Android/1.0 (+${SITE_URL})`,
  });
}

/**
 * The website's map: OpenStreetMap raster tiles. In dark mode the tiles are
 * inverted and desaturated (the website does the same with a CSS filter), so the
 * map does not glare against the dark UI.
 */
export function mapStyle(scheme: ColorScheme, colors: Palette): StyleSpecification {
  const dark = scheme === 'dark';
  return {
    version: 8,
    sources: {
      osm: { type: 'raster', tiles: [MAP_TILE_URL], tileSize: 256, maxzoom: 19, attribution: MAP_ATTRIBUTION },
    },
    layers: [
      { id: 'background', type: 'background', paint: { 'background-color': colors.input } },
      {
        id: 'osm',
        type: 'raster',
        source: 'osm',
        paint: dark
          ? { 'raster-brightness-min': 0.9, 'raster-brightness-max': 0.06, 'raster-hue-rotate': 180, 'raster-saturation': -0.45, 'raster-contrast': -0.1 }
          : {},
      },
    ],
  };
}
