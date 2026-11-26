import { useState } from 'react';
import { Button } from '@pax/ui';
import { api, ApiError } from '@/lib/api';
import { fill, useT } from '@/lib/i18n';
import { navigate } from '@/lib/router';
import { useSession } from '@/lib/session';
import { Alert, TextField, errorText } from '@/lib/ui';
import { AuthLayout, LinkButton } from './layout';

export const PENDING_INVITE = 'pax.web.pendingInvite';

/* #/accept-invitation?token=... (IDENTITY_MODEL 3-6). New people choose a name and password; someone who already has an
   account accepts while signed in as that account (the server checks the e-mail address matches). */
export function AcceptInvitationPage({ token }: { token: string | null }) {
  const { t } = useT();
  const { state, refresh, signOut } = useSession();
  const [name, setName] = useState('');
  const [pw, setPw] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  if (!token) return <AuthLayout title={t.auth.inviteTitle}><Alert>{t.auth.missingToken}</Alert></AuthLayout>;
  const signedIn = state.kind === 'ready' || state.kind === 'choose-company';
  const accept = async (body: Record<string, string>) => {
    setBusy(true); setError(null);
    try {
      await api('POST', '/identity/invitations/accept', { body: { token, ...body }, quiet: true });
      sessionStorage.removeItem(PENDING_INVITE);
      history.replaceState(null, '', '#/accept-invitation');
      setDone(true);
      if (signedIn) await refresh();
    } catch (e) {
      setError(e instanceof ApiError && e.code === 'invalid-credentials' ? t.auth.inviteOtherAccount : errorText(t, e));
    } finally { setBusy(false); }
  };
  if (done) {
    return (
      <AuthLayout title={t.auth.inviteTitle}>
        <div className="flex flex-col gap-4">
          <Alert tone="success">{t.auth.inviteDone} {!signedIn && t.auth.inviteSignInNow}</Alert>
          <Button variant="primary" onClick={() => navigate(signedIn ? '/' : '/sign-in')}>{signedIn ? t.common.open : t.auth.signIn}</Button>
        </div>
      </AuthLayout>
    );
  }
  if (signedIn) {
    return (
      <AuthLayout title={t.auth.inviteTitle} footer={<LinkButton onClick={() => void signOut()}>{t.auth.signOut}</LinkButton>}>
        <div className="flex flex-col gap-4">
          {error && <Alert>{error}</Alert>}
          <Button variant="primary" size="lg" disabled={busy} onClick={() => void accept({})}>{fill(t.auth.inviteAcceptAs, { email: state.user.email })}</Button>
        </div>
      </AuthLayout>
    );
  }
  return (
    <AuthLayout title={t.auth.inviteTitle} sub={t.auth.inviteSub}
      footer={<LinkButton onClick={() => { sessionStorage.setItem(PENDING_INVITE, token); navigate('/sign-in'); }}>{t.auth.inviteHaveAccount}</LinkButton>}>
      <form className="flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); void accept({ displayName: name.trim(), password: pw }); }}>
        <TextField large label={t.auth.displayName} value={name} onChange={setName} autoComplete="name" required autoFocus maxLength={200} />
        <TextField large label={t.auth.password} type="password" autoComplete="new-password" value={pw} onChange={setPw} required hint={t.policy.hint} />
        {error && <Alert>{error}</Alert>}
        <Button variant="primary" type="submit" size="lg" className="h-12 rounded-lg text-[15px]" disabled={busy || !name.trim() || !pw}>{t.auth.accept}</Button>
      </form>
    </AuthLayout>
  );
}
