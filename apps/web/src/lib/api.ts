// API client with graceful synthetic fallback. Every screen must work standalone
// when the API at NEXT_PUBLIC_API_URL (default http://localhost:4100/api/v1) is unreachable.
import { PROPERTIES, DESTINATIONS, propertyById, type Property, type Destination, type Booking, seedBookings } from './data';

export const API_BASE = (process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4100/api/v1').replace(/\/$/, '');
export const OFFLINE_DEMO = process.env.NEXT_PUBLIC_OFFLINE_DEMO === 'true';

export interface AuthState { token: string; refreshToken?: string; role: string; name: string; email: string; demo?: boolean }

const ls = () => (typeof window === 'undefined' ? null : window.localStorage);
export function load<T>(key: string, fallback: T): T {
  try { const raw = ls()?.getItem(key); return raw ? (JSON.parse(raw) as T) : fallback; } catch { return fallback; }
}
export function save(key: string, value: unknown) { try { ls()?.setItem(key, JSON.stringify(value)); } catch { /* ignore */ } }

export const getAuth = (): AuthState | null => load<AuthState | null>('ts_auth', null);
export const setAuth = (a: AuthState | null) => (a ? save('ts_auth', a) : ls()?.removeItem('ts_auth'));

export const getBookings = (): Booking[] => {
  const existing = load<Booking[] | null>('ts_bookings_v1', null);
  if (existing && Array.isArray(existing) && existing.length) return existing;
  const seed = seedBookings(); save('ts_bookings_v1', seed); return seed;
};
export const saveBookings = (b: Booking[]) => save('ts_bookings_v1', b);

async function fetchTimeout(url: string, init: RequestInit, ms = 3500): Promise<Response> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  try { return await fetch(url, { ...init, signal: ctrl.signal }); } finally { clearTimeout(t); }
}

/** Throws on network error / non-success envelope; callers fall back to synthetic data. */
export async function apiFetch<T = any>(path: string, init: RequestInit = {}): Promise<T> {
  const auth = getAuth();
  const headers: Record<string, string> = { 'Content-Type': 'application/json', ...(init.headers as Record<string, string> | undefined) };
  if (auth?.token && !auth.demo) headers.Authorization = `Bearer ${auth.token}`;
  if (init.method && init.method !== 'GET') headers['Idempotency-Key'] = headers['Idempotency-Key'] || `web-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
  const res = await fetchTimeout(`${API_BASE}${path}`, { ...init, headers });
  const body = await res.json().catch(() => null);
  if (!res.ok || (body && body.success === false)) {
    throw new Error(body?.error?.message || `API ${res.status}`);
  }
  return (body && 'data' in body ? body.data : body) as T;
}

export async function apiReachable(): Promise<boolean> {
  try { await apiFetch('/health'); return true; } catch { return false; }
}

// ---- normalizers: tolerate shape differences from the API builder ----
const num = (v: any, d = 0) => { const n = Number(v); return Number.isFinite(n) ? n : d; };
export function normalizeProperty(raw: any): Property {
  const local = raw?.id ? propertyById(String(raw.id)) : undefined;
  const base: Property = local ?? PROPERTIES[0];
  if (!raw || typeof raw !== 'object') return base;
  const roomsRaw = raw.rooms || raw.roomTypes || raw.room_types;
  return {
    ...base,
    id: String(raw.id ?? base.id),
    name: raw.name || raw.title || base.name,
    destinationId: raw.destinationId || raw.destination_id || raw.destination?.id || base.destinationId,
    city: raw.city || raw.destination?.name || base.city,
    type: raw.type || raw.propertyType || base.type,
    stars: num(raw.stars ?? raw.starRating, base.stars),
    rating: num(raw.rating ?? raw.reviewScore, base.rating),
    reviewCount: num(raw.reviewCount ?? raw.reviewsCount, base.reviewCount),
    price: num(raw.price ?? raw.basePrice ?? raw.nightlyPrice ?? raw.minPrice ?? raw.pricePerNight, base.price),
    image: raw.image || raw.imageUrl || raw.images?.[0] || base.image,
    gallery: Array.isArray(raw.gallery) && raw.gallery.length ? raw.gallery : Array.isArray(raw.images) && raw.images.length ? raw.images : base.gallery,
    amenities: Array.isArray(raw.amenities) && raw.amenities.length ? raw.amenities.map(String) : base.amenities,
    lat: num(raw.lat ?? raw.latitude, base.lat), lng: num(raw.lng ?? raw.longitude, base.lng),
    cancellation: raw.cancellation || raw.cancellationPolicy || base.cancellation,
    description: raw.description || base.description,
    address: raw.address || base.address,
    rooms: Array.isArray(roomsRaw) && roomsRaw.length
      ? roomsRaw.map((r: any, i: number) => ({
          id: String(r.id ?? base.rooms[i % base.rooms.length].id),
          name: r.name || base.rooms[i % base.rooms.length].name,
          capacity: num(r.capacity ?? r.maxGuests, base.rooms[i % base.rooms.length].capacity),
          sizeSqft: num(r.sizeSqft ?? r.size, base.rooms[i % base.rooms.length].sizeSqft),
          bed: r.bed || r.bedType || base.rooms[i % base.rooms.length].bed,
          basePrice: num(r.basePrice ?? r.baseRate ?? r.price ?? r.nightlyPrice ?? r.rate, base.rooms[i % base.rooms.length].basePrice),
          available: num(r.available ?? r.availableRooms ?? r.inventory, base.rooms[i % base.rooms.length].available),
          cancellation: r.cancellation || base.rooms[i % base.rooms.length].cancellation,
          breakfast: Boolean(r.breakfast ?? base.rooms[i % base.rooms.length].breakfast),
          perks: Array.isArray(r.perks) ? r.perks : base.rooms[i % base.rooms.length].perks,
        }))
      : base.rooms,
  };
}
export const normalizeDestination = (raw: any): Destination => {
  const local = DESTINATIONS.find((d) => d.id === raw?.id);
  return { ...(local ?? DESTINATIONS[0]), id: String(raw?.id ?? local?.id), name: raw?.name || local?.name || 'Destination', image: raw?.image || raw?.imageUrl || local?.image || DESTINATIONS[0].image };
};

export function normalizeBooking(raw: any): Booking {
  const property = propertyById(raw.propertyId);
  const paidPaise = (raw.payments ?? []).reduce((sum: number, payment: any) =>
    ['SUCCEEDED', 'PARTIALLY_REFUNDED', 'REFUNDED'].includes(payment.status) ? sum + payment.amountPaise : sum, 0);
  return {
    id: raw.id, reference: raw.reference, propertyId: raw.propertyId,
    propertyName: raw.propertyName ?? property?.name ?? raw.propertyId,
    city: raw.destinationName ?? DESTINATIONS.find((destination) => destination.id === raw.destinationId)?.name ?? property?.city ?? '',
    roomName: raw.roomTypeName ?? raw.roomTypeId, guestName: raw.guest?.name ?? '',
    email: raw.guest?.email ?? '', phone: raw.guest?.phone ?? '',
    checkIn: raw.checkIn, checkOut: raw.checkOut, guests: raw.guests, rooms: raw.rooms, status: raw.status,
    total: raw.quote?.total ?? raw.total ?? 0, roomTotal: raw.quote?.roomSubtotal ?? 0,
    paid: paidPaise / 100, paymentMethod: 'Sandbox card', createdAt: raw.createdAt,
    ...(raw.cancellation ? { refund: raw.cancellation.refundPaise / 100, cancellationFee: raw.cancellation.feePaise / 100 } : {}),
  };
}

export interface FetchResult<T> { data: T; fromApi: boolean }

/** GET with synthetic fallback; reports whether live API data was used. */
export async function getWithFallback<T>(path: string, fallback: () => T, map?: (raw: any) => T): Promise<FetchResult<T>> {
  try {
    const raw = await apiFetch(path);
    return { data: map ? map(raw) : (raw as T), fromApi: true };
  } catch {
    return { data: fallback(), fromApi: false };
  }
}

/** Best-effort mutation: tries API, always resolves so local state can proceed in demo mode. */
export async function mutate<T = any>(path: string, init: RequestInit): Promise<{ ok: boolean; data?: T; error?: string }> {
  try { return { ok: true, data: await apiFetch<T>(path, init) }; }
  catch (e: any) { return { ok: false, error: e?.message || 'API unreachable' }; }
}
