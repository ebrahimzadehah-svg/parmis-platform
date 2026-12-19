/* Baselines and revisions (PC-4; legacy chg.js "Baseline versions", dl2.js delays): set Rev.N from the saved schedule,
   keep a list with reason and the client's response (codes 1, 2, 3, deemed acceptance), make one current, compare any
   two versions (or one with the current plan), and list the delays against the current baseline. */
import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2 } from 'lucide-react';
import { relationshipDiff, type ScheduledActivity } from '@pax/domain';
import { Button, cn, Dialog, DialogContent } from '@pax/ui';
import { api } from '@/lib/api';
import { invalidate } from '@/lib/data';
import { fill, useT } from '@/lib/i18n';
import { errorText, SelectField, TextField, useStepUp, useToast } from '@/lib/ui';

export interface BaselineInfo {
  id: string; number: number; reason: string; note: string | null; status: string; isCurrent: boolean; scheduleVersion: number; finish: string; activities: number;
  responseCode: string | null; responseRef: string | null; responseDate: string | null; createdAt: string;
}
interface Snap { id: string; code: string; name: string; start: string; finish: string; duration: number; milestone: boolean; summary: boolean; preds?: { id: string; type: string; lagDays: number }[] | null }
const REASONS = ['variation', 'extension-of-time', 'excusable-delay', 'resequencing', 'other'] as const;
const days = (a: string, b: string) => Math.round((Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / 86_400_000);

export function SetBaselineDialog({ open, onOpenChange, projectId, next }: { open: boolean; onOpenChange: (o: boolean) => void; projectId: string; next: number }) {
  const { t } = useT();
  const bl = t.schedule.bl;
  const toast = useToast(); const stepUp = useStepUp();
  const [reason, setReason] = useState<string>(next === 0 ? 'initial' : 'variation');
  const [note, setNote] = useState('');
  const [makeCurrent, setMakeCurrent] = useState(true);
  const [submitted, setSubmitted] = useState(false);
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    setBusy(true);
    try {
      const r = await stepUp(() => api<{ number: number }>('POST', `/project-controls/projects/${projectId}/schedule/baselines`, { body: { reason: next === 0 ? 'other' : reason, ...(note.trim() ? { note: note.trim() } : {}), makeCurrent, submitted } }));
      toast(fill(bl.created, { n: String(r.number) })); invalidate('schedule'); onOpenChange(false);
    } catch (e) { const m = errorText(t, e); if (m) toast(m, 'danger'); } finally { setBusy(false); }
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title={bl.setTitle} description={fill(bl.setSub, { n: String(next) })} closeLabel={t.shell.close}>
        <div className="flex flex-col gap-3 p-4">
          {next === 0 ? <p className="text-sm">{bl.reasons.initial}</p> : <SelectField label={bl.reason} value={reason} onChange={setReason} options={REASONS.map((r) => ({ value: r, label: bl.reasons[r] }))} />}
          <TextField label={bl.note} value={note} onChange={setNote} optional maxLength={1000} />
          {next > 0 && <label className="inline-flex items-center gap-2 text-sm"><input type="checkbox" checked={makeCurrent} onChange={(e) => setMakeCurrent(e.target.checked)} />{bl.makeCurrent}</label>}
          <label className="inline-flex items-center gap-2 text-sm"><input type="checkbox" checked={submitted} onChange={(e) => setSubmitted(e.target.checked)} />{bl.submitted}</label>
        </div>
        <div className="flex justify-end gap-2 border-t border-line p-3">
          <Button variant="secondary" onClick={() => onOpenChange(false)}>{t.common.cancel}</Button>
          <Button variant="primary" disabled={busy} onClick={() => void submit()}>{fill(bl.set, { n: String(next) }).replace('…', '')}</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function BaselinesDialog({ open, onOpenChange, projectId, baselines, canManage, plan }: {
  open: boolean; onOpenChange: (o: boolean) => void; projectId: string; baselines: BaselineInfo[]; canManage: boolean; plan: Snap[];
}) {
  const { t, fmt } = useT();
  const bl = t.schedule.bl;
  const toast = useToast(); const stepUp = useStepUp();
  const [responding, setResponding] = useState<BaselineInfo | null>(null);
  const [compare, setCompare] = useState<{ a: string; b: string } | null>(null);
  const makeCurrent = async (b: BaselineInfo) => {
    try { await stepUp(() => api('POST', `/project-controls/projects/${projectId}/schedule/baselines/${b.id}/current`)); invalidate('schedule'); toast(t.common.saved); }
    catch (e) { const m = errorText(t, e); if (m) toast(m, 'danger'); }
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title={bl.listTitle} closeLabel={t.shell.close} className="w-[min(920px,calc(100vw-32px))]">
        <div className="max-h-[65vh] overflow-auto p-4 scroll-thin">
          {compare ? <Compare projectId={projectId} a={compare.a} b={compare.b} baselines={baselines} plan={plan} onBack={() => setCompare(null)} onChange={setCompare} /> : (
            <table className="w-full text-sm">
              <thead className="text-2xs text-fg-2"><tr>
                <th scope="col" className="p-2 text-start font-medium">{bl.rev}</th><th scope="col" className="p-2 text-start font-medium">{bl.reasonCol}</th><th scope="col" className="p-2 text-start font-medium">{bl.status}</th>
                <th scope="col" className="p-2 text-start font-medium">{bl.finish}</th><th scope="col" className="p-2 text-start font-medium">{bl.createdOn}</th><th scope="col" className="p-2 text-end font-medium">{bl.actions}</th>
              </tr></thead>
              <tbody className="divide-y divide-line">{baselines.map((b) => (
                <tr key={b.id} className={b.isCurrent ? 'bg-accent-soft/50' : undefined}>
                  <td className="p-2 font-semibold" dir="ltr">Rev.{b.number}{b.isCurrent && <span className="ms-2 rounded-full bg-accent px-1.5 text-2xs font-medium text-on-accent">{bl.isCurrent}</span>}</td>
                  <td className="p-2">{(bl.reasons as Record<string, string>)[b.reason] ?? b.reason}{b.note && <span className="block truncate text-2xs text-fg-2">{b.note}</span>}</td>
                  <td className="p-2"><span className={cn('rounded-full px-2 py-0.5 text-2xs font-medium', b.status === 'approved' || b.status === 'deemed' ? 'bg-success-soft text-success' : b.status === 'revise' ? 'bg-danger-soft text-danger' : b.status === 'submitted' ? 'bg-info-soft text-info' : 'bg-neutral-soft text-fg-2')}>{(bl.statuses as Record<string, string>)[b.status] ?? b.status}</span>
                    {b.responseRef && <span className="block text-2xs text-fg-2" dir="ltr">{b.responseRef}{fmt.sep}{fmt.date(b.responseDate)}</span>}</td>
                  <td className="num p-2">{fmt.date(b.finish)}</td><td className="num p-2 text-fg-2">{fmt.date(b.createdAt)}</td>
                  <td className="p-2"><div className="flex justify-end gap-1">
                    <Button size="sm" variant="ghost" onClick={() => setCompare({ a: b.id, b: 'plan' })}>{bl.compare}</Button>
                    {canManage && !b.isCurrent && <Button size="sm" variant="secondary" onClick={() => void makeCurrent(b)}>{bl.makeCurrentBtn}</Button>}
                    {canManage && <Button size="sm" variant="secondary" onClick={() => setResponding(b)}>{bl.respond}</Button>}
                  </div></td>
                </tr>
              ))}</tbody>
            </table>
          )}
        </div>
        {responding && <RespondDialog projectId={projectId} b={responding} onClose={() => setResponding(null)} />}
      </DialogContent>
    </Dialog>
  );
}

function RespondDialog({ projectId, b, onClose }: { projectId: string; b: BaselineInfo; onClose: () => void }) {
  const { t } = useT();
  const bl = t.schedule.bl;
  const toast = useToast(); const stepUp = useStepUp();
  const [code, setCode] = useState('1'); const [ref, setRef] = useState(''); const [date, setDate] = useState(new Date().toISOString().slice(0, 10)); const [note, setNote] = useState('');
  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent title={`${bl.respondTitle} · Rev.${b.number}`} closeLabel={t.shell.close}>
        <div className="grid gap-3 p-4 sm:grid-cols-2">
          <SelectField label={bl.code} value={code} onChange={setCode} options={(['1', '2', '3', 'deemed'] as const).map((c) => ({ value: c, label: bl.codes[c] }))} />
          <TextField label={bl.date} type="date" value={date} onChange={setDate} dir="ltr" />
          <TextField label={bl.reference} value={ref} onChange={setRef} optional maxLength={120} dir="ltr" />
          <TextField label={bl.note} value={note} onChange={setNote} optional maxLength={1000} />
        </div>
        <div className="flex justify-end gap-2 border-t border-line p-3">
          <Button variant="secondary" onClick={onClose}>{t.common.cancel}</Button>
          <Button variant="primary" onClick={async () => {
            try { await stepUp(() => api('POST', `/project-controls/projects/${projectId}/schedule/baselines/${b.id}/response`, { body: { code, date, ...(ref.trim() ? { reference: ref.trim() } : {}), ...(note.trim() ? { note: note.trim() } : {}) } })); invalidate('schedule'); toast(t.common.saved); onClose(); }
            catch (e) { const m = errorText(t, e); if (m) toast(m, 'danger'); }
          }}>{t.common.save}</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/* Any baseline against another or against the current plan: dates, finish difference, added and removed activities */
function Compare({ projectId, a, b, baselines, plan, onBack, onChange }: { projectId: string; a: string; b: string; baselines: BaselineInfo[]; plan: Snap[]; onBack: () => void; onChange: (v: { a: string; b: string }) => void }) {
  const { t, fmt } = useT();
  const bl = t.schedule.bl;
  const [snaps, setSnaps] = useState<Record<string, Snap[]>>({ plan });
  const [only, setOnly] = useState(true);
  /* F-005: dates, or the relationships of the two versions */
  const [what, setWhat] = useState<'dates' | 'links'>('dates');
  useEffect(() => {
    for (const id of [a, b]) if (id !== 'plan' && !snaps[id]) void api<{ activities: Snap[] }>('GET', `/project-controls/projects/${projectId}/schedule/baselines/${id}`).then((r) => setSnaps((s) => ({ ...s, [id]: r.activities })));
  }, [a, b, projectId]); // eslint-disable-line react-hooks/exhaustive-deps
  const A = snaps[a]; const B = snaps[b];
  const rows = useMemo(() => {
    if (!A || !B) return [];
    const bb = new Map(B.filter((x) => !x.summary).map((x) => [x.id, x]));
    const out = A.filter((x) => !x.summary).map((x) => ({ x, y: bb.get(x.id) ?? null }));
    for (const y of B.filter((v) => !v.summary)) if (!A.some((x) => x.id === y.id)) out.push({ x: null as unknown as Snap, y });
    return out.map((r) => ({ ...r, d: r.x && r.y ? days(r.y.finish, r.x.finish) : null }));
  }, [A, B]);
  const opt = [...baselines.map((v) => ({ value: v.id, label: `Rev.${v.number}` })), { value: 'plan', label: bl.currentPlan }];
  const shown = only ? rows.filter((r) => r.d !== 0) : rows;
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-end gap-3">
        <div className="w-40"><SelectField label="A" value={a} onChange={(v) => onChange({ a: v, b })} options={opt} /></div>
        <span className="pb-2 text-sm text-fg-2">{bl.compareWith}</span>
        <div className="w-40"><SelectField label="B" value={b} onChange={(v) => onChange({ a, b: v })} options={opt} /></div>
        <div role="radiogroup" aria-label={t.pc1.cmp.what} className="inline-flex h-8 items-center rounded-md border border-line bg-surface-2 p-0.5">
          {(['dates', 'links'] as const).map((k) => <button key={k} type="button" role="radio" aria-checked={what === k} onClick={() => setWhat(k)} className={cn('h-full rounded px-2 text-xs font-medium', what === k ? 'bg-surface text-fg shadow-sm' : 'text-fg-2')}>{t.pc1.cmp[k]}</button>)}
        </div>
        {what === 'dates' && <label className="inline-flex items-center gap-2 pb-2 text-sm"><input type="checkbox" checked={only} onChange={(e) => setOnly(e.target.checked)} />{bl.onlyChanged}</label>}
        <Button size="sm" variant="ghost" className="ms-auto" onClick={onBack}>{t.schedule.io.back}</Button>
      </div>
      {!A || !B ? <p className="text-sm text-fg-2">…</p> : what === 'links' ? <Links a={A} b={B} /> : (
        <table className="w-full text-xs">
          <thead className="text-2xs text-fg-2"><tr>
            <th scope="col" className="p-1.5 text-start font-medium">{t.schedule.code}</th><th scope="col" className="p-1.5 text-start font-medium">{t.schedule.name}</th>
            <th scope="col" className="p-1.5 text-start font-medium">{bl.startA}</th><th scope="col" className="p-1.5 text-start font-medium">{bl.finishA}</th>
            <th scope="col" className="p-1.5 text-start font-medium">{bl.startB}</th><th scope="col" className="p-1.5 text-start font-medium">{bl.finishB}</th><th scope="col" className="p-1.5 text-end font-medium">{bl.diff}</th>
          </tr></thead>
          <tbody className="divide-y divide-line">{shown.map((r, i) => {
            const s = r.x ?? r.y!;
            return (
              <tr key={i}>
                <td className="p-1.5" dir="ltr">{s.code}</td><td className="p-1.5">{s.name}{!r.x && <span className="ms-1 text-success">({bl.added})</span>}{!r.y && <span className="ms-1 text-danger">({bl.removed})</span>}</td>
                <td className="num p-1.5">{fmt.date(r.x?.start)}</td><td className="num p-1.5">{fmt.date(r.x?.finish)}</td><td className="num p-1.5">{fmt.date(r.y?.start)}</td><td className="num p-1.5">{fmt.date(r.y?.finish)}</td>
                <td className={cn('num p-1.5 text-end font-medium', (r.d ?? 0) > 0 ? 'text-danger' : (r.d ?? 0) < 0 ? 'text-success' : 'text-fg-3')}>{r.d === null ? '—' : `${r.d > 0 ? '+' : ''}${fmt.num(r.d)}`}</td>
              </tr>
            );
          })}</tbody>
        </table>
      )}
    </div>
  );
}

/* F-005: the relationships one version has and the other has not, and those whose type or lag changed */
function Links({ a, b }: { a: Snap[]; b: Snap[] }) {
  const { t, fmt } = useT();
  const c = t.pc1.cmp;
  const d = useMemo(() => relationshipDiff(a, b), [a, b]);
  if (!d.known) return <p className="text-sm text-fg-2" data-links-unknown>{c.unknown}</p>;
  const lag = (n: number) => (n ? `${n > 0 ? '+' : ''}${fmt.num(n)}` : '');
  const rows = [...d.added.map((x) => ({ k: 'added' as const, x, before: null })), ...d.removed.map((x) => ({ k: 'removed' as const, x, before: null })), ...d.changed.map((x) => ({ k: 'changed' as const, x, before: x.before }))];
  if (!rows.length) return <p className="flex items-center gap-2 text-sm text-success" data-links-same><CheckCircle2 className="size-4" />{c.same}</p>;
  return (
    <table className="w-full text-xs" data-links-diff>
      <thead className="text-2xs text-fg-2"><tr><th className="p-1.5 text-start font-medium">{c.change}</th><th className="p-1.5 text-start font-medium">{c.from}</th><th className="p-1.5 text-start font-medium">{c.to}</th><th className="p-1.5 text-start font-medium">A</th><th className="p-1.5 text-start font-medium">B</th></tr></thead>
      <tbody className="divide-y divide-line">{rows.map((r, i) => (
        <tr key={i} data-link-change={r.k}>
          <td className={cn('p-1.5 font-medium', r.k === 'added' ? 'text-success' : r.k === 'removed' ? 'text-danger' : 'text-warning')}>{c[r.k]}</td>
          <td className="p-1.5" dir="ltr">{r.x.fromCode}</td><td className="p-1.5" dir="ltr">{r.x.toCode}</td>
          <td className="p-1.5" dir="ltr">{r.k === 'added' ? '—' : r.k === 'changed' ? `${r.before!.type}${lag(r.before!.lag)}` : `${r.x.type}${lag(r.x.lag)}`}</td>
          <td className="p-1.5" dir="ltr">{r.k === 'removed' ? '—' : `${r.x.type}${lag(r.x.lag)}`}</td>
        </tr>
      ))}</tbody>
    </table>
  );
}

export function DelaysDialog({ open, onOpenChange, rows, onGo }: {
  open: boolean; onOpenChange: (o: boolean) => void; rows: { id: string; code: string; name: string; r: ScheduledActivity }[]; onGo: (id: string) => void;
}) {
  const { t, fmt } = useT();
  const bl = t.schedule.bl;
  const late = rows.filter((x) => (x.r.finishVariance ?? 0) > 0 && !x.r.summary).sort((a, b) => (b.r.finishVariance ?? 0) - (a.r.finishVariance ?? 0));
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title={bl.delaysTitle} description={bl.delaysSub} closeLabel={t.shell.close} className="w-[min(820px,calc(100vw-32px))]">
        <div className="max-h-[60vh] overflow-auto p-4 scroll-thin">
          {late.length === 0 ? <p className="flex items-center gap-2 text-sm text-success"><CheckCircle2 className="size-4" />{bl.noDelays}</p> : (
            <table className="w-full text-sm">
              <thead className="text-2xs text-fg-2"><tr>
                <th scope="col" className="p-2 text-start font-medium">{t.schedule.code}</th><th scope="col" className="p-2 text-start font-medium">{t.schedule.name}</th>
                <th scope="col" className="p-2 text-start font-medium">{bl.bFinish}</th><th scope="col" className="p-2 text-start font-medium">{t.schedule.pg.forecastFinish}</th>
                <th scope="col" className="p-2 text-end font-medium">{bl.lateBy}</th><th scope="col" className="p-2 text-start font-medium">{t.schedule.pg.status}</th>
              </tr></thead>
              <tbody className="divide-y divide-line">{late.map((x) => (
                <tr key={x.id} className="cursor-default hover:bg-surface-2" onClick={() => { onGo(x.id); onOpenChange(false); }}>
                  <td className="p-2 text-accent-text" dir="ltr">{x.code}</td>
                  <td className="p-2">{x.name}{x.r.forecastCritical && <span className="ms-2 inline-flex items-center gap-1 rounded-full bg-danger-soft px-1.5 text-2xs text-danger"><AlertTriangle className="size-3" />{bl.critical}</span>}</td>
                  <td className="num p-2">{fmt.date(x.r.baselineFinish)}</td><td className="num p-2">{fmt.date(x.r.forecastFinish)}</td>
                  <td className="num p-2 text-end font-semibold text-danger">{fill(bl.varianceDays, { n: fmt.num(x.r.finishVariance ?? 0) })}</td>
                  <td className="p-2 text-xs">{t.schedule.pg.statuses[x.r.status]}</td>
                </tr>
              ))}</tbody>
            </table>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
