# CityRide minimal prototype

A small Cluj-Napoca public transport app. Search a route or a stop, see the next departures as a
countdown ("in 6 min", labelled "Scheduled" since there is no live data yet), today's times, a map of
the stop and its route, and service alerts. Star routes and stops to keep them on the home screen.
Uses sample data, not official CTP timetables.

- `backend/main.py`: FastAPI, loads `sample_gtfs.zip` (GTFS) into SQLite on startup.
- `app/App.tsx`: Expo (React Native) app with all screens. `app/api.ts` calls the backend.
- `app/favorites.tsx`: starred routes and stops, saved on the device with AsyncStorage.
- `app/StopMap.tsx`: map with react-native-maps (Android/iOS). `StopMap.web.tsx` is the web fallback
  (a link to OpenStreetMap), because react-native-maps does not run in the browser.
- `app/theme.ts`: the accent colour and neutrals.

<p>
  <img src="screenshots/search.png" width="200" alt="Search">
  <img src="screenshots/route.png" width="200" alt="Route">
  <img src="screenshots/stop.png" width="200" alt="Stop with countdown">
  <img src="screenshots/favorites.png" width="200" alt="Favorites">
</p>

*Search, a route with its stops, a stop with the departure countdown, and favorites (web version, demo data).*

## Features
- **Search** routes by number or name and stops by name. Opening a stop shows every route that serves it,
  with the next departure for each.
- **Countdown**: next 3 departures as "in X min", refreshed every 30 seconds.
- **Map** of the selected stop and its route (phone app).
- **Favorites**: tap ☆ on a route or stop. They are listed on the home screen and survive app restarts.
- **Offline-friendly errors**: if the backend can't be reached, the app says so and offers "Try again".

## Run (Windows PowerShell)

Backend, in one terminal:
```powershell
cd backend
pip install -r requirements.txt
uvicorn main:app --reload --host 0.0.0.0
```
Check it at http://localhost:8000/api/health (or http://localhost:8000/docs).

App, in a second terminal. Use your computer's IP address (find it with `ipconfig`, "IPv4 Address")
so a phone on the same Wi-Fi can reach the backend:
```powershell
cd app
npm install
$env:EXPO_PUBLIC_API_URL = "http://192.168.1.10:8000"   # your IP here
npx expo start
```
Scan the QR code with Expo Go, or press `w` for the web version (on the same computer
`http://localhost:8000` works too). If the phone can't connect, allow port 8000 through Windows Firewall.

No backend? `npm run demo` runs the app on bundled sample data.

Check that things build:
```powershell
cd app
npx tsc --noEmit                          # type check
npx expo export --platform web            # web bundle
npx expo export --platform android        # Android bundle
```

The map works in Expo Go as is. A standalone Android build (EAS) needs a Google Maps API key in `app.json`.
