// Flight-route lookup (origin → destination) via adsbdb.
//
// Only airline callsigns have routes; GA tail numbers (N1464C) return 404, so
// callers should skip them rather than burn a request per poll. Results are
// cached in memory — including misses, following the same "don't ask twice"
// idea as the logo cache's .missing sentinels. Lookups never block a request:
// prime() fires them off and whatever has landed is served on the next poll.

const ENDPOINT  = 'https://api.adsbdb.com/v0/callsign/';
const HIT_TTL   = 24 * 60 * 60 * 1000;  // routes are stable for the day
const MISS_TTL  =  6 * 60 * 60 * 1000;  // re-check unknowns occasionally
const MAX_INFLIGHT = 3;                 // be polite to a free API
const TIMEOUT_MS   = 8000;

// callsign -> { route: {from,to,fromCity,toCity} | null, at: epochMs }
const cache    = new Map();
const inFlight = new Set();

function fresh(entry) {
  if (!entry) return false;
  const ttl = entry.route ? HIT_TTL : MISS_TTL;
  return Date.now() - entry.at < ttl;
}

function get(callsign) {
  const entry = cache.get(callsign);
  return fresh(entry) ? entry.route : null;
}

function airportPair(flightroute) {
  const o = flightroute && flightroute.origin;
  const d = flightroute && flightroute.destination;
  if (!o || !d || !o.iata_code || !d.iata_code) return null;
  return {
    from: o.iata_code,
    to: d.iata_code,
    fromCity: o.municipality || null,
    toCity: d.municipality || null
  };
}

async function fetchRoute(callsign) {
  const ctrl  = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(ENDPOINT + encodeURIComponent(callsign), { signal: ctrl.signal });
    if (res.status === 404) return null;              // genuinely no route
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const body = await res.json();
    return airportPair(body && body.response && body.response.flightroute);
  } finally {
    clearTimeout(timer);
  }
}

// Kick off lookups for any callsigns we don't already have. Fire-and-forget:
// the caller serves the cache as it stands and picks these up next poll.
function prime(callsigns) {
  for (const callsign of callsigns) {
    if (!callsign) continue;
    if (fresh(cache.get(callsign)) || inFlight.has(callsign)) continue;
    if (inFlight.size >= MAX_INFLIGHT) return;

    inFlight.add(callsign);
    fetchRoute(callsign)
      .then(route => {
        cache.set(callsign, { route, at: Date.now() });
        if (route) console.log(`Route: ${callsign} ${route.from} -> ${route.to}`);
      })
      .catch(err => {
        // Transient failure: cache nothing so the next poll retries.
        console.error(`Route lookup failed for ${callsign}: ${err.message}`);
      })
      .finally(() => inFlight.delete(callsign));
  }
}

function stats() {
  let hits = 0;
  for (const entry of cache.values()) if (entry.route) hits++;
  return { cached: cache.size, withRoute: hits, inFlight: inFlight.size };
}

module.exports = { get, prime, stats };
