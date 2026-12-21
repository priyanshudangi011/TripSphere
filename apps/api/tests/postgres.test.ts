import crypto from "node:crypto";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { addDays, localDate } from "@tripsphere/shared";
import { PrismaClient } from "../../../packages/database/node_modules/@prisma/client";
import { createApp } from "../src/app";
import { PostgresStore } from "../src/postgres";
import { processOutboxOnce } from "../src/store";

const url = process.env.TRIPSPHERE_TEST_DATABASE_URL;
describe.skipIf(!url)("PostgreSQL booking capstone", () => {
  const connections: PostgresStore[] = [];
  const propertyId = "prop-01";
  const roomTypeId = "rt-prop-01-deluxe";
  const start = addDays(localDate("Asia/Kolkata"), 70);
  let prisma: PrismaClient;
  let api: request.Agent;
  let replica: request.Agent;
  let traveler: string;
  let alternateTraveler: string;
  let manager: string;

  function connect() {
    const database = new PostgresStore(url!);
    connections.push(database);
    return { database, client: request.agent(createApp({ database }).app) };
  }
  async function login(email: string) {
    const response = await api.post("/api/v1/auth/login").send({ email, password: "Demo@1234" }).expect(200);
    return response.body.data.accessToken as string;
  }
  const day = (offset: number) => addDays(start, offset);
  const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
  function hold(checkIn: string, checkOut: string, client = api, token = traveler) {
    return client.post("/api/v1/holds").set(auth(token)).send({
      propertyId, roomTypeId, checkIn, checkOut, guests: 2, rooms: 1,
    });
  }
  async function reserve(offset: number) {
    const held = await hold(day(offset), day(offset + 1)).expect(201);
    const reserved = await api.post("/api/v1/reservations").set(auth(traveler)).send({
      holdId: held.body.data.id, guest: { name: "Demo Guest", email: "guest@example.invalid", phone: "+91 98765 43210" },
    }).expect(201);
    return reserved.body.data as { id: string; total: number };
  }
  function callback(reservation: { id: string; total: number }, providerRef: string, eventId: string, amount = reservation.total) {
    const raw = JSON.stringify({ reservationId: reservation.id, providerRef, eventId, amount, currency: "INR", status: "success" });
    const signature = crypto.createHmac("sha256", "sandbox-webhook-secret").update(raw).digest("hex");
    return replica.post("/api/v1/payments/webhook").set("Content-Type", "application/json")
      .set("x-sandbox-signature", signature).send(raw);
  }
  async function setAvailable(offset: number, available: number) {
    await api.patch("/api/v1/manager/inventory").set(auth(manager)).send({
      propertyId, roomTypeId, date: day(offset), available,
    }).expect(200);
  }

  beforeAll(async () => {
    const primary = connect();
    api = primary.client;
    prisma = new PrismaClient({ datasourceUrl: url });
    replica = connect().client;
    await primary.database.seed();
    await primary.database.seed();
    await primary.database.run(async (store) => {
      const original = store.users.get("user-1")!;
      store.users.set("user-capstone-alt", {
        ...original, id: "user-capstone-alt", email: "capstone-alt@example.invalid", name: "Second Synthetic Traveler",
      });
    });
    traveler = await login("traveler@tripsphere.demo");
    alternateTraveler = await login("capstone-alt@example.invalid");
    manager = await login("manager@tripsphere.demo");
  }, 30_000);
  afterAll(async () => {
    await Promise.all(connections.map((connection) => connection.close()));
    await prisma?.$disconnect();
  });

  it("allows one last-room hold across ten requests handled by two API instances", async () => {
    for (let i = 0; i < 4; i++) await setAvailable(i, 1);
    const results = await Promise.all(Array.from({ length: 10 }, (_, i) =>
      hold(day(0), day(2), i % 2 ? replica : api, i % 2 ? alternateTraveler : traveler)));
    expect(results.map((result) => result.status).sort()).toEqual([201, ...Array(9).fill(409)]);
    const winner = results.find((result) => result.status === 201)!.body.data.id;
    const slot = await prisma.bookingRoomAssignment.findFirstOrThrow({ where: { bookingKey: winner } });
    await expect(prisma.bookingRoomAssignment.create({ data: {
      ...slot, bookingKey: crypto.randomUUID(), checkIn: new Date(day(1)), checkOut: new Date(day(3)),
    } })).rejects.toThrow();
    await hold(day(1), day(3), replica).expect(409);
    const adjacent = await hold(day(2), day(4), replica).expect(201);
    const adjacentSlot = await prisma.bookingRoomAssignment.findFirstOrThrow({ where: { bookingKey: adjacent.body.data.id } });
    expect(adjacentSlot.roomNumber).toBe(slot.roomNumber);
  }, 30_000);

  it("releases expired holds even when the worker is down", async () => {
    await setAvailable(6, 1);
    const response = await hold(day(6), day(7)).expect(201);
    const id = response.body.data.id as string;
    await connections[0].run(async (store) => { store.holds.get(id)!.expiresAt = new Date(0).toISOString(); });
    await hold(day(6), day(7), replica).expect(201);
    expect(await prisma.bookingRoomAssignment.count({ where: { bookingKey: id } })).toBe(0);
  });

  it("keeps failed payments unconfirmed and reconciles a duplicate late callback once", async () => {
    const reservation = await reserve(12);
    const failed = await api.post("/api/v1/payments").set(auth(traveler)).send({
      reservationId: reservation.id, method: "sandbox_card", simulate: "failure",
    }).expect(201);
    expect(failed.body.data.reservation.status).toBe("PAYMENT_FAILED");
    const providerRef = failed.body.data.payment.providerRef;
    await callback(reservation, providerRef, crypto.randomUUID(), reservation.total - 1).expect(409);
    await connections[1].run(async (store) => { store.reservations.get(reservation.id)!.paymentDeadline = new Date(0).toISOString(); });
    const event = crypto.randomUUID();
    const results = await Promise.all([
      callback(reservation, providerRef, event), callback(reservation, providerRef, event),
      callback(reservation, providerRef, crypto.randomUUID()),
    ]);
    expect(results.map(({ status }) => status)).toEqual([200, 200, 200]);
    expect(results.every(({ body }) => body.data.reservation.status === "EXPIRED")).toBe(true);
    const refunds = await connections[1].run(async (store) => [...store.refunds.values()].filter((row) => row.reservationId === reservation.id));
    expect(refunds).toHaveLength(1);
    expect(refunds[0].amountPaise).toBe(Math.round(reservation.total * 100));
  });

  it("serializes competing cancellation and payment, then survives restart and worker replay", async () => {
    const reservation = await reserve(15);
    const cancellation = api.post(`/api/v1/reservations/${reservation.id}/cancel`).set(auth(traveler)).send({});
    const payment = callback(reservation, crypto.randomUUID(), crypto.randomUUID());
    const results = await Promise.all([cancellation, payment]);
    expect(results.map(({ status }) => status)).toEqual([200, 200]);
    const restarted = connect();
    const current = await restarted.client.get(`/api/v1/reservations/${reservation.id}`).set(auth(traveler)).expect(200);
    expect(current.body.data.status).toBe("CANCELLED");
    expect(current.body.data.refunds).toHaveLength(1);
    await restarted.database.run(processOutboxOnce);
    await connect().database.run(processOutboxOnce);
    const notifications = await restarted.client.get("/api/v1/notifications").set(auth(traveler)).expect(200);
    expect(notifications.body.data.filter((item: { title: string; body: string }) =>
      item.title === "Reservation cancelled" && item.body.includes(reservation.id))).toHaveLength(1);
  });

  it("resolves local calendar dates across UTC midnight and DST", () => {
    expect(localDate("Asia/Kolkata", new Date("2027-01-01T18:29:59Z"))).toBe("2027-01-01");
    expect(localDate("Asia/Kolkata", new Date("2027-01-01T18:30:00Z"))).toBe("2027-01-02");
    expect(localDate("America/New_York", new Date("2027-03-14T04:59:59Z"))).toBe("2027-03-13");
    expect(localDate("America/New_York", new Date("2027-03-14T05:00:00Z"))).toBe("2027-03-14");
  });

  it("reconciles a mock inventory revision once and rejects a conflicting replay", async () => {
    const admin = await login("admin@tripsphere.demo");
    const feed = { revision: crypto.randomUUID(), nights: [
      { propertyId, roomTypeId, date: day(17), rate: 4200.35, available: 3 },
    ] };
    const send = (body: typeof feed) => replica.post("/api/v1/admin/integrations/inventory-reconcile").set(auth(admin)).send(body);
    const first = await send(feed).expect(200);
    expect(first.body.data.replayed).toBe(false);
    const again = await send(feed).expect(200);
    expect(again.body.data.replayed).toBe(true);
    await send({ ...feed, nights: [{ ...feed.nights[0], available: 4 }] }).expect(409);
    const snapshot = await connections[0].run(async (store) => store.inventory.get(`${roomTypeId}|${day(17)}`));
    expect(snapshot?.ratePaise).toBe(420035);
    expect(snapshot?.total).toBe(3);
    const inbox = await api.get("/api/v1/admin/integrations/email-sandbox").set(auth(admin)).expect(200);
    const deliveries = inbox.body.data as { sourceEventId: string }[];
    expect(deliveries.length).toBeGreaterThan(0);
    expect(new Set(deliveries.map((email) => email.sourceEventId)).size).toBe(deliveries.length);
  });
});
