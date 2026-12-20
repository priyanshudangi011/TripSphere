import { createStore, processOutboxOnce, Store } from "./store";

/**
 * Background worker.
 * - REDIS_URL set: BullMQ queue + worker (bullmq/ioredis lazily imported, so
 *   demo mode runs with no Redis installed/running).
 * - REDIS_URL unset: interval-based transactional-outbox processor fallback.
 * Handlers are idempotent (see processOutboxOnce in store.ts) with bounded
 * retries (3) and exponential backoff.
 *
 * Honest limitation: in synthetic demo-data mode the API and worker each hold
 * their own in-memory store, so cross-process outbox delivery needs the
 * Postgres/Prisma runtime path (DATABASE_URL) + Redis. The API also processes
 * its outbox via POST /admin/jobs/process-outbox and lazy expiry never
 * depends on the worker.
 */
export async function startWorker(store: Store = createStore()): Promise<{ mode: string; stop: () => Promise<void> }> {
  const redisUrl = process.env.REDIS_URL;
  if (redisUrl) {
    const { Queue, Worker } = await import("bullmq");
    const { default: IORedis } = await import("ioredis");
    const connection = new IORedis(redisUrl, { maxRetriesPerRequest: null });
    const queue = new Queue("tripsphere-outbox", { connection });
    const worker = new Worker("tripsphere-outbox", async () => { await processOutboxOnce(store); }, { connection });
    const timer = setInterval(() => {
      void queue.add("process-outbox", {}, { attempts: 3, backoff: { type: "exponential", delay: 1000 }, removeOnComplete: 100 });
    }, 5000);
    console.info("[tripsphere-worker] BullMQ mode (REDIS_URL set)");
    return {
      mode: "bullmq",
      stop: async () => { clearInterval(timer); await worker.close(); await queue.close(); connection.disconnect(); },
    };
  }
  console.info("[tripsphere-worker] Interval outbox fallback (REDIS_URL unset, synthetic demo-data mode)");
  const timer = setInterval(() => { void processOutboxOnce(store); }, 5000);
  return { mode: "interval-outbox-fallback", stop: async () => { clearInterval(timer); } };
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
