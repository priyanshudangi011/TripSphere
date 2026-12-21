import crypto from "crypto";
import type { PostgresStore } from "./postgres";
import express, { NextFunction, Request, Response } from "express";
import { z } from "zod";
import {
  Role, computeQuote, cancellationCalc, nightsBetween, addDays, todayUTC, localDate, paiseToRupees,
  assertTransition, RESERVATION_TRANSITIONS, PAYMENT_TRANSITIONS, REFUND_TRANSITIONS, HOLD_TRANSITIONS,
  InvalidTransitionError, loginSchema, refreshSchema, quoteSchema, holdSchema, reservationSchema,
  paymentSchema, webhookSchema, inventoryPatchSchema, supportCaseSchema,
} from "@tripsphere/shared";
import {
  Store, User, Reservation, Payment, Refund, createStore, verifyPassword, sha256, uid, nowIso,
  invKey, KeyedMutex, inventoryLockKeys, expireStale, pushAudit, enqueueOutbox, processOutboxOnce,
} from "./store";
import { rankProperties, requestQuote, ServiceError } from "./services";

const propertyToday = () => localDate("Asia/Kolkata");
export interface AppOptions {
  holdTtlSeconds?: number; jwtSecret?: string; webhookSecret?: string; store?: Store; database?: PostgresStore;
}
export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string) { super(message); }
}
const err = (status: number, code: string, msg: string) => new ApiError(status, code, msg);

// ---------- JWT (HS256 via crypto HMAC, 15m access tokens) ----------
function b64url(buf: Buffer | string) {
  return Buffer.from(buf).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function signJwt(payload: Record<string, unknown>, secret: string, ttlSeconds = 900): string {
  const header = b64url(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const now = Math.floor(Date.now() / 1000);
  const body = b64url(JSON.stringify({ ...payload, iat: now, exp: now + ttlSeconds, jti: crypto.randomUUID() }));
  const sig = b64url(crypto.createHmac("sha256", secret).update(`${header}.${body}`).digest());
  return `${header}.${body}.${sig}`;
}
function verifyJwt(token: string, secret: string): Record<string, unknown> {
  const parts = token.split(".");
  if (parts.length !== 3) throw err(401, "UNAUTHORIZED", "Invalid access token");
  const expected = b64url(crypto.createHmac("sha256", secret).update(`${parts[0]}.${parts[1]}`).digest());
  const a = Buffer.from(expected), b = Buffer.from(parts[2]);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) throw err(401, "UNAUTHORIZED", "Invalid access token");
  let payload: Record<string, unknown>;
  try { payload = JSON.parse(Buffer.from(parts[1].replace(/-/g, "+").replace(/_/g, "/"), "base64").toString()); }
  catch { throw err(401, "UNAUTHORIZED", "Invalid access token"); }
  if (typeof payload.exp !== "number" || payload.exp * 1000 <= Date.now()) throw err(401, "TOKEN_EXPIRED", "Access token expired");
  return payload;
}

type AuthedRequest = Request & { user?: User; requestId?: string; rawBody?: string };
const wrap = (fn: (req: AuthedRequest, res: Response) => Promise<unknown>) =>
  (req: Request, res: Response, next: NextFunction) => { fn(req as AuthedRequest, res).catch(next); };

export function createApp(options: AppOptions = {}) {
  const store = options.database?.store ?? options.store ?? createStore();
  const pricingUrl = process.env.PRICING_SERVICE_URL ?? process.env.PRICING_URL;
  const searchUrl = process.env.SEARCH_SERVICE_URL ?? process.env.SEARCH_URL;
  const holdTtl = options.holdTtlSeconds ?? Number(process.env.HOLD_TTL_SECONDS ?? 600);
  const jwtSecret = options.jwtSecret ?? process.env.JWT_SECRET ?? "dev-only-jwt-secret-change-me";
  const webhookSecret = options.webhookSecret ?? process.env.WEBHOOK_SECRET ?? "sandbox-webhook-secret";
  const mutex = new KeyedMutex();
  const rateBuckets = new Map<string, { count: number; resetAt: number }>();
  const corsOrigins = new Set((process.env.CORS_ORIGINS ?? "http://localhost:3100,http://127.0.0.1:3100").split(",").map((s) => s.trim()));

  const app = express();
  app.disable("x-powered-by");
  app.use((req: AuthedRequest, res, next) => {
    req.requestId = (req.header("x-request-id") || crypto.randomUUID()).slice(0, 128);
    res.setHeader("x-request-id", req.requestId);
    res.setHeader("x-content-type-options", "nosniff");
    res.setHeader("x-frame-options", "DENY");
    const origin = req.header("origin");
    if (origin && corsOrigins.has(origin)) {
      res.setHeader("access-control-allow-origin", origin);
      res.setHeader("access-control-allow-headers", "content-type,authorization,idempotency-key,x-request-id,x-sandbox-signature");
      res.setHeader("access-control-allow-methods", "GET,POST,PATCH,DELETE,OPTIONS");
      res.setHeader("vary", "Origin");
    }
    if (req.method === "OPTIONS") { res.status(204).end(); return; }
    // Simple in-memory rate limiting (per IP + route group).
    const isLogin = req.path.endsWith("/auth/login");
    const limit = isLogin ? 100 : 2000;
    const key = `${req.ip}|${isLogin ? "login" : "api"}`;
    const now = Date.now();
    const bucket = rateBuckets.get(key);
    if (!bucket || bucket.resetAt <= now) rateBuckets.set(key, { count: 1, resetAt: now + 60000 });
    else if (++bucket.count > limit) {
      res.status(429).json({ success: false, error: { code: "RATE_LIMITED", message: "Too many requests" }, meta: { requestId: req.requestId } });
      return;
    }
    next();
  });
  app.use(express.json({
    limit: "100kb",
    verify: (req, _res, buf) => { (req as AuthedRequest).rawBody = buf.toString("utf8"); },
  }));
  if (options.database) app.use(options.database.middleware.bind(options.database));
  else app.use((_req, _res, next) => { expireStale(store); next(); });

  const ok = (req: AuthedRequest, res: Response, status: number, data: unknown, meta: Record<string, unknown> = {}) =>
    res.status(status).json({ success: true, data, meta: { requestId: req.requestId, ...meta } });
  const parse = <T>(schema: z.ZodType<T>, body: unknown): T => {
    const r = schema.safeParse(body);
    if (!r.success) throw err(400, "VALIDATION_ERROR", r.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "));
    return r.data;
  };

  // Idempotency-Key replay store (scoped to user + route), serialized per key.
  async function idempotent(
    req: AuthedRequest, scope: string,
    fn: () => Promise<{ status: number; data: unknown }>,
  ): Promise<{ status: number; payload: unknown }> {
    const key = req.header("idempotency-key");
    const run = async () => {
      const r = await fn();
      return { status: r.status, payload: { success: true, data: r.data, meta: { requestId: req.requestId } } };
    };
    if (!key) return run();
    const storeKey = `${req.user?.id ?? "anon"}|${scope}|${key}`;
    return mutex.run([`idem:${storeKey}`], async () => {
      const fingerprint = sha256(JSON.stringify({ body: req.body ?? {}, params: req.params }));
      const existing = store.idempotency.get(storeKey);
      if (existing) {
        if (existing.fingerprint !== fingerprint) throw err(409, "IDEMPOTENCY_CONFLICT", "Idempotency-Key reused with a different request body");
        return { status: existing.status, payload: existing.body }; // replay original response
      }
      const result = await run();
      store.idempotency.set(storeKey, { fingerprint, status: result.status, body: result.payload, createdAt: Date.now() });
      return result;
    });
  }
  const sendIdempotent = async (req: AuthedRequest, res: Response, scope: string, fn: () => Promise<{ status: number; data: unknown }>) => {
    const r = await idempotent(req, scope, fn);
    res.status(r.status).json(r.payload);
  };

  function auth(req: AuthedRequest, _res: Response, next: NextFunction) {
    try {
      const header = req.header("authorization") ?? "";
      if (!header.startsWith("Bearer ")) throw err(401, "UNAUTHORIZED", "Bearer access token required");
      const payload = verifyJwt(header.slice(7), jwtSecret);
      if (store.revokedTokens.has(String(payload.jti))) throw err(401, "SESSION_REVOKED", "Session revoked");
      const user = store.users.get(String(payload.sub));
      if (!user) throw err(401, "UNAUTHORIZED", "Unknown user");
      req.user = user;
      (req as AuthedRequest & { token?: { jti: string; expiresAt: number } }).token = {
        jti: String(payload.jti), expiresAt: Number(payload.exp) * 1000,
      };
      next();
    } catch (e) { next(e); }
  }
  const requireRole = (...roles: Role[]) => (req: AuthedRequest, _res: Response, next: NextFunction) => {
    if (!req.user) return next(err(401, "UNAUTHORIZED", "Authentication required"));
    if (!roles.includes(req.user.role)) return next(err(403, "FORBIDDEN", `Requires role ${roles.join(" or ")}`));
    next();
  };

  // ---------- Serializers ----------
  const publicUser = (u: User) => ({ id: u.id, email: u.email, name: u.name, role: u.role, assignedPropertyIds: u.assignedPropertyIds });
  const roomTypesOf = (propertyId: string) => [...store.roomTypes.values()].filter((r) => r.propertyId === propertyId);
  function readInventory(roomTypeId: string, date: string) {
    const inv = store.inventory.get(invKey(roomTypeId, date));
    if (!inv) {
      const rt = store.roomTypes.get(roomTypeId)!;
      return { propertyId: rt.propertyId, roomTypeId, date, total: rt.totalRooms, held: 0, booked: 0, ratePaise: rt.baseRatePaise };
    }
    return inv;
  }
  function ensureInventory(roomTypeId: string, date: string) {
    const inv = readInventory(roomTypeId, date);
    store.inventory.set(invKey(roomTypeId, date), inv);
    return inv;
  }
  const availableOn = (roomTypeId: string, date: string) => {
    const inv = readInventory(roomTypeId, date);
    return Math.max(0, inv.total - inv.held - inv.booked);
  };
  function propertyView(p: Store["properties"][number], checkIn?: string, checkOut?: string, guests = 2, rooms = 1) {
    const dest = store.destinations.find((d) => d.id === p.destinationId);
    const rts = roomTypesOf(p.id).map((rt) => {
      let minAvailable: number | null = null;
      const dates = checkIn && checkOut ? nightsBetween(checkIn, checkOut) : [];
      if (dates.length) minAvailable = Math.min(...dates.map((n) => availableOn(rt.id, n)));
      const ratePaise = dates.length
        ? Math.round(dates.reduce((sum, day) => sum + readInventory(rt.id, day).ratePaise, 0) / dates.length)
        : rt.baseRatePaise;
      return {
        id: rt.id, propertyId: rt.propertyId, name: rt.name, kind: rt.kind, maxGuests: rt.maxGuests,
        bedType: rt.bedType, sizeSqm: rt.sizeSqm, baseRatePaise: rt.baseRatePaise,
        baseRate: paiseToRupees(ratePaise), totalRooms: rt.totalRooms, amenities: rt.amenities,
        availableRooms: minAvailable, fitsGuests: rt.maxGuests * rooms >= guests,
      };
    });
    const availableTypes = rts.filter((r) => (r.availableRooms ?? 0) >= rooms && r.fitsGuests);
    const minRatePaise = Math.min(...(availableTypes.length ? availableTypes : rts).map((r) => Math.round(r.baseRate * 100)));
    return {
      ...p, destination: dest ? { id: dest.id, name: dest.name, state: dest.state } : null,
      destinationName: dest?.name ?? null, roomTypes: rts,
      minPricePaise: minRatePaise, minPrice: paiseToRupees(minRatePaise), pricePerNight: paiseToRupees(minRatePaise),
      available: checkIn && checkOut ? rts.some((r) => (r.availableRooms ?? 0) >= rooms && r.fitsGuests) : true,
    };
  }
  const maskEmail = (e: string) => { const [a, b] = e.split("@"); return `${(a ?? "").slice(0, 1)}***@${b ?? ""}`; };
  const maskPhone = (p: string) => `***${p.slice(-2)}`;
  function reservationView(r: Reservation, viewer?: User) {
    const prop = store.properties.find((p) => p.id === r.propertyId);
    const destination = store.destinations.find((entry) => entry.id === prop?.destinationId);
    const rt = store.roomTypes.get(r.roomTypeId);
    const masked = viewer?.role === "SUPPORT_AGENT";
    return {
      id: r.id, reference: r.reference, userId: r.userId, holdId: r.holdId,
      propertyId: r.propertyId, propertyName: prop?.name ?? null, destinationId: prop?.destinationId ?? null,
      destinationName: destination?.name ?? null,
      roomTypeId: r.roomTypeId, roomTypeName: rt?.name ?? null,
      checkIn: r.checkIn, checkOut: r.checkOut, guests: r.guests, rooms: r.rooms, status: r.status,
      guest: masked ? { name: r.guest.name, email: maskEmail(r.guest.email), phone: maskPhone(r.guest.phone) } : r.guest,
      quote: r.quote, totalPaise: r.quote.totalPaise, total: r.quote.total, currency: "INR",
      paymentDeadline: r.paymentDeadline, cancellation: r.cancellation,
      payments: [...store.payments.values()].filter((p) => p.reservationId === r.id),
      refunds: [...store.refunds.values()].filter((x) => x.reservationId === r.id),
      createdAt: r.createdAt, updatedAt: r.updatedAt, synthetic: true,
    };
  }
  function canViewReservation(user: User, r: Reservation): boolean {
    if (user.role === "PLATFORM_ADMIN" || user.role === "SUPPORT_AGENT") return true;
    if (user.role === "PROPERTY_MANAGER") return user.assignedPropertyIds.includes(r.propertyId);
    return r.userId === user.id;
  }
  async function buildQuote(propertyId: string, roomTypeId: string, checkIn: string, checkOut: string, guests: number, rooms: number, promoCode?: string | null, requestId?: string) {
    const prop = store.properties.find((p) => p.id === propertyId);
    if (!prop) throw err(404, "PROPERTY_NOT_FOUND", "Property not found");
    const rt = store.roomTypes.get(roomTypeId);
    if (!rt || rt.propertyId !== propertyId) throw err(404, "ROOM_TYPE_NOT_FOUND", "Room type not found for property");
    if (rt.maxGuests * rooms < guests) throw err(400, "CAPACITY_EXCEEDED", `Room type sleeps ${rt.maxGuests} per room`);
    const pricingInput = {
      checkIn, checkOut, guests, rooms, promoCode,
      basePaiseForNight: (date: string) => readInventory(roomTypeId, date).ratePaise,
      occupancyForNight: (date: string) => {
        const inv = readInventory(roomTypeId, date);
        return inv.total === 0 ? 1 : (inv.held + inv.booked) / inv.total;
      },
    };
    const quote = pricingUrl ? await requestQuote(pricingUrl, pricingInput, requestId) : computeQuote(pricingInput);
    const minAvailable = Math.min(...nightsBetween(checkIn, checkOut).map((n) => availableOn(roomTypeId, n)));
    return { prop, rt, quote, minAvailable };
  }

  const router = express.Router();

  // ---------- Health ----------
  router.get("/health", (req: AuthedRequest, res) => ok(req, res, 200, {
    status: "ok", service: "tripsphere-api", mode: store.mode, syntheticDemoData: true,
    database: options.database ? "postgresql" : "not configured (synthetic demo-data mode)",
    redis: process.env.REDIS_URL ? "configured" : "not configured (interval outbox fallback)",
    timestamp: nowIso(),
  }));
  router.get("/ready", (req: AuthedRequest, res) => ok(req, res, 200, {
    status: "ready", properties: store.properties.length, destinations: store.destinations.length, timestamp: nowIso(),
  }));

  // ---------- Auth ----------
  function issueTokens(user: User, familyId: string = crypto.randomUUID()) {
    const accessToken = signJwt({ sub: user.id, email: user.email, role: user.role }, jwtSecret, 900);
    const refreshToken = `rt_${crypto.randomBytes(32).toString("base64url")}`;
    store.sessions.set(sha256(refreshToken), {
      id: uid("ses"), userId: user.id, familyId, refreshHash: sha256(refreshToken),
      expiresAt: Date.now() + 7 * 86400000, usedAt: null, revokedAt: null, createdAt: nowIso(),
    });
    return { accessToken, refreshToken, tokenType: "Bearer", expiresIn: 900, user: publicUser(user) };
  }
  router.post("/auth/login", wrap(async (req, res) => {
    const { email, password } = parse(loginSchema, req.body);
    const user = store.usersByEmail.get(email.toLowerCase());
    if (!user || !verifyPassword(password, user.passwordHash)) throw err(401, "INVALID_CREDENTIALS", "Invalid email or password");
    pushAudit(store, user.id, "LOGIN", "user", user.id);
    ok(req, res, 200, issueTokens(user));
  }));
  router.post("/auth/refresh", wrap(async (req, res) => {
    const { refreshToken } = parse(refreshSchema, req.body);
    const session = store.sessions.get(sha256(refreshToken));
    if (!session) throw err(401, "INVALID_REFRESH_TOKEN", "Invalid refresh token");
    if (session.usedAt) {
      // Reuse of a rotated token: revoke the whole family (session revocation).
      for (const s of store.sessions.values()) if (s.familyId === session.familyId) s.revokedAt = Date.now();
      pushAudit(store, session.userId, "REFRESH_TOKEN_REUSE", "session", session.id);
      throw err(401, "TOKEN_REUSE_DETECTED", "Refresh token reuse detected; session family revoked");
    }
    if (session.revokedAt || session.expiresAt <= Date.now()) throw err(401, "INVALID_REFRESH_TOKEN", "Refresh token expired or revoked");
    session.usedAt = Date.now(); // rotate
    const user = store.users.get(session.userId)!;
    ok(req, res, 200, issueTokens(user, session.familyId));
  }));
  router.post("/auth/logout", auth, wrap(async (req, res) => {
    const token = (req as AuthedRequest & { token?: { jti: string; expiresAt: number } }).token;
    if (token) store.revokedTokens.set(token.jti, token.expiresAt);
    const rt = (req.body as { refreshToken?: string } | undefined)?.refreshToken;
    if (rt) {
      const session = store.sessions.get(sha256(rt));
      if (session?.userId === req.user!.id) {
        for (const s of store.sessions.values()) if (s.familyId === session.familyId) s.revokedAt = Date.now();
      }
    }
    pushAudit(store, req.user!.id, "LOGOUT", "user", req.user!.id);
    ok(req, res, 200, { loggedOut: true });
  }));
  router.get("/auth/me", auth, (req: AuthedRequest, res) => ok(req, res, 200, publicUser(req.user!)));

  // ---------- Catalog / search ----------
  router.get("/destinations", (req: AuthedRequest, res) => {
    const q = String(req.query.q ?? "").toLowerCase();
    const data = store.destinations
      .filter((d) => !q || d.name.toLowerCase().includes(q) || d.state.toLowerCase().includes(q))
      .map((d) => ({ ...d, propertyCount: store.properties.filter((p) => p.destinationId === d.id).length }));
    ok(req, res, 200, data, { total: data.length });
  });
  router.get(["/properties", "/recommendations/budget"], wrap(async (req, res) => {
    const q = req.query;
    const budgetMode = req.path === "/recommendations/budget";
    const budget = budgetMode ? Number(q.budgetPerNight) : undefined;
    if (budget !== undefined && (!Number.isFinite(budget) || budget <= 0)) {
      throw err(400, "VALIDATION_ERROR", "A positive budgetPerNight is required");
    }
    const checkIn = q.checkIn ? String(q.checkIn) : budgetMode && !q.checkOut ? propertyToday() : undefined;
    const checkOut = q.checkOut ? String(q.checkOut) : budgetMode && !q.checkIn ? addDays(propertyToday(), 1) : undefined;
    if ((checkIn && !checkOut) || (!checkIn && checkOut)) throw err(400, "VALIDATION_ERROR", "checkIn and checkOut must be provided together");
    if (checkIn && checkOut) nightsBetween(checkIn, checkOut); // validates half-open range
    const guests = Math.max(1, Number(q.guests ?? 2) || 2);
    const rooms = Math.max(1, Number(q.rooms ?? 1) || 1);
    const page = Math.max(1, Number(q.page ?? 1) || 1);
    const pageSize = Math.min(50, Math.max(1, Number(q.pageSize ?? 12) || 12));
    const amenities = q.amenities ? String(q.amenities).split(",").map((s) => s.trim()).filter(Boolean) : [];
    let views = store.properties
      .filter((p) => p.approvalStatus === "APPROVED")
      .map((p) => propertyView(p, checkIn, checkOut, guests, rooms));
    if (q.destination) {
      const d = String(q.destination).toLowerCase();
      views = views.filter((v) => v.destinationId === q.destination || v.destinationName?.toLowerCase().includes(d));
    }
    if (q.q) { const s = String(q.q).toLowerCase(); views = views.filter((v) => v.name.toLowerCase().includes(s) || v.destinationName?.toLowerCase().includes(s)); }
    if (checkIn && checkOut) views = views.filter((v) => v.available);
    if (q.minPrice) views = views.filter((v) => v.minPrice >= Number(q.minPrice));
    if (q.maxPrice) views = views.filter((v) => v.minPrice <= Number(q.maxPrice));
    if (budget !== undefined) views = views.filter((v) => v.minPrice <= budget);
    if (q.type) views = views.filter((v) => v.type.toLowerCase() === String(q.type).toLowerCase());
    if (amenities.length) views = views.filter((v) => amenities.every((a) => v.amenities.includes(a)));
    if (q.stars) views = views.filter((v) => v.stars >= Number(q.stars));
    if (q.minRating) views = views.filter((v) => v.rating >= Number(q.minRating));
    if (q.cancellation && ["free", "free_cancellation", "true"].includes(String(q.cancellation).toLowerCase())) {
      views = views.filter((v) => v.freeCancellation);
    }
    const sort = String(q.sort ?? "relevance");
    if (sort === "price_asc") views.sort((a, b) => a.minPricePaise - b.minPricePaise);
    else if (sort === "price_desc") views.sort((a, b) => b.minPricePaise - a.minPricePaise);
    else if (sort === "rating") views.sort((a, b) => b.rating - a.rating);
    else if (searchUrl && views.length) {
      const ranked = await rankProperties(searchUrl, views.map((view) => {
        const eligible = view.roomTypes.filter((room) => room.fitsGuests);
        const totalRooms = eligible.reduce((total, room) => total + room.totalRooms, 0);
        const availableRooms = eligible.reduce((total, room) => {
          return total + (room.availableRooms ?? availableOn(room.id, propertyToday()));
        }, 0);
        return {
          id: view.id, name: view.name, destinationId: view.destinationId,
          destinationName: view.destinationName ?? view.destinationId, type: view.type, stars: view.stars,
          rating: view.rating, reviewCount: view.reviewCount, pricePerNightInr: Math.round(view.minPrice),
          amenities: view.amenities, totalRooms, availableRooms,
          cancellationPolicy: view.freeCancellation ? "free" : "moderate",
        };
      }), amenities, req.requestId, budgetMode);
      const byId = new Map(views.map((view) => [view.id, view]));
      const ordered = ranked.flatMap(({ id, score, reasons }) => {
        const view = byId.get(id);
        if (!view) return [];
        byId.delete(id);
        return [{ ...view, score, reasons }];
      });
      views = [...ordered, ...byId.values()];
    } else views.sort((a, b) => b.rating * Math.log10(b.reviewCount + 10) - a.rating * Math.log10(a.reviewCount + 10));
    const total = views.length;
    ok(req, res, 200, views.slice((page - 1) * pageSize, page * pageSize), { page, pageSize, total });
  }));
  router.get("/properties/:id", wrap(async (req, res) => {
    const prop = store.properties.find((p) => p.id === req.params.id);
    if (!prop) throw err(404, "PROPERTY_NOT_FOUND", "Property not found");
    const checkIn = req.query.checkIn ? String(req.query.checkIn) : undefined;
    const checkOut = req.query.checkOut ? String(req.query.checkOut) : undefined;
    if (checkIn && checkOut) nightsBetween(checkIn, checkOut);
    ok(req, res, 200, propertyView(prop, checkIn, checkOut, Number(req.query.guests ?? 2) || 2, Number(req.query.rooms ?? 1) || 1));
  }));
  router.get("/properties/:id/availability", wrap(async (req, res) => {
    const prop = store.properties.find((p) => p.id === req.params.id);
    if (!prop) throw err(404, "PROPERTY_NOT_FOUND", "Property not found");
    const checkIn = String(req.query.checkIn ?? todayUTC());
    const checkOut = String(req.query.checkOut ?? addDays(checkIn, 7));
    const nights = nightsBetween(checkIn, checkOut);
    const data = roomTypesOf(prop.id).map((rt) => ({
      roomTypeId: rt.id, name: rt.name, maxGuests: rt.maxGuests,
      nights: nights.map((date) => {
        const inv = ensureInventory(rt.id, date);
        return { date, total: inv.total, held: inv.held, booked: inv.booked, available: Math.max(0, inv.total - inv.held - inv.booked), ratePaise: inv.ratePaise, rate: paiseToRupees(inv.ratePaise) };
      }),
      minAvailable: Math.min(...nights.map((n) => availableOn(rt.id, n))),
    }));
    ok(req, res, 200, { propertyId: prop.id, checkIn, checkOut, roomTypes: data });
  }));
  router.post("/quotes", wrap(async (req, res) => {
    const input = parse(quoteSchema, req.body);
    const { quote, minAvailable } = await buildQuote(input.propertyId, input.roomTypeId, input.checkIn, input.checkOut, input.guests, input.rooms, input.promoCode, req.requestId);
    ok(req, res, 200, { propertyId: input.propertyId, roomTypeId: input.roomTypeId, checkIn: input.checkIn, checkOut: input.checkOut, available: minAvailable >= input.rooms, availableRooms: minAvailable, quote });
  }));

  // ---------- Booking core ----------
  function createRefundRecord(reservation: Reservation, payment: Payment | null, amountPaise: number, reason: string): Refund {
    const refund: Refund = {
      id: uid("ref"), reservationId: reservation.id, paymentId: payment?.id ?? null,
      amountPaise, currency: "INR", status: "PENDING", reason, createdAt: nowIso(),
    };
    store.refunds.set(refund.id, refund);
    assertTransition(REFUND_TRANSITIONS, "refund", refund.status, "SUCCEEDED");
    refund.status = "SUCCEEDED"; // sandbox refund settles immediately
    if (payment && payment.status === "SUCCEEDED") {
      const refundedTotal = [...store.refunds.values()]
        .filter((r) => r.paymentId === payment.id && r.status === "SUCCEEDED")
        .reduce((s, r) => s + r.amountPaise, 0);
      const to = refundedTotal >= payment.amountPaise ? "REFUNDED" : "PARTIALLY_REFUNDED";
      assertTransition(PAYMENT_TRANSITIONS, "payment", payment.status, to);
      payment.status = to; payment.updatedAt = nowIso();
    }
    pushAudit(store, null, "REFUND_SUCCEEDED", "refund", refund.id, { reservationId: reservation.id, amountPaise, reason });
    enqueueOutbox(store, "refund.succeeded", { userId: reservation.userId, reservationId: reservation.id, refundId: refund.id });
    return refund;
  }

  /** Apply a successful payment. Late payment (expired/cancelled) => compensation refund, never oversell. */
  function applyPaymentSuccess(reservation: Reservation, payment: Payment): { confirmed: boolean; compensationRefund: Refund | null; duplicate: boolean } {
    if (reservation.status === "CONFIRMED" || reservation.status === "CHECKED_IN" || reservation.status === "CHECKED_OUT") {
      return { confirmed: true, compensationRefund: null, duplicate: true };
    }
    if (reservation.status === "CANCELLED" || reservation.status === "EXPIRED") {
      const existing = [...store.refunds.values()].find((r) => r.paymentId === payment.id && r.reason === "compensation_late_payment");
      const refund = existing ?? createRefundRecord(reservation, payment, payment.amountPaise, "compensation_late_payment");
      pushAudit(store, null, "COMPENSATION_REFUND", "reservation", reservation.id, { paymentId: payment.id });
      return { confirmed: false, compensationRefund: refund, duplicate: Boolean(existing) };
    }
    assertTransition(RESERVATION_TRANSITIONS, "reservation", reservation.status, "CONFIRMED");
    reservation.status = "CONFIRMED"; reservation.updatedAt = nowIso(); reservation.paymentDeadline = null;
    pushAudit(store, null, "RESERVATION_CONFIRMED", "reservation", reservation.id, { paymentId: payment.id });
    enqueueOutbox(store, "reservation.confirmed", { userId: reservation.userId, reservationId: reservation.id });
    enqueueOutbox(store, "payment.succeeded", { userId: reservation.userId, reservationId: reservation.id });
    return { confirmed: true, compensationRefund: null, duplicate: false };
  }

  router.post("/holds", auth, requireRole("TRAVELER"), wrap(async (req, res) => {
    await sendIdempotent(req, res, "POST /holds", async () => {
      const input = parse(holdSchema, req.body);
      if (input.checkIn < propertyToday()) throw err(400, "PAST_DATE", "checkIn cannot be in the past");
      const { prop, quote } = await buildQuote(input.propertyId, input.roomTypeId, input.checkIn, input.checkOut, input.guests, input.rooms, input.promoCode, req.requestId);
      if (prop.approvalStatus !== "APPROVED") throw err(409, "PROPERTY_NOT_BOOKABLE", "Property is not approved for booking");
      const nights = nightsBetween(input.checkIn, input.checkOut);
      // Deterministic sorted lock keys per roomType+night: no oversell, no deadlock.
      return mutex.run(inventoryLockKeys(input.roomTypeId, nights), () => {
        expireStale(store);
        for (const night of nights) {
          if (availableOn(input.roomTypeId, night) < input.rooms) {
            throw err(409, "SOLD_OUT", `Insufficient rooms on ${night}`);
          }
        }
        for (const night of nights) ensureInventory(input.roomTypeId, night).held += input.rooms;
        const hold = {
          id: uid("hold"), userId: req.user!.id, propertyId: input.propertyId, roomTypeId: input.roomTypeId,
          checkIn: input.checkIn, checkOut: input.checkOut, guests: input.guests, rooms: input.rooms,
          status: "ACTIVE" as const, expiresAt: new Date(Date.now() + holdTtl * 1000).toISOString(),
          quote, createdAt: nowIso(),
        };
        store.holds.set(hold.id, hold);
        pushAudit(store, req.user!.id, "HOLD_CREATED", "hold", hold.id);
        return { status: 201, data: hold };
      });
    });
  }));

  router.post("/reservations", auth, wrap(async (req, res) => {
    await sendIdempotent(req, res, "POST /reservations", async () => {
      const input = parse(reservationSchema, req.body);
      const hold = store.holds.get(input.holdId);
      if (!hold) throw err(404, "HOLD_NOT_FOUND", "Hold not found");
      if (hold.userId !== req.user!.id) throw err(403, "FORBIDDEN", "Hold belongs to another user");
      const nights = nightsBetween(hold.checkIn, hold.checkOut);
      return mutex.run([`hold:${hold.id}`, ...inventoryLockKeys(hold.roomTypeId, nights)], () => {
        expireStale(store);
        if (hold.status === "CONSUMED") {
          const existing = [...store.reservations.values()].find((r) => r.holdId === hold.id);
          if (existing) return { status: 200, data: reservationView(existing, req.user) }; // duplicate protection
          throw err(409, "HOLD_CONSUMED", "Hold already consumed");
        }
        if (hold.status === "EXPIRED") throw err(410, "HOLD_EXPIRED", "Hold expired; inventory was released");
        if (hold.status !== "ACTIVE") throw err(409, "HOLD_NOT_ACTIVE", `Hold is ${hold.status}`);
        assertTransition(HOLD_TRANSITIONS, "hold", hold.status, "CONSUMED");
        hold.status = "CONSUMED";
        for (const night of nights) {
          const inv = ensureInventory(hold.roomTypeId, night);
          inv.held = Math.max(0, inv.held - hold.rooms);
          inv.booked += hold.rooms; // pooled capacity moves held -> booked, never negative/oversold
        }
        let reference = "";
        do { reference = `TS${Math.floor(100000 + Math.random() * 900000)}`; }
        while ([...store.reservations.values()].some((r) => r.reference === reference));
        const reservation: Reservation = {
          id: uid("res"), reference, userId: req.user!.id, holdId: hold.id,
          propertyId: hold.propertyId, roomTypeId: hold.roomTypeId,
          checkIn: hold.checkIn, checkOut: hold.checkOut, guests: hold.guests, rooms: hold.rooms,
          status: "PENDING_PAYMENT", guest: input.guest, quote: hold.quote,
          paymentDeadline: hold.expiresAt, cancellation: null,
          createdAt: nowIso(), updatedAt: nowIso(), synthetic: true,
        };
        store.reservations.set(reservation.id, reservation);
        pushAudit(store, req.user!.id, "RESERVATION_CREATED", "reservation", reservation.id, { reference });
        return { status: 201, data: reservationView(reservation, req.user) };
      });
    });
  }));

  router.post("/payments", auth, wrap(async (req, res) => {
    await sendIdempotent(req, res, "POST /payments", async () => {
      const input = parse(paymentSchema, req.body);
      const reservation = store.reservations.get(input.reservationId);
      if (!reservation) throw err(404, "RESERVATION_NOT_FOUND", "Reservation not found");
      if (reservation.userId !== req.user!.id && req.user!.role !== "PLATFORM_ADMIN") {
        throw err(403, "FORBIDDEN", "Reservation belongs to another user");
      }
      return mutex.run([`reservation:${reservation.id}`], () => {
        expireStale(store);
        // Duplicate payment protection: already paid => return original, never charge twice.
        const succeeded = [...store.payments.values()].find(
          (p) => p.reservationId === reservation.id && ["SUCCEEDED", "REFUNDED", "PARTIALLY_REFUNDED"].includes(p.status));
        if (succeeded) {
          const compensationRefund = [...store.refunds.values()].find((r) => r.paymentId === succeeded.id && r.reason.startsWith("compensation_")) ?? null;
          return { status: 200, data: { payment: succeeded, reservation: reservationView(reservation, req.user), duplicate: true, compensationRefund } };
        }
        const payment: Payment = {
          id: uid("pay"), reservationId: reservation.id, providerRef: `sandbox_${crypto.randomUUID().slice(0, 18)}`,
          method: input.method ?? "sandbox_card", status: "PENDING", amountPaise: reservation.quote.totalPaise,
          currency: "INR", createdAt: nowIso(), updatedAt: nowIso(),
        };
        store.payments.set(payment.id, payment);
        if (input.simulate === "failure") {
          assertTransition(PAYMENT_TRANSITIONS, "payment", payment.status, "FAILED");
          payment.status = "FAILED"; payment.updatedAt = nowIso();
          if (reservation.status === "PENDING_PAYMENT") {
            assertTransition(RESERVATION_TRANSITIONS, "reservation", reservation.status, "PAYMENT_FAILED");
            reservation.status = "PAYMENT_FAILED"; reservation.updatedAt = nowIso(); // stays unconfirmed, inventory retained until deadline
          }
          pushAudit(store, req.user!.id, "PAYMENT_FAILED", "payment", payment.id);
          return { status: 201, data: { payment, reservation: reservationView(reservation, req.user), duplicate: false, compensationRefund: null } };
        }
        assertTransition(PAYMENT_TRANSITIONS, "payment", payment.status, "SUCCEEDED");
        payment.status = "SUCCEEDED"; payment.updatedAt = nowIso();
        const result = applyPaymentSuccess(reservation, payment);
        return { status: 201, data: { payment, reservation: reservationView(reservation, req.user), duplicate: result.duplicate, compensationRefund: result.compensationRefund } };
      });
    });
  }));

  router.post("/payments/webhook", wrap(async (req, res) => {
    const raw = req.rawBody ?? JSON.stringify(req.body ?? {});
    const signature = req.header("x-sandbox-signature") ?? "";
    const expected = crypto.createHmac("sha256", webhookSecret).update(raw).digest("hex");
    const a = Buffer.from(expected), b = Buffer.from(signature);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      throw err(401, "INVALID_SIGNATURE", "Webhook HMAC signature verification failed");
    }
    const input = parse(webhookSchema, req.body);
    const prior = store.webhookEvents.get(input.eventId);
    if (prior) { ok(req, res, 200, { ...prior.result, deduped: true }); return; } // eventId dedup
    const result = await mutex.run([`webhook:${input.eventId}`], () => {
      const again = store.webhookEvents.get(input.eventId);
      if (again) return { ...again.result, deduped: true };
      let payment = [...store.payments.values()].find((p) => p.providerRef === input.providerRef);
      const reservation = payment ? store.reservations.get(payment.reservationId)
        : input.reservationId ? store.reservations.get(input.reservationId) : undefined;
      if (!reservation) throw err(404, "RESERVATION_NOT_FOUND", "No payment/reservation for providerRef");
      expireStale(store);
      const amountPaise = Math.round(input.amount * 100);
      if (input.currency !== "INR" || (input.reservationId && input.reservationId !== reservation.id) ||
        amountPaise !== reservation.quote.totalPaise ||
        (payment && amountPaise !== payment.amountPaise)) {
        throw err(409, "PAYMENT_MISMATCH", "Provider payment does not match the reservation");
      }
      if (!payment) {
        payment = {
          id: uid("pay"), reservationId: reservation.id, providerRef: input.providerRef,
          method: "sandbox_card", status: "PENDING", amountPaise, currency: "INR",
          createdAt: nowIso(), updatedAt: nowIso(),
        };
        store.payments.set(payment.id, payment);
      }
      const success = input.status === "success" || input.status === "succeeded";
      let compensationRefund: Refund | null = null; let duplicate = false;
      if (success) {
        if (payment.status === "PENDING" || payment.status === "FAILED") {
          payment.status = "SUCCEEDED";
          payment.updatedAt = nowIso();
          if (["CONFIRMED", "CHECKED_IN", "CHECKED_OUT"].includes(reservation.status)) {
            compensationRefund = createRefundRecord(reservation, payment, payment.amountPaise, "compensation_duplicate_payment");
          } else {
            compensationRefund = applyPaymentSuccess(reservation, payment).compensationRefund;
          }
        } else {
          duplicate = true;
          compensationRefund = [...store.refunds.values()].find((r) => r.paymentId === payment.id && r.reason.startsWith("compensation_")) ?? null;
        }
      } else if (payment.status === "PENDING") {
        assertTransition(PAYMENT_TRANSITIONS, "payment", payment.status, "FAILED");
        payment.status = "FAILED"; payment.updatedAt = nowIso();
        if (reservation.status === "PENDING_PAYMENT") reservation.status = "PAYMENT_FAILED";
      }
      const payload: Record<string, unknown> = {
        received: true, deduped: false, duplicate, payment, compensationRefund,
        reservation: reservationView(reservation),
      };
      store.webhookEvents.set(input.eventId, { eventId: input.eventId, providerRef: input.providerRef, status: input.status, processedAt: nowIso(), result: payload });
      pushAudit(store, null, "WEBHOOK_PROCESSED", "payment", payment.id, { eventId: input.eventId });
      return payload;
    });
    ok(req, res, 200, result);
  }));

  async function cancelReservation(req: AuthedRequest, reservation: Reservation) {
    const nights = nightsBetween(reservation.checkIn, reservation.checkOut);
    return mutex.run([`reservation:${reservation.id}`, ...inventoryLockKeys(reservation.roomTypeId, nights)], () => {
      expireStale(store);
      if (reservation.status === "CANCELLED" && reservation.cancellation) {
        return { status: 200, data: { reservation: reservationView(reservation, req.user), cancellation: reservation.cancellation, duplicate: true } };
      }
      if (!["PENDING_PAYMENT", "PAYMENT_FAILED", "CONFIRMED"].includes(reservation.status)) {
        throw err(409, "INVALID_TRANSITION", `Cannot cancel a ${reservation.status} reservation`);
      }
      const calc = cancellationCalc({
        checkIn: reservation.checkIn, today: propertyToday(),
        roomSubtotalPaise: reservation.quote.roomSubtotalPaise - reservation.quote.discountPaise,
        totalPaise: reservation.quote.totalPaise,
      });
      const wasBooked = true; // pending/confirmed reservations hold booked inventory
      assertTransition(RESERVATION_TRANSITIONS, "reservation", reservation.status, "CANCELLED");
      reservation.status = "CANCELLED"; reservation.updatedAt = nowIso(); reservation.paymentDeadline = null;
      if (wasBooked) for (const night of nights) {
        const inv = ensureInventory(reservation.roomTypeId, night);
        inv.booked = Math.max(0, inv.booked - reservation.rooms); // inventory restoration
      }
      const cancellation = {
        id: uid("can"), reservationId: reservation.id, feePercent: calc.feePercent,
        feePaise: calc.feePaise, refundPaise: calc.refundPaise,
        cancelledAt: nowIso(), cancelledBy: req.user!.id,
      };
      reservation.cancellation = cancellation;
      const paid = [...store.payments.values()].find((p) => p.reservationId === reservation.id && p.status === "SUCCEEDED");
      let refund: Refund | null = null;
      if (paid && calc.refundPaise > 0) {
        refund = [...store.refunds.values()].find((r) => r.reservationId === reservation.id && r.reason === "cancellation")
          ?? createRefundRecord(reservation, paid, Math.min(calc.refundPaise, paid.amountPaise), "cancellation");
      }
      pushAudit(store, req.user!.id, "RESERVATION_CANCELLED", "reservation", reservation.id, { feePercent: calc.feePercent });
      enqueueOutbox(store, "reservation.cancelled", { userId: reservation.userId, reservationId: reservation.id });
      return { status: 200, data: { reservation: reservationView(reservation, req.user), cancellation, refund, duplicate: false } };
    });
  }
  router.post("/reservations/:id/cancel", auth, wrap(async (req, res) => {
    const reservation = store.reservations.get(req.params.id);
    if (!reservation) throw err(404, "RESERVATION_NOT_FOUND", "Reservation not found");
    const u = req.user!;
    if (!(reservation.userId === u.id || u.role === "SUPPORT_AGENT" || u.role === "PLATFORM_ADMIN")) {
      throw err(403, "FORBIDDEN", "Only the owner, support, or admin can cancel");
    }
    await sendIdempotent(req, res, `POST /reservations/${req.params.id}/cancel`, () => cancelReservation(req, reservation));
  }));

  router.post("/refunds", auth, requireRole("SUPPORT_AGENT", "PLATFORM_ADMIN"), wrap(async (req, res) => {
    await sendIdempotent(req, res, "POST /refunds", async () => {
      const reservationId = String((req.body as { reservationId?: string })?.reservationId ?? "");
      if (!reservationId) throw err(400, "VALIDATION_ERROR", "reservationId required");
      const reservation = store.reservations.get(reservationId);
      if (!reservation) throw err(404, "RESERVATION_NOT_FOUND", "Reservation not found");
      return mutex.run([`reservation:${reservation.id}`], () => {
        const existing = [...store.refunds.values()].find((r) => r.reservationId === reservation.id && r.status === "SUCCEEDED");
        if (existing) return { status: 200, data: { refund: existing, duplicate: true } }; // duplicate refund protection
        const paid = [...store.payments.values()].find((p) => p.reservationId === reservation.id && ["SUCCEEDED", "PARTIALLY_REFUNDED"].includes(p.status));
        if (!paid) throw err(409, "NO_SUCCEEDED_PAYMENT", "No succeeded payment to refund");
        const already = [...store.refunds.values()].filter((r) => r.paymentId === paid.id).reduce((s, r) => s + r.amountPaise, 0);
        const amount = paid.amountPaise - already;
        if (amount <= 0) throw err(409, "ALREADY_REFUNDED", "Payment already fully refunded");
        const refund = createRefundRecord(reservation, paid, amount, "support_admin_refund");
        pushAudit(store, req.user!.id, "REFUND_CREATED", "refund", refund.id);
        return { status: 201, data: { refund, duplicate: false } };
      });
    });
  }));

  router.get("/reservations/mine", auth, (req: AuthedRequest, res) => {
    const data = [...store.reservations.values()]
      .filter((r) => r.userId === req.user!.id)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((r) => reservationView(r, req.user));
    ok(req, res, 200, data, { total: data.length });
  });
  router.get("/reservations/:id", auth, wrap(async (req, res) => {
    const reservation = store.reservations.get(req.params.id)
      ?? [...store.reservations.values()].find((r) => r.reference === req.params.id);
    if (!reservation) throw err(404, "RESERVATION_NOT_FOUND", "Reservation not found");
    if (!canViewReservation(req.user!, reservation)) throw err(403, "FORBIDDEN", "Not your reservation");
    ok(req, res, 200, reservationView(reservation, req.user));
  }));
  router.get("/itinerary/mine", auth, (req: AuthedRequest, res) => {
    const data = [...store.reservations.values()]
      .filter((r) => r.userId === req.user!.id && ["CONFIRMED", "CHECKED_IN"].includes(r.status))
      .sort((a, b) => a.checkIn.localeCompare(b.checkIn))
      .map((r) => reservationView(r, req.user));
    ok(req, res, 200, data, { total: data.length });
  });
  router.post("/wishlist/:propertyId", auth, wrap(async (req, res) => {
    const prop = store.properties.find((p) => p.id === req.params.propertyId);
    if (!prop) throw err(404, "PROPERTY_NOT_FOUND", "Property not found");
    const set = store.wishlists.get(req.user!.id) ?? new Set<string>();
    set.add(prop.id); store.wishlists.set(req.user!.id, set);
    ok(req, res, 201, { propertyIds: [...set], properties: store.properties.filter((p) => set.has(p.id)).map((p) => propertyView(p)) });
  }));
  router.get("/wishlist", auth, (req: AuthedRequest, res) => {
    const set = store.wishlists.get(req.user!.id) ?? new Set<string>();
    ok(req, res, 200, { propertyIds: [...set], properties: store.properties.filter((p) => set.has(p.id)).map((p) => propertyView(p)) });
  });
  router.get("/notifications", auth, (req: AuthedRequest, res) => {
    const data = store.notifications.filter((n) => n.userId === req.user!.id).slice().reverse();
    ok(req, res, 200, data, { total: data.length });
  });

  // ---------- Manager ----------
  const managerGuard = [auth, requireRole("PROPERTY_MANAGER", "PLATFORM_ADMIN")];
  const assertManagerProperty = (req: AuthedRequest, propertyId: string) => {
    if (req.user!.role === "PROPERTY_MANAGER" && !req.user!.assignedPropertyIds.includes(propertyId)) {
      throw err(403, "FORBIDDEN", "Property is not assigned to this manager");
    }
  };
  router.get("/manager/dashboard", ...managerGuard, (req: AuthedRequest, res) => {
    const ids = req.user!.role === "PLATFORM_ADMIN" ? store.properties.map((p) => p.id) : req.user!.assignedPropertyIds;
    const bookings = [...store.reservations.values()].filter((r) => ids.includes(r.propertyId));
    const revenuePaise = [...store.payments.values()]
      .filter((p) => p.status === "SUCCEEDED" && bookings.some((b) => b.id === p.reservationId))
      .reduce((s, p) => s + p.amountPaise, 0);
    const next7 = Array.from({ length: 7 }, (_, i) => addDays(todayUTC(), i));
    let totalRooms = 0, bookedRooms = 0;
    for (const rt of store.roomTypes.values()) if (ids.includes(rt.propertyId)) {
      for (const d of next7) { const inv = ensureInventory(rt.id, d); totalRooms += inv.total; bookedRooms += inv.booked + inv.held; }
    }
    ok(req, res, 200, {
      propertyIds: ids, totalBookings: bookings.length,
      confirmedBookings: bookings.filter((b) => b.status === "CONFIRMED").length,
      checkInsToday: bookings.filter((b) => b.checkIn === todayUTC()).length,
      revenuePaise, revenue: paiseToRupees(revenuePaise), currency: "INR",
      occupancyNext7Days: totalRooms ? Math.round((bookedRooms / totalRooms) * 1000) / 1000 : 0,
    });
  });
  router.get("/manager/properties", ...managerGuard, (req: AuthedRequest, res) => {
    const ids = req.user!.role === "PLATFORM_ADMIN" ? store.properties.map((p) => p.id) : req.user!.assignedPropertyIds;
    ok(req, res, 200, store.properties.filter((p) => ids.includes(p.id)).map((p) => propertyView(p)));
  });
  router.get("/manager/inventory", ...managerGuard, wrap(async (req, res) => {
    const propertyId = String(req.query.propertyId ?? "");
    if (!propertyId) throw err(400, "VALIDATION_ERROR", "propertyId required");
    assertManagerProperty(req, propertyId);
    const from = String(req.query.from ?? todayUTC());
    const to = String(req.query.to ?? addDays(from, 14));
    const nights = nightsBetween(from, to);
    const data = roomTypesOf(propertyId).map((rt) => ({
      roomTypeId: rt.id, name: rt.name,
      nights: nights.map((date) => {
        const inv = ensureInventory(rt.id, date);
        return { date, total: inv.total, held: inv.held, booked: inv.booked, available: Math.max(0, inv.total - inv.held - inv.booked), ratePaise: inv.ratePaise, rate: paiseToRupees(inv.ratePaise) };
      }),
    }));
    ok(req, res, 200, { propertyId, from, to, roomTypes: data });
  }));
  router.patch("/manager/inventory", ...managerGuard, wrap(async (req, res) => {
    const input = parse(inventoryPatchSchema, req.body);
    assertManagerProperty(req, input.propertyId);
    const rt = store.roomTypes.get(input.roomTypeId);
    if (!rt || rt.propertyId !== input.propertyId) throw err(404, "ROOM_TYPE_NOT_FOUND", "Room type not found for property");
    const result = await mutex.run(inventoryLockKeys(input.roomTypeId, [input.date]), () => {
      expireStale(store);
      const inv = ensureInventory(input.roomTypeId, input.date);
      if (input.available !== undefined) {
        const capacity = inv.held + inv.booked + input.available;
        if (options.database && capacity > rt.totalRooms) throw err(409, "CAPACITY_EXCEEDED", "Availability exceeds physical room capacity");
        inv.total = capacity;
      }
      if (input.rate !== undefined) inv.ratePaise = Math.round(input.rate * 100);
      pushAudit(store, req.user!.id, "INVENTORY_UPDATED", "inventory", `${input.roomTypeId}|${input.date}`, { ...input });
      return { propertyId: input.propertyId, roomTypeId: input.roomTypeId, date: input.date, total: inv.total, held: inv.held, booked: inv.booked, available: Math.max(0, inv.total - inv.held - inv.booked), ratePaise: inv.ratePaise, rate: paiseToRupees(inv.ratePaise) };
    });
    ok(req, res, 200, result);
  }));
  router.get("/manager/rate-plans", ...managerGuard, (req: AuthedRequest, res) => {
    const ids = req.user!.role === "PLATFORM_ADMIN" ? store.properties.map((p) => p.id) : req.user!.assignedPropertyIds;
    ok(req, res, 200, store.ratePlans.filter((r) => ids.includes(r.propertyId)));
  });
  router.post("/manager/rate-plans", ...managerGuard, wrap(async (req, res) => {
    const body = parse(z.object({
      propertyId: z.string().min(1), name: z.string().trim().min(1).max(120),
      multiplier: z.number().gt(0).lte(5).default(1), refundable: z.boolean().default(true),
    }), req.body);
    assertManagerProperty(req, body.propertyId);
    const plan = {
      id: uid("rp"), propertyId: body.propertyId, name: body.name,
      multiplier: body.multiplier, refundable: body.refundable, createdAt: nowIso(),
    };
    store.ratePlans.push(plan);
    pushAudit(store, req.user!.id, "RATE_PLAN_CREATED", "rate_plan", plan.id);
    ok(req, res, 201, plan);
  }));
  router.get("/manager/bookings", ...managerGuard, (req: AuthedRequest, res) => {
    const ids = req.user!.role === "PLATFORM_ADMIN" ? store.properties.map((p) => p.id) : req.user!.assignedPropertyIds;
    const data = [...store.reservations.values()]
      .filter((r) => ids.includes(r.propertyId))
      .sort((a, b) => a.checkIn.localeCompare(b.checkIn))
      .map((r) => reservationView(r, req.user));
    ok(req, res, 200, data, { total: data.length });
  });
  const managerTransition = (to: "CHECKED_IN" | "CHECKED_OUT") => wrap(async (req, res) => {
    const reservation = store.reservations.get(req.params.id);
    if (!reservation) throw err(404, "RESERVATION_NOT_FOUND", "Reservation not found");
    assertManagerProperty(req, reservation.propertyId);
    if (reservation.status === to) throw err(409, "INVALID_TRANSITION", `Reservation already ${to}`);
    assertTransition(RESERVATION_TRANSITIONS, "reservation", reservation.status, to);
    reservation.status = to; reservation.updatedAt = nowIso();
    pushAudit(store, req.user!.id, to, "reservation", reservation.id);
    ok(req, res, 200, reservationView(reservation, req.user));
  });
  router.post("/manager/bookings/:id/check-in", ...managerGuard, managerTransition("CHECKED_IN"));
  router.post("/manager/bookings/:id/check-out", ...managerGuard, managerTransition("CHECKED_OUT"));

  // ---------- Support ----------
  const supportGuard = [auth, requireRole("SUPPORT_AGENT", "PLATFORM_ADMIN")];
  router.get("/support/reservations", ...supportGuard, (req: AuthedRequest, res) => {
    const q = String(req.query.q ?? "").toLowerCase();
    const data = [...store.reservations.values()]
      .filter((r) => !q || r.reference.toLowerCase().includes(q) || r.guest.email.toLowerCase().includes(q)
        || r.guest.name.toLowerCase().includes(q) || r.id.toLowerCase().includes(q))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((r) => reservationView(r, req.user)); // guest PII masked for support
    ok(req, res, 200, data, { total: data.length });
  });
  router.get("/support/cases", ...supportGuard, (req: AuthedRequest, res) => {
    const data = [...store.supportCases.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    ok(req, res, 200, data, { total: data.length });
  });
  router.post("/support/cases", ...supportGuard, wrap(async (req, res) => {
    const input = parse(supportCaseSchema, req.body);
    const supportCase = {
      id: uid("case"), reservationId: input.reservationId ?? null, subject: input.subject,
      description: input.description ?? "", priority: input.priority ?? "MEDIUM", status: "OPEN",
      assigneeId: req.user!.id, createdAt: nowIso(), updatedAt: nowIso(),
    };
    store.supportCases.set(supportCase.id, supportCase);
    pushAudit(store, req.user!.id, "SUPPORT_CASE_CREATED", "support_case", supportCase.id);
    ok(req, res, 201, supportCase);
  }));
  router.patch("/support/cases/:id", ...supportGuard, wrap(async (req, res) => {
    const supportCase = store.supportCases.get(req.params.id);
    if (!supportCase) throw err(404, "CASE_NOT_FOUND", "Support case not found");
    const body = req.body as { status?: string; priority?: string; assigneeId?: string };
    if (body.status) {
      if (!["OPEN", "IN_PROGRESS", "RESOLVED", "CLOSED"].includes(body.status)) throw err(400, "VALIDATION_ERROR", "Invalid status");
      supportCase.status = body.status;
    }
    if (body.priority) supportCase.priority = body.priority;
    if (body.assigneeId !== undefined) supportCase.assigneeId = body.assigneeId;
    supportCase.updatedAt = nowIso();
    pushAudit(store, req.user!.id, "SUPPORT_CASE_UPDATED", "support_case", supportCase.id, { status: supportCase.status });
    ok(req, res, 200, supportCase);
  }));
  router.post("/support/reservations/:id/refund-request", ...supportGuard, wrap(async (req, res) => {
    const reservation = store.reservations.get(req.params.id);
    if (!reservation) throw err(404, "RESERVATION_NOT_FOUND", "Reservation not found");
    const supportCase = {
      id: uid("case"), reservationId: reservation.id,
      subject: `Refund request for ${reservation.reference}`,
      description: String((req.body as { reason?: string })?.reason ?? "Refund requested by support"),
      priority: "HIGH", status: "OPEN", assigneeId: req.user!.id, createdAt: nowIso(), updatedAt: nowIso(),
    };
    store.supportCases.set(supportCase.id, supportCase);
    pushAudit(store, req.user!.id, "REFUND_REQUESTED", "reservation", reservation.id);
    ok(req, res, 201, { case: supportCase, refundRequest: supportCase });
  }));
  router.get("/support/audit", ...supportGuard, (req: AuthedRequest, res) => {
    const data = store.audit.slice().reverse().slice(0, 200);
    ok(req, res, 200, data, { total: store.audit.length });
  });

  // ---------- Admin ----------
  const adminGuard = [auth, requireRole("PLATFORM_ADMIN")];
  router.get("/admin/metrics", ...adminGuard, (req: AuthedRequest, res) => {
    const payments = [...store.payments.values()];
    ok(req, res, 200, {
      users: store.users.size, properties: store.properties.length, destinations: store.destinations.length,
      reservations: store.reservations.size,
      confirmedReservations: [...store.reservations.values()].filter((r) => r.status === "CONFIRMED").length,
      cancelledReservations: [...store.reservations.values()].filter((r) => r.status === "CANCELLED").length,
      revenuePaise: payments.filter((p) => p.status === "SUCCEEDED").reduce((s, p) => s + p.amountPaise, 0),
      refundsPaise: [...store.refunds.values()].reduce((s, r) => s + r.amountPaise, 0),
      openSupportCases: [...store.supportCases.values()].filter((c) => c.status === "OPEN").length,
      pendingOutbox: store.outbox.filter((e) => e.status === "PENDING").length,
      inventoryConflicts: [...store.inventory.values()].filter((night) => night.held + night.booked > night.total).length,
      currency: "INR", mode: store.mode, syntheticDemoData: true,
    });
  });
  router.get("/admin/users", ...adminGuard, (req: AuthedRequest, res) => {
    ok(req, res, 200, [...store.users.values()].map(publicUser));
  });
  router.patch("/admin/users/:id/role", ...adminGuard, wrap(async (req, res) => {
    const user = store.users.get(req.params.id);
    if (!user) throw err(404, "USER_NOT_FOUND", "User not found");
    const role = (req.body as { role?: string })?.role;
    if (!role || !["TRAVELER", "PROPERTY_MANAGER", "SUPPORT_AGENT", "PLATFORM_ADMIN"].includes(role)) {
      throw err(400, "VALIDATION_ERROR", "Valid role required");
    }
    user.role = role as Role;
    pushAudit(store, req.user!.id, "USER_ROLE_CHANGED", "user", user.id, { role });
    ok(req, res, 200, publicUser(user));
  }));
  router.get("/admin/properties", ...adminGuard, (req: AuthedRequest, res) => {
    ok(req, res, 200, store.properties.map((p) => propertyView(p)), { total: store.properties.length });
  });
  router.patch("/admin/properties/:id/approval", ...adminGuard, wrap(async (req, res) => {
    const prop = store.properties.find((p) => p.id === req.params.id);
    if (!prop) throw err(404, "PROPERTY_NOT_FOUND", "Property not found");
    const status = (req.body as { approvalStatus?: string; status?: string })?.approvalStatus
      ?? (req.body as { status?: string })?.status;
    if (!status || !["APPROVED", "PENDING", "REJECTED"].includes(status)) {
      throw err(400, "VALIDATION_ERROR", "approvalStatus must be APPROVED, PENDING or REJECTED");
    }
    prop.approvalStatus = status as typeof prop.approvalStatus;
    pushAudit(store, req.user!.id, "PROPERTY_APPROVAL_CHANGED", "property", prop.id, { status });
    ok(req, res, 200, propertyView(prop));
  }));
  router.get("/admin/audit", ...adminGuard, (req: AuthedRequest, res) => {
    ok(req, res, 200, store.audit.slice().reverse().slice(0, 500), { total: store.audit.length });
  });
  router.get("/admin/jobs", ...adminGuard, (req: AuthedRequest, res) => {
    ok(req, res, 200, {
      mode: process.env.REDIS_URL ? "bullmq" : "interval-outbox-fallback",
      outbox: store.outbox.slice().reverse().slice(0, 200),
      executions: store.jobExecutions.slice().reverse().slice(0, 200),
    });
  });
  router.post("/admin/jobs/process-outbox", ...adminGuard, wrap(async (req, res) => {
    ok(req, res, 200, await processOutboxOnce(store));
  }));
  router.get("/admin/integrations", ...adminGuard, (req: AuthedRequest, res) => {
    ok(req, res, 200, [
      { name: "database", kind: "postgres/prisma", configured: Boolean(process.env.DATABASE_URL), mode: store.mode, url: process.env.DATABASE_URL ? "postgres://***:5433/tripsphere" : null },
      { name: "redis", kind: "redis/bullmq", configured: Boolean(process.env.REDIS_URL), mode: process.env.REDIS_URL ? "bullmq" : "interval-outbox-fallback", url: process.env.REDIS_URL ? "redis://localhost:6380" : null },
      { name: "pricing", kind: "python-service", configured: Boolean(process.env.PRICING_URL), url: process.env.PRICING_URL ?? "http://localhost:5401" },
      { name: "search", kind: "fastapi-service", configured: Boolean(process.env.SEARCH_URL), url: process.env.SEARCH_URL ?? "http://localhost:5402" },
      { name: "payments", kind: "sandbox", configured: true, mode: "sandbox_card + HMAC webhook" },
      { name: "email", kind: "sandbox", configured: true, mode: "local evaluator inbox" },
      { name: "hotel-inventory", kind: "mock", configured: true, mode: "idempotent inventory feed reconciliation" },
    ]);
  });
  router.get("/admin/integrations/email-sandbox", ...adminGuard, (req: AuthedRequest, res) => {
    ok(req, res, 200, store.sandboxEmail.slice(-100).reverse());
  });
  router.post("/admin/integrations/inventory-reconcile", ...adminGuard, wrap(async (req, res) => {
    const { revision, nights } = parse(z.object({
      revision: z.string().min(1).max(80),
      nights: z.array(inventoryPatchSchema).min(1).max(90),
    }), req.body);
    const previous = store.idempotency.get(`mock-inventory|${revision}`);
    const fingerprint = sha256(JSON.stringify(nights));
    if (previous) {
      if (previous.fingerprint !== fingerprint) throw err(409, "PROVIDER_REVISION_CONFLICT", "Inventory revision changed");
      ok(req, res, 200, { revision, reconciled: nights.length, replayed: true });
      return;
    }
    const changes = nights.map((night) => {
      const rt = store.roomTypes.get(night.roomTypeId);
      if (!rt || rt.propertyId !== night.propertyId) throw err(404, "ROOM_TYPE_NOT_FOUND", "Room type not found for property");
      const current = readInventory(rt.id, night.date);
      const total = night.available === undefined ? current.total : current.held + current.booked + night.available;
      if (total > rt.totalRooms) throw err(409, "CAPACITY_EXCEEDED", "Provider feed exceeds physical room capacity");
      const ratePaise = night.rate === undefined ? current.ratePaise : Math.round(night.rate * 100);
      return { ...current, total, ratePaise };
    });
    const uniqueNights = new Set(changes.map((night) => invKey(night.roomTypeId, night.date)));
    if (uniqueNights.size !== changes.length) throw err(400, "VALIDATION_ERROR", "Provider feed repeats an inventory night");
    for (const night of changes) store.inventory.set(invKey(night.roomTypeId, night.date), night);
    store.idempotency.set(`mock-inventory|${revision}`, { fingerprint, status: 200, body: null, createdAt: Date.now() });
    pushAudit(store, req.user!.id, "MOCK_INVENTORY_RECONCILED", "provider_feed", revision, { nights: nights.length });
    ok(req, res, 200, { revision, reconciled: nights.length, replayed: false });
  }));

  app.use("/api/v1", router);
  app.use((_req: AuthedRequest, res) => {
    res.status(404).json({ success: false, error: { code: "NOT_FOUND", message: "Route not found" }, meta: { requestId: _req.requestId } });
  });
  // Safe error handler: no stacks or internals leaked.
  app.use((error: unknown, req: AuthedRequest, res: Response, _next: NextFunction) => {
    if (error instanceof ServiceError) {
      const promo = error.code === "INVALID_PROMO";
      res.status(promo ? 400 : 503).json({
        success: false, error: {
          code: promo ? "INVALID_PROMO" : "SERVICE_UNAVAILABLE",
          message: promo ? "Promo code is invalid" : error.message,
        }, meta: { requestId: req.requestId },
      });
    } else if (error instanceof ApiError) {
      res.status(error.status).json({ success: false, error: { code: error.code, message: error.message }, meta: { requestId: req.requestId } });
    } else if (error instanceof InvalidTransitionError) {
      res.status(409).json({ success: false, error: { code: error.code, message: error.message }, meta: { requestId: req.requestId } });
    } else if (error instanceof z.ZodError) {
      res.status(400).json({ success: false, error: { code: "VALIDATION_ERROR", message: "Validation failed" }, meta: { requestId: req.requestId } });
    } else if (error instanceof Error && /Invalid date|checkOut must|Stay too long/.test(error.message)) {
      res.status(400).json({ success: false, error: { code: "VALIDATION_ERROR", message: error.message }, meta: { requestId: req.requestId } });
    } else {
      console.error("[tripsphere-api] unhandled error", error instanceof Error ? error.message : error);
      res.status(500).json({ success: false, error: { code: "INTERNAL_ERROR", message: "Internal server error" }, meta: { requestId: req.requestId } });
    }
  });

  return { app, store, mutex };
}
