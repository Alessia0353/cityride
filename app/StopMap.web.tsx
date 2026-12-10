// Web fallback: react-native-maps only runs on Android/iOS, so the browser gets a link to OpenStreetMap instead.
import React from 'react';
import { Linking, Pressable, StyleSheet, Text } from 'react-native';
import type { StopMapProps } from './StopMap';
import { ACCENT, ACCENT_SOFT } from './theme';

export default function StopMap({ stops, selectedId }: StopMapProps) {
  const stop = stops.find((s) => s.stop_id === selectedId) ?? stops[0];
  if (!stop) return null;
  const url = `https://www.openstreetmap.org/?mlat=${stop.lat}&mlon=${stop.lon}#map=16/${stop.lat}/${stop.lon}`;
  return (
    <Pressable style={styles.box} onPress={() => Linking.openURL(url)}>
      <Text style={styles.text}>The map is shown in the phone app.</Text>
      <Text style={styles.link}>Open {stop.name} in OpenStreetMap ›</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  box: { backgroundColor: ACCENT_SOFT, borderRadius: 12, padding: 14, gap: 4 },
  text: { color: '#444' },
  link: { color: ACCENT, fontWeight: '700' },
});
