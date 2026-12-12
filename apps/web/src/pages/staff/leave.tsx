import { useState } from 'react';
import { CalendarDays, Plus, Scale } from 'lucide-react';
import { Badge, Button, Panel, Segmented } from '@pax/ui';
import { api } from '@/lib/api';
import { invalidate, useResource } from '@/lib/data';
import { fill, useT } from '@/lib/i18n';
import { navigate, useRoute } from '@/lib/router';
import { useReady } from '@/lib/session';
import { FormDialog, SelectField, TextField, useToast } from '@/lib/ui';
import { Shell } from '@/shell/shell';
import { useHrNav } from '@/lib/hr-nav';
import { Loaded, PageHeader } from '../common';

interface LeaveEntry {
  id: string; person: { userId: string | null; name: string | null }; type: string | null; from: string; to: string | null; days: number | null;
  submission: { id: string; number: string | null }; status: 'approved' | 'cancelled'; approvedAt: string;
}
interface LeaveList { items: LeaveEntry[]; names: Record<string, string | null>; canAll: boolean; hasTeam: boolean }
type View = 'mine' | 'team' | 'all' | 'balances';
export interface BalanceLine { type: string; annualDays: number; earned: number; ledger: number; balance: number; draft: boolean; enforce: 'warn' | 'block' }
interface Policy { type: string; annualDays: number; accrual: 'monthly' | 'yearly'; countHolidays: boolean; enforce: 'warn' | 'block'; startDate: string; draft: boolean; source: string; version: number }

/* The leave register (ADR-056): each approved leave request, recorded at once with its form. My leave; the leave of the
   people who report to me; the whole register for HR. A leave is requested with the leave form, never typed here. */
export function LeavePage() {
  const { t, fmt } = useT();
  const L = t.leave;
  const route = useRoute();
  const { ready, can } = useReady();
  const q = route.query.get('view');
  const view: View = q === 'team' || q === 'all' || q === 'balances' ? q : 'mine';
  const r = useResource((signal) => api<LeaveList>('GET', `/staff/leave?view=${view === 'balances' ? 'mine' : view}`, { signal }), [view], ['forms', 'leave']);
  const mayRequest = can('forms.entry.create') || !!ready.access.selfService;
  /* ADR-084: in the HR module, balances are a page of its menu; mine, my team, everyone stay a filter here */
  const moduleNav = useHrNav();
  return (
    <Shell crumbs={moduleNav ? [{ label: t.hr.title, path: '/hr' }, { label: view === 'balances' ? L.balances : L.title }] : [{ label: L.title }]} moduleNav={moduleNav}>
      <PageHeader title={view === 'balances' && moduleNav ? L.balances : L.title} sub={L.sub}>
        {mayRequest && <Button variant="primary" onClick={() => navigate('/forms/new', { form: 'leave' })} data-request-leave><Plus className="size-4" />{L.request}</Button>}
      </PageHeader>
      <Loaded r={r}>{(d) => {
        const options: { value: View; label: string }[] = [{ value: 'mine', label: L.mine }, ...(d.hasTeam || view === 'team' ? [{ value: 'team' as View, label: L.team }] : []), ...(d.canAll ? [{ value: 'all' as View, label: L.all }, ...(moduleNav ? [] : [{ value: 'balances' as View, label: L.balances }])] : [])];
        const who = (e: LeaveEntry) => (e.person.userId ? d.names[e.person.userId] ?? '—' : e.person.name ?? '—');
        const tabs = options.length > 1 ? <Segmented ariaLabel={L.title} value={view} onChange={(v) => navigate('/leave', { view: v === 'mine' ? undefined : v }, { replace: true })} options={options} /> : undefined;
        if (view === 'balances') return <>{!moduleNav && <div className="mb-3 flex justify-end">{tabs}</div>}<BalancesPanel /><PoliciesPanel /></>;
        return (
          <>
          {view === 'mine' && <MyBalance />}
          <Panel title={L.title} icon={<CalendarDays className="size-4" />} flush actions={options.length > 1 ? (
            <Segmented ariaLabel={L.title} value={view} onChange={(v) => navigate('/leave', { view: v === 'mine' ? undefined : v }, { replace: true })} options={options} />
          ) : undefined}>
            {d.items.length === 0 ? <p className="p-4 text-sm text-fg-2" data-leave-empty>{view === 'mine' ? L.noneMine : L.none}</p> : (
              <div className="overflow-x-auto scroll-thin">
                <table className="w-full min-w-[720px] text-sm" data-leave-table>
                  <thead className="bg-surface-2 text-2xs text-fg-2"><tr className="[&>th]:px-3 [&>th]:py-2 [&>th]:text-start [&>th]:font-medium">
                    {view !== 'mine' && <th>{L.person}</th>}<th>{L.type}</th><th>{L.from}</th><th>{L.to}</th><th>{L.days}</th><th>{L.form}</th><th>{L.status}</th>
                  </tr></thead>
                  <tbody className="divide-y divide-line">
                    {d.items.map((e) => (
                      <tr key={e.id} className={e.status === 'cancelled' ? 'text-fg-3 [&>td]:px-3 [&>td]:py-2' : '[&>td]:px-3 [&>td]:py-2'} data-leave-row>
                        {view !== 'mine' && <td>{who(e)}</td>}
                        <td>{e.type ? (L.types as Record<string, string>)[e.type] ?? e.type : '—'}</td>
                        <td className="num">{fmt.date(e.from)}</td><td className="num">{e.to ? fmt.date(e.to) : '—'}</td><td className="num">{e.days === null ? '—' : fmt.num(e.days)}</td>
                        <td><button type="button" className="num text-accent underline" onClick={() => navigate(`/forms/${e.submission.id}`)} dir="ltr">{e.submission.number ?? L.open}</button></td>
                        <td><Badge tone={e.status === 'approved' ? 'success' : 'neutral'}>{L.statuses[e.status]}</Badge></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Panel>
          </>
        );
      }}</Loaded>
    </Shell>
  );
}

const r1 = (n: number) => Math.round(n * 10) / 10;

/* ADR-057 H-1: my balance, by leave type */
function MyBalance() {
  const { t, fmt } = useT();
  const L = t.leave;
  const r = useResource((signal) => api<{ items: BalanceLine[] }>('GET', '/staff/leave/balance', { signal }), [], ['leave']);
  if (!r.data?.items.length) return null;
  return (
    <div className="mb-3 grid gap-3 sm:grid-cols-3" data-my-balance>
      {r.data.items.map((b) => (
        <Panel key={b.type} title={(L.types as Record<string, string>)[b.type] ?? b.type} icon={<Scale className="size-4" />}>
          <p className="text-2xl font-semibold num" data-balance={b.type}>{fmt.qty(r1(b.balance))} <span className="text-sm font-normal text-fg-2">{L.daysLeft}</span></p>
          <p className="text-xs text-fg-2">{L.earned}: {fmt.qty(r1(b.earned))}{fmt.sep}{L.ledgerSum}: {fmt.qty(r1(b.ledger))}</p>
          {b.draft && <p className="mt-1 text-xs text-warning">{L.draftRule}</p>}
        </Panel>
      ))}
    </div>
  );
}

/* HR: every active employee's balance; opening balance and corrections, always with a reason */
function BalancesPanel() {
  const { t, fmt } = useT();
  const L = t.leave;
  const r = useResource((signal) => api<{ items: { ref: string; name: string; lines: BalanceLine[] }[]; canManage: boolean }>('GET', '/staff/leave/balances', { signal }), [], ['leave', 'employees']);
  const [adj, setAdj] = useState<{ ref: string; name: string } | null>(null);
  return (
    <Loaded r={r}>{(d) => {
      const types = d.items[0]?.lines.map((l) => l.type) ?? [];
      return (
        <Panel title={L.balances} icon={<Scale className="size-4" />} flush>
          <div className="overflow-x-auto scroll-thin">
            <table className="w-full min-w-[620px] text-sm" data-balances>
              <thead className="bg-surface-2 text-2xs text-fg-2"><tr className="[&>th]:px-3 [&>th]:py-2 [&>th]:text-start [&>th]:font-medium">
                <th>{L.person}</th>{types.map((ty) => <th key={ty}>{(L.types as Record<string, string>)[ty] ?? ty}</th>)}<th />
              </tr></thead>
              <tbody className="divide-y divide-line">
                {d.items.map((e) => (
                  <tr key={e.ref} className="[&>td]:px-3 [&>td]:py-2" data-balance-row={e.name}>
                    <td>{e.name}</td>
                    {e.lines.map((l) => <td key={l.type} className={l.balance < 0 ? 'num text-danger' : 'num'}>{fmt.qty(r1(l.balance))}</td>)}
                    <td className="text-end">{d.canManage && <Button size="sm" variant="ghost" onClick={() => setAdj({ ref: e.ref, name: e.name })}>{L.adjust}</Button>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {adj && <AdjustDialog person={adj} types={types} onClose={() => setAdj(null)} />}
        </Panel>
      );
    }}</Loaded>
  );
}

function AdjustDialog({ person, types, onClose }: { person: { ref: string; name: string }; types: string[]; onClose: () => void }) {
  const { t } = useT();
  const L = t.leave;
  const toast = useToast();
  const [f, setF] = useState({ type: types[0] ?? 'annual', kind: 'opening' as 'opening' | 'adjustment', days: '', reason: '' });
  const days = Number(f.days.replace(',', '.'));
  return (
    <FormDialog open onOpenChange={(o) => { if (!o) onClose(); }} title={`${L.adjust} · ${person.name}`} description={L.adjustHint} submitLabel={t.common.save}
      canSubmit={Number.isFinite(days) && days !== 0 && f.reason.trim().length >= 3}
      onSubmit={async () => { await api('POST', '/staff/leave/adjustments', { body: { person: person.ref, type: f.type, kind: f.kind, days, reason: f.reason.trim() } }); invalidate('leave'); toast(t.common.saved); onClose(); }}>
      <SelectField label={L.type} value={f.type} onChange={(v) => setF((x) => ({ ...x, type: v }))} options={types.map((ty) => ({ value: ty, label: (L.types as Record<string, string>)[ty] ?? ty }))} />
      <SelectField label={L.kind} value={f.kind} onChange={(v) => setF((x) => ({ ...x, kind: v as 'opening' | 'adjustment' }))} options={[{ value: 'opening', label: L.kinds.opening }, { value: 'adjustment', label: L.kinds.adjustment }]} />
      <TextField label={L.daysSigned} value={f.days} onChange={(v) => setF((x) => ({ ...x, days: v }))} inputMode="numeric" dir="ltr" />
      <TextField label={L.reason} value={f.reason} onChange={(v) => setF((x) => ({ ...x, reason: v }))} />
    </FormDialog>
  );
}

/* the company's leave rules (a country's draft values until the company confirms them) */
function PoliciesPanel() {
  const { t, fmt } = useT();
  const L = t.leave;
  const r = useResource((signal) => api<{ items: Policy[]; canManage: boolean }>('GET', '/staff/leave/policies', { signal }), [], ['leave']);
  const [edit, setEdit] = useState<Policy | null>(null);
  return (
    <Loaded r={r}>{(d) => (
      <Panel title={L.rules} className="mt-3">
        <ul className="divide-y divide-line text-sm" data-rules>
          {d.items.map((p) => (
            <li key={p.type} className="flex flex-wrap items-center gap-2 py-2" data-rule={p.type}>
              <span className="font-medium">{(L.types as Record<string, string>)[p.type] ?? p.type}</span>
              <span>{fill(L.ruleLine, { n: fmt.qty(p.annualDays), a: L.accruals[p.accrual], h: p.countHolidays ? L.allDays : L.workDays, e: L.enforces[p.enforce] })}</span>
              {p.draft && <Badge tone="warning">{L.draftBadge}</Badge>}
              {d.canManage && <Button size="sm" variant="ghost" className="ms-auto" onClick={() => setEdit(p)}>{L.editRule}</Button>}
            </li>
          ))}
        </ul>
        {edit && <PolicyDialog p={edit} onClose={() => setEdit(null)} />}
      </Panel>
    )}</Loaded>
  );
}

function PolicyDialog({ p, onClose }: { p: Policy; onClose: () => void }) {
  const { t } = useT();
  const L = t.leave;
  const toast = useToast();
  const [f, setF] = useState({ annualDays: String(p.annualDays), accrual: p.accrual, countHolidays: p.countHolidays ? 'yes' : 'no', enforce: p.enforce });
  const n = Number(f.annualDays.replace(',', '.'));
  return (
    <FormDialog open onOpenChange={(o) => { if (!o) onClose(); }} title={`${L.editRule} · ${(L.types as Record<string, string>)[p.type] ?? p.type}`} description={p.draft ? L.draftHint : undefined} submitLabel={L.confirmRule} canSubmit={Number.isFinite(n) && n >= 0}
      onSubmit={async () => { await api('PUT', `/staff/leave/policies/${p.type}`, { body: { annualDays: n, accrual: f.accrual, countHolidays: f.countHolidays === 'yes', enforce: f.enforce, expectedVersion: p.version } }); invalidate('leave'); toast(t.common.saved); onClose(); }}>
      <TextField label={L.annualDays} value={f.annualDays} onChange={(v) => setF((x) => ({ ...x, annualDays: v }))} inputMode="numeric" dir="ltr" />
      <SelectField label={L.accrual} value={f.accrual} onChange={(v) => setF((x) => ({ ...x, accrual: v as 'monthly' | 'yearly' }))} options={[{ value: 'monthly', label: L.accruals.monthly }, { value: 'yearly', label: L.accruals.yearly }]} />
      <SelectField label={L.counting} value={f.countHolidays} onChange={(v) => setF((x) => ({ ...x, countHolidays: v }))} options={[{ value: 'no', label: L.workDays }, { value: 'yes', label: L.allDays }]} />
      <SelectField label={L.enforce} value={f.enforce} onChange={(v) => setF((x) => ({ ...x, enforce: v as 'warn' | 'block' }))} options={[{ value: 'warn', label: L.enforces.warn }, { value: 'block', label: L.enforces.block }]} />
    </FormDialog>
  );
}
