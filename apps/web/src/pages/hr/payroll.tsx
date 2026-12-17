/* Iranian payroll (ADR-097; F-13-payroll.md §7): the runs of an employer and the cockpit of one run. The cockpit opens
   with its hero (month, employer, state), the stage rail (HR month, calculated, submitted, approved, voucher), one card
   for what is needed next and by whom, the four figures and the waterfall from gross to net, then the people (amounts
   masked on request), the checks to settle, the month's inputs and the lists for the portals. Amounts appear only with
   the right to see salaries; the server logs every look. */
import { useEffect, useState } from 'react';
import { AlertTriangle, Banknote, CalendarCheck2, Download, Eye, EyeOff, FileSpreadsheet, ListChecks, Lock, PlugZap, Plus, Receipt, Users } from 'lucide-react';
import { Badge, Button, CaseHero, EmptyState, HeroFact, KpiStrip, NextActionCard, Panel, Segmented, StageRail, WaterfallChart, cn, type RailState } from '@pax/ui';
import { api, API_BASE } from '@/lib/api';
import { invalidate, useResource } from '@/lib/data';
import { fill, useT } from '@/lib/i18n';
import { navigate, useRoute } from '@/lib/router';
import { useHrNav } from '@/lib/hr-nav';
import { PeriodPicker, periodLabel, useHrCalendar } from '@/lib/period';
import { FormDialog, SelectField, TextField, errorText, useToast } from '@/lib/ui';
import { Shell } from '@/shell/shell';
import { Loaded, PageHeader, usePeople } from '../common';
import { DecreesPanel } from './payroll-decrees';
import { AccessPanel, RulesPanel } from './payroll-rules';
import { SettlementsPanel } from './payroll-settlements';
import { MySlipsPanel, SlipView } from './payroll-slip';

export type PayRight = 'view' | 'prepare' | 'approve' | 'rules';
export interface PayEntity { id: string; name: string; country: string; can: Record<PayRight, boolean> }
export interface Entities { items: PayEntity[]; rules: { versionNo: number; validity: string } | null; hasOther: boolean }
type RunState = 'calculated' | 'submitted' | 'approved' | 'posted';
interface RunView {
  id: string; legalEntityId: string; period: string; kind: 'monthly' | 'eidi'; state: RunState; calcNo: number; rules: { key: string; version: number; hash: string }; engine: string; inputHash: string;
  people: number; blocking: number; warnings: number; totals: Record<string, string> | null; preparedBy: string; preparedAt: string; submittedBy: string | null; approvedBy: string | null; approvedAt: string | null;
  postedAt: string | null; voucherId: string | null; returnReason: string | null; draftReason: string | null;
}
interface RunList { can: Record<PayRight, boolean>; items: RunView[]; months: { month: string; locked: boolean }[]; connectors: { key: string; label: Record<string, string>; state: 'off' }[] }
interface Check { id: string; employeeId: string | null; name: string | null; code: string; severity: 'blocking' | 'warning'; params: Record<string, string>; acceptedBy: string | null; reason: string | null }
interface RunDetail {
  run: RunView; can: Record<PayRight, boolean>; inputChanged: boolean; steps: Record<'submit' | 'approve' | 'return' | 'post', string | null>;
  slips: { id: string; employeeId: string; name: string; self: boolean; days: number; gross: string | null; deductions: string | null; net: string | null; previousNet: string | null; checks: number }[];
  checks: Check[]; inputs: { employeeId: string; name: string; code: string; amount: string | null; reason: string }[];
}

const SHOW_KEY = 'pax.payroll.show';
export function useShowAmounts(): [boolean, (v: boolean) => void] {
  const [v, setV] = useState(() => localStorage.getItem(SHOW_KEY) !== '0');
  return [v, (x) => { localStorage.setItem(SHOW_KEY, x ? '1' : '0'); setV(x); }];
}
export function usePayEntities() {
  return useResource((signal) => api<Entities>('GET', '/hr/payroll/entities', { signal }), [], ['payroll']);
}
/* the employer chosen in the address (le), else the first one */
export function useEntityChoice(list: PayEntity[]): [PayEntity | null, (id: string) => void] {
  const route = useRoute();
  const id = route.query.get('le');
  const e = list.find((x) => x.id === id) ?? list[0] ?? null;
  return [e, (v) => navigate(route.path, { ...Object.fromEntries(route.query.entries()), le: v }, { replace: true })];
}
export function EntityPicker({ list, value, onChange }: { list: PayEntity[]; value: PayEntity | null; onChange: (id: string) => void }) {
  const { t } = useT();
  if (list.length < 2) return value ? <span data-pay-entity={value.id}><Badge tone="neutral">{value.name}</Badge></span> : null;
  return <select aria-label={t.payroll.entity} value={value?.id ?? ''} onChange={(e) => onChange(e.target.value)} className="h-8 rounded-lg border border-line-input bg-surface px-2 text-sm" data-pay-entity-picker>
    {list.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
  </select>;
}
export async function downloadCsv(path: string, name: string, onError: () => void) {
  const res = await fetch(`${API_BASE}${path}`, { credentials: 'same-origin' });
  if (!res.ok) { onError(); return; }
  const url = URL.createObjectURL(await res.blob()); const a = document.createElement('a'); a.href = url; a.download = name; a.click(); URL.revokeObjectURL(url);
}
const STATE_TONE: Record<RunState, 'neutral' | 'warning' | 'success' | 'info'> = { calculated: 'neutral', submitted: 'warning', approved: 'success', posted: 'info' };

/* the payroll pages under /payroll */
export function PayrollPage() {
  const route = useRoute();
  const [, second, third] = route.segments;
  const { t } = useT();
  const P = t.payroll;
  const moduleNav = useHrNav();
  const label = second === 'run' ? P.runCrumb : second === 'decrees' ? P.nav.decrees : second === 'rules' ? P.nav.rules : second === 'settlements' ? P.nav.settlements : second === 'mine' ? P.nav.mine : second === 'access' ? P.nav.access : second === 'slip' ? P.slip.title : P.nav.runs;
  const crumbs = [{ label: t.hr.title, path: '/hr' }, ...(second === 'run' || second === 'slip' ? [{ label: P.nav.runs, path: '/payroll' }] : []), { label }];
  return (
    <Shell crumbs={crumbs} moduleNav={moduleNav}>
      {second === 'run' && third ? <RunPage key={third} id={third} />
        : second === 'slip' && third ? <SlipView key={third} id={third} />
          : second === 'mine' ? <><PageHeader title={P.nav.mine} /><MySlipsPanel /></>
            : <EntityPages page={second ?? 'runs'} />}
    </Shell>
  );
}

function EntityPages({ page }: { page: string }) {
  const { t } = useT();
  const P = t.payroll;
  const r = usePayEntities();
  return (
    <Loaded r={r}>{(d) => {
      if (page === 'rules') return <><PageHeader title={P.rules.title} sub={P.rules.sub} /><RulesPanel /></>;
      if (page === 'access') return <><PageHeader title={P.access.title} /><AccessPanel /></>;
      if (!d.items.length) return <><PageHeader title={P.title} sub={P.sub} /><EmptyState title={P.title} hint={P.noEntity} icon={<Banknote />} /></>;
      return <EntityChosen d={d} page={page} />;
    }}</Loaded>
  );
}
function EntityChosen({ d, page }: { d: Entities; page: string }) {
  const { t } = useT();
  const P = t.payroll;
  const [e, choose] = useEntityChoice(d.items);
  if (!e) return null;
  const picker = <EntityPicker list={d.items} value={e} onChange={choose} />;
  if (page === 'decrees') return <><PageHeader title={P.decrees.title} sub={P.decrees.hint}>{picker}</PageHeader><DecreesPanel entity={e} /></>;
  if (page === 'settlements') return <><PageHeader title={P.set.title} sub={P.set.hint}>{picker}</PageHeader><SettlementsPanel entity={e} /></>;
  return <><PageHeader title={P.title} sub={P.sub}>{picker}</PageHeader><RunsPanel entity={e} rules={d.rules} /></>;
}

/* ---------------------------------------------------------------- the runs of an employer */
function RunsPanel({ entity, rules }: { entity: PayEntity; rules: Entities['rules'] }) {
  const { t, fmt, lang } = useT();
  const P = t.payroll;
  const toast = useToast();
  const cal = useHrCalendar();
  const [period, setPeriod] = useState<string | null>(null);
  const [kind, setKind] = useState<'monthly' | 'eidi'>('monthly');
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (!period && cal) setPeriod(cal.calendar === 'persian' ? cal.current : null); }, [cal, period]);
  const r = useResource((signal) => api<RunList>('GET', `/hr/payroll/runs?legalEntityId=${entity.id}`, { signal }), [entity.id], ['payroll']);
  const decrees = useResource((signal) => api<{ items: { state: string }[] }>('GET', `/hr/payroll/decrees?legalEntityId=${entity.id}`, { signal }).catch(() => ({ items: [] })), [entity.id], ['payroll']);
  const calc = async () => {
    if (!period) return;
    setBusy(true);
    try { const x = await api<{ id: string }>('POST', '/hr/payroll/runs/calculate', { body: { legalEntityId: entity.id, period, kind } }); invalidate('payroll'); navigate(`/payroll/run/${x.id}`); }
    catch (err) { toast(errorText(t, err), 'danger'); } finally { setBusy(false); }
  };
  return (
    <Loaded r={r}>{(d) => {
      const locked = new Set(d.months.filter((m) => m.locked).map((m) => m.month));
      const latest = d.items.find((x) => x.kind === 'monthly' && (x.state === 'approved' || x.state === 'posted')) ?? d.items[0];
      const issued = (decrees.data?.items ?? []).some((x) => x.state === 'issued');
      const steps = [
        { key: 'rules', done: !!rules, label: P.setup.rules },
        { key: 'decree', done: issued, label: P.setup.decree, go: () => navigate('/payroll/decrees', { le: entity.id }) },
        { key: 'month', done: locked.size > 0, label: P.setup.month, go: () => navigate('/attendance', { view: 'months' }) },
        { key: 'run', done: d.items.length > 0, label: P.setup.run },
      ];
      return (
        <div className="grid gap-4" data-payroll-runs>
          {latest && d.can.view && latest.totals && (
            <KpiStrip items={[
              { label: `${P.people} · ${periodLabel(latest.period, lang, fmt.num)}`, value: fmt.num(latest.people) },
              { label: P.gross, value: fmt.dec(latest.totals.gross!) },
              { label: P.net, value: <span data-figure="net">{fmt.dec(latest.totals.net!)}</span> },
              { label: P.employerCost, value: fmt.dec(latest.totals.employerCost!) },
            ]} />
          )}
          {steps.some((s) => !s.done) && (
            <section className="rounded-2xl border border-line bg-surface p-4" data-payroll-setup>
              <h2 className="mb-2 text-sm font-bold">{P.setup.title} <span className="num text-xs font-normal text-fg-2">{fmt.pct(steps.filter((s) => s.done).length / steps.length)}</span></h2>
              <ol className="grid gap-1 sm:grid-cols-2">{steps.map((s, i) => (
                <li key={s.key} className={cn('flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm', s.done ? 'text-fg-2' : 'text-fg')} data-setup-step={s.key} data-done={s.done || undefined}>
                  <span className={cn('num grid size-6 place-items-center rounded-full text-xs font-bold', s.done ? 'bg-success text-white' : 'border-2 border-line-strong text-fg-3')}>{s.done ? '✓' : fmt.num(i + 1)}</span>
                  {s.go && !s.done ? <button type="button" className="text-start hover:underline" onClick={s.go}>{s.label}</button> : <span className={cn(s.done && 'line-through decoration-fg-3/50')}>{s.label}</span>}
                </li>))}</ol>
            </section>
          )}
          <Panel title={P.nav.runs} icon={<CalendarCheck2 className="size-4" />} kind="money" flush
            actions={d.can.prepare && period ? <span className="flex flex-wrap items-center gap-2">
              <Segmented ariaLabel={P.period} value={kind} onChange={setKind} options={[{ value: 'monthly', label: P.kind.monthly }, { value: 'eidi', label: P.kind.eidi }]} />
              <PeriodPicker value={period} onChange={setPeriod} ariaLabel={P.period} />
              {kind === 'monthly' && <span data-hr-locked={locked.has(period) || undefined}><Badge tone={locked.has(period) ? 'success' : 'warning'} icon={<Lock />}>{locked.has(period) ? P.hrLocked : P.hrNotLocked}</Badge></span>}
              <Button size="sm" variant="primary" disabled={busy || (kind === 'monthly' && !locked.has(period))} onClick={() => void calc()} data-testid="payroll-calculate">{P.calc}</Button>
            </span> : undefined}>
            {d.can.prepare && <p className="border-b border-line bg-info-soft px-4 py-1.5 text-xs text-info">{P.calcHint}</p>}
            {d.items.length === 0 ? <p className="p-4 text-sm text-fg-2" data-runs-empty>{P.runsEmpty}</p> : (
              <div className="overflow-x-auto scroll-thin">
                <table className="w-full min-w-[640px] text-sm" data-runs>
                  <thead className="bg-surface-2 text-2xs text-fg-2"><tr className="[&>th]:px-3 [&>th]:py-2 [&>th]:text-start [&>th]:font-medium"><th>{P.period}</th><th>{P.kind.monthly}</th><th>{t.common.status}</th><th>{P.people}</th><th>{P.net}</th><th>{P.checks.title}</th><th /></tr></thead>
                  <tbody className="divide-y divide-line">{d.items.map((x) => (
                    <tr key={x.id} className="hover:bg-surface-2" data-run={`${x.period}:${x.kind}`} data-state={x.state}>
                      <td className="px-3 py-2 font-semibold">{periodLabel(x.period, lang, fmt.num)}</td>
                      <td className="px-3 py-2">{P.kind[x.kind]}</td>
                      <td className="px-3 py-2"><Badge tone={STATE_TONE[x.state]}>{P.state[x.state]}</Badge></td>
                      <td className="num px-3 py-2">{fmt.num(x.people)}</td>
                      <td className="num px-3 py-2">{x.totals ? fmt.dec(x.totals.net!) : '•••'}</td>
                      <td className="px-3 py-2">{x.blocking > 0 && <Badge tone="danger">{fmt.num(x.blocking)} {P.checks.blocking}</Badge>} {x.warnings > 0 && <Badge tone="warning">{fmt.num(x.warnings)} {P.checks.warning}</Badge>}</td>
                      <td className="px-3 py-2 text-end"><Button size="sm" variant="ghost" onClick={() => navigate(`/payroll/run/${x.id}`)} data-open-run>{P.openRun}</Button></td>
                    </tr>))}</tbody>
                </table>
              </div>
            )}
          </Panel>
          <Connectors list={d.connectors} />
        </div>
      );
    }}</Loaded>
  );
}

function Connectors({ list }: { list: RunList['connectors'] }) {
  const { t, lang } = useT();
  return (
    <section className="rounded-2xl border border-line bg-surface p-4 text-sm" data-connectors>
      <h2 className="mb-1 flex items-center gap-2 font-bold"><PlugZap className="size-4 text-fg-2" />{t.payroll.lists.title}</h2>
      <p className="mb-2 text-xs text-fg-2">{t.payroll.lists.hint}</p>
      <ul className="flex flex-wrap gap-2">{list.map((c) => <li key={c.key}><span data-connector={c.key}><Badge tone="neutral">{c.label[lang] ?? c.label.en} · {t.payroll.lists.off}</Badge></span></li>)}</ul>
    </section>
  );
}

/* ---------------------------------------------------------------- the cockpit of a run */
function RunPage({ id }: { id: string }) {
  const { t, fmt, lang } = useT();
  const P = t.payroll;
  const toast = useToast();
  const name = usePeople();
  const r = useResource((signal) => api<RunDetail>('GET', `/hr/payroll/runs/${id}`, { signal }), [id], ['payroll']);
  const [show, setShow] = useShowAmounts();
  const [accepting, setAccepting] = useState<Check | null>(null);
  const [returning, setReturning] = useState(false);
  const [adding, setAdding] = useState(false);
  const [onlyIssues, setOnlyIssues] = useState(false);
  const act = async (f: () => Promise<unknown>) => { try { await f(); invalidate('payroll'); } catch (err) { toast(errorText(t, err), 'danger'); } };
  return (
    <Loaded r={r}>{(d) => {
      const x = d.run; const tot = x.totals;
      const amt = (v: string | null | undefined) => (v === null || v === undefined ? '•••' : show ? fmt.dec(v) : '•••');
      const order: RunState[] = ['calculated', 'submitted', 'approved', 'posted'];
      const at = order.indexOf(x.state);
      const rail = [{ key: 'month', label: P.stage.month, state: 'done' as RailState }, ...order.map((s, i) => ({ key: s, label: P.stage[s], state: (i < at ? 'done' : i === at ? (s === 'posted' ? 'done' : 'current') : 'todo') as RailState }))];
      const open = d.checks.filter((c) => c.severity === 'blocking' || !c.acceptedBy);
      const stepKey = x.state === 'calculated' ? 'submit' : x.state === 'submitted' ? 'approve' : x.state === 'approved' ? 'post' : null;
      const issue = stepKey ? d.steps[stepKey] : null;
      const why = (s: string | null) => (s ? (P.blocked as Record<string, string>)[s] ?? s : null);
      const ss = tot ? Number(tot.ssEmployee) : 0; const tx = tot ? Number(tot.tax) : 0;
      const other = tot ? Number(tot.gross) - Number(tot.net) - ss - tx : 0;
      const slips = onlyIssues ? d.slips.filter((s) => s.checks > 0) : d.slips;
      const empOptions = d.slips.map((s) => ({ value: s.employeeId, label: s.name }));
      return (
        <div data-run-page={x.state}>
          <CaseHero reference={x.period} kicker={P.kind[x.kind]} title={`${P.kind[x.kind]} ${periodLabel(x.period, lang, fmt.num)}`} tone={x.state === 'posted' ? 'success' : 'accent'}
            chips={<><span data-run-state={x.state}><Badge tone={STATE_TONE[x.state]}>{P.state[x.state]}</Badge></span><Badge tone="neutral">{fill(P.frozen, { k: x.rules.key, v: String(x.rules.version), e: x.engine })}</Badge>{x.draftReason && <Badge tone="warning">{P.slip.draft}</Badge>}</>}
            actions={tot ? <Button size="sm" variant="ghost" onClick={() => setShow(!show)} data-toggle-amounts aria-pressed={show}>{show ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}{show ? P.hide : P.show}</Button> : undefined}
            facts={<>
              <HeroFact label={P.people} icon={<Users />}>{fmt.num(x.people)}</HeroFact>
              <HeroFact label={P.gross}>{tot ? amt(tot.gross) : '•••'}</HeroFact>
              <HeroFact label={P.net}><span data-run-net>{tot ? amt(tot.net) : '•••'}</span></HeroFact>
              <HeroFact label={P.employerCost}>{tot ? amt(tot.employerCost) : '•••'}</HeroFact>
              <HeroFact label={P.preparedBy}>{name(x.preparedBy) ?? '—'}</HeroFact>
              {x.approvedBy && <HeroFact label={P.approvedBy}>{name(x.approvedBy) ?? '—'}</HeroFact>}
            </>} />
          <StageRail stages={rail} label={P.stagesLabel} />
          {x.returnReason && x.state === 'calculated' && <p className="mb-3 rounded-lg border border-warning/50 bg-warning-soft px-3 py-2 text-sm text-warning" data-returned>{fill(P.returned, { r: x.returnReason })}</p>}
          <NextActionCard kicker={P.nextKicker} ready={!issue} tone={x.state === 'posted' ? 'success' : undefined}
            title={x.state === 'calculated' ? P.toSubmit : x.state === 'submitted' ? P.toApprove : x.state === 'approved' ? P.toPost : P.closed}
            checks={x.state === 'calculated' ? open.map((c) => ({ key: c.id, label: `${c.name ?? P.checks.run}: ${fill((P.code as Record<string, string>)[c.code] ?? c.code, c.params)}`, done: false, blocking: c.severity === 'blocking', onGo: c.severity === 'warning' && d.can.prepare ? () => setAccepting(c) : undefined, goLabel: P.checks.accept })) : []}
            blockedNote={why(issue)}
            primary={stepKey ? <Button variant="primary" size="lg" disabled={!!issue} data-testid={`payroll-${stepKey}`} onClick={() => void act(() => api('POST', `/hr/payroll/runs/${id}/${stepKey}`, { body: {} }))}>{stepKey === 'submit' ? P.submit : stepKey === 'approve' ? P.approve : P.post}</Button>
              : x.voucherId ? <Button variant="secondary" onClick={() => navigate('/finance', { view: 'vouchers' })} data-open-voucher><Receipt className="size-4" />{P.openVoucher}</Button> : undefined}
            secondary={<>
              {x.state === 'calculated' && d.can.prepare && <Button variant="secondary" data-testid="payroll-recalculate" onClick={() => void act(() => api('POST', '/hr/payroll/runs/calculate', { body: { legalEntityId: x.legalEntityId, period: x.period, kind: x.kind } }))}>{P.recalc}</Button>}
              {(x.state === 'submitted' || x.state === 'approved') && !d.steps.return && <Button variant="ghost" data-testid="payroll-return" onClick={() => setReturning(true)}>{P.return}</Button>}
            </>} />

          {tot && show && (
            <section className="mb-4 rounded-2xl border border-line bg-surface p-4" data-waterfall>
              <h2 className="mb-3 text-sm font-bold">{P.waterfall}</h2>
              <WaterfallChart ariaLabel={P.waterfall} higherIsBetter valueFormat={(v) => fmt.compact(v)} yFormat={(v) => fmt.compact(v)}
                steps={[{ label: P.wf.gross, value: Number(tot.gross), kind: 'total' as const }, { label: P.wf.ss, value: -ss }, { label: P.wf.tax, value: -tx }, { label: P.wf.other, value: -other }, { label: P.wf.net, value: Number(tot.net), kind: 'total' as const }].filter((s) => s.kind === 'total' || s.value !== 0)} />
            </section>
          )}

          <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_360px]">
            <Panel title={P.people} icon={<Users className="size-4" />} kind="people" flush meta={fmt.num(d.slips.length)}
              actions={<label className="flex items-center gap-1.5 text-xs"><input type="checkbox" checked={onlyIssues} onChange={(e) => setOnlyIssues(e.target.checked)} data-only-issues />{P.checks.onlyIssues}</label>}>
              {!d.can.view && <p className="border-b border-line bg-surface-2 px-4 py-1.5 text-xs text-fg-2">{P.noView}</p>}
              <div className="overflow-x-auto scroll-thin">
                <table className="w-full min-w-[620px] text-sm" data-slips>
                  <thead className="bg-surface-2 text-2xs text-fg-2"><tr className="[&>th]:px-3 [&>th]:py-2 [&>th]:text-start [&>th]:font-medium"><th>{P.inputs.employee}</th><th>{P.days}</th><th>{P.gross}</th><th>{P.deductions}</th><th>{P.net}</th><th>{P.vsLast}</th><th /></tr></thead>
                  <tbody className="divide-y divide-line">{slips.map((s) => {
                    const pct = s.net && s.previousNet && Number(s.previousNet) > 0 ? (Number(s.net) - Number(s.previousNet)) / Number(s.previousNet) : null;
                    const big = pct !== null && Math.abs(pct) > 0.2;
                    return (
                      <tr key={s.id} className="hover:bg-surface-2" data-slip-row={s.name}>
                        <td className="px-3 py-2">{s.name}{s.checks > 0 && <AlertTriangle className="ms-1 inline size-3.5 text-warning" aria-label={P.checks.warning} />}</td>
                        <td className="num px-3 py-2">{fmt.num(s.days)}</td>
                        <td className="num px-3 py-2">{amt(s.gross)}</td>
                        <td className="num px-3 py-2">{amt(s.deductions)}</td>
                        <td className="num px-3 py-2 font-semibold" data-slip-net>{amt(s.net)}</td>
                        <td className={cn('num px-3 py-2 text-xs', big ? 'font-semibold text-warning' : 'text-fg-2')} data-variance={big ? 'high' : undefined}>{pct === null || !show ? '—' : `${big ? '⚠ ' : ''}${pct > 0 ? '▲' : pct < 0 ? '▼' : ''} ${fmt.pct(Math.abs(pct))}`}</td>
                        <td className="px-3 py-2 text-end">{(d.can.view || (s.self && (x.state === 'approved' || x.state === 'posted'))) && <Button size="sm" variant="ghost" onClick={() => navigate(`/payroll/slip/${s.id}`)} data-open-slip={s.name}>{P.slip.title}</Button>}</td>
                      </tr>);
                  })}</tbody>
                </table>
              </div>
            </Panel>
            <div className="grid content-start gap-4">
              <Panel title={P.checks.title} icon={<ListChecks className="size-4" />} kind="quality">
                {d.checks.length === 0 ? <p className="text-sm text-fg-2" data-checks-empty>{P.checks.none}</p> : (
                  <ul className="flex flex-col gap-2" data-checks>{d.checks.map((c) => (
                    <li key={c.id} className={cn('rounded-xl border px-3 py-2 text-sm', c.severity === 'blocking' ? 'border-danger/50 bg-danger-soft/40' : c.acceptedBy ? 'border-line bg-surface-2' : 'border-warning/50 bg-warning-soft/40')} data-check={c.code} data-severity={c.severity} data-accepted={c.acceptedBy ? 'yes' : undefined}>
                      <p className="flex items-center gap-2"><Badge tone={c.severity === 'blocking' ? 'danger' : 'warning'}>{c.severity === 'blocking' ? P.checks.blocking : P.checks.warning}</Badge><span className="font-semibold">{c.name ?? P.checks.run}</span></p>
                      <p className="mt-1">{fill((P.code as Record<string, string>)[c.code] ?? c.code, c.params)}</p>
                      {c.acceptedBy ? <p className="mt-1 text-xs text-fg-2">{fill(P.checks.accepted, { r: c.reason ?? '' })} · {name(c.acceptedBy) ?? ''}</p>
                        : c.severity === 'warning' && d.can.prepare && x.state === 'calculated' && <Button size="sm" variant="secondary" className="mt-2" onClick={() => setAccepting(c)} data-accept-check={c.code}>{P.checks.accept}</Button>}
                    </li>))}</ul>
                )}
              </Panel>
              {x.kind === 'monthly' && (
                <Panel title={P.inputs.title} icon={<Plus className="size-4" />} kind="money" actions={d.can.prepare && x.state === 'calculated' ? <Button size="sm" variant="secondary" onClick={() => setAdding(true)} data-add-input>{P.inputs.add}</Button> : undefined}>
                  <p className="mb-2 text-xs text-fg-2">{P.inputs.hint}</p>
                  {d.inputs.length === 0 ? <p className="text-sm text-fg-2">{P.inputs.none}</p> : (
                    <ul className="divide-y divide-line text-sm" data-inputs>{d.inputs.map((i) => (
                      <li key={`${i.employeeId}:${i.code}`} className="py-1.5" data-input={i.code}><span className="font-semibold">{i.name}</span> · {(P.inputs as Record<string, string>)[i.code] ?? i.code}: <span className="num">{i.amount === null ? '•••' : fmt.dec(i.amount)}</span><p className="text-xs text-fg-2">{i.reason}</p></li>))}</ul>
                  )}
                </Panel>
              )}
              <Panel title={P.lists.title} icon={<FileSpreadsheet className="size-4" />} kind="time">
                <p className="mb-2 text-xs text-fg-2">{P.lists.hint}</p>
                {x.state === 'approved' || x.state === 'posted' ? (
                  <div className="flex flex-col gap-2" data-lists>
                    {x.kind === 'monthly' && <Button size="sm" variant="secondary" disabled={!d.can.view} onClick={() => void downloadCsv(`/hr/payroll/runs/${id}/sso-list?part=workers`, `sso-${x.period}.csv`, () => toast(t.errors.generic, 'danger'))} data-list="sso-workers"><Download className="size-3.5" />{P.lists.ssoWorkers}</Button>}
                    {x.kind === 'monthly' && <Button size="sm" variant="secondary" disabled={!d.can.view} onClick={() => void downloadCsv(`/hr/payroll/runs/${id}/sso-list?part=workshop`, `sso-workshop-${x.period}.csv`, () => toast(t.errors.generic, 'danger'))} data-list="sso-workshop"><Download className="size-3.5" />{P.lists.ssoWorkshop}</Button>}
                    <Button size="sm" variant="secondary" disabled={!d.can.view} onClick={() => void downloadCsv(`/hr/payroll/runs/${id}/tax-list`, `salary-tax-${x.period}.csv`, () => toast(t.errors.generic, 'danger'))} data-list="tax"><Download className="size-3.5" />{P.lists.tax}</Button>
                  </div>
                ) : <p className="text-sm text-fg-2">{P.lists.afterApproval}</p>}
              </Panel>
            </div>
          </div>

          <FormDialog open={!!accepting} onOpenChange={(o) => { if (!o) setAccepting(null); }} title={P.checks.acceptTitle} description={accepting ? fill((P.code as Record<string, string>)[accepting.code] ?? accepting.code, accepting.params) : undefined} submitLabel={P.checks.accept}
            onSubmit={async () => { await api('POST', `/hr/payroll/checks/${accepting!.id}/accept`, { body: { reason: acceptReason.current } }); invalidate('payroll'); }}>
            <ReasonField key={accepting?.id ?? ''} />
          </FormDialog>
          <FormDialog open={returning} onOpenChange={setReturning} title={P.returnTitle} description={P.reasonHint} submitLabel={P.return}
            onSubmit={async () => { await api('POST', `/hr/payroll/runs/${id}/return`, { body: { reason: acceptReason.current } }); invalidate('payroll'); }}>
            <ReasonField key={returning ? 'r' : ''} />
          </FormDialog>
          {adding && <InputDialog runPeriod={x.period} le={x.legalEntityId} employees={empOptions} onClose={() => setAdding(false)} />}
        </div>
      );
    }}</Loaded>
  );
}

/* one reason field shared by the small dialogs of the cockpit */
const acceptReason = { current: '' };
function ReasonField() {
  const { t } = useT();
  const [v, setV] = useState('');
  useEffect(() => { acceptReason.current = ''; }, []);
  return <TextField label={t.payroll.reason} value={v} onChange={(x) => { setV(x); acceptReason.current = x; }} required hint={t.payroll.reasonHint} />;
}

function InputDialog({ runPeriod, le, employees, onClose }: { runPeriod: string; le: string; employees: { value: string; label: string }[]; onClose: () => void }) {
  const { t } = useT();
  const P = t.payroll;
  const rules = useResource((signal) => api<{ elements: { code: string; kind: string; label: Record<string, string> }[]; rules: unknown[] }>('GET', '/hr/payroll/rules', { signal }), [], ['payroll']);
  const { lang } = useT();
  const [emp, setEmp] = useState(employees[0]?.value ?? '');
  const [code, setCode] = useState('overtime-hours');
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const statutory = new Set(['wage', 'seniority', 'housing', 'food', 'marriage', 'child', 'shift', 'overtime', 'holiday-work', 'night', 'sso-employee', 'income-tax', 'sso-employer', 'unemployment', 'hard-work', 'eidi-accrual', 'severance-accrual', 'eidi', 'severance', 'leave-buyout']);
  const own = (rules.data?.elements ?? []).filter((e) => !statutory.has(e.code) && (e.kind === 'earning' || e.kind === 'deduction'));
  return (
    <FormDialog open onOpenChange={(o) => { if (!o) onClose(); }} title={P.inputs.add} description={P.inputs.hint} submitLabel={t.common.save} canSubmit={!!emp && /^\d+(\.\d{1,2})?$/.test(amount) && reason.trim().length >= 5}
      onSubmit={async () => { await api('POST', '/hr/payroll/inputs', { body: { legalEntityId: le, period: runPeriod, employeeId: emp, code, amount, reason } }); invalidate('payroll'); }}>
      <SelectField label={P.inputs.employee} value={emp} onChange={setEmp} options={employees} />
      <SelectField label={P.inputs.code} value={code} onChange={setCode} options={[{ value: 'overtime-hours', label: P.inputs['overtime-hours'] }, { value: 'night-hours', label: P.inputs['night-hours'] }, ...own.map((e) => ({ value: e.code, label: e.label[lang] ?? e.code }))]} />
      <TextField label={P.inputs.amount} value={amount} onChange={setAmount} inputMode="numeric" dir="ltr" required />
      <TextField label={P.reason} value={reason} onChange={setReason} required />
    </FormDialog>
  );
}
