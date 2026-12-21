import { z } from "zod";

// ---------- Types ----------
export type Role = "TRAVELER" | "PROPERTY_MANAGER" | "SUPPORT_AGENT" | "PLATFORM_ADMIN";
export type HoldStatus = "ACTIVE" | "CONSUMED" | "EXPIRED" | "RELEASED";
export type ReservationStatus =
  | "PENDING_PAYMENT" | "CONFIRMED" | "CHECKED_IN" | "CHECKED_OUT"
  | "CANCELLED" | "PAYMENT_FAILED" | "EXPIRED";
export type PaymentStatus = "PENDING" | "SUCCEEDED" | "FAILED" | "REFUNDED" | "PARTIALLY_REFUNDED";
export type RefundStatus = "PENDING" | "SUCCEEDED" | "FAILED";
export type Currency = "INR";

export interface ApiEnvelope<T> {
  success: boolean;
  data?: T;
  error?: { code: string; message: string };
  meta: { requestId: string; page?: number; total?: number; pageSize?: number };
}
export interface QuoteNight {
  date: string; basePaise: number; adjustedPaise: number;
  weekend: boolean; seasonalMultiplier: number; occupancySurcharge: boolean;
  extraGuestPaise: number; lineTotalPaise: number;
}
export interface Quote {
  rulesVersion?: string;
  currency: Currency; nights: QuoteNight[]; nightCount: number; rooms: number; guests: number;
  roomSubtotalPaise: number; discountPaise: number; promoCode: string | null;
  taxesPaise: number; serviceFeePaise: number; totalPaise: number;
  // rupee numbers at 2dp for display convenience
  roomSubtotal: number; discount: number; taxes: number; serviceFee: number; total: number;
}

// ---------- Dates: half-open nights [checkIn, checkOut) ----------
export const dateRe = /^\d{4}-\d{2}-\d{2}$/;
export function parseDateUTC(d: string): Date {
  if (!dateRe.test(d)) throw new Error(`Invalid date: ${d}`);
  const dt = new Date(`${d}T00:00:00.000Z`);
  if (Number.isNaN(dt.getTime()) || dt.toISOString().slice(0, 10) !== d) throw new Error(`Invalid date: ${d}`);
  return dt;
}
export function addDays(d: string, n: number): string {
  const dt = parseDateUTC(d); dt.setUTCDate(dt.getUTCDate() + n);
  return dt.toISOString().slice(0, 10);
}
export function todayUTC(now = new Date()): string { return now.toISOString().slice(0, 10); }
export function localDate(timeZone: string, now = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone, year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(now);
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((entry) => entry.type === type)?.value;
  return `${part("year")}-${part("month")}-${part("day")}`;
}
/** Nights occupied by a stay: checkIn inclusive, checkOut exclusive. */
export function nightsBetween(checkIn: string, checkOut: string): string[] {
  parseDateUTC(checkIn); parseDateUTC(checkOut);
  if (checkOut <= checkIn) throw new Error("checkOut must be after checkIn");
  const out: string[] = [];
  for (let d = checkIn; d < checkOut; d = addDays(d, 1)) {
    out.push(d);
    if (out.length > 90) throw new Error("Stay too long (max 90 nights)");
  }
  return out;
}
/** Half-open overlap: adjacent stays (a.checkOut === b.checkIn) do NOT overlap. */
export function overlapsHalfOpen(aIn: string, aOut: string, bIn: string, bOut: string): boolean {
  return aIn < bOut && bIn < aOut;
}
export function daysBetween(from: string, to: string): number {
  return Math.round((parseDateUTC(to).getTime() - parseDateUTC(from).getTime()) / 86400000);
}

// ---------- Money (integer paise) ----------
export const rupeesToPaise = (r: number) => Math.round(r * 100);
export const paiseToRupees = (p: number) => Math.round(p) / 100;
export const formatPaise = (p: number) => (Math.round(p) / 100).toFixed(2);

// ---------- Pricing v1 (CONTRACT.md) ----------
export interface PricingInput {
  /** base nightly rate per room, in paise, possibly varying by date */
  basePaiseForNight: (date: string) => number;
  /** 0..1 occupancy ratio for that room type that night (before this booking) */
  occupancyForNight?: (date: string) => number;
  checkIn: string; checkOut: string; guests: number; rooms: number; promoCode?: string | null;
}
export function seasonalMultiplier(date: string): number {
  const m = Number(date.slice(5, 7));
  if (m === 12 || m === 1) return 1.25;
  if (m >= 4 && m <= 6) return 1.10;
  return 1;
}
export function isWeekendNight(date: string): boolean {
  const dow = parseDateUTC(date).getUTCDay(); // 0 Sun .. 6 Sat
  return dow === 0 || dow === 6;
}
export function computeQuote(input: PricingInput): Quote {
  const dates = nightsBetween(input.checkIn, input.checkOut);
  const extraGuests = Math.max(0, input.guests - 2 * input.rooms);
  const nights: QuoteNight[] = dates.map((date) => {
    const base = input.basePaiseForNight(date);
    const weekend = isWeekendNight(date);
    const seasonal = seasonalMultiplier(date);
    const occ = input.occupancyForNight ? input.occupancyForNight(date) : 0;
    const occSurcharge = occ > 0.7;
    let adjusted = base * seasonal;
    if (weekend) adjusted *= 1.15;
    if (occSurcharge) adjusted *= 1.12;
    const adjustedPaise = Math.round(adjusted);
    const extraGuestPaise = extraGuests * 80000; // ₹800/night per extra guest
    return {
      date, basePaise: base, adjustedPaise, weekend, seasonalMultiplier: seasonal,
      occupancySurcharge: occSurcharge, extraGuestPaise,
      lineTotalPaise: (adjustedPaise + extraGuestPaise) * input.rooms,
    };
  });
  const roomSubtotalPaise = nights.reduce((s, n) => s + n.lineTotalPaise, 0);
  const promo = input.promoCode?.toUpperCase() ?? null;
  const discountPaise = promo === "TRIP10" ? Math.min(Math.round(roomSubtotalPaise * 0.10), 300000) : 0;
  const taxable = roomSubtotalPaise - discountPaise;
  const taxesPaise = Math.round(taxable * 0.12);       // GST 12%
  const serviceFeePaise = Math.round(taxable * 0.05);  // service fee 5%
  const totalPaise = taxable + taxesPaise + serviceFeePaise;
  return {
    currency: "INR", nights, nightCount: dates.length, rooms: input.rooms, guests: input.guests,
    roomSubtotalPaise, discountPaise, promoCode: discountPaise > 0 ? promo : null,
    taxesPaise, serviceFeePaise, totalPaise,
    roomSubtotal: paiseToRupees(roomSubtotalPaise), discount: paiseToRupees(discountPaise),
    taxes: paiseToRupees(taxesPaise), serviceFee: paiseToRupees(serviceFeePaise),
    total: paiseToRupees(totalPaise),
  };
}
/** Cancellation: >7d free, 3-7d 25%, 1-3d 50%, <1d 100% of room total; taxes/fees refunded proportionally. */
export function cancellationCalc(opts: {
  checkIn: string; today: string; roomSubtotalPaise: number; totalPaise: number;
}): { daysBefore: number; feePercent: number; feePaise: number; refundPaise: number } {
  const daysBefore = daysBetween(opts.today, opts.checkIn);
  const feePercent = daysBefore > 7 ? 0 : daysBefore >= 3 ? 25 : daysBefore >= 1 ? 50 : 100;
  const feePaise = Math.round(opts.roomSubtotalPaise * feePercent / 100);
  // proportional refund of everything (incl. taxes/fees) minus the room-fee share
  const refundPaise = Math.max(0, Math.round(opts.totalPaise * (1 - feePercent / 100)));
  return { daysBefore, feePercent, feePaise, refundPaise };
}

// ---------- State machines ----------
export const HOLD_TRANSITIONS: Record<HoldStatus, HoldStatus[]> = {
  ACTIVE: ["CONSUMED", "EXPIRED", "RELEASED"], CONSUMED: [], EXPIRED: [], RELEASED: [],
};
export const RESERVATION_TRANSITIONS: Record<ReservationStatus, ReservationStatus[]> = {
  PENDING_PAYMENT: ["CONFIRMED", "CANCELLED", "PAYMENT_FAILED", "EXPIRED"],
  PAYMENT_FAILED: ["PENDING_PAYMENT", "CONFIRMED", "CANCELLED", "EXPIRED"],
  CONFIRMED: ["CHECKED_IN", "CANCELLED"],
  CHECKED_IN: ["CHECKED_OUT"],
  CHECKED_OUT: [], CANCELLED: [], EXPIRED: [],
};
export const PAYMENT_TRANSITIONS: Record<PaymentStatus, PaymentStatus[]> = {
  PENDING: ["SUCCEEDED", "FAILED"], SUCCEEDED: ["REFUNDED", "PARTIALLY_REFUNDED"],
  PARTIALLY_REFUNDED: ["REFUNDED"], FAILED: [], REFUNDED: [],
};
export const REFUND_TRANSITIONS: Record<RefundStatus, RefundStatus[]> = {
  PENDING: ["SUCCEEDED", "FAILED"], SUCCEEDED: [], FAILED: [],
};
export class InvalidTransitionError extends Error {
  code = "INVALID_TRANSITION";
  constructor(public entity: string, public from: string, public to: string) {
    super(`Invalid ${entity} transition ${from} -> ${to}`);
  }
}
export function assertTransition<S extends string>(
  table: Record<S, S[]>, entity: string, from: S, to: S,
): void {
  if (from === to) return; // idempotent no-op
  if (!table[from]?.includes(to)) throw new InvalidTransitionError(entity, from, to);
}

// ---------- Zod schemas ----------
export const dateString = z.string().refine((value) => {
  try { parseDateUTC(value); return true; } catch { return false; }
}, "date must be a valid YYYY-MM-DD calendar day");
export const loginSchema = z.object({ email: z.string().email(), password: z.string().min(1) });
export const refreshSchema = z.object({ refreshToken: z.string().min(10) });
export const quoteSchema = z.object({
  propertyId: z.string().min(1), roomTypeId: z.string().min(1),
  checkIn: dateString, checkOut: dateString,
  guests: z.number().int().min(1).max(16), rooms: z.number().int().min(1).max(8),
  promoCode: z.string().max(32).optional().nullable(),
}).refine((v) => v.checkOut > v.checkIn, { message: "checkOut must be after checkIn" });
export const holdSchema = quoteSchema; // same fields; promoCode optional
export const reservationSchema = z.object({
  holdId: z.string().min(1),
  guest: z.object({
    name: z.string().min(1).max(120), email: z.string().email(),
    phone: z.string().min(5).max(20),
  }),
});
export const paymentSchema = z.object({
  reservationId: z.string().min(1),
  method: z.literal("sandbox_card").default("sandbox_card"),
  simulate: z.enum(["success", "failure"]).default("success"),
});
export const webhookSchema = z.object({
  providerRef: z.string().min(1), eventId: z.string().min(1),
  status: z.enum(["success", "failure", "succeeded", "failed"]),
  amount: z.number().nonnegative(), currency: z.string().length(3).default("INR"),
  reservationId: z.string().optional(),
});
export const inventoryPatchSchema = z.object({
  propertyId: z.string().min(1), roomTypeId: z.string().min(1), date: dateString,
  available: z.number().int().min(0).max(1000).optional(),
  rate: z.number().positive().max(1000000).optional(),
}).refine((v) => v.available !== undefined || v.rate !== undefined, { message: "available or rate required" });
export const supportCaseSchema = z.object({
  reservationId: z.string().optional().nullable(),
  subject: z.string().min(1).max(200), description: z.string().max(2000).optional().default(""),
  priority: z.enum(["LOW", "MEDIUM", "HIGH", "URGENT"]).default("MEDIUM"),
});
export type LoginInput = z.infer<typeof loginSchema>;
export type QuoteInput = z.infer<typeof quoteSchema>;
export type HoldInput = z.infer<typeof holdSchema>;
