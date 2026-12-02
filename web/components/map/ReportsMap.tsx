'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { MapContainer, Marker, TileLayer, useMap, useMapEvents } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { TILE_ATTRIBUTION, TILE_CLASS, TILE_URL } from '@/lib/map';
import { fetchMapReports } from '@/lib/data/client';
import { STATUS_META } from '@/lib/domain/status';

export type MapRow = Awaited<ReturnType<typeof fetchMapReports>>[number];

const STATUS_COLOR: Record<string, string> = {
  open: '#60A5FA', in_progress: '#FBBF24', resolved: '#34D399', closed: '#6B7280',
};
function groupColor(status: string | null): string {
  if (!status) return '#2DD4BF';
  if (['resolved', 'verified'].includes(status)) return STATUS_COLOR.resolved;
  if (status === 'in_progress') return STATUS_COLOR.in_progress;
  if (['rejected', 'duplicate', 'closed'].includes(status)) return STATUS_COLOR.closed;
  return STATUS_COLOR.open;
}

const iconCache = new Map<string, L.DivIcon>();
function pointIcon(status: string | null, selected: boolean) {
  const key = `p:${status}:${selected}`;
  if (!iconCache.has(key)) {
    const c = groupColor(status);
    const size = selected ? 22 : 16;
    iconCache.set(key, L.divIcon({
      className: '',
      html: `<div style="width:${size}px;height:${size}px;border-radius:50%;background:${c};border:2px solid #0C0E13;box-shadow:0 0 0 ${selected ? 3 : 0}px rgba(45,212,191,.5),0 1px 4px rgba(0,0,0,.6)"></div>`,
      iconSize: [size, size], iconAnchor: [size / 2, size / 2],
    }));
  }
  return iconCache.get(key)!;
}
function clusterIcon(count: number) {
  const size = count < 10 ? 30 : count < 100 ? 38 : 46;
  return L.divIcon({
    className: '',
    html: `<div style="width:${size}px;height:${size}px;border-radius:50%;background:rgba(45,212,191,.18);border:2px solid #2DD4BF;color:#F0F2F7;font:700 12px/1 Inter,system-ui;display:flex;align-items:center;justify-content:center">${count > 999 ? '999+' : count}</div>`,
    iconSize: [size, size], iconAnchor: [size / 2, size / 2],
  });
}

function BoundsWatcher({ onChange }: { onChange: (b: L.LatLngBounds, zoom: number) => void }) {
  const map = useMapEvents({ moveend: () => onChange(map.getBounds(), map.getZoom()) });
  useEffect(() => {
    onChange(map.getBounds(), map.getZoom());
  }, [map, onChange]);
  return null;
}

function FlyTo({ target }: { target: { lat: number; lng: number; zoom: number; nonce: number } | null }) {
  const map = useMap();
  useEffect(() => {
    if (target) map.flyTo([target.lat, target.lng], target.zoom, { duration: 0.6 });
  }, [target, map]);
  return null;
}

function ClusterMarker({ row }: { row: MapRow }) {
  const map = useMap();
  return (
    <Marker position={[row.latitude, row.longitude]} icon={clusterIcon(Number(row.count))} title={`${row.count} reports`} keyboard
      eventHandlers={{ click: () => map.setView([row.latitude, row.longitude], Math.min(map.getZoom() + 2, 18)) }} />
  );
}

export default function ReportsMap({ category, status, center, flyTarget, selectedId, onSelect, onState }: {
  category: string; status: string; center: { lat: number; lng: number; zoom: number };
  flyTarget: { lat: number; lng: number; zoom: number; nonce: number } | null;
  selectedId: string | null; onSelect: (row: MapRow | null) => void;
  onState: (s: { loading: boolean; error: string | null; count: number }) => void;
}) {
  const [rows, setRows] = useState<MapRow[]>([]);
  const view = useRef<{ b: L.LatLngBounds; z: number } | null>(null);
  const req = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout>>();

  const load = useCallback(() => {
    if (!view.current) return;
    const { b, z } = view.current;
    const id = ++req.current;
    onState({ loading: true, error: null, count: 0 });
    const pad = 0.15;
    const latPad = (b.getNorth() - b.getSouth()) * pad;
    const lngPad = (b.getEast() - b.getWest()) * pad;
    fetchMapReports({ minLat: b.getSouth() - latPad, minLng: b.getWest() - lngPad, maxLat: b.getNorth() + latPad, maxLng: b.getEast() + lngPad }, z, category, status)
      .then((r) => {
        if (id !== req.current) return;
        setRows(r);
        onState({ loading: false, error: null, count: r.reduce((a, x) => a + Number(x.count), 0) });
      })
      .catch(() => id === req.current && onState({ loading: false, error: 'Could not load reports for this area.', count: 0 }));
  }, [category, status, onState]);

  const onBounds = useCallback((b: L.LatLngBounds, z: number) => {
    view.current = { b, z };
    clearTimeout(timer.current);
    timer.current = setTimeout(load, 250);
  }, [load]);

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [category, status]);

  return (
    <MapContainer center={[center.lat, center.lng]} zoom={center.zoom} className="w-full h-full" preferCanvas>
      <TileLayer attribution={TILE_ATTRIBUTION} url={TILE_URL} className={TILE_CLASS} />
      <BoundsWatcher onChange={onBounds} />
      <FlyTo target={flyTarget} />
      {rows.map((r, i) =>
        r.kind === 'cluster' ? (
          <ClusterMarker key={`c-${i}-${r.latitude}`} row={r} />
        ) : (
          <Marker key={r.id ?? i} position={[r.latitude, r.longitude]} icon={pointIcon(r.status, r.id === selectedId)}
            eventHandlers={{ click: () => onSelect(r) }} title={r.title ?? undefined} alt={`${r.title}${r.status ? `, ${STATUS_META[r.status].label}` : ''}`} keyboard />
        )
      )}
    </MapContainer>
  );
}
