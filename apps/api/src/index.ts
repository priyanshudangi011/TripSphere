import { createApp } from "./app";
import { PostgresStore } from "./postgres";

async function main() {
  const port = Number(process.env.PORT ?? 4100);
  const url = process.env.DATABASE_URL;
  if (process.env.NODE_ENV === "production") {
    if (!url) throw new Error("DATABASE_URL is required in production");
    for (const key of ["JWT_SECRET", "WEBHOOK_SECRET"]) {
      if ((process.env[key]?.length ?? 0) < 32) throw new Error(key + " must have at least 32 characters");
    }
  }
  const database = url ? new PostgresStore(url) : undefined;
  await database?.ready();
  const { app } = createApp({ database });
  const server = app.listen(port, () => {
    console.info(`[tripsphere-api] listening on port ${port} (mode=${database ? "postgres" : "demo-data"})`);
  });
  const shutdown = () => server.close(() => { void database?.close(); });
  process.once("SIGINT", shutdown);
  process.once("SIGTERM", shutdown);
}

void main().catch((error: unknown) => {
  console.error("[tripsphere-api] startup failed", error instanceof Error ? error.message.split("\n")[0] : "unknown");
  process.exit(1);
});
