'use client';
import React from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { Compass, Heart, LayoutDashboard, LifeBuoy, LogOut, MapPin, Moon, Search, ShieldCheck, Star, Sun, User, X, Building2 } from 'lucide-react';
import { useApp } from '@/lib/store';
import { inr, roleHome, type Property } from '@/lib/data';

export const cx = (...parts: (string | false | undefined)[]) => parts.filter(Boolean).join(' ');

export function Btn({ children, variant = 'primary', className, ...rest }: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'secondary' | 'ghost' | 'danger' | 'sand' }) {
  const styles = {
    primary: 'bg-ocean-600 text-white hover:bg-ocean-700 shadow-card',
    secondary: 'bg-white text-navy-800 border border-navy-200 hover:border-ocean-400 hover:text-ocean-700 dark:bg-navy-900 dark:text-navy-50 dark:border-navy-700',
    ghost: 'text-navy-700 hover:bg-navy-50 dark:text-navy-100 dark:hover:bg-navy-800',
    danger: 'bg-red-600 text-white hover:bg-red-700',
    sand: 'bg-sand-400 text-navy-950 hover:bg-sand-300 shadow-card',
  }[variant];
  return <button {...rest} className={cx('inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-50', styles, className)}>{children}</button>;
}

export const inputCls = 'w-full rounded-xl border border-navy-200 bg-white px-3.5 py-2.5 text-sm text-navy-900 placeholder:text-navy-300 dark:border-navy-700 dark:bg-navy-900 dark:text-navy-50';
export function Field({ label, children, error, hint }: { label: string; children: React.ReactNode; error?: string; hint?: string }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-navy-500 dark:text-navy-300">{label}</span>
      {children}
      {hint && !error && <span className="mt-1 block text-xs text-navy-400">{hint}</span>}
      {error && <span role="alert" className="mt-1 block text-xs font-medium text-red-600">{error}</span>}
    </label>
  );
}

export const Card = ({ children, className }: { children: React.ReactNode; className?: string }) => (
  <section className={cx('rounded-3xl border border-navy-100 bg-white shadow-card dark:border-navy-800 dark:bg-navy-900', className)}>{children}</section>
);
export const Badge = ({ children, tone = 'navy' }: { children: React.ReactNode; tone?: 'navy' | 'green' | 'amber' | 'red' | 'ocean' | 'sand' }) => {
  const tones = { navy: 'bg-navy-50 text-navy-700 dark:bg-navy-800 dark:text-navy-100', green: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300', amber: 'bg-amber-50 text-amber-700 dark:bg-amber-950 dark:text-amber-300', red: 'bg-red-50 text-red-700 dark:bg-red-950 dark:text-red-300', ocean: 'bg-ocean-50 text-ocean-700 dark:bg-ocean-950 dark:text-ocean-200', sand: 'bg-sand-100 text-sand-700 dark:bg-sand-700/30 dark:text-sand-200' }[tone];
  return <span className={cx('inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold', tones)}>{children}</span>;
};
export function statusTone(s: string): 'green' | 'amber' | 'red' | 'ocean' | 'navy' {
  if (['CONFIRMED', 'COMPLETED', 'CHECKED_OUT', 'Approved', 'Active', 'Resolved', 'Paid', 'Healthy', 'success'].includes(s)) return 'green';
  if (['PENDING_PAYMENT', 'Pending', 'Open', 'In progress', 'Degraded', 'Queued'].includes(s)) return 'amber';
  if (['CANCELLED', 'Suspended', 'Escalated', 'Failed', 'Down', 'NO_SHOW'].includes(s)) return 'red';
  if (['CHECKED_IN', 'Running'].includes(s)) return 'ocean';
  return 'navy';
}
export const StatusBadge = ({ status }: { status: string }) => <Badge tone={statusTone(status)}>{status.replace(/_/g, ' ')}</Badge>;

export const Stars = ({ n }: { n: number }) => (
  <span className="inline-flex items-center gap-0.5" aria-label={`${n} star property`}>
    {Array.from({ length: n }).map((_, i) => <Star key={i} className="h-3.5 w-3.5 fill-sand-400 text-sand-400" />)}
  </span>
);
export const RatingPill = ({ rating, count }: { rating: number; count?: number }) => (
  <span className="inline-flex items-center gap-1.5 text-sm"><span className="rounded-lg bg-navy-800 px-2 py-0.5 font-bold text-white dark:bg-ocean-600">{rating.toFixed(1)}</span>{count != null && <span className="text-navy-400">({count.toLocaleString('en-IN')} reviews)</span>}</span>
);

export function SkeletonCard() {
  return <div aria-hidden className="animate-pulse overflow-hidden rounded-3xl border border-navy-100 bg-white dark:border-navy-800 dark:bg-navy-900"><div className="h-48 bg-navy-100 dark:bg-navy-800" /><div className="space-y-3 p-5"><div className="h-4 w-2/3 rounded bg-navy-100 dark:bg-navy-800" /><div className="h-3 w-1/2 rounded bg-navy-100 dark:bg-navy-800" /><div className="h-8 w-1/3 rounded bg-navy-100 dark:bg-navy-800" /></div></div>;
}
export const EmptyState = ({ title, body, action }: { title: string; body: string; action?: React.ReactNode }) => (
  <div className="rounded-3xl border border-dashed border-navy-200 bg-white/60 px-6 py-14 text-center dark:border-navy-700 dark:bg-navy-900/60">
    <Compass className="mx-auto h-10 w-10 text-ocean-400" /><h3 className="mt-3 text-lg font-bold text-navy-900 dark:text-white">{title}</h3>
    <p className="mx-auto mt-1 max-w-md text-sm text-navy-500 dark:text-navy-300">{body}</p>{action && <div className="mt-5">{action}</div>}
  </div>
);
export const ErrorState = ({ message, retry }: { message: string; retry?: () => void }) => (
  <div role="alert" className="rounded-3xl border border-red-200 bg-red-50 px-6 py-10 text-center dark:border-red-900 dark:bg-red-950/40">
    <h3 className="font-bold text-red-800 dark:text-red-200">Something went wrong</h3><p className="mt-1 text-sm text-red-600 dark:text-red-300">{message}</p>
    {retry && <Btn variant="secondary" className="mt-4" onClick={retry}>Try again</Btn>}
  </div>
);

export function Modal({ open, onClose, title, children, wide }: { open: boolean; onClose: () => void; title: string; children: React.ReactNode; wide?: boolean }) {
  React.useEffect(() => {
    const fn = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    if (open) window.addEventListener('keydown', fn);
    return () => window.removeEventListener('keydown', fn);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[80] flex items-end justify-center bg-navy-950/60 p-0 backdrop-blur-sm sm:items-center sm:p-6" role="dialog" aria-modal="true" aria-label={title} onClick={onClose}>
      <div className={cx('max-h-[92vh] w-full overflow-y-auto rounded-t-3xl bg-white p-6 shadow-soft dark:bg-navy-900 sm:rounded-3xl', wide ? 'max-w-4xl' : 'max-w-lg')} onClick={(e) => e.stopPropagation()}>
        <div className="mb-4 flex items-start justify-between gap-4"><h2 className="text-lg font-bold text-navy-950 dark:text-white">{title}</h2>
          <button aria-label="Close dialog" onClick={onClose} className="rounded-full p-1.5 hover:bg-navy-50 dark:hover:bg-navy-800"><X className="h-5 w-5" /></button></div>
        {children}
      </div>
    </div>
  );
}

export function Tabs<T extends string>({ tabs, value, onChange }: { tabs: { id: T; label: string; icon?: React.ReactNode }[]; value: T; onChange: (v: T) => void }) {
  return (
    <div role="tablist" aria-label="Sections" className="flex gap-1.5 overflow-x-auto pb-1">
      {tabs.map((t) => (
        <button key={t.id} role="tab" aria-selected={value === t.id} onClick={() => onChange(t.id)}
          className={cx('inline-flex shrink-0 items-center gap-1.5 rounded-full px-4 py-2 text-sm font-semibold transition', value === t.id ? 'bg-navy-800 text-white dark:bg-ocean-600' : 'bg-white text-navy-600 border border-navy-100 hover:border-ocean-300 dark:bg-navy-900 dark:text-navy-200 dark:border-navy-800')}>
          {t.icon}{t.label}
        </button>
      ))}
    </div>
  );
}

export const StatCard = ({ label, value, sub, icon }: { label: string; value: React.ReactNode; sub?: string; icon?: React.ReactNode }) => (
  <Card className="p-5"><div className="flex items-start justify-between"><div><p className="text-xs font-semibold uppercase tracking-wide text-navy-400">{label}</p>
    <p className="mt-1.5 text-2xl font-extrabold tracking-tight text-navy-950 dark:text-white">{value}</p>{sub && <p className="mt-1 text-xs text-navy-500 dark:text-navy-300">{sub}</p>}</div>
    {icon && <span className="rounded-2xl bg-ocean-50 p-2.5 text-ocean-600 dark:bg-ocean-950 dark:text-ocean-300">{icon}</span>}</div></Card>
);

export function Table({ head, children }: { head: string[]; children: React.ReactNode }) {
  return (
    <div className="overflow-x-auto rounded-2xl border border-navy-100 dark:border-navy-800">
      <table className="w-full min-w-[640px] text-left text-sm">
        <thead><tr className="bg-navy-50 text-xs uppercase tracking-wide text-navy-500 dark:bg-navy-800 dark:text-navy-300">{head.map((h) => <th key={h} className="px-4 py-3 font-semibold">{h}</th>)}</tr></thead>
        <tbody className="divide-y divide-navy-50 bg-white dark:divide-navy-800 dark:bg-navy-900">{children}</tbody>
      </table>
    </div>
  );
}
export const Td = ({ children, className }: { children: React.ReactNode; className?: string }) => <td className={cx('px-4 py-3 align-top text-navy-800 dark:text-navy-100', className)}>{children}</td>;

export function PropertyCard({ p, href = `/property/${p.id}`, layout = 'grid', compare, onCompare }: { p: Property; href?: string; layout?: 'grid' | 'list'; compare?: boolean; onCompare?: (p: Property) => void }) {
  const { wishlist, toggleWishlist } = useApp();
  const wished = wishlist.includes(p.id);
  return (
    <article className={cx('group overflow-hidden rounded-3xl border border-navy-100 bg-white shadow-card transition hover:-translate-y-0.5 hover:shadow-soft dark:border-navy-800 dark:bg-navy-900', layout === 'list' && 'sm:flex')}>
      <div className={cx('relative overflow-hidden', layout === 'list' ? 'sm:w-72 sm:shrink-0' : '')}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={p.image} alt={`${p.name}, ${p.city}`} loading="lazy" className={cx('w-full object-cover transition duration-500 group-hover:scale-105', layout === 'list' ? 'h-52 sm:h-full' : 'h-52')} />
        <span className="absolute left-3 top-3"><Badge tone="sand">{p.type}</Badge></span>
        <button aria-label={wished ? `Remove ${p.name} from wishlist` : `Save ${p.name} to wishlist`} aria-pressed={wished} onClick={() => toggleWishlist(p.id)}
          className="absolute right-3 top-3 rounded-full bg-white/90 p-2 shadow-card backdrop-blur transition hover:scale-110">
          <Heart className={cx('h-4.5 w-4.5 h-[18px] w-[18px]', wished ? 'fill-red-500 text-red-500' : 'text-navy-700')} />
        </button>
      </div>
      <div className="flex flex-1 flex-col p-5">
        <div className="flex items-start justify-between gap-3">
          <div><Stars n={p.stars} /><h3 className="mt-1 font-bold leading-snug text-navy-950 dark:text-white"><Link href={href} className="hover:text-ocean-700 dark:hover:text-ocean-300">{p.name}</Link></h3>
            <p className="mt-0.5 flex items-center gap-1 text-sm text-navy-500 dark:text-navy-300"><MapPin className="h-3.5 w-3.5" />{p.city}</p></div>
          <RatingPill rating={p.rating} />
        </div>
        <p className="mt-2 line-clamp-2 text-sm text-navy-500 dark:text-navy-300">{p.amenities.slice(0, 4).join(' · ')}</p>
        <div className="mt-2"><Badge tone={p.cancellation === 'Free cancellation' ? 'green' : p.cancellation === 'Partial refund' ? 'amber' : 'red'}>{p.cancellation}</Badge></div>
        <div className="mt-auto flex items-end justify-between gap-3 pt-4">
          <div><p className="text-[11px] uppercase tracking-wide text-navy-400">from</p><p className="text-xl font-extrabold text-navy-950 dark:text-white">{inr(p.price)}<span className="text-sm font-medium text-navy-400"> /night</span></p><p className="text-[11px] text-navy-400">+ taxes & fees</p></div>
          <div className="flex flex-col items-end gap-2">
            <Link href={href} className="rounded-xl bg-navy-800 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-ocean-700 dark:bg-ocean-600">View stay</Link>
            {onCompare && <label className="flex cursor-pointer items-center gap-1.5 text-xs font-medium text-navy-500 dark:text-navy-300"><input type="checkbox" checked={!!compare} onChange={() => onCompare(p)} className="h-4 w-4 accent-ocean-600" /> Compare</label>}
          </div>
        </div>
      </div>
    </article>
  );
}

export function DemoModePill() {
  const { demoMode } = useApp();
  if (demoMode === null) return null;
  return demoMode
    ? <span title="API unreachable — showing embedded synthetic fallback data" className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 px-2.5 py-1 text-[11px] font-bold text-amber-800 dark:bg-amber-950 dark:text-amber-200"><span className="h-1.5 w-1.5 animate-pulse rounded-full bg-amber-500" />Demo data mode</span>
    : <span title="Connected to TripSphere API" className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-2.5 py-1 text-[11px] font-bold text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200"><span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />Live API</span>;
}

export function Header() {
  const { auth, signOut, theme, toggleTheme } = useApp();
  const pathname = usePathname(); const router = useRouter();
  const linkCls = (href: string) => cx('rounded-full px-3.5 py-2 text-sm font-semibold transition', pathname === href ? 'bg-navy-800 text-white dark:bg-ocean-600' : 'text-navy-700 hover:bg-navy-50 dark:text-navy-100 dark:hover:bg-navy-800');
  return (
    <header className="sticky top-0 z-[70] border-b border-navy-100/80 bg-white/85 backdrop-blur-xl dark:border-navy-800 dark:bg-navy-950/85">
      <div className="mx-auto flex h-16 max-w-7xl items-center gap-2 px-4 sm:px-6">
        <Link href="/" className="flex items-center gap-2.5" aria-label="TripSphere home">
          <span className="flex h-9 w-9 items-center justify-center rounded-2xl bg-gradient-to-br from-navy-800 to-ocean-500 text-white shadow-card"><Compass className="h-5 w-5" /></span>
          <span className="text-lg font-extrabold tracking-tight text-navy-950 dark:text-white">Trip<span className="text-ocean-600">Sphere</span></span>
        </Link>
        <nav aria-label="Primary" className="ml-4 hidden items-center gap-1 lg:flex">
          <Link className={linkCls('/')} href="/">Home</Link>
          <Link className={linkCls('/search')} href="/search">Search stays</Link>
          {auth && <Link className={linkCls(roleHome(auth.role as any))} href={roleHome(auth.role as any)}>My workspace</Link>}
          {auth?.role === 'TRAVELER' && <Link className={linkCls('/traveler')} href="/traveler">My trips</Link>}
        </nav>
        <div className="ml-auto flex items-center gap-2">
          <span className="hidden md:inline-flex"><DemoModePill /></span>
          <button onClick={toggleTheme} aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'} className="rounded-full border border-navy-100 p-2.5 text-navy-700 transition hover:border-ocean-300 dark:border-navy-700 dark:text-navy-100">
            {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
          {auth ? (
            <>
              <span className="hidden items-center gap-2 rounded-full bg-navy-50 py-1.5 pl-1.5 pr-3 text-sm font-semibold text-navy-800 dark:bg-navy-800 dark:text-navy-50 sm:flex">
                <span className="flex h-7 w-7 items-center justify-center rounded-full bg-ocean-600 text-xs font-bold text-white">{auth.name.split(' ').map((s) => s[0]).join('')}</span>
                <span className="max-w-[130px] truncate">{auth.name}</span><Badge tone="ocean">{auth.role.replace(/_/g, ' ')}</Badge>
              </span>
              <Btn variant="secondary" onClick={() => { signOut(); router.push('/'); }}><LogOut className="h-4 w-4" /><span className="hidden sm:inline">Sign out</span></Btn>
            </>
          ) : (
            <>
              <Link href="/login" className="hidden rounded-xl px-4 py-2.5 text-sm font-semibold text-navy-800 hover:bg-navy-50 dark:text-navy-50 dark:hover:bg-navy-800 sm:block">Sign in</Link>
              <Link href="/login" className="rounded-xl bg-ocean-600 px-4 py-2.5 text-sm font-semibold text-white shadow-card transition hover:bg-ocean-700">Live Demo</Link>
            </>
          )}
        </div>
      </div>
      <nav aria-label="Mobile" className="flex gap-1 overflow-x-auto px-4 pb-2 lg:hidden">
        <Link className={linkCls('/')} href="/">Home</Link><Link className={linkCls('/search')} href="/search">Search</Link>
        {auth && <Link className={linkCls(roleHome(auth.role as any))} href={roleHome(auth.role as any)}>Workspace</Link>}
        {!auth && <Link className={linkCls('/login')} href="/login">Sign in</Link>}
      </nav>
    </header>
  );
}

export function Footer() {
  return (
    <footer className="mt-20 bg-navy-950 text-navy-200">
      <div className="mx-auto grid max-w-7xl gap-10 px-4 py-14 sm:px-6 md:grid-cols-4">
        <div>
          <div className="flex items-center gap-2.5"><span className="flex h-9 w-9 items-center justify-center rounded-2xl bg-gradient-to-br from-ocean-500 to-ocean-700 text-white"><Compass className="h-5 w-5" /></span><span className="text-lg font-extrabold text-white">TripSphere</span></div>
          <p className="mt-3 text-sm leading-relaxed text-navy-300">A travel search, hotel inventory & reservation platform built for Project 11 evaluation.</p>
          <p className="mt-4"><Badge tone="amber">Synthetic demo data — not real booking inventory</Badge></p>
        </div>
        <nav aria-label="Explore"><h3 className="font-bold text-white">Explore</h3><ul className="mt-3 space-y-2 text-sm">
          <li><Link className="hover:text-white" href="/search">Search stays</Link></li><li><Link className="hover:text-white" href="/search?destination=dest-goa">Goa stays</Link></li>
          <li><Link className="hover:text-white" href="/search?destination=dest-udaipur">Udaipur stays</Link></li><li><Link className="hover:text-white" href="/login">Live demo sign-in</Link></li></ul></nav>
        <nav aria-label="Workspaces"><h3 className="font-bold text-white">Workspaces</h3><ul className="mt-3 space-y-2 text-sm">
          <li><Link className="hover:text-white" href="/traveler">Traveler trips</Link></li><li><Link className="hover:text-white" href="/manager">Property manager</Link></li>
          <li><Link className="hover:text-white" href="/support">Support console</Link></li><li><Link className="hover:text-white" href="/admin">Platform admin</Link></li></ul></nav>
        <div><h3 className="font-bold text-white">Good to know</h3><ul className="mt-3 space-y-2 text-sm text-navy-300">
          <li className="flex gap-2"><ShieldCheck className="h-4 w-4 shrink-0 text-ocean-400" />Sandbox payments only — no real cards are charged.</li>
          <li className="flex gap-2"><Building2 className="h-4 w-4 shrink-0 text-ocean-400" />40 synthetic properties across 12 Indian destinations.</li>
          <li className="flex gap-2"><LifeBuoy className="h-4 w-4 shrink-0 text-ocean-400" />Demo accounts use password Demo@1234.</li></ul></div>
      </div>
      <div className="border-t border-navy-800"><div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 px-4 py-5 text-xs text-navy-400 sm:px-6">
        <span>© 2026 TripSphere (Project 11 demo). Synthetic demo data — not real booking inventory.</span><span>Prices in INR · GST 12% · Service fee 5%</span></div></div>
    </footer>
  );
}

export function RoleGate({ role, title }: { role: string; title: string }) {
  const { auth } = useApp(); const router = useRouter();
  if (auth?.role === role) return null;
  return (
    <div className="mx-auto max-w-2xl px-4 py-20 text-center">
      <LayoutDashboard className="mx-auto h-12 w-12 text-ocean-500" />
      <h1 className="mt-4 text-3xl font-extrabold text-navy-950 dark:text-white">{title}</h1>
      <p className="mt-2 text-navy-500 dark:text-navy-300">{auth ? `You are signed in as ${auth.name} (${auth.role.replace(/_/g, ' ')}). This workspace needs the ${role.replace(/_/g, ' ')} demo role.` : 'Sign in with the matching one-click demo account to open this workspace.'}</p>
      <div className="mt-6 flex justify-center gap-3"><Btn onClick={() => router.push('/login')}><User className="h-4 w-4" />Go to demo sign-in</Btn><Btn variant="secondary" onClick={() => router.push('/search')}><Search className="h-4 w-4" />Browse stays</Btn></div>
    </div>
  );
}

export function PageHead({ title, sub, action }: { title: string; sub?: string; action?: React.ReactNode }) {
  return <div className="mb-6 flex flex-wrap items-end justify-between gap-4"><div><h1 className="text-3xl font-extrabold tracking-tight text-navy-950 dark:text-white">{title}</h1>{sub && <p className="mt-1 text-sm text-navy-500 dark:text-navy-300">{sub}</p>}</div>{action}</div>;
}

export function downloadFile(filename: string, content: string, type = 'text/plain') {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement('a'); a.href = url; a.download = filename; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export const maskEmail = (e: string) => { const [u, d] = e.split('@'); return d ? `${u.slice(0, 2)}•••@${d}` : '•••'; };
export const maskPhone = (p: string) => p.replace(/\d(?=\d{2})/g, '•');
