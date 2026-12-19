/* Root: preferences, session and routing. Before a company is chosen only the account and sign-in screens exist; inside
   a company the shell pages are shown according to the route. */
import { Suspense, lazy, useEffect } from 'react';
import { DirectionProvider } from '@radix-ui/react-direction';
import { TooltipProvider } from '@pax/ui';
import { PrefsProvider, usePrefs } from '@/lib/prefs';
import { navigate, PUBLIC_PATHS, useRoute } from '@/lib/router';
import { api } from '@/lib/api';
import { SessionProvider, useSession } from '@/lib/session';
import { StepUpProvider, ToastProvider } from '@/lib/ui';
import { useT } from '@/lib/i18n';
import { CountsProvider } from '@/shell/counts';
import { AccountPage } from '@/pages/account/account';
import { ChooseCompanyPage } from '@/pages/auth/choose-company';
import { AcceptInvitationPage, PENDING_INVITE } from '@/pages/auth/invitation';
import { MfaPage } from '@/pages/auth/mfa';
import { ForgotPasswordPage, ResetPasswordPage } from '@/pages/auth/password-reset';
import { SignInPage } from '@/pages/auth/sign-in';
import { Loading } from '@/pages/common';
import { CompanyProfilePage } from '@/pages/company/profile';
import { ProfilesPage } from '@/pages/company/profiles';
import { MembersPage } from '@/pages/company/members';
import { MyTasksPage } from '@/pages/workflow/procedure';
import { LeavePage } from '@/pages/staff/leave';
import { EmployeesPage } from '@/pages/staff/employees';
import { PersonnelPage } from '@/pages/staff/personnel';
import { OrganizationPage } from '@/pages/staff/organization';
import { HrHomePage } from './pages/hr/home';
import { AttendancePage } from '@/pages/hr/attendance';
import { PayrollPage } from '@/pages/hr/payroll';
import { PettyCashPage } from '@/pages/finance/petty-cash';
import { SafetyOverviewPage } from '@/pages/hse/overview';
import { MemberAccessPage, MyAccessPage } from '@/pages/company/access';
import { ProjectsPage } from '@/pages/company/projects';
import { RolesPage } from '@/pages/company/roles';
import { StructurePage } from '@/pages/company/structure';
import { HomePage } from '@/pages/home';
import { ModulePage, ModulesPage } from '@/pages/module';
import { ProjectPage } from '@/pages/project';
import { NotificationsPage } from '@/pages/notifications';
import { InboxPage } from '@/pages/workflow/inbox';
import { RequestPage } from '@/pages/workflow/request';
import { FormsPage } from '@/pages/forms/register';
import { FormEditPage, FormNewPage } from '@/pages/forms/editor';
import { FormPage } from '@/pages/forms/detail';
import { ActionsPage } from '@/pages/forms/actions';
import { CorrespondencePage } from '@/pages/forms/correspondence';
import { BuilderListPage, BuilderPage } from '@/pages/forms/builder';
import { LessonPage, LessonsPage } from '@/pages/hse/lessons';
import { ValidationPage } from '@/pages/hse/validation';
import { CalendarsPage } from '@/pages/company/calendars';
import { FinancePage, VoucherPage } from '@/pages/finance/finance';
import { NcrPage } from '@/pages/quality/quality';
import { AuditPage, ChecklistPage, QualityHomePage, TemplateEditorPage } from '@/pages/quality/records';
import { EngineeringPage } from './pages/engineering/engineering';
import { ContractPage, ContractsPage } from './pages/contracts/contracts';
import { ClaimPage } from './pages/contracts/claim';
import { ClientReportsPage } from './pages/site/client-reports';
import { CorrespondencePage as LettersPage, LetterPage } from './pages/correspondence/letters';
import { CorrespondenceSettingsPage } from './pages/correspondence/settings';
/* the composer carries the word processor: loaded only when a letter is written */
const ComposerPage = lazy(() => import('./pages/correspondence/composer').then((m) => ({ default: m.ComposerPage })));
import { InventoryDocumentPage, InventoryPage, StockCardPage, WarehousePage } from './pages/inventory/inventory';
import { InventoryUnitPage } from './pages/inventory/units';
import { CablesPage } from './pages/work-fronts/cables';
import { PipingPage } from './pages/work-fronts/piping';
import { SteelPage } from './pages/work-fronts/steel';
import { OrderPage, ProcurementPage, RequisitionPage } from './pages/procurement/procurement';
import { EquipmentPage, MachinePage } from './pages/equipment/equipment';
import { WorkPackagePage } from './pages/work-fronts/work-fronts';
import { EngDocumentPage } from './pages/engineering/document';
import { EngTransmittalPage } from './pages/engineering/transmittal';
import { IncomingPage, PackagePage } from './pages/engineering/vendor';
import { QueryPage } from './pages/engineering/queries';
import { ComparePage } from './pages/engineering/compare';
import { HandoverBookPage } from './pages/engineering/handover';
import { EngReviewListPage, EngReviewPage } from './pages/engineering/review';
import { MyCopiesPage } from './pages/engineering/distribution';
import { CheckPage } from './pages/engineering/check';
import { MarkupPage } from './pages/engineering/markup';
import { LibraryPage } from '@/pages/library/library';
import { RoutesPage } from '@/pages/workflow/routes';
import { DayPrintPage, ReportPage as DailyReportPage } from '@/pages/site/report';
import { ObservationPage } from '@/pages/hse/record';
import { IncidentPage } from '@/pages/hse/case';
import { OperationsPage, UnitPage } from '@/pages/operations/units';
import { PortfolioPage, PortfoliosPage } from '@/pages/operations/portfolios';
import { Shell } from '@/shell/shell';
import { Alert } from '@/lib/ui';
import { Button } from '@pax/ui';

function NotFound() {
  const { t } = useT();
  return <Shell crumbs={[]}><div className="py-8"><Alert>{t.errors['not-found']}</Alert><Button className="mt-3" onClick={() => navigate('/')}>{t.nav.home}</Button></div></Shell>;
}

function Router() {
  const { t } = useT();
  const { state } = useSession();
  const route = useRoute();
  const [first, second] = route.segments;
  const token = route.query.get('token');

  /* The language chosen in the app is kept on the account, so e-mails come in the same language */
  const { lang } = usePrefs();
  useEffect(() => {
    if (state.kind === 'ready' || state.kind === 'choose-company') void api('PUT', '/identity/me/locale', { body: { locale: lang }, quiet: true }).catch(() => undefined);
  }, [lang, state.kind]);

  /* After sign-in, continue an invitation that was opened before */
  useEffect(() => {
    if (state.kind !== 'ready' && state.kind !== 'choose-company') return;
    const pending = sessionStorage.getItem(PENDING_INVITE);
    if (pending && route.path !== '/accept-invitation') navigate('/accept-invitation', { token: pending }, { replace: true });
  }, [state.kind, route.path]);

  if (route.path === '/reset-password') return <ResetPasswordPage token={token} />;
  if (route.path === '/accept-invitation') return state.kind === 'loading' ? <Loading /> : <AcceptInvitationPage token={token} />;
  if (state.kind === 'loading') return <div className="flex h-full items-center justify-center"><Loading /></div>;
  if (state.kind === 'anonymous') return route.path === '/forgot-password' ? <ForgotPasswordPage /> : <SignInPage notice={state.expired ? t.auth.sessionExpired : undefined} />;
  if (state.kind === 'mfa') return <MfaPage />;
  if (state.kind === 'choose-company') return route.path === '/account' ? <AccountPage /> : <ChooseCompanyPage />;

  if (PUBLIC_PATHS.has(route.path) || route.path === '/choose-company') { navigate('/', undefined, { replace: true }); return null; }
  return (
    <CountsProvider tenantId={state.company.tenantId}>
      {(() => {
        switch (first) {
          case undefined: return <HomePage />;
          case 'inbox': return <InboxPage />;
          case 'tasks': return <MyTasksPage />;
          case 'leave': return <LeavePage />;
          case 'employees': return second ? <PersonnelPage key={second} id={second} /> : <EmployeesPage />;
          /* F-078 */
          case 'organization': return <OrganizationPage key={second ?? 'chart'} section={second} />;
          case 'attendance': return <AttendancePage />;
          case 'hr': return <HrHomePage />;
          /* ADR-097: Iranian payroll */
          case 'payroll': return <PayrollPage />;
          case 'petty-cash': return <PettyCashPage />;
          case 'requests': return second ? <RequestPage key={second} id={second} /> : <InboxPage />;
          case 'forms':
            if (second === 'actions') return <ActionsPage />;
            if (second === 'register') return <CorrespondencePage />;
            if (second === 'builder') return route.segments[2] ? <BuilderPage key={route.segments[2]} formKey={route.segments[2]} /> : <BuilderListPage />;
            if (second === 'new') return <FormNewPage key={route.query.get('form') ?? ''} form={route.query.get('form') ?? ''} projectId={route.query.get('project')} unitId={route.query.get('unit')} />;
            if (second && route.segments[2] === 'edit') return <FormEditPage key={second} id={second} />;
            return second ? <FormPage key={second} id={second} /> : <FormsPage />;
          case 'routes': return <RoutesPage />;
          case 'dr': return second ? <DailyReportPage key={second} id={second} /> : <NotFound />;
          case 'hse': {
            const rid = route.segments[2];
            if (second === 'inc' && rid) return <IncidentPage key={rid} id={rid} />;
            if (second === 'obs' && rid) return <ObservationPage key={rid} id={rid} />;
            if (!second) return <SafetyOverviewPage />;
            if (second === 'lessons') return rid ? <LessonPage key={rid} id={rid} /> : <LessonsPage />;
            if (second === 'validation') return <ValidationPage />;
            return <NotFound />;
          }
          /* F-013/F-028/F-111/F-080: the client reports of a project */
          case 'client-reports': return second ? <ClientReportsPage key={second} projectId={second} /> : <NotFound />;
          case 'dr-day': return second && route.segments[2] ? <DayPrintPage projectId={second} date={route.segments[2]} /> : <NotFound />;
          case 'notifications': return <NotificationsPage />;
          case 'projects': return <ProjectsPage />;
          case 'operations': return <OperationsPage />;
          case 'u': return second ? <UnitPage key={second} id={second} /> : <OperationsPage />;
          case 'portfolios': return second ? <PortfolioPage key={second} id={second} /> : <PortfoliosPage />;
          case 'structure': return <StructurePage />;
          case 'p': return second ? <ProjectPage key={second} id={second} /> : <ProjectsPage />;
          case 'm': return second ? <ModulePage key={second} moduleKey={second} /> : <ModulesPage />;
          case 'members': return second ? <MemberAccessPage key={second} membershipId={second} /> : <MembersPage />;
          case 'roles': return <RolesPage />;
          case 'company': return <CompanyProfilePage />;
          case 'profiles': return <ProfilesPage />;
          case 'calendars': return <CalendarsPage />;
          /* ADR-090: contracts and progress certificates */
          case 'contracts': return second ? (route.segments[2] === 'claim' ? <ClaimPage key={second} id={second} /> : <ContractPage key={second} id={second} />) : <ContractsPage />;
          /* ADR-094: correspondence and secretariat */
          case 'correspondence': {
            if (!second) return <LettersPage />;
            if (second === 'settings') return <CorrespondenceSettingsPage />;
            if (second === 'new' || route.segments[2] === 'edit') return <Suspense fallback={null}><ComposerPage key={route.path + route.query.toString()} id={second === 'new' ? null : second} replyTo={route.query.get('reply')} /></Suspense>;
            return <LetterPage key={second} id={second} />;
          }
          /* equipment P0: machines and a machine's card */
          case 'equipment': return second ? <MachinePage key={second} id={second} /> : <EquipmentPage />;
          /* work fronts WF-1: a work package's card */
          case 'wp': return second ? <WorkPackagePage key={second} id={second} /> : null;
          /* procurement P0: requisitions and orders */
          case 'procurement': {
            const rid = route.segments[2];
            if (second === 'r' && rid) return <RequisitionPage key={rid} id={rid} />;
            if (second === 'o' && rid) return <OrderPage key={rid} id={rid} />;
            return second ? <NotFound /> : <ProcurementPage />;
          }
          /* inventory P0 (INVENTORY-PURCHASING.md): warehouses and items, a warehouse, the stock card, a stock document */
          case 'cables': return second ? <CablesPage key={second} projectId={second} /> : <NotFound />;
          case 'piping': return second ? <PipingPage key={second} projectId={second} /> : <NotFound />;
          case 'steel': return second ? <SteelPage key={second} projectId={second} /> : <NotFound />;
          case 'inventory': {
            const rid = route.segments[2];
            if (second === 'w' && rid && route.segments[3] === 'card' && route.segments[4]) return <StockCardPage key={`${rid}:${route.segments[4]}`} warehouseId={rid} itemId={route.segments[4]} />;
            if (second === 'w' && rid) return <WarehousePage key={rid} id={rid} />;
            if (second === 'd' && rid) return <InventoryDocumentPage key={rid} id={rid} />;
            if (second === 'u' && rid) return <InventoryUnitPage key={rid} id={rid} />;
            return second ? <NotFound /> : <InventoryPage />;
          }
          case 'finance': return second === 'voucher' && route.segments[2] ? <VoucherPage key={route.segments[2]} id={route.segments[2] === 'new' ? null : route.segments[2]} /> : <FinancePage />;
          case 'quality': {
            const qid = route.segments[2];
            if (!second) return <QualityHomePage />;
            if (second === 'ncr' && qid) return <NcrPage key={qid} id={qid} />;
            if (second === 'checklist' && qid) return <ChecklistPage key={qid} id={qid} />;
            if (second === 'audit' && qid) return <AuditPage key={qid} id={qid} />;
            if (second === 'template' && qid) return <TemplateEditorPage key={qid} id={qid === 'new' ? null : qid} />;
            return <NotFound />;
          }
          /* ADR-089: engineering and document control */
          case 'eng': {
            const eid = route.segments[2];
            if (!second) return <EngineeringPage />;
            if (second === 'doc' && eid) return <EngDocumentPage key={eid} id={eid} />;
            if (second === 'tr' && eid) return <EngTransmittalPage key={eid} id={eid} />;
            /* E-2a: a vendor package, an incoming transmittal */
            if (second === 'pkg' && eid) return <PackagePage key={eid} id={eid} />;
            if (second === 'in' && eid) return <IncomingPage key={eid} id={eid} />;
            /* E-2b: a technical query */
            if (second === 'q' && eid) return <QueryPage key={eid} id={eid} />;
            /* E-2c: two revisions of a document compared */
            if (second === 'cmp' && eid) return <ComparePage key={eid} documentId={eid} />;
            /* E-2d: a handover book */
            if (second === 'ho' && eid) return <HandoverBookPage key={eid} id={eid} />;
            /* E-2f: my controlled copies */
            if (second === 'copies') return <MyCopiesPage />;
            /* E-2h: what a drawing's QR code opens */
            if (second === 'check' && eid) return <CheckPage key={eid} id={eid} />;
            if (second === 'sheet' && eid) return <MarkupPage key={eid} documentId={eid} />;
            if (second === 'review') return eid ? <EngReviewPage key={eid} id={eid} /> : <EngReviewListPage />;
            return <NotFound />;
          }
          case 'library': return <LibraryPage />;
          case 'account': return second === 'access' ? <MyAccessPage /> : <AccountPage />;
          default: return <NotFound />;
        }
      })()}
    </CountsProvider>
  );
}

function Root() {
  const { dir, lang } = usePrefs();
  return (
    <DirectionProvider dir={dir}>
      <TooltipProvider delayDuration={300} skipDelayDuration={100}>
        <ToastProvider>
          <SessionProvider>
            <StepUpProvider>
              {/* key on lang: measured layouts (tables, popovers) re-measure after a direction change */}
              <div key={lang} className="h-full"><Router /></div>
            </StepUpProvider>
          </SessionProvider>
        </ToastProvider>
      </TooltipProvider>
    </DirectionProvider>
  );
}

export function App() {
  return <PrefsProvider><Root /></PrefsProvider>;
}
