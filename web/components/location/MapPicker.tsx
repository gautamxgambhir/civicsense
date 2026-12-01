'use client';

import { useEffect, useMemo, useRef } from 'react';
import { MapContainer, Marker, TileLayer, useMap, useMapEvents } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { TILE_ATTRIBUTION, TILE_CLASS, TILE_URL } from '@/lib/map';

const pin = L.divIcon({
  className: '',
  html: '<div style="width:28px;height:28px;border-radius:50% 50% 50% 0;transform:rotate(-45deg);background:#2DD4BF;border:2px solid #0C0E13;box-shadow:0 2px 8px rgba(0,0,0,.5)"></div>',
  iconSize: [28, 28],
  iconAnchor: [14, 28],
});

function ClickToPlace({ onChange }: { onChange: (lat: number, lng: number) => void }) {
  useMapEvents({ click: (e) => onChange(e.latlng.lat, e.latlng.lng) });
  return null;
}

function Recenter({ lat, lng, zoom }: { lat: number; lng: number; zoom: number }) {
  const map = useMap();
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    map.setView([lat, lng], Math.max(map.getZoom(), zoom), { animate: true });
  }, [lat, lng, zoom, map]);
  return null;
}

export default function MapPicker({ lat, lng, onChange, height = 260 }: { lat: number; lng: number; onChange: (lat: number, lng: number) => void; height?: number }) {
  const markerRef = useRef<L.Marker>(null);
  const handlers = useMemo(() => ({
    dragend() {
      const m = markerRef.current;
      if (m) {
        const p = m.getLatLng();
        onChange(p.lat, p.lng);
      }
    },
  }), [onChange]);

  return (
    <div style={{ height }} className="rounded-md overflow-hidden border border-border-default">
      <MapContainer center={[lat, lng]} zoom={17} className="w-full h-full" scrollWheelZoom={false} attributionControl>
        <TileLayer attribution={TILE_ATTRIBUTION} url={TILE_URL} className={TILE_CLASS} />
        <Marker position={[lat, lng]} draggable icon={pin} eventHandlers={handlers} ref={markerRef} keyboard />
        <ClickToPlace onChange={onChange} />
        <Recenter lat={lat} lng={lng} zoom={16} />
      </MapContainer>
    </div>
  );
}
