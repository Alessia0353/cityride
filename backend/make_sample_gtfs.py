"""Generate the CityRide sample GTFS feed (sample_data/cluj_sample_gtfs.zip).

This is SAMPLE data for demos and tests: real Cluj-Napoca place names with
approximate coordinates, but invented route patterns and timetables. It is not
official CTP data and the app labels it as sample data.
"""
import csv
import io
import os
import zipfile

STOPS = {
    "GARA": ("Gara (Central Station)", 46.7845, 23.5862),
    "HOREA": ("Str. Horea", 46.7790, 23.5860),
    "MVIT": ("Piata Mihai Viteazul", 46.7735, 23.5925),
    "UNIRII": ("Piata Unirii", 46.7694, 23.5899),
    "MEMO": ("Memorandumului", 46.7699, 23.5845),
    "UNIV": ("Universitate", 46.7672, 23.5915),
    "AVRAM": ("Piata Avram Iancu", 46.7688, 23.5975),
    "MARASTI": ("Piata Marasti", 46.7779, 23.6143),
    "IULIUS": ("Iulius Mall", 46.7718, 23.6255),
    "VLAICU": ("Str. Aurel Vlaicu", 46.7795, 23.6300),
    "AERO": ("Aeroport", 46.7810, 23.6820),
    "CIPARIU": ("Piata Cipariu", 46.7676, 23.6013),
    "ZORILOR": ("Zorilor", 46.7550, 23.5800),
    "OBS": ("Observatorului", 46.7570, 23.5910),
    "GRIG": ("Grigorescu", 46.7690, 23.5510),
    "ARENA": ("Cluj Arena", 46.7686, 23.5720),
    "FLORA": ("Manastur (Piata Flora)", 46.7560, 23.5560),
    "IRIS": ("Iris", 46.7990, 23.6050),
    "GHEOR": ("Gheorgheni", 46.7660, 23.6280),
}

# short name, long name, type (3 bus, 11 trolleybus, 0 tram), color, stops (direction 0)
ROUTES = [
    ("24", "Gara - Aeroport", "3", "E5483B", ["GARA", "HOREA", "MVIT", "AVRAM", "MARASTI", "VLAICU", "AERO"]),
    ("24B", "Gara - Iris", "3", "E5483B", ["GARA", "HOREA", "MVIT", "AVRAM", "MARASTI", "IRIS"]),
    ("26", "Grigorescu - Piata Cipariu", "3", "2E7D32", ["GRIG", "ARENA", "MEMO", "UNIRII", "UNIV", "AVRAM", "CIPARIU"]),
    ("35", "Zorilor - Piata Marasti", "11", "1565C0", ["ZORILOR", "OBS", "CIPARIU", "AVRAM", "MARASTI"]),
    ("43", "Manastur - Piata Unirii", "3", "6A1B9A", ["FLORA", "ARENA", "MEMO", "UNIRII"]),
    ("101", "Gara - Gheorgheni", "0", "F9A825", ["GARA", "HOREA", "MVIT", "AVRAM", "CIPARIU", "IULIUS", "GHEOR"]),
]

SERVICES = [  # service_id, days (mon..sun), first, last, headway minutes
    ("WK", "1111100", 5 * 60 + 30, 23 * 60, 12),
    ("WE", "0000011", 6 * 60, 22 * 60 + 30, 20),
]
MIN_BETWEEN_STOPS = 3


def fmt(mins: int) -> str:
    return f"{mins // 60:02d}:{mins % 60:02d}:00"


def build() -> bytes:
    files = {name: io.StringIO() for name in
             ["agency.txt", "routes.txt", "stops.txt", "calendar.txt", "trips.txt", "stop_times.txt"]}
    w = {k: csv.writer(v, lineterminator="\n") for k, v in files.items()}
    w["agency.txt"].writerows([["agency_id", "agency_name", "agency_url", "agency_timezone"],
                               ["SAMPLE", "CityRide sample data (not CTP)", "https://example.invalid", "Europe/Bucharest"]])
    w["stops.txt"].writerow(["stop_id", "stop_name", "stop_lat", "stop_lon"])
    for sid, (name, lat, lon) in STOPS.items():
        w["stops.txt"].writerow([sid, name, lat, lon])
    w["calendar.txt"].writerow(["service_id", "monday", "tuesday", "wednesday", "thursday", "friday",
                                "saturday", "sunday", "start_date", "end_date"])
    for sid, days, *_ in SERVICES:
        w["calendar.txt"].writerow([sid, *days, "20260101", "20271231"])
    w["routes.txt"].writerow(["route_id", "agency_id", "route_short_name", "route_long_name", "route_type", "route_color"])
    w["trips.txt"].writerow(["route_id", "service_id", "trip_id", "trip_headsign", "direction_id"])
    w["stop_times.txt"].writerow(["trip_id", "arrival_time", "departure_time", "stop_id", "stop_sequence"])
    for idx, (short, long_, rtype, color, stops) in enumerate(ROUTES):
        rid = f"R{short}"
        w["routes.txt"].writerow([rid, "SAMPLE", short, long_, rtype, color])
        for direction, seq in ((0, stops), (1, list(reversed(stops)))):
            headsign = STOPS[seq[-1]][0]
            for service, _days, first, last, headway in SERVICES:
                start = first + idx * 2 + direction * 5  # stagger lines
                n = 0
                while start <= last:
                    tid = f"{rid}_{service}_{direction}_{n}"
                    w["trips.txt"].writerow([rid, service, tid, headsign, direction])
                    for i, stop in enumerate(seq):
                        t = fmt(start + i * MIN_BETWEEN_STOPS)
                        w["stop_times.txt"].writerow([tid, t, t, stop, i + 1])
                    start += headway
                    n += 1
    out = io.BytesIO()
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as zf:
        for name, buf in files.items():
            zf.writestr(name, buf.getvalue())
    return out.getvalue()


if __name__ == "__main__":
    path = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "sample_data", "cluj_sample_gtfs.zip")
    with open(path, "wb") as f:
        f.write(build())
    print("wrote", path)
