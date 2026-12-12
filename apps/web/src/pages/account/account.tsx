import { useMemo, useState, type ReactNode } from 'react';
import { encode } from 'uqr';
import { ArrowLeft, Copy, KeyRound, LogOut, Monitor, ShieldCheck, ShieldOff } from 'lucide-react';
import { Badge, Button, Panel, Tabs, TabsContent, TabsList, TabsTrigger } from '@pax/ui';
import { api } from '@/lib/api';
import { invalidate, useResource } from '@/lib/data';
import { fill, useT } from '@/lib/i18n';
import { navigate, useRoute } from '@/lib/router';
import { useSession } from '@/lib/session';
import type { SessionRow, User } from '@/lib/types';
import { Alert, ConfirmDialog, FormDialog, TextField, errorText, useStepUp, useToast } from '@/lib/ui';
import { Shell } from '@/shell/shell';
import { Loaded, PageHeader } from '../common';

/* My account (IDENTITY_MODEL): profile, two-step sign-in (TOTP, recovery codes), password, sessions. Reachable before a
   company is chosen too, so a user whose company requires two-step sign-in can turn it on first. */
export function AccountPage() {
  const { t } = useT();
  const { state } = useSession();
  const route = useRoute();
  const tab = route.query.get('tab') ?? 'security';
  if (state.kind !== 'ready' && state.kind !== 'choose-company') return null;
  const body = (
    <>
      <PageHeader title={t.account.title}><Button variant="secondary" onClick={() => navigate('/account/access')}>{t.access.mine}</Button></PageHeader>
      <Tabs value={tab} onValueChange={(v) => navigate('/account', { tab: v }, { replace: true })}>
        <TabsList><TabsTrigger value="security">{t.account.security}</TabsTrigger><TabsTrigger value="sessions">{t.account.sessions}</TabsTrigger><TabsTrigger value="profile">{t.account.profile}</TabsTrigger></TabsList>
        <TabsContent value="security" className="pt-4"><Security user={state.user} /></TabsContent>
        <TabsContent value="sessions" className="pt-4"><Sessions /></TabsContent>
        <TabsContent value="profile" className="pt-4"><ProfileTab user={state.user} /></TabsContent>
      </Tabs>
    </>
  );
  if (state.kind === 'ready') return <Shell crumbs={[{ label: t.nav.account }]}>{body}</Shell>;
  return (
    <div className="min-h-full bg-canvas"><div className="mx-auto max-w-3xl px-4 py-6">
      <Button variant="ghost" size="sm" onClick={() => navigate('/choose-company')}><ArrowLeft className="size-4 flip-rtl" />{t.auth.chooseCompany}</Button>
      {body}
    </div></div>
  );
}

function ProfileTab({ user }: { user: User }) {
  const { t } = useT();
  return (
    <Panel>
      <dl className="grid grid-cols-[minmax(110px,auto)_1fr] gap-x-4 gap-y-2 text-sm">
        <dt className="text-fg-2">{t.common.name}</dt><dd>{user.displayName}</dd>
        <dt className="text-fg-2">{t.common.email}</dt><dd className="flex items-center gap-2"><span dir="ltr">{user.email}</span><Badge tone={user.emailVerified ? 'success' : 'warning'}>{user.emailVerified ? t.account.emailVerified : t.account.emailUnverified}</Badge></dd>
      </dl>
    </Panel>
  );
}

function Security({ user }: { user: User }) {
  const { t } = useT();
  const { refresh } = useSession();
  const stepUp = useStepUp();
  const toast = useToast();
  const [enrol, setEnrol] = useState<{ otpauthUri: string; secret: string } | null>(null);
  const [codes, setCodes] = useState<string[] | null>(null);
  const [changing, setChanging] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /* the session is refreshed only after the codes were stored: a refresh may enter the company and leave this view */
  const on = user.mfaEnabled || codes !== null;
  return (
    <div className="flex max-w-2xl flex-col gap-4">
      <Panel title={t.account.mfaTitle} icon={on ? <ShieldCheck /> : <ShieldOff />} actions={<Badge tone={on ? 'success' : 'warning'}>{on ? t.status.active : t.status.inactive}</Badge>}>
        <div className="flex flex-col gap-3">
          <p className="text-sm text-fg-2">{on ? t.account.mfaOn : t.account.mfaOff}</p>
          {error && <Alert>{error}</Alert>}
          {codes ? <RecoveryCodes codes={codes} onDone={() => { setCodes(null); void refresh(); }} />
            : enrol ? <Enrol data={enrol} onCancel={() => setEnrol(null)} onConfirmed={(c) => { setEnrol(null); setCodes(c); }} />
              : <div><Button variant={user.mfaEnabled ? 'secondary' : 'primary'} onClick={async () => {
                setError(null);
                try { setEnrol(await stepUp(() => api<{ otpauthUri: string; secret: string }>('POST', '/identity/mfa/totp'))); }
                catch (e) { setError(errorText(t, e) || null); }
              }}>{user.mfaEnabled ? t.account.mfaReplace : t.account.mfaStart}</Button></div>}
        </div>
      </Panel>
      <Panel title={t.account.passwordTitle} icon={<KeyRound />}>
        <Button variant="secondary" onClick={() => setChanging(true)}>{t.account.changePassword}</Button>
      </Panel>
      {changing && <ChangePassword onClose={() => setChanging(false)} onDone={() => { toast(t.account.passwordChanged); invalidate('sessions'); }} stepUp={stepUp} />}
    </div>
  );
}

function QrCode({ text, label }: { text: string; label: string }) {
  const qr = useMemo(() => encode(text, { ecc: 'M', border: 2 }), [text]);
  const n = qr.size;
  const path = useMemo(() => {
    let d = '';
    qr.data.forEach((row, y) => row.forEach((on, x) => { if (on) d += `M${x} ${y}h1v1h-1z`; }));
    return d;
  }, [qr]);
  /* always dark on white, whatever the theme: scanners need the contrast */
  return <svg role="img" aria-label={label} viewBox={`0 0 ${n} ${n}`} className="size-48 rounded-md bg-white" shapeRendering="crispEdges"><rect width={n} height={n} fill="#fff" /><path d={path} fill="#000" /></svg>;
}

function Enrol({ data, onCancel, onConfirmed }: { data: { otpauthUri: string; secret: string }; onCancel: () => void; onConfirmed: (codes: string[]) => void }) {
  const { t } = useT();
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const grouped = data.secret.replace(/(.{4})/g, '$1 ').trim();
  return (
    <form className="flex flex-col gap-3 rounded-md border border-line p-3" onSubmit={async (e) => {
      e.preventDefault(); setBusy(true); setError(null);
      try { const r = await api<{ recoveryCodes: string[] }>('POST', '/identity/mfa/totp/confirm', { body: { code } }); onConfirmed(r.recoveryCodes); }
      catch (err) { setError(errorText(t, err)); setCode(''); } finally { setBusy(false); }
    }}>
      <p className="text-sm">{t.account.mfaScan}</p>
      <div className="flex flex-wrap items-start gap-4">
        <QrCode text={data.otpauthUri} label={t.account.mfaTitle} />
        <div className="flex min-w-0 flex-1 flex-col gap-3">
          <div><div className="text-xs text-fg-2">{t.account.mfaSecret}</div><code dir="ltr" className="mt-1 block break-all rounded-md bg-surface-2 px-2 py-1.5 font-mono text-sm">{grouped}</code></div>
          <TextField label={t.auth.codeLabel} value={code} onChange={(v) => setCode(v.replace(/\D/g, '').slice(0, 6))} inputMode="numeric" autoComplete="one-time-code" dir="ltr" autoFocus />
        </div>
      </div>
      {error && <Alert>{error}</Alert>}
      <div className="flex gap-2"><Button variant="primary" type="submit" disabled={busy || code.length !== 6}>{t.account.mfaConfirm}</Button><Button type="button" variant="ghost" onClick={onCancel}>{t.common.cancel}</Button></div>
    </form>
  );
}

function RecoveryCodes({ codes, onDone }: { codes: string[]; onDone: () => void }) {
  const { t } = useT();
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex flex-col gap-3 rounded-md border border-line p-3">
      <div className="text-sm font-semibold">{t.account.recoveryTitle}</div>
      <p className="text-sm text-fg-2">{t.account.recoverySub}</p>
      <ul dir="ltr" className="grid grid-cols-2 gap-1 font-mono text-sm">{codes.map((c) => <li key={c} className="rounded-sm bg-surface-2 px-2 py-1">{c}</li>)}</ul>
      <div className="flex gap-2">
        <Button variant="secondary" onClick={() => { void navigator.clipboard?.writeText(codes.join('\n')).then(() => setCopied(true)); }}><Copy className="size-4" />{copied ? t.common.copied : t.common.copy}</Button>
        <Button variant="primary" onClick={onDone}>{t.account.recoveryDone}</Button>
      </div>
    </div>
  );
}

function ChangePassword({ onClose, onDone, stepUp }: { onClose: () => void; onDone: () => void; stepUp: <T>(fn: () => Promise<T>) => Promise<T> }) {
  const { t } = useT();
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  return (
    <FormDialog open onOpenChange={(o) => { if (!o) onClose(); }} title={t.account.changePassword} submitLabel={t.common.save} canSubmit={Boolean(pw) && pw === pw2}
      onSubmit={async () => { await stepUp(() => api('PUT', '/identity/password', { body: { newPassword: pw } })); onDone(); }}>
      <TextField label={t.auth.newPassword} type="password" autoComplete="new-password" value={pw} onChange={setPw} required hint={t.policy.hint} autoFocus />
      <TextField label={t.auth.confirmPassword} type="password" autoComplete="new-password" value={pw2} onChange={setPw2} required error={pw2 && pw !== pw2 ? t.auth.mismatch : undefined} />
    </FormDialog>
  );
}

function Sessions() {
  const { t, fmt } = useT();
  const toast = useToast();
  const r = useResource((signal) => api<{ items: SessionRow[] }>('GET', '/identity/sessions', { signal }), [], ['sessions']);
  const [revoking, setRevoking] = useState<SessionRow | null>(null);
  return (
    <Panel title={t.account.sessions} meta={t.account.sessionsSub} flush>
      <Loaded r={r}>{(d) => (
        <ul className="divide-y divide-line">{d.items.map((s) => (
          <li key={s.id} className="flex items-center gap-3 px-3 py-2.5 text-sm">
            <Monitor className="size-4 shrink-0 text-fg-2" />
            <div className="min-w-0 flex-1">
              <div className="truncate font-medium" dir="ltr">{describeAgent(s.userAgent)}</div>
              <div className="text-xs text-fg-2">{fill(t.account.lastSeen, { when: fmt.ago(s.lastSeenAt) })}{fmt.sep}{fill(t.account.signedInAt, { when: fmt.date(s.createdAt) })}{fmt.sep}{s.aal >= 2 ? t.account.aal2 : t.account.aal1}</div>
            </div>
            {s.current ? <Badge tone="accent">{t.account.thisDevice}</Badge>
              : <Button size="icon-sm" variant="ghost" aria-label={t.account.revokeSession} onClick={() => setRevoking(s)}><LogOut className="size-4" /></Button>}
          </li>))}</ul>
      )}</Loaded>
      <ConfirmDialog open={revoking !== null} onOpenChange={(o) => { if (!o) setRevoking(null); }} title={t.account.revokeSession} confirmLabel={t.account.revokeSession} danger
        onConfirm={async () => { await api('DELETE', `/identity/sessions/${revoking!.id}`); invalidate('sessions'); toast(t.common.saved); }} />
    </Panel>
  );
}

/* A short, readable device label from the user agent (no fingerprinting, display only) */
export function describeAgent(ua: string | null): ReactNode {
  if (!ua) return '—';
  const browser = /Edg\//.test(ua) ? 'Edge' : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : 'Browser';
  const os = /iPhone|iPad/.test(ua) ? 'iOS' : /Android/.test(ua) ? 'Android' : /Mac OS X/.test(ua) ? 'macOS' : /Windows/.test(ua) ? 'Windows' : /Linux/.test(ua) ? 'Linux' : '';
  return os ? `${browser} · ${os}` : browser;
}
