import { useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { Button } from '@pax/ui';
import { useT } from '@/lib/i18n';
import { navigate } from '@/lib/router';
import { useSession } from '@/lib/session';
import { Alert, TextField, errorText } from '@/lib/ui';
import { AuthLayout } from './layout';

export function SignInPage({ notice }: { notice?: string }) {
  const { t, lang } = useT();
  const { signIn } = useSession();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <AuthLayout title={t.auth.signInTitle} sub={t.auth.signInSub}
      footer={<span className="text-fg-2">{t.auth.newToPax} <a href={`/${lang}/demo/`} className="font-medium text-accent-text hover:underline">{t.auth.requestDemo}</a></span>}>
      <form className="flex flex-col gap-5" onSubmit={async (e) => {
        e.preventDefault(); setBusy(true); setError(null);
        try { await signIn(email, password); navigate('/', undefined, { replace: true }); } catch (err) { setError(errorText(t, err)); setPassword(''); } finally { setBusy(false); }
      }}>
        {notice && <Alert tone="info">{notice}</Alert>}
        <TextField large label={t.common.email} type="email" autoComplete="username" value={email} onChange={setEmail} required dir="ltr" autoFocus inputMode="email" placeholder={t.auth.emailPlaceholder} />
        <TextField large label={t.auth.password} type="password" autoComplete="current-password" value={password} onChange={setPassword} required
          labelEnd={<a href="#/forgot-password" className="text-sm font-medium text-accent-text hover:underline">{t.auth.forgot}</a>} />
        {error && <Alert>{error}</Alert>}
        <Button variant="primary" type="submit" size="lg" disabled={busy} className="mt-1 h-12 rounded-lg text-[15px]">
          {busy ? t.auth.signingIn : <>{t.auth.signIn}<ArrowRight className="size-4 flip-rtl" /></>}
        </Button>
      </form>
    </AuthLayout>
  );
}
