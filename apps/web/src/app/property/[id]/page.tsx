'use client';
import React, { Suspense, use, useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { BedDouble, CalendarDays, Check, Coffee, Heart, MapPin, Maximize, ShieldCheck, Users } from 'lucide-react';
import { PROPERTIES, addDays, inr, inr2, nightsBetween, prettyDate, propertyById, quoteFor, reviewsFor, todayIso, type Property } from '@/lib/data';
import { getWithFallback, load, normalizeProperty, save } from '@/lib/api';
import { useApp } from '@/lib/store';
import { Badge, Btn, Card, DemoModePill, EmptyState, Field, PropertyCard, RatingPill, SkeletonCard, Stars, cx, inputCls } from '@/components/ui';

function PropertyInner({ id }: { id: string }) {
  const sp = useSearchParams(); const { wishlist, toggleWishlist } = useApp();
  const [checkIn, setCheckIn] = useState(sp.get('checkIn') || addDays(todayIso(), 7));
  const [checkOut, setCheckOut] = useState(sp.get('checkOut') || addDays(todayIso(), 9));
  const [guests, setGuests] = useState(Number(sp.get('guests') || 2)); const [rooms, setRooms] = useState(1);
  const [photo, setPhoto] = useState(0); const [promo, setPromo] = useState('');

  const q = useQuery({
    queryKey: ['property', id, checkIn, checkOut],
    queryFn: () => getWithFallback<Property | undefined>(`/properties/${id}?checkIn=${checkIn}&checkOut=${checkOut}`, () => propertyById(id), (raw) => normalizeProperty(raw?.property ?? raw)),
  });
  const p = q.data?.data;
  useEffect(() => {
    if (!p) return;
    const recent = load<string[]>('ts_recent', []);
    save('ts_recent', [p.id, ...recent.filter((x) => x !== p.id)].slice(0, 8));
  }, [p?.id]); // eslint-disable-line

  if (q.isLoading) return <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6"><SkeletonCard /></div>;
  if (!p) return <div className="mx-auto max-w-3xl px-4 py-16"><EmptyState title="Property not found" body="That synthetic property id does not exist. Browse the full catalogue instead." action={<Link href="/search"><Btn>Search stays</Btn></Link>} /></div>;

  const nights = Math.max(1, nightsBetween(checkIn, checkOut));
  const reviews = reviewsFor(p);
  const similar = PROPERTIES.filter((x) => x.destinationId === p.destinationId && x.id !== p.id).slice(0, 3);
  const wished = wishlist.includes(p.id);

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
      <nav aria-label="Breadcrumb" className="text-sm text-navy-400"><Link href="/" className="hover:text-ocean-700">Home</Link> / <Link href={`/search?destination=${p.destinationId}`} className="hover:text-ocean-700">{p.city}</Link> / <span className="text-navy-700 dark:text-navy-200">{p.name}</span></nav>
      <div className="mt-3 flex flex-wrap items-start justify-between gap-4">
        <div><div className="flex items-center gap-2"><Stars n={p.stars} /><Badge tone="sand">{p.type}</Badge><Badge tone="amber">Synthetic demo data</Badge><DemoModePill /></div>
          <h1 className="mt-2 text-3xl font-extrabold tracking-tight text-navy-950 dark:text-white sm:text-4xl">{p.name}</h1>
          <p className="mt-1.5 flex flex-wrap items-center gap-3 text-sm text-navy-500 dark:text-navy-300"><span className="flex items-center gap-1"><MapPin className="h-4 w-4 text-ocean-600" />{p.address}</span><RatingPill rating={p.rating} count={p.reviewCount} /></p></div>
        <Btn variant="secondary" onClick={() => toggleWishlist(p.id)} aria-pressed={wished}><Heart className={cx('h-4 w-4', wished && 'fill-red-500 text-red-500')} />{wished ? 'Saved' : 'Save to wishlist'}</Btn>
      </div>

      {/* Gallery */}
      <div className="mt-6 grid gap-3 lg:grid-cols-[2fr_1fr]">
        <div className="relative overflow-hidden rounded-3xl shadow-card">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={p.gallery[photo]} alt={`${p.name} photo ${photo + 1}`} className="h-80 w-full object-cover sm:h-[460px]" />
          <span className="absolute bottom-3 left-3 rounded-full bg-navy-950/70 px-3 py-1 text-xs font-semibold text-white">{photo + 1} / {p.gallery.length}</span>
        </div>
        <div className="grid grid-cols-4 gap-3 lg:grid-cols-2">
          {p.gallery.map((g, i) => (
            <button key={i} onClick={() => setPhoto(i)} aria-label={`Show photo ${i + 1}`} aria-pressed={photo === i} className={cx('overflow-hidden rounded-2xl', photo === i && 'ring-2 ring-ocean-500')}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={g} alt="" loading="lazy" className="h-20 w-full object-cover lg:h-[104px]" /></button>
          ))}
        </div>
      </div>

      <div className="mt-8 grid gap-8 lg:grid-cols-[1fr_360px]">
        <div className="space-y-8">
          <section aria-labelledby="ov"><h2 id="ov" className="text-xl font-extrabold text-navy-950 dark:text-white">Overview</h2>
            <p className="mt-2 leading-relaxed text-navy-600 dark:text-navy-200">{p.description}</p>
            <div className="mt-4 flex flex-wrap gap-2"><Badge tone="green"><ShieldCheck className="h-3.5 w-3.5" />{p.cancellation}</Badge><Badge tone="ocean">Check-in 2 PM · Check-out 11 AM</Badge><Badge>Occupancy {Math.round(p.occupancy * 100)}% (demo)</Badge></div></section>

          <section aria-labelledby="am"><h2 id="am" className="text-xl font-extrabold text-navy-950 dark:text-white">Amenities</h2>
            <ul className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-3">{p.amenities.map((a) => <li key={a} className="flex items-center gap-2 rounded-2xl bg-white px-3.5 py-3 text-sm font-medium text-navy-800 shadow-card dark:bg-navy-900 dark:text-navy-100"><Check className="h-4 w-4 shrink-0 text-emerald-500" />{a}</li>)}</ul></section>

          <section aria-labelledby="loc"><h2 id="loc" className="text-xl font-extrabold text-navy-950 dark:text-white">Location</h2>
            <Card className="mt-3 overflow-hidden">
              <div className="relative h-52 bg-gradient-to-br from-ocean-100 via-sand-50 to-ocean-50 dark:from-navy-900 dark:via-navy-800 dark:to-ocean-950" role="img" aria-label={`Stylised map centred on ${p.name} at ${p.lat.toFixed(3)}, ${p.lng.toFixed(3)}`}>
                <svg className="absolute inset-0 h-full w-full" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
                  <path d="M0,76 C24,64 38,86 56,72 S86,48 100,58 L100,100 L0,100 Z" fill="rgba(61,169,205,.2)" />
                  <path d="M10,0 C22,28 14,52 30,78 M52,0 C56,32 48,60 64,90 M84,0 C78,36 90,58 84,100" stroke="rgba(85,133,192,.35)" strokeWidth="0.7" fill="none" strokeDasharray="2 2" />
                  <circle cx="50" cy="48" r="20" fill="none" stroke="rgba(61,169,205,.4)" strokeWidth="0.6" /><circle cx="50" cy="48" r="34" fill="none" stroke="rgba(61,169,205,.2)" strokeWidth="0.6" />
                </svg>
                <span className="absolute left-1/2 top-[48%] -translate-x-1/2 -translate-y-full"><MapPin className="h-9 w-9 fill-red-500 text-white drop-shadow" /></span>
                <span className="absolute bottom-2 left-3 rounded-full bg-white/85 px-2.5 py-1 text-[11px] font-semibold text-navy-600 backdrop-blur dark:bg-navy-900/85 dark:text-navy-200">{p.lat.toFixed(4)}, {p.lng.toFixed(4)} · stylised demo map</span>
              </div>
              <p className="px-5 py-3 text-sm text-navy-500 dark:text-navy-300">{p.address}. Nearby (synthetic): old town 800 m · station 2.4 km · airport shuttle on request.</p>
            </Card></section>

          <section aria-labelledby="rooms"><h2 id="rooms" className="text-xl font-extrabold text-navy-950 dark:text-white">Room options</h2>
            <p className="mt-1 text-sm text-navy-500 dark:text-navy-300">{nights} night{nights > 1 ? 's' : ''} · {prettyDate(checkIn)} → {prettyDate(checkOut)} · prices include itemised taxes at checkout.</p>
            <div className="mt-4 space-y-4">
              {p.rooms.map((room) => {
                const quote = quoteFor(p, room, checkIn, checkOut, guests, rooms, promo);
                const soldOut = room.available <= 0;
                return (
                  <Card key={room.id} className="p-5">
                    <div className="flex flex-wrap justify-between gap-4">
                      <div className="min-w-[220px] flex-1">
                        <h3 className="font-bold text-navy-950 dark:text-white">{room.name}</h3>
                        <p className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-sm text-navy-500 dark:text-navy-300">
                          <span className="flex items-center gap-1"><Users className="h-4 w-4" />Sleeps {room.capacity}</span>
                          <span className="flex items-center gap-1"><BedDouble className="h-4 w-4" />{room.bed}</span>
                          <span className="flex items-center gap-1"><Maximize className="h-4 w-4" />{room.sizeSqft} sq ft</span>
                          {room.breakfast && <span className="flex items-center gap-1"><Coffee className="h-4 w-4" />Breakfast included</span>}
                        </p>
                        <div className="mt-2.5 flex flex-wrap gap-1.5">{room.perks.map((perk) => <Badge key={perk}>{perk}</Badge>)}
                          <Badge tone={room.cancellation === 'Free cancellation' ? 'green' : 'amber'}>{room.cancellation}</Badge>
                          <Badge tone={room.available <= 2 ? 'red' : 'ocean'}>{soldOut ? 'Sold out' : `${room.available} left at this price`}</Badge></div>
                      </div>
                      <div className="text-right">
                        <p className="text-sm text-navy-400">{inr(room.basePrice)} base / night</p>
                        <p className="text-2xl font-extrabold text-navy-950 dark:text-white">{inr2(quote.total)}</p>
                        <p className="text-xs text-navy-400">total for {nights}n · incl. GST & fees{quote.discount ? ` · TRIP10 −${inr(quote.discount)}` : ''}</p>
                        {soldOut ? <Btn disabled className="mt-3">Sold out</Btn> : (
                          <Link href={`/checkout?propertyId=${p.id}&roomId=${room.id}&checkIn=${checkIn}&checkOut=${checkOut}&guests=${guests}&rooms=${rooms}${promo ? `&promo=${encodeURIComponent(promo)}` : ''}`}
                            className="mt-3 inline-flex rounded-xl bg-ocean-600 px-5 py-2.5 text-sm font-bold text-white shadow-card transition hover:bg-ocean-700">Reserve</Link>)}
                      </div>
                    </div>
                  </Card>
                );
              })}
            </div></section>

          <section aria-labelledby="rev"><h2 id="rev" className="text-xl font-extrabold text-navy-950 dark:text-white">Guest reviews <span className="text-sm font-semibold text-navy-400">(synthetic)</span></h2>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">{reviews.map((r) => (
              <Card key={r.id} className="p-5"><div className="flex items-center justify-between"><strong className="text-navy-950 dark:text-white">{r.author}</strong><RatingPill rating={r.rating} /></div>
                <p className="mt-1 text-xs text-navy-400">{prettyDate(r.date)} · Verified demo stay</p>
                <p className="mt-2 font-semibold text-navy-800 dark:text-navy-100">{r.title}</p><p className="mt-1 text-sm leading-relaxed text-navy-500 dark:text-navy-300">{r.text}</p></Card>))}</div></section>

          <section aria-labelledby="pol"><h2 id="pol" className="text-xl font-extrabold text-navy-950 dark:text-white">Policies</h2>
            <Card className="mt-3 p-5 text-sm leading-relaxed text-navy-600 dark:text-navy-200">
              <ul className="list-disc space-y-1.5 pl-5">
                <li>Cancellation: free until 7 days before check-in; 25% fee at 3–7 days, 50% at 1–3 days, 100% within 24 hours (taxes refunded proportionally).</li>
                <li>Check-in from 2:00 PM, check-out by 11:00 AM. Government ID required (demo: any ID works).</li>
                <li>Extra guests beyond 2 per room: ₹800/night. Children under 6 stay free with existing bedding.</li>
                <li>Pets welcome in selected rooms; smoking only in designated outdoor areas.</li>
                <li>This is synthetic demo inventory — no real reservation is created with any hotel.</li>
              </ul></Card></section>
        </div>

        {/* Booking widget */}
        <aside><Card className="sticky top-28 p-5">
          <p className="flex items-baseline gap-1"><span className="text-2xl font-extrabold text-navy-950 dark:text-white">{inr(p.price)}</span><span className="text-sm text-navy-400">/ night from</span></p>
          <div className="mt-4 space-y-3">
            <div className="grid grid-cols-2 gap-2">
              <Field label="Check-in"><input type="date" value={checkIn} min={todayIso()} aria-label="Check-in date" onChange={(e) => { setCheckIn(e.target.value); if (checkOut <= e.target.value) setCheckOut(addDays(e.target.value, 2)); }} className={inputCls} /></Field>
              <Field label="Check-out"><input type="date" value={checkOut} min={addDays(checkIn, 1)} aria-label="Check-out date" onChange={(e) => setCheckOut(e.target.value)} className={inputCls} /></Field>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <Field label="Guests"><select value={guests} onChange={(e) => setGuests(Number(e.target.value))} className={inputCls} aria-label="Guests">{[1, 2, 3, 4, 5, 6].map((n) => <option key={n} value={n}>{n}</option>)}</select></Field>
              <Field label="Rooms"><select value={rooms} onChange={(e) => setRooms(Number(e.target.value))} className={inputCls} aria-label="Rooms">{[1, 2, 3].map((n) => <option key={n} value={n}>{n}</option>)}</select></Field>
            </div>
            <Field label="Promo code" hint="Try TRIP10 for 10% off (cap ₹3,000)"><input value={promo} onChange={(e) => setPromo(e.target.value.toUpperCase())} placeholder="TRIP10" className={inputCls} aria-label="Promo code" /></Field>
            <p className="flex items-center gap-2 rounded-2xl bg-ocean-50 px-3.5 py-3 text-sm text-ocean-800 dark:bg-ocean-950 dark:text-ocean-200"><CalendarDays className="h-4 w-4 shrink-0" />{nights} night{nights > 1 ? 's' : ''} · {guests} guests · {rooms} room{rooms > 1 ? 's' : ''}. Pick a room to reserve with a 10-minute hold.</p>
            <Link href={`/checkout?propertyId=${p.id}&roomId=${p.rooms[0].id}&checkIn=${checkIn}&checkOut=${checkOut}&guests=${guests}&rooms=${rooms}${promo ? `&promo=${encodeURIComponent(promo)}` : ''}`}
              className="block rounded-xl bg-ocean-600 px-5 py-3 text-center font-bold text-white shadow-card transition hover:bg-ocean-700">Reserve Deluxe Room</Link>
            <p className="text-center text-xs text-navy-400">You won’t be charged yet · sandbox payment</p>
          </div>
        </Card></aside>
      </div>

      {similar.length > 0 && <section className="pt-14"><h2 className="text-2xl font-extrabold text-navy-950 dark:text-white">More in {p.city}</h2>
        <div className="mt-5 grid gap-5 sm:grid-cols-2 xl:grid-cols-3">{similar.map((s) => <PropertyCard key={s.id} p={s} />)}</div></section>}
    </div>
  );
}

export default function PropertyPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return <Suspense fallback={<div className="mx-auto max-w-7xl px-4 py-10 sm:px-6"><SkeletonCard /></div>}><PropertyInner id={id} /></Suspense>;
}
