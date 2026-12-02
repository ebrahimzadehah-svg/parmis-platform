/* Console root: preferences, staff session and routing (hash router; the setup token stays in the hash) */
import { IndustriesPage } from '@/pages/industries';
import { DirectionProvider } from '@radix-ui/react-direction';
import { Button, TooltipProvider } from '@pax/ui';
import { useT } from '@/lib/i18n';
import { PrefsProvider, usePrefs } from '@/lib/prefs';
import { navigate, PUBLIC_PATHS, useRoute } from '@/lib/router';
import { SessionProvider, useSession } from '@/lib/session';
import { Alert, ToastProvider } from '@/lib/ui';
import { ActivityPage } from '@/pages/activity';
import { EnrolPage, MfaPage, SetupPage, SignInPage } from '@/pages/auth';
import { CataloguePage, ItemPage } from '@/pages/catalogue';
import { Loading } from '@/pages/common';
import { CompaniesPage, NewCompanyPage } from '@/pages/companies';
import { CompanyPage } from '@/pages/company';
import { FlagsPage } from '@/pages/flags';
import { OverviewPage } from '@/pages/overview';
import { StaffPage } from '@/pages/staff';
import { SystemPage } from '@/pages/system';
import { ReadinessPage } from '@/pages/readiness';
import { VizLabPage } from '@/pages/viz-lab';
import { StandardsPage } from '@/pages/standards';
import { LibraryItemPage, LibraryPage } from '@/pages/library';
import { Shell } from '@/shell';

function NotFound() {
  const { t } = useT();
  return <Shell crumbs={[]}><div className="py-8"><Alert>{t.errors['not-found']}</Alert><Button className="mt-3" onClick={() => navigate('/')}>{t.nav.overview}</Button></div></Shell>;
}

function Router() {
  const { t } = useT();
  const { state } = useSession();
  const route = useRoute();
  const [first, second, third] = route.segments;
  if (route.path === '/setup') return <SetupPage token={route.query.get('token')} />;
  if (state.kind === 'loading') return <div className="flex h-full items-center justify-center"><Loading /></div>;
  if (state.kind === 'anonymous') return <SignInPage notice={state.expired ? t.auth.sessionExpired : undefined} />;
  if (state.kind === 'enrol') return <EnrolPage />;
  if (state.kind === 'mfa') return <MfaPage />;
  if (PUBLIC_PATHS.has(route.path)) { navigate('/', undefined, { replace: true }); return null; }
  switch (first) {
    case undefined: return <OverviewPage />;
    case 'companies': return second === 'new' ? <NewCompanyPage /> : second ? <CompanyPage key={second} id={second} /> : <CompaniesPage />;
    case 'catalogue': return second === 'items' && third ? <ItemPage code={third} /> : <CataloguePage />;
    case 'flags': return <FlagsPage />;
    case 'industries': return <IndustriesPage />;
    case 'system': return <SystemPage />;
    case 'readiness': return <ReadinessPage />;
    case 'viz-lab': return <VizLabPage />;
    case 'standards': return <StandardsPage />;
    case 'library': return second ? <LibraryItemPage key={second} itemKey={second} /> : <LibraryPage />;
    case 'activity': return <ActivityPage />;
    case 'staff': return state.staff.role === 'owner' ? <StaffPage /> : <NotFound />;
    default: return <NotFound />;
  }
}

function Root() {
  const { dir, lang } = usePrefs();
  return (
    <DirectionProvider dir={dir}>
      <TooltipProvider delayDuration={300} skipDelayDuration={100}>
        <ToastProvider>
          <SessionProvider>
            <div key={lang} className="h-full"><Router /></div>
          </SessionProvider>
        </ToastProvider>
      </TooltipProvider>
    </DirectionProvider>
  );
}

export function App() {
  return <PrefsProvider><Root /></PrefsProvider>;
}
