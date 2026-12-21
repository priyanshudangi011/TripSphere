'use client';
import React, { Suspense, useMemo, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { GitCompareArrows, LayoutGrid, List, MapPin, SlidersHorizontal, X } from 'lucide-react';
import { AMENITY_POOL, DESTINATIONS, PROPERTIES, addDays, filterProperties, inr, todayIso, type Property } from '@/lib/data';
import { getWithFallback, normalizeProperty, OFFLINE_DEMO } from '@/lib/api';
import { Badge, Btn, Card, DemoModePill, EmptyState, Field, Modal, PropertyCard, RatingPill, SkeletonCard, Stars, Table, Td, cx, inputCls } from '@/components/ui';

const PAGE_SIZE = 9;
const TYPES = ['Hotel', 'Resort', 'Boutique stay', 'Homestay', 'Villa', 'Heritage haveli'];

function SearchInner() {
  const sp = useSearchParams();
  const [destination, setDestination] = useState(sp.get('destination') || '');
  const [q, setQ] = useState(sp.get('q') || '');
  const [checkIn, setCheckIn] = useState(sp.get('checkIn') || addDays(todayIso(), 7));
  const [checkOut, setCheckOut] = useState(sp.get('checkOut') || addDays(todayIso(), 9));
  const [guests, setGuests] = useState(Number(sp.get('guests') || 2));
  const rooms = Number(sp.get('rooms') || 1);
  const [maxPrice, setMaxPrice] = useState(16000); const [minPrice, setMinPrice] = useState(0);
  const [type, setType] = useState(''); const [stars, setStars] = useState(0); const [minRating, setMinRating] = useState(0);
  const [cancellation, setCancellation] = useState(''); const [amenities, setAmenities] = useState<string[]>([]);
  const [sort, setSort] = useState('relevance'); const [layout, setLayout] = useState<'grid' | 'list'>('grid');
  const [page, setPage] = useState(1); const [compare, setCompare] = useState<Property[]>([]); const [compareOpen, setCompareOpen] = useState(false);
  const [showFilters, setShowFilters] = useState(false); const [highlight, setHighlight] = useState<string | null>(null);

  const filters = { q, destination, minPrice, maxPrice, type, amenities, stars, minRating, cancellation, sort };
  const query = useQuery({
    queryKey: ['properties', destination, q, sort, checkIn, checkOut, guests, rooms],
    queryFn: () => {
      const params = new URLSearchParams({ sort, page: '1', pageSize: '40', checkIn, checkOut, guests: String(guests), rooms: String(rooms) });
      if (destination) params.set('destination', destination);
      return getWithFallback<Property[]>(`/properties?${params}`, () => OFFLINE_DEMO ? PROPERTIES : [], (raw) => {
        const list = Array.isArray(raw) ? raw : raw?.items || raw?.properties || [];
        return list.map(normalizeProperty);
      });
    },
  });
  const all = query.data?.data ?? [];
  const stayParams = new URLSearchParams({ checkIn, checkOut, guests: String(guests), rooms: String(rooms) });
  const results = useMemo(() => filterProperties(all, filters, query.data?.fromApi), [all, q, destination, minPrice, maxPrice, type, amenities, stars, minRating, cancellation, sort, query.data?.fromApi]); // eslint-disable-line
  const pages = Math.max(1, Math.ceil(results.length / PAGE_SIZE));
  const pageItems = results.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const resetPage = <T,>(fn: (v: T) => void) => (v: T) => { fn(v); setPage(1); };

  const toggleCompare = (p: Property) => setCompare((c) => {
    if (c.some((x) => x.id === p.id)) return c.filter((x) => x.id !== p.id);
    if (c.length >= 3) return c;
    return [...c, p];
  });
  const clearFilters = () => { setDestination(''); setQ(''); setMinPrice(0); setMaxPrice(16000); setType(''); setStars(0); setMinRating(0); setCancellation(''); setAmenities([]); setPage(1); };

  // Stylised SVG map (no CDN tiles): project lat/lng of current results.
  const lats = results.map((p) => p.lat); const lngs = results.map((p) => p.lng);
  const proj = (p: Property) => ({
    x: 6 + ((p.lng - Math.min(...lngs)) / Math.max(0.01, Math.max(...lngs) - Math.min(...lngs))) * 88,
    y: 90 - ((p.lat - Math.min(...lats)) / Math.max(0.01, Math.max(...lats) - Math.min(...lats))) * 80,
  });

  const filterPanel = (
    <div className="space-y-5">
      <Field label="Search by name or city"><input value={q} onChange={(e) => resetPage(setQ)(e.target.value)} placeholder="e.g. Azure Palms" className={inputCls} aria-label="Search by name or city" /></Field>
      <Field label="Destination"><select value={destination} onChange={(e) => resetPage(setDestination)(e.target.value)} className={inputCls} aria-label="Destination">
        <option value="">All destinations</option>{DESTINATIONS.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select></Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Check-in"><input type="date" value={checkIn} min={todayIso()} onChange={(e) => setCheckIn(e.target.value)} className={inputCls} aria-label="Check-in" /></Field>
        <Field label="Check-out"><input type="date" value={checkOut} min={addDays(checkIn, 1)} onChange={(e) => setCheckOut(e.target.value)} className={inputCls} aria-label="Check-out" /></Field>
      </div>
      <Field label="Guests"><select value={guests} onChange={(e) => setGuests(Number(e.target.value))} className={inputCls} aria-label="Guests">{[1, 2, 3, 4, 5, 6].map((n) => <option key={n} value={n}>{n} guest{n > 1 ? 's' : ''}</option>)}</select></Field>
      <Field label={`Max price · ${inr(maxPrice)}/night`}>
        <input type="range" min={1500} max={16000} step={250} value={maxPrice} onChange={(e) => resetPage(setMaxPrice)(Number(e.target.value))} className="w-full accent-ocean-600" aria-label="Maximum price per night" />
        <span className="flex justify-between text-xs text-navy-400"><span>{inr(1500)}</span><span>{inr(16000)}+</span></span></Field>
      <Field label="Min price"><input type="number" min={0} step={500} value={minPrice || ''} placeholder="0" onChange={(e) => resetPage(setMinPrice)(Number(e.target.value || 0))} className={inputCls} aria-label="Minimum price" /></Field>
      <Field label="Property type"><select value={type} onChange={(e) => resetPage(setType)(e.target.value)} className={inputCls} aria-label="Property type"><option value="">Any type</option>{TYPES.map((t) => <option key={t}>{t}</option>)}</select></Field>
      <Field label="Star rating"><select value={stars} onChange={(e) => resetPage(setStars)(Number(e.target.value))} className={inputCls} aria-label="Minimum stars"><option value={0}>Any stars</option>{[3, 4, 5].map((n) => <option key={n} value={n}>{n}★ & up</option>)}</select></Field>
      <Field label="Guest rating"><select value={minRating} onChange={(e) => resetPage(setMinRating)(Number(e.target.value))} className={inputCls} aria-label="Minimum guest rating"><option value={0}>Any rating</option>{[4, 4.3, 4.5, 4.7].map((n) => <option key={n} value={n}>{n.toFixed(1)} & up</option>)}</select></Field>
      <Field label="Cancellation"><select value={cancellation} onChange={(e) => resetPage(setCancellation)(e.target.value)} className={inputCls} aria-label="Cancellation policy"><option value="">Any policy</option>{['Free cancellation', 'Partial refund', 'Non-refundable'].map((c) => <option key={c}>{c}</option>)}</select></Field>
      <fieldset><legend className="mb-2 text-xs font-semibold uppercase tracking-wide text-navy-500 dark:text-navy-300">Amenities</legend>
        <div className="grid grid-cols-2 gap-1.5">{AMENITY_POOL.slice(0, 10).map((a) => (
          <label key={a} className="flex cursor-pointer items-center gap-2 text-sm text-navy-700 dark:text-navy-200">
            <input type="checkbox" checked={amenities.includes(a)} className="h-4 w-4 accent-ocean-600"
              onChange={(e) => resetPage(setAmenities)(e.target.checked ? [...amenities, a] : amenities.filter((x) => x !== a))} />{a}</label>))}</div></fieldset>
      <Btn variant="secondary" className="w-full" onClick={clearFilters}>Clear all filters</Btn>
    </div>
  );

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div><h1 className="text-3xl font-extrabold tracking-tight text-navy-950 dark:text-white">{destination ? `Stays in ${DESTINATIONS.find((d) => d.id === destination)?.name}` : 'Search stays'}</h1>
          <p className="mt-1 text-sm text-navy-500 dark:text-navy-300">{query.isLoading ? 'Searching…' : `${results.length} synthetic ${results.length === 1 ? 'property' : 'properties'}`} · {checkIn} → {checkOut} · {guests} guests</p></div>
        <div className="flex items-center gap-2"><DemoModePill /><Badge tone="amber">Synthetic demo data</Badge></div>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-[280px_1fr]">
        <aside className="hidden lg:block"><Card className="sticky top-28 p-5"><h2 className="mb-4 flex items-center gap-2 font-bold text-navy-950 dark:text-white"><SlidersHorizontal className="h-4 w-4 text-ocean-600" /> Filters</h2>{filterPanel}</Card></aside>
        <div>
          <div className="mb-4 flex flex-wrap items-center gap-2">
            <Btn variant="secondary" className="lg:hidden" onClick={() => setShowFilters(!showFilters)} aria-expanded={showFilters}><SlidersHorizontal className="h-4 w-4" /> Filters</Btn>
            <label className="flex items-center gap-2 text-sm font-medium text-navy-600 dark:text-navy-200">Sort
              <select value={sort} onChange={(e) => resetPage(setSort)(e.target.value)} className={`${inputCls} w-auto`} aria-label="Sort results">
                <option value="relevance">Relevance</option><option value="price_asc">Price: low to high</option><option value="price_desc">Price: high to low</option><option value="rating">Guest rating</option></select></label>
            <div className="ml-auto flex rounded-xl border border-navy-100 bg-white p-1 dark:border-navy-800 dark:bg-navy-900" role="group" aria-label="Results layout">
              <button aria-label="Grid view" aria-pressed={layout === 'grid'} onClick={() => setLayout('grid')} className={cx('rounded-lg p-2', layout === 'grid' ? 'bg-navy-800 text-white dark:bg-ocean-600' : 'text-navy-500')}><LayoutGrid className="h-4 w-4" /></button>
              <button aria-label="List view" aria-pressed={layout === 'list'} onClick={() => setLayout('list')} className={cx('rounded-lg p-2', layout === 'list' ? 'bg-navy-800 text-white dark:bg-ocean-600' : 'text-navy-500')}><List className="h-4 w-4" /></button>
            </div>
          </div>
          {showFilters && <Card className="mb-4 p-5 lg:hidden">{filterPanel}</Card>}

          {/* Stylised map */}
          {results.length > 0 && (
            <Card className="mb-5 overflow-hidden">
              <div className="relative h-56 bg-gradient-to-br from-ocean-100 via-sand-50 to-ocean-50 dark:from-navy-900 dark:via-navy-800 dark:to-ocean-950" role="img" aria-label={`Stylised map with ${results.length} property pins`}>
                <svg className="absolute inset-0 h-full w-full" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
                  <path d="M0,72 C22,60 34,84 52,70 S84,44 100,56 L100,100 L0,100 Z" fill="rgba(61,169,205,.18)" />
                  <path d="M8,0 C20,26 12,48 26,72 M44,0 C50,30 42,58 58,88 M78,0 C72,34 86,56 80,100" stroke="rgba(85,133,192,.35)" strokeWidth="0.7" fill="none" strokeDasharray="2 2" />
                  <circle cx="50" cy="46" r="26" fill="none" stroke="rgba(85,133,192,.18)" strokeWidth="0.6" />
                </svg>
                {results.slice(0, 24).map((p) => { const { x, y } = proj(p); return (
                  <button key={p.id} onClick={() => setHighlight(p.id)} aria-label={`${p.name}, ${inr(p.price)} per night`}
                    className={cx('absolute -translate-x-1/2 -translate-y-full rounded-full px-2 py-1 text-[11px] font-extrabold shadow-card transition hover:scale-110', highlight === p.id ? 'z-10 bg-sand-400 text-navy-950' : 'bg-navy-800 text-white')}
                    style={{ left: `${x}%`, top: `${y}%` }}>{inr(p.price)}</button>); })}
                <span className="absolute bottom-2 left-3 rounded-full bg-white/85 px-2.5 py-1 text-[11px] font-semibold text-navy-600 backdrop-blur dark:bg-navy-900/85 dark:text-navy-200"><MapPin className="mr-1 inline h-3 w-3" />Stylised demo map · pins by lat/lng</span>
              </div>
              {highlight && (() => { const p = results.find((r) => r.id === highlight); return p ? (
                <div className="flex flex-wrap items-center gap-3 px-5 py-3 text-sm"><strong className="text-navy-950 dark:text-white">{p.name}</strong><span className="text-navy-500">{p.city} · {inr(p.price)}/night</span><RatingPill rating={p.rating} />
                  <Link className="ml-auto font-bold text-ocean-700 hover:underline dark:text-ocean-300" href={`/property/${p.id}?checkIn=${checkIn}&checkOut=${checkOut}&guests=${guests}`}>View stay →</Link></div>) : null; })()}
            </Card>
          )}

          {query.isLoading ? <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">{Array.from({ length: 6 }).map((_, i) => <SkeletonCard key={i} />)}</div>
            : results.length === 0 ? <EmptyState title="No stays match those filters" body="Try widening the price range or removing an amenity or two — synthetic inventory is plentiful, just picky." action={<Btn onClick={clearFilters}>Clear filters</Btn>} />
            : <div className={cx('grid gap-5', layout === 'grid' ? 'sm:grid-cols-2 xl:grid-cols-3' : 'grid-cols-1')}>
                {pageItems.map((p) => <div key={p.id} className={cx('rounded-3xl', highlight === p.id && 'ring-2 ring-sand-400')}><PropertyCard p={p} href={`/property/${p.id}?${stayParams}`} layout={layout} compare={compare.some((c) => c.id === p.id)} onCompare={toggleCompare} /></div>)}
              </div>}

          {pages > 1 && (
            <nav aria-label="Pagination" className="mt-8 flex items-center justify-center gap-2">
              <Btn variant="secondary" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</Btn>
              {Array.from({ length: pages }).map((_, i) => (
                <button key={i} aria-label={`Page ${i + 1}`} aria-current={page === i + 1 ? 'page' : undefined} onClick={() => setPage(i + 1)}
                  className={cx('h-10 w-10 rounded-xl text-sm font-bold', page === i + 1 ? 'bg-navy-800 text-white dark:bg-ocean-600' : 'bg-white text-navy-700 border border-navy-100 dark:bg-navy-900 dark:text-navy-100 dark:border-navy-800')}>{i + 1}</button>))}
              <Btn variant="secondary" disabled={page >= pages} onClick={() => setPage(page + 1)}>Next</Btn>
            </nav>
          )}
        </div>
      </div>

      {/* Compare tray */}
      {compare.length > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-[60] border-t border-navy-100 bg-white/95 shadow-soft backdrop-blur dark:border-navy-800 dark:bg-navy-900/95">
          <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-3 px-4 py-3 sm:px-6">
            <strong className="flex items-center gap-2 text-sm text-navy-950 dark:text-white"><GitCompareArrows className="h-4 w-4 text-ocean-600" /> Compare ({compare.length}/3)</strong>
            {compare.map((p) => <span key={p.id} className="inline-flex items-center gap-2 rounded-full bg-navy-50 py-1 pl-3 pr-1.5 text-xs font-semibold text-navy-800 dark:bg-navy-800 dark:text-navy-50">{p.name}<button aria-label={`Remove ${p.name} from comparison`} onClick={() => toggleCompare(p)} className="rounded-full bg-white p-0.5 dark:bg-navy-700"><X className="h-3 w-3" /></button></span>)}
            <span className="ml-auto flex gap-2"><Btn variant="ghost" onClick={() => setCompare([])}>Clear</Btn><Btn disabled={compare.length < 2} onClick={() => setCompareOpen(true)}>Compare now</Btn></span>
          </div>
        </div>
      )}
      <Modal open={compareOpen} onClose={() => setCompareOpen(false)} title="Compare stays" wide>
        <Table head={['', ...compare.map((p) => p.name)]}>
          {([['City', (p: Property) => p.city], ['Type', (p: Property) => p.type], ['Stars', (p: Property) => <Stars n={p.stars} />],
            ['Guest rating', (p: Property) => `${p.rating.toFixed(1)} (${p.reviewCount.toLocaleString('en-IN')})`],
            ['Nightly from', (p: Property) => inr(p.price)], ['Cancellation', (p: Property) => p.cancellation],
            ['Amenities', (p: Property) => p.amenities.join(', ')],
            ['', (p: Property) => <Link key={p.id} href={`/property/${p.id}`} className="font-bold text-ocean-700 hover:underline dark:text-ocean-300">View stay →</Link>]] as [string, (p: Property) => React.ReactNode][]).map(([label, fn]) => (
            <tr key={label}><Td className="font-semibold">{label}</Td>{compare.map((p) => <Td key={p.id}>{fn(p)}</Td>)}</tr>
          ))}
        </Table>
      </Modal>
    </div>
  );
}

export default function SearchPage() {
  return <Suspense fallback={<div className="mx-auto max-w-7xl px-4 py-10 sm:px-6"><div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">{Array.from({ length: 6 }).map((_, i) => <SkeletonCard key={i} />)}</div></div>}><SearchInner /></Suspense>;
}
