# TripSphere Web (Project 11, builder B — frontend)

Next.js App Router + TypeScript + Tailwind CSS v3 frontend on **port 3100**.
Synthetic demo data only — not real booking inventory.

## Run
```bash
npm install
npm run dev    # http://localhost:3100
npm run build && npm start
```

## API & fallback
- API base: `NEXT_PUBLIC_API_URL` (default `http://localhost:4100/api/v1`, see `.env.example`).
- Every page works standalone: when the API is unreachable the UI switches to
  embedded synthetic fallback data (12 destinations, 40 properties with rooms,
  prices, ratings, amenities) + `localStorage` state, and shows a
  **“Demo data mode”** indicator. When `/health` responds it shows “Live API”.

## Demo accounts (password `Demo@1234`)
| Role | Email | Workspace |
|---|---|---|
| Traveler | traveler@tripsphere.demo | `/traveler` |
| Property Manager | manager@tripsphere.demo | `/manager` (prop-01…08) |
| Support Agent | support@tripsphere.demo | `/support` |
| Platform Admin | admin@tripsphere.demo | `/admin` |

One-click sign-in cards live at `/login`.

## Routes
`/` landing + hero search · `/search` filters/sort/compare/map pins ·
`/property/[id]` gallery/rooms/reviews · `/checkout` guest form (RHF+Zod),
10-minute hold countdown, sandbox payment success/failure, confirmation ·
role workspaces above.

## Notes
- Pricing follows CONTRACT v1 (weekend +15%, seasonal, occupancy +12%,
  extra guest ₹800, TRIP10 10% cap ₹3,000, GST 12%, service 5%;
  cancellation >7d free / 25% / 50% / 100%).
- Images: stable `images.unsplash.com` photo URLs only. Map is a stylised
  SVG/CSS panel with lat/lng pins (no CDN tiles).
- Light/dark theme toggle (class strategy, persisted), INR formatting,
  toasts, skeletons, empty/error states, keyboard focus styles.
