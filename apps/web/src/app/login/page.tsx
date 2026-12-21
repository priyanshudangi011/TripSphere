'use client';
import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from './zodResolver';
import { z } from 'zod';
import { Building2, Headset, Loader2, ShieldCheck, Sparkles, User } from 'lucide-react';
import { DEMO_ACCOUNTS, roleHome, type DemoAccount } from '@/lib/data';
import { apiFetch, OFFLINE_DEMO } from '@/lib/api';
import { useApp } from '@/lib/store';
import { Badge, Btn, Card, DemoModePill, Field, inputCls } from '@/components/ui';

const schema = z.object({ email: z.string().email('Enter a valid email'), password: z.string().min(6, 'Password must be at least 6 characters') });
type FormValues = z.infer<typeof schema>;
const ICONS = { TRAVELER: User, PROPERTY_MANAGER: Building2, SUPPORT_AGENT: Headset, PLATFORM_ADMIN: ShieldCheck } as const;
const privateEvaluator = process.env.NEXT_PUBLIC_PRIVATE_EVALUATOR === 'true';

export default function LoginPage() {
  const router = useRouter(); const { signIn, toast, auth } = useApp();
  const [busy, setBusy] = useState<string | null>(null);
  const form = useForm<FormValues>({ resolver: zodResolver(schema), defaultValues: { email: '', password: '' } });

  async function login(email: string, password: string, fallbackAccount?: DemoAccount) {
    setBusy(email);
    try {
      const data: any = await apiFetch('/auth/login', { method: 'POST', body: JSON.stringify({ email, password }) });
      const user = data?.user ?? {};
      const role = user.role || fallbackAccount?.role || 'TRAVELER';
      signIn({ token: data?.accessToken || data?.token || 'api-token', refreshToken: data?.refreshToken, role, name: user.name || fallbackAccount?.name || email.split('@')[0], email: user.email || email });
      toast(`Welcome back, ${user.name || fallbackAccount?.name || ''}!`);
      const redirect = new URLSearchParams(window.location.search).get('returnTo');
      router.push(role === 'TRAVELER' && redirect?.startsWith('/checkout?') ? redirect : roleHome(role));
    } catch (e: any) {
      // Standalone demo fallback: known CONTRACT accounts sign in locally when API is unreachable.
      const account = fallbackAccount ?? DEMO_ACCOUNTS.find((a) => a.email === email.trim().toLowerCase());
      if (OFFLINE_DEMO && account && password === account.password) {
        signIn({ token: `demo-${account.role.toLowerCase()}`, role: account.role, name: account.name, email: account.email, demo: true });
        toast(`Signed in as ${account.name} (demo data mode)`, 'info');
        router.push(account.home);
      } else {
        toast(e?.message && !/fetch|abort|network/i.test(e.message) ? e.message : 'Sign-in failed. Check your evaluator credentials or try again.', 'error');
      }
    } finally { setBusy(null); }
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6">
      <div className="text-center">
        <Badge tone="sand"><Sparkles className="h-3.5 w-3.5" /> Evaluator access</Badge>
        <h1 className="mt-3 text-3xl font-extrabold tracking-tight text-navy-950 dark:text-white sm:text-4xl">{privateEvaluator ? 'Evaluator sign-in' : 'One-click demo sign-in'}</h1>
        <p className="mx-auto mt-2 max-w-2xl text-navy-500 dark:text-navy-300">{privateEvaluator
          ? 'Choose a role and enter the private evaluator password.'
          : 'Choose a role to open its workspace. Local demo accounts use the password Demo@1234.'}</p>
        <div className="mt-3 flex justify-center"><DemoModePill /></div>
        {auth && <p className="mt-3 text-sm text-navy-500">Currently signed in as <strong>{auth.name}</strong> ({auth.role.replace(/_/g, ' ')}). Choosing another card switches role.</p>}
      </div>

      <div className="mt-9 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {DEMO_ACCOUNTS.map((a) => {
          const Icon = ICONS[a.role];
          return (
            <button key={a.email} onClick={() => {
              if (privateEvaluator) {
                form.setValue('email', a.email);
                form.setFocus('password');
              } else void login(a.email, a.password, a);
            }} disabled={busy !== null}
              className="group rounded-3xl border border-navy-100 bg-white p-6 text-left shadow-card transition hover:-translate-y-1 hover:border-ocean-300 hover:shadow-soft disabled:opacity-60 dark:border-navy-800 dark:bg-navy-900"
              aria-label={`Sign in as ${a.label}, ${a.name}`}>
              <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-navy-800 to-ocean-500 text-white"><Icon className="h-6 w-6" /></span>
              <span className="mt-4 block text-lg font-extrabold text-navy-950 dark:text-white">{a.label}</span>
              <span className="block font-semibold text-ocean-700 dark:text-ocean-300">{a.name}</span>
              <span className="mt-1 block break-all text-xs text-navy-400">{a.email}</span>
              <span className="mt-2 block text-sm text-navy-500 dark:text-navy-300">{a.blurb}</span>
              <span className="mt-4 inline-flex items-center gap-2 text-sm font-bold text-ocean-700 group-hover:underline dark:text-ocean-300">
                {busy === a.email ? <><Loader2 className="h-4 w-4 animate-spin" /> Signing in…</> : 'Enter workspace →'}</span>
            </button>
          );
        })}
      </div>

      <Card className="mx-auto mt-10 max-w-md p-6 sm:p-8">
        <h2 className="text-lg font-extrabold text-navy-950 dark:text-white">Sign in manually</h2>
        <p className="mt-1 text-sm text-navy-500 dark:text-navy-300">{privateEvaluator ? 'Use the password shared with your evaluator account.' : 'Use any demo email above with password Demo@1234.'}</p>
        <form className="mt-5 space-y-4" onSubmit={form.handleSubmit((v) => login(v.email.trim().toLowerCase(), v.password))} noValidate>
          <Field label="Email" error={form.formState.errors.email?.message}>
            <input type="email" autoComplete="email" placeholder="traveler@tripsphere.demo" className={inputCls} {...form.register('email')} /></Field>
          <Field label="Password" error={form.formState.errors.password?.message}>
            <input type="password" autoComplete="current-password" placeholder={privateEvaluator ? 'Evaluator password' : 'Demo@1234'} className={inputCls} {...form.register('password')} /></Field>
          <Btn type="submit" className="w-full" disabled={busy !== null}>{busy && busy === form.getValues('email') ? <Loader2 className="h-4 w-4 animate-spin" /> : null} Sign in</Btn>
        </form>
        <p className="mt-4 text-center text-xs text-navy-400">Synthetic demo accounts only — never enter a real password here.</p>
      </Card>
    </div>
  );
}
