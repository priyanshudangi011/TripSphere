# TripSphere Search / Recommendation Service (port 5402)

FastAPI service over an embedded synthetic read model (**12 destinations,
40 properties `prop-01`..`prop-40`**, consistent with `../../CONTRACT.md`)
or payload-provided properties. **Read-only: it never mutates booking
inventory** — availability is aggregation only; holds/reservations belong
to the booking API. Prices are integer INR/night.

## Auth

All routes except `GET /health` and `GET /ready` require header
`X-Service-Token` matching env `SERVICE_TOKEN`
(**default `dev-service-token`, local dev only — override elsewhere**).
Missing/wrong token → 401 `UNAUTHORIZED` envelope. Comparison is
constant-time (`hmac.compare_digest`).

## Run

```bash
python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
SERVICE_TOKEN=dev-service-token .venv/bin/uvicorn search.app:app --port 5402
# or: docker build -t tripsphere-search . && docker run -p 5402:5402 -e SERVICE_TOKEN=... tripsphere-search
```

## API (envelope `{success, data, meta:{requestId,total?}}`, `x-request-id` echoed)

- `GET /health`, `GET /ready` (public)
- `GET /destinations?q=`
- `GET /search?destination=&guests=&minPrice=&maxPrice=&amenities=pool,spa&type=&stars=&minRating=&cancellation=&onlyAvailable=&sort=relevance|price_asc|price_desc|rating&limit=`
- `POST /search` / `POST /rank` — same filters as JSON, plus optional
  `weights` and payload `properties[]` (rank a caller-supplied set).
- `GET /recommendations/budget?budgetPerNight=&destination=&guests=&nights=&limit=`
  — value-weighted picks within budget, with `estimatedTotalInr`.
- `POST /availability` — `{checkIn, checkOut, destination?, guests?, properties?}`
  aggregation by destination, sold-out counts, cheapest available. No holds.
- `GET /analytics/occupancy` — overall + per-destination occupancy, sold-outs.
- `GET /analytics/destinations/popularity` — ranked destinations with
  average price/rating and review volume.

## Ranking (explainable)

Score = weighted sum of normalised components — price (min–max in result
set), rating (damped by review count), popularity, amenity match,
availability. Default weights: price .35, rating .30, popularity .15,
amenities .10, availability .10; caller weights are validated and
normalised. Every result includes `score`, `scoreComponents` and
human-readable `reasons` (e.g. "Lowest price in results at INR 2100/night",
"Matches 2/2 requested amenities: pool, spa", "Only 3 room(s) left").

## Cross-cutting

- Structured JSON request logs (requestId, method, path, status, durationMs).
- `search/upstream.py`: `get_json()` helper for sibling-service calls with
  explicit timeouts (connect 2s/read 5s) and bounded retry (≤5, exponential
  backoff, GET-only, retries on timeout/5xx, never on 4xx).

## Tests (measured 2026-12-20, Python 3.12.3)

```bash
.venv/bin/python -m pytest -q   # 15 passed
```

Covers ranking order + reasons, budget filter/recommendations, amenity
matching, auth rejection, analytics, availability read-only guarantee,
upstream retry bounds, health.

## Limitations

- Embedded dataset is synthetic and static; real inventory must be fed via
  payload `properties[]` or a future read-model sync. Availability does not
  vary by date within the embedded set.
- Single shared service token (no per-caller identity/scopes).
- No geo-distance ranking (no coordinates in contract dataset).
