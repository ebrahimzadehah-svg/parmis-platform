/* Console sign-in (ADR-028): password, then the second factor; on the first sign-in the authenticator is set up before
   anything else. The setup link (#/setup?token=...) lets a new staff member choose a password; the token stays in the
   hash, so it never reaches a server log. */
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { encode } from 'uqr';
import { Copy, ShieldCheck } from 'lucide-react';
import { Badge, Button, Logo } from '@pax/ui';
import { api } from '@/lib/api';
import { LANG_NAMES, useT } from '@/lib/i18n';
import { LANGS, usePrefs, type Lang } from '@/lib/prefs';
import { navigate } from '@/lib/router';
import { useSession } from '@/lib/session';
import { Alert, TextField, errorText } from '@/lib/ui';

function AuthCard({ title, sub, children, footer }: { title: string; sub?: ReactNode; children: ReactNode; footer?: ReactNode }) {
  const { t } = useT();
  const prefs = usePrefs();
  return (
    <div className="flex min-h-full flex-col items-center justify-center bg-surface-2 px-4 py-10">
      <div className="w-full max-w-[420px]">
        <div className="mb-6 flex items-center justify-center gap-2"><Logo height={24} scheme={prefs.dark ? 'dark' : 'light'} /><Badge tone="accent">{t.nav.console}</Badge></div>
        <div className="rounded-xl border border-line bg-surface p-6 shadow-sm">
          <h1 className="text-lg font-semibold text-fg">{title}</h1>
          {sub && <p className="mt-1 text-sm text-fg-2">{sub}</p>}
          <div className="mt-5">{children}</div>
        </div>
        {footer && <div className="mt-4 flex justify-center text-sm">{footer}</div>}
        <div className="mt-6 flex justify-center gap-3 text-xs text-fg-2">
          {LANGS.map((l) => <button key={l} type="button" onClick={() => prefs.set({ lang: l as Lang })} className={l === prefs.lang ? 'font-semibold text-fg' : 'hover:text-fg'}>{LANG_NAMES[l]}</button>)}
        </div>
        <p className="mt-3 text-center text-xs text-fg-3">{t.auth.staffOnly}</p>
      </div>
    </div>
  );
}

const linkClass = 'text-accent-text underline-offset-2 hover:underline';

export function SignInPage({ notice }: { notice?: string }) {
  const { t } = useT();
  const { signIn } = useSession();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <AuthCard title={t.auth.signInTitle} sub={t.auth.signInSub}>
      <form className="flex flex-col gap-4" onSubmit={async (e) => {
        e.preventDefault(); setBusy(true); setError(null);
        try { await signIn(email, password); } catch (err) { setError(errorText(t, err)); } finally { setBusy(false); }
      }}>
        {notice && <Alert tone="info">{notice}</Alert>}
        <TextField large label={t.auth.email} type="email" value={email} onChange={setEmail} autoComplete="username" dir="ltr" required autoFocus />
        <TextField large label={t.auth.password} type="password" value={password} onChange={setPassword} autoComplete="current-password" required />
        {error && <Alert>{error}</Alert>}
        <Button variant="primary" type="submit" size="lg" className="h-11" disabled={busy || !email || !password}>{busy ? t.common.loading : t.auth.signIn}</Button>
        <p className="text-xs text-fg-2">{t.auth.forgotHint}</p>
      </form>
    </AuthCard>
  );
}

function CodeForm({ submit, label }: { submit: (code: string) => Promise<void>; label: string }) {
  const { t } = useT();
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <form className="flex flex-col gap-4" onSubmit={async (e) => {
      e.preventDefault(); setBusy(true); setError(null);
      try { await submit(code); } catch (err) { setError(errorText(t, err)); setCode(''); } finally { setBusy(false); }
    }}>
      <TextField large label={t.auth.codeLabel} value={code} onChange={(v) => setCode(v.replace(/\D/g, '').slice(0, 6))} inputMode="numeric" autoComplete="one-time-code" dir="ltr" autoFocus />
      {error && <Alert>{error}</Alert>}
      <Button variant="primary" type="submit" size="lg" className="h-11" disabled={busy || !/^\d{6}$/.test(code)}>{busy ? t.common.loading : label}</Button>
    </form>
  );
}

export function MfaPage() {
  const { t } = useT();
  const { verify, signOut } = useSession();
  return (
    <AuthCard title={t.auth.mfaTitle} sub={t.auth.mfaSub} footer={<button type="button" className={linkClass} onClick={() => void signOut()}>{t.auth.backToSignIn}</button>}>
      <CodeForm submit={verify} label={t.auth.verify} />
    </AuthCard>
  );
}

function QrCode({ text, label }: { text: string; label: string }) {
  const qr = useMemo(() => encode(text, { ecc: 'M', border: 2 }), [text]);
  const n = qr.size;
  const path = useMemo(() => { let d = ''; qr.data.forEach((row, y) => row.forEach((on, x) => { if (on) d += `M${x} ${y}h1v1h-1z`; })); return d; }, [qr]);
  return <svg role="img" aria-label={label} viewBox={`0 0 ${n} ${n}`} className="size-44 rounded-md bg-white" shapeRendering="crispEdges"><rect width={n} height={n} fill="#fff" /><path d={path} fill="#000" /></svg>;
}

/* First sign-in: set up the authenticator (mandatory for every staff member) */
export function EnrolPage() {
  const { t } = useT();
  const { confirmEnrolment, signOut } = useSession();
  const [data, setData] = useState<{ otpauthUri: string; secret: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    api<{ otpauthUri: string; secret: string }>('POST', '/console/auth/mfa/totp', { quiet: true }).then(setData, (e: unknown) => setError(errorText(t, e)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <AuthCard title={t.auth.enrolTitle} sub={t.auth.enrolSub} footer={<button type="button" className={linkClass} onClick={() => void signOut()}>{t.auth.backToSignIn}</button>}>
      {error && <Alert>{error}</Alert>}
      {data && (
        <div className="flex flex-col gap-4">
          <ol className="list-decimal space-y-1 ps-5 text-sm text-fg-2"><li>{t.auth.enrolStep1}</li><li>{t.auth.enrolStep2}</li><li>{t.auth.enrolStep3}</li></ol>
          <div className="flex justify-center"><QrCode text={data.otpauthUri} label={t.auth.enrolTitle} /></div>
          <div className="flex items-center justify-center gap-2 text-xs text-fg-2">
            <span>{t.auth.enrolManual}</span>
            <code dir="ltr" className="rounded bg-surface-2 px-1.5 py-0.5 font-mono text-fg">{data.secret.replace(/(.{4})/g, '$1 ').trim()}</code>
            <Button variant="ghost" size="icon-xs" aria-label={t.common.copy} onClick={() => { void navigator.clipboard.writeText(data.secret); setCopied(true); }}><Copy className="size-3.5" /></Button>
            {copied && <span className="text-success">{t.common.copied}</span>}
          </div>
          <CodeForm submit={confirmEnrolment} label={t.auth.enrolConfirm} />
        </div>
      )}
    </AuthCard>
  );
}

/* One-time setup link: choose the password (at least 15 characters), then sign in */
export function SetupPage({ token }: { token: string | null }) {
  const { t } = useT();
  const [password, setPassword] = useState('');
  const [again, setAgain] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!token || !/^[A-Za-z0-9_-]{43}$/.test(token)) return <AuthCard title={t.auth.setupTitle}><Alert>{t.errors['invalid-or-expired-token']}</Alert></AuthCard>;
  if (done) {
    return (
      <AuthCard title={t.auth.setupDoneTitle}>
        <div className="flex flex-col gap-4"><Alert tone="success">{t.auth.setupDone}</Alert>
          <Button variant="primary" size="lg" className="h-11" onClick={() => navigate('/sign-in', undefined, { replace: true })}>{t.auth.signIn}</Button></div>
      </AuthCard>
    );
  }
  const mismatch = again.length > 0 && again !== password;
  return (
    <AuthCard title={t.auth.setupTitle} sub={t.auth.setupSub}>
      <form className="flex flex-col gap-4" onSubmit={async (e) => {
        e.preventDefault(); setBusy(true); setError(null);
        try { await api('POST', '/console/auth/setup', { body: { token, password }, quiet: true }); setDone(true); } catch (err) { setError(errorText(t, err)); } finally { setBusy(false); }
      }}>
        <TextField large label={t.auth.newPassword} type="password" value={password} onChange={setPassword} autoComplete="new-password" hint={t.auth.passwordHint} required autoFocus />
        <TextField large label={t.auth.repeatPassword} type="password" value={again} onChange={setAgain} autoComplete="new-password" error={mismatch ? t.auth.mismatch : undefined} required />
        {error && <Alert>{error}</Alert>}
        <Button variant="primary" type="submit" size="lg" className="h-11" disabled={busy || password.length < 15 || password !== again}>{busy ? t.common.saving : t.auth.setupSave}</Button>
        <p className="flex items-center gap-1.5 text-xs text-fg-2"><ShieldCheck className="size-3.5" />{t.auth.setupNext}</p>
      </form>
    </AuthCard>
  );
}
