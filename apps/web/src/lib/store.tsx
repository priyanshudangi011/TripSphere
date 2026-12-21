'use client';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { CheckCircle2, AlertTriangle, Info, X } from 'lucide-react';
import { apiReachable, getAuth, setAuth as persistAuth, load, save, mutate, type AuthState } from './api';

interface Toast { id: number; kind: 'success' | 'error' | 'info'; text: string }
interface AppCtx {
  auth: AuthState | null; signIn: (a: AuthState) => void; signOut: () => void;
  theme: 'light' | 'dark'; toggleTheme: () => void;
  demoMode: boolean | null; // null = checking, true = API unreachable (synthetic fallback)
  toast: (text: string, kind?: Toast['kind']) => void;
  wishlist: string[]; toggleWishlist: (id: string) => void;
}
const Ctx = createContext<AppCtx>(null as unknown as AppCtx);
export const useApp = () => useContext(Ctx);

/** localStorage-backed state hook (client only; hydrates after mount). */
export function useLocalState<T>(key: string, initial: () => T): [T, React.Dispatch<React.SetStateAction<T>>] {
  const [value, setValue] = useState<T>(initial);
  const hydrated = useRef(false);
  useEffect(() => { const v = load<T | null>(key, null); if (v !== null) setValue(v); hydrated.current = true; }, [key]);
  useEffect(() => { if (hydrated.current) save(key, value); }, [key, value]);
  return [value, setValue];
}

export function Providers({ children }: { children: React.ReactNode }) {
  const [qc] = useState(() => new QueryClient({ defaultOptions: { queries: { retry: 0, staleTime: 30_000, refetchOnWindowFocus: false } } }));
  const [auth, setAuthState] = useState<AuthState | null>(null);
  const [theme, setTheme] = useState<'light' | 'dark'>('light');
  const [demoMode, setDemoMode] = useState<boolean | null>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [wishlist, setWishlist] = useState<string[]>([]);

  useEffect(() => {
    setAuthState(getAuth());
    const saved = load<string>('ts_theme', '');
    const initial = saved === 'dark' || (!saved && window.matchMedia?.('(prefers-color-scheme: dark)').matches) ? 'dark' : 'light';
    setTheme(initial); document.documentElement.classList.toggle('dark', initial === 'dark');
    setWishlist(load<string[]>('ts_wishlist', ['prop-01', 'prop-11']));
    let alive = true;
    apiReachable().then((ok) => { if (alive) setDemoMode(!ok); });
    const iv = setInterval(() => apiReachable().then((ok) => alive && setDemoMode(!ok)), 60_000);
    return () => { alive = false; clearInterval(iv); };
  }, []);

  const toast = useCallback((text: string, kind: Toast['kind'] = 'success') => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t.slice(-3), { id, kind, text }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4200);
  }, []);

  const value = useMemo<AppCtx>(() => ({
    auth,
    signIn: (a) => { persistAuth(a); setAuthState(a); },
    signOut: () => {
      if (auth && !auth.demo) void mutate('/auth/logout', { method: 'POST', body: JSON.stringify({ refreshToken: auth.refreshToken }) });
      persistAuth(null);
      setAuthState(null);
      qc.clear();
      toast('Signed out. See you soon!', 'info');
    },
    theme,
    toggleTheme: () => setTheme((t) => { const next = t === 'dark' ? 'light' : 'dark'; document.documentElement.classList.toggle('dark', next === 'dark'); save('ts_theme', next); return next; }),
    demoMode, toast, wishlist,
    toggleWishlist: (id) => setWishlist((w) => {
      const next = w.includes(id) ? w.filter((x) => x !== id) : [...w, id];
      save('ts_wishlist', next);
      void mutate(`/wishlist/${id}`, { method: 'POST', body: '{}' });
      toast(w.includes(id) ? 'Removed from wishlist' : 'Saved to wishlist', 'info');
      return next;
    }),
  }), [auth, theme, demoMode, toast, wishlist, qc]);

  return (
    <QueryClientProvider client={qc}>
      <Ctx.Provider value={value}>
        {children}
        <div aria-live="polite" className="fixed bottom-4 right-4 z-[90] flex w-[min(92vw,360px)] flex-col gap-2">
          {toasts.map((t) => (
            <div key={t.id} role="status" className="flex items-start gap-2 rounded-xl border border-navy-100 bg-white px-4 py-3 text-sm shadow-soft dark:border-navy-700 dark:bg-navy-900 dark:text-navy-50">
              {t.kind === 'success' ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" /> : t.kind === 'error' ? <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-500" /> : <Info className="mt-0.5 h-4 w-4 shrink-0 text-ocean-500" />}
              <span className="flex-1">{t.text}</span>
              <button aria-label="Dismiss notification" onClick={() => setToasts((x) => x.filter((y) => y.id !== t.id))} className="rounded p-0.5 hover:bg-navy-50 dark:hover:bg-navy-800"><X className="h-3.5 w-3.5" /></button>
            </div>
          ))}
        </div>
      </Ctx.Provider>
    </QueryClientProvider>
  );
}
