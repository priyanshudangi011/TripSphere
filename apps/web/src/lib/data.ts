// TripSphere synthetic demo data + pricing rules (CONTRACT.md v1).
// Everything here is invented demo inventory — not real booking inventory.

export type Role = 'TRAVELER' | 'PROPERTY_MANAGER' | 'SUPPORT_AGENT' | 'PLATFORM_ADMIN';

export interface DemoAccount { email: string; password: string; role: Role; name: string; label: string; blurb: string; home: string }
export const DEMO_ACCOUNTS: DemoAccount[] = [
  { email: 'traveler@tripsphere.demo', password: 'Demo@1234', role: 'TRAVELER', name: 'Aarav Mehta', label: 'Traveler', blurb: 'Trips, wishlist, refunds & profile', home: '/traveler' },
  { email: 'manager@tripsphere.demo', password: 'Demo@1234', role: 'PROPERTY_MANAGER', name: 'Meera Kapoor', label: 'Property Manager', blurb: 'Inventory, rates, bookings & KPIs (prop-01…08)', home: '/manager' },
  { email: 'support@tripsphere.demo', password: 'Demo@1234', role: 'SUPPORT_AGENT', name: 'Rohan Shah', label: 'Support Agent', blurb: 'Cases, reconciliation & escalations', home: '/support' },
  { email: 'admin@tripsphere.demo', password: 'Demo@1234', role: 'PLATFORM_ADMIN', name: 'Priya Nair', label: 'Platform Admin', blurb: 'Partners, users, jobs & audit', home: '/admin' },
];
export const roleHome = (r?: Role | null) => DEMO_ACCOUNTS.find((a) => a.role === r)?.home ?? '/';

const img = (id: string, w = 1200) => `https://images.unsplash.com/${id}?auto=format&fit=crop&w=${w}&q=80`;

export interface Destination { id: string; name: string; state: string; tagline: string; image: string; lat: number; lng: number }
export const DESTINATIONS: Destination[] = [
  { id: 'dest-goa', name: 'Goa', state: 'Goa', tagline: 'Beaches, shacks & slow sunsets', image: img('photo-1512343879784-a960bf40e7f2'), lat: 15.2993, lng: 74.124 },
  { id: 'dest-jaipur', name: 'Jaipur', state: 'Rajasthan', tagline: 'Palaces and pink-city bazaars', image: img('photo-1477587458883-47145ed94245'), lat: 26.9124, lng: 75.7873 },
  { id: 'dest-udaipur', name: 'Udaipur', state: 'Rajasthan', tagline: 'Lake palaces & marble ghats', image: img('photo-1599661046289-e31897846e41'), lat: 24.5854, lng: 73.7125 },
  { id: 'dest-manali', name: 'Manali', state: 'Himachal Pradesh', tagline: 'Pine forests under the Pir Panjal', image: img('photo-1506905925346-21bda4d32df4'), lat: 32.2396, lng: 77.1887 },
  { id: 'dest-kerala', name: 'Kochi (Kerala)', state: 'Kerala', tagline: 'Backwaters, spice & Chinese nets', image: img('photo-1602216056096-3b40cc0c9944'), lat: 9.9312, lng: 76.2673 },
  { id: 'dest-mumbai', name: 'Mumbai', state: 'Maharashtra', tagline: 'Sea link skylines & street food', image: img('photo-1570168007204-dfb528c6958f'), lat: 19.076, lng: 72.8777 },
  { id: 'dest-delhi', name: 'New Delhi', state: 'Delhi', tagline: 'Monuments, markets & museums', image: img('photo-1587474260584-136574528ed5'), lat: 28.6139, lng: 77.209 },
  { id: 'dest-bengaluru', name: 'Bengaluru', state: 'Karnataka', tagline: 'Garden city tech & filter coffee', image: img('photo-1596176530529-78163a4f7af2'), lat: 12.9716, lng: 77.5946 },
  { id: 'dest-varanasi', name: 'Varanasi', state: 'Uttar Pradesh', tagline: 'Ghats and dawn on the Ganga', image: img('photo-1561361513-2d000a50f0dc'), lat: 25.3176, lng: 82.9739 },
  { id: 'dest-rishikesh', name: 'Rishikesh', state: 'Uttarakhand', tagline: 'Yoga, rapids & river light', image: img('photo-1583089892943-e02e5b017b6a'), lat: 30.0869, lng: 78.2676 },
  { id: 'dest-pondicherry', name: 'Pondicherry', state: 'Puducherry', tagline: 'French quarter & quiet promenades', image: img('photo-1582510003544-4d00b7f74220'), lat: 11.9416, lng: 79.8083 },
  { id: 'dest-andaman', name: 'Port Blair (Andaman)', state: 'Andaman & Nicobar', tagline: 'Coral reefs & island ferries', image: img('photo-1507525428034-b723cf961d3e'), lat: 11.6234, lng: 92.7265 },
];

export type Cancellation = 'Free cancellation' | 'Partial refund' | 'Non-refundable';
export interface RoomType {
  id: string; name: string; capacity: number; sizeSqft: number; bed: string;
  basePrice: number; available: number; cancellation: Cancellation; breakfast: boolean; perks: string[];
}
export interface Property {
  id: string; name: string; destinationId: string; city: string; type: string;
  stars: number; rating: number; reviewCount: number; price: number; // lowest nightly, INR
  image: string; gallery: string[]; amenities: string[]; lat: number; lng: number;
  cancellation: Cancellation; description: string; address: string; occupancy: number; // 0..1
  featured: boolean; collections: string[]; rooms: RoomType[]; approval?: 'Approved' | 'Pending' | 'Suspended';
}

const HOTEL_IMGS = [
  'photo-1566073771259-6a8506099945', 'photo-1582719478250-c89cae4dc85b', 'photo-1571896349842-33c89424de2d',
  'photo-1520250497591-112f2f40a3f4', 'photo-1551882547-ff40c63fe5fa', 'photo-1445019980597-93fa8acb246c',
  'photo-1590490360182-c33d57733427', 'photo-1611892440504-42a792e24d32', 'photo-1591088398332-8a7791972843',
  'photo-1540541338287-41700207dee6', 'photo-1542314831-068cd1dbfeeb', 'photo-1512917774080-9991f1c4c750',
  'photo-1578683010236-d716f9a3f461', 'photo-1566665797739-1674de7a421a', 'photo-1595526114035-0d45ed16cfbf',
  'photo-1631049307264-da0ec9d70304', 'photo-1584622650111-993a426fbf0a', 'photo-1602002418816-5c0aeef426aa',
].map((i) => img(i));

export const AMENITY_POOL = ['Free Wi-Fi', 'Pool', 'Spa', 'Gym', 'Restaurant', 'Bar', 'Beach access', 'Breakfast', 'Parking', 'Room service', 'Airport shuttle', 'Pet friendly', 'Workspace', 'Kids club', 'Yoga deck', 'EV charging'];
const TYPES = ['Hotel', 'Resort', 'Boutique stay', 'Homestay', 'Villa', 'Heritage haveli'];

// [destinationId, name, type, stars, basePrice]
const RAW: [string, string, string, number, number][] = [
  ['dest-goa', 'Azure Palms Beach Resort', 'Resort', 5, 8450], ['dest-goa', 'Casa Solmar Boutique Stay', 'Boutique stay', 4, 4920],
  ['dest-goa', 'Tidepool Sands Hotel', 'Hotel', 4, 5680], ['dest-goa', 'Susegad Courtyard Homestay', 'Homestay', 3, 2640],
  ['dest-goa', 'Cliffstone Ocean Villa', 'Villa', 5, 14900],
  ['dest-jaipur', 'Rajwada Crown Heritage Haveli', 'Heritage haveli', 5, 7240], ['dest-jaipur', 'Pinkstone City Hotel', 'Hotel', 4, 3980],
  ['dest-jaipur', 'Amber Courtyard Boutique Stay', 'Boutique stay', 4, 4450], ['dest-jaipur', 'Hawa Breeze Budget Inn', 'Hotel', 3, 1980],
  ['dest-udaipur', 'Lake Pichola Palace Suites', 'Heritage haveli', 5, 11800], ['dest-udaipur', 'Mewar Marble Resort', 'Resort', 5, 8920],
  ['dest-udaipur', 'Ghatside Lantern Homestay', 'Homestay', 3, 2860], ['dest-udaipur', 'Aravalli View Hotel', 'Hotel', 4, 4260],
  ['dest-manali', 'Pinecrest Himalayan Lodge', 'Resort', 4, 5340], ['dest-manali', 'Beas Riverbend Cottages', 'Homestay', 3, 3180],
  ['dest-manali', 'Snowline Peak Hotel', 'Hotel', 4, 6120],
  ['dest-kerala', 'Backwater Lotus Resort', 'Resort', 5, 7860], ['dest-kerala', 'Fort Kochi Spice House', 'Boutique stay', 4, 4120],
  ['dest-kerala', 'Canalbend Ayurveda Retreat', 'Resort', 4, 6580], ['dest-kerala', 'Harbour Lights Hotel', 'Hotel', 3, 2740],
  ['dest-mumbai', 'Marine Drive Skyline Hotel', 'Hotel', 5, 9640], ['dest-mumbai', 'Bandra Loft Boutique Stay', 'Boutique stay', 4, 5890],
  ['dest-mumbai', 'Gateway Courtyard Hotel', 'Hotel', 4, 6720], ['dest-mumbai', 'Andheri Transit Inn', 'Hotel', 3, 3460],
  ['dest-delhi', 'Lutyens Garden Grand', 'Hotel', 5, 8980], ['dest-delhi', 'Old Delhi Haveli Suites', 'Heritage haveli', 4, 4680],
  ['dest-delhi', 'Aerocity Business Hotel', 'Hotel', 4, 5240], ['dest-delhi', 'Connaught Circle Inn', 'Hotel', 3, 3120],
  ['dest-bengaluru', 'Cubbon Park Residences', 'Hotel', 5, 7340], ['dest-bengaluru', 'Indiranagar Design Stay', 'Boutique stay', 4, 4560],
  ['dest-bengaluru', 'Whitefield Tech Suites', 'Hotel', 4, 3980],
  ['dest-varanasi', 'Dashashwamedh Ghat Hotel', 'Hotel', 4, 3840], ['dest-varanasi', 'Kashi Courtyard Homestay', 'Homestay', 3, 2240],
  ['dest-rishikesh', 'Ganga Aarti Riverside Resort', 'Resort', 4, 4980], ['dest-rishikesh', 'Tapovan Yoga Lodge', 'Homestay', 3, 2460],
  ['dest-pondicherry', 'White Town French Villa', 'Villa', 4, 5620], ['dest-pondicherry', 'Promenade Sea Breeze Hotel', 'Hotel', 3, 3280],
  ['dest-andaman', 'Coral Bay Island Resort', 'Resort', 5, 9240], ['dest-andaman', 'Havelock Ferry Lodge', 'Hotel', 3, 3640],
  ['dest-andaman', 'Lagoon Pearl Boutique Stay', 'Boutique stay', 4, 6180],
];

const CANCELLATIONS: Cancellation[] = ['Free cancellation', 'Free cancellation', 'Partial refund', 'Non-refundable'];

function makeRooms(propId: string, base: number, i: number): RoomType[] {
  const c = CANCELLATIONS[i % 4];
  return [
    { id: `rt-${propId}-deluxe`, name: 'Deluxe Room', capacity: 2, sizeSqft: 320 + (i % 5) * 30, bed: '1 king bed', basePrice: base, available: 3 + (i % 7), cancellation: c, breakfast: i % 2 === 0, perks: ['Rain shower', 'Smart TV', 'Tea/coffee maker'] },
    { id: `rt-${propId}-premium`, name: 'Premium View Room', capacity: 3, sizeSqft: 460 + (i % 4) * 40, bed: '1 king + day bed', basePrice: Math.round(base * 1.38), available: 2 + (i % 5), cancellation: 'Free cancellation', breakfast: true, perks: ['View balcony', 'Bathtub', 'Late checkout'] },
    { id: `rt-${propId}-suite`, name: 'Signature Suite', capacity: 4, sizeSqft: 780 + (i % 3) * 90, bed: 'King + living room', basePrice: Math.round(base * 2.05), available: 1 + (i % 3), cancellation: 'Free cancellation', breakfast: true, perks: ['Lounge access', 'Airport transfer', 'Butler on call'] },
  ];
}

export const PROPERTIES: Property[] = RAW.map(([destId, name, type, stars, base], i) => {
  const dest = DESTINATIONS.find((d) => d.id === destId)!;
  const id = `prop-${String(i + 1).padStart(2, '0')}`;
  const jitter = ((i * 37) % 100) / 100 - 0.5;
  const collections: string[] = [];
  if (base <= 3500) collections.push('budget');
  if (stars === 5 || base >= 8500) collections.push('luxury');
  if (i % 3 === 0) collections.push('weekend');
  return {
    id, name, destinationId: destId, city: dest.name.replace(/ \(.*\)/, ''), type, stars,
    rating: Math.round((3.9 + ((i * 13) % 11) / 10) * 10) / 10, // 3.9..4.9
    reviewCount: 120 + ((i * 47) % 1400), price: base,
    image: HOTEL_IMGS[i % HOTEL_IMGS.length],
    gallery: [0, 1, 2, 3].map((k) => HOTEL_IMGS[(i + k * 5) % HOTEL_IMGS.length]),
    amenities: Array.from({ length: 7 }, (_, k) => AMENITY_POOL[(i * 3 + k * 2) % AMENITY_POOL.length]).filter((v, idx, a) => a.indexOf(v) === idx),
    lat: dest.lat + jitter * 0.09, lng: dest.lng + (((i * 53) % 100) / 100 - 0.5) * 0.09,
    cancellation: CANCELLATIONS[i % 4],
    description: `${name} is a synthetic demo ${type.toLowerCase()} in ${dest.name}, created for TripSphere evaluation. Expect ${dest.tagline.toLowerCase()}, warm service, and rooms designed for both slow mornings and busy sightseeing days. All inventory, prices and reviews on this page are simulated.`,
    address: `${12 + i}, Demo Nagar Road, ${dest.name}, ${dest.state} (synthetic address)`,
    occupancy: 0.42 + ((i * 17) % 50) / 100,
    featured: i % 5 === 0, collections, rooms: makeRooms(id, base, i),
    approval: i % 11 === 10 ? 'Pending' : 'Approved',
  };
});

export const propertyById = (id: string) => PROPERTIES.find((p) => p.id === id);
export const destinationById = (id: string) => DESTINATIONS.find((d) => d.id === id);

// ---------- dates & money ----------
export const inr = (n: number) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(Math.round(n));
export const inr2 = (n: number) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n);
export const isoDate = (d: Date) => d.toISOString().slice(0, 10);
export const addDays = (iso: string, days: number) => { const d = new Date(iso + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + days); return isoDate(d); };
export const todayIso = () => isoDate(new Date());
export const nightsBetween = (a: string, b: string) => Math.max(0, Math.round((Date.parse(b) - Date.parse(a)) / 86400000));
export const prettyDate = (iso?: string) => iso ? new Date(iso + (iso.length === 10 ? 'T00:00:00' : '')).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '—';

// ---------- pricing (CONTRACT v1) ----------
export interface QuoteNight { date: string; rate: number; notes: string[] }
export interface Quote {
  nights: QuoteNight[]; nightCount: number; roomTotal: number; extraGuestFee: number;
  discount: number; taxes: number; serviceFee: number; total: number; promoApplied?: string;
}
export function quoteFor(p: Property, room: RoomType, checkIn: string, checkOut: string, guests = 2, rooms = 1, promoCode?: string): Quote {
  const count = Math.max(1, nightsBetween(checkIn, checkOut));
  const nights: QuoteNight[] = [];
  for (let i = 0; i < count; i++) {
    const date = addDays(checkIn, i);
    const d = new Date(date + 'T00:00:00Z');
    let rate = room.basePrice; const notes: string[] = [];
    const dow = d.getUTCDay();
    if (dow === 0 || dow === 6) { rate *= 1.15; notes.push('Weekend +15%'); }
    const m = d.getUTCMonth() + 1;
    if (m === 12 || m === 1) { rate *= 1.25; notes.push('Seasonal +25%'); }
    else if (m >= 4 && m <= 6) { rate *= 1.10; notes.push('Seasonal +10%'); }
    if (p.occupancy > 0.7) { rate *= 1.12; notes.push('High occupancy +12%'); }
    nights.push({ date, rate: Math.round(rate * 100) / 100, notes });
  }
  const roomTotal = nights.reduce((s, n) => s + n.rate, 0) * rooms;
  const extraGuestFee = Math.max(0, guests - 2 * rooms) * 800 * count;
  const subtotal = roomTotal + extraGuestFee;
  const discount = promoCode?.trim().toUpperCase() === 'TRIP10' ? Math.min(3000, subtotal * 0.10) : 0;
  const taxable = subtotal - discount;
  const taxes = taxable * 0.12; const serviceFee = taxable * 0.05;
  const r2 = (n: number) => Math.round(n * 100) / 100;
  return { nights, nightCount: count, roomTotal: r2(roomTotal), extraGuestFee, discount: r2(discount), taxes: r2(taxes), serviceFee: r2(serviceFee), total: r2(taxable + taxes + serviceFee), promoApplied: discount ? 'TRIP10' : undefined };
}

/** Cancellation policy: >7d free, 3–7d 25%, 1–3d 50%, <1d 100% of room total; taxes refunded proportionally. */
export function cancellationCalc(checkIn: string, roomTotal: number, total: number) {
  const days = (Date.parse(checkIn) - Date.now()) / 86400000;
  const pct = days > 7 ? 0 : days >= 3 ? 25 : days >= 1 ? 50 : 100;
  const fee = Math.round(roomTotal * pct) / 100;
  return { daysLeft: Math.floor(days), pct, fee, refund: Math.max(0, Math.round((total - fee) * 100) / 100) };
}

// ---------- search filtering (fallback + client refinement) ----------
export interface SearchFilters {
  q?: string; destination?: string; minPrice?: number; maxPrice?: number; type?: string;
  amenities?: string[]; stars?: number; minRating?: number; cancellation?: string; sort?: string;
}
export function filterProperties(list: Property[], f: SearchFilters, preserveOrder = false): Property[] {
  let out = list.filter((p) => {
    if (f.destination && p.destinationId !== f.destination && p.city.toLowerCase() !== f.destination.toLowerCase()) return false;
    if (f.q && !`${p.name} ${p.city} ${p.type}`.toLowerCase().includes(f.q.toLowerCase())) return false;
    if (f.minPrice != null && p.price < f.minPrice) return false;
    if (f.maxPrice != null && p.price > f.maxPrice) return false;
    if (f.type && p.type !== f.type) return false;
    if (f.stars && p.stars < f.stars) return false;
    if (f.minRating && p.rating < f.minRating) return false;
    if (f.cancellation && p.cancellation !== f.cancellation) return false;
    if (f.amenities?.length && !f.amenities.every((a) => p.amenities.includes(a))) return false;
    return true;
  });
  if (preserveOrder) return out;
  if (f.sort === 'price_asc') out = [...out].sort((a, b) => a.price - b.price);
  else if (f.sort === 'price_desc') out = [...out].sort((a, b) => b.price - a.price);
  else if (f.sort === 'rating') out = [...out].sort((a, b) => b.rating - a.rating);
  else out = [...out].sort((a, b) => (b.rating * Math.log10(b.reviewCount + 10)) - (a.rating * Math.log10(a.reviewCount + 10)));
  return out;
}

// ---------- reviews ----------
const REVIEWERS = ['Ananya S.', 'Vikram R.', 'Sneha K.', 'Arjun P.', 'Kavya M.', 'Rahul D.', 'Ishita B.', 'Nikhil T.'];
const REVIEW_TEXT = [
  'Spotless rooms, generous breakfast and staff who remembered our names. Would happily return.',
  'Great location for sightseeing; the pool at sunset was the highlight of our trip.',
  'Check-in took two minutes. Wi-Fi held up for work calls, bed was very comfortable.',
  'Lovely property overall — ask for a higher floor for the best view.',
  'Food was excellent and the team arranged a late checkout without any fuss.',
  'Good value for the area. Rooms are compact but thoughtfully designed.',
];
export function reviewsFor(p: Property) {
  const seed = parseInt(p.id.slice(5), 10) || 1;
  return Array.from({ length: 4 }, (_, i) => ({
    id: `${p.id}-rev-${i}`, author: REVIEWERS[(seed + i * 3) % REVIEWERS.length],
    rating: Math.min(5, Math.max(3.5, p.rating + ((seed + i) % 3 - 1) * 0.3)),
    date: addDays(todayIso(), -12 - ((seed * (i + 2)) % 90)),
    title: ['Wonderful stay', 'Great value', 'Comfortable & calm', 'Highly recommended'][i % 4],
    text: REVIEW_TEXT[(seed + i * 2) % REVIEW_TEXT.length], synthetic: true,
  }));
}

// ---------- bookings & ops seed data ----------
export type BookingStatus = 'CONFIRMED' | 'PENDING_PAYMENT' | 'COMPLETED' | 'CANCELLED' | 'CHECKED_IN' | 'CHECKED_OUT' | 'NO_SHOW';
export interface Booking {
  id: string; reference: string; propertyId: string; propertyName: string; city: string; roomName: string;
  guestName: string; email: string; phone: string; checkIn: string; checkOut: string; guests: number; rooms: number;
  status: BookingStatus; roomTotal: number; total: number; paid: number; refund?: number; cancellationFee?: number;
  createdAt: string; paymentMethod: string; notes?: string; promo?: string;
}
export function seedBookings(): Booking[] {
  const t = todayIso();
  const mk = (i: number, propIdx: number, guest: string, email: string, inOff: number, len: number, status: BookingStatus, guests = 2): Booking => {
    const p = PROPERTIES[propIdx % PROPERTIES.length]; const room = p.rooms[i % 3];
    const checkIn = addDays(t, inOff); const checkOut = addDays(checkIn, len);
    const q = quoteFor(p, room, checkIn, checkOut, guests, 1, i % 4 === 0 ? 'TRIP10' : undefined);
    return {
      id: `bk-${String(i + 1).padStart(3, '0')}`, reference: `TS-${(202600 + i * 137).toString(36).toUpperCase()}-${i + 1}`,
      propertyId: p.id, propertyName: p.name, city: p.city, roomName: room.name, guestName: guest, email,
      phone: `+91 98${String(10000000 + i * 123457).slice(0, 8)}`, checkIn, checkOut, guests, rooms: 1, status,
      roomTotal: q.roomTotal, total: q.total, paid: status === 'PENDING_PAYMENT' ? 0 : q.total,
      refund: status === 'CANCELLED' ? Math.round(q.total * 0.75) : undefined,
      cancellationFee: status === 'CANCELLED' ? Math.round(q.roomTotal * 0.25) : undefined,
      createdAt: addDays(t, inOff - 14), paymentMethod: 'Sandbox card •••• 4242', promo: q.promoApplied,
    };
  };
  return [
    mk(0, 0, 'Aarav Mehta', 'traveler@tripsphere.demo', 12, 3, 'CONFIRMED'),
    mk(1, 10, 'Aarav Mehta', 'traveler@tripsphere.demo', 34, 2, 'CONFIRMED', 3),
    mk(2, 5, 'Aarav Mehta', 'traveler@tripsphere.demo', -21, 2, 'COMPLETED'),
    mk(3, 20, 'Aarav Mehta', 'traveler@tripsphere.demo', -48, 1, 'CANCELLED'),
    mk(4, 1, 'Divya Nair', 'divya@example.demo', 0, 2, 'CHECKED_IN'),
    mk(5, 2, 'Kabir Malhotra', 'kabir@example.demo', 1, 3, 'CONFIRMED', 4),
    mk(6, 3, 'Sara Thomas', 'sara@example.demo', 4, 2, 'CONFIRMED'),
    mk(7, 6, 'Manav Gupta', 'manav@example.demo', -2, 3, 'CHECKED_IN'),
    mk(8, 7, 'Priya Sharma', 'priya.s@example.demo', 6, 2, 'PENDING_PAYMENT'),
    mk(9, 4, 'Rohan Verma', 'rohan.v@example.demo', -9, 2, 'COMPLETED'),
    mk(10, 12, 'Meera Joshi', 'meera.j@example.demo', 9, 4, 'CONFIRMED', 3),
    mk(11, 15, 'Aditya Rao', 'aditya@example.demo', -15, 2, 'CANCELLED'),
    mk(12, 24, 'Naina Kapoor', 'naina@example.demo', 15, 2, 'CONFIRMED'),
    mk(13, 30, 'Farhan Ali', 'farhan@example.demo', -30, 3, 'COMPLETED'),
    mk(14, 37, 'Lakshmi Iyer', 'lakshmi@example.demo', 20, 3, 'CONFIRMED'),
    mk(15, 8, 'Dev Patel', 'dev@example.demo', 2, 1, 'CONFIRMED'),
  ];
}

export interface SupportCase { id: string; reference: string; subject: string; guest: string; status: 'Open' | 'In progress' | 'Escalated' | 'Resolved'; priority: 'Low' | 'Medium' | 'High'; assignee: string; createdAt: string; notes: string[] }
export const seedCases = (): SupportCase[] => [
  { id: 'case-1', reference: 'TS-DEMO-5', subject: 'Early check-in request', guest: 'Divya Nair', status: 'Open', priority: 'Medium', assignee: 'Rohan Shah', createdAt: addDays(todayIso(), -1), notes: ['Guest arriving on morning flight.'] },
  { id: 'case-2', reference: 'TS-DEMO-12', subject: 'Refund not reflected', guest: 'Aditya Rao', status: 'Escalated', priority: 'High', assignee: 'Rohan Shah', createdAt: addDays(todayIso(), -3), notes: ['Bank says 5–7 business days.', 'Escalated to payments desk.'] },
  { id: 'case-3', reference: 'TS-DEMO-9', subject: 'Payment link expired', guest: 'Priya Sharma', status: 'In progress', priority: 'High', assignee: 'Unassigned', createdAt: todayIso(), notes: [] },
  { id: 'case-4', reference: 'TS-DEMO-11', subject: 'Extra bed for child', guest: 'Meera Joshi', status: 'Resolved', priority: 'Low', assignee: 'Rohan Shah', createdAt: addDays(todayIso(), -5), notes: ['Property confirmed extra bed at no charge.'] },
];

export interface PlatformUser { id: string; name: string; email: string; role: Role; status: 'Active' | 'Suspended'; joined: string }
export const seedUsers = (): PlatformUser[] => [
  ...DEMO_ACCOUNTS.map((a, i) => ({ id: `user-${i + 1}`, name: a.name, email: a.email, role: a.role, status: 'Active' as const, joined: '2026-11-02' })),
  { id: 'user-5', name: 'Divya Nair', email: 'divya@example.demo', role: 'TRAVELER', status: 'Active', joined: '2026-11-18' },
  { id: 'user-6', name: 'Kabir Malhotra', email: 'kabir@example.demo', role: 'TRAVELER', status: 'Active', joined: '2026-12-01' },
  { id: 'user-7', name: 'Sara Thomas', email: 'sara@example.demo', role: 'PROPERTY_MANAGER', status: 'Active', joined: '2026-10-22' },
  { id: 'user-8', name: 'Spammy Account', email: 'spam@example.demo', role: 'TRAVELER', status: 'Suspended', joined: '2026-12-10' },
];

export const NOTIFICATIONS_SEED = [
  { id: 'n1', title: 'Booking confirmed', body: 'Your Goa stay is confirmed. Check-in instructions are in your itinerary.', time: '2h ago', read: false },
  { id: 'n2', title: 'Price drop alert', body: 'Lake Pichola Palace Suites dropped 8% for your saved dates.', time: 'Yesterday', read: false },
  { id: 'n3', title: 'TRIP10 reminder', body: 'Use TRIP10 for 10% off (up to ₹3,000) on your next synthetic booking.', time: '3d ago', read: true },
];

export const AUDIT_SEED = [
  { id: 'a1', actor: 'admin@tripsphere.demo', action: 'property.approval', target: 'prop-11', detail: 'Approved after document check', at: '2026-12-20 09:14 UTC' },
  { id: 'a2', actor: 'support@tripsphere.demo', action: 'refund.requested', target: 'bk-012', detail: 'Cancellation refund queued', at: '2026-12-19 16:02 UTC' },
  { id: 'a3', actor: 'manager@tripsphere.demo', action: 'inventory.updated', target: 'prop-01', detail: 'Rate changed for weekend dates', at: '2026-12-19 11:47 UTC' },
  { id: 'a4', actor: 'system', action: 'hold.expired', target: 'hold-8841', detail: 'Inventory released after 600s TTL', at: '2026-12-18 22:31 UTC' },
  { id: 'a5', actor: 'admin@tripsphere.demo', action: 'user.role_changed', target: 'user-7', detail: 'TRAVELER → PROPERTY_MANAGER', at: '2026-12-18 10:05 UTC' },
];
