'use client';

import { MapContainer, CircleMarker, TileLayer } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import { TILE_ATTRIBUTION, TILE_CLASS, TILE_URL } from '@/lib/map';

export default function StaticMap({ lat, lng, height = 200 }: { lat: number; lng: number; height?: number }) {
  return (
    <div style={{ height }} className="rounded-md overflow-hidden border border-border-default">
      <MapContainer center={[lat, lng]} zoom={16} className="w-full h-full" scrollWheelZoom={false} dragging={false} doubleClickZoom={false} zoomControl={false} keyboard={false}>
        <TileLayer attribution={TILE_ATTRIBUTION} url={TILE_URL} className={TILE_CLASS} />
        <CircleMarker center={[lat, lng]} radius={9} pathOptions={{ color: '#0C0E13', weight: 2, fillColor: '#2DD4BF', fillOpacity: 1 }} />
      </MapContainer>
    </div>
  );
}
