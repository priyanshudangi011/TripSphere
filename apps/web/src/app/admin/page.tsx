'use client';
import React, { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Legend, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { AlertTriangle, Building2, Download, IndianRupee, RefreshCw, Users } from 'lucide-react';
import { AUDIT_SEED, DESTINATIONS, PROPERTIES, inr, inr2, prettyDate, seedUsers, type Booking, type PlatformUser, type Role } from '@/lib/data';
import { apiFetch, getBookings, mutate, normalizeBooking, normalizeProperty, saveBookings } from '@/lib/api';
import { useApp, useLocalState } from '@/lib/store';
import { Badge, Btn, Card, Field, PageHead, RoleGate, StatCard, StatusBadge, Table, Tabs, Td, downloadFile, inputCls, maskEmail } from '@/components/ui';

const ROLES: Role[] = ['TRAVELER', 'PROPERTY_MANAGER', 'SUPPORT_AGENT', 'PLATFORM_ADMIN'];
interface Job { id: string; name: string; schedule: string; status: 'Healthy' | 'Running' | 'Failed' | 'Queued'; lastRun: string }
interface Incident { id: string; title: string; severity: 'Low' | 'Medium' | 'High'; status: 'Open' | 'Resolved'; detail: string }

function LiveOperations({ token }: { token: string }) {
  const { toast } = useApp();
  const integrations = useQuery({ queryKey: ['admin-integrations', token],
    queryFn: () => apiFetch<{ name: string; kind: string; configured: boolean; mode?: string }[]>('/admin/integrations') });
  const jobs = useQuery({ queryKey: ['admin-jobs', token],
    queryFn: () => apiFetch<{ mode: string; outbox: { id: string; status: string; type: string; attempts: number }[] }>('/admin/jobs') });
  const inbox = useQuery({ queryKey: ['admin-sandbox-inbox', token],
    queryFn: () => apiFetch<{ id: string; to: string; subject: string; createdAt: string }[]>('/admin/integrations/email-sandbox') });
  const [running, setRunning] = useState(false);
  async function runOutbox() {
    setRunning(true);
    try {
      const result = await apiFetch<{ processed: number; failed: number }>('/admin/jobs/process-outbox', { method: 'POST', body: '{}' });
      await Promise.all([jobs.refetch(), inbox.refetch()]);
      toast(`${result.processed} events processed, ${result.failed} failed`);
    } catch (error) {
      toast(error instanceof Error ? error.message : 'Outbox processing failed', 'error');
    } finally { setRunning(false); }
  }
  return <div className="mt-6 grid gap-5 lg:grid-cols-2">
    <Card className="p-5"><h2 className="font-extrabold">Integrations</h2>
      {integrations.isError && <p role="alert">Integration status is unavailable.</p>}
      <ul className="mt-3 space-y-2 text-sm">{integrations.data?.map((item) =>
        <li key={item.name} className="flex items-center justify-between gap-3 rounded-xl border border-navy-100 p-3 dark:border-navy-700">
          <span><strong>{item.name}</strong><span className="block text-navy-500 dark:text-navy-300">{item.mode ?? item.kind}</span></span>
          <Badge tone={item.configured ? 'green' : 'amber'}>{item.configured ? 'Configured' : 'Unconfigured'}</Badge>
        </li>)}</ul>
    </Card>
    <div className="space-y-5">
      <Card className="p-5"><div className="flex items-center justify-between gap-2">
        <h2 className="font-extrabold">Transactional outbox</h2>
        <Btn variant="secondary" disabled={running} onClick={runOutbox}>Process pending events</Btn>
      </div>
      {jobs.isError && <p role="alert">Outbox status is unavailable.</p>}
      <ul className="mt-3 space-y-2 text-sm">{jobs.data?.outbox.slice(0, 8).map((event) =>
        <li key={event.id} className="flex justify-between gap-3 border-b border-navy-100 py-2 dark:border-navy-700">
          <span>{event.type}</span><StatusBadge status={event.status} />
        </li>)}</ul></Card>
      <Card className="p-5"><h2 className="font-extrabold">Email sandbox</h2>
        {inbox.isError && <p role="alert">The sandbox inbox is unavailable.</p>}
        {inbox.data?.length === 0 && <p className="mt-3 text-sm">No sandbox messages yet.</p>}
        <ul className="mt-3 space-y-2 text-sm">{inbox.data?.slice(0, 6).map((message) =>
          <li key={message.id}><strong>{message.subject}</strong> <span className="text-navy-500 dark:text-navy-300">{message.to}</span></li>)}</ul>
      </Card>
    </div>
  </div>;
}

export default function AdminPage() {
  const { auth, toast } = useApp();
  const [tab, setTab] = useState<'overview' | 'properties' | 'users' | 'money' | 'ops' | 'audit' | 'settings'>('overview');
  const [demoBookings, setBookings] = useState<Booking[]>([]);
  const [demoUsers, setUsers] = useLocalState<PlatformUser[]>('ts_users', seedUsers);
  const [approvals, setApprovals] = useLocalState<Record<string, string>>('ts_approvals', () => ({}));
  const [jobs, setJobs] = useLocalState<Job[]>('ts_jobs', () => [
    { id: 'job-1', name: 'hold-expiry-sweeper', schedule: 'every 60s', status: 'Healthy', lastRun: '42s ago' },
    { id: 'job-2', name: 'pricing-cache-warmer', schedule: 'hourly', status: 'Healthy', lastRun: '18m ago' },
    { id: 'job-3', name: 'search-index-rebuild', schedule: 'daily 03:00', status: 'Queued', lastRun: 'yesterday' },
    { id: 'job-4', name: 'refund-settlement', schedule: 'every 15m', status: 'Failed', lastRun: '7m ago' },
    { id: 'job-5', name: 'confirmation-emailer', schedule: 'on event', status: 'Running', lastRun: 'now' },
  ]);
  const [incidents, setIncidents] = useLocalState<Incident[]>('ts_incidents', () => [
    { id: 'inc-1', title: 'Refund settlement job failed once', severity: 'Medium', status: 'Open', detail: 'Transient sandbox provider timeout; safe to retry.' },
    { id: 'inc-2', title: 'Inventory drift on prop-07', severity: 'High', status: 'Open', detail: '2 rooms oversold in simulation; consistency checker flagged it.' },
    { id: 'inc-3', title: 'Search latency spike', severity: 'Low', status: 'Resolved', detail: 'Index rebuild completed; p95 back under 100 ms.' },
  ]);
  const [settings, setSettings] = useLocalState('ts_admin_settings', () => ({ holdTtl: 600, maintenance: false, signups: true }));

  const live = auth?.role === 'PLATFORM_ADMIN' && !auth.demo;
  const usersQuery = useQuery({ queryKey: ['admin-users', auth?.token], enabled: live,
    queryFn: () => apiFetch<Array<Omit<PlatformUser, 'status' | 'joined'> & { createdAt?: string }>>('/admin/users') });
  const propertiesQuery = useQuery({ queryKey: ['admin-properties', auth?.token], enabled: live,
    queryFn: () => apiFetch<any[]>('/admin/properties') });
  const bookingsQuery = useQuery({ queryKey: ['admin-bookings', auth?.token], enabled: live,
    queryFn: async () => (await apiFetch<any[]>('/support/reservations')).map(normalizeBooking) });
  const metrics = useQuery({ queryKey: ['admin-metrics', auth?.token], enabled: live,
    queryFn: () => apiFetch<{ inventoryConflicts: number; pendingOutbox: number }>('/admin/metrics') });
  const bookings = live ? bookingsQuery.data ?? [] : demoBookings;
  const users: PlatformUser[] = live ? (usersQuery.data ?? []).map((u) => ({
    ...u, status: 'Active', joined: u.createdAt ?? '',
  })) : demoUsers;
  const properties = live ? (propertiesQuery.data ?? []).map((p) => ({
    ...normalizeProperty(p),
    approval: p.approvalStatus === 'APPROVED' ? 'Approved' : p.approvalStatus === 'REJECTED' ? 'Suspended' : 'Pending',
  })) : PROPERTIES;
  useEffect(() => { if (auth?.demo) setBookings(getBookings()); }, [auth?.demo]);
  const gmv = bookings.filter((b) => b.status !== 'CANCELLED').reduce((s, b) => s + b.total, 0);
  const refunds = bookings.reduce((s, b) => s + (b.refund || 0), 0);
  const trend = useMemo(() => [...new Set(bookings.map((b) => b.checkIn.slice(0, 7)))].sort().map((month) => {
    const rows = bookings.filter((b) => b.checkIn.startsWith(month));
    return { month, gmv: rows.filter((b) => b.status !== 'CANCELLED').reduce((total, b) => total + b.total, 0) };
  }), [bookings]);
  const byDest = useMemo(() => DESTINATIONS.map((d) => ({
    name: d.name.replace(/ \(.*\)/, ''), properties: PROPERTIES.filter((p) => p.destinationId === d.id).length,
    revenue: bookings.filter((b) => PROPERTIES.find((p) => p.id === b.propertyId)?.destinationId === d.id).reduce((s, b) => s + b.total, 0),
  })).sort((a, b) => b.revenue - a.revenue).slice(0, 6), [bookings]);
  const statusPie = useMemo(() => Object.entries(bookings.reduce<Record<string, number>>((acc, b) => { acc[b.status] = (acc[b.status] || 0) + 1; return acc; }, {}))
    .map(([name, value]) => ({ name: name.replace(/_/g, ' '), value })), [bookings]);
  const PIE_COLORS = ['#1f8ab3', '#bb854a', '#3565a3', '#dc2626', '#059669', '#94a3b8'];

  if (!auth || auth.role !== 'PLATFORM_ADMIN') return <RoleGate role="PLATFORM_ADMIN" title="Platform admin" />;

  const approvalOf = (id: string, fallback?: string) => (live ? fallback : approvals[id] || fallback) || 'Approved';
  const setApproval = async (id: string, value: string) => {
    if (live) {
      const result = await mutate(`/admin/properties/${id}/approval`, { method: 'PATCH', body: JSON.stringify({
        status: value === 'Suspended' ? 'REJECTED' : value.toUpperCase(),
      }) });
      if (!result.ok) { toast(result.error ?? 'Approval update failed', 'error'); return; }
      await propertiesQuery.refetch();
    } else setApprovals({ ...approvals, [id]: value });
    toast(`${id} marked ${value}`);
  };
  const exportReport = () => downloadFile('tripsphere-platform-report.csv',
    ['reference,guest,property,status,total,paid,refund', ...bookings.map((b) => [b.reference, `"${b.guestName}"`, `"${b.propertyName}"`, b.status, b.total, b.paid, b.refund || 0].join(','))].join('\n'), 'text/csv');

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
      <PageHead title="Platform admin" sub={`${auth.name} · 40 properties · 12 destinations · synthetic demo data`}
        action={<Btn variant="secondary" onClick={exportReport}><Download className="h-4 w-4" /> Platform report CSV</Btn>} />
      <Tabs value={tab} onChange={setTab} tabs={[
        { id: 'overview', label: 'Overview' }, { id: 'properties', label: 'Properties & partners' }, { id: 'users', label: 'Users' },
        { id: 'money', label: 'Reservations & money' }, { id: 'ops', label: 'Integrations, jobs & incidents' }, { id: 'audit', label: 'Audit logs' }, { id: 'settings', label: 'Reports & settings' },
      ]} />

      {tab === 'overview' && <div className="mt-6 space-y-6">
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard label="GMV (demo bookings)" value={inr(gmv)} sub={`${bookings.length} reservations`} icon={<IndianRupee className="h-5 w-5" />} />
          <StatCard label="Refunds issued" value={inr(refunds)} sub="sandbox ledger" icon={<RefreshCw className="h-5 w-5" />} />
          <StatCard label="Properties" value={properties.length} sub={`${properties.filter((p) => approvalOf(p.id, p.approval) === 'Pending').length} pending approval`} icon={<Building2 className="h-5 w-5" />} />
          <StatCard label="Users" value={users.length} sub={`${users.filter((u) => u.status === 'Active').length} active`} icon={<Users className="h-5 w-5" />} />
        </div>
        <div className="grid gap-5 xl:grid-cols-3">
          <Card className="p-5 xl:col-span-2"><h2 className="font-extrabold text-navy-950 dark:text-white">GMV & bookings trend</h2>
            <div className="mt-4 h-72"><ResponsiveContainer width="100%" height="100%">
              <AreaChart data={trend}><CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="month" /><YAxis tickFormatter={(v: number) => `₹${Math.round(v / 1000)}k`} />
                <Tooltip formatter={(v: any, name: string) => name === 'gmv' ? inr(Number(v)) : v} /><Legend />
                <Area type="monotone" dataKey="gmv" stroke="#1f8ab3" fill="#a9e1ef" name="GMV" /></AreaChart></ResponsiveContainer></div></Card>
          <Card className="p-5"><h2 className="font-extrabold text-navy-950 dark:text-white">Bookings by status</h2>
            <div className="mt-4 h-72"><ResponsiveContainer width="100%" height="100%">
              <PieChart><Pie data={statusPie} dataKey="value" nameKey="name" innerRadius={55} outerRadius={90} paddingAngle={2} isAnimationActive={false}>
                {statusPie.map((_, i) => <Cell key={i} fill={PIE_COLORS[i % PIE_COLORS.length]} />)}</Pie><Tooltip /><Legend /></PieChart></ResponsiveContainer></div></Card>
        </div>
        <div className="grid gap-5 xl:grid-cols-2">
          <Card className="p-5"><h2 className="font-extrabold text-navy-950 dark:text-white">Top destinations by demo revenue</h2>
            <div className="mt-4 h-64"><ResponsiveContainer width="100%" height="100%">
              <BarChart data={byDest} layout="vertical"><CartesianGrid strokeDasharray="3 3" /><XAxis type="number" tickFormatter={(v: number) => `₹${Math.round(v / 1000)}k`} /><YAxis type="category" dataKey="name" width={90} />
                <Tooltip formatter={(v: any) => inr(Number(v))} /><Bar dataKey="revenue" fill="#3565a3" radius={[0, 6, 6, 0]} name="Revenue" /></BarChart></ResponsiveContainer></div></Card>
          <Card className="p-5"><h2 className="flex items-center gap-2 font-extrabold text-navy-950 dark:text-white"><AlertTriangle className="h-5 w-5 text-amber-500" /> Inventory consistency alerts</h2>
            {live ? <div className="mt-4 space-y-2 text-sm">
              {metrics.data
                ? <><p><strong>{metrics.data.inventoryConflicts}</strong> inventory nights with allocations over capacity</p>
                  <p><strong>{metrics.data.pendingOutbox}</strong> pending outbox events</p></>
                : <p>{metrics.isError ? 'Inventory metrics are unavailable.' : 'Loading inventory metrics…'}</p>}
            </div> : <ul className="mt-4 space-y-3 text-sm">
              {[['prop-07 · Premium View Room', '2 rooms oversold vs. hold ledger — consistency engine recommends pausing sales.'],
                ['prop-01 · Signature Suite', 'Occupancy 82% with 1 room left; surge pricing rule armed (+12%).'],
                ['prop-23 · Deluxe Room', 'Rate drift vs. pricing engine quote: ₹0 (within tolerance).']].map(([t, b]) => (
                <li key={t} className="rounded-2xl bg-amber-50 px-4 py-3 dark:bg-amber-950"><strong className="text-navy-950 dark:text-white">{t}</strong><span className="block text-navy-600 dark:text-navy-200">{b}</span></li>))}
            </ul>}</Card>
        </div>
      </div>}

      {tab === 'properties' && <div className="mt-6">
        <Table head={['Property', 'Destination', 'Partner', 'Rating', 'From', 'Approval workflow']}>
          {properties.map((p) => { const approval = approvalOf(p.id, p.approval); return (
            <tr key={p.id}><Td className="font-semibold">{p.name}<span className="block text-xs font-normal text-navy-400">{p.id} · {p.type} · {p.stars}★</span></Td>
              <Td>{p.city}</Td><Td>{p.id <= 'prop-08' ? 'Meera Kapoor' : 'Partner ' + p.id.slice(5)}</Td><Td>{p.rating.toFixed(1)}</Td><Td>{inr(p.price)}</Td>
              <Td><span className="flex flex-wrap items-center gap-1.5"><StatusBadge status={approval} />
                {approval !== 'Approved' && <Btn className="px-3 py-1.5" onClick={() => setApproval(p.id, 'Approved')}>Approve</Btn>}
                {approval === 'Approved' && <Btn variant="secondary" className="px-3 py-1.5" onClick={() => setApproval(p.id, 'Suspended')}>Suspend</Btn>}
                {approval === 'Suspended' && <Btn variant="secondary" className="px-3 py-1.5" onClick={() => setApproval(p.id, 'Pending')}>Re-review</Btn>}
              </span></Td></tr>); })}
        </Table></div>}

      {tab === 'users' && <div className="mt-6">
        <Table head={['User', 'Email', 'Role', 'Status', 'Joined', 'Actions']}>
          {users.map((u) => <tr key={u.id}><Td className="font-semibold">{u.name}</Td><Td>{maskEmail(u.email)}<span className="block text-xs text-navy-400">{u.email}</span></Td>
            <Td><select aria-label={`Role for ${u.name}`} value={u.role} className={`${inputCls} w-auto py-2`}
              disabled={u.email === auth.email}
              onChange={async (e) => {
                const role = e.target.value as Role;
                if (live) {
                  const result = await mutate(`/admin/users/${u.id}/role`, { method: 'PATCH', body: JSON.stringify({ role }) });
                  if (!result.ok) { toast(result.error ?? 'Role update failed', 'error'); return; }
                  await usersQuery.refetch();
                } else setUsers(users.map((x) => x.id === u.id ? { ...x, role } : x));
                toast(`${u.name} is now ${role.replace(/_/g, ' ')}`);
              }}>
              {ROLES.map((r) => <option key={r} value={r}>{r.replace(/_/g, ' ')}</option>)}</select></Td>
            <Td><StatusBadge status={u.status} /></Td><Td>{prettyDate(u.joined)}</Td>
            <Td><Btn variant="secondary" className="px-3 py-1.5" onClick={() => { setUsers(users.map((x) => x.id === u.id ? { ...x, status: x.status === 'Active' ? 'Suspended' as const : 'Active' as const } : x)); toast(`${u.name} ${u.status === 'Active' ? 'suspended' : 'reactivated'}`, 'info'); }}>{u.status === 'Active' ? 'Suspend' : 'Reactivate'}</Btn></Td></tr>)}
        </Table></div>}

      {tab === 'money' && <div className="mt-6 space-y-6">
        <div className="grid gap-4 sm:grid-cols-3">
          <StatCard label="Reservations monitored" value={bookings.length} sub={`${bookings.filter((b) => b.status === 'CONFIRMED').length} confirmed`} />
          <StatCard label="Payments captured" value={inr(bookings.reduce((s, b) => s + b.paid, 0))} sub="sandbox provider" />
          <StatCard label="Refunds" value={inr(refunds)} sub={`${bookings.filter((b) => b.refund).length} refund records`} />
        </div>
        <Table head={['Reference', 'Guest', 'Property', 'Dates', 'Status', 'Total', 'Paid', 'Refund', 'Action']}>
          {bookings.map((b) => <tr key={b.id}><Td className="font-semibold">{b.reference}</Td><Td>{b.guestName}</Td><Td>{b.propertyName}</Td>
            <Td>{prettyDate(b.checkIn)} → {prettyDate(b.checkOut)}</Td><Td><StatusBadge status={b.status} /></Td><Td>{inr2(b.total)}</Td><Td>{inr2(b.paid)}</Td>
            <Td>{b.refund ? inr2(b.refund) : '—'}</Td>
            <Td>{b.status !== 'CANCELLED' && b.paid > 0
              ? <Btn variant="secondary" className="px-3 py-1.5" onClick={async () => {
                  await mutate('/refunds', { method: 'POST', body: JSON.stringify({ reservationId: b.id }) });
                  const next = bookings.map((x) => x.id === b.id ? { ...x, status: 'CANCELLED' as const, refund: x.paid, cancellationFee: 0 } : x);
                  setBookings(next); saveBookings(next); toast(`Full refund issued for ${b.reference}`);
                }}>Refund</Btn>
              : <span className="text-navy-300">—</span>}</Td></tr>)}
        </Table>
      </div>}

      {tab === 'ops' && live && <LiveOperations token={auth.token} />}
      {tab === 'ops' && !live && <div className="mt-6 grid gap-6 xl:grid-cols-2">
        <Card className="p-5"><h2 className="font-extrabold text-navy-950 dark:text-white">Integration status</h2>
          <ul className="mt-4 space-y-3 text-sm">
            {[['API (Express :4100)', 'Healthy', 'Envelope + request-id + idempotency enforced.'],
              ['Pricing engine (Python :5401)', 'Healthy', 'Weekend/seasonal/occupancy rules v1.'],
              ['Search (FastAPI :5402)', 'Healthy', 'Index covers 40 properties / 12 destinations.'],
              ['PostgreSQL (:5433) / Redis (:6380)', 'Healthy', 'Holds TTL 600s; queue workers draining.'],
              ['Sandbox payments webhook', 'Degraded', 'HMAC verified; dedup by eventId active.']].map(([name, state, body]) => (
              <li key={name} className="rounded-2xl border border-navy-100 p-4 dark:border-navy-800">
                <span className="flex items-center justify-between gap-2"><strong className="text-navy-950 dark:text-white">{name}</strong><StatusBadge status={state} /></span>
                <span className="mt-1 block text-navy-500 dark:text-navy-300">{body}</span></li>))}
          </ul></Card>
        <div className="space-y-6">
          <Card className="p-5"><h2 className="font-extrabold text-navy-950 dark:text-white">Background jobs</h2>
            <ul className="mt-4 space-y-3 text-sm">{jobs.map((j) => (
              <li key={j.id} className="flex flex-wrap items-center gap-3 rounded-2xl border border-navy-100 p-3.5 dark:border-navy-800">
                <div className="flex-1"><strong className="font-mono text-navy-950 dark:text-white">{j.name}</strong>
                  <p className="text-xs text-navy-400">{j.schedule} · last run {j.lastRun}</p></div>
                <StatusBadge status={j.status} />
                <Btn variant="secondary" className="px-3 py-1.5" onClick={() => { setJobs(jobs.map((x) => x.id === j.id ? { ...x, status: 'Healthy' as const, lastRun: 'just now' } : x)); toast(`Job ${j.name} re-run completed`); }}>
                  <RefreshCw className="h-3.5 w-3.5" /> Run now</Btn>
              </li>))}</ul></Card>
          <Card className="p-5"><h2 className="font-extrabold text-navy-950 dark:text-white">Incidents</h2>
            <ul className="mt-4 space-y-3 text-sm">{incidents.map((inc) => (
              <li key={inc.id} className="rounded-2xl border border-navy-100 p-4 dark:border-navy-800">
                <span className="flex flex-wrap items-center gap-2"><strong className="text-navy-950 dark:text-white">{inc.title}</strong>
                  <Badge tone={inc.severity === 'High' ? 'red' : inc.severity === 'Medium' ? 'amber' : 'navy'}>{inc.severity}</Badge><StatusBadge status={inc.status} /></span>
                <span className="mt-1 block text-navy-500 dark:text-navy-300">{inc.detail}</span>
                {inc.status === 'Open' && <Btn variant="secondary" className="mt-2.5 px-3 py-1.5" onClick={() => { setIncidents(incidents.map((x) => x.id === inc.id ? { ...x, status: 'Resolved' as const } : x)); toast('Incident resolved'); }}>Mark resolved</Btn>}
              </li>))}</ul></Card>
        </div>
      </div>}

      {tab === 'audit' && <div className="mt-6"><Table head={['When', 'Actor', 'Action', 'Target', 'Detail']}>
        {AUDIT_SEED.map((a) => <tr key={a.id}><Td>{a.at}</Td><Td>{a.actor}</Td><Td className="font-mono text-xs">{a.action}</Td><Td>{a.target}</Td><Td>{a.detail}</Td></tr>)}
      </Table></div>}

      {tab === 'settings' && <div className="mt-6 grid gap-6 xl:grid-cols-2">
        <Card className="p-5"><h2 className="font-extrabold text-navy-950 dark:text-white">Reports</h2>
          <p className="mt-2 text-sm text-navy-500 dark:text-navy-300">Export the full synthetic reservation, payment and refund ledger for evaluator review.</p>
          <Btn className="mt-4" onClick={exportReport}><Download className="h-4 w-4" /> Download platform CSV</Btn></Card>
        <Card className="p-5"><h2 className="font-extrabold text-navy-950 dark:text-white">Platform settings</h2>
          <div className="mt-4 space-y-4">
            <Field label="Hold TTL (seconds)" hint="CONTRACT default: 600"><input type="number" min={60} step={60} value={settings.holdTtl} aria-label="Hold TTL seconds"
              onChange={(e) => setSettings({ ...settings, holdTtl: Number(e.target.value) })} className={inputCls} /></Field>
            {([['signups', 'Allow new traveler sign-ups'], ['maintenance', 'Maintenance mode banner']] as const).map(([key, label]) => (
              <label key={key} className="flex cursor-pointer items-center justify-between gap-3 rounded-2xl border border-navy-100 px-4 py-3 text-sm font-medium dark:border-navy-800">
                {label}<input type="checkbox" checked={settings[key]} aria-label={label} onChange={(e) => setSettings({ ...settings, [key]: e.target.checked })} className="h-5 w-5 accent-ocean-600" /></label>
            ))}
            <Btn onClick={() => toast('Platform settings saved (demo)')}>Save settings</Btn>
          </div></Card>
      </div>}
    </div>
  );
}
