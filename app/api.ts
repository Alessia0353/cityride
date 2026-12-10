// Talks to the backend. With EXPO_PUBLIC_DEMO=1 it answers from bundled sample data instead (for previews).
import sample from './sample.json';

const API = process.env.EXPO_PUBLIC_API_URL || 'http://localhost:8000';
const DEMO = process.env.EXPO_PUBLIC_DEMO === '1';

export type Route = { route_id: string; short_name: string; name: string; color: string | null };
export type Stop = { stop_id: string; name: string; lat: number; lon: number };
export type RouteDetails = Route & { directions: { direction: number; headsign: string; stops: Stop[] }[] };
export type Departure = { time: string; minutes: number };
export type Eta = { status: 'scheduled' | 'unavailable'; time: string | null; minutes: number | null; next: Departure[] };
export type StopRoute = { route_id: string; short_name: string; name: string; direction: number; headsign: string; next: Departure | null };
export type StopDetails = Stop & { routes: StopRoute[] };
export type Alert = { id: number; title: string; description: string };

export const OFFLINE_MESSAGE = "Can't reach the CityRide server. Check your connection and that the backend is running, then try again.";

const get = async (path: string) => {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 8000);
  let res: Response;
  try {
    res = await fetch(API + path, { signal: ctrl.signal });
  } catch {
    throw new Error(OFFLINE_MESSAGE); // network error or timeout
  } finally {
    clearTimeout(timer);
  }
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).detail ?? 'Something went wrong. Please try again.');
  return res.json();
};

// ---- offline demo (same logic as the backend) ----
const S = sample as any;
const DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
function cluj() {
  const p = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Bucharest', weekday: 'short', hour: '2-digit', minute: '2-digit', hour12: false })
    .formatToParts(new Date());
  const v = (t: string) => p.find((x) => x.type === t)!.value;
  return { day: DAYS.indexOf(v('weekday').toLowerCase().slice(0, 3)), hm: `${v('hour').replace('24', '00')}:${v('minute')}` };
}
const deps = (r: string, s: string, dir: number, day: number): string[] =>
  S.timetables.filter((t: any[]) => t[0] === r && t[1] === s && t[2] === dir && t[4].includes(DAYS[day])).map((t: any[]) => t[3]).sort();
const mins = (hm: string) => +hm.slice(0, 2) * 60 + +hm.slice(3);
function upcoming(r: string, s: string, d: number, limit: number): Departure[] {
  const { day, hm } = cluj();
  const out: Departure[] = [];
  for (const off of [0, 1])
    for (const t of deps(r, s, d, (day + off) % 7).filter((t) => off || t >= hm))
      if (out.push({ time: t, minutes: mins(t) + off * 1440 - mins(hm) }) === limit) return out;
  return out;
}

const demo = {
  search: async (q: string) => {
    const l = q.trim().toLowerCase();
    if (!l) throw new Error('Enter a route number or stop name.');
    return {
      routes: S.routes.filter((r: Route) => (r.short_name + ' ' + r.name).toLowerCase().includes(l)),
      stops: S.stops.filter((s: Stop) => s.name.toLowerCase().includes(l)),
    };
  },
  route: async (id: string): Promise<RouteDetails> => {
    const dirs: any = {};
    S.route_stops.filter((x: any) => x.route_id === id).sort((a: any, b: any) => a.direction - b.direction || a.stop_order - b.stop_order)
      .forEach((x: any) => (dirs[x.direction] ??= { direction: x.direction, headsign: x.headsign, stops: [] }).stops
        .push(S.stops.find((s: Stop) => s.stop_id === x.stop_id)));
    return { ...S.routes.find((r: Route) => r.route_id === id), directions: Object.values(dirs) };
  },
  stop: async (id: string): Promise<StopDetails> => {
    const seen = new Set<string>();
    const routes = S.route_stops.filter((x: any) => x.stop_id === id && !seen.has(x.route_id + x.direction) && seen.add(x.route_id + x.direction))
      .map((x: any) => {
        const r = S.routes.find((r: Route) => r.route_id === x.route_id);
        return { route_id: r.route_id, short_name: r.short_name, name: r.name, direction: x.direction, headsign: x.headsign,
          next: upcoming(r.route_id, id, x.direction, 1)[0] ?? null };
      })
      .sort((a: StopRoute, b: StopRoute) => a.short_name.length - b.short_name.length || a.short_name.localeCompare(b.short_name) || a.direction - b.direction);
    return { ...S.stops.find((s: Stop) => s.stop_id === id), routes };
  },
  timetable: async (r: string, s: string, d: number) => deps(r, s, d, cluj().day),
  eta: async (r: string, s: string, d: number): Promise<Eta> => {
    const next = upcoming(r, s, d, 3);
    return next.length ? { status: 'scheduled', ...next[0], next } : { status: 'unavailable', time: null, minutes: null, next: [] };
  },
  alerts: async (): Promise<Alert[]> => S.alerts,
  health: async () => ({ ok: true }),
};

const http = {
  search: (q: string): Promise<{ routes: Route[]; stops: Stop[] }> => get(`/api/search?q=${encodeURIComponent(q)}`),
  route: (id: string): Promise<RouteDetails> => get(`/api/routes/${id}`),
  stop: (id: string): Promise<StopDetails> => get(`/api/stops/${id}`),
  timetable: (r: string, s: string, d: number): Promise<string[]> => get(`/api/timetable?route_id=${r}&stop_id=${s}&direction=${d}`),
  eta: (r: string, s: string, d: number): Promise<Eta> => get(`/api/eta?route_id=${r}&stop_id=${s}&direction=${d}`),
  alerts: (): Promise<Alert[]> => get('/api/alerts'),
  health: (): Promise<{ ok: boolean }> => get('/api/health'),
};

export const api = DEMO ? demo : http;
