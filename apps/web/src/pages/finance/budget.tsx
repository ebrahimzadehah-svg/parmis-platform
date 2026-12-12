/* Budgets, step F-7b (ADR-076): the budgets of a fiscal year with their versions, the lines of one (edited while a draft:
   a result account, an optional project, a yearly amount spread evenly), its approval by someone other than its author
   and its revision with a reason; and the budget against actual through a date, with a chart through the shared chart
   layer and what no line covers. */
import { useState } from 'react';
import { PiggyBank, Plus, Trash2 } from 'lucide-react';
import { Badge, BarChart, Button, EmptyState, Panel, Segmented } from '@pax/ui';
import { api } from '@/lib/api';
import { invalidate, useResource } from '@/lib/data';
import { fill, useT } from '@/lib/i18n';
import { FormDialog, TextField, errorText, useToast } from '@/lib/ui';
import { Loaded } from '../common';

interface List { years: { id: string; year: number; state: string }[]; can: { write: boolean; approve: boolean }; me: string; items: { id: string; name: string; versionNo: number; state: 'draft' | 'approved' | 'superseded'; reason: string | null; author: string; version: number; year: number; yearId: string }[] }
interface Budget { id: string; name: string; versionNo: number; state: 'draft' | 'approved' | 'superseded'; version: number; author: string; decimals: number; lines: { account: string; name: string | null; project: string | null; amounts: string[]; annual: string }[] }
interface Compare { rows: { account: string; name: string | null; project: string | null; side: 'income' | 'expense'; annual: string; budget: string; actual: string; difference: string; used: number | null; unfavourable: boolean }[]; outside: { account: string; name: string | null; project: string | null; actual: string }[] }
const field = 'h-8 rounded-lg border border-line-input bg-surface px-2 text-sm';
const today = () => new Date().toISOString().slice(0, 10);
const clean = (v: string) => v.replace(/[,٬\s]/g, '').replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)));
const tone = (s: string) => (s === 'approved' ? 'success' : s === 'draft' ? 'info' : 'neutral') as 'success' | 'info' | 'neutral';

export function BudgetView({ e }: { e: { id: string } }) {
  const { t, fmt } = useT();
  const B = t.budget;
  const toast = useToast();
  const r = useResource((signal) => api<List>('GET', `/finance/entities/${e.id}/budgets`, { signal }), [e.id], ['finance']);
  const [yearId, setYearId] = useState<string | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const act = async (fn: () => Promise<unknown>, done: string) => { try { await fn(); invalidate('finance'); toast(done); } catch (z) { const m = errorText(t, z); if (m) toast(m, 'danger'); } };
  return (
    <Loaded r={r}>{(d) => {
      const y = yearId ?? d.years[0]?.id ?? null;
      const items = d.items.filter((x) => x.yearId === y);
      const current = items.find((x) => x.id === picked) ?? items.find((x) => x.state === 'draft') ?? items.find((x) => x.state === 'approved') ?? items[0] ?? null;
      return (
        <div className="grid gap-4">
          <Panel flush title={B.title} icon={<PiggyBank className="size-4" />} actions={<div className="flex items-center gap-2">
            {d.years.length > 0 && <select aria-label={B.year} className={field} value={y ?? ''} onChange={(x) => { setYearId(x.target.value); setPicked(null); }}>{d.years.map((v) => <option key={v.id} value={v.id}>{fmt.num(v.year)}</option>)}</select>}
            {d.can.write && y && <Button size="sm" variant="secondary" onClick={() => setCreating(true)} data-new-budget><Plus className="size-3.5" />{B.add}</Button>}
          </div>}>
            <p className="border-b border-line bg-info-soft px-4 py-1.5 text-xs text-info">{B.hint}</p>
            {items.length === 0 ? <EmptyState title={B.none} /> : (
              <ul className="divide-y divide-line" data-budgets>{items.map((x) => (
                <li key={x.id}><button type="button" className={`flex w-full items-center gap-2 px-4 py-2 text-start text-sm hover:bg-surface-2 ${current?.id === x.id ? 'bg-surface-2' : ''}`} onClick={() => setPicked(x.id)} data-budget={`${x.name}|${x.versionNo}`}>
                  <span className="flex-1">{x.name}{fmt.sep}{fill(B.versionN, { n: fmt.num(x.versionNo) })}{x.reason && <span className="block text-2xs text-fg-3">{x.reason}</span>}</span>
                  <Badge tone={tone(x.state)}>{B.states[x.state]}</Badge>
                </button></li>))}</ul>
            )}
          </Panel>
          {current && <BudgetDetail key={current.id} id={current.id} canWrite={d.can.write} canApprove={d.can.approve && current.author !== d.me} act={act} />}
          {creating && y && <FormNew le={e.id} yearId={y} onClose={() => setCreating(false)} />}
        </div>
      );
    }}</Loaded>
  );
}

function BudgetDetail({ id, canWrite, canApprove, act }: { id: string; canWrite: boolean; canApprove: boolean; act: (fn: () => Promise<unknown>, done: string) => Promise<void> }) {
  const { t, fmt } = useT();
  const B = t.budget;
  const r = useResource((signal) => api<Budget>('GET', `/finance/budgets/${id}`, { signal }), [id], ['finance']);
  const [through, setThrough] = useState(today());
  const [view, setView] = useState<'lines' | 'compare'>('compare');
  const [editing, setEditing] = useState(false);
  const [revising, setRevising] = useState(false);
  const c = useResource((signal) => api<Compare>('GET', `/finance/budgets/${id}/compare?through=${through}`, { signal }), [id, through], ['finance']);
  const n = (v: string) => fmt.num(Number(v));
  return (
    <Loaded r={r}>{(b) => (
      <Panel flush title={`${b.name}${fmt.sep}${fill(B.versionN, { n: fmt.num(b.versionNo) })}`} actions={<div className="flex items-center gap-2">
        <Segmented ariaLabel={B.title} value={view} onChange={(v) => setView(v as typeof view)} options={[{ value: 'compare', label: B.compare }, { value: 'lines', label: B.lines }]} />
        {canWrite && b.state === 'draft' && <Button size="sm" variant="secondary" onClick={() => setEditing(true)} data-edit-budget>{B.edit}</Button>}
        {canApprove && b.state === 'draft' && b.lines.length > 0 && <Button size="sm" variant="primary" onClick={() => void act(() => api('POST', `/finance/budgets/${id}/approve`, { body: { expectedVersion: b.version } }), B.approved)} data-approve-budget>{B.approve}</Button>}
        {canWrite && b.state === 'approved' && <Button size="sm" variant="secondary" onClick={() => setRevising(true)} data-revise-budget>{B.revise}</Button>}
      </div>}>
        {view === 'lines' ? (b.lines.length === 0 ? <EmptyState title={B.noLines} /> : (
          <table className="w-full text-sm" data-budget-lines>
            <thead className="bg-surface-2 text-2xs text-fg-2"><tr className="[&>th]:px-3 [&>th]:py-1.5 [&>th]:text-start [&>th]:font-medium"><th>{B.account}</th><th>{B.project}</th><th>{B.annual}</th><th>{B.perPeriod}</th></tr></thead>
            <tbody className="divide-y divide-line">{b.lines.map((l) => <tr key={`${l.account}|${l.project ?? ''}`} className="[&>td]:px-3 [&>td]:py-1.5"><td><span className="num">{l.account}</span>{l.name ? ` · ${l.name}` : ''}</td><td>{l.project ?? B.allProjects}</td><td className="num">{n(l.annual)}</td><td className="num text-xs">{n(l.amounts[0] ?? '0')}</td></tr>)}</tbody>
          </table>
        )) : (<>
          <div className="flex items-center gap-2 border-b border-line px-4 py-2 text-xs"><label className="flex items-center gap-1">{B.through}<input type="date" aria-label={B.through} className={field} value={through} onChange={(x) => x.target.value && setThrough(x.target.value)} dir="ltr" /></label></div>
          <Loaded r={c}>{(d) => d.rows.length === 0 ? <EmptyState title={B.noLines} /> : (<>
            <div className="px-4 py-3"><BarChart data={d.rows.map((x) => ({ x: `${x.account}|${x.project ?? ''}`, values: [Number(x.budget), Number(x.actual)] }))} series={[{ label: B.budgetCol, role: 'budget' }, { label: B.actual, role: 'actual' }]} mode="overlap" height={200}
              xLabel={(x) => x.replace(/\|$/, '').replace('|', ' · ')} yFormat={(v) => fmt.compact(v)} valueFormat={(v) => fmt.num(v)} ariaLabel={B.chart} legend /></div>
            <table className="w-full text-sm" data-budget-compare>
              <thead className="bg-surface-2 text-2xs text-fg-2"><tr className="[&>th]:px-3 [&>th]:py-1.5 [&>th]:text-start [&>th]:font-medium"><th>{B.account}</th><th>{B.project}</th><th>{B.budgetCol}</th><th>{B.actual}</th><th>{B.difference}</th><th>{B.used}</th></tr></thead>
              <tbody className="divide-y divide-line">{d.rows.map((x) => (
                <tr key={`${x.account}|${x.project ?? ''}`} className="[&>td]:px-3 [&>td]:py-1.5" data-compare-row={`${x.account}|${x.project ?? ''}`} data-unfavourable={x.unfavourable ? 'yes' : 'no'}>
                  <td><span className="num">{x.account}</span>{x.name ? ` · ${x.name}` : ''}<span className="block text-2xs text-fg-3">{B.sides[x.side]}</span></td><td>{x.project ?? B.allProjects}</td>
                  <td className="num">{n(x.budget)}</td><td className="num">{n(x.actual)}</td><td className={`num ${x.unfavourable ? 'text-danger' : 'text-success'}`}>{n(x.difference)}</td>
                  <td className="num" data-used>{x.used === null ? '—' : fill(B.pct, { n: fmt.qty(x.used) })}</td>
                </tr>))}</tbody>
            </table>
            {d.outside.length > 0 && <div className="border-t border-line px-4 py-2 text-xs" data-budget-outside><b>{B.outside}</b><ul className="mt-1 space-y-0.5">{d.outside.map((x) => <li key={`${x.account}|${x.project ?? ''}`}><span className="num">{x.account}</span>{x.name ? `${fmt.sep}${x.name}` : ''}{x.project ? `${fmt.sep}${x.project}` : ''}{fmt.sep}{n(x.actual)}</li>)}</ul></div>}
          </>)}</Loaded>
        </>)}
        {editing && <LinesDialog b={b} onClose={() => setEditing(false)} />}
        {revising && <ReviseDialog id={id} onClose={() => setRevising(false)} />}
      </Panel>
    )}</Loaded>
  );
}

function FormNew({ le, yearId, onClose }: { le: string; yearId: string; onClose: () => void }) {
  const { t } = useT();
  const B = t.budget;
  const [name, setName] = useState('');
  return (
    <FormDialog open onOpenChange={(o) => { if (!o) onClose(); }} title={B.add} description={B.addHelp} submitLabel={t.common.save} canSubmit={name.trim().length >= 2}
      onSubmit={async () => { await api('POST', `/finance/entities/${le}/budgets`, { body: { fiscalYearId: yearId, name: name.trim() } }); invalidate('finance'); onClose(); }}>
      <TextField label={B.name} value={name} onChange={setName} />
    </FormDialog>
  );
}

function LinesDialog({ b, onClose }: { b: Budget; onClose: () => void }) {
  const { t } = useT();
  const B = t.budget;
  const [rows, setRows] = useState(() => b.lines.map((l) => ({ account: l.account, project: l.project ?? '', annual: l.annual })));
  const set = (i: number, k: 'account' | 'project' | 'annual', v: string) => setRows((x) => x.map((r, j) => (j === i ? { ...r, [k]: v } : r)));
  const ok = rows.every((r) => /^\d{2,20}$/.test(r.account) && /^\d+(\.\d+)?$/.test(clean(r.annual)));
  return (
    <FormDialog open wide onOpenChange={(o) => { if (!o) onClose(); }} title={B.edit} description={B.editHelp} submitLabel={t.common.save} canSubmit={ok}
      onSubmit={async () => { await api('PUT', `/finance/budgets/${b.id}/lines`, { body: { expectedVersion: b.version, lines: rows.map((r) => ({ account: r.account, project: r.project.trim() || null, annual: clean(r.annual), amounts: null })) } }); invalidate('finance'); onClose(); }}>
      <div className="grid gap-2" data-lines-editor>
        {rows.map((r, i) => (
          <div key={i} className="grid grid-cols-[1fr_1fr_1fr_auto] items-end gap-2">
            <TextField label={B.account} value={r.account} onChange={(v) => set(i, 'account', v)} inputMode="numeric" dir="ltr" />
            <TextField label={B.project} value={r.project} onChange={(v) => set(i, 'project', v)} dir="ltr" />
            <TextField label={B.annual} value={r.annual} onChange={(v) => set(i, 'annual', v)} inputMode="numeric" dir="ltr" />
            <Button size="sm" variant="ghost" aria-label={B.remove} onClick={() => setRows((x) => x.filter((_, j) => j !== i))}><Trash2 className="size-3.5" /></Button>
          </div>
        ))}
        <Button size="sm" variant="secondary" className="justify-self-start" onClick={() => setRows((x) => [...x, { account: '', project: '', annual: '' }])} data-add-line><Plus className="size-3.5" />{B.addLine}</Button>
      </div>
    </FormDialog>
  );
}

function ReviseDialog({ id, onClose }: { id: string; onClose: () => void }) {
  const { t } = useT();
  const B = t.budget;
  const [reason, setReason] = useState('');
  return (
    <FormDialog open onOpenChange={(o) => { if (!o) onClose(); }} title={B.revise} description={B.reviseHelp} submitLabel={B.revise} canSubmit={reason.trim().length >= 5}
      onSubmit={async () => { await api('POST', `/finance/budgets/${id}/revise`, { body: { reason: reason.trim() } }); invalidate('finance'); onClose(); }}>
      <TextField label={B.reason} value={reason} onChange={setReason} />
    </FormDialog>
  );
}
