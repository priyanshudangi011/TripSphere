'use client';
import React, { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, ArrowUpCircle, Plus, Search, Trash2 } from 'lucide-react';
import { AUDIT_SEED, cancellationCalc, inr, inr2, prettyDate, seedCases, todayIso, type Booking, type SupportCase } from '@/lib/data';
import { apiFetch, getBookings, mutate, normalizeBooking, saveBookings } from '@/lib/api';
import { useApp, useLocalState } from '@/lib/store';
import { Badge, Btn, Card, EmptyState, Field, PageHead, RoleGate, StatCard, StatusBadge, Table, Tabs, Td, cx, inputCls, maskEmail, maskPhone } from '@/components/ui';

export default function SupportPage() {
  const { auth, toast } = useApp();
  const [tab, setTab] = useState<'lookup' | 'cases' | 'recon' | 'queue' | 'audit'>('lookup');
  const [demoBookings, setBookings] = useState<Booking[]>([]);
  const [query, setQuery] = useState(''); const [selectedId, setSelectedId] = useState<string | null>(null);
  const [demoCases, setCases] = useLocalState<SupportCase[]>('ts_cases', seedCases);
  const [caseForm, setCaseForm] = useState({ subject: '', reference: '', guest: '', priority: 'Medium' as SupportCase['priority'] });
  const [note, setNote] = useState(''); const [auditExtra, setAuditExtra] = useLocalState<string[]>('ts_support_audit', () => []);

  const live = auth?.role === 'SUPPORT_AGENT' && !auth.demo;
  const reservationQuery = useQuery({ queryKey: ['support-reservations', auth?.token], enabled: live,
    queryFn: async () => (await apiFetch<any[]>('/support/reservations')).map(normalizeBooking) });
  const caseQuery = useQuery({ queryKey: ['support-cases', auth?.token], enabled: live,
    queryFn: () => apiFetch<any[]>('/support/cases') });
  const bookings = live ? reservationQuery.data ?? [] : demoBookings;
  const cases: SupportCase[] = live ? (caseQuery.data ?? []).map((item) => {
    const booking = bookings.find((b) => b.id === item.reservationId);
    return {
      id: item.id, reference: booking?.reference ?? '', subject: item.subject, guest: booking?.guestName ?? '',
      status: item.status === 'OPEN' ? 'Open' : item.status === 'IN_PROGRESS' ? 'In progress' : 'Resolved',
      priority: item.priority === 'HIGH' ? 'High' : item.priority === 'LOW' ? 'Low' : 'Medium',
      assignee: item.assigneeId === 'user-3' ? auth.name : 'Unassigned',
      createdAt: item.createdAt, notes: item.description ? [item.description] : [],
    };
  }) : demoCases;
  useEffect(() => { if (auth?.demo) setBookings(getBookings()); }, [auth?.demo]);
  const results = useMemo(() => bookings.filter((b) => !query.trim() ||
    `${b.reference} ${b.guestName} ${b.email} ${b.propertyName} ${b.city}`.toLowerCase().includes(query.toLowerCase())), [bookings, query]);
  const selected = bookings.find((b) => b.id === selectedId) || results[0];

  if (!auth || auth.role !== 'SUPPORT_AGENT') return <RoleGate role="SUPPORT_AGENT" title="Support console" />;

  const persist = (next: Booking[]) => { setBookings(next); saveBookings(next); };
  const logAudit = (entry: string) => setAuditExtra([`${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC · ${auth.email} · ${entry}`, ...auditExtra]);
  const refundAssist = async (b: Booking) => {
    if (live) {
      const result = await mutate(`/support/reservations/${b.id}/refund-request`, { method: 'POST', body: '{}' });
      if (!result.ok) { toast(result.error ?? 'Refund request failed', 'error'); return; }
      await caseQuery.refetch();
      toast(`Refund request opened for ${b.reference}`);
      return;
    }
    const calc = cancellationCalc(b.checkIn, b.roomTotal, b.total);
    persist(bookings.map((x) => x.id === b.id ? { ...x, status: 'CANCELLED' as const, cancellationFee: calc.fee, refund: calc.refund } : x));
    logAudit(`refund.requested ${b.reference} ${inr(calc.refund)}`);
    toast(`Refund of ${inr(calc.refund)} queued for ${b.reference} (fee ${inr(calc.fee)})`);
  };
  const escalate = (c: SupportCase) => {
    setCases(cases.map((x) => x.id === c.id ? { ...x, status: 'Escalated' as const, priority: 'High' as const } : x));
    logAudit(`case.escalated ${c.id}`); toast(`Case “${c.subject}” escalated to tier-2`, 'info');
  };
  const timeline = (b: Booking) => [
    { label: 'Reservation created', at: prettyDate(b.createdAt), done: true },
    { label: b.paid > 0 ? `Payment captured · ${inr2(b.paid)}` : 'Awaiting payment', at: prettyDate(b.createdAt), done: b.paid > 0 },
    { label: 'Confirmation sent to guest', at: prettyDate(b.createdAt), done: b.status !== 'PENDING_PAYMENT' },
    { label: `Check-in · ${prettyDate(b.checkIn)}`, at: prettyDate(b.checkIn), done: ['CHECKED_IN', 'CHECKED_OUT', 'COMPLETED'].includes(b.status) },
    { label: b.status === 'CANCELLED' ? `Cancelled · refund ${inr2(b.refund || 0)}` : `Check-out · ${prettyDate(b.checkOut)}`, at: prettyDate(b.checkOut), done: ['CHECKED_OUT', 'COMPLETED', 'CANCELLED'].includes(b.status) },
  ];

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
      <PageHead title="Support console" sub={`${auth.name} · traveler PII is masked · synthetic demo data`} />
      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Open cases" value={cases.filter((c) => c.status !== 'Resolved').length} sub={`${cases.filter((c) => c.status === 'Escalated').length} escalated`} />
        <StatCard label="Reservations" value={bookings.length} sub="searchable below" />
        <StatCard label="Pending payments" value={bookings.filter((b) => b.status === 'PENDING_PAYMENT').length} sub="holds may expire" />
        <StatCard label="Refunds issued" value={inr(bookings.reduce((s, b) => s + (b.refund || 0), 0))} sub="sandbox ledger" />
      </div>
      <Tabs value={tab} onChange={setTab} tabs={[
        { id: 'lookup', label: 'Reservation lookup' }, { id: 'cases', label: `Support cases (${cases.length})` },
        { id: 'recon', label: 'Payment reconciliation' }, { id: 'queue', label: 'Escalations & alerts' }, { id: 'audit', label: 'Audit history' },
      ]} />

      {tab === 'lookup' && <div className="mt-6 grid gap-6 xl:grid-cols-[1fr_420px]">
        <div>
          <label className="relative block"><Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ocean-600" />
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search by reference (TS-…), guest, email, property or city" aria-label="Search reservations" className={`${inputCls} pl-10`} /></label>
          <div className="mt-4 space-y-2.5">
            {results.length === 0 ? <EmptyState title="No reservations found" body="Try a booking reference, guest name or city." /> : results.map((b) => (
              <button key={b.id} onClick={() => setSelectedId(b.id)} aria-pressed={selected?.id === b.id}
                className={cx('w-full rounded-2xl border bg-white p-4 text-left shadow-card transition hover:border-ocean-300 dark:bg-navy-900', selected?.id === b.id ? 'border-ocean-500 ring-1 ring-ocean-500' : 'border-navy-100 dark:border-navy-800')}>
                <span className="flex flex-wrap items-center gap-2"><strong className="text-navy-950 dark:text-white">{b.reference}</strong><StatusBadge status={b.status} /><span className="ml-auto font-bold text-navy-950 dark:text-white">{inr(b.total)}</span></span>
                <span className="mt-1 block text-sm text-navy-500 dark:text-navy-300">{b.guestName} · {maskEmail(b.email)} · {b.propertyName}, {b.city} · {prettyDate(b.checkIn)} → {prettyDate(b.checkOut)}</span>
              </button>))}
          </div>
        </div>
        {selected && <Card className="h-fit p-5 sm:p-6 xl:sticky xl:top-28">
          <div className="flex flex-wrap items-center gap-2"><h2 className="text-lg font-extrabold text-navy-950 dark:text-white">{selected.reference}</h2><StatusBadge status={selected.status} /></div>
          <dl className="mt-4 space-y-1.5 text-sm">
            {[['Guest (masked)', `${selected.guestName} · ${maskEmail(selected.email)} · ${maskPhone(selected.phone)}`],
              ['Property', `${selected.propertyName}, ${selected.city}`], ['Room', selected.roomName],
              ['Dates', `${prettyDate(selected.checkIn)} → ${prettyDate(selected.checkOut)}`],
              ['Total / paid', `${inr2(selected.total)} / ${inr2(selected.paid)}`],
              ...(selected.refund != null ? [['Refund', inr2(selected.refund)] as [string, string]] : [])].map(([k, v]) => (
              <div key={k} className="flex justify-between gap-4 border-b border-navy-50 py-1.5 dark:border-navy-800"><dt className="text-navy-400">{k}</dt><dd className="text-right font-semibold text-navy-900 dark:text-navy-50">{v}</dd></div>))}
          </dl>
          <h3 className="mt-5 font-bold text-navy-950 dark:text-white">Status timeline</h3>
          <ol className="mt-3 space-y-0">{timeline(selected).map((t, i, arr) => (
            <li key={t.label} className="relative flex gap-3 pb-4">
              {i < arr.length - 1 && <span className={cx('absolute left-[7px] top-4 h-full w-0.5', t.done ? 'bg-ocean-400' : 'bg-navy-100 dark:bg-navy-800')} />}
              <span className={cx('relative mt-0.5 h-4 w-4 shrink-0 rounded-full border-2', t.done ? 'border-ocean-500 bg-ocean-500' : 'border-navy-200 bg-white dark:border-navy-700 dark:bg-navy-900')} />
              <span className="text-sm"><strong className={t.done ? 'text-navy-950 dark:text-white' : 'text-navy-400'}>{t.label}</strong><span className="block text-xs text-navy-400">{t.at}</span></span>
            </li>))}</ol>
          <div className="mt-2 flex flex-wrap gap-2">
            {selected.status !== 'CANCELLED' && <Btn variant="danger" onClick={() => refundAssist(selected)}>Cancel & refund assist</Btn>}
            <Btn variant="secondary" onClick={() => { setCaseForm({ subject: `Follow-up on ${selected.reference}`, reference: selected.reference, guest: selected.guestName, priority: 'Medium' }); setTab('cases'); }}>Open case</Btn>
          </div>
          {selected.status !== 'CANCELLED' && (() => { const c = cancellationCalc(selected.checkIn, selected.roomTotal, selected.total); return (
            <p className="mt-3 text-xs text-navy-400">Refund preview: {c.pct}% fee ({inr2(c.fee)}) → guest receives {inr2(c.refund)}.</p>); })()}
        </Card>}
      </div>}

      {tab === 'cases' && <div className="mt-6 grid gap-6 xl:grid-cols-[1fr_360px]">
        <div className="space-y-4">{cases.map((c) => (
          <Card key={c.id} className="p-5">
            <div className="flex flex-wrap items-center gap-2"><strong className="text-navy-950 dark:text-white">{c.subject}</strong>
              <StatusBadge status={c.status} /><Badge tone={c.priority === 'High' ? 'red' : c.priority === 'Medium' ? 'amber' : 'navy'}>{c.priority}</Badge>
              <span className="ml-auto text-xs text-navy-400">{c.reference} · {prettyDate(c.createdAt)} · {c.assignee}</span></div>
            <p className="mt-1 text-sm text-navy-500 dark:text-navy-300">Guest: {c.guest}</p>
            {c.notes.length > 0 && <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-navy-600 dark:text-navy-200">{c.notes.map((n, i) => <li key={i}>{n}</li>)}</ul>}
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <select aria-label={`Status for case ${c.subject}`} value={c.status} className={`${inputCls} w-auto py-2`}
                onChange={async (e) => {
                  const status = e.target.value as SupportCase['status'];
                  if (live) {
                    const result = await mutate(`/support/cases/${c.id}`, { method: 'PATCH', body: JSON.stringify({
                      status: status === 'Escalated' ? 'IN_PROGRESS' : status.toUpperCase().replace(' ', '_'),
                      ...(status === 'Escalated' ? { priority: 'HIGH' } : {}),
                    }) });
                    if (!result.ok) { toast(result.error ?? 'Case update failed', 'error'); return; }
                    await caseQuery.refetch();
                  } else setCases(cases.map((x) => x.id === c.id ? { ...x, status } : x));
                  toast(`Case marked ${status}`);
                }}>
                {['Open', 'In progress', 'Escalated', 'Resolved'].map((s) => <option key={s}>{s}</option>)}</select>
              <Btn variant="secondary" onClick={() => escalate(c)}><ArrowUpCircle className="h-4 w-4" /> Escalate</Btn>
              <button aria-label={`Delete case ${c.subject}`} onClick={() => { setCases(cases.filter((x) => x.id !== c.id)); toast('Case deleted', 'info'); }} className="rounded-full p-2 text-red-500 hover:bg-red-50 dark:hover:bg-red-950"><Trash2 className="h-4 w-4" /></button>
            </div>
            <form className="mt-3 flex gap-2" onSubmit={(e) => { e.preventDefault(); if (!note.trim()) return; setCases(cases.map((x) => x.id === c.id ? { ...x, notes: [...x.notes, note.trim()] } : x)); setNote(''); toast('Note added'); }}>
              <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Add an internal note…" aria-label={`Add note to ${c.subject}`} className={inputCls} />
              <Btn type="submit" variant="secondary">Add note</Btn>
            </form>
          </Card>))}
          {cases.length === 0 && <EmptyState title="No support cases" body="Create the first case from the form." />}
        </div>
        <Card className="h-fit p-5 sm:p-6"><h2 className="font-extrabold text-navy-950 dark:text-white">New support case</h2>
          <form className="mt-4 space-y-3" onSubmit={async (e) => {
            e.preventDefault(); if (!caseForm.subject.trim()) return;
            const c: SupportCase = { id: `case-${Date.now()}`, ...caseForm, status: 'Open', assignee: auth.name, createdAt: todayIso(), notes: [] };
            if (live) {
              const booking = bookings.find((b) => b.reference === caseForm.reference.trim());
              if (caseForm.reference.trim() && !booking) { toast('Booking reference was not found', 'error'); return; }
              const result = await mutate('/support/cases', { method: 'POST', body: JSON.stringify({
                subject: c.subject, reservationId: booking?.id, priority: c.priority.toUpperCase(),
              }) });
              if (!result.ok) { toast(result.error ?? 'Case creation failed', 'error'); return; }
              await caseQuery.refetch();
            } else setCases([c, ...cases]);
            setCaseForm({ subject: '', reference: '', guest: '', priority: 'Medium' });
            toast('Support case created');
          }}>
            <Field label="Subject"><input required value={caseForm.subject} onChange={(e) => setCaseForm({ ...caseForm, subject: e.target.value })} placeholder="e.g. Late checkout request" className={inputCls} aria-label="Case subject" /></Field>
            <Field label="Booking reference"><input value={caseForm.reference} onChange={(e) => setCaseForm({ ...caseForm, reference: e.target.value })} placeholder="TS-…" className={inputCls} aria-label="Booking reference" /></Field>
            <Field label="Guest name"><input value={caseForm.guest} onChange={(e) => setCaseForm({ ...caseForm, guest: e.target.value })} className={inputCls} aria-label="Guest name" /></Field>
            <Field label="Priority"><select value={caseForm.priority} onChange={(e) => setCaseForm({ ...caseForm, priority: e.target.value as SupportCase['priority'] })} className={inputCls} aria-label="Priority">{['Low', 'Medium', 'High'].map((p) => <option key={p}>{p}</option>)}</select></Field>
            <Btn type="submit" className="w-full"><Plus className="h-4 w-4" /> Create case</Btn>
          </form></Card>
      </div>}

      {tab === 'recon' && <div className="mt-6">
        <Table head={['Reference', 'Guest (masked)', 'Expected', 'Captured', 'Refunded', 'Difference', 'State']}>
          {bookings.map((b) => { const diff = b.total - b.paid + (b.refund || 0); return (
            <tr key={b.id}><Td className="font-semibold">{b.reference}</Td><Td>{maskEmail(b.email)}</Td><Td>{inr2(b.total)}</Td><Td>{inr2(b.paid)}</Td>
              <Td>{b.refund ? inr2(b.refund) : '—'}</Td><Td className={diff === 0 ? 'text-emerald-600' : 'font-semibold text-amber-600'}>{inr2(diff)}</Td>
              <Td><StatusBadge status={b.status === 'PENDING_PAYMENT' ? 'Pending' : diff === 0 ? 'Paid' : 'Degraded'} /></Td></tr>); })}
        </Table>
        <p className="mt-3 text-sm text-navy-400">Differences appear for pending-payment holds and partial cancellation refunds — both expected in the sandbox ledger.</p>
      </div>}

      {tab === 'queue' && <div className="mt-6 grid gap-6 xl:grid-cols-2">
        <Card className="p-5"><h2 className="flex items-center gap-2 font-extrabold text-navy-950 dark:text-white"><ArrowUpCircle className="h-5 w-5 text-red-500" /> Escalation queue</h2>
          <div className="mt-4 space-y-3">{cases.filter((c) => c.status === 'Escalated' || c.priority === 'High').map((c) => (
            <div key={c.id} className="flex flex-wrap items-center gap-3 rounded-2xl border border-red-100 bg-red-50/60 p-4 dark:border-red-900 dark:bg-red-950/30">
              <div className="flex-1"><strong className="text-navy-950 dark:text-white">{c.subject}</strong><p className="text-sm text-navy-500 dark:text-navy-300">{c.reference} · {c.guest} · {c.assignee}</p></div>
              <StatusBadge status={c.status} />
              <Btn variant="secondary" onClick={() => { setCases(cases.map((x) => x.id === c.id ? { ...x, status: 'Resolved' as const } : x)); toast('Escalation resolved'); }}>Resolve</Btn>
            </div>))}
            {cases.every((c) => c.status !== 'Escalated' && c.priority !== 'High') && <p className="text-sm text-navy-400">Queue is clear. 🎉</p>}</div></Card>
        <Card className="p-5"><h2 className="flex items-center gap-2 font-extrabold text-navy-950 dark:text-white"><AlertTriangle className="h-5 w-5 text-amber-500" /> Provider failure alerts</h2>
          <ul className="mt-4 space-y-3 text-sm">
            {[['Sandbox payment provider', 'Degraded', 'Elevated decline rate in simulation (by design — failure path testing).'],
              ['Search service (FastAPI :5402)', 'Healthy', 'Index fresh; p95 latency 84 ms (demo).'],
              ['Pricing engine (Python :5401)', 'Healthy', 'Quote cache warm; TRIP10 cap verified.'],
              ['Email delivery', 'Degraded', 'Confirmations queued locally in demo mode.']].map(([name, state, body]) => (
              <li key={name} className="rounded-2xl border border-navy-100 p-4 dark:border-navy-800">
                <span className="flex items-center justify-between gap-2"><strong className="text-navy-950 dark:text-white">{name}</strong><StatusBadge status={state} /></span>
                <span className="mt-1 block text-navy-500 dark:text-navy-300">{body}</span></li>))}
          </ul></Card>
      </div>}

      {tab === 'audit' && <div className="mt-6"><Table head={['When', 'Actor', 'Action', 'Target', 'Detail']}>
        {auditExtra.map((entry, i) => { const [when, actor, ...rest] = entry.split(' · '); return (
          <tr key={i}><Td>{when}</Td><Td>{actor}</Td><Td className="font-mono text-xs">{rest.join(' · ').split(' ')[0]}</Td><Td>{rest.join(' · ').split(' ').slice(1).join(' ')}</Td><Td>Support action (this browser)</Td></tr>); })}
        {AUDIT_SEED.map((a) => <tr key={a.id}><Td>{a.at}</Td><Td>{a.actor}</Td><Td className="font-mono text-xs">{a.action}</Td><Td>{a.target}</Td><Td>{a.detail}</Td></tr>)}
      </Table></div>}
    </div>
  );
}
