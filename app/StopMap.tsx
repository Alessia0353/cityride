// Map of a stop and (optionally) the route it is on. Android/iOS only: the web build uses StopMap.web.tsx.
import React from 'react';
import { StyleSheet } from 'react-native';
import MapView, { Marker, Polyline } from 'react-native-maps';
import type { Stop } from './api';
import { ACCENT } from './theme';

export type StopMapProps = { stops: Stop[]; selectedId: string };

export default function StopMap({ stops, selectedId }: StopMapProps) {
  const points = stops.map((s) => ({ latitude: s.lat, longitude: s.lon }));
  const lats = points.map((p) => p.latitude);
  const lons = points.map((p) => p.longitude);
  const region = {
    latitude: (Math.min(...lats) + Math.max(...lats)) / 2,
    longitude: (Math.min(...lons) + Math.max(...lons)) / 2,
    latitudeDelta: Math.max(0.01, (Math.max(...lats) - Math.min(...lats)) * 1.4),
    longitudeDelta: Math.max(0.01, (Math.max(...lons) - Math.min(...lons)) * 1.4),
  };
  return (
    <MapView key={selectedId + stops.length} style={styles.map} initialRegion={region}>
      {points.length > 1 && <Polyline coordinates={points} strokeColor={ACCENT} strokeWidth={4} />}
      {stops.map((s) => (
        <Marker key={s.stop_id} coordinate={{ latitude: s.lat, longitude: s.lon }} title={s.name}
          pinColor={s.stop_id === selectedId ? ACCENT : '#8A8F98'} />
      ))}
    </MapView>
  );
}

const styles = StyleSheet.create({ map: { height: 220, borderRadius: 12 } });
