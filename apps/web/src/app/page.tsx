'use client';
import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { BadgePercent, CalendarDays, ChevronRight, Copy, History, MapPin, PlayCircle, Search, ShieldCheck, Sparkles, Users } from 'lucide-react';
import { DESTINATIONS, PROPERTIES, addDays, inr, propertyById, todayIso, type Destination, type Property } from '@/lib/data';
import { getWithFallback, load, normalizeDestination, normalizeProperty } from '@/lib/api';
import { useApp } from '@/lib/store';
import { Badge, Btn, Card, DemoModePill, Field, PropertyCard, SkeletonCard, Tabs, inputCls } from '@/components/ui';

export default function LandingPage() {
  const router = useRouter(); const { toast } = useApp();
  const [query, setQuery] = useState(''); const [dest, setDest] = useState<Destination | null>(null);
  const [open, setOpen] = useState(false); const [checkIn, setCheckIn] = useState(addDays(todayIso(), 7));
  const [checkOut, setCheckOut] = useState(addDays(todayIso(), 9)); const [guests, setGuests] = useState(2); const [rooms, setRooms] = useState(1);
  const [collection, setCollection] = useState<'weekend' | 'luxury' | 'budget'>('weekend');
  const [recent, setRecent] = useState<string[]>([]);
  useEffect(() => { setRecent(load<string[]>('ts_recent', [])); }, []);

  const destinationsQ = useQuery({
    queryKey: ['destinations'],
    queryFn: () => getWithFallback<Destination[]>('/destinations', () => DESTINATIONS, (raw) => (Array.isArray(raw) ? raw.map(normalizeDestination) : DESTINATIONS)),
  });
  const featuredQ = useQuery({
    queryKey: ['featured'],
    queryFn: () => getWithFallback<Property[]>('/properties?sort=rating&page=1&pageSize=8', () => PROPERTIES.filter((p) => p.featured).slice(0, 8),
      (raw) => { const list = Array.isArray(raw) ? raw : raw?.items || raw?.properties || []; return list.length ? list.map(normalizeProperty).slice(0, 8) : PROPERTIES.filter((p) => p.featured).slice(0, 8); }),
  });
  const destinations = destinationsQ.data?.data ?? DESTINATIONS;
  const suggestions = useMemo(() => destinations.filter((d) => `${d.name} ${d.state}`.toLowerCase().includes(query.toLowerCase())).slice(0, 6), [destinations, query]);
  const collectionProps = PROPERTIES.filter((p) => p.collections.includes(collection)).slice(0, 4);
  const recentProps = recent.map(propertyById).filter(Boolean).slice(0, 4);

  const doSearch = () => {
    if (checkOut <= checkIn) { toast('Check-out must be after check-in.', 'error'); return; }
    const params = new URLSearchParams({ checkIn, checkOut, guests: String(guests), rooms: String(rooms) });
    if (dest) params.set('destination', dest.id); else if (query.trim()) params.set('q', query.trim());
    router.push(`/search?${params.toString()}`);
  };

  return (
    <div>
      {/* Hero */}
      <section className="relative overflow-hidden bg-navy-950">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="https://images.unsplash.com/photo-1507525428034-b723cf961d3e?auto=format&fit=crop&w=2000&q=80" alt="" className="absolute inset-0 h-full w-full object-cover opacity-45" />
        <div className="absolute inset-0 bg-gradient-to-t from-navy-950 via-navy-950/40 to-navy-900/30" />
        <div className="relative mx-auto max-w-7xl px-4 pb-16 pt-16 sm:px-6 sm:pt-24">
          <div className="flex flex-wrap items-center gap-2"><Badge tone="sand"><Sparkles className="h-3.5 w-3.5" /> Project 11 · Live evaluator demo</Badge><DemoModePill /></div>
          <h1 className="mt-5 max-w-3xl text-4xl font-extrabold leading-[1.05] tracking-tight text-white sm:text-6xl">Find your next stay across India, in one sphere.</h1>
          <p className="mt-4 max-w-2xl text-base leading-relaxed text-navy-100 sm:text-lg">Search 40 synthetic properties in 12 destinations, compare rooms with transparent INR pricing, hold inventory, and complete a sandbox booking — then explore traveler, manager, support and admin workspaces.</p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Link href="/login" className="inline-flex items-center gap-2 rounded-xl bg-sand-400 px-5 py-3 font-bold text-navy-950 shadow-soft transition hover:bg-sand-300"><PlayCircle className="h-5 w-5" /> Live Demo — one-click sign-in</Link>
            <Link href="/search" className="inline-flex items-center gap-2 rounded-xl bg-white/10 px-5 py-3 font-semibold text-white ring-1 ring-white/40 backdrop-blur transition hover:bg-white/20">Browse all stays <ChevronRight className="h-4 w-4" /></Link>
          </div>

          <form className="mt-10 rounded-3xl bg-white p-4 shadow-soft dark:bg-navy-900 sm:p-5" onSubmit={(e) => { e.preventDefault(); doSearch(); }} aria-label="Search stays">
            <div className="grid gap-4 md:grid-cols-[1.6fr_1fr_1fr_1fr_auto] md:items-end">
              <div className="relative">
                <Field label="Destination">
                  <span className="relative block"><MapPin className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ocean-600" />
                    <input value={query} onChange={(e) => { setQuery(e.target.value); setDest(null); setOpen(true); }} onFocus={() => setOpen(true)} onBlur={() => setTimeout(() => setOpen(false), 150)}
                      placeholder="Try Goa, Jaipur, Kochi…" aria-label="Destination" aria-expanded={open} role="combobox" aria-controls="dest-list" className={`${inputCls} pl-9`} /></span>
                </Field>
                {open && suggestions.length > 0 && (
                  <ul id="dest-list" role="listbox" className="absolute z-20 mt-2 w-full overflow-hidden rounded-2xl border border-navy-100 bg-white shadow-soft dark:border-navy-700 dark:bg-navy-900">
                    {suggestions.map((d) => (
                      <li key={d.id}><button type="button" role="option" aria-selected={dest?.id === d.id} onMouseDown={() => { setDest(d); setQuery(d.name); setOpen(false); }}
                        className="flex w-full items-center gap-3 px-4 py-3 text-left text-sm hover:bg-ocean-50 dark:hover:bg-navy-800">
                        <MapPin className="h-4 w-4 text-ocean-600" /><span><strong className="text-navy-900 dark:text-white">{d.name}</strong> <span className="text-navy-400">· {d.state}</span><span className="block text-xs text-navy-400">{d.tagline}</span></span></button></li>
                    ))}
                  </ul>
                )}
              </div>
              <Field label="Check-in"><input type="date" value={checkIn} min={todayIso()} onChange={(e) => { setCheckIn(e.target.value); if (checkOut <= e.target.value) setCheckOut(addDays(e.target.value, 2)); }} className={inputCls} aria-label="Check-in date" /></Field>
              <Field label="Check-out"><input type="date" value={checkOut} min={addDays(checkIn, 1)} onChange={(e) => setCheckOut(e.target.value)} className={inputCls} aria-label="Check-out date" /></Field>
              <Field label="Guests · Rooms">
                <span className="flex gap-2">
                  <select aria-label="Guests" value={guests} onChange={(e) => setGuests(Number(e.target.value))} className={inputCls}>{[1, 2, 3, 4, 5, 6].map((n) => <option key={n} value={n}>{n} guest{n > 1 ? 's' : ''}</option>)}</select>
                  <select aria-label="Rooms" value={rooms} onChange={(e) => setRooms(Number(e.target.value))} className={inputCls}>{[1, 2, 3].map((n) => <option key={n} value={n}>{n} room{n > 1 ? 's' : ''}</option>)}</select>
                </span>
              </Field>
              <Btn type="submit" className="h-[46px] px-6"><Search className="h-4 w-4" /> Search</Btn>
            </div>
            <p className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-navy-400"><span className="inline-flex items-center gap-1"><ShieldCheck className="h-3.5 w-3.5 text-emerald-500" /> Free cancellation on many stays</span><span className="inline-flex items-center gap-1"><BadgePercent className="h-3.5 w-3.5 text-ocean-500" /> TRIP10 = 10% off up to ₹3,000</span><span>Synthetic demo data — not real booking inventory</span></p>
          </form>
        </div>
      </section>

      <div className="mx-auto max-w-7xl px-4 sm:px-6">
        {/* Popular destinations */}
        <section aria-labelledby="dest-h" className="pt-14">
          <div className="flex items-end justify-between gap-4"><div><h2 id="dest-h" className="text-2xl font-extrabold tracking-tight text-navy-950 dark:text-white sm:text-3xl">Popular destinations</h2><p className="mt-1 text-sm text-navy-500 dark:text-navy-300">Twelve synthetic markets, from island ferries to Himalayan lodges.</p></div>
            <Link href="/search" className="hidden shrink-0 items-center gap-1 text-sm font-bold text-ocean-700 hover:underline dark:text-ocean-300 sm:inline-flex">View all stays <ChevronRight className="h-4 w-4" /></Link></div>
          <div className="mt-6 grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-4">
            {destinations.map((d) => {
              const count = PROPERTIES.filter((p) => p.destinationId === d.id).length;
              const min = Math.min(...PROPERTIES.filter((p) => p.destinationId === d.id).map((p) => p.price));
              return (
                <Link key={d.id} href={`/search?destination=${d.id}`} className="group relative overflow-hidden rounded-3xl shadow-card">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={d.image} alt={d.name} loading="lazy" className="h-44 w-full object-cover transition duration-500 group-hover:scale-105 sm:h-52" />
                  <span className="absolute inset-0 bg-gradient-to-t from-navy-950/85 via-navy-950/10 to-transparent" />
                  <span className="absolute inset-x-0 bottom-0 p-4 text-white"><span className="block text-lg font-extrabold">{d.name}</span>
                    <span className="block text-xs text-navy-100">{d.tagline}</span>
                    <span className="mt-1 block text-xs font-semibold text-sand-200">{count} stays · from {inr(min)}/night</span></span>
                </Link>
              );
            })}
          </div>
        </section>

        {/* Featured */}
        <section aria-labelledby="feat-h" className="pt-16">
          <h2 id="feat-h" className="text-2xl font-extrabold tracking-tight text-navy-950 dark:text-white sm:text-3xl">Featured hotels</h2>
          <p className="mt-1 text-sm text-navy-500 dark:text-navy-300">Hand-picked synthetic stays with the strongest guest ratings.</p>
          <div className="mt-6 grid gap-5 sm:grid-cols-2 xl:grid-cols-4">
            {featuredQ.isLoading ? Array.from({ length: 4 }).map((_, i) => <SkeletonCard key={i} />)
              : (featuredQ.data?.data ?? []).slice(0, 4).map((p) => <PropertyCard key={p.id} p={p} />)}
          </div>
        </section>

        {/* Collections + promo */}
        <section aria-labelledby="coll-h" className="pt-16">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div><h2 id="coll-h" className="text-2xl font-extrabold tracking-tight text-navy-950 dark:text-white sm:text-3xl">Collections for every trip</h2><p className="mt-1 text-sm text-navy-500 dark:text-navy-300">Weekend escapes, luxury splurges and budget-smart stays.</p></div>
            <Tabs value={collection} onChange={setCollection} tabs={[{ id: 'weekend', label: 'Weekend' }, { id: 'luxury', label: 'Luxury' }, { id: 'budget', label: 'Budget' }]} />
          </div>
          <div className="mt-6 grid gap-5 sm:grid-cols-2 xl:grid-cols-4">{collectionProps.map((p) => <PropertyCard key={p.id} p={p} />)}</div>
          <Card className="mt-8 overflow-hidden">
            <div className="grid md:grid-cols-[1.4fr_1fr]">
              <div className="bg-gradient-to-br from-navy-900 to-ocean-700 p-7 text-white sm:p-9">
                <Badge tone="sand"><BadgePercent className="h-3.5 w-3.5" /> Limited demo offer</Badge>
                <h3 className="mt-3 text-2xl font-extrabold sm:text-3xl">10% off your stay with TRIP10</h3>
                <p className="mt-2 max-w-md text-sm text-navy-100">Applied at checkout on the room subtotal, capped at ₹3,000. Try it in the sandbox booking flow — no real payment is ever taken.</p>
                <div className="mt-5 flex flex-wrap gap-3">
                  <Btn variant="sand" onClick={() => { navigator.clipboard?.writeText('TRIP10').catch(() => {}); toast('Promo code TRIP10 copied'); }}><Copy className="h-4 w-4" /> Copy TRIP10</Btn>
                  <Link href="/search?promo=TRIP10" className="inline-flex items-center rounded-xl bg-white/10 px-4 py-2.5 text-sm font-semibold text-white ring-1 ring-white/40 hover:bg-white/20">Shop with offer</Link>
                </div>
              </div>
              <div className="grid content-center gap-4 p-7 sm:p-9">
                {[{ icon: <CalendarDays className="h-5 w-5" />, t: '10-minute inventory holds', b: 'Rooms are held while you pay, with a live countdown.' },
                  { icon: <Users className="h-5 w-5" />, t: 'Four evaluator roles', b: 'Traveler, manager, support and admin workspaces in one click.' },
                  { icon: <ShieldCheck className="h-5 w-5" />, t: 'Transparent pricing', b: 'Weekend/seasonal rules, GST 12% and 5% service fee, itemised.' }].map((f) => (
                  <div key={f.t} className="flex gap-3"><span className="h-fit rounded-2xl bg-ocean-50 p-2.5 text-ocean-600 dark:bg-ocean-950 dark:text-ocean-300">{f.icon}</span>
                    <span><strong className="block text-navy-950 dark:text-white">{f.t}</strong><span className="text-sm text-navy-500 dark:text-navy-300">{f.b}</span></span></div>
                ))}
              </div>
            </div>
          </Card>
        </section>

        {/* Recently viewed */}
        {recentProps.length > 0 && (
          <section aria-labelledby="recent-h" className="pt-16">
            <h2 id="recent-h" className="flex items-center gap-2 text-2xl font-extrabold tracking-tight text-navy-950 dark:text-white"><History className="h-6 w-6 text-ocean-600" /> Recently viewed</h2>
            <div className="mt-6 grid gap-5 sm:grid-cols-2 xl:grid-cols-4">{recentProps.map((p) => p && <PropertyCard key={p.id} p={p} />)}</div>
          </section>
        )}
      </div>
    </div>
  );
}
