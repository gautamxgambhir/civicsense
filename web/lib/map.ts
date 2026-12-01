/**
 * Map tiles. Defaults to OpenStreetMap's standard tiles (attribution required,
 * light use only per the OSMF tile policy). For production traffic set
 * NEXT_PUBLIC_MAP_TILE_URL to a provider you have a key for, and
 * NEXT_PUBLIC_MAP_TILE_DARK=true if those tiles are already dark.
 */
export const TILE_URL = process.env.NEXT_PUBLIC_MAP_TILE_URL || 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
export const TILE_ATTRIBUTION =
  process.env.NEXT_PUBLIC_MAP_TILE_ATTRIBUTION || '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';
/** CSS class that darkens light raster tiles to match the UI (applied to the tile pane only). */
export const TILE_CLASS = process.env.NEXT_PUBLIC_MAP_TILE_DARK === 'true' ? '' : 'cs-dark-tiles';
