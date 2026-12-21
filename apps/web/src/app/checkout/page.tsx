'use client';
import React, { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { zodResolver } from '../login/zodResolver';
import { AlertTriangle, CalendarDays, CheckCircle2, CreditCard, Loader2, Lock, PartyPopper, RefreshCw, Timer } from 'lucide-react';
import { addDays, inr, inr2, prettyDate, propertyById, quoteFor, todayIso, type Booking } from '@/lib/data';
import { apiFetch, getBookings, normalizeBooking, normalizeProperty, OFFLINE_DEMO, saveBookings } from '@/lib/api';
import { useApp } from '@/lib/store';
import { Badge, Btn, Card, DemoModePill, EmptyState, Field, downloadFile, inputCls } from '@/components/ui';

const guestSchema = z.object({
  name: z.string().min(2, 'Enter the guest name'),
  email: z.string().email('Enter a valid email'),
  phone: z.string().regex(/^[+\d][\d\s-]{7,}$/, 'Enter a valid phone number'),
  requests: z.string().max(300).optional(),
  promo: z.string().max(20).optional(),
});
type GuestForm = z.infer<typeof guestSchema>;

interface Hold { id: string; expiresAt: number; fromApi: boolean }
interface ServerQuote {
  total: number; roomSubtotal: number; discount: number; promoCode: string | null;
  taxes: number; serviceFee: number; nightCount: number;
  nights: { date: string; adjustedPaise: number; extraGuestPaise: number }[];
}

function CheckoutInner() {
  const sp = useSearchParams(); const { auth, toast } = useApp();
  const propertyId = sp.get('propertyId') || 'prop-01';
  const [liveProperty, setLiveProperty] = useState<ReturnType<typeof normalizeProperty> | null>(null);
  const property = liveProperty?.id === propertyId ? liveProperty : propertyById(propertyId) || propertyById('prop-01')!;
  const room = property.rooms.find((r) => r.id === sp.get('roomId')) || property.rooms[0];
  const checkIn = sp.get('checkIn') || addDays(todayIso(), 7);
  const checkOut = sp.get('checkOut') || addDays(todayIso(), 9);
  const guests = Number(sp.get('guests') || 2); const rooms = Number(sp.get('rooms') || 1);

  const [step, setStep] = useState(1);
  const [hold, setHold] = useState<Hold | null>(null);
  const [serverQuote, setServerQuote] = useState<ServerQuote | null>(null);
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [simulate, setSimulate] = useState<'success' | 'failure'>('success');
  const [paying, setPaying] = useState(false);
  const [payError, setPayError] = useState<string | null>(null);
  const [confirmation, setConfirmation] = useState<Booking | null>(null);
  const creatingHold = useRef(false);

  const form = useForm<GuestForm>({
    resolver: zodResolver(guestSchema),
    defaultValues: { name: auth?.name || '', email: auth?.email || '', phone: '', requests: '', promo: (sp.get('promo') || '').toUpperCase() },
  });
  const promo = form.watch('promo');
  const estimate = useMemo(() => quoteFor(property, room, checkIn, checkOut, guests, rooms, promo), [property, room, checkIn, checkOut, guests, rooms, promo]);
  const quote = serverQuote ? {
    ...estimate, total: serverQuote.total, roomTotal: serverQuote.roomSubtotal, discount: serverQuote.discount,
    promoApplied: serverQuote.promoCode ?? undefined, taxes: serverQuote.taxes, serviceFee: serverQuote.serviceFee,
    nightCount: serverQuote.nightCount, nights: serverQuote.nights.map((night) => ({
      date: night.date, rate: night.adjustedPaise / 100, notes: [],
    })),
    extraGuestFee: serverQuote.nights.reduce((total, night) => total + night.extraGuestPaise / 100, 0),
  } : estimate;
  const expired = hold !== null && secondsLeft <= 0 && !confirmation;

  useEffect(() => {
    let current = true;
    apiFetch(`/properties/${encodeURIComponent(propertyId)}?checkIn=${encodeURIComponent(checkIn)}&checkOut=${encodeURIComponent(checkOut)}`)
      .then((data) => { if (current) setLiveProperty(normalizeProperty(data)); })
      .catch(() => { if (current && !OFFLINE_DEMO) setPayError('Stay details are temporarily unavailable.'); });
    return () => { current = false; };
  }, [propertyId, checkIn, checkOut]);

  async function createHold() {
    if (creatingHold.current) return; creatingHold.current = true;
    setPayError(null);
    try {
      if (auth && !auth.demo) {
        const h = await apiFetch<{ id: string; expiresAt: string; quote: ServerQuote }>('/holds', {
          method: 'POST', body: JSON.stringify({ propertyId, roomTypeId: room.id, checkIn, checkOut, guests, rooms, promoCode: promo?.trim() || null }),
        });
        setServerQuote(h.quote);
        setHold({ id: h.id, expiresAt: Date.parse(h.expiresAt), fromApi: true });
      } else if (OFFLINE_DEMO) {
        setHold({ id: `hold-local-${Date.now()}`, expiresAt: Date.now() + 600_000, fromApi: false });
      } else throw new Error('Sign in as a traveler to hold this room.');
      setStep(2);
    } catch (error) {
      setPayError(error instanceof Error ? error.message : 'The room could not be held.');
    } finally { creatingHold.current = false; }
  }

  useEffect(() => {
    if (!hold || confirmation) return;
    const tick = () => setSecondsLeft(Math.max(0, Math.floor((hold.expiresAt - Date.now()) / 1000)));
    tick(); const iv = setInterval(tick, 1000); return () => clearInterval(iv);
  }, [hold, confirmation]);

  const mmss = `${String(Math.floor(secondsLeft / 60)).padStart(2, '0')}:${String(secondsLeft % 60).padStart(2, '0')}`;

  async function pay(values: GuestForm) {
    if (!hold || expired) { setPayError('Your hold has expired. Create a fresh hold to continue — the room price is unchanged in this demo.'); return; }
    setPaying(true); setPayError(null);
    try {
      let reference = `TS-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
      let reservationId = `bk-${Date.now()}`;
      if (hold.fromApi && auth && !auth.demo) {
        const res: any = await apiFetch('/reservations', { method: 'POST', body: JSON.stringify({ holdId: hold.id, guest: { name: values.name, email: values.email, phone: values.phone } }) });
        const reservation = res?.reservation ?? res;
        reservationId = String(reservation?.id || reservationId); reference = reservation?.reference || reference;
        const payment = await apiFetch('/payments', { method: 'POST', body: JSON.stringify({ reservationId, method: 'sandbox_card', simulate }) });
        if (payment.reservation.status !== 'CONFIRMED') {
          throw new Error(payment.reservation.status === 'EXPIRED'
            ? 'The hold expired. Any successful late payment was refunded.'
            : 'Sandbox payment declined. Retry while your reservation is payable.');
        }
        const booking = normalizeBooking(payment.reservation);
        setConfirmation(booking); setStep(3);
        toast(`Booking ${booking.reference} confirmed!`);
        return;
      } else if (simulate === 'failure') {
        await new Promise((r) => setTimeout(r, 900));
        throw new Error('Sandbox payment declined (simulated). Your hold is still active — switch to “Success” and retry.');
      } else {
        await new Promise((r) => setTimeout(r, 900));
      }
      const booking: Booking = {
        id: reservationId, reference, propertyId: property.id, propertyName: property.name, city: property.city, roomName: room.name,
        guestName: values.name, email: values.email, phone: values.phone, checkIn, checkOut, guests, rooms, status: 'CONFIRMED',
        roomTotal: quote.roomTotal, total: quote.total, paid: quote.total, createdAt: todayIso(),
        paymentMethod: 'Sandbox card •••• 4242', notes: values.requests || undefined, promo: quote.promoApplied,
      };
      saveBookings([booking, ...getBookings()]);
      setConfirmation(booking); setStep(3);
      toast(`Booking ${reference} confirmed!`);
    } catch (e: any) {
      setPayError(e?.message || 'Payment failed. Please retry.');
      toast('Payment failed — you can retry while the hold is active.', 'error');
    } finally { setPaying(false); }
  }

  const itineraryText = (b: Booking) => [
    'TripSphere — Booking confirmation (synthetic demo)', '='.repeat(52),
    `Reference: ${b.reference}`, `Guest: ${b.guestName} <${b.email}> ${b.phone}`,
    `Property: ${b.propertyName}, ${b.city}`, `Room: ${b.roomName}`,
    `Check-in: ${b.checkIn} (2 PM)   Check-out: ${b.checkOut} (11 AM)`,
    `Guests: ${b.guests}   Rooms: ${b.rooms}`, `Status: ${b.status}`,
    `Total paid (sandbox): ${inr2(b.paid)} via ${b.paymentMethod}`,
    b.promo ? `Promo applied: ${b.promo}` : '', '', 'Synthetic demo data — not real booking inventory.',
  ].filter(Boolean).join('\n');

  if (!property) return <div className="mx-auto max-w-3xl px-4 py-16"><EmptyState title="Nothing to check out" body="Pick a stay first." action={<Link href="/search"><Btn>Search stays</Btn></Link>} /></div>;

  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl font-extrabold tracking-tight text-navy-950 dark:text-white">Checkout</h1><DemoModePill />
      </div>
      <ol className="mt-5 flex flex-wrap gap-2" aria-label="Checkout progress">
        {['Guest details', 'Hold & payment', 'Confirmation'].map((label, i) => (
          <li key={label} aria-current={step === i + 1 ? 'step' : undefined}
            className={`flex items-center gap-2 rounded-full px-4 py-2 text-sm font-bold ${step >= i + 1 ? 'bg-navy-800 text-white dark:bg-ocean-600' : 'bg-white text-navy-400 border border-navy-100 dark:bg-navy-900 dark:border-navy-800'}`}>
            <span className="flex h-5 w-5 items-center justify-center rounded-full bg-white/20 text-xs">{step > i + 1 ? '✓' : i + 1}</span>{label}</li>
        ))}
      </ol>
      {!auth && step < 3 && <p className="mt-4 rounded-2xl bg-amber-50 px-4 py-3 text-sm text-amber-800 dark:bg-amber-950 dark:text-amber-200"><Link href={`/login?returnTo=${encodeURIComponent('/checkout?' + sp.toString())}`} className="font-bold underline">Sign in as a traveler</Link> to reserve this room.</p>}

      <div className="mt-7 grid gap-7 lg:grid-cols-[1fr_380px]">
        <div>
          {step === 1 && (
            <Card className="p-6 sm:p-8">
              <h2 className="text-lg font-extrabold text-navy-950 dark:text-white">Guest details</h2>
              <form className="mt-5 space-y-4" noValidate onSubmit={form.handleSubmit(createHold)}>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Full name" error={form.formState.errors.name?.message}><input autoComplete="name" placeholder="Aarav Mehta" className={inputCls} {...form.register('name')} /></Field>
                  <Field label="Email" error={form.formState.errors.email?.message}><input type="email" autoComplete="email" placeholder="you@example.com" className={inputCls} {...form.register('email')} /></Field>
                </div>
                <Field label="Phone" error={form.formState.errors.phone?.message}><input autoComplete="tel" placeholder="+91 98765 43210" className={inputCls} {...form.register('phone')} /></Field>
                <Field label="Special requests (optional)"><textarea rows={3} placeholder="High floor, early check-in, extra pillows…" className={inputCls} {...form.register('requests')} /></Field>
                <Field label="Promo code" hint="TRIP10 = 10% off room subtotal, capped at ₹3,000"><input placeholder="TRIP10" className={inputCls} {...form.register('promo')} /></Field>
                {promo && !quote.discount && <p role="alert" className="text-sm font-medium text-amber-600">That promo code isn’t recognised — try TRIP10.</p>}
                {payError && <p role="alert" className="text-sm font-medium text-red-700">{payError}</p>}
                <Btn type="submit" className="w-full py-3" disabled={form.formState.isSubmitting || (!OFFLINE_DEMO && auth?.role !== 'TRAVELER')}>Continue — hold my room for 10 minutes</Btn>
                <p className="text-center text-xs text-navy-400">Synthetic demo data — not real booking inventory. No real payment will be taken.</p>
              </form>
            </Card>
          )}

          {step === 2 && (
            <Card className="p-6 sm:p-8">
              <h2 className="text-lg font-extrabold text-navy-950 dark:text-white">Hold & sandbox payment</h2>
              {expired ? (
                <div role="alert" className="mt-5 rounded-2xl border border-red-200 bg-red-50 p-5 dark:border-red-900 dark:bg-red-950/40">
                  <p className="flex items-center gap-2 font-bold text-red-800 dark:text-red-200"><AlertTriangle className="h-5 w-5" /> Your hold expired</p>
                  <p className="mt-1 text-sm text-red-600 dark:text-red-300">Inventory was released after 10 minutes. Create a fresh hold to continue at the same demo price.</p>
                  <Btn className="mt-4" onClick={async () => { setPayError(null); await createHold(); toast('Fresh 10-minute hold created'); }}><RefreshCw className="h-4 w-4" /> Create a new hold</Btn>
                </div>
              ) : (
                <div className="mt-5 flex flex-wrap items-center gap-3 rounded-2xl bg-ocean-50 px-4 py-3.5 dark:bg-ocean-950" role="status" aria-live="polite">
                  <Timer className="h-5 w-5 text-ocean-700 dark:text-ocean-300" />
                  <span className="text-sm text-ocean-900 dark:text-ocean-100">Room held{hold?.fromApi ? ' by the server' : ' locally (demo)'} · <strong>{hold?.id}</strong></span>
                  <span className={`ml-auto rounded-xl px-3 py-1 font-mono text-lg font-extrabold ${secondsLeft < 60 ? 'bg-red-100 text-red-700' : 'bg-white text-navy-900 dark:bg-navy-900 dark:text-white'}`}>{hold ? mmss : '––:––'}</span>
                </div>
              )}

              <fieldset className="mt-6">
                <legend className="flex items-center gap-2 font-bold text-navy-950 dark:text-white"><CreditCard className="h-5 w-5 text-ocean-600" /> Sandbox card •••• 4242</legend>
                <p className="mt-1 text-sm text-navy-500 dark:text-navy-300">Choose the simulated provider outcome to test both paths. This never touches a real card.</p>
                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  {(['success', 'failure'] as const).map((s) => (
                    <label key={s} className={`flex cursor-pointer items-start gap-3 rounded-2xl border p-4 transition ${simulate === s ? 'border-ocean-500 bg-ocean-50 dark:bg-ocean-950' : 'border-navy-100 bg-white dark:border-navy-800 dark:bg-navy-900'}`}>
                      <input type="radio" name="simulate" value={s} checked={simulate === s} onChange={() => setSimulate(s)} className="mt-1 h-4 w-4 accent-ocean-600" />
                      <span><strong className="block capitalize text-navy-950 dark:text-white">Simulate {s}</strong>
                        <span className="text-sm text-navy-500 dark:text-navy-300">{s === 'success' ? 'Payment approves and the reservation confirms.' : 'Provider declines; hold stays active for retry.'}</span></span>
                    </label>
                  ))}
                </div>
              </fieldset>

              {payError && <p role="alert" className="mt-4 flex gap-2 rounded-2xl bg-red-50 px-4 py-3 text-sm font-medium text-red-700 dark:bg-red-950 dark:text-red-200"><AlertTriangle className="h-4 w-4 shrink-0" />{payError}</p>}

              <div className="mt-6 flex flex-wrap gap-3">
                <Btn variant="secondary" onClick={() => setStep(1)} disabled={paying}>Back to guest details</Btn>
                <Btn className="flex-1 py-3" disabled={paying || expired || !hold} onClick={form.handleSubmit(pay)}>
                  {paying ? <><Loader2 className="h-4 w-4 animate-spin" /> Processing sandbox payment…</> : <><Lock className="h-4 w-4" /> Pay {inr2(quote.total)} (sandbox)</>}
                </Btn>
              </div>
            </Card>
          )}

          {step === 3 && confirmation && (
            <Card className="p-6 text-center sm:p-10">
              <PartyPopper className="mx-auto h-12 w-12 text-ocean-500" />
              <h2 className="mt-3 text-2xl font-extrabold text-navy-950 dark:text-white">Booking confirmed!</h2>
              <p className="mt-1 text-navy-500 dark:text-navy-300">Reference <strong className="text-navy-950 dark:text-white">{confirmation.reference}</strong> · confirmation saved to this browser{auth ? ' and your traveler workspace' : ''}.</p>
              <div className="mx-auto mt-6 max-w-md rounded-3xl bg-navy-50 p-5 text-left text-sm dark:bg-navy-800">
                <p className="flex justify-between py-1"><span className="text-navy-400">Property</span><strong className="text-right text-navy-950 dark:text-white">{confirmation.propertyName}, {confirmation.city}</strong></p>
                <p className="flex justify-between py-1"><span className="text-navy-400">Room</span><strong className="text-navy-950 dark:text-white">{confirmation.roomName}</strong></p>
                <p className="flex justify-between py-1"><span className="text-navy-400">Dates</span><strong className="text-navy-950 dark:text-white">{prettyDate(confirmation.checkIn)} → {prettyDate(confirmation.checkOut)}</strong></p>
                <p className="flex justify-between py-1"><span className="text-navy-400">Guest</span><strong className="text-navy-950 dark:text-white">{confirmation.guestName} · {confirmation.guests} guests</strong></p>
                <p className="flex justify-between border-t border-navy-100 py-2 dark:border-navy-700"><span className="text-navy-400">Paid (sandbox)</span><strong className="text-navy-950 dark:text-white">{inr2(confirmation.paid)}</strong></p>
                <p className="flex items-center gap-1.5 pt-1 text-emerald-600"><CheckCircle2 className="h-4 w-4" /> Status: CONFIRMED</p>
              </div>
              <div className="mt-6 flex flex-wrap justify-center gap-3">
                <Btn onClick={() => downloadFile(`tripsphere-${confirmation.reference}.txt`, itineraryText(confirmation))}>Download itinerary (.txt)</Btn>
                <Link href="/traveler"><Btn variant="secondary">View my trips</Btn></Link>
                <Link href="/search"><Btn variant="ghost">Book another stay</Btn></Link>
              </div>
            </Card>
          )}
        </div>

        {/* Price summary */}
        <aside><Card className="sticky top-28 overflow-hidden">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={property.image} alt={property.name} className="h-40 w-full object-cover" />
          <div className="p-5">
            <h2 className="font-extrabold text-navy-950 dark:text-white">{property.name}</h2>
            <p className="text-sm text-navy-500 dark:text-navy-300">{room.name} · {property.city}</p>
            <p className="mt-2 flex items-center gap-2 text-sm text-navy-600 dark:text-navy-200"><CalendarDays className="h-4 w-4 text-ocean-600" />{prettyDate(checkIn)} → {prettyDate(checkOut)} · {quote.nightCount} night{quote.nightCount > 1 ? 's' : ''} · {guests} guests · {rooms} room{rooms > 1 ? 's' : ''}</p>
            <div className="mt-4 space-y-1.5 border-t border-navy-100 pt-4 text-sm dark:border-navy-800">
              {quote.nights.map((n) => (
                <p key={n.date} className="flex justify-between text-navy-500 dark:text-navy-300"><span>{prettyDate(n.date)}{n.notes.length ? <span className="block text-[11px] text-navy-400">{n.notes.join(' · ')}</span> : null}</span><span>{inr2(n.rate * rooms)}</span></p>
              ))}
              {quote.extraGuestFee > 0 && <p className="flex justify-between text-navy-500 dark:text-navy-300"><span>Extra guest fee</span><span>{inr2(quote.extraGuestFee)}</span></p>}
              {quote.discount > 0 && <p className="flex justify-between font-semibold text-emerald-600"><span>Promo TRIP10</span><span>−{inr2(quote.discount)}</span></p>}
              <p className="flex justify-between text-navy-500 dark:text-navy-300"><span>GST (12%)</span><span>{inr2(quote.taxes)}</span></p>
              <p className="flex justify-between text-navy-500 dark:text-navy-300"><span>Service fee (5%)</span><span>{inr2(quote.serviceFee)}</span></p>
              <p className="flex justify-between border-t border-navy-100 pt-2.5 text-base font-extrabold text-navy-950 dark:border-navy-800 dark:text-white"><span>Total (INR)</span><span>{inr2(quote.total)}</span></p>
            </div>
            <p className="mt-3"><Badge tone="green">{room.cancellation}</Badge></p>
            <p className="mt-2 text-xs text-navy-400">Cancellation: free &gt;7 days out, then 25% / 50% / 100% of room total. Synthetic demo pricing per CONTRACT v1.</p>
          </div>
        </Card></aside>
      </div>
    </div>
  );
}

export default function CheckoutPage() {
  return <Suspense fallback={<div className="mx-auto max-w-6xl px-4 py-16 text-center text-navy-400">Loading checkout…</div>}><CheckoutInner /></Suspense>;
}
