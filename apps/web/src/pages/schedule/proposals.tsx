/* Progress for approval (ADR-089; the owner, 1405/09/15): what other modules (site's approved daily reports, engineering's
   documents) propose for the schedule's activities. Nothing changes the schedule until project controls approves it, so
   it sees how the schedule moves and where each percentage came from. A project may let a source apply at once; those
   are recorded too. Only the sources the company has are shown (modules stay independent). */
import { Fragment, useState } from 'react';
import { Check, ChevronDown, ChevronRight, X } from 'lucide-react';
import { Badge, Button, cn, EmptyState, KpiTile, Panel, Segmented } from '@pax/ui';
import { api } from '@/lib/api';
import { invalidate, useResource } from '@/lib/data';
import { fill, useT } from '@/lib/i18n';
import { Alert, FormDialog, TextField, errorText, useToast } from '@/lib/ui';
import { Loaded } from '../common';
import { CreditByPlace } from './credit';

/* F-006: stages reached (recorded in project controls, or the procurement module's order stages) */
type Source = 'site' | 'engineering' | 'procurement' | 'stages';
interface StageDetail { kind: string; stage: string; stageName: string; percent: number; table: number; reference: string | null }
interface DocDetail { number: string; title: string; rev: string | null; progress: number; weight: number | null; cancelled: boolean }
interface Proposal {
  id: string; activityId: string; code: string | null; name: string | null; current: number | null; source: Source; sourceRef: string | null; detail: unknown;
  asOf: string; percent: number; previous: number; actualStart: string | null; actualFinish: string | null; state: 'pending' | 'approved' | 'rejected' | 'auto';
  reportedBy: string | null; decidedBy: string | null; decidedAt: string | null; note: string | null;
}
interface Data { pending: Proposal[]; decided: Proposal[]; policy: Record<Source, 'approve' | 'auto'>; sources: Source[]; canDecide: boolean; hasSchedule: boolean; names: Record<string, string> }

export function ProposalsPage({ projectId }: { projectId: string }) {
  const r = useResource((signal) => api<Data>('GET', `/project-controls/projects/${projectId}/schedule/proposals`, { signal }), [projectId], ['schedule']);
  return <div className="flex flex-col gap-4"><Loaded r={r}>{(d) => <Proposals projectId={projectId} d={d} />}</Loaded><CreditByPlace projectId={projectId} /></div>;
}

function Proposals({ projectId, d }: { projectId: string; d: Data }) {
  const { t, fmt } = useT();
  const P = t.pgp;
  const toast = useToast();
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [tab, setTab] = useState<'pending' | 'decided'>('pending');
  const pct = (v: number | null) => (v === null ? '—' : fmt.pct(v / 100));
  const ids = d.pending.map((x) => x.id);
  const all = ids.length > 0 && ids.every((x) => sel.has(x));
  const chosen = ids.filter((x) => sel.has(x));
  const toggle = (id: string) => setSel((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const decide = async (decision: 'approve' | 'reject', note?: string) => {
    setBusy(true); setErr(null);
    try {
      await api('POST', `/project-controls/projects/${projectId}/schedule/proposals/decide`, { body: { ids: chosen, decision, note: note ?? null } });
      toast(fill(decision === 'approve' ? P.approved : P.rejected, { n: fmt.num(chosen.length) }));
      setSel(new Set()); invalidate('schedule');
    } catch (e) { setErr(errorText(t, e)); } finally { setBusy(false); }
  };
  const setPolicy = async (source: Source, mode: 'approve' | 'auto') => {
    try { await api('PUT', `/project-controls/projects/${projectId}/schedule/proposals/policy`, { body: { [source]: mode } }); invalidate('schedule'); toast(P.policySaved); } catch (e) { setErr(errorText(t, e)); }
  };
  const lowered = d.pending.filter((x) => x.current !== null && x.percent < x.current).length;
  const docs = (x: Proposal) => (x.source === 'engineering' && Array.isArray(x.detail) ? (x.detail as DocDetail[]) : []);
  const stageOf = (x: Proposal) => (x.detail && typeof x.detail === 'object' && !Array.isArray(x.detail) && 'stageName' in x.detail ? (x.detail as StageDetail) : null);
  const ref = (x: Proposal) => { const st = stageOf(x); if (st) return `${t.pc1.wt.kinds[st.kind as keyof typeof t.pc1.wt.kinds] ?? st.kind}: ${st.stageName} (${fill(t.pc1.wt.tableN, { n: String(st.table) })})${st.reference ? ` · ${st.reference}` : ''}`; return x.source === 'site' ? (x.sourceRef ? fill(P.report, { n: x.sourceRef }) : P.sources.site) : fill(P.documents, { n: fmt.num(docs(x).length) }); };

  if (!d.hasSchedule) return <EmptyState title={P.noSchedule} />;
  if (!d.sources.length) return <Alert tone="info">{P.manualOnly}</Alert>;
  return (
    <div className="flex flex-col gap-4" data-progress-proposals>
      <p className="text-sm text-fg-2">{P.intro}</p>
      <div className="grid gap-3 sm:grid-cols-3">
        <KpiTile label={P.k.waiting} value={fmt.num(d.pending.length)} />
        <KpiTile label={P.k.activities} value={fmt.num(new Set(d.pending.map((x) => x.activityId)).size)} />
        <KpiTile label={P.k.lowered} value={fmt.num(lowered)} tone={lowered ? 'warning' : undefined} />
      </div>
      {err && <Alert>{err}</Alert>}
      <Panel flush title={P.title} meta={fmt.num(tab === 'pending' ? d.pending.length : d.decided.length)} actions={
        <div className="flex flex-wrap items-center gap-2">
          <Segmented ariaLabel={P.title} value={tab} onChange={setTab} options={[{ value: 'pending', label: P.pending }, { value: 'decided', label: P.decided }]} />
          {tab === 'pending' && d.canDecide && <>
            <Button size="sm" variant="primary" disabled={!chosen.length || busy} onClick={() => void decide('approve')} data-approve><Check className="size-3.5" />{fill(P.approve, { n: fmt.num(chosen.length) })}</Button>
            <Button size="sm" variant="secondary" disabled={!chosen.length || busy} onClick={() => { setReason(''); setRejecting(true); }} data-reject><X className="size-3.5" />{P.reject}</Button>
          </>}
        </div>}>
        {tab === 'pending' ? (d.pending.length === 0 ? <EmptyState title={P.none} /> : (
          <div className="overflow-x-auto scroll-thin">
            <table className="w-full min-w-[860px] text-sm">
              <thead className="bg-surface-2 text-2xs text-fg-2"><tr className="[&>th]:px-3 [&>th]:py-2 [&>th]:text-start [&>th]:font-medium">
                {d.canDecide && <th className="w-8"><input type="checkbox" aria-label={P.selectAll} checked={all} onChange={() => setSel(all ? new Set() : new Set(ids))} /></th>}
                <th>{P.cols.activity}</th><th>{P.cols.source}</th><th>{P.cols.asOf}</th><th className="text-end">{P.cols.now}</th><th className="text-end">{P.cols.proposed}</th><th>{P.cols.dates}</th>
              </tr></thead>
              <tbody>
                {d.pending.map((x) => {
                  const down = x.current !== null && x.percent < x.current;
                  const ds = docs(x);
                  return (
                    <Fragment key={x.id}>
                      <tr className="border-t border-line [&>td]:px-3 [&>td]:py-2 align-top" data-proposal={x.code ?? x.activityId} data-source={x.source}>
                        {d.canDecide && <td><input type="checkbox" aria-label={fill(P.select, { a: x.code ?? '' })} checked={sel.has(x.id)} onChange={() => toggle(x.id)} /></td>}
                        <td><span className="num text-xs" dir="ltr">{x.code}</span> <span>{x.name ?? P.gone}</span></td>
                        <td className="text-xs">
                          <Badge tone={x.source === 'site' ? 'info' : 'neutral'}>{P.sources[x.source]}</Badge>
                          {ds.length > 0 ? (
                            <button type="button" className="ms-2 inline-flex items-center gap-0.5 text-fg-2 hover:text-fg-1" aria-expanded={open.has(x.id)} onClick={() => setOpen((s) => { const n = new Set(s); if (n.has(x.id)) n.delete(x.id); else n.add(x.id); return n; })}>
                              {open.has(x.id) ? <ChevronDown className="size-3" /> : <ChevronRight className="size-3 rtl:rotate-180" />}{ref(x)}</button>
                          ) : <span className="ms-2 text-fg-2">{ref(x)}</span>}
                        </td>
                        <td className="num text-xs">{fmt.date(x.asOf)}</td>
                        <td className="num text-end text-xs text-fg-2">{pct(x.current)}</td>
                        <td className={cn('num text-end text-xs font-medium', down && 'text-warning')} data-proposed={x.percent}>{pct(x.percent)}{down && <span className="ms-1 text-2xs">{P.lower}</span>}</td>
                        <td className="num text-xs text-fg-2">{x.actualStart ? fmt.date(x.actualStart) : '—'}{x.actualFinish ? ` → ${fmt.date(x.actualFinish)}` : ''}</td>
                      </tr>
                      {open.has(x.id) && ds.length > 0 && (
                        <tr className="bg-surface-2/50"><td colSpan={d.canDecide ? 7 : 6} className="px-3 py-2">
                          <ul className="flex flex-col gap-1 text-xs" data-proposal-docs>
                            {ds.map((m) => <li key={m.number} className={cn('flex flex-wrap gap-2', m.cancelled && 'text-fg-3 line-through')}><span className="num" dir="ltr">{m.number}</span><span>{m.title}</span>{m.rev && <span className="text-fg-3">{fill(P.rev, { c: m.rev })}</span>}<span className="num ms-auto">{fmt.pct(m.progress)}</span>{m.weight !== null && <span className="num text-fg-3">{fill(P.weight, { w: fmt.num(m.weight) })}</span>}</li>)}
                          </ul>
                        </td></tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )) : (d.decided.length === 0 ? <EmptyState title={P.noneDecided} /> : (
          <div className="overflow-x-auto scroll-thin">
            <table className="w-full min-w-[860px] text-sm">
              <thead className="bg-surface-2 text-2xs text-fg-2"><tr className="[&>th]:px-3 [&>th]:py-2 [&>th]:text-start [&>th]:font-medium">
                <th>{P.cols.activity}</th><th>{P.cols.source}</th><th className="text-end">{P.cols.change}</th><th>{P.cols.decision}</th><th>{P.cols.by}</th>
              </tr></thead>
              <tbody>
                {d.decided.map((x) => (
                  <tr key={x.id} className="border-t border-line [&>td]:px-3 [&>td]:py-2 align-top" data-decided={x.code ?? x.activityId} data-state={x.state}>
                    <td><span className="num text-xs" dir="ltr">{x.code}</span> <span>{x.name ?? P.gone}</span></td>
                    <td className="text-xs"><Badge tone={x.source === 'site' ? 'info' : 'neutral'}>{P.sources[x.source]}</Badge> <span className="text-fg-2">{ref(x)}</span></td>
                    <td className="num text-end text-xs">{pct(x.previous)} → {pct(x.percent)}</td>
                    <td className="text-xs"><Badge tone={x.state === 'rejected' ? 'danger' : 'success'}>{P.states[x.state as 'approved' | 'rejected' | 'auto']}</Badge>{x.note && <span className="ms-2 text-fg-2">{x.note}</span>}</td>
                    <td className="text-xs text-fg-2">{x.decidedBy ? d.names[x.decidedBy] ?? '' : ''}{x.decidedAt && <span className="num">{fmt.sep}{fmt.dateTime(x.decidedAt)}</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ))}
      </Panel>
      <Panel title={P.policy}>
        <div className="flex flex-col gap-3">
          <p className="text-xs text-fg-2">{P.policyHelp}</p>
          {d.sources.map((s) => (
            <div key={s} className="flex flex-wrap items-center justify-between gap-2" data-policy={s}>
              <span className="text-sm">{P.sources[s]}</span>
              {d.canDecide
                ? <Segmented ariaLabel={P.sources[s]} value={d.policy[s]} onChange={(v) => void setPolicy(s, v)} options={[{ value: 'approve', label: P.modes.approve }, { value: 'auto', label: P.modes.auto }]} />
                : <span className="text-xs text-fg-2">{P.modes[d.policy[s]]}</span>}
            </div>
          ))}
        </div>
      </Panel>
      <FormDialog open={rejecting} onOpenChange={setRejecting} title={fill(P.rejectTitle, { n: fmt.num(chosen.length) })} description={P.rejectHelp} submitLabel={P.reject} canSubmit={reason.trim().length > 0}
        onSubmit={async () => { await api('POST', `/project-controls/projects/${projectId}/schedule/proposals/decide`, { body: { ids: chosen, decision: 'reject', note: reason.trim() } }); toast(fill(P.rejected, { n: fmt.num(chosen.length) })); setSel(new Set()); setRejecting(false); invalidate('schedule'); }}>
        <TextField label={P.reason} value={reason} onChange={setReason} maxLength={500} large />
      </FormDialog>
    </div>
  );
}
