/* Change management (PHASE6_PLAN 6.1 step PC-8b; legacy chg.js): the register of trends and change requests, the
   client's decision and applying an approved change to the budget, the schedule and a baseline revision that carries
   only this change. Money is shown only with the cost permission. */
import { useMemo, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { changeStats, type ChangeStatus } from '@pax/domain';
import { Badge, Button, cn, Dialog, DialogContent, EmptyState, KpiTile, Panel, Segmented, type Tone } from '@pax/ui';
import { api } from '@/lib/api';
import { invalidate, useResource } from '@/lib/data';
import { fill, useT } from '@/lib/i18n';
import { ConfirmDialog, errorText, useStepUp, useToast } from '@/lib/ui';
import { Loaded } from '../common';
import type { CostData } from './cost';
import type { ScheduleData } from './workspace';

type Source = 'employer' | 'design' | 'site' | 'regulatory' | 'contractor';
interface Change {
  id: string; number: string; trendNumber: string | null; status: ChangeStatus; title: string; source: Source; identifiedOn: string; description: string | null; probability: number | null; currency: string;
  est: { revenue: number | null; cost: number | null; days: number }; activities: string[]; costSplit: { accountId: string; amount: number | null }[];
  submittedOn: string | null; submittedRef: string | null; decidedOn: string | null; decisionRef: string | null;
  approved: { revenue: number | null; cost: number | null; days: number } | null;
  applied: null | { at: string; budget: { accountId: string; amount: number }[] | null; schedule: { mode: 'new' | 'extend'; activityId: string | null; baselineNumber: number } | null;
    contract?: { contractId: string; contractCode: string; revisionId: string; number: number; at: string } | null };
  version: number;
}
interface Register { items: Change[]; canCost: boolean; canManage: boolean; canApplyBudget: boolean; canApplySchedule: boolean }

const SOURCES: Source[] = ['employer', 'design', 'site', 'regulatory', 'contractor'];
const TONE: Record<ChangeStatus, Tone> = { trend: 'neutral', draft: 'warning', submitted: 'info', approved: 'success', rejected: 'danger', withdrawn: 'neutral', implemented: 'success' };
const today = () => new Date().toISOString().slice(0, 10);

export function ChangesPage({ projectId }: { projectId: string }) {
  const reg = useResource((signal) => api<Register>('GET', `/project-controls/projects/${projectId}/changes`, { signal }), [projectId], ['changes']);
  const sched = useResource((signal) => api<ScheduleData>('GET', `/project-controls/projects/${projectId}/schedule`, { signal }), [projectId], ['schedule']);
  return <Loaded r={reg}>{(r) => <Loaded r={sched}>{(d) => <Changes projectId={projectId} r={r} d={d} />}</Loaded>}</Loaded>;
}

function Changes({ projectId, r, d }: { projectId: string; r: Register; d: ScheduleData }) {
  const { t, fmt } = useT();
  const c = t.chg;
  const [tab, setTab] = useState<'register' | 'trends'>('register');
  const [open, setOpen] = useState<Change | 'new-cr' | 'new-trend' | null>(null);
  const cost = useResource((signal) => (r.canCost ? api<CostData>('GET', `/project-controls/projects/${projectId}/cost`, { signal, quiet: true }).catch(() => null) : Promise.resolve(null)), [projectId, r.canCost], ['cost']);
  const base = cost.data?.settings.baseCurrency ?? r.items[0]?.currency ?? 'IRR';
  const st = changeStats(r.items.map((x) => ({ status: x.status, probability: x.probability, est: { revenue: x.est.revenue ?? 0, cost: x.est.cost ?? 0, days: x.est.days }, approved: x.approved ? { revenue: x.approved.revenue ?? 0, cost: x.approved.cost ?? 0, days: x.approved.days } : null })));
  const list = r.items.filter((x) => (tab === 'trends' ? x.status === 'trend' : x.status !== 'trend'));
  const money = (v: number | null, cur: string) => (v === null ? '—' : v ? fmt.money(v, cur) : '—');
  const current = open && typeof open === 'object' ? r.items.find((x) => x.id === open.id) ?? open : open;
  return (
    <div className="flex flex-col gap-4">
      <p className="max-w-3xl text-sm text-fg-2">{c.sub}</p>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <KpiTile label={c.k.trends} value={fmt.num(st.trends)} sub={r.canCost ? fill(c.k.trendRisk, { c: fmt.compact(st.trendCostRisk), d: fmt.num(Math.round(st.trendDaysRisk)) }) : undefined} />
        <KpiTile label={c.k.open} value={fmt.num(st.open)} sub={r.canCost ? fill(c.k.openSub, { r: fmt.compact(st.openRevenue), c: fmt.compact(st.openCost) }) : undefined} />
        {r.canCost && <KpiTile label={c.k.aprRevenue} value={`${st.approvedRevenue >= 0 ? '+' : ''}${fmt.compact(st.approvedRevenue)}`} tone="success" sub={base} />}
        {r.canCost && <KpiTile label={c.k.aprCost} value={`${st.approvedCost >= 0 ? '+' : ''}${fmt.compact(st.approvedCost)}`} sub={base} />}
        <KpiTile label={c.k.aprDays} value={fill(c.k.days, { n: fmt.num(st.approvedDays) })} />
        <KpiTile label={c.k.rejected} value={fmt.num(st.rejected)} />
      </div>
      <Panel flush title={tab === 'trends' ? c.trends : c.register} meta={fmt.num(list.length)} actions={
        <div className="flex flex-wrap items-center gap-2">
          <Segmented ariaLabel={c.title} value={tab} onChange={setTab} options={[{ value: 'register', label: c.register }, { value: 'trends', label: c.trends }]} />
          {r.canManage && <Button size="sm" variant="primary" onClick={() => setOpen(tab === 'trends' ? 'new-trend' : 'new-cr')}><Plus className="size-3.5" />{tab === 'trends' ? c.newTrend : c.newCr}</Button>}
        </div>}>
        {list.length === 0 ? <EmptyState title={c.none} /> : (
          <div className="overflow-x-auto scroll-thin">
            <table className="w-full min-w-[980px] text-sm">
              <thead className="bg-surface-2 text-2xs text-fg-2"><tr className="[&>th]:px-3 [&>th]:py-2 [&>th]:text-start [&>th]:font-medium">
                <th>{c.cols.number}</th><th>{c.cols.title}</th><th>{c.cols.source}</th><th>{c.cols.date}</th>{tab === 'trends' && <th className="text-end">{c.cols.probability}</th>}
                {r.canCost && <th className="text-end">{c.cols.revenue}</th>}{r.canCost && <th className="text-end">{c.cols.cost}</th>}<th className="text-end">{c.cols.days}</th><th>{c.cols.status}</th><th />
              </tr></thead>
              <tbody className="divide-y divide-line">
                {list.map((x) => {
                  const fig = x.approved && (x.status === 'approved' || x.status === 'implemented') ? x.approved : x.est;
                  return (
                    <tr key={x.id} className="hover:bg-surface-2/60 [&>td]:px-3 [&>td]:py-1.5">
                      <td className="whitespace-nowrap text-xs" dir="ltr">{x.number}</td>
                      <td><button type="button" className="text-start hover:underline" onClick={() => setOpen(x)}>{x.title}</button></td>
                      <td className="text-xs">{c.sources[x.source]}</td><td className="num text-xs">{fmt.date(x.identifiedOn)}</td>
                      {tab === 'trends' && <td className="num text-end text-xs">{x.probability === null ? '—' : fmt.pct(x.probability / 100)}</td>}
                      {r.canCost && <td className="num whitespace-nowrap text-end text-xs">{money(fig.revenue, x.currency)}</td>}
                      {r.canCost && <td className="num whitespace-nowrap text-end text-xs">{money(fig.cost, x.currency)}</td>}
                      <td className="num text-end text-xs">{fig.days ? fmt.num(fig.days) : '—'}</td>
                      <td><Badge tone={TONE[x.status]}>{c.statuses[x.status]}</Badge></td>
                      <td className="text-end"><Button size="sm" variant="ghost" onClick={() => setOpen(x)}>{c.open}</Button></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
      {current && <ChangeDialog projectId={projectId} r={r} d={d} accounts={cost.data?.accounts ?? []} base={base} x={typeof current === 'object' ? current : null} kind={current === 'new-trend' ? 'trend' : 'cr'} onClose={() => setOpen(null)} />}
    </div>
  );
}

function ChangeDialog({ projectId, r, d, accounts, base, x, kind, onClose }: { projectId: string; r: Register; d: ScheduleData; accounts: { id: string; code: string; name: string }[]; base: string; x: Change | null; kind: 'trend' | 'cr'; onClose: () => void }) {
  const { t, fmt } = useT();
  const c = t.chg;
  const toast = useToast(); const stepUp = useStepUp();
  const editable = r.canManage && (!x || x.status === 'trend' || x.status === 'draft');
  const [f, setF] = useState(() => ({
    title: x?.title ?? '', source: x?.source ?? ('employer' as Source), identifiedOn: x?.identifiedOn ?? d.schedule?.dataDate ?? today(), description: x?.description ?? '',
    probability: String(x?.probability ?? (kind === 'trend' ? 50 : '')), currency: x?.currency ?? base,
    revenue: x?.est.revenue === null || x?.est.revenue === undefined ? '' : String(x.est.revenue), cost: x?.est.cost === null || x?.est.cost === undefined ? '' : String(x.est.cost), days: String(x?.est.days ?? 0),
    activities: x?.activities ?? [], split: (x?.costSplit ?? []).map((s) => ({ accountId: s.accountId, amount: s.amount === null ? '' : String(s.amount) })),
  }));
  const [step, setStep] = useState({ date: d.schedule?.dataDate ?? today(), ref: '', revenue: String(x?.est.revenue ?? ''), cost: String(x?.est.cost ?? ''), days: String(x?.est.days ?? 0) });
  const [apply, setApply] = useState({ budget: !x?.applied?.budget, account: accounts[0]?.id ?? '', schedule: !x?.applied?.schedule, mode: 'new' as 'new' | 'extend' });
  const [busy, setBusy] = useState(false);
  const [del, setDel] = useState(false);
  const leaves = useMemo(() => { const parents = new Set(d.activities.map((a) => a.parentId).filter(Boolean)); return d.activities.filter((a) => !parents.has(a.id)); }, [d.activities]);
  const names = new Map(d.activities.map((a) => [a.id, a]));
  const inp = 'h-8 w-full rounded-lg border border-line-input bg-surface px-2 text-sm disabled:bg-surface-2';
  const field = (label: string, el: React.ReactNode, wide = false) => <label className={cn('flex flex-col gap-1 text-xs text-fg-2', wide && 'sm:col-span-2 lg:col-span-3')}>{label}{el}</label>;
  const body = () => ({
    title: f.title.trim(), source: f.source, identifiedOn: f.identifiedOn, description: f.description.trim() || null, probability: f.probability === '' ? null : Math.min(100, Math.max(0, Math.round(Number(f.probability)))),
    currency: f.currency, estDays: Math.round(Number(f.days) || 0), activities: f.activities,
    ...(r.canCost ? { estRevenue: Number(f.revenue) || 0, estCost: Number(f.cost) || 0, costSplit: f.split.filter((s) => s.accountId && Number(s.amount)).map((s) => ({ accountId: s.accountId, amount: Number(s.amount) })) } : {}),
  });
  const run = async (fn: () => Promise<unknown>, done = true) => {
    setBusy(true);
    try { await fn(); toast(c.saved); invalidate('changes'); invalidate('schedule'); invalidate('cost'); if (done) onClose(); }
    catch (e) { const m = errorText(t, e); if (m) toast(m, 'danger'); }
    finally { setBusy(false); }
  };
  const go = (to: string, extra: Record<string, unknown> = {}) => run(() => api('POST', `/project-controls/projects/${projectId}/changes/${x!.id}/transition`, { body: { to, date: step.date, ...(step.ref.trim() ? { reference: step.ref.trim() } : {}), ...extra } }));
  const ok = f.title.trim() && /^[A-Z]{3}$/.test(f.currency);
  const aprCost = x?.approved?.cost ?? 0; const aprDays = x?.approved?.days ?? 0;
  const needBudget = Boolean(x && !x.applied?.budget && aprCost); const needSchedule = Boolean(x && !x.applied?.schedule && aprDays);
  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent title={x ? `${x.number} — ${x.title}` : kind === 'trend' ? c.newTrend : c.newCr} description={x ? c.flow[x.status] : undefined} closeLabel={t.common.close} className="w-[min(860px,calc(100vw-32px))]">
        <div className="flex max-h-[76vh] flex-col gap-4 overflow-y-auto p-4">
          {x && <div className="flex flex-wrap items-center gap-2 text-xs"><Badge tone={TONE[x.status]}>{c.statuses[x.status]}</Badge>{x.trendNumber && <span className="text-fg-3" dir="ltr">{x.trendNumber}</span>}
            {x.submittedOn && <span className="text-fg-2">{c.submitDate}: {fmt.date(x.submittedOn)} {x.submittedRef}</span>}{x.decidedOn && <span className="text-fg-2">{c.decisionDate}: {fmt.date(x.decidedOn)} {x.decisionRef}</span>}</div>}

          <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {field(c.cols.title, <input value={f.title} maxLength={300} disabled={!editable} onChange={(e) => setF({ ...f, title: e.target.value })} className={inp} />, true)}
            {field(c.cols.source, <select value={f.source} disabled={!editable} onChange={(e) => setF({ ...f, source: e.target.value as Source })} className={inp}>{SOURCES.map((s) => <option key={s} value={s}>{c.sources[s]}</option>)}</select>)}
            {field(c.cols.date, <input type="date" value={f.identifiedOn} disabled={!editable} onChange={(e) => setF({ ...f, identifiedOn: e.target.value })} className={inp} dir="ltr" />)}
            {(kind === 'trend' || x?.status === 'trend') && field(c.probability, <input type="number" min={0} max={100} value={f.probability} disabled={!editable} onChange={(e) => setF({ ...f, probability: e.target.value })} className={inp} />)}
            {field(c.description, <textarea rows={3} value={f.description} maxLength={4000} disabled={!editable} onChange={(e) => setF({ ...f, description: e.target.value })} className={cn(inp, 'h-auto py-1.5')} />, true)}
          </section>

          <section>
            <p className="mb-2 text-sm font-semibold">{c.estimate}</p>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {r.canCost && field(c.revenue, <input type="number" step="any" value={f.revenue} disabled={!editable} onChange={(e) => setF({ ...f, revenue: e.target.value })} className={cn(inp, 'num')} title={c.revenueHint} />)}
              {r.canCost && field(c.cost, <input type="number" step="any" value={f.cost} disabled={!editable} onChange={(e) => setF({ ...f, cost: e.target.value })} className={cn(inp, 'num')} />)}
              {r.canCost && field(c.currency, <input value={f.currency} maxLength={3} disabled={!editable} onChange={(e) => setF({ ...f, currency: e.target.value.toUpperCase() })} className={inp} dir="ltr" />)}
              {field(c.days, <input type="number" value={f.days} disabled={!editable} onChange={(e) => setF({ ...f, days: e.target.value })} className={cn(inp, 'num')} />)}
            </div>
            <p className="mt-1 text-2xs text-fg-3">{c.revenueHint} {c.revenueLater}</p>
          </section>

          <section>
            <p className="mb-1 text-xs font-medium text-fg-2">{c.affected}</p>
            <div className="flex flex-wrap items-center gap-1.5">
              {f.activities.map((id) => <span key={id} className="inline-flex items-center gap-1 rounded-md bg-surface-2 px-2 py-0.5 text-xs"><span dir="ltr" className="text-fg-3">{names.get(id)?.code}</span>{names.get(id)?.name ?? '?'}{editable && <button type="button" aria-label={c.del} onClick={() => setF({ ...f, activities: f.activities.filter((a) => a !== id) })}>×</button>}</span>)}
              {editable && <select value="" onChange={(e) => e.target.value && setF({ ...f, activities: [...new Set([...f.activities, e.target.value])] })} className="h-7 max-w-xs rounded-lg border border-line-input bg-surface px-1.5 text-xs" aria-label={c.addActivity}><option value="">+ {c.addActivity}</option>{leaves.filter((a) => !f.activities.includes(a.id)).map((a) => <option key={a.id} value={a.id}>{a.code} — {a.name.slice(0, 60)}</option>)}</select>}
            </div>
          </section>

          {r.canCost && accounts.length > 0 && (
            <section>
              <p className="mb-1 text-xs font-medium text-fg-2">{c.split}</p>
              <div className="flex flex-col gap-1.5">
                {f.split.map((s, i) => (
                  <div key={i} className="flex items-center gap-2">
                    <select value={s.accountId} disabled={!editable} onChange={(e) => setF({ ...f, split: f.split.map((q, j) => (j === i ? { ...q, accountId: e.target.value } : q)) })} className="h-8 max-w-xs flex-1 rounded-lg border border-line-input bg-surface px-2 text-sm"><option value="">—</option>{accounts.map((a) => <option key={a.id} value={a.id}>{a.code} · {a.name}</option>)}</select>
                    <input type="number" step="any" value={s.amount} disabled={!editable} onChange={(e) => setF({ ...f, split: f.split.map((q, j) => (j === i ? { ...q, amount: e.target.value } : q)) })} className="num h-8 w-40 rounded-lg border border-line-input bg-surface px-2 text-sm" aria-label={c.cost} />
                    {editable && <button type="button" aria-label={c.del} className="rounded p-1 text-fg-3 hover:text-danger" onClick={() => setF({ ...f, split: f.split.filter((_, j) => j !== i) })}><Trash2 className="size-3.5" /></button>}
                  </div>
                ))}
                {editable && <Button size="sm" variant="ghost" className="self-start" onClick={() => setF({ ...f, split: [...f.split, { accountId: accounts[0]!.id, amount: String(Math.max(0, (Number(f.cost) || 0) - f.split.reduce((n, s) => n + (Number(s.amount) || 0), 0))) }] })}><Plus className="size-3.5" />{c.addSplit}</Button>}
              </div>
            </section>
          )}

          {editable && <div className="flex justify-end gap-2">
            {x && <Button variant="ghost" onClick={() => setDel(true)}>{c.del}</Button>}
            <Button variant="primary" disabled={!ok || busy} onClick={() => void run(() => (x ? api('PUT', `/project-controls/projects/${projectId}/changes/${x.id}?version=${x.version}`, { body: body() }) : api('POST', `/project-controls/projects/${projectId}/changes`, { body: { ...body(), kind } })), !x)}>{x ? c.edit : kind === 'trend' ? c.newTrend : c.newCr}</Button>
          </div>}

          {/* the flow */}
          {x && r.canManage && (x.status === 'trend' || x.status === 'draft' || x.status === 'submitted') && (
            <section className="rounded-lg border border-line p-3">
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {x.status !== 'trend' && field(x.status === 'draft' ? c.submitDate : c.decisionDate, <input type="date" value={step.date} onChange={(e) => setStep({ ...step, date: e.target.value })} className={inp} dir="ltr" />)}
                {x.status !== 'trend' && field(x.status === 'draft' ? c.letter : c.voRef, <input value={step.ref} maxLength={120} onChange={(e) => setStep({ ...step, ref: e.target.value })} className={inp} dir="ltr" />)}
                {x.status === 'submitted' && r.canCost && field(c.aprRevenue, <input type="number" step="any" value={step.revenue} onChange={(e) => setStep({ ...step, revenue: e.target.value })} className={cn(inp, 'num')} />)}
                {x.status === 'submitted' && r.canCost && field(c.aprCost, <input type="number" step="any" value={step.cost} onChange={(e) => setStep({ ...step, cost: e.target.value })} className={cn(inp, 'num')} />)}
                {x.status === 'submitted' && field(c.aprDays, <input type="number" value={step.days} onChange={(e) => setStep({ ...step, days: e.target.value })} className={cn(inp, 'num')} />)}
              </div>
              <div className="mt-3 flex flex-wrap justify-end gap-2">
                <Button variant="ghost" disabled={busy} onClick={() => void go('withdrawn')}>{c.withdraw}</Button>
                {x.status === 'trend' && <Button variant="primary" disabled={busy} onClick={() => void go('draft')}>{c.toDraft}</Button>}
                {x.status === 'draft' && <Button variant="primary" disabled={busy} onClick={() => void go('submitted')}>{c.submit}</Button>}
                {x.status === 'submitted' && <Button variant="secondary" disabled={busy} onClick={() => void go('rejected')}>{c.reject}</Button>}
                {x.status === 'submitted' && <Button variant="primary" disabled={busy} onClick={() => void go('approved', r.canCost ? { approved: { revenue: Number(step.revenue) || 0, cost: Number(step.cost) || 0, days: Math.round(Number(step.days) || 0) } } : {})}>{c.approve}</Button>}
              </div>
            </section>
          )}

          {x && (x.status === 'approved' || x.status === 'implemented') && <ContractRevision projectId={projectId} r={r} x={x} />}
          {x && (x.status === 'approved' || x.status === 'implemented') && (
            <section className="rounded-lg border border-success/40 bg-success-soft/30 p-3 text-sm">
              {x.applied && <p className="mb-2">{fill(c.applied, { what: [x.applied.budget ? fill(c.appliedBudget, { n: fmt.num(x.applied.budget.length) }) : '', x.applied.schedule ? fill(c.appliedSchedule, { n: String(x.applied.schedule.baselineNumber) }) : ''].filter(Boolean).join('، ') || '—' })}</p>}
              {(needBudget || needSchedule) && r.canManage && (
                <>
                  <p className="mb-2 font-semibold">{c.apply}</p>
                  {needBudget && r.canApplyBudget && r.canCost && <label className="mb-2 flex flex-wrap items-center gap-2"><input type="checkbox" checked={apply.budget} onChange={(e) => setApply({ ...apply, budget: e.target.checked })} />{fill(c.applyBudget, { c: fmt.money(aprCost, x.currency) })}
                    {!x.costSplit.some((s) => s.amount) && <select value={apply.account} onChange={(e) => setApply({ ...apply, account: e.target.value })} className="h-7 rounded-lg border border-line-input bg-surface px-1.5 text-xs" aria-label={c.applyAccount}>{accounts.map((a) => <option key={a.id} value={a.id}>{a.code} · {a.name}</option>)}</select>}</label>}
                  {needSchedule && r.canApplySchedule && <div className="mb-2">
                    <label className="flex items-center gap-2"><input type="checkbox" checked={apply.schedule} onChange={(e) => setApply({ ...apply, schedule: e.target.checked })} />{fill(c.applySchedule, { n: fmt.num(aprDays) })}</label>
                    <div className="ms-6 mt-1 flex flex-col gap-1 text-xs">
                      <label className="flex items-center gap-2"><input type="radio" name="mode" checked={apply.mode === 'new'} onChange={() => setApply({ ...apply, mode: 'new' })} />{fill(c.modeNew, { no: x.number })}</label>
                      {x.activities.length > 0 && <label className="flex items-center gap-2"><input type="radio" name="mode" checked={apply.mode === 'extend'} onChange={() => setApply({ ...apply, mode: 'extend' })} />{c.modeExtend}</label>}
                      <p className="text-2xs text-fg-3">{c.applyNote}</p>
                    </div>
                  </div>}
                  {(!r.canApplyBudget || !r.canApplySchedule) && <p className="mb-2 text-2xs text-fg-3">{c.noPerm}</p>}
                  <div className="flex justify-end"><Button variant="primary" disabled={busy || !((needBudget && apply.budget && r.canApplyBudget) || (needSchedule && apply.schedule && r.canApplySchedule))}
                    onClick={() => void run(() => stepUp(() => api('POST', `/project-controls/projects/${projectId}/changes/${x.id}/apply`, { body: { budget: Boolean(needBudget && apply.budget && r.canApplyBudget), accountId: apply.account || null, schedule: needSchedule && apply.schedule && r.canApplySchedule ? { mode: apply.mode } : null } })))}>{c.applyBtn}</Button></div>
                </>
              )}
            </section>
          )}
        </div>
        <ConfirmDialog open={del} onOpenChange={setDel} title={c.delConfirm} body={x ? `${x.number} — ${x.title}` : ''} confirmLabel={c.del} danger onConfirm={async () => { setDel(false); await run(() => api('DELETE', `/project-controls/projects/${projectId}/changes/${x!.id}`)); }} />
      </DialogContent>
    </Dialog>
  );
}

/* F-011 (legacy chg.js "approved VO → contract"): an approved change with a contract amount or days proposes a revision
   of the client contract in the contracts module, through its own API and rights (the revision is then approved there
   by someone else, like every revision). The link is kept on the change. */
interface ClientContract { id: string; code: string; title: string; state: string; currency: string; projectId: string | null }
function ContractRevision({ projectId, r, x }: { projectId: string; r: Register; x: Change }) {
  const { t, fmt } = useT();
  const k = t.pc1.cr;
  const toast = useToast();
  const list = useResource((signal) => api<{ items: ClientContract[] }>('GET', `/contracts?direction=client&projectId=${projectId}`, { signal, quiet: true }).catch(() => null), [projectId], ['contracts']);
  const signed = (list.data?.items ?? []).filter((c) => c.state === 'signed');
  const [contractId, setContractId] = useState('');
  const [kind, setKind] = useState<'amendment' | 'addendum' | 'work-order' | 'minutes'>('amendment');
  const [busy, setBusy] = useState(false);
  const linked = x.applied?.contract ?? null;
  const amount = x.approved?.revenue ?? 0; const days = x.approved?.days ?? 0;
  if (linked) return <p className="rounded-lg border border-line p-3 text-sm" data-contract-revision={linked.number}>{fill(k.linked, { n: fmt.num(linked.number), c: linked.contractCode, d: fmt.date(linked.at) })}</p>;
  if (!r.canManage || (!amount && !days)) return null;
  if (!list.data) return <p className="text-xs text-fg-3">{k.noModule}</p>;
  if (!signed.length) return <p className="text-xs text-fg-3">{k.noContract}</p>;
  const cid = contractId || signed[0]!.id;
  const propose = async () => {
    setBusy(true);
    try {
      const c = signed.find((q) => q.id === cid)!;
      const rev = await api<{ id: string; number: number }>('POST', `/contracts/${cid}/revisions`, { body: { kind, amountChange: String(Math.round(amount * 100) / 100), daysChange: days, reason: `${x.number}${x.decisionRef ? ` (${x.decisionRef})` : ''}: ${x.title}`.slice(0, 1000) } });
      await api('POST', `/project-controls/projects/${projectId}/changes/${x.id}/contract-revision`, { body: { contractId: cid, contractCode: c.code, revisionId: rev.id, number: rev.number } });
      toast(fill(k.done, { n: fmt.num(rev.number), c: c.code })); invalidate('changes'); invalidate('contracts');
    } catch (e) { const m = errorText(t, e); if (m) toast(m, 'danger'); } finally { setBusy(false); }
  };
  return (
    <section className="flex flex-wrap items-end gap-2 rounded-lg border border-line p-3 text-sm" data-contract-propose>
      <p className="w-full font-semibold">{k.title}</p>
      <p className="w-full text-xs text-fg-2">{fill(k.what, { a: amount ? fmt.money(amount, x.currency) : '—', d: fmt.num(days) })}</p>
      <label className="flex flex-col gap-1 text-xs text-fg-2">{k.contract}<select value={cid} onChange={(e) => setContractId(e.target.value)} className="h-8 rounded-lg border border-line-input bg-surface px-2 text-sm">{signed.map((c) => <option key={c.id} value={c.id}>{c.code} — {c.title}</option>)}</select></label>
      <label className="flex flex-col gap-1 text-xs text-fg-2">{k.kind}<select value={kind} onChange={(e) => setKind(e.target.value as typeof kind)} className="h-8 rounded-lg border border-line-input bg-surface px-2 text-sm">{(['amendment', 'addendum', 'work-order', 'minutes'] as const).map((v) => <option key={v} value={v}>{k.kinds[v]}</option>)}</select></label>
      <Button variant="primary" disabled={busy} onClick={() => void propose()} data-propose-revision>{k.propose}</Button>
      <p className="w-full text-2xs text-fg-3">{k.note}</p>
    </section>
  );
}
