import { AsyncLocalStorage } from "node:async_hooks";
import type { NextFunction, Request, Response } from "express";
import { Prisma, PrismaClient } from "../../../packages/database/node_modules/@prisma/client";
import { createStore, expireStale, Store } from "./store";

const maps = [
  "users", "sessions", "roomTypes", "inventory", "holds", "reservations", "payments",
  "refunds", "supportCases", "webhookEvents", "idempotency", "revokedTokens",
] as const;
const lists = ["destinations", "properties", "notifications", "sandboxEmail", "audit", "outbox", "ratePlans", "jobExecutions"] as const;
type RecordRow = { collection: string; key: string; value: unknown };
type Stay = { roomTypeId: string; rooms: number; checkIn: string; checkOut: string };

function records(store: Store): RecordRow[] {
  return [
    ...maps.flatMap((collection) => Array.from(store[collection] as Map<string, unknown>,
      ([key, value]) => ({ collection, key, value }))),
    ...lists.flatMap((collection) => store[collection].map((value, index) => ({
      collection, key: String(index).padStart(12, "0"), value,
    }))),
    ...Array.from(store.wishlists, ([key, value]) => ({ collection: "wishlists", key, value: [...value] })),
  ];
}

function restore(rows: RecordRow[]): Store {
  const values = new Map<string, Map<string, unknown>>();
  for (const row of rows) {
    let collection = values.get(row.collection);
    if (!collection) values.set(row.collection, collection = new Map());
    collection.set(row.key, row.value);
  }
  const store = Object.fromEntries([
    ...maps.map((key) => [key, values.get(key) ?? new Map()]),
    ...lists.map((key) => [key, [...values.get(key)?.values() ?? []]]),
  ]) as unknown as Store;
  store.mode = "postgres";
  store.usersByEmail = new Map([...store.users.values()].map((user) => [user.email, user]));
  store.wishlists = new Map([...values.get("wishlists") ?? []].map(([key, ids]) => [key, new Set(ids as string[])]));
  return store;
}

function activeStays(store: Store): Map<string, Stay> {
  const stays = new Map<string, Stay>();
  for (const hold of store.holds.values()) {
    if (hold.status === "ACTIVE") stays.set(hold.id, hold);
  }
  for (const reservation of store.reservations.values()) {
    if (["PENDING_PAYMENT", "PAYMENT_FAILED", "CONFIRMED", "CHECKED_IN"].includes(reservation.status)) {
      stays.set(reservation.holdId ?? reservation.id, reservation);
    }
  }
  return stays;
}

class NoPhysicalRoom extends Error {}

function rowKey(row: RecordRow) {
  return row.collection + "/" + row.key;
}

export class PostgresStore {
  private readonly prisma: PrismaClient;
  private readonly current = new AsyncLocalStorage<Store>();
  readonly store = new Proxy({} as Store, {
    get: (_, key: keyof Store) => {
      const store = this.current.getStore();
      if (!store) throw new Error("Booking store accessed outside its database transaction");
      return store[key];
    },
  });

  constructor(url: string) {
    this.prisma = new PrismaClient({ datasourceUrl: url });
  }

  async ready() {
    const record = await this.prisma.bookingRuntimeRecord.findUnique({
      where: { collection_key: { collection: "users", key: "user-1" } },
      select: { key: true },
    });
    if (!record) throw new Error("Booking database has not been seeded");
  }

  close() {
    return this.prisma.$disconnect();
  }

  private async transaction<T>(fn: (tx: Prisma.TransactionClient, rows: RecordRow[]) => Promise<T>) {
    return this.prisma.$transaction(async (tx) => {
      // The existing business rules span collections. Take the same lock in
      // every API replica and worker before reading, and commit as one unit.
      await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(823584, 11)`;
      const rows = await tx.bookingRuntimeRecord.findMany({ orderBy: [{ collection: "asc" }, { key: "asc" }] });
      return fn(tx, rows);
    }, { maxWait: 15_000, timeout: 30_000 });
  }

  async seed(password?: string) {
    await this.transaction(async (tx, rows) => {
      if (rows.length) return;
      const store = createStore(password);
      // Default inventory is derived from the persisted room type. Store only
      // dated overrides and nights that have already been booked.
      for (const [key, night] of store.inventory) {
        if (!night.booked) store.inventory.delete(key);
      }
      await this.save(tx, [], new Map(), store);
    });
  }

  private async save(tx: Prisma.TransactionClient, before: RecordRow[], previous: Map<string, Stay>, store: Store) {
    const active = activeStays(store);
    const released = [...previous.keys()].filter((key) => !active.has(key));
    if (released.length) await tx.bookingRoomAssignment.deleteMany({ where: { bookingKey: { in: released } } });
    for (const [key, stay] of active) {
      if (previous.has(key)) continue;
      const roomType = store.roomTypes.get(stay.roomTypeId);
      if (!roomType) throw new Error("Missing room type for allocation");
      const available = await tx.$queryRaw<{ roomNumber: number }[]>`
        SELECT slot AS "roomNumber"
        FROM generate_series(1, ${roomType.totalRooms}::integer) AS slot
        WHERE NOT EXISTS (
          SELECT 1 FROM booking_room_assignments AS occupied
          WHERE occupied."roomTypeId" = ${stay.roomTypeId}
            AND occupied."roomNumber" = slot
            AND daterange(occupied."checkIn", occupied."checkOut", '[)')
              && daterange(${stay.checkIn}::date, ${stay.checkOut}::date, '[)')
        )
        ORDER BY slot
        LIMIT ${stay.rooms}
      `;
      if (available.length !== stay.rooms) throw new NoPhysicalRoom();
      await tx.bookingRoomAssignment.createMany({ data: available.map(({ roomNumber }) => ({
        bookingKey: key, roomTypeId: stay.roomTypeId, roomNumber,
        checkIn: new Date(stay.checkIn), checkOut: new Date(stay.checkOut),
      })) });
    }
    const prior = new Map(before.map((row) => [rowKey(row), JSON.stringify(row.value)]));
    const changed: RecordRow[] = [];
    for (const row of records(store)) {
      if (prior.get(rowKey(row)) !== JSON.stringify(row.value)) changed.push(row);
      prior.delete(rowKey(row));
    }
    const removed = before.filter((row) => prior.has(rowKey(row)));
    if (removed.length) {
      await tx.bookingRuntimeRecord.deleteMany({
        where: { OR: removed.map(({ collection, key }) => ({ collection, key })) },
      });
    }
    if (!before.length) {
      await tx.bookingRuntimeRecord.createMany({ data: changed.map(({ collection, key, value }) => ({
        collection, key, value: value as Prisma.InputJsonValue,
      })) });
      return;
    }
    for (const row of changed) {
      const { collection, key } = row;
      const value = JSON.parse(JSON.stringify(row.value)) as Prisma.InputJsonValue;
      await tx.bookingRuntimeRecord.upsert({
        where: { collection_key: { collection, key } },
        create: { collection, key, value },
        update: { value },
      });
    }
  }

  async run<T>(fn: (store: Store) => Promise<T>, shouldCommit: (value: T) => boolean = () => true) {
    return this.transaction(async (tx, rows) => {
      if (!rows.length) throw new Error("Booking database has not been seeded");
      const store = restore(rows);
      const previous = activeStays(store);
      const before = structuredClone(rows);
      expireStale(store);
      const expired = structuredClone(store);
      const result = await this.current.run(store, () => fn(store));
      await this.save(tx, before, previous, shouldCommit(result) ? store : expired);
      return result;
    });
  }

  middleware(req: Request, res: Response, next: NextFunction) {
    const json = res.json;
    void this.run(() => new Promise<{ body: unknown; status: number }>((resolve, reject) => {
      const closed = () => reject(new Error("Request disconnected before response"));
      res.once("close", closed);
      res.json = (body: unknown) => {
        res.off("close", closed);
        resolve({ body, status: res.statusCode });
        return res;
      };
      next();
    }), ({ status, body }) => status < 400 || (
      status === 401 && (body as { error?: { code?: string } })?.error?.code === "TOKEN_REUSE_DETECTED"
    )).then(({ body, status }) => {
      res.json = json;
      if (!res.destroyed) res.status(status).json(body);
    }).catch((error: unknown) => {
      res.json = json;
      if (res.destroyed) return;
      const soldOut = error instanceof NoPhysicalRoom;
      if (!soldOut) console.error("[tripsphere-api] booking transaction failed", error instanceof Error ? error.name : "unknown");
      res.status(soldOut ? 409 : 503).json({
        success: false,
        error: soldOut
          ? { code: "SOLD_OUT", message: "No physical room is available for the entire stay" }
          : { code: "DATABASE_UNAVAILABLE", message: "Booking data is temporarily unavailable" },
        meta: { requestId: res.getHeader("x-request-id") ?? req.header("x-request-id") },
      });
    });
  }
}
