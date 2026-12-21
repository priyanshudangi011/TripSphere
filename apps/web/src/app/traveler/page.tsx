'use client';
import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { zodResolver } from '../login/zodResolver';
import { Bell, CalendarDays, Download, Heart, Receipt, Settings, Briefcase, XCircle } from 'lucide-react';
import { NOTIFICATIONS_SEED, cancellationCalc, inr, inr2, prettyDate, propertyById, todayIso, type Booking } from '@/lib/data';
import { apiFetch, getBookings, mutate, normalizeBooking, saveBookings } from '@/lib/api';
import { useApp, useLocalState } from '@/lib/store';
import { Badge, Btn, Card, EmptyState, Field, Modal, PageHead, PropertyCard, RoleGate, StatusBadge, Table, Tabs, Td, downloadFile, inputCls } from '@/components/ui';

const profileSchema = z.object({ name: z.string().min(2, 'Name is required'), email: z.string().email('Valid email required'), phone: z.string().min(8, 'Valid phone required'), city: z.string().optional(), newsletter: z.boolean().optional() });
type ProfileForm = z.infer<typeof profileSchema>;

export default function TravelerPage() {
  const { auth, toast, wishlist } = useApp();
  const [tab, setTab] = useState<'trips' | 'wishlist' | 'payments' | 'notifications' | 'profile'>('trips');
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [detail, setDetail] = useState<Booking | null>(null);
  const [cancelling, setCancelling] = useState<Booking | null>(null);
  const [notifications, setNotifications] = useLocalState('ts_notifications', () => NOTIFICATIONS_SEED);
  const form = useForm<ProfileForm>({ resolver: zodResolver(profileSchema), defaultValues: { name: 'Aarav Mehta', email: 'traveler@tripsphere.demo', phone: '+91 98765 43210', city: 'Pune', newsletter: true } });

  useEffect(() => { if (auth?.demo) setBookings(getBookings()); }, [auth?.demo]);
  const trips = useQuery({
    queryKey: ['itinerary', auth?.token],
    queryFn: async () => (await apiFetch<any[]>('/itinerary/mine')).map(normalizeBooking),
    enabled: auth?.role === 'TRAVELER' && !auth.demo,
  });
  const mine = useMemo(() => auth?.demo
    ? bookings.filter((b) => b.email === auth.email || b.guestName === auth.name)
    : trips.data ?? [], [bookings, auth, trips.data]);
  const upcoming = mine.filter((b) => ['CONFIRMED', 'CHECKED_IN', 'PENDING_PAYMENT'].includes(b.status));
  const completed = mine.filter((b) => ['COMPLETED', 'CHECKED_OUT'].includes(b.status));
  const cancelled = mine.filter((b) => b.status === 'CANCELLED');

  if (!auth || auth.role !== 'TRAVELER') return <RoleGate role="TRAVELER" title="Traveler workspace" />;

  const persist = (next: Booking[]) => { setBookings(next); saveBookings(next); };
  const doCancel = async (b: Booking) => {
    let refund: number;
    if (auth.demo) {
      const calc = cancellationCalc(b.checkIn, b.roomTotal, b.total);
      refund = calc.refund;
      persist(bookings.map((x) => x.id === b.id ? { ...x, status: 'CANCELLED' as const, cancellationFee: calc.fee, refund } : x));
    } else {
      const result = await mutate(`/reservations/${b.id}/cancel`, { method: 'POST', body: '{}' });
      if (!result.ok) { toast(result.error ?? 'Cancellation failed', 'error'); return; }
      refund = (result.data.refund?.amountPaise ?? 0) / 100;
      await trips.refetch();
    }
    setCancelling(null); setDetail(null);
    toast(`Booking ${b.reference} cancelled. Sandbox refund: ${inr(refund)}.`);
  };
  const confirmationText = (b: Booking) => [
    'TripSphere — Booking confirmation (synthetic demo)', '='.repeat(52), `Reference: ${b.reference}`,
    `Guest: ${b.guestName} <${b.email}> ${b.phone}`, `Property: ${b.propertyName}, ${b.city}`, `Room: ${b.roomName}`,
    `Check-in: ${b.checkIn} (2 PM)  Check-out: ${b.checkOut} (11 AM)`, `Guests: ${b.guests}  Rooms: ${b.rooms}`,
    `Status: ${b.status}`, `Total: ${inr2(b.total)}  Paid: ${inr2(b.paid)} via ${b.paymentMethod}`,
    b.refund != null ? `Refund: ${inr2(b.refund)} (cancellation fee ${inr2(b.cancellationFee || 0)})` : '',
    '', 'Synthetic demo data — not real booking inventory.',
  ].filter(Boolean).join('\n');
  const downloadHtml = (b: Booking) => downloadFile(`tripsphere-${b.reference}.html`,
    `<!doctype html><html><head><title>TripSphere ${b.reference}</title><style>body{font-family:system-ui;max-width:640px;margin:40px auto;color:#0a1c33}h1{color:#1a6f94}table{width:100%;border-collapse:collapse}td{padding:8px;border-bottom:1px solid #d9e7f5}</style></head><body><h1>TripSphere booking ${b.reference}</h1><table>${[['Property', `${b.propertyName}, ${b.city}`], ['Room', b.roomName], ['Guest', b.guestName], ['Dates', `${b.checkIn} → ${b.checkOut}`], ['Status', b.status], ['Total paid (sandbox)', inr2(b.paid)]].map(([k, v]) => `<tr><td>${k}</td><td><strong>${v}</strong></td></tr>`).join('')}</table><p>Synthetic demo data — not real booking inventory.</p></body></html>`, 'text/html');

  const TripList = ({ list, empty }: { list: Booking[]; empty: string }) => list.length === 0
    ? <EmptyState title="Nothing here yet" body={empty} action={<Link href="/search"><Btn>Find a stay</Btn></Link>} />
    : <div className="space-y-4">{list.map((b) => {
        const p = propertyById(b.propertyId);
        return (
          <Card key={b.id} className="overflow-hidden sm:flex">
            {p && /* eslint-disable-next-line @next/next/no-img-element */ <img src={p.image} alt={b.propertyName} className="h-44 w-full object-cover sm:h-auto sm:w-56" />}
            <div className="flex-1 p-5">
              <div className="flex flex-wrap items-center gap-2"><strong className="text-navy-950 dark:text-white">{b.propertyName}</strong><StatusBadge status={b.status} /><Badge>{b.reference}</Badge></div>
              <p className="mt-1 text-sm text-navy-500 dark:text-navy-300">{b.roomName} · {b.city} · {b.guests} guests</p>
              <p className="mt-1 flex items-center gap-1.5 text-sm text-navy-600 dark:text-navy-200"><CalendarDays className="h-4 w-4 text-ocean-600" />{prettyDate(b.checkIn)} → {prettyDate(b.checkOut)}</p>
              <p className="mt-1 text-sm text-navy-500 dark:text-navy-300">Total {inr2(b.total)} · Paid {inr2(b.paid)}{b.refund != null ? ` · Refunded ${inr2(b.refund)}` : ''}</p>
              <div className="mt-3 flex flex-wrap gap-2">
                <Btn variant="secondary" onClick={() => setDetail(b)}>Reservation details</Btn>
                <Btn variant="secondary" onClick={() => downloadFile(`tripsphere-${b.reference}.txt`, confirmationText(b))}><Download className="h-4 w-4" /> Confirmation</Btn>
                {['CONFIRMED', 'PENDING_PAYMENT'].includes(b.status) && b.checkIn >= todayIso() && <Btn variant="danger" onClick={() => setCancelling(b)}><XCircle className="h-4 w-4" /> Cancel booking</Btn>}
              </div>
            </div>
          </Card>
        );
      })}</div>;

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
      <PageHead title={`Namaste, ${auth.name.split(' ')[0]}`} sub="Your trips, wishlist, payments and profile — synthetic demo workspace."
        action={<Link href="/search"><Btn>Book a new stay</Btn></Link>} />
      <Tabs value={tab} onChange={setTab} tabs={[
        { id: 'trips', label: 'My trips', icon: <Briefcase className="h-4 w-4" /> },
        { id: 'wishlist', label: `Wishlist (${wishlist.length})`, icon: <Heart className="h-4 w-4" /> },
        { id: 'payments', label: 'Payments & refunds', icon: <Receipt className="h-4 w-4" /> },
        { id: 'notifications', label: `Notifications (${notifications.filter((n) => !n.read).length})`, icon: <Bell className="h-4 w-4" /> },
        { id: 'profile', label: 'Profile & settings', icon: <Settings className="h-4 w-4" /> },
      ]} />

      <div className="mt-6">
        {trips.isError && <p role="alert" className="mb-4 text-sm text-red-700">Trips could not be loaded. <button className="underline" onClick={() => trips.refetch()}>Retry</button></p>}
        {tab === 'trips' && <div className="space-y-10">
          <section><h2 className="mb-4 text-xl font-extrabold text-navy-950 dark:text-white">Upcoming trips</h2><TripList list={upcoming} empty="No upcoming trips. Your next synthetic getaway is one search away." /></section>
          <section><h2 className="mb-4 text-xl font-extrabold text-navy-950 dark:text-white">Completed</h2><TripList list={completed} empty="Completed stays will appear here after checkout." /></section>
          <section><h2 className="mb-4 text-xl font-extrabold text-navy-950 dark:text-white">Cancelled</h2><TripList list={cancelled} empty="No cancelled bookings — nice and tidy." /></section>
        </div>}

        {tab === 'wishlist' && (wishlist.length === 0
          ? <EmptyState title="Your wishlist is empty" body="Tap the heart on any property to save it here for later." action={<Link href="/search"><Btn>Browse stays</Btn></Link>} />
          : <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">{wishlist.map(propertyById).filter(Boolean).map((p) => p && <PropertyCard key={p.id} p={p} />)}</div>)}

        {tab === 'payments' && <Table head={['Reference', 'Property', 'Date', 'Method', 'Amount', 'Type', 'Status']}>
          {mine.flatMap((b) => [
            <tr key={`${b.id}-pay`}><Td className="font-semibold">{b.reference}</Td><Td>{b.propertyName}</Td><Td>{prettyDate(b.createdAt)}</Td><Td>{b.paymentMethod}</Td><Td>{inr2(b.paid)}</Td><Td>Payment</Td><Td><StatusBadge status={b.paid > 0 ? 'Paid' : 'Pending'} /></Td></tr>,
            ...(b.refund != null ? [<tr key={`${b.id}-ref`}><Td className="font-semibold">{b.reference}</Td><Td>{b.propertyName}</Td><Td>{prettyDate(b.createdAt)}</Td><Td>{b.paymentMethod}</Td><Td className="text-emerald-600">−{inr2(b.refund)}</Td><Td>Refund</Td><Td><StatusBadge status="COMPLETED" /></Td></tr>] : []),
          ])}
        </Table>}

        {tab === 'notifications' && <Card className="divide-y divide-navy-50 dark:divide-navy-800">
          {notifications.map((n) => (
            <div key={n.id} className="flex gap-3 p-5">
              <span className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${n.read ? 'bg-navy-200' : 'bg-ocean-500'}`} />
              <div className="flex-1"><strong className="text-navy-950 dark:text-white">{n.title}</strong><p className="text-sm text-navy-500 dark:text-navy-300">{n.body}</p><p className="mt-0.5 text-xs text-navy-400">{n.time}</p></div>
              {!n.read && <Btn variant="ghost" onClick={() => setNotifications(notifications.map((x) => x.id === n.id ? { ...x, read: true } : x))}>Mark read</Btn>}
            </div>
          ))}
          <div className="p-4"><Btn variant="secondary" onClick={() => setNotifications(notifications.map((n) => ({ ...n, read: true })))}>Mark all read</Btn></div>
        </Card>}

        {tab === 'profile' && <Card className="mx-auto max-w-2xl p-6 sm:p-8">
          <h2 className="text-lg font-extrabold text-navy-950 dark:text-white">Profile & settings</h2>
          <form className="mt-5 space-y-4" noValidate onSubmit={form.handleSubmit((v) => toast(`Profile saved for ${v.name} (demo)`))}>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Full name" error={form.formState.errors.name?.message}><input className={inputCls} {...form.register('name')} /></Field>
              <Field label="Email" error={form.formState.errors.email?.message}><input type="email" className={inputCls} {...form.register('email')} /></Field>
              <Field label="Phone" error={form.formState.errors.phone?.message}><input className={inputCls} {...form.register('phone')} /></Field>
              <Field label="Home city"><input className={inputCls} {...form.register('city')} /></Field>
            </div>
            <label className="flex cursor-pointer items-center gap-2.5 text-sm text-navy-700 dark:text-navy-200"><input type="checkbox" className="h-4 w-4 accent-ocean-600" {...form.register('newsletter')} /> Email me price-drop alerts and demo offers</label>
            <Btn type="submit">Save profile</Btn>
          </form>
        </Card>}
      </div>

      <Modal open={!!detail} onClose={() => setDetail(null)} title={detail ? `Reservation ${detail.reference}` : ''}>
        {detail && <div className="space-y-2 text-sm">
          {[['Property', `${detail.propertyName}, ${detail.city}`], ['Room', detail.roomName], ['Guest', `${detail.guestName} · ${detail.email}`],
            ['Dates', `${prettyDate(detail.checkIn)} → ${prettyDate(detail.checkOut)}`], ['Guests / rooms', `${detail.guests} / ${detail.rooms}`],
            ['Status', detail.status.replace(/_/g, ' ')], ['Room total', inr2(detail.roomTotal)], ['Total', inr2(detail.total)], ['Paid', inr2(detail.paid)],
            ...(detail.refund != null ? [['Refund', inr2(detail.refund)] as [string, string]] : []),
            ...(detail.notes ? [['Requests', detail.notes] as [string, string]] : [])].map(([k, v]) => (
            <p key={k} className="flex justify-between gap-4 border-b border-navy-50 py-1.5 dark:border-navy-800"><span className="text-navy-400">{k}</span><strong className="text-right text-navy-900 dark:text-navy-50">{v}</strong></p>
          ))}
          <div className="flex flex-wrap gap-2 pt-3">
            <Btn variant="secondary" onClick={() => downloadFile(`tripsphere-${detail.reference}.txt`, confirmationText(detail))}><Download className="h-4 w-4" /> .txt</Btn>
            <Btn variant="secondary" onClick={() => downloadHtml(detail)}><Download className="h-4 w-4" /> .html</Btn>
            {['CONFIRMED', 'PENDING_PAYMENT'].includes(detail.status) && <Btn variant="danger" onClick={() => setCancelling(detail)}>Cancel booking</Btn>}
          </div>
        </div>}
      </Modal>

      <Modal open={!!cancelling} onClose={() => setCancelling(null)} title="Cancel this booking?">
        {cancelling && (() => { const calc = cancellationCalc(cancelling.checkIn, cancelling.roomTotal, cancelling.total); return (
          <div className="space-y-3 text-sm">
            <p className="text-navy-600 dark:text-navy-200">{cancelling.propertyName} · {prettyDate(cancelling.checkIn)} → {prettyDate(cancelling.checkOut)} · {calc.daysLeft} days before check-in.</p>
            <div className="rounded-2xl bg-navy-50 p-4 dark:bg-navy-800">
              <p className="flex justify-between py-1"><span>Cancellation policy</span><strong>{calc.pct === 0 ? 'Free cancellation' : `${calc.pct}% of room total`}</strong></p>
              <p className="flex justify-between py-1"><span>Cancellation fee</span><strong>{inr2(calc.fee)}</strong></p>
              <p className="flex justify-between py-1"><span>Refund to sandbox card</span><strong className="text-emerald-600">{inr2(calc.refund)}</strong></p>
            </div>
            <div className="flex gap-2 pt-1"><Btn variant="secondary" className="flex-1" onClick={() => setCancelling(null)}>Keep booking</Btn>
              <Btn variant="danger" className="flex-1" onClick={() => doCancel(cancelling)}>Yes, cancel & refund</Btn></div>
          </div>); })()}
      </Modal>
    </div>
  );
}
