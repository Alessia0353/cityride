"""CityRide minimal backend: loads a GTFS zip into SQLite and serves a small read-only API.

Run:  pip install fastapi uvicorn  &&  uvicorn main:app --reload
"""
import csv
import io
import sqlite3
import zipfile
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware

TZ = ZoneInfo("Europe/Bucharest")
DAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"]
DAY_COLS = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"]

db = sqlite3.connect(":memory:", check_same_thread=False)
db.row_factory = sqlite3.Row


def load_gtfs(path: str) -> None:
    """Import routes, stops and timetables from a GTFS zip (sample data)."""
    zf = zipfile.ZipFile(path)
    read = lambda name: list(csv.DictReader(io.StringIO(zf.read(name).decode("utf-8-sig"))))
    db.executescript("""
        CREATE TABLE routes(route_id TEXT PRIMARY KEY, short_name TEXT, name TEXT, color TEXT);
        CREATE TABLE stops(stop_id TEXT PRIMARY KEY, name TEXT, lat REAL, lon REAL);
        CREATE TABLE route_stops(route_id TEXT, direction INT, stop_order INT, stop_id TEXT, headsign TEXT);
        CREATE TABLE timetables(route_id TEXT, stop_id TEXT, direction INT, departure TEXT, days TEXT);
        CREATE TABLE alerts(id INTEGER PRIMARY KEY, route_id TEXT, title TEXT, description TEXT);
    """)
    for r in read("routes.txt"):
        db.execute("INSERT INTO routes VALUES (?,?,?,?)", (r["route_id"], r["route_short_name"], r["route_long_name"], r.get("route_color")))
    for s in read("stops.txt"):
        db.execute("INSERT INTO stops VALUES (?,?,?,?)", (s["stop_id"], s["stop_name"], float(s["stop_lat"]), float(s["stop_lon"])))
    services = {c["service_id"]: ",".join(d for d, col in zip(DAYS, DAY_COLS) if c[col] == "1") for c in read("calendar.txt")}
    trips = {t["trip_id"]: t for t in read("trips.txt")}
    pattern_trip: dict = {}  # first trip of each route+direction defines its stop list
    for st in sorted(read("stop_times.txt"), key=lambda x: (x["trip_id"], int(x["stop_sequence"]))):
        t = trips[st["trip_id"]]
        direction = int(t.get("direction_id") or 0)
        db.execute("INSERT INTO timetables VALUES (?,?,?,?,?)",
                   (t["route_id"], st["stop_id"], direction, st["departure_time"][:5], services[t["service_id"]]))
        if pattern_trip.setdefault((t["route_id"], direction), st["trip_id"]) == st["trip_id"]:
            db.execute("INSERT INTO route_stops VALUES (?,?,?,?,?)",
                       (t["route_id"], direction, int(st["stop_sequence"]), st["stop_id"], t.get("trip_headsign")))
    # Sample alerts (the real ones would come from GTFS-Realtime)
    db.execute("INSERT INTO alerts(route_id,title,description) VALUES ('R24','Route 24: delays','About 10 minutes late because of roadworks near Piata Mihai Viteazul.')")
    db.commit()


load_gtfs("sample_gtfs.zip")

app = FastAPI(title="CityRide (minimal)")
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])


def now() -> datetime:
    return datetime.now(TZ).replace(tzinfo=None)


@app.get("/api/search")
def search(q: str):
    """Routes matching a number/name, and stops matching a name."""
    q = q.strip()
    if not q:
        raise HTTPException(422, "Enter a route number or stop name.")
    like = f"%{q}%"
    routes = db.execute("SELECT * FROM routes WHERE short_name LIKE ? OR name LIKE ? ORDER BY length(short_name), short_name", (like, like)).fetchall()
    stops = db.execute("SELECT * FROM stops WHERE name LIKE ? ORDER BY name", (like,)).fetchall()
    return {"routes": [dict(r) for r in routes], "stops": [dict(s) for s in stops]}


@app.get("/api/routes/{route_id}")
def route(route_id: str):
    r = db.execute("SELECT * FROM routes WHERE route_id=?", (route_id,)).fetchone()
    if not r:
        raise HTTPException(404, "Route not found")
    rows = db.execute("""SELECT rs.direction, rs.headsign, s.stop_id, s.name, s.lat, s.lon FROM route_stops rs
                         JOIN stops s USING(stop_id) WHERE route_id=? ORDER BY direction, stop_order""", (route_id,)).fetchall()
    directions: dict = {}
    for row in rows:
        directions.setdefault(row["direction"], {"direction": row["direction"], "headsign": row["headsign"], "stops": []})["stops"].append(
            {"stop_id": row["stop_id"], "name": row["name"], "lat": row["lat"], "lon": row["lon"]})
    return {**dict(r), "directions": list(directions.values())}


@app.get("/api/timetable")
def timetable(route_id: str, stop_id: str, direction: int = 0):
    """Today's published departures for a route at a stop."""
    return timetable_for(route_id, stop_id, direction, DAYS[now().weekday()])


@app.get("/api/eta")
def eta(route_id: str, stop_id: str, direction: int = 0):
    """Next departures. No live feed in this prototype, so times are always labelled scheduled, or unavailable."""
    nxt = upcoming(route_id, stop_id, direction, limit=3)
    if not nxt:
        return {"status": "unavailable", "time": None, "minutes": None, "next": []}
    return {"status": "scheduled", **nxt[0], "next": nxt}


@app.get("/api/stops/{stop_id}")
def stop(stop_id: str):
    """A stop, every route that serves it (per direction) and the next departure of each."""
    s = db.execute("SELECT * FROM stops WHERE stop_id=?", (stop_id,)).fetchone()
    if not s:
        raise HTTPException(404, "Stop not found")
    rows = db.execute("""SELECT DISTINCT r.route_id, r.short_name, r.name, rs.direction, rs.headsign
                         FROM route_stops rs JOIN routes r USING(route_id)
                         WHERE rs.stop_id=? ORDER BY length(r.short_name), r.short_name, rs.direction""", (stop_id,)).fetchall()
    routes = [{**dict(r), "next": (upcoming(r["route_id"], stop_id, r["direction"], limit=1) or [None])[0]} for r in rows]
    return {**dict(s), "routes": routes}


@app.get("/api/health")
def health():
    return {"ok": True}


def upcoming(route_id: str, stop_id: str, direction: int, limit: int) -> list[dict]:
    """The next `limit` scheduled departures from now (today, then tomorrow), with minutes to go."""
    t = now()
    result = []
    for offset in (0, 1):
        day = t + timedelta(days=offset)
        for dep in timetable_for(route_id, stop_id, direction, DAYS[day.weekday()]):
            if offset == 0 and dep < t.strftime("%H:%M"):
                continue
            h, m = map(int, dep.split(":"))
            at = datetime.combine(day.date(), datetime.min.time()).replace(hour=h, minute=m)
            result.append({"time": dep, "minutes": max(0, int((at - t).total_seconds() // 60))})
            if len(result) == limit:
                return result
    return result


def timetable_for(route_id: str, stop_id: str, direction: int, day: str) -> list[str]:
    rows = db.execute("SELECT departure FROM timetables WHERE route_id=? AND stop_id=? AND direction=? AND days LIKE ? ORDER BY departure",
                      (route_id, stop_id, direction, f"%{day}%")).fetchall()
    return [r["departure"] for r in rows]


@app.get("/api/alerts")
def alerts():
    return [dict(a) for a in db.execute("SELECT * FROM alerts")]
