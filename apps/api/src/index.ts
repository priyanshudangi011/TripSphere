import { createApp } from "./app";

const port = Number(process.env.PORT ?? 4100);
const { app, store } = createApp();
if (process.env.DATABASE_URL) {
  console.info("[tripsphere-api] DATABASE_URL set: Postgres/Prisma path configured; demo store remains runtime fallback in this build (see apps/api/README.md).");
} else {
  console.info("[tripsphere-api] Synthetic demo-data mode (DATABASE_URL unset): in-memory store, 12 destinations, 40 properties.");
}
const server = app.listen(port, () => {
  console.info(`[tripsphere-api] listening on http://localhost:${port}/api/v1 (mode=${store.mode})`);
});
const shutdown = () => server.close(() => process.exit(0));
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
