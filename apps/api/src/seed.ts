import { PostgresStore } from "./postgres";

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is required");
  const password = process.env.EVALUATOR_PASSWORD || undefined;
  if (process.env.NODE_ENV === "production" && (!password || password.length < 16)) {
    throw new Error("Set a private EVALUATOR_PASSWORD of at least 16 characters");
  }
  const database = new PostgresStore(url);
  try {
    await database.seed(password);
    console.info("[tripsphere-api] booking seed verified");
  } finally {
    await database.close();
  }
}

void main().catch((error: unknown) => {
  console.error("[tripsphere-api] seed failed", error instanceof Error ? error.message.split("\n")[0] : "unknown");
  process.exit(1);
});
