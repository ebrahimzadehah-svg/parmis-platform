import { useState } from 'react';
import { Button } from '@pax/ui';
import { useT } from '@/lib/i18n';
import { useSession } from '@/lib/session';
import { Alert, TextField, errorText } from '@/lib/ui';
import { AuthLayout, LinkButton } from './layout';

/* Second factor after the password (IDENTITY_MODEL 3-3): TOTP code or a one-time recovery code */
export function MfaPage() {
  const { t } = useT();
  const { completeMfa, signOut } = useSession();
  const [recovery, setRecovery] = useState(false);
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ok = recovery ? value.trim().length >= 10 : /^\d{6}$/.test(value);
  return (
    <AuthLayout title={t.auth.mfaTitle} sub={recovery ? undefined : t.auth.mfaSub}
      footer={<LinkButton onClick={() => void signOut()}>{t.auth.backToSignIn}</LinkButton>}>
      <form className="flex flex-col gap-4" onSubmit={async (e) => {
        e.preventDefault(); setBusy(true); setError(null);
        try { await completeMfa(recovery ? { recoveryCode: value.trim() } : { code: value }); } catch (err) { setError(errorText(t, err)); setValue(''); } finally { setBusy(false); }
      }}>
        {recovery
          ? <TextField large key="r" label={t.auth.recoveryLabel} value={value} onChange={setValue} autoComplete="off" dir="ltr" autoFocus maxLength={20} />
          : <TextField large key="c" label={t.auth.codeLabel} value={value} onChange={(v) => setValue(v.replace(/\D/g, '').slice(0, 6))} inputMode="numeric" autoComplete="one-time-code" dir="ltr" autoFocus />}
        {error && <Alert>{error}</Alert>}
        <Button variant="primary" type="submit" size="lg" className="h-12 rounded-lg text-[15px]" disabled={busy || !ok}>{busy ? t.common.loading : t.auth.verify}</Button>
        <div className="flex justify-center"><LinkButton onClick={() => { setRecovery(!recovery); setValue(''); setError(null); }}>{recovery ? t.auth.useApp : t.auth.useRecovery}</LinkButton></div>
      </form>
    </AuthLayout>
  );
}
