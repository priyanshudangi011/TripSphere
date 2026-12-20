import crypto from "crypto";
import request from "supertest";
import { describe, it, expect } from "vitest";
import { addDays, todayUTC } from "@tripsphere/shared";
import { createApp } from "../src/app";

const future = (n: number) => addDays(todayUTC(), n);
/** A Tue/Wed pair outside seasonal months, for exact pricing assertions. */
function plainWeekdayPair(): [string, string] {
  for (let i = 20; i < 400; i++) {
    const d = future(i);
    const dow = new Date(`${d}T00:00:00Z`).getUTCDay();
    const month = Number(d.slice(5, 7));
    if (dow === 2 && ![12, 1, 4, 5, 6].includes(month)) return [d, addDays(d, 2)];
  }
  throw new Error("no date found");
}
async function login(app: ReturnType<typeof createApp>["app"], email: string) {
  const res = await request(app).post("/api/v1/auth/login").send({ email, password: "Demo@1234" });
  expect(res.status).toBe(200);
  return res.body.data as { accessToken: string; refreshToken: string; user: { id: string; role: string } };
}
const traveler = (app: ReturnType<typeof createApp>["app"]) => login(app, "traveler@tripsphere.demo");
const manager = (app: ReturnType<typeof createApp>["app"]) => login(app, "manager@tripsphere.demo");
const support = (app: ReturnType<typeof createApp>["app"]) => login(app, "support@tripsphere.demo");
const admin = (app: ReturnType<typeof createApp>["app"]) => login(app, "admin@tripsphere.demo");
const bearer = (t: string) => ({ Authorization: `Bearer ${t}` });

async function holdAndReserve(app: ReturnType<typeof createApp>["app"], token: string, checkIn: string, checkOut: string, propertyId = "prop-02") {
  const roomTypeId = `rt-${propertyId}-deluxe`;
  const hold = await request(app).post("/api/v1/holds").set(bearer(token))
    .send({ propertyId, roomTypeId, checkIn, checkOut, guests: 2, rooms: 1 });
  expect(hold.status).toBe(201);
  const res = await request(app).post("/api/v1/reservations").set(bearer(token))
    .send({ holdId: hold.body.data.id, guest: { name: "Aarav Mehta", email: "traveler@tripsphere.demo", phone: "+91 98765 43210" } });
  expect(res.status).toBe(201);
  return { hold: hold.body.data, reservation: res.body.data };
}
async function availability(app: ReturnType<typeof createApp>["app"], propertyId: string, checkIn: string, checkOut: string, roomTypeId: string) {
  const res = await request(app).get(`/api/v1/properties/${propertyId}/availability?checkIn=${checkIn}&checkOut=${checkOut}`);
  expect(res.status).toBe(200);
  return res.body.data.roomTypes.find((r: { roomTypeId: string }) => r.roomTypeId === roomTypeId);
}

describe("health, auth, RBAC, ownership", () => {
  it("health uses envelope and echoes x-request-id", async () => {
    const { app } = createApp();
    const res = await request(app).get("/api/v1/health").set("x-request-id", "test-req-1");
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.syntheticDemoData).toBe(true);
    expect(res.headers["x-request-id"]).toBe("test-req-1");
    expect(res.body.meta.requestId).toBe("test-req-1");
  });
  it("rejects bad password, serves /auth/me, enforces RBAC", async () => {
    const { app } = createApp();
    const bad = await request(app).post("/api/v1/auth/login").send({ email: "traveler@tripsphere.demo", password: "wrong" });
    expect(bad.status).toBe(401);
    const t = await traveler(app);
    const me = await request(app).get("/api/v1/auth/me").set(bearer(t.accessToken));
    expect(me.body.data).toMatchObject({ email: "traveler@tripsphere.demo", role: "TRAVELER" });
    const forbidden = await request(app).get("/api/v1/manager/dashboard").set(bearer(t.accessToken));
    expect(forbidden.status).toBe(403);
    const noAuth = await request(app).get("/api/v1/reservations/mine");
    expect(noAuth.status).toBe(401);
  });
  it("rotates refresh tokens and detects reuse (revokes family)", async () => {
    const { app } = createApp();
    const t = await traveler(app);
    const rotated = await request(app).post("/api/v1/auth/refresh").send({ refreshToken: t.refreshToken });
    expect(rotated.status).toBe(200);
    expect(rotated.body.data.refreshToken).not.toBe(t.refreshToken);
    const reuse = await request(app).post("/api/v1/auth/refresh").send({ refreshToken: t.refreshToken });
    expect(reuse.status).toBe(401);
    expect(reuse.body.error.code).toBe("TOKEN_REUSE_DETECTED");
    const familyRevoked = await request(app).post("/api/v1/auth/refresh").send({ refreshToken: rotated.body.data.refreshToken });
    expect(familyRevoked.status).toBe(401);
  });
  it("manager property-level authorization + support masking + ownership", async () => {
    const { app } = createApp();
    const m = await manager(app);
    const unassigned = await request(app).patch("/api/v1/manager/inventory").set(bearer(m.accessToken))
      .send({ propertyId: "prop-20", roomTypeId: "rt-prop-20-deluxe", date: future(30), available: 5 });
    expect(unassigned.status).toBe(403);
    const t = await traveler(app);
    const { reservation } = await holdAndReserve(app, t.accessToken, future(40), future(42), "prop-20");
    const managerView = await request(app).get(`/api/v1/reservations/${reservation.id}`).set(bearer(m.accessToken));
    expect(managerView.status).toBe(403); // not assigned property
    const s = await support(app);
    const supportView = await request(app).get(`/api/v1/reservations/${reservation.id}`).set(bearer(s.accessToken));
    expect(supportView.status).toBe(200);
    expect(supportView.body.data.guest.email).toContain("***");
    expect(supportView.body.data.guest.phone).toContain("***");
  });
});

describe("search and pricing", () => {
  it("search filters, sort and pagination", async () => {
    const { app } = createApp();
    const goa = await request(app).get("/api/v1/properties?destination=dest-goa&pageSize=50");
    expect(goa.status).toBe(200);
    expect(goa.body.meta.total).toBe(4);
    expect(goa.body.data.every((p: { destinationId: string }) => p.destinationId === "dest-goa")).toBe(true);
    const filtered = await request(app).get("/api/v1/properties?amenities=wifi&stars=5&minRating=4.5&sort=price_asc&pageSize=50");
    expect(filtered.body.data.every((p: { stars: number; rating: number; amenities: string[] }) =>
      p.stars >= 5 && p.rating >= 4.5 && p.amenities.includes("wifi"))).toBe(true);
    const prices = filtered.body.data.map((p: { minPrice: number }) => p.minPrice);
    expect([...prices].sort((a: number, b: number) => a - b)).toEqual(prices);
    const dests = await request(app).get("/api/v1/destinations?q=goa");
    expect(dests.body.data).toHaveLength(1);
    const all = await request(app).get("/api/v1/destinations");
    expect(all.body.data).toHaveLength(12);
  });
  it("quote pricing precision: extra guest, promo cap logic, GST, service fee (paise-exact)", async () => {
    const { app } = createApp();
    const m = await manager(app);
    const [checkIn, checkOut] = plainWeekdayPair();
    for (const date of [checkIn, addDays(checkIn, 1)]) {
      const patch = await request(app).patch("/api/v1/manager/inventory").set(bearer(m.accessToken))
        .send({ propertyId: "prop-01", roomTypeId: "rt-prop-01-premium", date, available: 10, rate: 10000 });
      expect(patch.status).toBe(200);
    }
    const res = await request(app).post("/api/v1/quotes")
      .send({ propertyId: "prop-01", roomTypeId: "rt-prop-01-premium", checkIn, checkOut, guests: 3, rooms: 1, promoCode: "TRIP10" });
    expect(res.status).toBe(200);
    const q = res.body.data.quote;
    // nightly (10000 + 1 extra guest*800) = 10800 x2 = 21600; TRIP10 -2160;
    // taxable 19440; GST 12% = 2332.80; service 5% = 972; total 22744.80
    expect(q.roomSubtotalPaise).toBe(2160000);
    expect(q.discountPaise).toBe(216000);
    expect(q.taxesPaise).toBe(233280);
    expect(q.serviceFeePaise).toBe(97200);
    expect(q.totalPaise).toBe(2274480);
    expect(q.total).toBe(22744.8);
    expect(q.nights).toHaveLength(2);
  });
});

describe("booking flow and consistency capstone", () => {
  it("hold -> reserve -> pay -> confirm; duplicate payment returns original", async () => {
    const { app } = createApp();
    const t = await traveler(app);
    const { reservation } = await holdAndReserve(app, t.accessToken, future(30), future(32));
    expect(reservation.status).toBe("PENDING_PAYMENT");
    const pay = await request(app).post("/api/v1/payments").set(bearer(t.accessToken))
      .send({ reservationId: reservation.id, method: "sandbox_card", simulate: "success" });
    expect(pay.status).toBe(201);
    expect(pay.body.data.reservation.status).toBe("CONFIRMED");
    const dup = await request(app).post("/api/v1/payments").set(bearer(t.accessToken))
      .send({ reservationId: reservation.id, method: "sandbox_card", simulate: "success" });
    expect(dup.status).toBe(200);
    expect(dup.body.data.duplicate).toBe(true);
    expect(dup.body.data.payment.id).toBe(pay.body.data.payment.id);
    const itinerary = await request(app).get("/api/v1/itinerary/mine").set(bearer(t.accessToken));
    expect(itinerary.body.data.some((r: { id: string }) => r.id === reservation.id)).toBe(true);
  });
  it("10 concurrent attempts for the last room: exactly capacity succeeds, never oversold", async () => {
    const { app, store } = createApp();
    const m = await manager(app);
    const checkIn = future(60), checkOut = future(62);
    for (const date of [checkIn, addDays(checkIn, 1)]) {
      await request(app).patch("/api/v1/manager/inventory").set(bearer(m.accessToken))
        .send({ propertyId: "prop-01", roomTypeId: "rt-prop-01-deluxe", date, available: 1 });
    }
    const t = await traveler(app);
    const results = await Promise.all(Array.from({ length: 10 }, (_, i) =>
      request(app).post("/api/v1/holds").set(bearer(t.accessToken)).set("Idempotency-Key", `race-${i}`)
        .send({ propertyId: "prop-01", roomTypeId: "rt-prop-01-deluxe", checkIn, checkOut, guests: 2, rooms: 1 })));
    expect(results.filter((r) => r.status === 201)).toHaveLength(1);
    expect(results.filter((r) => r.status === 409)).toHaveLength(9);
    const inv = await availability(app, "prop-01", checkIn, checkOut, "rt-prop-01-deluxe");
    expect(inv.minAvailable).toBe(0);
    for (const night of inv.nights) expect(night.held + night.booked).toBeLessThanOrEqual(night.total);
    expect([...store.holds.values()].filter((h) => h.status === "ACTIVE")).toHaveLength(1);
  });
  it("overlapping stays conflict; adjacent (half-open) stays do not; checkout night not occupied", async () => {
    const { app } = createApp();
    const m = await manager(app);
    const d = future(70);
    for (let i = 0; i < 4; i++) {
      await request(app).patch("/api/v1/manager/inventory").set(bearer(m.accessToken))
        .send({ propertyId: "prop-01", roomTypeId: "rt-prop-01-deluxe", date: addDays(d, i), available: 1 });
    }
    const t = await traveler(app);
    const hold = (checkIn: string, checkOut: string) => request(app).post("/api/v1/holds").set(bearer(t.accessToken))
      .send({ propertyId: "prop-01", roomTypeId: "rt-prop-01-deluxe", checkIn, checkOut, guests: 2, rooms: 1 });
    expect((await hold(d, addDays(d, 2))).status).toBe(201);
    expect((await hold(addDays(d, 1), addDays(d, 3))).status).toBe(409); // overlaps night d+1
    expect((await hold(addDays(d, 2), addDays(d, 4))).status).toBe(201); // adjacent, checkout night free
    const inv = await availability(app, "prop-01", d, addDays(d, 4), "rt-prop-01-deluxe");
    expect(inv.nights.map((n: { available: number }) => n.available)).toEqual([0, 0, 0, 0]);
  });
  it("expired hold releases inventory and expired-hold confirm is rejected", async () => {
    const { app, store } = createApp();
    const t = await traveler(app);
    const checkIn = future(45), checkOut = future(47);
    const before = await availability(app, "prop-02", checkIn, checkOut, "rt-prop-02-deluxe");
    const hold = await request(app).post("/api/v1/holds").set(bearer(t.accessToken))
      .send({ propertyId: "prop-02", roomTypeId: "rt-prop-02-deluxe", checkIn, checkOut, guests: 2, rooms: 1 });
    expect(hold.status).toBe(201);
    const during = await availability(app, "prop-02", checkIn, checkOut, "rt-prop-02-deluxe");
    expect(during.minAvailable).toBe(before.minAvailable - 1);
    store.holds.get(hold.body.data.id)!.expiresAt = new Date(Date.now() - 1000).toISOString();
    const after = await availability(app, "prop-02", checkIn, checkOut, "rt-prop-02-deluxe"); // lazy expiry on access
    expect(after.minAvailable).toBe(before.minAvailable);
    const confirm = await request(app).post("/api/v1/reservations").set(bearer(t.accessToken))
      .send({ holdId: hold.body.data.id, guest: { name: "Aarav Mehta", email: "traveler@tripsphere.demo", phone: "+91 98765 43210" } });
    expect(confirm.status).toBe(410);
    expect(confirm.body.error.code).toBe("HOLD_EXPIRED");
  });
  it("payment after expiry creates compensation refund and does not oversell/confirm", async () => {
    const { app, store } = createApp();
    const t = await traveler(app);
    const checkIn = future(50), checkOut = future(52);
    const before = await availability(app, "prop-02", checkIn, checkOut, "rt-prop-02-deluxe");
    const { reservation } = await holdAndReserve(app, t.accessToken, checkIn, checkOut);
    store.reservations.get(reservation.id)!.paymentDeadline = new Date(Date.now() - 1000).toISOString();
    const pay = await request(app).post("/api/v1/payments").set(bearer(t.accessToken))
      .send({ reservationId: reservation.id, method: "sandbox_card", simulate: "success" });
    expect(pay.status).toBe(201);
    expect(pay.body.data.reservation.status).toBe("EXPIRED");
    expect(pay.body.data.compensationRefund).not.toBeNull();
    expect(pay.body.data.compensationRefund.reason).toBe("compensation_late_payment");
    const after = await availability(app, "prop-02", checkIn, checkOut, "rt-prop-02-deluxe");
    expect(after.minAvailable).toBe(before.minAvailable);
  });
  it("payment failure leaves reservation unconfirmed; retry succeeds", async () => {
    const { app } = createApp();
    const t = await traveler(app);
    const { reservation } = await holdAndReserve(app, t.accessToken, future(35), future(37));
    const fail = await request(app).post("/api/v1/payments").set(bearer(t.accessToken))
      .send({ reservationId: reservation.id, method: "sandbox_card", simulate: "failure" });
    expect(fail.body.data.payment.status).toBe("FAILED");
    expect(fail.body.data.reservation.status).toBe("PAYMENT_FAILED");
    const retry = await request(app).post("/api/v1/payments").set(bearer(t.accessToken))
      .send({ reservationId: reservation.id, method: "sandbox_card", simulate: "success" });
    expect(retry.body.data.reservation.status).toBe("CONFIRMED");
  });
  it("webhook HMAC verify + eventId dedup; bad signature rejected", async () => {
    const { app, store } = createApp();
    const t = await traveler(app);
    const { reservation } = await holdAndReserve(app, t.accessToken, future(55), future(57));
    const payload = {
      providerRef: "sandbox_webhook_1", eventId: "evt-1", status: "success",
      amount: reservation.total, currency: "INR", reservationId: reservation.id,
    };
    const raw = JSON.stringify(payload);
    const sig = crypto.createHmac("sha256", "sandbox-webhook-secret").update(raw).digest("hex");
    const bad = await request(app).post("/api/v1/payments/webhook")
      .set("Content-Type", "application/json").set("x-sandbox-signature", "deadbeef").send(raw);
    expect(bad.status).toBe(401);
    const first = await request(app).post("/api/v1/payments/webhook")
      .set("Content-Type", "application/json").set("x-sandbox-signature", sig).send(raw);
    expect(first.status).toBe(200);
    expect(first.body.data.reservation.status).toBe("CONFIRMED");
    const replay = await request(app).post("/api/v1/payments/webhook")
      .set("Content-Type", "application/json").set("x-sandbox-signature", sig).send(raw);
    expect(replay.body.data.deduped).toBe(true);
    const succeeded = [...store.payments.values()].filter((p) => p.reservationId === reservation.id && p.status === "SUCCEEDED");
    expect(succeeded).toHaveLength(1);
  });
  it("cancel restores inventory, refunds, and replays idempotently", async () => {
    const { app } = createApp();
    const t = await traveler(app);
    const checkIn = future(30), checkOut = future(32); // >7 days: free cancellation
    const before = await availability(app, "prop-02", checkIn, checkOut, "rt-prop-02-deluxe");
    const { reservation } = await holdAndReserve(app, t.accessToken, checkIn, checkOut);
    await request(app).post("/api/v1/payments").set(bearer(t.accessToken))
      .send({ reservationId: reservation.id, method: "sandbox_card", simulate: "success" });
    const cancel = await request(app).post(`/api/v1/reservations/${reservation.id}/cancel`)
      .set(bearer(t.accessToken)).set("Idempotency-Key", "cancel-1").send({});
    expect(cancel.status).toBe(200);
    expect(cancel.body.data.cancellation.feePercent).toBe(0);
    expect(cancel.body.data.refund.amountPaise).toBe(reservation.totalPaise);
    const after = await availability(app, "prop-02", checkIn, checkOut, "rt-prop-02-deluxe");
    expect(after.minAvailable).toBe(before.minAvailable);
    const replay = await request(app).post(`/api/v1/reservations/${reservation.id}/cancel`)
      .set(bearer(t.accessToken)).set("Idempotency-Key", "cancel-1").send({});
    expect(replay.body.data.cancellation.id).toBe(cancel.body.data.cancellation.id);
    const s = await support(app);
    const refundReplay = await request(app).post("/api/v1/refunds").set(bearer(s.accessToken))
      .send({ reservationId: reservation.id });
    expect(refundReplay.body.data.duplicate).toBe(true);
    expect(refundReplay.body.data.refund.id).toBe(cancel.body.data.refund.id);
  });
  it("idempotency-key replay for holds; conflicting body rejected", async () => {
    const { app, store } = createApp();
    const t = await traveler(app);
    const body = { propertyId: "prop-03", roomTypeId: "rt-prop-03-deluxe", checkIn: future(80), checkOut: future(82), guests: 2, rooms: 1 };
    const first = await request(app).post("/api/v1/holds").set(bearer(t.accessToken)).set("Idempotency-Key", "hold-key-1").send(body);
    const replay = await request(app).post("/api/v1/holds").set(bearer(t.accessToken)).set("Idempotency-Key", "hold-key-1").send(body);
    expect(first.status).toBe(201);
    expect(replay.body.data.id).toBe(first.body.data.id);
    expect([...store.holds.values()]).toHaveLength(1);
    const conflict = await request(app).post("/api/v1/holds").set(bearer(t.accessToken)).set("Idempotency-Key", "hold-key-1")
      .send({ ...body, rooms: 2 });
    expect(conflict.status).toBe(409);
    expect(conflict.body.error.code).toBe("IDEMPOTENCY_CONFLICT");
  });
  it("state machine rejects invalid transitions (check-out before check-in)", async () => {
    const { app } = createApp();
    const t = await traveler(app);
    const { reservation } = await holdAndReserve(app, t.accessToken, future(25), future(27), "prop-01");
    const m = await manager(app);
    const earlyCheckout = await request(app).post(`/api/v1/manager/bookings/${reservation.id}/check-out`).set(bearer(m.accessToken)).send({});
    expect(earlyCheckout.status).toBe(409);
    await request(app).post("/api/v1/payments").set(bearer(t.accessToken))
      .send({ reservationId: reservation.id, method: "sandbox_card", simulate: "success" });
    const checkIn = await request(app).post(`/api/v1/manager/bookings/${reservation.id}/check-in`).set(bearer(m.accessToken)).send({});
    expect(checkIn.body.data.status).toBe("CHECKED_IN");
    const checkOut = await request(app).post(`/api/v1/manager/bookings/${reservation.id}/check-out`).set(bearer(m.accessToken)).send({});
    expect(checkOut.body.data.status).toBe("CHECKED_OUT");
    const again = await request(app).post(`/api/v1/manager/bookings/${reservation.id}/check-out`).set(bearer(m.accessToken)).send({});
    expect(again.status).toBe(409);
  });
  it("admin/support/manager surface endpoints respond", async () => {
    const { app } = createApp();
    const a = await admin(app);
    for (const path of ["/admin/metrics", "/admin/users", "/admin/properties", "/admin/audit", "/admin/jobs", "/admin/integrations"]) {
      const res = await request(app).get(`/api/v1${path}`).set(bearer(a.accessToken));
      expect(res.status, path).toBe(200);
    }
    const s = await support(app);
    const cases = await request(app).get("/api/v1/support/cases").set(bearer(s.accessToken));
    expect(cases.body.data.length).toBeGreaterThan(0);
    const created = await request(app).post("/api/v1/support/cases").set(bearer(s.accessToken))
      .send({ subject: "Test case", description: "demo", priority: "HIGH" });
    expect(created.status).toBe(201);
    const patched = await request(app).patch(`/api/v1/support/cases/${created.body.data.id}`)
      .set(bearer(s.accessToken)).send({ status: "RESOLVED" });
    expect(patched.body.data.status).toBe("RESOLVED");
    const m = await manager(app);
    const dash = await request(app).get("/api/v1/manager/dashboard").set(bearer(m.accessToken));
    expect(dash.body.data.propertyIds).toHaveLength(8);
  });
});
