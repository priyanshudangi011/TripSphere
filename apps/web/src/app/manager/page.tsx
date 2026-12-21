'use client';
import React, { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { AlertTriangle, BedDouble, Bell, CalendarRange, Download, IndianRupee, LogIn, LogOut, Percent, Plus, Trash2, Users } from 'lucide-react';
import { NOTIFICATIONS_SEED, PROPERTIES, addDays, inr, prettyDate, todayIso, type Booking } from '@/lib/data';
import { apiFetch, getBookings, mutate, normalizeBooking, normalizeProperty, saveBookings } from '@/lib/api';
import { useApp, useLocalState } from '@/lib/store';
import { Badge, Btn, Card, EmptyState, Field, Modal, PageHead, RoleGate, StatCard, StatusBadge, Table, Tabs, Td, cx, downloadFile, inputCls } from '@/components/ui';

interface RatePlan { id: string; name: string; propertyId: string; adjustment: number; minStay: number; refundable: boolean }
interface Promo { id: string; code: string; discount: number; cap: number; active: boolean }
type InvOverride = Record<string, { available: number; rate: number }>;

export default function ManagerPage() {
  const { auth, toast } = useApp();
  const [tab, setTab] = useState<'overview' | 'properties' | 'inventory' | 'rates' | 'bookings' | 'guests' | 'reports' | 'more'>('overview');
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [inv, setInv] = useLocalState<InvOverride>('ts_inventory', () => ({}));
  const [demoRatePlans, setRatePlans] = useLocalState<RatePlan[]>('ts_rate_plans', () => [
    { id: 'rp-1', name: 'Flexible Best Available', propertyId: 'prop-01', adjustment: 0, minStay: 1, refundable: true },
    { id: 'rp-2', name: 'Advance Purchase −12%', propertyId: 'prop-01', adjustment: -12, minStay: 2, refundable: false },
    { id: 'rp-3', name: 'Weekend Escape +8%', propertyId: 'prop-02', adjustment: 8, minStay: 2, refundable: true },
  ]);
  const [promos, setPromos] = useLocalState<Promo[]>('ts_promos', () => [
    { id: 'pr-1', code: 'TRIP10', discount: 10, cap: 3000, active: true },
    { id: 'pr-2', code: 'MONSOON15', discount: 15, cap: 4500, active: false },
  ]);
  const [invProp, setInvProp] = useState('prop-01'); const [invRoom, setInvRoom] = useState('');
  const [cell, setCell] = useState<{ date: string; available: number; rate: number } | null>(null);
  const [planForm, setPlanForm] = useState({ name: '', propertyId: 'prop-01', adjustment: 0, minStay: 1, refundable: true });
  const [promoForm, setPromoForm] = useState({ code: '', discount: 10, cap: 3000 });
  const [settings, setSettings] = useLocalState('ts_manager_settings', () => ({ autoConfirm: true, overbookGuard: true, emailAlerts: true }));

  const live = auth?.role === 'PROPERTY_MANAGER' && !auth.demo;
  const managed = useQuery({ queryKey: ['manager-properties', auth?.token], enabled: live,
    queryFn: async () => (await apiFetch<any[]>('/manager/properties')).map(normalizeProperty) });
  const reservations = useQuery({ queryKey: ['manager-bookings', auth?.token], enabled: live,
    queryFn: async () => (await apiFetch<any[]>('/manager/bookings')).map(normalizeBooking) });
  const dashboard = useQuery({ queryKey: ['manager-dashboard', auth?.token], enabled: live,
    queryFn: () => apiFetch<{ revenue: number; occupancyNext7Days: number }>('/manager/dashboard') });
  const plans = useQuery({ queryKey: ['manager-rate-plans', auth?.token], enabled: live,
    queryFn: () => apiFetch<{ id: string; name: string; propertyId: string; multiplier: number; refundable: boolean }[]>('/manager/rate-plans') });
  const ratePlans = live ? (plans.data ?? []).map((plan) => ({
    ...plan, adjustment: Math.round((plan.multiplier - 1) * 100), minStay: 1,
  })) : demoRatePlans;
  const inventory = useQuery({ queryKey: ['manager-inventory', auth?.token, invProp], enabled: live,
    queryFn: () => apiFetch<{ roomTypes: Array<{ roomTypeId: string; nights: Array<{ date: string; available: number; rate: number }> }> }>(`/manager/inventory?propertyId=${encodeURIComponent(invProp)}`) });
  const MANAGED = live ? managed.data ?? [] : PROPERTIES.slice(0, 8);
  const invProperty = MANAGED.find((p) => p.id === invProp) || MANAGED[0];
  useEffect(() => { if (auth?.demo) setBookings(getBookings()); }, [auth?.demo]);
  const managedIds = MANAGED.map((p) => p.id);
  const myBookings = live ? reservations.data ?? [] : bookings.filter((b) => managedIds.includes(b.propertyId));
  const active = myBookings.filter((b) => ['CONFIRMED', 'CHECKED_IN'].includes(b.status));
  const revenue = dashboard.data?.revenue ?? myBookings.reduce((s, b) => s + b.paid - (b.refund ?? 0), 0);
  const roomNights = Math.max(1, active.reduce((s, b) => s + Math.max(1, (Date.parse(b.checkOut) - Date.parse(b.checkIn)) / 86400000), 0));
  const occupancy = Math.round((dashboard.data?.occupancyNext7Days ?? 0) * 100);
  const arrivals = myBookings.filter((b) => b.checkIn === todayIso() || b.checkIn === addDays(todayIso(), 1));
  const departures = myBookings.filter((b) => b.checkOut === todayIso() || b.status === 'CHECKED_IN');
  const cancelRate = myBookings.length ? Math.round(myBookings.filter((b) => b.status === 'CANCELLED').length / myBookings.length * 100) : 0;
  const availableRooms = MANAGED.reduce((s, p) => s + p.rooms.reduce((a, r) => a + r.available, 0), 0);

  const chartData = useMemo(() => [...new Set(myBookings.map((b) => b.checkIn.slice(0, 7)))].sort().map((month) => {
    const stays = myBookings.filter((b) => b.checkIn.startsWith(month));
    return { month, revenue: stays.reduce((sum, b) => sum + b.paid - (b.refund ?? 0), 0), bookings: stays.length };
  }), [myBookings]);
  const dailyData = Array.from({ length: 14 }, (_, i) => {
    const date = addDays(todayIso(), i);
    return {
      day: prettyDate(date).slice(0, 6),
      occupancy: availableRooms ? Math.round(100 * myBookings.filter((b) =>
        ['CONFIRMED', 'CHECKED_IN'].includes(b.status) && b.checkIn <= date && date < b.checkOut)
        .reduce((sum, b) => sum + b.rooms, 0) / availableRooms) : 0,
      arrivals: myBookings.filter((b) => b.status === 'CONFIRMED' && b.checkIn === date).length,
    };
  });

  if (!auth || auth.role !== 'PROPERTY_MANAGER') return <RoleGate role="PROPERTY_MANAGER" title="Property manager workspace" />;
  if (!invProperty) return <div className="mx-auto max-w-6xl px-6 py-10"><PageHead title="Property manager" sub={managed.isError ? 'Properties could not be loaded.' : 'Loading assigned properties…'} /></div>;

  const persistBookings = (next: Booking[]) => { setBookings(next); saveBookings(next); };
  const bookingAction = async (b: Booking, action: 'check-in' | 'check-out') => {
    if (live) {
      const result = await mutate(`/manager/bookings/${b.id}/${action}`, { method: 'POST', body: '{}' });
      if (!result.ok) { toast(result.error ?? 'Booking update failed', 'error'); return; }
      await reservations.refetch();
    } else persistBookings(bookings.map((x) => x.id === b.id ? { ...x, status: action === 'check-in' ? 'CHECKED_IN' as const : 'CHECKED_OUT' as const } : x));
    toast(`${b.guestName} ${action === 'check-in' ? 'checked in' : 'checked out'} (${b.reference})`);
  };

  const invRoomObj = invProperty.rooms.find((r) => r.id === invRoom) || invProperty.rooms[0];
  const invDays = Array.from({ length: 14 }, (_, i) => addDays(todayIso(), i));
  const cellValue = (date: string) => (live
    ? inventory.data?.roomTypes.find((room) => room.roomTypeId === invRoomObj.id)?.nights.find((night) => night.date === date)
    : inv[`${invProperty.id}|${invRoomObj.id}|${date}`]) || { available: invRoomObj.available, rate: invRoomObj.basePrice };
  const saveCell = async () => {
    if (!cell) return;
    if (live) {
      const result = await mutate('/manager/inventory', { method: 'PATCH', body: JSON.stringify({ propertyId: invProperty.id, roomTypeId: invRoomObj.id, date: cell.date, available: cell.available, rate: cell.rate }) });
      if (!result.ok) { toast(result.error ?? 'Inventory update failed', 'error'); return; }
      await inventory.refetch();
    } else setInv({ ...inv, [`${invProperty.id}|${invRoomObj.id}|${cell.date}`]: { available: cell.available, rate: cell.rate } });
    toast(`Inventory updated for ${prettyDate(cell.date)}: ${cell.available} rooms @ ${inr(cell.rate)}`);
    setCell(null);
  };

  const exportCsv = () => downloadFile('tripsphere-manager-report.csv',
    ['reference,guest,property,checkIn,checkOut,status,total', ...myBookings.map((b) => [b.reference, `"${b.guestName}"`, `"${b.propertyName}"`, b.checkIn, b.checkOut, b.status, b.total].join(','))].join('\n'), 'text/csv');

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
      <PageHead title="Property manager" sub={`${auth.name} · assigned properties prop-01 … prop-08 · synthetic demo data`}
        action={<Btn variant="secondary" onClick={exportCsv}><Download className="h-4 w-4" /> Export report CSV</Btn>} />
      <Tabs value={tab} onChange={setTab} tabs={[
        { id: 'overview', label: 'Overview' }, { id: 'properties', label: 'Properties & rooms' }, { id: 'inventory', label: 'Inventory calendar' },
        { id: 'rates', label: 'Rate plans & promos' }, { id: 'bookings', label: `Bookings (${myBookings.length})` }, { id: 'guests', label: 'Guests' },
        { id: 'reports', label: 'Reports' }, { id: 'more', label: 'Notifications & settings' },
      ]} />

      {tab === 'overview' && <div className="mt-6 space-y-6">
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard label="Reservations" value={myBookings.length} sub={`${active.length} active`} icon={<CalendarRange className="h-5 w-5" />} />
          <StatCard label="Occupancy" value={`${occupancy}%`} sub="across 8 properties" icon={<BedDouble className="h-5 w-5" />} />
          <StatCard label="Available rooms" value={availableRooms} sub="tonight, all room types" icon={<BedDouble className="h-5 w-5" />} />
          <StatCard label="Revenue (demo)" value={inr(revenue)} sub="non-cancelled bookings" icon={<IndianRupee className="h-5 w-5" />} />
          <StatCard label="ADR" value={inr(revenue / roomNights)} sub="average daily rate" icon={<IndianRupee className="h-5 w-5" />} />
          <StatCard label="Arrivals (48h)" value={arrivals.length} sub={arrivals.map((b) => b.guestName).join(', ') || 'none scheduled'} icon={<LogIn className="h-5 w-5" />} />
          <StatCard label="Departures / in-house" value={departures.length} sub="checked-in or leaving today" icon={<LogOut className="h-5 w-5" />} />
          <StatCard label="Cancellation rate" value={`${cancelRate}%`} sub="of managed bookings" icon={<Percent className="h-5 w-5" />} />
        </div>
        <div className="grid gap-5 xl:grid-cols-2">
          <Card className="p-5"><h2 className="font-extrabold text-navy-950 dark:text-white">Revenue & occupancy trend</h2>
            <div className="mt-4 h-72"><ResponsiveContainer width="100%" height="100%">
              <AreaChart data={chartData}><CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="month" /><YAxis yAxisId="left" tickFormatter={(v: number) => `₹${Math.round(v / 1000)}k`} /><YAxis yAxisId="right" orientation="right" unit="%" />
                <Tooltip formatter={(v: any, name: string) => name === 'revenue' ? inr(Number(v)) : `${v}%`} /><Legend />
                <Area yAxisId="left" type="monotone" dataKey="revenue" stroke="#1f8ab3" fill="#a9e1ef" name="Revenue" />
                <Area yAxisId="right" type="monotone" dataKey="occupancy" stroke="#bb854a" fill="#e7d7bd" name="Occupancy %" /></AreaChart></ResponsiveContainer></div></Card>
          <Card className="p-5"><h2 className="font-extrabold text-navy-950 dark:text-white">Next 14 days — occupancy & arrivals</h2>
            <div className="mt-4 h-72"><ResponsiveContainer width="100%" height="100%">
              <BarChart data={dailyData}><CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="day" /><YAxis /><Tooltip /><Legend />
                <Bar dataKey="occupancy" fill="#3565a3" name="Occupancy %" radius={[6, 6, 0, 0]} /><Bar dataKey="arrivals" fill="#c99f68" name="Arrivals" radius={[6, 6, 0, 0]} /></BarChart></ResponsiveContainer></div></Card>
        </div>
        <div className="grid gap-5 xl:grid-cols-2">
          <Card className="p-5"><h2 className="font-extrabold text-navy-950 dark:text-white">Recent activity</h2>
            <ul className="mt-3 space-y-3 text-sm">{myBookings.slice(0, 5).map((b) => (
              <li key={b.id} className="flex items-center gap-3"><StatusBadge status={b.status} /><span className="text-navy-600 dark:text-navy-200"><strong className="text-navy-950 dark:text-white">{b.guestName}</strong> · {b.propertyName} · {prettyDate(b.checkIn)} · {inr(b.total)}</span></li>))}</ul></Card>
          <Card className="p-5"><h2 className="flex items-center gap-2 font-extrabold text-navy-950 dark:text-white"><AlertTriangle className="h-5 w-5 text-amber-500" /> Alerts</h2>
            <ul className="mt-3 space-y-2.5 text-sm text-navy-600 dark:text-navy-200">
              <li className="rounded-2xl bg-amber-50 px-4 py-3 dark:bg-amber-950">Azure Palms Premium rooms at 82% occupancy this weekend — consider +12% surge pricing.</li>
              <li className="rounded-2xl bg-ocean-50 px-4 py-3 dark:bg-ocean-950">1 pending-payment booking will release its hold soon. Support has been notified.</li>
              <li className="rounded-2xl bg-navy-50 px-4 py-3 dark:bg-navy-800">Rate parity check passed across all 8 assigned properties.</li></ul></Card>
        </div>
      </div>}

      {tab === 'properties' && <div className="mt-6 space-y-6">
        <Table head={['Property', 'City', 'Type', 'Stars', 'Rating', 'From', 'Occupancy', 'Approval']}>
          {MANAGED.map((p) => <tr key={p.id}><Td className="font-semibold">{p.name}<span className="block text-xs font-normal text-navy-400">{p.id}</span></Td><Td>{p.city}</Td><Td>{p.type}</Td><Td>{p.stars}★</Td><Td>{p.rating.toFixed(1)}</Td><Td>{inr(p.price)}</Td><Td>{Math.round(p.occupancy * 100)}%</Td><Td><StatusBadge status={p.approval || 'Approved'} /></Td></tr>)}
        </Table>
        <Card className="p-5"><h2 className="font-extrabold text-navy-950 dark:text-white">Room types</h2>
          <div className="mt-4 grid gap-4 md:grid-cols-2 xl:grid-cols-4">{MANAGED.flatMap((p) => p.rooms.map((r) => (
            <div key={r.id} className="rounded-2xl border border-navy-100 p-4 dark:border-navy-800">
              <p className="text-xs font-semibold uppercase tracking-wide text-navy-400">{p.name}</p>
              <strong className="mt-0.5 block text-navy-950 dark:text-white">{r.name}</strong>
              <p className="mt-1 text-sm text-navy-500 dark:text-navy-300">Sleeps {r.capacity} · {r.sizeSqft} sq ft · {r.bed}</p>
              <p className="mt-1 text-sm"><strong>{inr(r.basePrice)}</strong>/night · {r.available} available</p>
              <p className="mt-2"><Badge tone={r.cancellation === 'Free cancellation' ? 'green' : 'amber'}>{r.cancellation}</Badge></p>
            </div>)))}</div></Card>
      </div>}

      {tab === 'inventory' && <Card className="mt-6 p-5 sm:p-6">
        <h2 className="font-extrabold text-navy-950 dark:text-white">Inventory calendar — next 14 days</h2>
        <p className="mt-1 text-sm text-navy-500 dark:text-navy-300">Click any date cell to edit availability and nightly rate. Changes persist via API when live, otherwise in this browser.</p>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <Field label="Property"><select value={invProp} onChange={(e) => { setInvProp(e.target.value); setInvRoom(''); }} className={inputCls} aria-label="Inventory property">{MANAGED.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
          <Field label="Room type"><select value={invRoomObj.id} onChange={(e) => setInvRoom(e.target.value)} className={inputCls} aria-label="Inventory room type">{invProperty.rooms.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select></Field>
        </div>
        <div className="mt-5 grid grid-cols-2 gap-2.5 sm:grid-cols-4 xl:grid-cols-7">
          {invDays.map((date) => { const v = cellValue(date); const dow = new Date(date + 'T00:00:00Z').toLocaleDateString('en-IN', { weekday: 'short', timeZone: 'UTC' }); return (
            <button key={date} onClick={() => setCell({ date, ...v })} aria-label={`Edit ${prettyDate(date)}: ${v.available} rooms at ${inr(v.rate)}`}
              className={cx('rounded-2xl border p-3 text-left transition hover:border-ocean-400 hover:shadow-card', v.available === 0 ? 'border-red-200 bg-red-50 dark:border-red-900 dark:bg-red-950/40' : v.available <= 2 ? 'border-amber-200 bg-amber-50 dark:border-amber-900 dark:bg-amber-950/40' : 'border-navy-100 bg-white dark:border-navy-800 dark:bg-navy-900')}>
              <span className="text-xs font-bold uppercase tracking-wide text-navy-400">{dow}</span>
              <span className="block font-extrabold text-navy-950 dark:text-white">{prettyDate(date)}</span>
              <span className="mt-1 block text-sm text-navy-600 dark:text-navy-200">{v.available} rooms</span>
              <span className="block text-sm font-semibold text-ocean-700 dark:text-ocean-300">{inr(v.rate)}</span>
            </button>); })}
        </div>
      </Card>}

      {tab === 'rates' && <div className="mt-6 grid gap-6 xl:grid-cols-2">
        <Card className="p-5 sm:p-6"><h2 className="font-extrabold text-navy-950 dark:text-white">Rate plans</h2>
          <div className="mt-4 space-y-3">{ratePlans.map((r) => (
            <div key={r.id} className="flex flex-wrap items-center gap-3 rounded-2xl border border-navy-100 p-4 dark:border-navy-800">
              <div className="flex-1"><strong className="text-navy-950 dark:text-white">{r.name}</strong>
                <p className="text-sm text-navy-500 dark:text-navy-300">{MANAGED.find((p) => p.id === r.propertyId)?.name || r.propertyId} · {r.adjustment >= 0 ? '+' : ''}{r.adjustment}% · min {r.minStay}n · {r.refundable ? 'refundable' : 'non-refundable'}</p></div>
              {!live && <button aria-label={`Delete rate plan ${r.name}`} onClick={() => { setRatePlans(ratePlans.filter((x) => x.id !== r.id)); toast('Rate plan deleted', 'info'); }} className="rounded-full p-2 text-red-500 hover:bg-red-50 dark:hover:bg-red-950"><Trash2 className="h-4 w-4" /></button>}
            </div>))}</div>
          <form className="mt-5 space-y-3 border-t border-navy-100 pt-5 dark:border-navy-800" onSubmit={async (e) => {
            e.preventDefault(); if (!planForm.name.trim()) return;
            const plan = { id: `rp-${Date.now()}`, ...planForm };
            if (live) {
              const result = await mutate('/manager/rate-plans', { method: 'POST', body: JSON.stringify({
                name: plan.name, propertyId: plan.propertyId, multiplier: 1 + plan.adjustment / 100, refundable: plan.refundable,
              }) });
              if (!result.ok) { toast(result.error ?? 'Rate plan creation failed', 'error'); return; }
              await plans.refetch();
            } else setRatePlans([...ratePlans, plan]);
            setPlanForm({ ...planForm, name: '' });
            toast(`Rate plan “${plan.name}” created`);
          }}>
            <Field label="New rate plan name"><input value={planForm.name} onChange={(e) => setPlanForm({ ...planForm, name: e.target.value })} placeholder="e.g. Monsoon Saver −15%" className={inputCls} aria-label="Rate plan name" /></Field>
            <div className="grid grid-cols-3 gap-3">
              <Field label="Adjustment %"><input type="number" value={planForm.adjustment} onChange={(e) => setPlanForm({ ...planForm, adjustment: Number(e.target.value) })} className={inputCls} aria-label="Adjustment percent" /></Field>
              {!live && <Field label="Min stay"><input type="number" min={1} value={planForm.minStay} onChange={(e) => setPlanForm({ ...planForm, minStay: Number(e.target.value) })} className={inputCls} aria-label="Minimum stay" /></Field>}
              <Field label="Property"><select value={planForm.propertyId} onChange={(e) => setPlanForm({ ...planForm, propertyId: e.target.value })} className={inputCls} aria-label="Rate plan property">{MANAGED.map((p) => <option key={p.id} value={p.id}>{p.id}</option>)}</select></Field>
            </div>
            <label className="flex cursor-pointer items-center gap-2 text-sm"><input type="checkbox" checked={planForm.refundable} onChange={(e) => setPlanForm({ ...planForm, refundable: e.target.checked })} className="h-4 w-4 accent-ocean-600" /> Refundable</label>
            <Btn type="submit"><Plus className="h-4 w-4" /> Create rate plan</Btn>
          </form></Card>

        <Card className="p-5 sm:p-6"><h2 className="font-extrabold text-navy-950 dark:text-white">Promotions</h2>
          <div className="mt-4 space-y-3">{promos.map((pr) => (
            <div key={pr.id} className="flex flex-wrap items-center gap-3 rounded-2xl border border-navy-100 p-4 dark:border-navy-800">
              <div className="flex-1"><strong className="font-mono text-navy-950 dark:text-white">{pr.code}</strong>
                <p className="text-sm text-navy-500 dark:text-navy-300">{pr.discount}% off · cap {inr(pr.cap)}</p></div>
              <Badge tone={pr.active ? 'green' : 'navy'}>{pr.active ? 'Active' : 'Paused'}</Badge>
              <Btn variant="secondary" onClick={() => { setPromos(promos.map((x) => x.id === pr.id ? { ...x, active: !x.active } : x)); toast(`${pr.code} ${pr.active ? 'paused' : 'activated'}`, 'info'); }}>{pr.active ? 'Pause' : 'Activate'}</Btn>
              <button aria-label={`Delete promotion ${pr.code}`} onClick={() => setPromos(promos.filter((x) => x.id !== pr.id))} className="rounded-full p-2 text-red-500 hover:bg-red-50 dark:hover:bg-red-950"><Trash2 className="h-4 w-4" /></button>
            </div>))}</div>
          <form className="mt-5 space-y-3 border-t border-navy-100 pt-5 dark:border-navy-800" onSubmit={(e) => {
            e.preventDefault(); if (!promoForm.code.trim()) return;
            setPromos([...promos, { id: `pr-${Date.now()}`, code: promoForm.code.trim().toUpperCase(), discount: promoForm.discount, cap: promoForm.cap, active: true }]);
            setPromoForm({ code: '', discount: 10, cap: 3000 }); toast('Promotion created');
          }}>
            <div className="grid grid-cols-3 gap-3">
              <Field label="Code"><input value={promoForm.code} onChange={(e) => setPromoForm({ ...promoForm, code: e.target.value.toUpperCase() })} placeholder="FESTIVE20" className={inputCls} aria-label="Promotion code" /></Field>
              <Field label="Discount %"><input type="number" min={1} max={60} value={promoForm.discount} onChange={(e) => setPromoForm({ ...promoForm, discount: Number(e.target.value) })} className={inputCls} aria-label="Discount percent" /></Field>
              <Field label="Cap ₹"><input type="number" min={0} step={100} value={promoForm.cap} onChange={(e) => setPromoForm({ ...promoForm, cap: Number(e.target.value) })} className={inputCls} aria-label="Discount cap" /></Field>
            </div>
            <Btn type="submit"><Plus className="h-4 w-4" /> Create promotion</Btn>
          </form></Card>
      </div>}

      {tab === 'bookings' && <div className="mt-6">{myBookings.length === 0 ? <EmptyState title="No bookings yet" body="Bookings for prop-01…08 will appear here." /> :
        <Table head={['Reference', 'Guest', 'Property', 'Dates', 'Status', 'Total', 'Actions']}>
          {myBookings.map((b) => <tr key={b.id}><Td className="font-semibold">{b.reference}</Td><Td>{b.guestName}<span className="block text-xs text-navy-400">{b.email}</span></Td>
            <Td>{b.propertyName}<span className="block text-xs text-navy-400">{b.roomName}</span></Td><Td>{prettyDate(b.checkIn)} → {prettyDate(b.checkOut)}</Td>
            <Td><StatusBadge status={b.status} /></Td><Td>{inr(b.total)}</Td>
            <Td><span className="flex gap-1.5">
              {b.status === 'CONFIRMED' && <Btn className="px-3 py-1.5" onClick={() => bookingAction(b, 'check-in')}>Check in</Btn>}
              {b.status === 'CHECKED_IN' && <Btn variant="secondary" className="px-3 py-1.5" onClick={() => bookingAction(b, 'check-out')}>Check out</Btn>}
              {!['CONFIRMED', 'CHECKED_IN'].includes(b.status) && <span className="text-navy-300">—</span>}
            </span></Td></tr>)}
        </Table>}</div>}

      {tab === 'guests' && <div className="mt-6"><Table head={['Guest', 'Contact', 'Stays', 'Lifetime spend', 'Last property']}>
        {Object.values(myBookings.reduce<Record<string, { name: string; email: string; phone: string; stays: number; spend: number; last: string }>>((acc, b) => {
          acc[b.email] = acc[b.email] || { name: b.guestName, email: b.email, phone: b.phone, stays: 0, spend: 0, last: b.propertyName };
          acc[b.email].stays += 1; acc[b.email].spend += b.total; return acc;
        }, {})).map((g) => <tr key={g.email}><Td className="font-semibold"><span className="flex items-center gap-2"><Users className="h-4 w-4 text-ocean-600" />{g.name}</span></Td><Td>{g.email}<span className="block text-xs text-navy-400">{g.phone}</span></Td><Td>{g.stays}</Td><Td>{inr(g.spend)}</Td><Td>{g.last}</Td></tr>)}
      </Table></div>}

      {tab === 'reports' && <div className="mt-6 grid gap-5 md:grid-cols-3">
        {[['Revenue report', `${inr(revenue)} across ${myBookings.length} bookings; ADR ${inr(revenue / roomNights)}.`],
          ['Occupancy report', `${occupancy}% average occupancy; weekend peaks near 82% at beach properties.`],
          ['Cancellation report', `${cancelRate}% cancellation rate; most refunds settle within 5–7 business days.`]].map(([t, b]) => (
          <Card key={t} className="p-5"><h2 className="font-extrabold text-navy-950 dark:text-white">{t}</h2><p className="mt-2 text-sm text-navy-500 dark:text-navy-300">{b}</p>
            <Btn variant="secondary" className="mt-4" onClick={exportCsv}><Download className="h-4 w-4" /> Download CSV</Btn></Card>))}
      </div>}

      {tab === 'more' && <div className="mt-6 grid gap-6 xl:grid-cols-2">
        <Card className="p-5"><h2 className="flex items-center gap-2 font-extrabold text-navy-950 dark:text-white"><Bell className="h-5 w-5 text-ocean-600" /> Notifications</h2>
          <ul className="mt-3 space-y-3 text-sm">{NOTIFICATIONS_SEED.map((n) => <li key={n.id} className="rounded-2xl bg-navy-50 px-4 py-3 dark:bg-navy-800"><strong className="text-navy-950 dark:text-white">{n.title}</strong><span className="block text-navy-500 dark:text-navy-300">{n.body}</span></li>)}</ul></Card>
        <Card className="p-5"><h2 className="font-extrabold text-navy-950 dark:text-white">Settings</h2>
          <div className="mt-4 space-y-3">
            {([['autoConfirm', 'Auto-confirm paid reservations'], ['overbookGuard', 'Overbooking guard (block sales at 0 inventory)'], ['emailAlerts', 'Email alerts for arrivals & cancellations']] as const).map(([key, label]) => (
              <label key={key} className="flex cursor-pointer items-center justify-between gap-3 rounded-2xl border border-navy-100 px-4 py-3 text-sm font-medium dark:border-navy-800">
                {label}<input type="checkbox" checked={settings[key]} onChange={(e) => { setSettings({ ...settings, [key]: e.target.checked }); toast('Manager settings saved', 'info'); }} className="h-5 w-5 accent-ocean-600" aria-label={label} /></label>
            ))}
          </div></Card>
      </div>}

      <Modal open={!!cell} onClose={() => setCell(null)} title={cell ? `Edit inventory · ${prettyDate(cell.date)}` : ''}>
        {cell && <div className="space-y-4">
          <p className="text-sm text-navy-500 dark:text-navy-300">{invProperty.name} · {invRoomObj.name}</p>
          <Field label="Available rooms"><input type="number" min={0} max={50} value={cell.available} onChange={(e) => setCell({ ...cell, available: Number(e.target.value) })} className={inputCls} aria-label="Available rooms" /></Field>
          <Field label="Nightly rate (INR)"><input type="number" min={0} step={50} value={cell.rate} onChange={(e) => setCell({ ...cell, rate: Number(e.target.value) })} className={inputCls} aria-label="Nightly rate" /></Field>
          <div className="flex gap-2"><Btn variant="secondary" className="flex-1" onClick={() => setCell(null)}>Cancel</Btn><Btn className="flex-1" onClick={saveCell}>Save inventory</Btn></div>
        </div>}
      </Modal>
    </div>
  );
}
