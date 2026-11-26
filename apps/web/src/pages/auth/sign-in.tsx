import { useState } from 'react';
import { Button } from '@pax/ui';
import { useT } from '@/lib/i18n';
import { navigate } from '@/lib/router';
import { useSession } from '@/lib/session';
import { Alert, TextField, errorText } from '@/lib/ui';
import { AuthLayout, LinkButton } from './layout';

export function SignInPage({ notice }: { notice?: string }) {
  const { t } = useT();
  const { signIn } = useSession();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <AuthLayout title={t.auth.signInTitle} sub={t.auth.signInSub}>
      <form className="flex flex-col gap-4" onSubmit={async (e) => {
        e.preventDefault(); setBusy(true); setError(null);
        try { await signIn(email, password); navigate('/', undefined, { replace: true }); } catch (err) { setError(errorText(t, err)); setPassword(''); } finally { setBusy(false); }
      }}>
        {notice && <Alert tone="success">{notice}</Alert>}
        <TextField label={t.common.email} type="email" autoComplete="username" value={email} onChange={setEmail} required dir="ltr" autoFocus inputMode="email" />
        <TextField label={t.auth.password} type="password" autoComplete="current-password" value={password} onChange={setPassword} required />
        {error && <Alert>{error}</Alert>}
        <Button type="submit" size="lg" disabled={busy || !email || !password}>{busy ? t.auth.signingIn : t.auth.signIn}</Button>
        <div className="flex justify-center"><LinkButton onClick={() => navigate('/forgot-password')}>{t.auth.forgot}</LinkButton></div>
      </form>
    </AuthLayout>
  );
}
