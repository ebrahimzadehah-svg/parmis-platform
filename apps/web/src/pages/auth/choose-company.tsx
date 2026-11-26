import { useState } from 'react';
import { Building2, ChevronRight } from 'lucide-react';
import { Button } from '@pax/ui';
import { useT } from '@/lib/i18n';
import { navigate } from '@/lib/router';
import { useSession } from '@/lib/session';
import { Alert, errorText } from '@/lib/ui';
import { ApiError } from '@/lib/api';
import { AuthLayout, LinkButton } from './layout';

export function ChooseCompanyPage() {
  const { t } = useT();
  const { state, switchCompany, signOut } = useSession();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<{ text: string; mfa: boolean } | null>(null);
  if (state.kind !== 'choose-company') return null;
  const initial = state.error ? { text: (t.errors as Record<string, string>)[state.error] ?? t.errors.generic, mfa: state.error === 'mfa-enrolment-required' } : null;
  const shown = error ?? initial;
  return (
    <AuthLayout title={t.auth.chooseCompany} sub={state.companies.length > 1 ? t.auth.chooseCompanySub : undefined}
      footer={<div className="flex justify-center gap-4"><LinkButton onClick={() => navigate('/account')}>{t.nav.account}</LinkButton><LinkButton onClick={() => void signOut()}>{t.auth.signOut}</LinkButton></div>}>
      <div className="flex flex-col gap-2">
        {shown && <Alert>{shown.text}{shown.mfa && <div className="mt-2"><Button variant="primary" size="sm" onClick={() => navigate('/account', { tab: 'security' })}>{t.home.setupMfa}</Button></div>}</Alert>}
        {state.companies.length === 0 && <Alert tone="info">{t.auth.noCompanies}</Alert>}
        {state.companies.map((c) => (
          <button key={c.tenantId} type="button" disabled={busy !== null}
            className="flex h-12 items-center gap-3 rounded-md border border-line bg-surface px-3 text-start text-sm font-medium outline-none hover:border-line-strong hover:bg-surface-2 focus-visible:outline-2 focus-visible:outline-focus disabled:opacity-60"
            onClick={async () => {
              setBusy(c.tenantId); setError(null);
              try { await switchCompany(c.tenantId); navigate('/', undefined, { replace: true }); }
              catch (e) { setError({ text: errorText(t, e), mfa: e instanceof ApiError && e.code === 'mfa-enrolment-required' }); }
              finally { setBusy(null); }
            }}>
            <Building2 className="size-4 text-fg-2" />
            <span className="min-w-0 flex-1 truncate">{c.name}</span>
            <ChevronRight className="size-4 text-fg-2 flip-rtl" />
          </button>
        ))}
      </div>
    </AuthLayout>
  );
}
