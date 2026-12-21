import { createStore, processOutboxOnce, Store } from "./store";
import { PostgresStore } from "./postgres";

/**
 * Background worker.
 * - REDIS_URL set: BullMQ queue + worker (bullmq/ioredis lazily imported, so
 *   demo mode runs with no Redis installed/running).
 * - REDIS_URL unset: interval-based transactional-outbox processor fallback.
 * Handlers are idempotent (see processOutboxOnce in store.ts) with bounded
 * retries (3) and exponential backoff.
 *
 * PostgreSQL owns the outbox and its delivery status. Redis wakes the worker.
 */
export async function startWorker(store?: Store): Promise<{ mode: string; stop: () => Promise<void> }> {
  const url = process.env.DATABASE_URL;
  if (!url && process.env.NODE_ENV === "production") throw new Error("DATABASE_URL is required");
  const database = url ? new PostgresStore(url) : undefined;
  await database?.ready();
  const demo = database ? undefined : (store ?? createStore());
  const processBatch = async () => {
    if (database) await database.run(processOutboxOnce);
    else if (demo) await processOutboxOnce(demo);
  };
  const logFailure = (error: unknown) => {
    console.error("[tripsphere-worker] background operation failed", error instanceof Error ? error.name : "unknown");
  };
  const redisUrl = process.env.REDIS_URL;
  if (redisUrl) {
    const { Queue, Worker } = await import("bullmq");
    const { default: IORedis } = await import("ioredis");
    const connection = new IORedis(redisUrl, { maxRetriesPerRequest: null });
    const queue = new Queue("tripsphere-outbox", { connection });
    const worker = new Worker("tripsphere-outbox", processBatch, { connection });
    worker.on("error", logFailure);
    queue.on("error", logFailure);
    const timer = setInterval(() => {
      void queue.add("process-outbox", {}, {
        jobId: "booking-outbox-sweep",
        attempts: 3, backoff: { type: "exponential", delay: 1000 },
        removeOnComplete: true, removeOnFail: true,
      }).catch(logFailure);
    }, 5000);
    console.info("[tripsphere-worker] BullMQ mode (REDIS_URL set)");
    return {
      mode: "bullmq",
      stop: async () => { clearInterval(timer); await worker.close(); await queue.close(); connection.disconnect(); await database?.close(); },
    };
  }
  console.info("[tripsphere-worker] Interval outbox polling (REDIS_URL unset)");
  let batch: Promise<void> | undefined;
  const timer = setInterval(() => {
    batch ??= processBatch().catch(logFailure).finally(() => { batch = undefined; });
  }, 5000);
  return { mode: "interval-outbox", stop: async () => { clearInterval(timer); await batch; await database?.close(); } };
}

if (require.main === module) {
  startWorker()
    .then(({ stop }) => {
      const shutdown = () => { void stop().then(() => process.exit(0)); };
      process.on("SIGINT", shutdown);
      process.on("SIGTERM", shutdown);
    })
    .catch((e) => { console.error("[tripsphere-worker] failed to start", e); process.exit(1); });
}
