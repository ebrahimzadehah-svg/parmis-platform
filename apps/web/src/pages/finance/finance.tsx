/* Finance and accounting, step F-1 (ADR-050; docs/modules/FINANCE_DESIGN.md): the books of each legal entity — setting
   them up, the vouchers, the chart of accounts and floating details, the reports (trial balance, account ledger,
   statements) and the fiscal periods. The rules are the server's (@pax/domain ledger.ts); the voucher screen shows the
   same balance the server checks. */
import { useEffect, useMemo, useRef, useState } from 'react';
import { BookmarkPlus, BookOpen, Calculator, Copy, Printer, Repeat, Stamp, FolderKanban, Paperclip, Landmark, Lock, LockOpen, Plus, ReceiptText, Trash2, Wallet } from 'lucide-react';
import { Badge, Button, CaseHero, cn, EmptyState, FlowDiagram, KpiTile, Panel, ProgressChart, RingGauge, Segmented, type Tone } from '@pax/ui';
import { api } from '@/lib/api';
import { invalidate, useResource } from '@/lib/data';
import { fill, useT } from '@/lib/i18n';
import { href, navigate, useRoute } from '@/lib/router';
import { RowLink } from '@/lib/row-link';
import { Alert, errorText, FormDialog, SelectField, TextField, useToast } from '@/lib/ui';
import { bookConsistent, bookStandardOf, Decimal, parseOpeningPaste, persianWords, rialToToman, statutoryApplies, summarizeVoucher } from '@pax/domain';
import { PrintDocument, PrintSection, PrintSignatures } from '@/lib/print';
import { Shell, type ModuleNav } from '@/shell/shell';
import { useReady } from '@/lib/session';
import { NowLine, ZONE_OF_COUNTRY } from '@/lib/now';
import type { FileMeta } from '@/lib/files';
import { FilesInput } from '../forms/files';
import { Loaded, PageHeader } from '../common';
import { ChequesView, GuaranteesView, TreasuryView } from './treasury';
import { NettingView, PosView } from './pos-netting';
import { LoansView } from './loans';
import { ForecastView } from './forecast';
import { ReconciliationView } from './reconciliation';
import { AgingView, InvoicesView, PartiesView } from './invoices';
import { PaymentsView } from './payments';
import { AmortizationView } from './amortization';
import { ProjectCostsView } from './project-costs';
import { YearClosing } from './year-end';
import { FxView } from './fx';
import { AssetsView } from './assets';
import { ProjectPnlView } from './project-pnl';
import { BudgetView } from './budget';
import { TaxReturnView } from './tax-return';
import { LegalBooksView, TaxCalendarView, TaxCenterView, TaxFilingsView, TaxInboxView } from './ir-tax';

type State = 'note' | 'draft' | 'checked' | 'posted' | 'void';
const STATE_TONE: Record<State, Tone> = { note: 'neutral', draft: 'warning', checked: 'info', posted: 'success', void: 'neutral' };
interface Book { standard: 'ir' | 'fr'; calendar: 'persian' | 'gregorian'; currency: string; decimals: number; resultAccount: string }
interface Entity { id: string; name: string; country: string; currency: string; book: Book | null; can: { write: boolean; post: boolean; chart: boolean; period: boolean; treasury?: boolean; treasuryManage?: boolean } }
interface ChartRow { code: string; name: string; level: number; postable: boolean; nature: string; kind: string; active: boolean; details: ('required' | 'optional' | 'none')[]; currency: string | null; used: boolean }
const today = () => new Date().toISOString().slice(0, 10);
const D = (v: string | number | null | undefined) => { try { return new Decimal(v === null || v === undefined || v === '' ? 0 : String(v).replace(/[,٬]/g, '')); } catch { return new Decimal(0); } };

export function FinancePage() {
  const { t } = useT();
  const { ready } = useReady();
  const f = t.finance;
  const route = useRoute();
  const r = useResource((signal) => api<{ items: Entity[] }>('GET', '/finance/entities', { signal }), [], ['finance']);
  /* the company is in the address (le), so a link or the back button opens the same books */
  const sel = route.query.get('le');
  const setSel = (id: string) => navigate('/finance', { le: id }, { replace: true });
  /* ADR-082: the finance menu takes over the side menu (one menu, never two) */
  const ent = r.data?.items.find((x) => x.id === sel) ?? r.data?.items[0];
  const label = useViewLabel();
  const asked = route.query.get('v') as View | null;
  let moduleNav: ModuleNav | undefined;
  let crumbs: { label: string; path?: string }[] = [{ label: f.title }];
  if (ent?.book) {
    const groups = groupsOf(ent.book.standard, ent.country);
    const view: View = asked && groups.some((g) => g.views.includes(asked)) ? asked : 'home';
    /* the section is the last crumb, so its tab is named after it (ADR-082) */
    if (view !== 'home') crumbs = [{ label: f.title, path: '/finance' }, { label: label(view) }];
    const item = (v: View) => ({ key: v, label: label(v), active: view === v, hash: v === 'petty' ? href('/petty-cash') : href('/finance', { le: ent.id, v }), onClick: () => (v === 'petty' ? navigate('/petty-cash') : navigate('/finance', { le: ent.id, v }, { replace: true })) });
    moduleNav = { label: f.sections, title: f.title, icon: Landmark, home: item('home'), groups: groups.map((g) => ({ key: g.key, label: f.groups[g.key], items: g.views.map(item) })) };
  }
  return (
    <Shell crumbs={crumbs} moduleNav={moduleNav}>
      <Loaded r={r}>{(d) => {
        const e = d.items.find((x) => x.id === sel) ?? d.items[0];
        if (!e) return <Panel><p className="p-2 text-sm text-fg-2">{f.noEntity}</p></Panel>;
        return (
          <>
            <PageHeader kicker={<NowLine name={ready.user.displayName} zones={d.items.map((x) => ZONE_OF_COUNTRY[x.country]).filter((z): z is string => !!z)} />} title={f.title} sub={e.book ? fill(f.bookSub, { s: f.standards[e.book.standard], c: e.book.currency, k: f.calendars[e.book.calendar] }) : f.notSetUp}>
              {d.items.length > 1 && <select aria-label={f.entity} value={e.id} onChange={(x) => setSel(x.target.value)} className="h-ctl rounded-lg border border-line-input bg-surface px-2 text-sm">{d.items.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>}
            </PageHeader>
            {e.book ? <Books e={e} book={e.book} /> : <Setup e={e} />}
          </>
        );
      }}</Loaded>
    </Shell>
  );
}

function Setup({ e }: { e: Entity }) {
  const { t } = useT();
  const f = t.finance;
  const toast = useToast();
  const ir = e.country === 'IR';
  /* FIN-LOC-01: the standard is the one of the entity's country pack, not a choice; no pack = "not yet" */
  const packStandard = bookStandardOf(e.country);
  const [standard, setStandard] = useState<'ir' | 'fr'>(packStandard ?? 'ir');
  const [calendar, setCalendar] = useState<'persian' | 'gregorian'>(ir ? 'persian' : 'gregorian');
  const [currency, setCurrency] = useState(e.currency || (ir ? 'IRR' : 'EUR'));
  const [decimals, setDecimals] = useState(currency === 'IRR' ? '0' : '2');
  const [year, setYear] = useState(String(calendar === 'persian' ? 1405 : new Date().getFullYear()));
  const [template, setTemplate] = useState<'standard' | 'empty'>('standard');
  if (!e.can.chart) return <Alert tone="info">{f.askChief}</Alert>;
  if (!packStandard) return <div data-no-pack><Alert tone="info">{fill(f.noPack, { c: e.country || '—' })}</Alert></div>;
  return (
    <Panel title={f.setupTitle} icon={<BookOpen className="size-4" />}>
      <p className="mb-3 text-sm text-fg-2">{f.setupHelp}</p>
      <div className="grid gap-3 sm:grid-cols-3">
        <SelectField label={f.standard} value={standard} onChange={(v) => setStandard(v as 'ir' | 'fr')} options={[{ value: packStandard, label: f.standards[packStandard] }]} />
        <p className="self-end pb-2 text-2xs text-fg-3 sm:col-span-2">{f.standardByCountry}</p>
        <SelectField label={f.calendar} value={calendar} onChange={(v) => { setCalendar(v as 'persian' | 'gregorian'); setYear(String(v === 'persian' ? 1405 : new Date().getFullYear())); }} options={[{ value: 'persian', label: f.calendars.persian }, { value: 'gregorian', label: f.calendars.gregorian }]} />
        <TextField label={f.currency} value={currency} onChange={(v) => setCurrency(v.toUpperCase())} maxLength={3} dir="ltr" />
        <TextField label={f.decimals} hint={f.decimalsHelp} value={decimals} onChange={setDecimals} inputMode="numeric" dir="ltr" />
        <TextField label={f.firstYear} value={year} onChange={setYear} inputMode="numeric" dir="ltr" />
        <SelectField label={f.template} value={template} onChange={(v) => setTemplate(v as 'standard' | 'empty')} options={[{ value: 'standard', label: standard === 'ir' ? f.templateIr : f.templateFr }, { value: 'empty', label: f.templateEmpty }]} />
      </div>
      {standard === 'fr' && template === 'standard' && <Alert tone="warning">{f.frDraft}</Alert>}
      <Button className="mt-3" disabled={!/^[A-Z]{3}$/.test(currency) || !/^\d{4}$/.test(year)} onClick={async () => {
        try { await api('POST', `/finance/entities/${e.id}/setup`, { body: { standard, calendar, currency, decimals: Number(decimals) || 0, firstYear: Number(year), template } }); invalidate('finance'); }
        catch (x) { const m = errorText(t, x); if (m) toast(m, 'danger'); }
      }}>{f.setupGo}</Button>
    </Panel>
  );
}

type View = 'home' | 'vouchers' | 'templates' | 'opening' | 'guarantees' | 'pos' | 'netting' | 'loans' | 'forecast' | 'invoices' | 'parties' | 'aging' | 'payments' | 'amortization' | 'project-costs' | 'fx' | 'assets' | 'project-pnl' | 'budget' | 'tax-return' | 'tax-center' | 'tax-inbox' | 'tax-filings' | 'legal-books' | 'tax-calendar' | 'treasury' | 'cheques' | 'reconciliation' | 'chart' | 'details' | 'trial' | 'ledger' | 'statements' | 'periods' | 'petty';
/* ADR-078: the modules of finance, in the order a finance person works; the statutory module only holds the reports of
   the book's own country (ADR-079: rules follow the country of the legal entity, never the language) */
const groupsOf = (standard: 'ir' | 'fr', country: string | null): { key: 'accounting' | 'reports' | 'cash' | 'trade' | 'assets' | 'projects' | 'statutory'; views: View[] }[] => [
  { key: 'accounting', views: ['vouchers', 'templates', 'chart', 'details', 'periods', 'opening'] },
  { key: 'reports', views: ['trial', 'ledger', 'statements'] },
  { key: 'cash', views: ['treasury', 'forecast', 'cheques', 'pos', 'loans', 'guarantees', 'reconciliation', 'payments', 'petty'] },
  { key: 'trade', views: ['invoices', 'parties', 'aging', 'netting'] },
  { key: 'assets', views: ['assets', 'amortization', 'fx'] },
  { key: 'projects', views: ['project-costs', 'project-pnl', 'budget'] },
  /* FIN-LOC-01: the statutory reports of the entity's country, and only when its books are that country's */
  /* F-12 (ADR-098): Iran's tax and statutory pages, in the order of the work */
  { key: 'statutory', views: statutoryApplies(country, standard, 'ir-tax-return') ? ['tax-center', 'tax-inbox', 'tax-filings', 'legal-books', 'tax-calendar', 'tax-return'] : [] },
].filter((g) => g.views.length > 0) as never;

/* GL-15 (F-8): the page where each kind of system voucher comes from */
const SOURCE_VIEW: Record<string, View> = { guarantee: 'guarantees', 'pos-settlement': 'pos', loan: 'loans', netting: 'netting', 'opening-wizard': 'opening', invoice: 'invoices', 'credit-note': 'invoices', 'petty-claim': 'petty', 'cheque-open': 'cheques', 'cheque-step': 'cheques', depreciation: 'assets', 'asset-disposal': 'assets', amortization: 'amortization', 'fx-revaluation': 'fx', 'project-cost': 'project-costs', 'year-end-tax': 'tax-filings', 'year-end-reserve': 'tax-filings' };
export const sourceView = (type: string): View | null => SOURCE_VIEW[type] ?? (type.startsWith('treasury-') ? 'treasury' : null);

/* the name of each view, shared by the side menu and the pages */
function useViewLabel() {
  const { t } = useT();
  const f = t.finance;
  return (k: View) => (k === 'home' ? f.home.title : k === 'guarantees' ? t.guarantees.tab : k === 'pos' ? t.pos.tab : k === 'loans' ? t.loans.tab : k === 'forecast' ? t.forecast.tab : k === 'netting' ? t.netting.tab : k === 'petty' ? t.petty.title : k === 'tax-return' ? t.taxReturn.tab : k === 'tax-center' || k === 'tax-inbox' || k === 'tax-filings' || k === 'legal-books' || k === 'tax-calendar' ? t.irTax.tabs[k] : k === 'budget' ? t.budget.tab : k === 'project-pnl' ? t.projectPnl.tab : k === 'assets' ? t.assets.tab : k === 'fx' ? t.fx.tab : k === 'project-costs' ? t.projectCosts.tab : k === 'amortization' ? t.amortization.tab : k === 'payments' ? t.payments.tab : k === 'invoices' ? t.invoices.tab : k === 'parties' ? t.invoices.parties : k === 'aging' ? t.invoices.aging : k === 'treasury' ? t.treasury.tab : k === 'cheques' ? t.treasury.cheques : k === 'reconciliation' ? t.reconciliation.tab : f.views[k as keyof typeof f.views]);
}

function Books({ e, book }: { e: Entity; book: Book }) {
  const { t } = useT();
  const route = useRoute();
  const groups = groupsOf(book.standard, e.country);
  const known = new Set<View>(['home', ...groups.flatMap((g) => g.views)]);
  const asked = route.query.get('v') as View | null;
  const view: View = asked && known.has(asked) ? asked : 'home';
  const go = (v: View, extra: Record<string, string> = {}) => { if (v === 'petty') { navigate('/petty-cash'); return; } navigate('/finance', { le: e.id, v, ...extra }, { replace: true }); };
  const label = useViewLabel();
  return (
    <div>
      {/* FIN-LOC-01: books that do not match their entity's country are shown, not silently stripped of their pack */}
      {!bookConsistent(e.country, book.standard) && <div className="mb-4" data-book-mismatch><Alert tone="warning">{fill(t.finance.bookMismatch, { c: e.country || '—', s: t.finance.standards[book.standard] })}</Alert></div>}
      <div className="min-w-0" data-finance-view={view}>
        {view === 'home' && <FinanceHome e={e} groups={groups} label={label} go={go} />}
        {view === 'vouchers' && <Vouchers e={e} book={book} />}
        {view === 'templates' && <Templates e={e} book={book} />}
        {view === 'opening' && <Opening e={e} book={book} />}
        {view === 'invoices' && <InvoicesView e={{ id: e.id, book }} />}
        {view === 'parties' && <PartiesView e={{ id: e.id, book }} />}
        {view === 'aging' && <AgingView e={{ id: e.id, book }} />}
        {view === 'payments' && <PaymentsView e={{ id: e.id, book }} />}
        {view === 'amortization' && <AmortizationView e={{ id: e.id, book }} />}
        {view === 'project-costs' && <ProjectCostsView e={{ id: e.id, book }} />}
        {view === 'fx' && <FxView e={{ id: e.id }} />}
        {view === 'assets' && <AssetsView e={{ id: e.id }} />}
        {view === 'project-pnl' && <ProjectPnlView e={{ id: e.id }} />}
        {view === 'budget' && <BudgetView e={{ id: e.id }} />}
        {view === 'tax-return' && <TaxReturnView e={{ id: e.id, book }} />}
        {view === 'tax-center' && <TaxCenterView e={{ id: e.id }} />}
        {view === 'tax-inbox' && <TaxInboxView e={{ id: e.id, book }} />}
        {view === 'tax-filings' && <TaxFilingsView e={{ id: e.id }} />}
        {view === 'legal-books' && <LegalBooksView e={{ id: e.id }} />}
        {view === 'tax-calendar' && <TaxCalendarView e={{ id: e.id }} />}
        {view === 'treasury' && <TreasuryView e={e} />}
        {view === 'cheques' && <ChequesView e={e} />}
        {view === 'guarantees' && <GuaranteesView e={e} />}
        {view === 'pos' && <PosView e={e} />}
        {view === 'loans' && <LoansView e={e} />}
        {view === 'forecast' && <ForecastView e={e} />}
        {view === 'netting' && <NettingView e={e} />}
        {view === 'reconciliation' && <ReconciliationView e={e} />}
        {view === 'chart' && <Chart e={e} />}
        {view === 'details' && <Details e={e} />}
        {view === 'trial' && <Trial e={e} book={book} />}
        {view === 'ledger' && <Ledger e={e} book={book} />}
        {view === 'statements' && <Statements e={e} book={book} />}
        {view === 'periods' && <Periods e={e} />}
      </div>
    </div>
  );
}

/* ADR-078: the home of finance: the figures and the work waiting, each one click from where it is done. ADR-081 (the
   module-home template the owner approved): the period's vouchers moving to posted, the one ratio with its figures, the
   work, the latest in the books and what reaches them, side by side on a wide screen; the sections, compact. */
interface Overview {
  at: string; book: { currency: string; decimals: number };
  figures: { cash: string | null; banks: number | null; receivable: string | null; receivableOverdue: string | null; payable: string | null; payableOverdue: string | null; result: string | null; yearStart: string | null };
  work: { key: string; count: number; view: View; query?: Record<string, string> }[];
  progress?: { from: string; to: string; days: string[]; all: (number | null)[]; checked: (number | null)[]; posted: (number | null)[]; postedThatDay: (number | null)[]; today: number } | null;
  activity?: { id: string; number: number | null; draftNo: number; description: string | null; step: string; by: string; at: string }[];
  names?: Record<string, string | null>;
}

function FinanceHome({ e, groups, label, go }: { e: Entity; groups: ReturnType<typeof groupsOf>; label: (v: View) => string; go: (v: View, extra?: Record<string, string>) => void }) {
  const { t, fmt, lang } = useT();
  const H = t.finance.home;
  const r = useResource((signal) => api<Overview>('GET', `/finance/entities/${e.id}/overview`, { signal }), [e.id], ['finance']);
  const n = (v: string | null) => (v === null ? '—' : fmt.num(Number(v)));
  const card = 'min-w-0 rounded-[var(--radius-card)] border border-line bg-surface p-4';
  return (
    <Loaded r={r}>{(d) => {
      const waiting = d.work.filter((w) => w.count > 0);
      const p = d.progress ?? null;
      const k = p ? p.today : 0;
      const rec = Number(d.figures.receivable ?? 0); const recOver = Number(d.figures.receivableOverdue ?? 0);
      const onTime = d.figures.receivable === null ? null : rec > 0 ? Math.max(0, (rec - recOver) / rec) : 1;
      const pct = (x: number) => fmt.pct(x);
      return (
        <div className="grid gap-4" data-finance-home>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {d.figures.cash !== null && <KpiTile label={H.cash} value={<span data-figure="cash">{n(d.figures.cash)}</span>} sub={fill(H.banks, { n: fmt.num(d.figures.banks ?? 0), c: d.book.currency })} onClick={() => go('treasury')} />}
            {d.figures.receivable !== null && <KpiTile label={H.receivable} value={<span data-figure="receivable">{n(d.figures.receivable)}</span>} sub={Number(d.figures.receivableOverdue) > 0 ? fill(H.overdue, { a: n(d.figures.receivableOverdue) }) : H.noneOverdue} tone={Number(d.figures.receivableOverdue) > 0 ? 'warning' : undefined} onClick={() => go('aging')} />}
            {d.figures.payable !== null && <KpiTile label={H.payable} value={<span data-figure="payable">{n(d.figures.payable)}</span>} sub={Number(d.figures.payableOverdue) > 0 ? fill(H.overdue, { a: n(d.figures.payableOverdue) }) : H.noneOverdue} onClick={() => go('aging')} />}
            {d.figures.result !== null && <KpiTile label={H.result} value={<span data-figure="result">{n(d.figures.result)}</span>} sub={d.figures.yearStart ? fill(H.since, { d: fmt.date(d.figures.yearStart) }) : undefined} tone={Number(d.figures.result) < 0 ? 'danger' : 'success'} onClick={() => go('statements')} />}
          </div>

          {(p || onTime !== null) && (
            <div className="grid gap-4 lg:grid-cols-3">
              {p && (
                <section className={cn(card, 'p-5 lg:col-span-2')} data-progress>
                  <div className="mb-4 flex items-center justify-between gap-2">
                    <h2 className="text-[13px] font-[510] text-fg"><button type="button" className="hover:underline" onClick={() => go('vouchers')}>{H.progress}</button></h2>
                    <span className="text-xs text-fg-3">{fmt.date(p.from)} – {fmt.date(p.to)}</span>
                  </div>
                  <ProgressChart xs={p.days} scope={p.all} started={p.checked} done={p.posted} perPeriod={p.postedThatDay} today={k} height={200}
                    xLabel={(x) => fmt.date(x)} valueFormat={(v) => fmt.num(v)} ariaLabel={H.progress}
                    labels={{ scope: H.pAll, started: H.pChecked, done: H.pPosted, perPeriod: H.pDay }}
                    stats={[
                      { label: H.pAll, value: fmt.num(p.all[k] ?? 0) },
                      { label: H.pChecked, value: fmt.num(p.checked[k] ?? 0), note: (p.all[k] ?? 0) > 0 ? pct((p.checked[k] ?? 0) / p.all[k]!) : undefined },
                      { label: H.pPosted, value: fmt.num(p.posted[k] ?? 0), note: (p.all[k] ?? 0) > 0 ? pct((p.posted[k] ?? 0) / p.all[k]!) : undefined },
                    ]} />
                </section>
              )}
              {onTime !== null && (
                <section className={cn(card, 'flex flex-col gap-5 p-5', !p && 'lg:col-span-3')}>
                  <RingGauge value={onTime} ariaValue={pct(onTime)} label={H.onTime} note={fill(H.onTimeNote, { a: n(d.figures.receivable) })} />
                  <dl className="mt-auto divide-y divide-line border-t border-line text-[13px]">
                    <div className="flex items-center justify-between gap-3 py-2.5"><dt className="text-fg-2">{H.receivableOverdue}</dt><dd className={cn('num font-[510]', recOver > 0 ? 'text-danger' : 'text-fg')}>{n(d.figures.receivableOverdue)}</dd></div>
                    {d.figures.payableOverdue !== null && <div className="flex items-center justify-between gap-3 py-2.5"><dt className="text-fg-2">{H.payableOverdue}</dt><dd className={cn('num font-[510]', Number(d.figures.payableOverdue) > 0 ? 'text-danger' : 'text-fg')}>{n(d.figures.payableOverdue)}</dd></div>}
                    {d.figures.cash !== null && <div className="flex items-center justify-between gap-3 py-2.5"><dt className="text-fg-2">{H.cash}</dt><dd className="num font-[510] text-fg">{n(d.figures.cash)}</dd></div>}
                  </dl>
                </section>
              )}
            </div>
          )}

          <div className="grid items-start gap-4 md:grid-cols-2 xl:grid-cols-3">
            <section className={card}>
              <h2 className="mb-2 text-[13px] font-[510] text-fg">{H.work}</h2>
              {waiting.length === 0 ? <p className="text-sm text-fg-2" data-work-empty>{H.nothingWaiting}</p> : (
                <ul className="flex flex-col gap-0.5" data-work>{waiting.map((w) => (
                  <li key={w.key}><button type="button" onClick={() => go(w.view, w.query)} className="flex w-full items-center gap-3 rounded-lg px-2 py-2 text-start text-sm hover:bg-surface-2" data-work-item={w.key}>
                    <span className="num grid h-6 min-w-6 place-items-center rounded-full bg-warning-soft px-1.5 text-xs font-semibold text-warning">{fmt.num(w.count)}</span>
                    <span className="flex-1">{(H.items as Record<string, string>)[w.key] ?? w.key}</span><span className="text-2xs text-fg-3">{label(w.view)}</span>
                  </button></li>))}</ul>
              )}
            </section>
            {d.activity && (
              <section className={card} data-activity>
                <h2 className="mb-2 text-[13px] font-[510] text-fg">{H.activity}</h2>
                {d.activity.length === 0 ? <p className="text-sm text-fg-2">{H.noActivity}</p> : (
                  <ul className="flex flex-col">{d.activity.map((a) => (
                    <li key={`${a.id}-${a.at}`}><button type="button" onClick={() => navigate(`/finance/voucher/${a.id}`)} className="flex w-full items-center gap-3 border-b border-line py-2 text-start text-sm last:border-0 hover:bg-surface-2">
                      <span className="min-w-0 flex-1"><span className="text-fg">{d.names?.[a.by] ?? '—'}</span> <span className="text-fg-2">{(H.did as Record<string, string>)[a.step] ?? a.step}</span>{' '}
                        <span className="num text-fg">{a.number ? fill(t.finance.voucherNo, { n: fmt.num(a.number) }) : fill(t.finance.draftNo, { n: fmt.num(a.draftNo) })}</span>
                        {a.description && <span className="block truncate text-xs text-fg-3">{a.description}</span>}</span>
                      <span className="shrink-0 text-xs text-fg-3">{fmt.ago(a.at)}</span>
                    </button></li>))}</ul>
                )}
              </section>
            )}
            <section className={cn(card, 'md:col-span-2 xl:col-span-1')} data-links>
              <h2 className="mb-1 text-[13px] font-[510] text-fg">{H.connections}</h2>
              <p className="mb-3 text-xs text-fg-3">{H.connectionsSub}</p>
              <FlowDiagram dir={lang === 'fa' ? 'rtl' : 'ltr'} ariaLabel={H.connections} className="mx-auto max-w-[440px]"
                root={{ key: 'books', label: t.finance.title, icon: <Landmark />, tone: 'neutral' }}
                nodes={[
                  { key: 'projects', label: H.links.projects, sub: H.links.projectsSub, tone: 'indigo' as const, icon: <FolderKanban />, onSelect: () => go('project-costs') },
                  { key: 'trade', label: H.links.trade, sub: H.links.tradeSub, tone: 'yellow' as const, icon: <ReceiptText />, onSelect: () => go('invoices') },
                  { key: 'bank', label: H.links.bank, sub: H.links.bankSub, tone: 'green' as const, icon: <Landmark />, onSelect: () => go('reconciliation') },
                  { key: 'petty', label: H.links.petty, sub: H.links.pettySub, tone: 'teal' as const, icon: <Wallet />, onSelect: () => go('petty') },
                ]} />
            </section>
          </div>

          <section aria-label={H.modules} className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4" data-module-cards>{groups.map((g) => (
            <div key={g.key} className={cn(card, 'flex items-start gap-3')}>
              <div className="min-w-0"><div className="text-[13px] font-[510] text-fg">{t.finance.groups[g.key]}</div>
                <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-xs">{g.views.map((v) => <button key={v} type="button" className="text-fg-2 hover:text-accent-text" onClick={() => go(v)}>{label(v)}</button>)}</div></div>
            </div>))}</section>
        </div>
      );
    }}</Loaded>
  );
}

const money = (v: string | null | undefined, dec: number, fmt: (n: number) => string) => (v === null || v === undefined ? '—' : Number(v) === 0 ? '—' : fmt(Number(D(v).toFixed(dec))));

/* GL-20 (F-8): the opening balances of the first fiscal year, for a company that starts PAX with balances kept elsewhere:
   typed, or pasted from another program's trial balance (account, details, debit, credit); the rows that cannot be read
   are named. Saving makes (or replaces, while a draft) the one opening voucher of that year, dated its first day; it is
   then checked and posted by someone else like any voucher. Opening cheques are entered in Cheques. */
interface OpeningRow { account: string; details: string; debit: string; credit: string }
function Opening({ e, book }: { e: Entity; book: Book }) {
  const { t, fmt } = useT();
  const f = t.finance;
  const O = f.openingWiz;
  const toast = useToast();
  const r = useResource((signal) => api<{ year: { id: string; year: number; startsOn: string } | null; voucher: { id: string; state: State; lines: Line[] } | null; can: { write: boolean }; blocked: string | null }>('GET', `/finance/entities/${e.id}/opening`, { signal }), [e.id], ['finance']);
  const chart = useResource((signal) => api<{ items: ChartRow[] }>('GET', `/finance/entities/${e.id}/accounts`, { signal }), [e.id], ['finance']);
  const names = useMemo(() => new Map((chart.data?.items ?? []).map((a) => [a.code, a.name])), [chart.data]);
  const [rows, setRows] = useState<OpeningRow[] | null>(null);
  const [paste, setPaste] = useState('');
  const [issues, setIssues] = useState<{ row: number; issue: string }[]>([]);
  const empty = (): OpeningRow => ({ account: '', details: '', debit: '', credit: '' });
  const shown: OpeningRow[] = rows ?? (r.data?.voucher?.lines.map((l) => ({ account: l.account, details: l.details.filter(Boolean).join('/'), debit: D(l.debit).gt(0) ? l.debit : '', credit: D(l.credit).gt(0) ? l.credit : '' })) ?? [empty(), empty()]);
  const set = (i: number, p: Partial<OpeningRow>) => setRows(shown.map((x, j) => (j === i ? { ...x, ...p } : x)));
  const dr = shown.reduce((n, x) => n.plus(D(x.debit)), new Decimal(0));
  const cr = shown.reduce((n, x) => n.plus(D(x.credit)), new Decimal(0));
  const read = () => { const p = parseOpeningPaste(paste, book.standard); setIssues(p.issues); if (p.lines.length) setRows(p.lines.map((l) => ({ account: l.account, details: l.details.filter(Boolean).join('/'), debit: D(l.debit).gt(0) ? l.debit : '', credit: D(l.credit).gt(0) ? l.credit : '' }))); };
  const save = async () => {
    try {
      const lines = shown.filter((x) => x.account && (D(x.debit).gt(0) || D(x.credit).gt(0))).map((x) => ({ account: x.account, details: x.details.split('/').map((d) => d.trim() || null).slice(0, 4), debit: D(x.debit).toString(), credit: D(x.credit).toString() }));
      const v = await api<{ id: string }>('PUT', `/finance/entities/${e.id}/opening`, { body: { lines } });
      invalidate('finance'); setRows(null); toast(t.common.saved, 'success'); navigate(`/finance/voucher/${v.id}`);
    } catch (x) { const m = errorText(t, x); if (m) toast(m, 'danger'); }
  };
  const inp = 'h-8 w-full rounded-lg border border-line-input bg-surface px-2 text-sm disabled:bg-surface-2';
  return (
    <Panel title={f.views.opening} icon={<BookOpen className="size-4" />}>
      <Loaded r={r}>{(d) => !d.year ? <EmptyState title={O.noYear} /> : (
        <div className="flex flex-col gap-4" data-opening>
          <p className="text-sm text-fg-2">{fill(O.help, { y: String(d.year.year), d: fmt.date(d.year.startsOn) })}</p>
          {d.blocked === 'opening-locked' && <Alert tone="info">{O.locked}</Alert>}
          {d.blocked === 'year-closed' && <Alert tone="warning">{O.yearClosed}</Alert>}
          {d.voucher && <a className="text-sm font-semibold text-accent-text hover:underline" href={`#/finance/voucher/${d.voucher.id}`} data-opening-voucher>{fill(O.voucher, { s: f.states[d.voucher.state] })}</a>}
          {d.can.write && <div className="flex flex-col gap-2">
            <label className="text-sm font-medium" htmlFor="opening-paste">{O.paste}</label>
            <textarea id="opening-paste" dir="ltr" rows={4} value={paste} onChange={(x) => setPaste(x.target.value)} placeholder={O.pastePh} className="rounded-lg border border-line-input bg-surface p-2 font-mono text-xs" />
            <div><Button size="sm" variant="secondary" onClick={read} disabled={!paste.trim()}>{O.read}</Button></div>
            {issues.length > 0 && <div data-opening-issues><Alert tone="warning">{O.issuesTitle} {issues.map((x) => fill(O.issueRow, { n: fmt.num(x.row), i: (O.issues as Record<string, string>)[x.issue] ?? x.issue })).join('، ')}</Alert></div>}
          </div>}
          <div className="overflow-x-auto scroll-thin"><table className="w-full min-w-[700px] text-sm">
            <thead className="bg-surface-2 text-2xs text-fg-2"><tr className="[&>th]:px-2 [&>th]:py-1.5 [&>th]:text-start [&>th]:font-medium"><th className="w-8">#</th><th className="w-48">{f.account}</th><th>{f.details}</th><th className="w-40">{f.debit}</th><th className="w-40">{f.credit}</th></tr></thead>
            <tbody className="divide-y divide-line">{shown.map((x, i) => (
              <tr key={i} className="align-top [&>td]:px-2 [&>td]:py-1">
                <td className="num pt-2.5 text-xs text-fg-2">{fmt.num(i + 1)}</td>
                <td><input aria-label={f.account} disabled={!d.can.write} dir="ltr" value={x.account} onChange={(v) => set(i, { account: v.target.value.replace(/\D/g, '') })} className={inp} /><span className="block truncate text-2xs text-fg-2">{names.get(x.account) ?? (x.account ? f.unknownAccount : '')}</span></td>
                <td><input aria-label={f.details} placeholder="S-001/P-A" disabled={!d.can.write} dir="ltr" value={x.details} onChange={(v) => set(i, { details: v.target.value })} className={inp} /></td>
                <td><input aria-label={f.debit} disabled={!d.can.write} dir="ltr" inputMode="decimal" value={x.debit} onChange={(v) => set(i, { debit: v.target.value, ...(v.target.value ? { credit: '' } : {}) })} className={cn(inp, 'num')} /></td>
                <td><input aria-label={f.credit} disabled={!d.can.write} dir="ltr" inputMode="decimal" value={x.credit} onChange={(v) => set(i, { credit: v.target.value, ...(v.target.value ? { debit: '' } : {}) })} className={cn(inp, 'num')} /></td>
              </tr>))}</tbody>
            <tfoot className="bg-surface-2 font-medium"><tr className="[&>td]:px-2 [&>td]:py-2">
              <td colSpan={3}>{d.can.write && <Button size="sm" variant="secondary" onClick={() => setRows([...shown, empty()])}><Plus className="size-3.5" />{f.addLine}</Button>}</td>
              <td className="num">{money(dr.toFixed(book.decimals), book.decimals, fmt.num)}</td><td className="num">{money(cr.toFixed(book.decimals), book.decimals, fmt.num)}</td>
            </tr></tfoot>
          </table></div>
          <div className="flex flex-wrap items-center gap-2" data-opening-check>
            {dr.eq(cr) && dr.gt(0) ? <Badge tone="success">{f.balanced}</Badge> : <Badge tone="danger">{fill(f.difference, { n: fmt.num(Number(dr.minus(cr).abs().toFixed(book.decimals))) })}</Badge>}
            {d.can.write && <Button onClick={save} disabled={!(dr.eq(cr) && dr.gt(0))}>{O.save}</Button>}
            <span className="text-xs text-fg-2">{O.cheques}</span>
          </div>
        </div>
      )}</Loaded>
    </Panel>
  );
}

/* GL-16 (F-8): voucher templates and recurring vouchers. A template is saved from a voucher; a recurring one is due on a
   day of the book's calendar, every N months. Nothing is made on its own: the due ones are shown here (and on the finance
   home), a person opens one as a new voucher, and saving it moves the template to its next due date. */
interface Template { id: string; name: string; description: string | null; reference: string | null; lines: Line[]; recurrence: { everyMonths: number; day: number } | null; nextOn: string | null; due: boolean; active: boolean; lastVoucherId: string | null }

function RecurrenceFields({ on, setOn, every, setEvery, dayN, setDay }: { on: boolean; setOn: (v: boolean) => void; every: string; setEvery: (v: string) => void; dayN: string; setDay: (v: string) => void }) {
  const { t } = useT();
  const f = t.finance;
  return (
    <div className="flex flex-col gap-2">
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={on} onChange={(x) => setOn(x.target.checked)} />{f.tpl.recurring}</label>
      {on && <div className="grid grid-cols-2 gap-2"><TextField label={f.tpl.every} value={every} onChange={(v) => setEvery(v.replace(/\D/g, '').slice(0, 2))} dir="ltr" inputMode="numeric" /><TextField label={f.tpl.day} value={dayN} onChange={(v) => setDay(v.replace(/\D/g, '').slice(0, 2))} dir="ltr" inputMode="numeric" /></div>}
      {on && <p className="text-xs text-fg-2">{f.tpl.recurringHelp}</p>}
    </div>
  );
}
const recOk = (on: boolean, every: string, dayN: string) => !on || (Number(every) >= 1 && Number(every) <= 12 && Number(dayN) >= 1 && Number(dayN) <= 31);

function SaveTemplate({ d, onClose }: { d: VoucherDetail; onClose: () => void }) {
  const { t } = useT();
  const f = t.finance;
  const toast = useToast();
  const [name, setName] = useState(d.description ?? '');
  const [on, setOn] = useState(false); const [every, setEvery] = useState('1'); const [dayN, setDay] = useState('1');
  return (
    <FormDialog open onOpenChange={(o) => { if (!o) onClose(); }} title={f.tpl.save} description={f.tpl.saveHelp} submitLabel={t.common.save} canSubmit={name.trim().length >= 2 && recOk(on, every, dayN)}
      onSubmit={async () => { await api('POST', `/finance/entities/${d.entity.id}/templates`, { body: { name: name.trim(), fromVoucher: d.id, recurrence: on ? { everyMonths: Number(every), day: Number(dayN) } : null } }); invalidate('finance'); toast(t.common.saved, 'success'); }}>
      <TextField label={f.tpl.name} value={name} onChange={setName} maxLength={200} />
      <RecurrenceFields on={on} setOn={setOn} every={every} setEvery={setEvery} dayN={dayN} setDay={setDay} />
    </FormDialog>
  );
}

function Templates({ e, book }: { e: Entity; book: Book }) {
  const { t, fmt } = useT();
  const f = t.finance;
  const toast = useToast();
  const r = useResource((signal) => api<{ items: Template[]; due: number; can: { write: boolean } }>('GET', `/finance/entities/${e.id}/templates`, { signal }), [e.id], ['finance']);
  const [editing, setEditing] = useState<Template | null>(null);
  const total = (x: Template) => x.lines.reduce((n, l) => n.plus(D(l.debit)), new Decimal(0)).toFixed(book.decimals);
  const setActive = async (x: Template, active: boolean) => { try { await api('PUT', `/finance/templates/${x.id}`, { body: { active } }); invalidate('finance'); } catch (err) { const m = errorText(t, err); if (m) toast(m, 'danger'); } };
  return (
    <Panel flush title={f.views.templates} icon={<Repeat className="size-4" />}>
      <Loaded r={r}>{(d) => d.items.length === 0 ? <EmptyState title={f.tpl.none} hint={f.tpl.noneHelp} /> : (
        <div className="flex flex-col">
          {d.due > 0 && <div className="border-b border-line p-3" data-templates-due><Alert tone="info">{fill(f.tpl.dueN, { n: fmt.num(d.due) })}</Alert></div>}
          <table className="w-full text-sm"><thead className="bg-surface-2 text-2xs text-fg-2"><tr className="[&>th]:px-3 [&>th]:py-1.5 [&>th]:text-start [&>th]:font-medium"><th>{f.tpl.name}</th><th>{f.amount}</th><th>{f.tpl.recurrence}</th><th>{f.tpl.nextOn}</th><th /></tr></thead>
            <tbody className="divide-y divide-line">{d.items.map((x) => (
              <tr key={x.id} data-template={x.name} className={cn('[&>td]:px-3 [&>td]:py-1.5', !x.active && 'text-fg-3')}>
                <td>{x.name}{x.description && x.description !== x.name && <span className="block text-2xs text-fg-2">{x.description}</span>}</td>
                <td className="num">{money(total(x), book.decimals, fmt.num)}</td>
                <td className="text-xs">{x.recurrence ? fill(f.tpl.everyText, { m: fmt.num(x.recurrence.everyMonths), d: fmt.num(x.recurrence.day) }) : '—'}</td>
                <td className="num text-xs">{x.nextOn ? fmt.date(x.nextOn) : '—'}{x.active && x.due && <Badge tone="warning" className="ms-1">{f.tpl.due}</Badge>}{!x.active && <Badge tone="neutral" className="ms-1">{f.tpl.inactive}</Badge>}</td>
                <td className="text-end">{d.can.write && <div className="flex justify-end gap-1">
                  {x.active && <Button size="sm" variant={x.due ? 'primary' : 'secondary'} onClick={() => navigate('/finance/voucher/new', { le: e.id, template: x.id })}>{f.tpl.make}</Button>}
                  <Button size="sm" variant="ghost" onClick={() => setEditing(x)}>{f.tpl.edit}</Button>
                  <Button size="sm" variant="ghost" onClick={() => setActive(x, !x.active)}>{x.active ? f.tpl.deactivate : f.tpl.activate}</Button></div>}</td>
              </tr>))}</tbody></table>
        </div>
      )}</Loaded>
      {editing && <EditTemplate x={editing} onClose={() => setEditing(null)} />}
    </Panel>
  );
}

function EditTemplate({ x, onClose }: { x: Template; onClose: () => void }) {
  const { t } = useT();
  const f = t.finance;
  const [name, setName] = useState(x.name);
  const [on, setOn] = useState(!!x.recurrence); const [every, setEvery] = useState(String(x.recurrence?.everyMonths ?? 1)); const [dayN, setDay] = useState(String(x.recurrence?.day ?? 1));
  return (
    <FormDialog open onOpenChange={(o) => { if (!o) onClose(); }} title={f.tpl.edit} submitLabel={t.common.save} canSubmit={name.trim().length >= 2 && recOk(on, every, dayN)}
      onSubmit={async () => { await api('PUT', `/finance/templates/${x.id}`, { body: { name: name.trim(), recurrence: on ? { everyMonths: Number(every), day: Number(dayN) } : null } }); invalidate('finance'); }}>
      <TextField label={f.tpl.name} value={name} onChange={setName} maxLength={200} />
      <RecurrenceFields on={on} setOn={setOn} every={every} setEvery={setEvery} dayN={dayN} setDay={setDay} />
    </FormDialog>
  );
}

/* GL-14 (F-8): the printed voucher (the shared print layout): its lines, or a summary at the general-ledger level where
   the lines of one parent account and one side are added (never netted); the totals, in words for a rial book; and the
   signatures of the people who wrote, checked and posted it, only as far as it went */
function VoucherPrint({ d, mode, chart }: { d: VoucherDetail; mode: 'full' | 'summary'; chart: ChartRow[] }) {
  const { t, fmt, lang } = useT();
  const f = t.finance;
  const dec = d.book.decimals;
  const m = (v: string) => (D(v).gt(0) ? money(v, dec, fmt.num) : '');
  const names = new Map(chart.map((a) => [a.code, a.name]));
  const parents = chart.filter((a) => a.level === 2).map((a) => a.code).sort((a, b) => b.length - a.length);
  const parentOf = (code: string) => parents.find((p) => code.startsWith(p) && code !== p) ?? code;
  const rows = mode === 'summary' ? summarizeVoucher(d.lines, parentOf, dec).map((x) => ({ account: x.account, name: names.get(x.account) ?? null, details: '', description: '', follow: null as string | null, debit: x.debit, credit: x.credit }))
    : d.lines.map((l) => ({ account: l.account, name: l.accountName ?? names.get(l.account) ?? null, details: l.details.filter(Boolean).join(' / '), description: l.description ?? '', follow: l.followNo ?? null, debit: l.debit, credit: l.credit }));
  const total = d.lines.reduce((n, l) => n.plus(D(l.debit)), new Decimal(0));
  const when = (step: string) => { const h = [...d.history].reverse().find((x) => x.step === step); return h ? fmt.date(h.at) : ''; };
  const title = d.number ? fill(f.voucherNo, { n: fmt.num(d.number) }) : fill(f.draftNo, { n: fmt.num(d.draftNo) });
  return (
    <PrintDocument title={f.print.title} subtitle={mode === 'summary' ? f.print.summaryNote : undefined} entityId={d.entity.id} reference={title}
      meta={[{ label: f.number, value: d.number ? fmt.num(d.number) : `(${fmt.num(d.draftNo)})` }, { label: f.date, value: fmt.date(d.date) }, { label: f.state, value: f.states[d.state] }, { label: f.reference, value: d.reference }]}>
      <div data-print-voucher={mode}>
        {d.description && <p className="mb-2 text-[12px]">{d.description}</p>}
        <PrintSection>
          <table className="w-full border-collapse text-[10.5px]" data-print-lines>
            <thead><tr className="[&>th]:border [&>th]:border-black/40 [&>th]:px-1.5 [&>th]:py-1 [&>th]:text-start"><th>#</th><th>{f.code}</th><th>{f.account}</th>{mode === 'full' && <><th>{f.details}</th><th>{f.lineDescription}</th></>}<th>{f.debit}</th><th>{f.credit}</th></tr></thead>
            <tbody>{rows.map((x, i) => (
              <tr key={i} className="[&>td]:border [&>td]:border-black/40 [&>td]:px-1.5 [&>td]:py-1"><td>{fmt.num(i + 1)}</td><td dir="ltr">{x.account}</td><td>{x.name}</td>{mode === 'full' && <><td dir="ltr">{x.details}</td><td>{x.description}{x.follow && <>{x.description && ' · '}<bdi dir="ltr">#{x.follow}</bdi></>}</td></>}<td className="num">{m(x.debit)}</td><td className="num">{m(x.credit)}</td></tr>))}</tbody>
            <tfoot><tr className="font-bold [&>td]:border [&>td]:border-black/40 [&>td]:px-1.5 [&>td]:py-1"><td colSpan={mode === 'full' ? 5 : 3}>{f.total}</td><td className="num">{money(total.toFixed(dec), dec, fmt.num)}</td><td className="num">{money(total.toFixed(dec), dec, fmt.num)}</td></tr></tfoot>
          </table>
          {d.book.currency === 'IRR' && lang === 'fa' && total.gt(0) && <p className="mt-1 text-[11px]" data-print-words>{f.print.inWords}: {persianWords(total.toFixed(0))} {f.rial}</p>}
        </PrintSection>
        <PrintSignatures boxes={[
          { key: 'author', title: f.print.author, name: d.names[d.author] ?? '', date: when('draft') || when('note') },
          { key: 'checked', title: f.print.checked, name: d.checkedBy ? d.names[d.checkedBy] ?? '' : '', date: d.checkedBy ? when('check') : '' },
          { key: 'posted', title: f.print.posted, name: d.postedBy ? d.names[d.postedBy] ?? '' : '', date: d.postedAt ? fmt.date(d.postedAt) : '' },
        ]} />
      </div>
    </PrintDocument>
  );
}

/* GL-07 (F-8): every checked voucher up to a date is posted at once, oldest first, so the numbers follow the dates;
   each goes through the same checks as by hand, and the ones that cannot be posted are listed with their reason */
function PostBatch({ e, onClose }: { e: Entity; onClose: () => void }) {
  const { t, fmt } = useT();
  const f = t.finance;
  const toast = useToast();
  const [to, setTo] = useState(today());
  const ok = /^\d{4}-\d{2}-\d{2}$/.test(to);
  const waiting = useResource((signal) => (ok ? api<{ items: { id: string }[] }>('GET', `/finance/entities/${e.id}/vouchers?state=checked&to=${to}`, { signal }) : Promise.resolve({ items: [] })), [e.id, to, ok], ['finance']);
  const n = waiting.data?.items.length ?? 0;
  type Result = { posted: { id: string; number: number | null }[]; skipped: { id: string; draftNo: number; reason: string }[] };
  const [result, setResult] = useState<Result | null>(null);
  /* after posting, the dialog stays to show what was posted and what was left */
  const submitted = useRef(false);
  const reason = (r: string) => (f.batch.reasons as Record<string, string>)[r] ?? r;
  return result ? (
    <FormDialog open onOpenChange={(o) => { if (!o) onClose(); }} title={f.batch.title} submitLabel={t.common.close} onSubmit={async () => undefined}>
      <div data-batch-result className="flex flex-col gap-2 text-sm">
        <p>{fill(f.batch.done, { n: fmt.num(result.posted.length) })}</p>
        {result.skipped.length > 0 && <><p className="text-fg-2">{fill(f.batch.skippedN, { n: fmt.num(result.skipped.length) })}</p>
          <ul className="flex flex-col gap-1 text-xs">{result.skipped.map((x) => <li key={x.id}><a className="hover:underline" href={`#/finance/voucher/${x.id}`}>{fill(f.draftNo, { n: fmt.num(x.draftNo) })}</a> — {reason(x.reason)}</li>)}</ul></>}
      </div>
    </FormDialog>
  ) : (
    <FormDialog open onOpenChange={(o) => { if (!o && !submitted.current) onClose(); submitted.current = false; }} title={f.batch.title} description={f.batch.help} submitLabel={fill(f.batch.go, { n: fmt.num(n) })} canSubmit={ok && n > 0}
      onSubmit={async () => { const x = await api<Result>('POST', `/finance/entities/${e.id}/vouchers/post-batch`, { body: { to } }); invalidate('finance'); toast(fill(f.batch.done, { n: fmt.num(x.posted.length) }), 'success'); submitted.current = true; setResult(x); }}>
      <TextField label={f.batch.to} type="date" dir="ltr" value={to} onChange={setTo} />
      <p data-batch-count className="text-sm text-fg-2">{fill(f.batch.count, { n: fmt.num(n) })}</p>
    </FormDialog>
  );
}

function Vouchers({ e, book }: { e: Entity; book: Book }) {
  const { t, fmt } = useT();
  const f = t.finance;
  const route = useRoute();
  /* the filters live in the address (AUD-002): Back from a voucher, a reload or a shared link keep them */
  const get = (k: string) => route.query.get(k) ?? '';
  const state = get('state'), from = get('from'), to = get('to'), q = get('q');
  const set = (k: string, v: string) => { const next = Object.fromEntries(route.query.entries()); if (v) next[k] = v; else delete next[k]; navigate(route.path, next, { replace: true }); };
  const [text, setText] = useState(q);
  const [batch, setBatch] = useState(false);
  useEffect(() => { const h = setTimeout(() => { if (text.trim() !== q) set('q', text.trim()); }, 300); return () => clearTimeout(h); }, [text]);
  const qs = new URLSearchParams(Object.entries({ state, from, to, q }).filter(([, v]) => v)).toString();
  const r = useResource((signal) => api<{ items: { id: string; number: number | null; draftNo: number; date: string; description: string | null; reference: string | null; state: State; kind: string; total: string; author: string; reversed: boolean }[]; can: { write: boolean }; names: Record<string, string | null> }>('GET', `/finance/entities/${e.id}/vouchers?${qs}`, { signal }), [e.id, qs], ['finance']);
  return (
    <Panel flush title={f.views.vouchers} actions={<div className="flex flex-wrap items-end gap-2">
      <TextField label={f.search} value={text} onChange={setText} />
      <Range from={from} to={to} setFrom={(v) => set('from', v)} setTo={(v) => set('to', v)} />
      <select aria-label={f.state} value={state} onChange={(x) => set('state', x.target.value)} className="h-8 rounded-lg border border-line-input bg-surface px-2 text-xs"><option value="">{f.all}</option>{(['note', 'draft', 'checked', 'posted', 'void'] as const).map((s) => <option key={s} value={s}>{f.states[s]}</option>)}</select>
      {e.can.post && <Button size="sm" variant="secondary" onClick={() => setBatch(true)}><Stamp className="size-3.5" />{f.batch.open}</Button>}
      {e.can.write && <Button size="sm" onClick={() => navigate('/finance/voucher/new', { le: e.id })}><Plus className="size-3.5" />{f.newVoucher}</Button>}</div>}>
      {batch && <PostBatch e={e} onClose={() => setBatch(false)} />}
      <Loaded r={r}>{(d) => d.items.length === 0 ? <EmptyState title={f.noVouchers} /> : (
        <table className="w-full text-sm"><thead className="bg-surface-2 text-2xs text-fg-2"><tr className="[&>th]:px-3 [&>th]:py-1.5 [&>th]:text-start [&>th]:font-medium"><th>{f.number}</th><th>{f.date}</th><th>{f.description}</th><th>{f.amount}</th><th>{f.author}</th><th>{f.state}</th></tr></thead>
          <tbody className="divide-y divide-line">{d.items.map((v) => (
            <tr key={v.id} className="cursor-pointer hover:bg-surface-2/60 [&>td]:px-3 [&>td]:py-1.5" onClick={() => navigate(`/finance/voucher/${v.id}`)}>
              <td className="num"><RowLink to={`/finance/voucher/${v.id}`}>{v.number ?? <span className="text-fg-3">({fmt.num(v.draftNo)})</span>}</RowLink></td><td className="num">{fmt.date(v.date)}</td>
              <td>{v.description ?? '—'}{v.kind === 'reversal' && <Badge tone="neutral" className="ms-1">{f.reversal}</Badge>}{v.reversed && <Badge tone="warning" className="ms-1">{f.reversed}</Badge>}</td>
              <td className="num">{money(v.total, book.decimals, fmt.num)}</td><td className="text-xs text-fg-2">{d.names[v.author] ?? ''}</td><td><Badge tone={STATE_TONE[v.state]}>{f.states[v.state]}</Badge></td>
            </tr>))}</tbody></table>
      )}</Loaded>
    </Panel>
  );
}

/* ---------------------------------------------------------------- one voucher */
interface Line { account: string; details: (string | null)[]; debit: string; credit: string; currency?: string | null; fxAmount?: string | null; rate?: string | null; description?: string | null; accountName?: string | null; followNo?: string | null; followDate?: string | null }
interface VoucherDetail { id: string; entity: { id: string; name: string }; book: Book; number: number | null; draftNo: number; date: string; description: string | null; reference: string | null; state: State; kind: string; reversesId: string | null; reversedById: string | null; author: string; checkedBy: string | null; postedBy: string | null; postedAt: string | null; lines: Line[]; check: { balanced: boolean; difference: string; lines: { index: number; issue: string; level?: number }[] }; unknownDetails: string[]; periodOpen: boolean; version: number; history: { at: string; by: string; step: string; note: string | null }[]; can: { edit: boolean; steps: string[]; selfPosting: boolean; attach?: boolean; detach?: boolean }; names: Record<string, string | null>; files?: FileMeta[]; source?: { module: string; type: string } | null }

export function VoucherPage({ id }: { id: string | null }) {
  const { t } = useT();
  const f = t.finance;
  const route = useRoute();
  const le = route.query.get('le');
  /* GL-10: a new voucher may start as a copy of another (any year): its lines and descriptions, dated today */
  const copy = id ? null : route.query.get('copy');
  /* GL-16: or from a template (its lines, description and reference) */
  const tplId = id || copy ? null : route.query.get('template');
  const tpl = useResource((signal) => (tplId ? api<Template & { entity: string }>('GET', `/finance/templates/${tplId}`, { signal }) : Promise.resolve(null)), [tplId], ['finance']);
  const r = useResource((signal) => (id || copy ? api<VoucherDetail>('GET', `/finance/vouchers/${id ?? copy}`, { signal }) : Promise.resolve(null)), [id, copy], ['finance']);
  return (
    <Shell crumbs={[{ label: f.title, path: '/finance' }, { label: id ? (r.data?.number ? fill(f.voucherNo, { n: String(r.data.number) }) : fill(f.draftNo, { n: String(r.data?.draftNo ?? '') })) : f.newVoucher }]}>
      <Loaded r={r}>{(d) => tplId ? <Loaded r={tpl}>{(x) => x && <VoucherEditor key={`tpl-${x.id}`} d={null} le={x.entity} template={x} />}</Loaded> : copy && d ? <VoucherEditor key={`copy-${copy}`} d={null} from={d} le={d.entity.id} /> : d || le ? <VoucherEditor key={d?.version ?? 0} d={d} le={d?.entity.id ?? le ?? ''} /> : <PickEntity />}</Loaded>
    </Shell>
  );
}

/* a new voucher opened without its legal entity (a bookmark, a link): take the only one the person may write in, or
   ask which (DEF-013: saving used to go to an address without an entity) */
function PickEntity() {
  const { t } = useT();
  const f = t.finance;
  const r = useResource((signal) => api<{ items: Entity[] }>('GET', '/finance/entities', { signal }), [], ['finance']);
  const writable = (r.data?.items ?? []).filter((e) => e.book && e.can.write);
  useEffect(() => { if (writable.length === 1) navigate(`/finance/voucher/new?le=${writable[0]!.id}`, undefined, { replace: true }); }, [writable.length]);
  return (
    <Loaded r={r}>{() => writable.length === 1 ? null : (
      <Panel className="mt-5" title={f.newVoucher}>
        {writable.length === 0 ? <EmptyState title={f.notSetUp} /> : <div className="flex flex-wrap gap-2">{writable.map((e) => <Button key={e.id} variant="secondary" onClick={() => navigate(`/finance/voucher/new?le=${e.id}`, undefined, { replace: true })}>{e.name}</Button>)}</div>}
      </Panel>)}</Loaded>
  );
}

/* GL-28 (F-8): a rial amount is read back in toman (and in words in Persian), so a toman typed where rials are meant is
   seen at once; nothing is changed or guessed, it is only shown */
function RialHint({ value, words }: { value: string; words?: boolean }) {
  const { t, fmt, lang } = useT();
  const v = value.replace(/[,٬\s]/g, '');
  const tm = rialToToman(v);
  if (!tm || v === '0') return null;
  const w = words && lang === 'fa' ? persianWords(v) : null;
  return (
    <span className="block text-2xs text-fg-3" data-rial-hint>
      {`= ${fmt.num(Number(tm.toman))}${tm.rest !== '0' ? `٫${tm.rest}` : ''} ${t.finance.toman}`}
      {w && <span className="block text-fg-2">{w} {t.finance.rial}</span>}
    </span>
  );
}

function VoucherEditor({ d, le, from, template }: { d: VoucherDetail | null; le: string; from?: VoucherDetail; template?: Template }) {
  const { t, fmt } = useT();
  const f = t.finance;
  const toast = useToast();
  const chart = useResource((signal) => api<{ items: ChartRow[]; book: Book }>('GET', `/finance/entities/${le}/accounts`, { signal }), [le], ['finance']);
  const details = useResource((signal) => api<{ items: { code: string; name: string; active: boolean }[] }>('GET', `/finance/entities/${le}/details`, { signal }), [le], ['finance']);
  const descs = useResource((signal) => api<{ voucher: string[]; line: string[] }>('GET', `/finance/entities/${le}/descriptions`, { signal }), [le], ['finance']);
  const src = d ?? from ?? (template ? { description: template.description, lines: template.lines.map((l) => ({ ...l, details: l.details ?? [null, null, null, null] })) as Line[] } : null);
  const [date, setDate] = useState(d?.date ?? today());
  const [description, setDescription] = useState(src?.description ?? '');
  const [reference, setReference] = useState(d?.reference ?? template?.reference ?? '');
  const [files, setFiles] = useState<string[]>(d?.files?.map((x) => x.id) ?? []);
  const [meta, setMeta] = useState<Record<string, FileMeta>>(Object.fromEntries((d?.files ?? []).map((x) => [x.id, x])));
  const [lines, setLines] = useState<Line[]>(src?.lines.map((l) => ({ ...l, details: [...l.details, null, null, null, null].slice(0, 4) })) ?? [{ account: '', details: [null, null, null, null], debit: '', credit: '' }, { account: '', details: [null, null, null, null], debit: '', credit: '' }]);
  const [note, setNote] = useState('');
  const edit = !d || d.can.edit;
  const book = d?.book ?? chart.data?.book;
  const dec = book?.decimals ?? 0;
  const rial = book?.currency === 'IRR';
  const acc = useMemo(() => new Map((chart.data?.items ?? []).map((a) => [a.code, a])), [chart.data]);
  const leafs = useMemo(() => (chart.data?.items ?? []).filter((a) => a.postable && a.active), [chart.data]);
  const dr = lines.reduce((n, l) => n.plus(D(l.debit)), new Decimal(0));
  const cr = lines.reduce((n, l) => n.plus(D(l.credit)), new Decimal(0));
  const set = (i: number, p: Partial<Line>) => setLines((x) => x.map((l, j) => (j === i ? { ...l, ...p } : l)));
  const body = (state?: 'note' | 'draft') => ({ date, description: description.trim() || null, reference: reference.trim() || null, state, expectedVersion: d?.version, ...(template && !d ? { templateId: template.id } : {}),
    lines: lines.filter((l) => l.account || D(l.debit).gt(0) || D(l.credit).gt(0)).map((l) => ({ account: l.account.trim(), details: l.details.map((x) => x?.trim() || null), debit: D(l.debit).toString(), credit: D(l.credit).toString(), currency: l.currency || null, fxAmount: l.fxAmount ? D(l.fxAmount).toString() : null, rate: l.rate ? D(l.rate).toString() : null, description: l.description?.trim() || null, followNo: l.followNo?.trim() || null, followDate: l.followNo?.trim() && l.followDate ? l.followDate : null })) });
  const save = async (state: 'note' | 'draft') => {
    try {
      if (d) await api('PUT', `/finance/vouchers/${d.id}`, { body: body() });
      else {
        const x = await api<{ id: string }>('POST', `/finance/entities/${le}/vouchers`, { body: body(state) });
        if (files.length) await api('PUT', `/finance/vouchers/${x.id}/files`, { body: { fileIds: files } });
        navigate(`/finance/voucher/${x.id}`, undefined, { replace: true });
      }
      invalidate('finance'); toast(t.common.saved, 'success');
    } catch (x) { const m = errorText(t, x); if (m) toast(m, 'danger'); }
  };
  /* A-01: one step at a time (a double click on Reverse or Post sent two) */
  const [stepping, setStepping] = useState(false);
  const step = async (s: string) => {
    if (stepping) return;
    setStepping(true);
    try { const x = await api<{ number: number | null; reversalId: string | null }>('POST', `/finance/vouchers/${d!.id}/step`, { body: { step: s, note: note.trim() || null, expectedVersion: d!.version } }); invalidate('finance'); if (s === 'reverse' && x.reversalId) navigate(`/finance/voucher/${x.reversalId}`); }
    catch (x) { const m = errorText(t, x); if (m) toast(m, 'danger'); } finally { setStepping(false); }
  };
  /* GL-12: on a saved voucher the files are filed at once; a posted voucher keeps the ones it has */
  const changeFiles = async (ids: string[]) => {
    const before = files; setFiles(ids);
    if (!d) return;
    try { await api('PUT', `/finance/vouchers/${d.id}/files`, { body: { fileIds: ids } }); toast(t.common.saved, 'success'); }
    catch (x) { setFiles(before); const m = errorText(t, x); if (m) toast(m, 'danger'); }
  };
  const kept = d && !d.can.detach ? files : [];
  const viewLabel = useViewLabel();
  /* GL-14: the voucher on A4, line by line or in summary at the general-ledger level */
  const [printMode, setPrintMode] = useState<'full' | 'summary'>('full');
  const [saving, setSaving] = useState(false);
  const printAs = (m: 'full' | 'summary') => { setPrintMode(m); setTimeout(() => window.print(), 50); };
  const srcView = d?.source ? sourceView(d.source.type) : null;
  const attach = !d || !!d.can.attach;
  const issueOf = (i: number) => d?.check.lines.filter((x) => x.index === i).map((x) => (f.issues as Record<string, string>)[x.issue] ?? x.issue).join('، ');
  const inp = 'h-8 w-full rounded-lg border border-line-input bg-surface px-2 text-sm disabled:bg-surface-2';
  return (
    <div className="flex flex-col gap-4 pt-5">
      <CaseHero className="mb-0" reference={d?.entity.name ?? f.title}
        title={d ? (d.number ? fill(f.voucherNo, { n: fmt.num(d.number) }) : fill(f.draftNo, { n: fmt.num(d.draftNo) })) : f.newVoucher}
        tone={!d ? 'accent' : d.state === 'posted' ? 'success' : d.state === 'void' ? 'neutral' : 'accent'}
        chips={<>{d && <Badge tone={STATE_TONE[d.state]}>{f.states[d.state]}</Badge>}
          {d?.kind === 'reversal' && d.reversesId && <a className="text-xs font-semibold text-accent-text hover:underline" href={`#/finance/voucher/${d.reversesId}`}>{f.reversalOf}</a>}
          {d?.reversedById && <a className="text-xs font-semibold text-warning hover:underline" href={`#/finance/voucher/${d.reversedById}`}>{f.reversedBy}</a>}
          {srcView && <a data-voucher-source className="text-xs font-semibold text-accent-text hover:underline" href={srcView === 'petty' ? href('/petty-cash') : href('/finance', { le, v: srcView })}>{fill(f.fromSource, { s: viewLabel(srcView) })}</a>}</>} />
      {d && !d.periodOpen && d.state !== 'posted' && <Alert tone="warning">{f.periodClosed}</Alert>}
      {d?.can.selfPosting && <Alert tone="info">{f.selfPosting}</Alert>}
      {template && <div data-from-template><Alert tone="info">{fill(f.tpl.fromTemplate, { n: template.name })}</Alert></div>}
      {from && <div data-copied-from><Alert tone="info">{fill(f.copiedFrom, { n: from.number ? fill(f.voucherNo, { n: fmt.num(from.number) }) : fill(f.draftNo, { n: fmt.num(from.draftNo) }) })}</Alert></div>}
      <div className="grid gap-3 sm:grid-cols-[180px_1fr_200px]">
        <TextField label={f.date} type="date" dir="ltr" value={date} onChange={setDate} />
        <TextField label={f.description} value={description} onChange={setDescription} maxLength={1000} optional list="fin-desc" />
        <TextField label={f.reference} value={reference} onChange={setReference} maxLength={120} optional />
      </div>
      <datalist id="fin-desc">{(descs.data?.voucher ?? []).map((x) => <option key={x} value={x} />)}</datalist>
      <datalist id="fin-line-desc">{(descs.data?.line ?? []).map((x) => <option key={x} value={x} />)}</datalist>
      <datalist id="fin-accounts">{leafs.map((a) => <option key={a.code} value={a.code}>{a.name}</option>)}</datalist>
      <datalist id="fin-details">{(details.data?.items ?? []).filter((x) => x.active).map((x) => <option key={x.code} value={x.code}>{x.name}</option>)}</datalist>
      <Panel flush title={f.lines}>
        <div className="overflow-x-auto scroll-thin"><table className="w-full min-w-[900px] text-sm">
          <thead className="bg-surface-2 text-2xs text-fg-2"><tr className="[&>th]:px-2 [&>th]:py-1.5 [&>th]:text-start [&>th]:font-medium"><th className="w-8">#</th><th className="w-56">{f.account}</th><th>{f.details}</th><th className="w-36">{f.debit}</th><th className="w-36">{f.credit}</th><th>{f.lineDescription}</th><th className="w-8" /></tr></thead>
          <tbody className="divide-y divide-line">{lines.map((l, i) => {
            const a = acc.get(l.account);
            const issue = issueOf(i);
            return (
              <tr key={i} className={cn('align-top [&>td]:px-2 [&>td]:py-1.5', issue && 'bg-danger-soft/30')}>
                <td className="num pt-3 text-xs text-fg-2">{fmt.num(i + 1)}</td>
                <td><input list="fin-accounts" aria-label={f.account} disabled={!edit} dir="ltr" value={l.account} onChange={(x) => set(i, { account: x.target.value.replace(/\D/g, '') })} className={inp} />
                  <span className="block truncate text-2xs text-fg-2">{a?.name ?? l.accountName ?? (l.account ? f.unknownAccount : '')}</span>
                  {issue && <span className="block text-2xs text-danger">{issue}</span>}</td>
                <td><div className="grid grid-cols-4 gap-1">{[0, 1, 2, 3].map((k) => (
                  <input key={k} list="fin-details" aria-label={fill(f.detailN, { n: String(k + 1) })} placeholder={a?.details[k] === 'required' ? `${k + 1}*` : a?.details[k] === 'none' ? '—' : String(k + 1)} disabled={!edit || a?.details[k] === 'none'} dir="ltr" value={l.details[k] ?? ''} onChange={(x) => set(i, { details: l.details.map((v, j) => (j === k ? x.target.value || null : v)) })} className={cn(inp, a?.details[k] === 'required' && !l.details[k] && 'border-warning')} />))}</div>
                  {edit && <button type="button" className="mt-1 text-2xs text-accent hover:underline" onClick={() => set(i, { currency: l.currency ? null : 'EUR' })}>{l.currency ? f.noFx : f.fx}</button>}
                  {l.currency && <div className="mt-1 grid grid-cols-3 gap-1">
                    <input aria-label={f.currency} disabled={!edit} dir="ltr" value={l.currency} onChange={(x) => set(i, { currency: x.target.value.toUpperCase().slice(0, 3) })} className={inp} />
                    <input aria-label={f.fxAmount} placeholder={f.fxAmount} disabled={!edit} dir="ltr" value={l.fxAmount ?? ''} onChange={(x) => { const fxA = x.target.value; set(i, { fxAmount: fxA, ...(l.rate ? (l.credit && D(l.credit).gt(0) ? { credit: D(fxA).times(D(l.rate)).toFixed(dec) } : { debit: D(fxA).times(D(l.rate)).toFixed(dec) }) : {}) }); }} className={inp} />
                    <input aria-label={f.rate} placeholder={f.rate} disabled={!edit} dir="ltr" value={l.rate ?? ''} onChange={(x) => { const rt = x.target.value; set(i, { rate: rt, ...(l.fxAmount ? (l.credit && D(l.credit).gt(0) ? { credit: D(l.fxAmount).times(D(rt)).toFixed(dec) } : { debit: D(l.fxAmount).times(D(rt)).toFixed(dec) }) : {}) }); }} className={inp} />
                  </div>}</td>
                <td><input aria-label={f.debit} disabled={!edit} inputMode="decimal" dir="ltr" value={l.debit === '0' ? '' : l.debit} onChange={(x) => set(i, { debit: x.target.value, ...(x.target.value ? { credit: '' } : {}) })} className={cn(inp, 'num')} />{rial && l.debit && <RialHint value={l.debit} />}</td>
                <td><input aria-label={f.credit} disabled={!edit} inputMode="decimal" dir="ltr" value={l.credit === '0' ? '' : l.credit} onChange={(x) => set(i, { credit: x.target.value, ...(x.target.value ? { debit: '' } : {}) })} className={cn(inp, 'num')} />{rial && l.credit && <RialHint value={l.credit} />}</td>
                <td><input list="fin-line-desc" aria-label={f.lineDescription} disabled={!edit} value={l.description ?? ''} onChange={(x) => set(i, { description: x.target.value })} className={inp} />
                  {/* GL-05: a tracking number and date to follow one matter (a cheque, a bill of lading, an instalment) across vouchers */}
                  {l.followNo !== undefined && l.followNo !== null ? <div className="mt-1 grid grid-cols-[1fr_130px] gap-1" data-follow>
                    <input aria-label={f.followNo} placeholder={f.followNo} disabled={!edit} dir="ltr" maxLength={40} value={l.followNo} onChange={(x) => set(i, { followNo: x.target.value })} className={inp} />
                    <input aria-label={f.followDate} type="date" disabled={!edit} dir="ltr" value={l.followDate ?? ''} onChange={(x) => set(i, { followDate: x.target.value || null })} className={inp} />
                  </div> : edit && <button type="button" className="mt-1 text-2xs text-accent hover:underline" onClick={() => set(i, { followNo: '' })}>{f.addFollow}</button>}</td>
                <td>{edit && lines.length > 2 && <Button size="icon-sm" variant="ghost" aria-label={t.common.remove} onClick={() => setLines((x) => x.filter((_, j) => j !== i))}><Trash2 className="size-3.5" /></Button>}</td>
              </tr>
            );
          })}</tbody>
          <tfoot className="bg-surface-2 text-sm font-medium"><tr className="[&>td]:px-2 [&>td]:py-2">
            <td colSpan={3}>{edit && <Button size="sm" variant="secondary" onClick={() => setLines((x) => [...x, { account: '', details: [null, null, null, null], debit: '', credit: '' }])}><Plus className="size-3.5" />{f.addLine}</Button>}</td>
            <td className="num">{fmt.num(Number(dr.toFixed(dec)))}{rial && dr.gt(0) && <RialHint value={dr.toFixed(0)} words />}</td><td className="num">{fmt.num(Number(cr.toFixed(dec)))}{rial && cr.gt(0) && <RialHint value={cr.toFixed(0)} words />}</td>
            <td colSpan={2}>{dr.eq(cr) && dr.gt(0) ? <Badge tone="success">{f.balanced}</Badge> : <Badge tone="danger">{fill(f.difference, { n: fmt.num(Number(dr.minus(cr).abs().toFixed(dec))) })}</Badge>}</td>
          </tr></tfoot>
        </table></div>
      </Panel>
      {d && d.unknownDetails.length > 0 && <Alert tone="warning">{fill(f.unknownDetails, { c: d.unknownDetails.join('، ') })}</Alert>}
      <div className="flex flex-wrap items-center gap-2">
        {edit && <Button variant="secondary" onClick={() => save('note')} disabled={!!d && d.state === 'draft'}>{d ? t.common.save : f.saveNote}</Button>}
        {edit && !d && <Button onClick={() => save('draft')}>{f.saveDraft}</Button>}
        {d && edit && d.state === 'draft' && <Button variant="secondary" onClick={() => save('draft')}>{t.common.save}</Button>}
        {d?.can.steps.map((s) => <Button key={s} variant={s === 'post' || s === 'check' || s === 'draft' ? 'primary' : 'ghost'} disabled={stepping || (s === 'post' && d.can.selfPosting)} data-step={s} onClick={() => void step(s)}>{(f.steps as Record<string, string>)[s]}</Button>)}
        {d && <Button variant="ghost" className="ms-auto" onClick={() => printAs('full')}><Printer className="size-3.5" />{f.print.full}</Button>}
        {d && <Button variant="ghost" onClick={() => printAs('summary')}>{f.print.summary}</Button>}
        {d && d.can.attach && <Button variant="ghost" onClick={() => setSaving(true)}><BookmarkPlus className="size-3.5" />{f.tpl.save}</Button>}
        {d && d.can.attach && <Button variant="ghost" onClick={() => navigate(`/finance/voucher/new?le=${le}&copy=${d.id}`)}><Copy className="size-3.5" />{f.copyVoucher}</Button>}
        {d?.can.steps.includes('reverse') && <TextField label={f.reverseWhy} value={note} onChange={setNote} maxLength={1000} optional />}
      </div>
      {d && <VoucherPrint d={d} mode={printMode} chart={chart.data?.items ?? []} />}
      {d && saving && <SaveTemplate d={d} onClose={() => setSaving(false)} />}
      {(attach || files.length > 0) && <Panel title={f.attachments} icon={<Paperclip className="size-4" />}><div data-voucher-files className="flex flex-col gap-2">
        <p className="text-xs text-fg-2">{kept.length ? f.evidenceKept : d ? f.attachmentsHelp : f.attachOnSave}</p>
        {attach ? <FilesInput value={files} onChange={changeFiles} meta={meta} onMeta={(m) => setMeta((x) => ({ ...x, [m.id]: m }))} max={20} locked={kept} compact href={d ? (fid) => `/api/v1/finance/vouchers/${d.id}/files/${fid}` : undefined} />
          : <ul className="flex flex-wrap gap-2 text-xs">{files.map((fid) => <li key={fid}><a className="hover:underline" href={`/api/v1/finance/vouchers/${d!.id}/files/${fid}`} download={meta[fid]?.name}>{meta[fid]?.name}</a></li>)}</ul>}
      </div></Panel>}
      {d && d.history.length > 0 && <Panel title={f.history}><ol className="flex flex-col gap-1 text-xs">{d.history.map((h, i) => <li key={i}><span className="num text-fg-2">{fmt.dateTime(h.at)}</span>{fmt.sep}{(f.steps as Record<string, string>)[h.step] ?? (f.states as Record<string, string>)[h.step] ?? h.step}{fmt.sep}{d.names[h.by] ?? '—'}{h.note && <span className="text-fg-2"> — {h.note}</span>}</li>)}</ol></Panel>}
    </div>
  );
}

/* ---------------------------------------------------------------- chart, details, periods */
function Chart({ e }: { e: Entity }) {
  const { t } = useT();
  const f = t.finance;
  const r = useResource((signal) => api<{ items: ChartRow[]; can: { chart: boolean } }>('GET', `/finance/entities/${e.id}/accounts`, { signal }), [e.id], ['finance']);
  const [q, setQ] = useState('');
  const [dlg, setDlg] = useState<ChartRow | 'new' | null>(null);
  return (
    <Loaded r={r}>{(d) => {
      const rows = d.items.filter((a) => !q || a.code.startsWith(q) || a.name.includes(q));
      return (
        <Panel flush title={f.views.chart} actions={<div className="flex gap-2"><input aria-label={f.search} placeholder={f.search} value={q} onChange={(x) => setQ(x.target.value)} className="h-8 w-48 rounded-lg border border-line-input bg-surface px-2 text-xs" />{d.can.chart && <Button size="sm" onClick={() => setDlg('new')}><Plus className="size-3.5" />{f.addAccount}</Button>}</div>}>
          <ul className="max-h-[60vh] divide-y divide-line overflow-y-auto scroll-thin">{rows.map((a) => (
            <li key={a.code} className={cn('flex items-center gap-2 px-3 py-1.5 text-sm', !a.active && 'opacity-50')} style={{ paddingInlineStart: `${12 + (a.level - 1) * 20}px` }}>
              <span className="num w-20 text-xs text-fg-2" dir="ltr">{a.code}</span><span className={cn('flex-1', a.level < 3 && 'font-medium')}>{a.name}</span>
              {a.postable && a.details.some((x) => x === 'required') && <span className="text-2xs text-fg-2">{f.detailsRequired}</span>}
              {a.used && <Badge tone="neutral">{f.used}</Badge>}
              {d.can.chart && <Button size="sm" variant="ghost" onClick={() => setDlg(a)}>{t.common.edit}</Button>}
            </li>))}</ul>
          {dlg && <AccountDialog e={e} a={dlg === 'new' ? null : dlg} onClose={() => setDlg(null)} />}
        </Panel>
      );
    }}</Loaded>
  );
}

function AccountDialog({ e, a, onClose }: { e: Entity; a: ChartRow | null; onClose: () => void }) {
  const { t } = useT();
  const f = t.finance;
  const [code, setCode] = useState(a?.code ?? '');
  const [name, setName] = useState(a?.name ?? '');
  const [active, setActive] = useState(a?.active ?? true);
  const [details, setDetails] = useState<('required' | 'optional' | 'none')[]>(a?.details?.length === 4 ? a.details : ['optional', 'optional', 'optional', 'optional']);
  return (
    <FormDialog open onOpenChange={(v) => { if (!v) onClose(); }} title={a ? `${a.code} ${a.name}` : f.addAccount} description={f.accountHelp} submitLabel={t.common.save} canSubmit={/^\d{1,20}$/.test(code) && name.trim().length >= 2}
      onSubmit={async () => { await api('PUT', `/finance/entities/${e.id}/accounts`, { body: { code, name: name.trim(), active, details } }); invalidate('finance'); }}>
      <div className="grid gap-3 sm:grid-cols-[140px_1fr]"><TextField label={f.code} value={code} onChange={(v) => setCode(v.replace(/\D/g, ''))} dir="ltr" />{/* the code of an account is fixed once created */}<TextField label={f.name} value={name} onChange={setName} maxLength={300} /></div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">{[0, 1, 2, 3].map((k) => <SelectField key={k} label={fill(f.detailN, { n: String(k + 1) })} value={details[k]!} onChange={(v) => setDetails((x) => x.map((y, j) => (j === k ? v as 'required' | 'optional' | 'none' : y)))} options={(['optional', 'required', 'none'] as const).map((u) => ({ value: u, label: f.uses[u] }))} />)}</div>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={active} onChange={(x) => setActive(x.target.checked)} />{f.active}</label>
    </FormDialog>
  );
}

function Details({ e }: { e: Entity }) {
  const { t } = useT();
  const f = t.finance;
  const r = useResource((signal) => api<{ items: { code: string; name: string; type: string; nationalId: string | null; active: boolean }[]; can: { chart: boolean } }>('GET', `/finance/entities/${e.id}/details`, { signal }), [e.id], ['finance']);
  const [open, setOpen] = useState(false);
  return (
    <Loaded r={r}>{(d) => (
      <Panel flush title={f.views.details} actions={(e.can.write || e.can.chart) && <Button size="sm" onClick={() => setOpen(true)}><Plus className="size-3.5" />{f.addDetail}</Button>}>
        <p className="border-b border-line px-3 py-2 text-xs text-fg-2">{f.detailsHelp}</p>
        {d.items.length === 0 ? <EmptyState title={f.noDetails} /> : <ul className="divide-y divide-line">{d.items.map((x) => (
          <li key={x.code} className="flex items-center gap-2 px-3 py-1.5 text-sm"><span className="num w-24 text-xs text-fg-2" dir="ltr">{x.code}</span><span className="flex-1">{x.name}</span><Badge tone="neutral">{(f.detailTypes as Record<string, string>)[x.type]}</Badge>{x.nationalId && <span className="num text-2xs text-fg-2" dir="ltr">{x.nationalId}</span>}</li>))}</ul>}
        {open && <DetailDialog e={e} onClose={() => setOpen(false)} />}
      </Panel>
    )}</Loaded>
  );
}

function DetailDialog({ e, onClose }: { e: Entity; onClose: () => void }) {
  const { t } = useT();
  const f = t.finance;
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [type, setType] = useState('party');
  const [nid, setNid] = useState('');
  return (
    <FormDialog open onOpenChange={(v) => { if (!v) onClose(); }} title={f.addDetail} submitLabel={t.common.save} canSubmit={/^[A-Za-z0-9._-]{1,20}$/.test(code) && name.trim().length >= 2}
      onSubmit={async () => { await api('PUT', `/finance/entities/${e.id}/details`, { body: { code, name: name.trim(), type, nationalId: nid.trim() || null } }); invalidate('finance'); }}>
      <div className="grid gap-3 sm:grid-cols-2">
        <TextField label={f.code} value={code} onChange={setCode} maxLength={20} dir="ltr" />
        <SelectField label={f.detailType} value={type} onChange={setType} options={(['party', 'bank', 'project', 'unit', 'cost-center', 'employee', 'asset', 'other'] as const).map((k) => ({ value: k, label: f.detailTypes[k] }))} />
      </div>
      <TextField label={f.name} value={name} onChange={setName} maxLength={300} />
      <TextField label={f.nationalId} value={nid} onChange={setNid} maxLength={40} dir="ltr" optional />
    </FormDialog>
  );
}

function Periods({ e }: { e: Entity }) {
  const { t, fmt } = useT();
  const f = t.finance;
  const toast = useToast();
  const r = useResource((signal) => api<{ items: { id: string; year: number; startsOn: string; endsOn: string; state: string; lastNumber: number; periods: { id: string; no: number; from: string; to: string; state: string }[] }[]; can: { period: boolean } }>('GET', `/finance/entities/${e.id}/years`, { signal }), [e.id], ['finance']);
  const [reopen, setReopen] = useState<string | null>(null);
  const act = async (pid: string, close: boolean, reason: string | null) => { try { await api('POST', `/finance/entities/${e.id}/periods/${pid}`, { body: { close, reason } }); invalidate('finance'); } catch (x) { const m = errorText(t, x); if (m) toast(m, 'danger'); } };
  return (
    <Loaded r={r}>{(d) => (
      <div className="flex flex-col gap-4">
        {d.can.period && <Button size="sm" variant="secondary" className="self-start" onClick={async () => { try { await api('POST', `/finance/entities/${e.id}/years`); invalidate('finance'); } catch (x) { const m = errorText(t, x); if (m) toast(m, 'danger'); } }}><Plus className="size-3.5" />{f.addYear}</Button>}
        {d.items.map((y) => (
          <Panel key={y.id} title={fill(f.yearTitle, { y: String(y.year) })} actions={<span className="text-2xs text-fg-2">{fmt.date(y.startsOn)} – {fmt.date(y.endsOn)}{fmt.sep}{fill(f.lastNumber, { n: fmt.num(y.lastNumber) })}</span>}>
            <ul className="grid gap-2 sm:grid-cols-3 lg:grid-cols-4">{y.periods.map((p) => (
              <li key={p.id} className="flex items-center gap-2 rounded-md border border-line px-2 py-1.5 text-xs">
                {p.state === 'closed' ? <Lock className="size-3.5 text-fg-2" /> : <LockOpen className="size-3.5 text-success" />}
                <span className="flex-1">{fill(f.periodN, { n: fmt.num(p.no) })}<span className="block text-2xs text-fg-2">{fmt.date(p.from)} – {fmt.date(p.to)}</span></span>
                {d.can.period && y.state !== 'closed' && (p.state === 'open' ? <Button size="sm" variant="ghost" onClick={() => act(p.id, true, null)}>{f.close}</Button> : <Button size="sm" variant="ghost" onClick={() => setReopen(p.id)}>{f.reopen}</Button>)}
              </li>))}</ul>
            <YearClosing le={e.id} yearId={y.id} />
          </Panel>
        ))}
        {reopen && <ReopenDialog onClose={() => setReopen(null)} onSubmit={(why) => act(reopen, false, why)} />}
      </div>
    )}</Loaded>
  );
}

function ReopenDialog({ onClose, onSubmit }: { onClose: () => void; onSubmit: (why: string) => Promise<void> }) {
  const { t } = useT();
  const [why, setWhy] = useState('');
  return (
    <FormDialog open onOpenChange={(v) => { if (!v) onClose(); }} title={t.finance.reopen} description={t.finance.reopenHelp} submitLabel={t.finance.reopen} canSubmit={why.trim().length >= 3} onSubmit={() => onSubmit(why.trim())}>
      <TextField label={t.finance.reason} value={why} onChange={setWhy} maxLength={1000} autoFocus />
    </FormDialog>
  );
}

/* ---------------------------------------------------------------- reports */
function Range({ from, to, setFrom, setTo }: { from: string; to: string; setFrom: (v: string) => void; setTo: (v: string) => void }) {
  const { t } = useT();
  return <div className="flex flex-wrap gap-2"><TextField label={t.finance.from} type="date" dir="ltr" value={from} onChange={setFrom} /><TextField label={t.finance.to} type="date" dir="ltr" value={to} onChange={setTo} /></div>;
}
const yearStart = () => { const d = new Date(); const y = d.getMonth() > 2 || (d.getMonth() === 2 && d.getDate() >= 21) ? d.getFullYear() : d.getFullYear() - 1; return `${y}-03-21`; };

function Trial({ e, book }: { e: Entity; book: Book }) {
  const { t, fmt } = useT();
  const f = t.finance;
  const [from, setFrom] = useState(book.calendar === 'persian' ? yearStart() : `${new Date().getFullYear()}-01-01`);
  const [to, setTo] = useState(today());
  const [level, setLevel] = useState('3');
  const [cols, setCols] = useState<'4' | '6' | '8'>('6');
  const r = useResource((signal) => api<{ rows: { code: string; name: string | null; level: number; openingDebit: string; openingCredit: string; debit: string; credit: string; closingDebit: string; closingCredit: string }[] }>('GET', `/finance/entities/${e.id}/trial?from=${from}&to=${to}&level=${level}`, { signal }), [e.id, from, to, level], ['finance']);
  const m = (v: string) => money(v, book.decimals, fmt.num);
  return (
    <Panel flush title={f.views.trial} icon={<Calculator className="size-4" />} actions={<div className="flex items-end gap-2"><Range from={from} to={to} setFrom={setFrom} setTo={setTo} />
      <SelectField label={f.level} value={level} onChange={setLevel} options={[{ value: '1', label: f.levels[0]! }, { value: '2', label: f.levels[1]! }, { value: '3', label: f.levels[2]! }]} />
      <Segmented ariaLabel={f.columns} value={cols} onChange={(v) => setCols(v as '4' | '6' | '8')} options={[{ value: '4', label: f.cols4 }, { value: '6', label: f.cols6 }, { value: '8', label: f.cols8 }]} /></div>}>
      <Loaded r={r}>{(d) => {
        const leaf = d.rows.filter((x) => x.level === Number(level));
        const s = (k: keyof (typeof leaf)[number]) => leaf.reduce((n, x) => n.plus(D(x[k] as string)), new Decimal(0)).toFixed(book.decimals);
        /* GL-22, eight columns: the opening balance, the period's movement, their total (the turnover to date) and the closing balance */
        const opening = cols !== '4';
        const eight = cols === '8';
        const sum = (a: string, b: string) => D(a).plus(D(b)).toFixed(book.decimals);
        return d.rows.length === 0 ? <EmptyState title={f.noPosted} /> : (
          <div className="overflow-x-auto scroll-thin"><table className={cn('w-full text-sm', eight ? 'min-w-[1100px]' : 'min-w-[800px]')} data-trial-cols={cols}>
            <thead className="bg-surface-2 text-2xs text-fg-2"><tr className="[&>th]:px-3 [&>th]:py-1.5 [&>th]:text-start [&>th]:font-medium"><th>{f.account}</th>{opening && <><th>{f.openingDebit}</th><th>{f.openingCredit}</th></>}<th>{eight ? f.periodDebit : f.debit}</th><th>{eight ? f.periodCredit : f.credit}</th>{eight && <><th>{f.turnoverDebit}</th><th>{f.turnoverCredit}</th></>}<th>{f.closingDebit}</th><th>{f.closingCredit}</th></tr></thead>
            <tbody className="divide-y divide-line">{d.rows.filter((x) => x.level <= Number(level)).map((x) => (
              <tr key={x.code} className={cn('[&>td]:px-3 [&>td]:py-1', x.level < Number(level) && 'bg-surface-2/40 font-medium')}>
                <td style={{ paddingInlineStart: `${12 + (x.level - 1) * 16}px` }}><a className="hover:underline" href={`#/finance?le=${e.id}&v=ledger&account=${x.code}&from=${from}&to=${to}`} data-trial-account={x.code}><span className="num inline-block text-xs text-fg-2" dir="ltr">{x.code}</span> {x.name}</a></td>
                {opening && <><td className="num">{m(x.openingDebit)}</td><td className="num">{m(x.openingCredit)}</td></>}<td className="num">{m(x.debit)}</td><td className="num">{m(x.credit)}</td>{eight && <><td className="num" data-turnover="debit">{m(sum(x.openingDebit, x.debit))}</td><td className="num" data-turnover="credit">{m(sum(x.openingCredit, x.credit))}</td></>}<td className="num">{m(x.closingDebit)}</td><td className="num">{m(x.closingCredit)}</td>
              </tr>))}</tbody>
            <tfoot className="bg-surface-2 font-medium"><tr className="[&>td]:px-3 [&>td]:py-1.5"><td>{f.total}</td>{opening && <><td className="num">{m(s('openingDebit'))}</td><td className="num">{m(s('openingCredit'))}</td></>}<td className="num">{m(s('debit'))}</td><td className="num">{m(s('credit'))}</td>{eight && <><td className="num" data-turnover="debit">{m(sum(s('openingDebit'), s('debit')))}</td><td className="num" data-turnover="credit">{m(sum(s('openingCredit'), s('credit')))}</td></>}<td className="num">{m(s('closingDebit'))}</td><td className="num">{m(s('closingCredit'))}</td></tr></tfoot>
          </table></div>
        );
      }}</Loaded>
    </Panel>
  );
}

function Ledger({ e, book }: { e: Entity; book: Book }) {
  const { t, fmt } = useT();
  const f = t.finance;
  const route = useRoute();
  /* opened from the trial balance: the account and the range come with the link */
  const [account, setAccount] = useState(route.query.get('account') ?? '');
  const [from, setFrom] = useState(route.query.get('from') ?? (book.calendar === 'persian' ? yearStart() : `${new Date().getFullYear()}-01-01`));
  const [to, setTo] = useState(route.query.get('to') ?? today());
  const [follow, setFollow] = useState(route.query.get('follow') ?? '');
  const ok = /^\d{1,20}$/.test(account);
  const r = useResource((signal) => (ok ? api<{ opening: string; closing: string; rows: { voucherId: string; number: number | null; date: string; account: string; description: string | null; details: (string | null)[]; debit: string; credit: string; balance: string; followNo?: string | null; followDate?: string | null }[] }>('GET', `/finance/entities/${e.id}/ledger?account=${account}&from=${from}&to=${to}${follow.trim() ? `&follow=${encodeURIComponent(follow.trim())}` : ''}`, { signal }) : Promise.resolve(null)), [e.id, account, from, to, ok, follow], ['finance']);
  const m = (v: string) => money(v, book.decimals, fmt.num);
  return (
    <Panel flush title={f.views.ledger} actions={<div className="flex items-end gap-2"><TextField label={f.account} value={account} onChange={(v) => setAccount(v.replace(/\D/g, ''))} dir="ltr" /><TextField label={f.followNo} value={follow} onChange={setFollow} dir="ltr" maxLength={40} optional /><Range from={from} to={to} setFrom={setFrom} setTo={setTo} /></div>}>
      {!ok ? <EmptyState title={f.pickAccount} /> : <Loaded r={r}>{(d) => d && (
        <table className="w-full text-sm"><thead className="bg-surface-2 text-2xs text-fg-2"><tr className="[&>th]:px-3 [&>th]:py-1.5 [&>th]:text-start [&>th]:font-medium"><th>{f.date}</th><th>{f.number}</th><th>{f.description}</th><th>{f.debit}</th><th>{f.credit}</th><th>{f.balance}</th></tr></thead>
          <tbody className="divide-y divide-line"><tr className="bg-surface-2/40 [&>td]:px-3 [&>td]:py-1"><td colSpan={5}>{f.opening}</td><td className="num">{fmt.num(Number(d.opening))}</td></tr>
            {d.rows.map((x, i) => <tr key={i} className="cursor-pointer hover:bg-surface-2/60 [&>td]:px-3 [&>td]:py-1" onClick={() => navigate(`/finance/voucher/${x.voucherId}`)}><td className="num">{fmt.date(x.date)}</td><td className="num"><RowLink to={`/finance/voucher/${x.voucherId}`}>{x.number}</RowLink></td><td>{x.description ?? '—'}<span className="ms-1 text-2xs text-fg-2" dir="ltr">{x.account}{x.details.filter(Boolean).length > 0 && ` · ${x.details.filter(Boolean).join(' / ')}`}</span>{x.followNo && <button type="button" data-follow-chip className="ms-1 rounded bg-surface-2 px-1 text-2xs text-fg-2 hover:text-fg" dir="ltr" onClick={(ev) => { ev.stopPropagation(); setFollow(x.followNo!); }}>#{x.followNo}{x.followDate && `${fmt.sep}${fmt.date(x.followDate)}`}</button>}</td><td className="num">{m(x.debit)}</td><td className="num">{m(x.credit)}</td><td className="num">{fmt.num(Number(x.balance))}</td></tr>)}
            <tr className="bg-surface-2 font-medium [&>td]:px-3 [&>td]:py-1.5"><td colSpan={5}>{f.closing}</td><td className="num">{fmt.num(Number(d.closing))}</td></tr></tbody></table>
      )}</Loaded>}
    </Panel>
  );
}

function Statements({ e, book }: { e: Entity; book: Book }) {
  const { t, fmt } = useT();
  const f = t.finance;
  const [at, setAt] = useState(today());
  const r = useResource((signal) => api<{ assets: string; liabilitiesAndEquity: string; income: string; expense: string; result: string; priorResult: string; balanced: boolean; yearStart: string; classes: { class: string; name: string | null; balance: string }[] }>('GET', `/finance/entities/${e.id}/statements?at=${at}`, { signal }), [e.id, at], ['finance']);
  const m = (v: string) => fmt.num(Number(D(v).toFixed(book.decimals)));
  return (
    <Panel title={f.views.statements} actions={<TextField label={f.at} type="date" dir="ltr" value={at} onChange={setAt} />}>
      <Loaded r={r}>{(d) => (
        <div className="flex flex-col gap-4">
          {!d.balanced && <Alert tone="danger">{f.notBalanced}</Alert>}
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <KpiTile label={f.assets} value={m(d.assets)} />
            <KpiTile label={f.liabilitiesEquity} value={m(d.liabilitiesAndEquity)} tone={d.balanced ? undefined : 'danger'} />
            <KpiTile label={f.income} value={m(d.income)} sub={fill(f.sinceYear, { d: fmt.date(d.yearStart) })} />
            <KpiTile label={f.result} value={m(d.result)} sub={fill(f.expenseSub, { n: m(d.expense) })} tone={D(d.result).lt(0) ? 'warning' : 'success'} />
          </div>
          <table className="w-full text-sm"><thead className="text-2xs text-fg-2"><tr className="[&>th]:py-1 [&>th]:text-start"><th>{f.group}</th><th>{f.balance}</th></tr></thead>
            <tbody className="divide-y divide-line">{d.classes.map((c) => <tr key={c.class} className="[&>td]:py-1"><td><span className="num inline-block text-xs text-fg-2" dir="ltr">{c.class}</span>{c.name}</td><td className="num">{m(c.balance)}</td></tr>)}</tbody></table>
          <p className="text-2xs text-fg-2">{f.statementsNote}</p>
        </div>
      )}</Loaded>
    </Panel>
  );
}
