import { useState } from 'react';
import { Button } from '@pax/ui';
import { api, ApiError } from '@/lib/api';
import { useT } from '@/lib/i18n';
import { navigate } from '@/lib/router';
import { Alert, TextField, errorText } from '@/lib/ui';
import { AuthLayout, LinkButton } from './layout';

export function ForgotPasswordPage() {
  const { t } = useT();
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <AuthLayout title={t.auth.forgotTitle} sub={t.auth.forgotSub} footer={<LinkButton onClick={() => navigate('/sign-in')}>{t.auth.backToSignIn}</LinkButton>}>
      {sent ? <Alert tone="success">{t.auth.linkSent}</Alert> : (
        <form className="flex flex-col gap-4" onSubmit={async (e) => {
          e.preventDefault(); setBusy(true); setError(null);
          try { await api('POST', '/identity/password-resets', { body: { email }, quiet: true }); setSent(true); } catch (err) { setError(errorText(t, err)); } finally { setBusy(false); }
        }}>
          <TextField large label={t.common.email} type="email" autoComplete="username" value={email} onChange={setEmail} required dir="ltr" autoFocus inputMode="email" />
          {error && <Alert>{error}</Alert>}
          <Button variant="primary" type="submit" size="lg" className="h-12 rounded-lg text-[15px]" disabled={busy}>{t.auth.sendLink}</Button>
        </form>
      )}
    </AuthLayout>
  );
}

/* Opened from the e-mail: #/reset-password?token=... (the token never leaves the browser except in the POST body) */
export function ResetPasswordPage({ token }: { token: string | null }) {
  const { t } = useT();
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [needCode, setNeedCode] = useState(false);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  if (!token) return <AuthLayout title={t.auth.resetTitle}><Alert>{t.auth.missingToken}</Alert></AuthLayout>;
  if (done) return <AuthLayout title={t.auth.resetTitle}><div className="flex flex-col gap-4"><Alert tone="success">{t.auth.resetDone}</Alert><Button variant="primary" onClick={() => navigate('/sign-in')}>{t.auth.signIn}</Button></div></AuthLayout>;
  const mismatch = pw2.length > 0 && pw !== pw2;
  return (
    <AuthLayout title={t.auth.resetTitle} sub={t.auth.resetSub}>
      <form className="flex flex-col gap-4" onSubmit={async (e) => {
        e.preventDefault(); setBusy(true); setError(null);
        const c = code.trim();
        const factor = !needCode || !c ? {} : /^\d{6}$/.test(c) ? { code: c } : { recoveryCode: c };
        try { await api('POST', '/identity/password-resets/redeem', { body: { token, newPassword: pw, ...factor }, quiet: true }); setDone(true); history.replaceState(null, '', '#/reset-password'); }
        catch (err) {
          if (err instanceof ApiError && (err.code === 'mfa-required' || err.code === 'invalid-code')) setNeedCode(true);
          setError(err instanceof ApiError && err.code === 'mfa-required' ? t.auth.resetNeedsCode : errorText(t, err));
        } finally { setBusy(false); }
      }}>
        <TextField large label={t.auth.newPassword} type="password" autoComplete="new-password" value={pw} onChange={setPw} required hint={t.policy.hint} autoFocus />
        <TextField large label={t.auth.confirmPassword} type="password" autoComplete="new-password" value={pw2} onChange={setPw2} required error={mismatch ? t.auth.mismatch : undefined} />
        {needCode && <TextField large label={`${t.auth.codeLabel} / ${t.auth.recoveryLabel}`} value={code} onChange={setCode} autoComplete="one-time-code" dir="ltr" />}
        {error && <Alert>{error}</Alert>}
        <Button variant="primary" type="submit" size="lg" className="h-12 rounded-lg text-[15px]" disabled={busy || !pw || pw !== pw2}>{t.auth.setPassword}</Button>
      </form>
    </AuthLayout>
  );
}
