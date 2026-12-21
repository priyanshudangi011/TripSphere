import crypto from "crypto";
import {
  Role, HoldStatus, ReservationStatus, PaymentStatus, RefundStatus, Quote,
  addDays, todayUTC, nightsBetween,
} from "@tripsphere/shared";

export interface User { id: string; email: string; name: string; role: Role; passwordHash: string; assignedPropertyIds: string[]; createdAt: string; }
export interface Session { id: string; userId: string; familyId: string; refreshHash: string; expiresAt: number; usedAt: number | null; revokedAt: number | null; createdAt: string; }
export interface Destination { id: string; name: string; state: string; country: string; description: string; image: string; }
export interface RoomType { id: string; propertyId: string; name: string; kind: "deluxe" | "premium" | "suite"; maxGuests: number; bedType: string; sizeSqm: number; baseRatePaise: number; totalRooms: number; amenities: string[]; }
export interface Property {
  id: string; destinationId: string; name: string; type: string; stars: number; rating: number; reviewCount: number;
  address: string; description: string; amenities: string[]; images: string[]; freeCancellation: boolean;
  approvalStatus: "APPROVED" | "PENDING" | "REJECTED"; currency: "INR"; synthetic: true;
}
export interface InventoryNight { propertyId: string; roomTypeId: string; date: string; total: number; held: number; booked: number; ratePaise: number; }
export interface Hold {
  id: string; userId: string; propertyId: string; roomTypeId: string; checkIn: string; checkOut: string;
  guests: number; rooms: number; status: HoldStatus; expiresAt: string; quote: Quote; createdAt: string;
}
export interface Reservation {
  id: string; reference: string; userId: string; holdId: string | null; propertyId: string; roomTypeId: string;
  checkIn: string; checkOut: string; guests: number; rooms: number; status: ReservationStatus;
  guest: { name: string; email: string; phone: string }; quote: Quote; paymentDeadline: string | null;
  cancellation: Cancellation | null; createdAt: string; updatedAt: string; synthetic: true;
}
export interface Cancellation { id: string; reservationId: string; feePercent: number; feePaise: number; refundPaise: number; cancelledAt: string; cancelledBy: string; }
export interface Payment {
  id: string; reservationId: string; providerRef: string; method: string; status: PaymentStatus;
  amountPaise: number; currency: "INR"; createdAt: string; updatedAt: string;
}
export interface Refund {
  id: string; reservationId: string; paymentId: string | null; amountPaise: number; currency: "INR";
  status: RefundStatus; reason: string; createdAt: string;
}
export interface SupportCase { id: string; reservationId: string | null; subject: string; description: string; priority: string; status: string; assigneeId: string | null; createdAt: string; updatedAt: string; }
export interface Notification { id: string; userId: string; title: string; body: string; read: boolean; sourceEventId: string | null; createdAt: string; }
export interface SandboxEmail { id: string; to: string; subject: string; text: string; sourceEventId: string; createdAt: string; }
export interface AuditEntry { id: string; actorId: string | null; action: string; entity: string; entityId: string; metadata: Record<string, unknown>; createdAt: string; }
export interface OutboxEvent { id: string; type: string; payload: Record<string, unknown>; status: "PENDING" | "PROCESSED" | "FAILED"; attempts: number; nextAttemptAt: number; lastError: string | null; createdAt: string; processedAt: string | null; }
export interface RatePlan { id: string; propertyId: string; name: string; multiplier: number; refundable: boolean; createdAt: string; }
export interface WebhookEvent { eventId: string; providerRef: string; status: string; processedAt: string; result: Record<string, unknown>; }
export interface IdempotencyRecord { fingerprint: string; status: number; body: unknown; createdAt: number; }

export interface Store {
  mode: "demo-data" | "postgres";
  users: Map<string, User>; usersByEmail: Map<string, User>;
  sessions: Map<string, Session>; // by refreshHash
  destinations: Destination[]; properties: Property[]; roomTypes: Map<string, RoomType>;
  inventory: Map<string, InventoryNight>;
  holds: Map<string, Hold>; reservations: Map<string, Reservation>;
  payments: Map<string, Payment>; refunds: Map<string, Refund>;
  supportCases: Map<string, SupportCase>; notifications: Notification[]; sandboxEmail: SandboxEmail[];
  audit: AuditEntry[]; outbox: OutboxEvent[]; ratePlans: RatePlan[];
  webhookEvents: Map<string, WebhookEvent>;
  idempotency: Map<string, IdempotencyRecord>;
  wishlists: Map<string, Set<string>>;
  revokedTokens: Map<string, number>;
  jobExecutions: { id: string; name: string; status: string; detail: string; createdAt: string }[];
}

export const invKey = (roomTypeId: string, date: string) => `${roomTypeId}|${date}`;
export const uid = (prefix: string) => `${prefix}_${crypto.randomUUID().replace(/-/g, "").slice(0, 20)}`;
export const nowIso = () => new Date().toISOString();

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(password, salt, 64).toString("hex");
  return `scrypt:${salt}:${hash}`;
}
export function verifyPassword(password: string, stored: string): boolean {
  const [, salt, hash] = stored.split(":");
  if (!salt || !hash) return false;
  const candidate = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(hash, "hex");
  return candidate.length === expected.length && crypto.timingSafeEqual(candidate, expected);
}
export const sha256 = (s: string) => crypto.createHash("sha256").update(s).digest("hex");

// Deterministic PRNG so seed data is stable across restarts.
function mulberry32(seed: number) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const IMAGES = [
  "https://images.unsplash.com/photo-1566073771259-6a8506099945?w=1200&q=80",
  "https://images.unsplash.com/photo-1582719508461-905c673771fd?w=1200&q=80",
  "https://images.unsplash.com/photo-1571896349842-33c89424de2d?w=1200&q=80",
  "https://images.unsplash.com/photo-1520250497591-112f2f40a3f4?w=1200&q=80",
  "https://images.unsplash.com/photo-1542314831-068cd1dbfeeb?w=1200&q=80",
  "https://images.unsplash.com/photo-1445019980597-93fa8acb246c?w=1200&q=80",
  "https://images.unsplash.com/photo-1571003123894-1f0594d2b5d9?w=1200&q=80",
  "https://images.unsplash.com/photo-1568084680786-a84f91d1153c?w=1200&q=80",
  "https://images.unsplash.com/photo-1551882547-ff40c63fe5fa?w=1200&q=80",
  "https://images.unsplash.com/photo-1517840901100-8179e982acb7?w=1200&q=80",
  "https://images.unsplash.com/photo-1590490360182-c33d57733427?w=1200&q=80",
  "https://images.unsplash.com/photo-1611892440504-42a792e24d32?w=1200&q=80",
];
const DEST_DEFS: [string, string, string][] = [
  ["dest-goa", "Goa", "Goa"], ["dest-jaipur", "Jaipur", "Rajasthan"], ["dest-udaipur", "Udaipur", "Rajasthan"],
  ["dest-manali", "Manali", "Himachal Pradesh"], ["dest-kerala", "Kochi (Kerala)", "Kerala"],
  ["dest-mumbai", "Mumbai", "Maharashtra"], ["dest-delhi", "New Delhi", "Delhi"],
  ["dest-bengaluru", "Bengaluru", "Karnataka"], ["dest-varanasi", "Varanasi", "Uttar Pradesh"],
  ["dest-rishikesh", "Rishikesh", "Uttarakhand"], ["dest-pondicherry", "Pondicherry", "Puducherry"],
  ["dest-andaman", "Port Blair (Andaman)", "Andaman & Nicobar"],
];
const NAME_A = ["Azure", "Palm", "Lotus", "Heritage", "Sunrise", "Riverbend", "Coral", "Monsoon", "Ivory", "Saffron", "Willow", "Harbour"];
const NAME_B = ["Palms Resort", "Grand Hotel", "Lakeview Suites", "Heritage Haveli", "Beach Retreat", "City Residency", "Garden Villas", "Cliff House", "Courtyard Hotel", "Bay Resort"];
const TYPES = ["Hotel", "Resort", "Homestay", "Villa", "Boutique Hotel"];
const AMENITIES = ["wifi", "pool", "breakfast", "parking", "spa", "gym", "restaurant", "beach_access", "pet_friendly", "air_conditioning", "room_service", "bar"];

export function createStore(password = "Demo@1234"): Store {
  const rnd = mulberry32(20261220);
  const store: Store = {
    mode: "demo-data",
    users: new Map(), usersByEmail: new Map(), sessions: new Map(),
    destinations: [], properties: [], roomTypes: new Map(), inventory: new Map(),
    holds: new Map(), reservations: new Map(), payments: new Map(), refunds: new Map(),
    supportCases: new Map(), notifications: [], sandboxEmail: [], audit: [], outbox: [], ratePlans: [],
    webhookEvents: new Map(), idempotency: new Map(), wishlists: new Map(), revokedTokens: new Map(), jobExecutions: [],
  };

  const demoUsers: [string, string, Role, string[]][] = [
    ["traveler@tripsphere.demo", "Aarav Mehta", "TRAVELER", []],
    ["manager@tripsphere.demo", "Meera Kapoor", "PROPERTY_MANAGER",
      ["prop-01", "prop-02", "prop-03", "prop-04", "prop-05", "prop-06", "prop-07", "prop-08"]],
    ["support@tripsphere.demo", "Rohan Shah", "SUPPORT_AGENT", []],
    ["admin@tripsphere.demo", "Priya Nair", "PLATFORM_ADMIN", []],
  ];
  demoUsers.forEach(([email, name, role, assigned], i) => {
    const u: User = {
      id: `user-${i + 1}`, email, name, role,
      passwordHash: hashPassword(password), assignedPropertyIds: assigned, createdAt: nowIso(),
    };
    store.users.set(u.id, u); store.usersByEmail.set(email, u);
  });

  store.destinations = DEST_DEFS.map(([id, name, state], i) => ({
    id, name, state, country: "India",
    description: `Synthetic demo destination: ${name}, ${state}.`,
    image: IMAGES[i % IMAGES.length],
  }));

  for (let i = 1; i <= 40; i++) {
    const dest = store.destinations[(i - 1) % 12];
    const id = `prop-${String(i).padStart(2, "0")}`;
    const amenities = AMENITIES.filter(() => rnd() > 0.45);
    if (!amenities.includes("wifi")) amenities.push("wifi");
    const prop: Property = {
      id, destinationId: dest.id,
      name: `${NAME_A[Math.floor(rnd() * NAME_A.length)]} ${NAME_B[Math.floor(rnd() * NAME_B.length)]} ${dest.name.split(" ")[0]}`,
      type: TYPES[Math.floor(rnd() * TYPES.length)],
      stars: 3 + Math.floor(rnd() * 3),
      rating: Math.round((3.8 + rnd() * 1.1) * 10) / 10,
      reviewCount: 40 + Math.floor(rnd() * 900),
      address: `${10 + i} Demo Road, ${dest.name}, ${dest.state} (synthetic)`,
      description: `Synthetic demo property in ${dest.name}. Not a real listing.`,
      amenities, images: [IMAGES[i % IMAGES.length], IMAGES[(i + 3) % IMAGES.length], IMAGES[(i + 6) % IMAGES.length]],
      freeCancellation: rnd() > 0.35,
      approvalStatus: i === 40 ? "PENDING" : "APPROVED",
      currency: "INR", synthetic: true,
    };
    store.properties.push(prop);
    const base = 1800 + Math.floor(rnd() * 90) * 100; // ₹1,800–₹10,700 deluxe base
    const kinds: [RoomType["kind"], string, number, number, number][] = [
      ["deluxe", "Deluxe Room", 2, 28, base],
      ["premium", "Premium Room", 3, 38, Math.round(base * 1.45)],
      ["suite", "Suite", 4, 62, Math.round(base * 2.3)],
    ];
    const roomKinds = i % 4 === 0 ? kinds.slice(0, 2) : kinds; // >=2 each
    for (const [kind, name, maxGuests, sizeSqm, rate] of roomKinds) {
      const rt: RoomType = {
        id: `rt-${id}-${kind}`, propertyId: id, name, kind, maxGuests,
        bedType: kind === "suite" ? "King + sofa bed" : "Queen", sizeSqm,
        baseRatePaise: rate * 100, totalRooms: kind === "suite" ? 3 : kind === "premium" ? 6 : 10,
        amenities: ["wifi", "air_conditioning", "tv"],
      };
      store.roomTypes.set(rt.id, rt);
    }
  }

  // Per-night inventory: past 30 days (history) + next 120 days.
  const start = addDays(todayUTC(), -30);
  for (const rt of store.roomTypes.values()) {
    for (let d = 0; d < 150; d++) {
      const date = addDays(start, d);
      store.inventory.set(invKey(rt.id, date), {
        propertyId: rt.propertyId, roomTypeId: rt.id, date,
        total: rt.totalRooms, held: 0, booked: 0, ratePaise: rt.baseRatePaise,
      });
    }
  }

  // Historical + upcoming synthetic reservations (booked counts kept consistent).
  const traveler = store.usersByEmail.get("traveler@tripsphere.demo")!;
  const statuses: ReservationStatus[] = ["CHECKED_OUT", "CHECKED_OUT", "CONFIRMED", "CONFIRMED", "CANCELLED", "CHECKED_IN"];
  for (let i = 0; i < 30; i++) {
    const prop = store.properties[i % 40];
    const rt = [...store.roomTypes.values()].find((r) => r.propertyId === prop.id && r.kind === "deluxe")!;
    const offset = i < 12 ? -(20 - i) : i - 5; // mix of past & future
    const checkIn = addDays(todayUTC(), offset);
    const checkOut = addDays(checkIn, 2);
    const status = statuses[i % statuses.length];
    const quote = fakeQuote(rt.baseRatePaise, checkIn, checkOut);
    const res: Reservation = {
      id: `res-seed-${i + 1}`, reference: `TS${String(100000 + i)}`,
      userId: i % 3 === 0 ? traveler.id : `guest-seed-${i}`,
      holdId: null, propertyId: prop.id, roomTypeId: rt.id, checkIn, checkOut,
      guests: 2, rooms: 1, status,
      guest: { name: i % 3 === 0 ? traveler.name : `Demo Guest ${i + 1}`, email: i % 3 === 0 ? traveler.email : `guest${i + 1}@example.invalid`, phone: `+91 90000 000${String(i).padStart(2, "0")}` },
      quote, paymentDeadline: null, cancellation: null,
      createdAt: nowIso(), updatedAt: nowIso(), synthetic: true,
    };
    store.reservations.set(res.id, res);
    if (["CONFIRMED", "CHECKED_IN", "CHECKED_OUT"].includes(status)) {
      for (const night of nightsBetween(checkIn, checkOut)) {
        const inv = store.inventory.get(invKey(rt.id, night));
        if (inv && inv.booked < inv.total) inv.booked += 1;
      }
      const pay: Payment = {
        id: `pay-seed-${i + 1}`, reservationId: res.id, providerRef: `sandbox_seed_${i + 1}`,
        method: "sandbox_card", status: "SUCCEEDED", amountPaise: quote.totalPaise,
        currency: "INR", createdAt: nowIso(), updatedAt: nowIso(),
      };
      store.payments.set(pay.id, pay);
    }
  }

  for (let i = 1; i <= 5; i++) {
    const c: SupportCase = {
      id: `case-seed-${i}`, reservationId: `res-seed-${i}`, subject: `Demo support case ${i}`,
      description: "Synthetic seeded case.", priority: ["LOW", "MEDIUM", "HIGH"][i % 3],
      status: i % 2 ? "OPEN" : "IN_PROGRESS", assigneeId: null, createdAt: nowIso(), updatedAt: nowIso(),
    };
    store.supportCases.set(c.id, c);
  }
  store.notifications.push(
    { id: uid("ntf"), userId: traveler.id, title: "Welcome to TripSphere (demo)", body: "Synthetic demo data only.", read: false, sourceEventId: null, createdAt: nowIso() },
  );
  store.ratePlans.push(
    { id: "rp-standard", propertyId: "prop-01", name: "Standard refundable", multiplier: 1, refundable: true, createdAt: nowIso() },
    { id: "rp-saver", propertyId: "prop-01", name: "Saver non-refundable", multiplier: 0.9, refundable: false, createdAt: nowIso() },
  );
  pushAudit(store, null, "SEED", "store", "demo", { synthetic: true, properties: 40, destinations: 12 });
  return store;
}

function fakeQuote(basePaise: number, checkIn: string, checkOut: string): Quote {
  const nights = nightsBetween(checkIn, checkOut).map((date) => ({
    date, basePaise, adjustedPaise: basePaise, weekend: false, seasonalMultiplier: 1,
    occupancySurcharge: false, extraGuestPaise: 0, lineTotalPaise: basePaise,
  }));
  const roomSubtotalPaise = basePaise * nights.length;
  const taxesPaise = Math.round(roomSubtotalPaise * 0.12);
  const serviceFeePaise = Math.round(roomSubtotalPaise * 0.05);
  const totalPaise = roomSubtotalPaise + taxesPaise + serviceFeePaise;
  const r = (p: number) => Math.round(p) / 100;
  return {
    currency: "INR", nights, nightCount: nights.length, rooms: 1, guests: 2,
    roomSubtotalPaise, discountPaise: 0, promoCode: null, taxesPaise, serviceFeePaise, totalPaise,
    roomSubtotal: r(roomSubtotalPaise), discount: 0, taxes: r(taxesPaise), serviceFee: r(serviceFeePaise), total: r(totalPaise),
  };
}

export function pushAudit(store: Store, actorId: string | null, action: string, entity: string, entityId: string, metadata: Record<string, unknown> = {}): void {
  store.audit.push({ id: uid("aud"), actorId, action, entity, entityId, metadata, createdAt: nowIso() });
}
export function enqueueOutbox(store: Store, type: string, payload: Record<string, unknown>): OutboxEvent {
  const ev: OutboxEvent = {
    id: uid("evt"), type, payload, status: "PENDING", attempts: 0,
    nextAttemptAt: Date.now(), lastError: null, createdAt: nowIso(), processedAt: null,
  };
  store.outbox.push(ev);
  return ev;
}

/**
 * Keyed async mutex. Keys are acquired in deterministic sorted order, which
 * prevents deadlocks between multi-night allocations. Inventory keys are
 * `${roomTypeId}|${date}` so contention is per room-type per night.
 */
export class KeyedMutex {
  private tails = new Map<string, Promise<void>>();
  async run<T>(keys: string[], fn: () => Promise<T> | T): Promise<T> {
    const sorted = [...new Set(keys)].sort();
    const releases: (() => void)[] = [];
    try {
      for (const key of sorted) {
        const prev = this.tails.get(key) ?? Promise.resolve();
        let release!: () => void;
        const current = new Promise<void>((resolve) => { release = resolve; });
        this.tails.set(key, prev.then(() => current));
        await prev;
        releases.push(release);
      }
      return await fn();
    } finally {
      for (const release of releases.reverse()) release();
    }
  }
}
export const inventoryLockKeys = (roomTypeId: string, nights: string[]) =>
  nights.map((n) => `inv:${roomTypeId}|${n}`).sort();

/** Lazy expiry: runs on every request access, so holds release even with no worker. */
export function expireStale(store: Store, now = Date.now()): { holdsExpired: number; reservationsExpired: number } {
  for (const [jti, expiry] of store.revokedTokens) {
    if (expiry <= now) store.revokedTokens.delete(jti);
  }
  let holdsExpired = 0, reservationsExpired = 0;
  for (const hold of store.holds.values()) {
    if (hold.status === "ACTIVE" && Date.parse(hold.expiresAt) <= now) {
      hold.status = "EXPIRED"; holdsExpired++;
      for (const night of nightsBetween(hold.checkIn, hold.checkOut)) {
        const inv = store.inventory.get(invKey(hold.roomTypeId, night));
        if (inv) inv.held = Math.max(0, inv.held - hold.rooms);
      }
      pushAudit(store, null, "HOLD_EXPIRED", "hold", hold.id);
    }
  }
  for (const res of store.reservations.values()) {
    if ((res.status === "PENDING_PAYMENT" || res.status === "PAYMENT_FAILED")
      && res.paymentDeadline && Date.parse(res.paymentDeadline) <= now) {
      res.status = "EXPIRED"; res.updatedAt = nowIso(); reservationsExpired++;
      for (const night of nightsBetween(res.checkIn, res.checkOut)) {
        const inv = store.inventory.get(invKey(res.roomTypeId, night));
        if (inv) inv.booked = Math.max(0, inv.booked - res.rooms);
      }
      pushAudit(store, null, "RESERVATION_EXPIRED", "reservation", res.id);
    }
  }
  return { holdsExpired, reservationsExpired };
}

/** Idempotent outbox handlers with bounded retries + exponential backoff. */
export async function processOutboxOnce(store: Store, now = Date.now()): Promise<{ processed: number; failed: number }> {
  let processed = 0, failed = 0;
  for (const ev of store.outbox) {
    if (ev.status !== "PENDING" || ev.nextAttemptAt > now) continue;
    try {
      handleOutboxEvent(store, ev);
      ev.status = "PROCESSED"; ev.processedAt = nowIso(); processed++;
      store.jobExecutions.push({ id: uid("job"), name: ev.type, status: "SUCCEEDED", detail: ev.id, createdAt: nowIso() });
    } catch (err) {
      ev.attempts++; ev.lastError = err instanceof Error ? err.message : String(err); failed++;
      if (ev.attempts >= 3) ev.status = "FAILED";
      else ev.nextAttemptAt = now + Math.min(30000, 1000 * 2 ** ev.attempts);
      store.jobExecutions.push({ id: uid("job"), name: ev.type, status: "FAILED", detail: ev.lastError, createdAt: nowIso() });
    }
  }
  return { processed, failed };
}
function handleOutboxEvent(store: Store, ev: OutboxEvent): void {
  // Idempotent: a notification for this event id is created at most once.
  if (store.notifications.some((n) => n.sourceEventId === ev.id)) return;
  const userId = String(ev.payload.userId ?? "");
  if (!userId) return;
  const titles: Record<string, string> = {
    "reservation.confirmed": "Reservation confirmed",
    "reservation.cancelled": "Reservation cancelled",
    "payment.succeeded": "Payment received",
    "refund.succeeded": "Refund processed",
  };
  const title = titles[ev.type] ?? ev.type;
  const body = `Event ${ev.type} for ${String(ev.payload.reservationId ?? "")} (synthetic demo).`;
  const createdAt = nowIso();
  store.notifications.push({ id: uid("ntf"), userId, title, body, read: false, sourceEventId: ev.id, createdAt });
  const user = store.users.get(userId);
  if (user && titles[ev.type]) {
    // An inspection inbox for evaluator messages. No external delivery.
    store.sandboxEmail.push({ id: uid("email"), to: user.email, subject: title, text: body, sourceEventId: ev.id, createdAt });
  }
}
