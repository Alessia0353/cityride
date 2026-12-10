import { StatusBar } from 'expo-status-bar';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, SafeAreaView, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Alert, api, Departure, Route, Stop } from './api';
import { FavoritesProvider, useFavorites } from './favorites';
import StopMap from './StopMap';
import { ACCENT, ACCENT_SOFT, BG, DARK, MUTED } from './theme';

type Screen =
  | { name: 'home' }
  | { name: 'route'; id: string }
  | { name: 'stopInfo'; id: string }
  | { name: 'stop'; routeId: string; stopId: string; dir: number }
  | { name: 'alerts' };
type Go = (s: Screen) => void;

const REFRESH_MS = 30_000;

export default function App() {
  const [history, setHistory] = useState<Screen[]>([{ name: 'home' }]);
  const screen = history[history.length - 1];
  const go: Go = (s) => setHistory((h) => [...h, s]);
  const back = history.length > 1 ? () => setHistory((h) => h.slice(0, -1)) : null;
  return (
    <FavoritesProvider>
      <SafeAreaView style={s.app}>
        <StatusBar style="light" />
        <View style={s.header}>
          {back ? <Pressable onPress={back} hitSlop={12}><Text style={s.headerBack}>‹</Text></Pressable> : null}
          <View>
            <Text style={s.headerTitle}>CityRide</Text>
            <Text style={s.headerSub}>Cluj-Napoca public transport</Text>
          </View>
        </View>
        <ScrollView contentContainerStyle={s.body}>
          {screen.name === 'home' && <Home go={go} />}
          {screen.name === 'route' && <RouteScreen id={screen.id} go={go} />}
          {screen.name === 'stopInfo' && <StopInfoScreen id={screen.id} go={go} />}
          {screen.name === 'stop' && <StopScreen {...screen} go={go} />}
          {screen.name === 'alerts' && <Alerts />}
        </ScrollView>
      </SafeAreaView>
    </FavoritesProvider>
  );
}

/**
 * Loads data and keeps it for the current `deps`. `reload()` fetches again; with `refreshMs` it also reloads on a timer.
 * Data from a previous load stays visible while a refresh is running or if the refresh fails.
 */
function useLoad<T>(load: () => Promise<T>, deps: unknown[], refreshMs?: number) {
  const key = JSON.stringify(deps);
  const [state, setState] = useState<{ key: string; data: T } | null>(null);
  const [error, setError] = useState('');
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let current = true;
    setError('');
    load().then((data) => current && setState({ key, data }), (e: Error) => current && setError(e.message));
    return () => { current = false; };
  }, [key, tick]);
  useEffect(() => {
    if (!refreshMs) return;
    const timer = setInterval(() => setTick((t) => t + 1), refreshMs);
    return () => clearInterval(timer);
  }, [refreshMs]);
  return { data: state?.key === key ? state.data : null, error, reload: () => setTick((t) => t + 1) };
}

/** Search routes and stops, favorites, alerts. */
function Home({ go }: { go: Go }) {
  const { favorites } = useFavorites();
  const health = useLoad(api.health, []);
  const [q, setQ] = useState('');
  const [res, setRes] = useState<{ routes: Route[]; stops: Stop[] } | null>(null);
  const [err, setErr] = useState('');
  const [searching, setSearching] = useState(false);
  const search = async () => {
    setErr('');
    setSearching(true);
    try { setRes(await api.search(q)); } catch (e) { setErr((e as Error).message); setRes(null); }
    setSearching(false);
  };
  return (
    <>
      {health.error ? <ErrorCard message={health.error} retry={health.reload} /> : null}
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <TextInput style={s.input} value={q} onChangeText={setQ} onSubmitEditing={search} returnKeyType="search"
          placeholder="Route or stop, e.g. 24 or Unirii" />
        <Button title="Search" onPress={search} grow={false} />
      </View>
      {searching ? <Loading /> : null}
      {err ? <ErrorCard message={err} /> : null}
      {res && !res.routes.length && !res.stops.length ? <Text style={s.muted}>No results. Try another search.</Text> : null}
      {res?.routes.length ? <Text style={s.section}>Routes</Text> : null}
      {res?.routes.map((r) => (
        <Card key={r.route_id} badge={r.short_name} title={r.name} onPress={() => go({ name: 'route', id: r.route_id })} />
      ))}
      {res?.stops.length ? <Text style={s.section}>Stops</Text> : null}
      {res?.stops.map((st) => <Card key={st.stop_id} title={st.name} subtitle="See all routes" onPress={() => go({ name: 'stopInfo', id: st.stop_id })} />)}

      <Text style={s.section}>Favorites</Text>
      {favorites.length ? favorites.map((f) => (
        <Card key={f.kind + f.id} title={f.label} subtitle={f.kind === 'route' ? 'Route' : 'Stop'} star
          onPress={() => go(f.kind === 'route' ? { name: 'route', id: f.id } : { name: 'stopInfo', id: f.id })} />
      )) : <Text style={s.muted}>Tap ☆ on a route or stop to keep it here.</Text>}

      <View style={{ height: 8 }} />
      <Button title="Service alerts" onPress={() => go({ name: 'alerts' })} secondary />
      <Text style={s.note}>Sample data, not official CTP timetables.</Text>
    </>
  );
}

/** Route, direction and stops. */
function RouteScreen({ id, go }: { id: string; go: Go }) {
  const { data: route, error, reload } = useLoad(() => api.route(id), [id]);
  const [dir, setDir] = useState(0);
  if (!route) return <Status error={error} retry={reload} />;
  const d = route.directions[dir];
  return (
    <>
      <Title text={`Route ${route.short_name}`} fav={{ kind: 'route', id: route.route_id, label: `${route.short_name}  ${route.name}` }} />
      <Text style={s.muted}>{route.name}</Text>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        {route.directions.map((x, i) => <Button key={i} title={`To ${x.headsign}`} onPress={() => setDir(i)} secondary={i !== dir} />)}
      </View>
      {d.stops.map((st, i) => (
        <Card key={st.stop_id} badge={String(i + 1)} title={st.name}
          onPress={() => go({ name: 'stop', routeId: route.route_id, stopId: st.stop_id, dir: d.direction })} />
      ))}
    </>
  );
}

/** A stop: map, and every route that serves it with its next departure. */
function StopInfoScreen({ id, go }: { id: string; go: Go }) {
  const { data: stop, error, reload } = useLoad(() => api.stop(id), [id], REFRESH_MS);
  if (!stop) return <Status error={error} retry={reload} />;
  return (
    <>
      <Title text={stop.name} fav={{ kind: 'stop', id: stop.stop_id, label: stop.name }} />
      {error ? <ErrorCard message={error} retry={reload} /> : null}
      <StopMap stops={[stop]} selectedId={stop.stop_id} />
      <Text style={s.section}>Routes at this stop</Text>
      {stop.routes.length ? stop.routes.map((r) => (
        <Card key={r.route_id + r.direction} badge={r.short_name} title={`To ${r.headsign}`} right={r.next ? countdown(r.next) : '–'}
          onPress={() => go({ name: 'stop', routeId: r.route_id, stopId: stop.stop_id, dir: r.direction })} />
      )) : <Text style={s.muted}>No routes serve this stop.</Text>}
      <Text style={s.note}>Scheduled times, refreshed every 30 seconds.</Text>
    </>
  );
}

/** Next departures (countdown), map and today's timetable for one route at one stop. */
function StopScreen({ routeId, stopId, dir, go }: { routeId: string; stopId: string; dir: number; go: Go }) {
  const route = useLoad(() => api.route(routeId), [routeId]);
  const eta = useLoad(() => api.eta(routeId, stopId, dir), [routeId, stopId, dir], REFRESH_MS);
  const times = useLoad(() => api.timetable(routeId, stopId, dir), [routeId, stopId, dir]);
  if (!route.data) return <Status error={route.error} retry={route.reload} />;
  const d = route.data.directions.find((x) => x.direction === dir)!;
  const stop = d.stops.find((x) => x.stop_id === stopId)!;
  return (
    <>
      <Title text={stop.name} fav={{ kind: 'stop', id: stop.stop_id, label: stop.name }} />
      <Text style={s.muted}>Route {route.data.short_name} towards {d.headsign}</Text>

      <View style={s.card}>
        <Text style={s.tag}>NEXT DEPARTURES · SCHEDULED (no live data)</Text>
        {eta.error ? <ErrorCard message={eta.error} retry={eta.reload} /> : null}
        {!eta.data ? (!eta.error && <Loading />) : eta.data.next.length ? eta.data.next.map((n, i) => (
          <View key={n.time + i} style={s.depRow}>
            <Text style={i === 0 ? s.big : s.depText}>{countdown(n)}</Text>
            <Text style={s.muted}>{n.time}</Text>
          </View>
        )) : <Text style={s.depText}>No more departures today or tomorrow.</Text>}
        <Text style={s.note}>Refreshes every 30 seconds.</Text>
      </View>

      <StopMap stops={d.stops} selectedId={stopId} />
      <Button title="All routes at this stop" onPress={() => go({ name: 'stopInfo', id: stopId })} secondary />

      <Text style={s.section}>Today's departures</Text>
      {times.data ? <Text style={s.times}>{times.data.length ? times.data.join('   ') : 'No departures today.'}</Text>
        : <Status error={times.error} retry={times.reload} />}
    </>
  );
}

/** Service alerts. */
function Alerts() {
  const { data: alerts, error, reload } = useLoad(api.alerts, []);
  if (!alerts) return <Status error={error} retry={reload} />;
  if (!alerts.length) return <Text style={s.muted}>No active alerts.</Text>;
  return <>{alerts.map((a: Alert) => <View key={a.id} style={s.card}><Text style={{ fontWeight: '700' }}>{a.title}</Text><Text>{a.description}</Text></View>)}</>;
}

// ---- small building blocks ----

const countdown = (d: Departure) => (d.minutes <= 0 ? 'now' : d.minutes < 60 ? `in ${d.minutes} min` : `at ${d.time}`);

const Loading = () => <View style={s.loading}><ActivityIndicator color={ACCENT} /><Text style={s.muted}>Loading…</Text></View>;

const ErrorCard = ({ message, retry }: { message: string; retry?: () => void }) => (
  <View style={s.errorCard}>
    <Text style={s.errorText}>{message}</Text>
    {retry ? <Pressable onPress={retry}><Text style={s.link}>Try again</Text></Pressable> : null}
  </View>
);

/** Loading spinner, or a friendly error with a retry link. */
const Status = ({ error, retry }: { error: string; retry: () => void }) => (error ? <ErrorCard message={error} retry={retry} /> : <Loading />);

function Title({ text, fav }: { text: string; fav: { kind: 'route' | 'stop'; id: string; label: string } }) {
  const { isFavorite, toggle } = useFavorites();
  const on = isFavorite(fav.kind, fav.id);
  return (
    <View style={s.titleRow}>
      <Text style={s.title}>{text}</Text>
      <Pressable onPress={() => toggle(fav)} hitSlop={12} accessibilityLabel={on ? 'Remove from favorites' : 'Add to favorites'}>
        <Text style={s.star}>{on ? '★' : '☆'}</Text>
      </Pressable>
    </View>
  );
}

const Button = ({ title, onPress, secondary, grow = true }: { title: string; onPress: () => void; secondary?: boolean; grow?: boolean }) => (
  <Pressable onPress={onPress} style={[s.btn, secondary && s.btn2, grow && { flexGrow: 1 }]}>
    <Text style={[s.btnText, secondary && { color: ACCENT }]}>{title}</Text>
  </Pressable>
);

type CardProps = { title: string; subtitle?: string; badge?: string; right?: string; star?: boolean; onPress?: () => void };
const Card = ({ title, subtitle, badge, right, star, onPress }: CardProps) => (
  <Pressable onPress={onPress} disabled={!onPress} style={({ pressed }) => [s.card, s.cardRow, pressed && { opacity: 0.7 }]}>
    {badge ? <Text style={s.badge}>{badge}</Text> : null}
    {star ? <Text style={s.starSmall}>★</Text> : null}
    <View style={{ flex: 1 }}>
      <Text style={s.cardTitle}>{title}</Text>
      {subtitle ? <Text style={s.muted}>{subtitle}</Text> : null}
    </View>
    {right ? <Text style={s.right}>{right}</Text> : null}
    {onPress ? <Text style={s.chevron}>›</Text> : null}
  </Pressable>
);

const s = StyleSheet.create({
  app: { flex: 1, backgroundColor: BG },
  header: { backgroundColor: DARK, paddingHorizontal: 16, paddingVertical: 14, flexDirection: 'row', alignItems: 'center', gap: 14 },
  headerTitle: { color: '#fff', fontSize: 20, fontWeight: '800' },
  headerSub: { color: '#AEB4C0', fontSize: 12 },
  headerBack: { color: '#fff', fontSize: 32, lineHeight: 32 },
  body: { padding: 16, gap: 10, maxWidth: 600, width: '100%', alignSelf: 'center' },
  input: { flex: 1, backgroundColor: '#fff', borderWidth: 1, borderColor: '#DDE0E5', borderRadius: 10, padding: 12, fontSize: 16 },
  btn: { backgroundColor: ACCENT, paddingVertical: 12, paddingHorizontal: 16, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  btn2: { backgroundColor: ACCENT_SOFT },
  btnText: { color: '#fff', fontWeight: '700' },
  card: { backgroundColor: '#fff', borderRadius: 12, padding: 14, gap: 6, borderWidth: 1, borderColor: '#E6E8EC' },
  cardRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  cardTitle: { fontSize: 16, fontWeight: '600', color: DARK },
  badge: { backgroundColor: ACCENT, color: '#fff', fontWeight: '800', minWidth: 40, textAlign: 'center', paddingVertical: 4, paddingHorizontal: 6, borderRadius: 6, overflow: 'hidden' },
  right: { color: ACCENT, fontWeight: '700' },
  chevron: { color: '#B0B5BE', fontSize: 22 },
  section: { fontSize: 13, fontWeight: '700', color: MUTED, textTransform: 'uppercase', letterSpacing: 0.5, marginTop: 8 },
  titleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  title: { fontSize: 22, fontWeight: '800', color: DARK, flex: 1 },
  star: { fontSize: 28, color: ACCENT },
  starSmall: { fontSize: 18, color: ACCENT },
  muted: { color: MUTED },
  note: { color: '#9AA0A6', fontSize: 12, textAlign: 'center', marginTop: 4 },
  loading: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 8 },
  errorCard: { backgroundColor: '#FFF4E5', borderRadius: 12, padding: 14, gap: 6, borderWidth: 1, borderColor: '#F5D9A8' },
  errorText: { color: '#7A4B00' },
  link: { color: ACCENT, fontWeight: '700' },
  tag: { color: '#B26A00', fontWeight: '700', fontSize: 11 },
  depRow: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' },
  big: { fontSize: 28, fontWeight: '800', color: DARK },
  depText: { fontSize: 18, fontWeight: '600', color: DARK },
  times: { lineHeight: 24, color: DARK },
});
