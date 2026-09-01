# FlightBoard

Live aircraft board for ~10 mi around Arvada, CO. ASUS kiosk screen (one of three: newsboard launcher, weatherboard, flightboard).

## Hosting (ASUS-hosted; migrated from Lenovo/Pi 2026-08-03)

- **Runs on the ASUS kiosk host** as a systemd **user** unit `flightboard.service`, port **3004**, bound **127.0.0.1**.
- **Canonical source on Lenovo** at `C:\Users\tod\Homelab\projects\flightboard\`. **Deployed copy on ASUS** at `~/projects/flightboard/`.
- **Edit → push → restart:** edit on Lenovo, `scp <file> tod@asus-tod.local:~/projects/flightboard/<path>` (fall back to current IPv4 if mDNS fails), then `systemctl --user restart flightboard.service`.
- Historical: originally a Raspberry Pi 4 wall display, later a Lenovo dashboard-manager tile on port 3001. Both retired; 3001 is free.

## Stack

- **Backend:** Node.js (v24) / Express 4 on port 3004. Env via `process.loadEnvFile()` (no dotenv).
- **Frontend:** single HTML/CSS/JS page, no framework, `<base href="./">` + relative URLs.
- **Process:** systemd user unit `flightboard.service` (`Restart=on-failure`).

## Config (`.env`, on ASUS only; gitignored)

```
PORT=3004
OPENSKY_CLIENT_ID=...
OPENSKY_CLIENT_SECRET=...
```

## OpenSky API

- OAuth2 client-credentials; token cached with expiry.
- Bounding box: 12 mi buffer around Arvada (HOME 39.8028, -105.0875); `/api/aircraft` further filters to <=10 mi.
- Poll every 30 s. Budget: ~4000 credits/day; one 30 s poller = ~2880/day (fits). **Do not run a second poller** (e.g. a stray Lenovo copy) — two instances exhaust the daily budget.

## Aircraft database

- `data/aircraftDatabase.csv` — OpenSky ICAO24 metadata, **trimmed** to the 5 columns the server uses: `icao24, registration, manufacturername, model, typecode` (~25 MB, ~517k rows). `data/` is gitignored and excluded from the tar push; ship it separately via `scp`.
- Loaded into an in-memory Map at boot. `loadAircraftDb()` column indices match the trimmed layout (0–4).

## Flight routes

- `routes.js` — origin/destination via **adsbdb** (`api.adsbdb.com/v0/callsign/{callsign}`), free, no key. Returns IATA codes plus city names.
- **Airline callsigns only.** GA tail numbers (N1464C) 404 — `prime()` skips anything without an `airlineIcao` rather than burning a request every poll.
- In-memory cache, hits and misses both (24 h / 6 h TTL), max 3 lookups in flight, fire-and-forget so `/api/aircraft` never blocks. A route therefore appears one poll after an aircraft does. Cache is lost on restart.
- hexdb.io was evaluated and rejected: its data is stale (2018) and it misses common regional callsigns.

## Airline logos

- ICAO-operator-keyed. Frontend requests `api/logo/{airlineIcao}`; server fetches `raw.githubusercontent.com/sexym0nk3y/airline-logos/main/logos/{ICAO}.png` **once**, caches to `public/assets/logos/` (gitignored), and writes a zero-byte `{ICAO}.missing` sentinel on 404 to avoid repeat lookups.
- sexym0nk3y covers all recurring Arvada operators incl. business jets (EJA/NetJets). Known gap: LXJ/Flexjet (404 → text badge). Jxck-S/airline-logos was evaluated but has **no top-level `logos/` folder** (its path 404s for every code) — do not switch to it without reworking the path. Parked upgrade: a curated offline logo pack + logostream SVGs for the long tail.

## Endpoints

- `/api/aircraft` — closest N aircraft within 10 mi (primary UI feed); each entry carries `route` when known.
- `/api/stats` — daily stats (in-memory; not persisted across restart — parked).
- `/api/state` — health/uptime + tracked count + db size (deploy checks).
- `/api/logo/:icao` — cached airline logo (see above).
- `/api/debug/inject-notable` — injects a synthetic notable private jet for one poll cycle, to verify the ticker without waiting for real notable traffic.
- `/api/flight`, `/api/flights` — legacy raw feed (deprecated).

## Display / UI

The current UI is the redesign (topbar, featured-flight panel, radar canvas, compass + daily-stats panel, notable ticker). **`FLIGHTBOARD_REDESIGN_SPEC.md` is the design source of truth**; `LESSONS_LEARNED.md` records past time sinks. Kiosk is **1600x900** — use `vw`/`vh`, `overflow:hidden`; measure with `DISPLAY=:0 xrandr | head -5` before CSS changes.

## Navigation

Bottom-left Home button (`⌂`, `id="kiosk-home"`) → `http://localhost:3000/` (newsboard). Kiosk Home cycle: newsboard → weatherboard → flightboard → newsboard.

## Commands

```bash
npm install
npm start                                   # node server.js (needs .env with PORT)
systemctl --user restart flightboard.service   # on ASUS after a push
journalctl --user -u flightboard.service -f    # tail logs on ASUS
```
