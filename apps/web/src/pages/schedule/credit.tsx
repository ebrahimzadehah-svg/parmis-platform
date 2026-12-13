/* PC-x (ADR-093): progress of the works measured by place. Each work earns by its parts, cell by cell (part × place): a part
   counts where the site has done it on approved days, and a part with a hold point only where quality accepted it and no
   nonconformity holds it. Project controls sets each part's credit weight (equal when none is set); the site never sends
   a weight or a percent. The result reaches the schedule through the usual proposals above. */
import { useState } from 'react';
import { Lock, Pencil } from 'lucide-react';
import { Badge, Button, Panel } from '@pax/ui';
import { api } from '@/lib/api';
import { invalidate, useResource } from '@/lib/data';
import { fill, useT } from '@/lib/i18n';
import { FormDialog, TextField } from '@/lib/ui';

interface Part { id: string; code: string; name: string; holdPoint: boolean; weight: number | null; done: number; credited: number }
interface Work { id: string; number: string; title: string; activityId: string | null; places: number; credit: number; parts: Part[] }
interface Credit { sources: { site: boolean; quality: boolean }; works: Work[]; frozen?: boolean; can: { manage: boolean; baseline?: boolean } }

export function CreditByPlace({ projectId }: { projectId: string }) {
  const r = useResource((signal) => api<Credit>('GET', `/project-controls/projects/${projectId}/credit`, { signal }).catch(() => null), [projectId], ['schedule', 'quality']);
  const d = r.data;
  const [edit, setEdit] = useState<Work | null>(null);
  const { t, fmt } = useT();
  const C = t.pcx;
  if (!d || !d.works.length) return null;
  return (
    <div data-credit-by-place>
      <Panel title={C.title}>
        <p className="mb-3 text-xs text-fg-2">{C.help}</p>
        {d.frozen && <p className="mb-3 flex items-center gap-1.5 text-xs text-warning" data-credit-frozen><Lock className="size-3.5" />{C.frozen}</p>}
        <div className="flex flex-col divide-y divide-line">
          {d.works.map((w) => {
            const total = w.parts.reduce((s, p) => s + (p.weight ?? 1), 0) || 1;
            return (
              <div key={w.id} className="flex flex-col gap-2 py-3" data-credit-work={w.number}>
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <p className="text-sm font-medium"><span className="num me-2 text-xs text-fg-2" dir="ltr">{w.number}</span>{w.title}<span className="ms-2 text-2xs text-fg-2">{fill(C.places, { n: fmt.num(w.places) })}</span></p>
                  <div className="flex items-center gap-2">
                    <span className="num text-lg font-semibold" data-credit={w.credit}>{fmt.pct(w.credit / 100)}</span>
                    {d.can.manage && (!d.frozen || d.can.baseline) && <Button size="sm" variant="ghost" onClick={() => setEdit(w)} data-credit-edit={w.number}><Pencil className="size-3.5" />{C.weights}</Button>}
                  </div>
                </div>
                <div className="h-1.5 overflow-hidden rounded-full bg-surface-2" aria-hidden><div className="h-full rounded-full bg-accent" style={{ width: `${Math.min(100, w.credit)}%` }} /></div>
                <table className="w-full text-xs">
                  <thead className="text-2xs text-fg-2"><tr className="[&>th]:py-1 [&>th]:text-start [&>th]:font-medium"><th>{C.part}</th><th>{C.weight}</th><th>{C.done}</th><th>{C.credited}</th></tr></thead>
                  <tbody>{w.parts.map((p) => (
                    <tr key={p.id} className="[&>td]:py-1" data-credit-part={p.code}>
                      <td><span className="num me-1 text-fg-2" dir="ltr">{p.code}</span>{p.name}{p.holdPoint && <Badge tone="danger" className="ms-2"><Lock className="size-3" />{C.hold}</Badge>}</td>
                      <td className="num" data-weight={p.weight ?? ''}>{fmt.pct((p.weight ?? 1) / total)}{p.weight === null && <span className="ms-1 text-fg-2">({C.equal})</span>}</td>
                      <td className="num">{fmt.num(p.done)} / {fmt.num(w.places)}</td>
                      <td className="num" data-credited={p.credited}>{fmt.num(p.credited)}{p.holdPoint && p.done > p.credited && <span className="ms-1 text-warning">({fill(C.waiting, { n: fmt.num(p.done - p.credited) })})</span>}</td>
                    </tr>))}</tbody>
                </table>
              </div>
            );
          })}
        </div>
      </Panel>
      {edit && <WeightsDialog projectId={projectId} w={edit} frozen={!!d.frozen} onClose={() => setEdit(null)} />}
    </div>
  );
}

function WeightsDialog({ projectId, w, frozen, onClose }: { projectId: string; w: Work; frozen: boolean; onClose: () => void }) {
  const { t } = useT();
  const C = t.pcx;
  const [val, setVal] = useState<Record<string, string>>(Object.fromEntries(w.parts.map((p) => [p.id, String(p.weight ?? 1)])));
  const [reason, setReason] = useState('');
  const nums = Object.fromEntries(Object.entries(val).map(([k, v]) => [k, Number(v)]));
  const ok = Object.values(nums).every((x) => Number.isFinite(x) && x >= 0) && Object.values(nums).reduce((s, x) => s + x, 0) > 0 && (!frozen || reason.trim().length > 0);
  return (
    <FormDialog open onOpenChange={(v) => { if (!v) onClose(); }} title={fill(C.weightsOf, { n: w.number })} description={C.weightsHelp} submitLabel={C.save} canSubmit={ok}
      onSubmit={async () => { await api('PUT', `/project-controls/projects/${projectId}/credit/${w.id}`, { body: { weights: nums, reason: reason.trim() || null, expected: Object.fromEntries(w.parts.map((p) => [p.id, p.weight])) } }); invalidate('schedule'); onClose(); }}>
      {w.parts.map((p) => <TextField key={p.id} label={`${p.code} · ${p.name}`} value={val[p.id] ?? ''} onChange={(v) => setVal((x) => ({ ...x, [p.id]: v }))} inputMode="numeric" />)}
      <TextField label={C.reason} hint={C.reasonHelp} value={reason} onChange={setReason} maxLength={500} optional={!frozen} />
    </FormDialog>
  );
}
