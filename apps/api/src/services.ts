import { formatPaise, nightsBetween, paiseToRupees, PricingInput, Quote } from "@tripsphere/shared";
import { z } from "zod";

export class ServiceError extends Error {
  constructor(readonly service: string, readonly code: "UNAVAILABLE" | "INVALID_PROMO" = "UNAVAILABLE") {
    super(service + " service " + (code === "UNAVAILABLE" ? "unavailable" : "rejected the promo code"));
  }
}

async function post<T>(service: string, url: string, route: string, input: unknown, schema: z.ZodType<T>, requestId?: string) {
  try {
    const response = await fetch(new URL(route, url), {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-service-token": process.env.SERVICE_TOKEN ?? "dev-service-token",
        ...(requestId ? { "x-request-id": requestId } : {}),
      },
      redirect: "error",
      body: JSON.stringify(input),
      signal: AbortSignal.timeout(2500),
    });
    const envelope = await response.json() as { success?: boolean; data?: unknown; error?: { message?: string } };
    if (service === "pricing" && response.status === 400 && envelope.error?.message?.startsWith("unknown promo code")) {
      throw new ServiceError(service, "INVALID_PROMO");
    }
    if (!response.ok || envelope.success !== true) throw new ServiceError(service);
    return schema.parse(envelope.data);
  } catch (error) {
    if (error instanceof ServiceError) throw error;
    throw new ServiceError(service);
  }
}

const money = z.string().regex(/^\d{1,10}\.\d{2}$/).transform((value) => Number(value.replace(".", "")));
const quoteSnapshot = z.object({
  rulesVersion: z.string(), currency: z.literal("INR"), checkIn: z.string(), checkOut: z.string(),
  rooms: z.number().int(), guests: z.number().int(), promoCode: z.string().nullable(),
  subtotal: money, promoDiscount: money, gst: money, serviceFee: money, total: money,
  nightlyBreakdown: z.array(z.object({
    date: z.string(), baseRate: money, adjustedRate: money, extraGuestCharge: money, nightTotal: money,
    weekendMultiplier: z.string(), seasonalMultiplier: z.string(), occupancyMultiplier: z.string(),
  })),
});

export async function requestQuote(url: string, input: PricingInput, requestId?: string): Promise<Quote> {
  const nights = nightsBetween(input.checkIn, input.checkOut);
  const result = await post("pricing", url, "/quote", {
    checkIn: input.checkIn, checkOut: input.checkOut, rooms: input.rooms, guests: input.guests,
    promoCode: input.promoCode?.trim() || null,
    baseRate: formatPaise(input.basePaiseForNight(nights[0])),
    nightlyRates: Object.fromEntries(nights.map((day) => [day, formatPaise(input.basePaiseForNight(day))])),
    occupancyRate: Object.fromEntries(nights.map((day) => [day, String(input.occupancyForNight?.(day) ?? 0)])),
  }, quoteSnapshot, requestId);
  if (result.checkIn !== input.checkIn || result.checkOut !== input.checkOut ||
    result.rooms !== input.rooms || result.guests !== input.guests ||
    result.nightlyBreakdown.length !== nights.length ||
    result.nightlyBreakdown.some((night, index) => night.date !== nights[index]) ||
    result.nightlyBreakdown.reduce((sum, night) => sum + night.nightTotal, 0) !== result.subtotal ||
    result.total !== result.subtotal - result.promoDiscount + result.gst + result.serviceFee) {
    throw new ServiceError("pricing");
  }
  return {
    rulesVersion: result.rulesVersion, currency: result.currency, nightCount: nights.length,
    rooms: result.rooms, guests: result.guests, promoCode: result.promoCode,
    nights: result.nightlyBreakdown.map((night) => ({
      date: night.date, basePaise: night.baseRate, adjustedPaise: night.adjustedRate,
      extraGuestPaise: night.extraGuestCharge, lineTotalPaise: night.nightTotal,
      weekend: Number(night.weekendMultiplier) > 1, seasonalMultiplier: Number(night.seasonalMultiplier),
      occupancySurcharge: Number(night.occupancyMultiplier) > 1,
    })),
    roomSubtotalPaise: result.subtotal, discountPaise: result.promoDiscount, taxesPaise: result.gst,
    serviceFeePaise: result.serviceFee, totalPaise: result.total, roomSubtotal: paiseToRupees(result.subtotal),
    discount: paiseToRupees(result.promoDiscount), taxes: paiseToRupees(result.gst),
    serviceFee: paiseToRupees(result.serviceFee), total: paiseToRupees(result.total),
  };
}

const ranking = z.array(z.object({ id: z.string(), score: z.number(), reasons: z.array(z.string()) }));

export function rankProperties(url: string, properties: unknown[], amenities: string[], requestId?: string, budget = false) {
  const weights = budget ? { price: 0.5, rating: 0.3, popularity: 0.1, amenities: 0.05, availability: 0.05 } : undefined;
  return post("search", url, "/rank", { properties, amenities, weights, onlyAvailable: false, limit: 100 }, ranking, requestId);
}
