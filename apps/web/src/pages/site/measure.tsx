/* Site S-3d-1 (ADR-093): the set-up of the measurement ledger for the site manager. Places of the project made in one
   step (a row and its tables, a floor and its rooms), how each work is tracked (by quantity, place, tag, or tag and
   place), its parts (with hold points) and the tag register filled from a range. Quantities only: weights stay with
   project controls. */
import { useMemo, useState } from 'react';
import { MapPin, Plus, Tags, Trash2 } from 'lucide-react';
import { expandTagRange } from '@pax/domain';
import { Badge, Button, Checkbox, Panel, Segmented } from '@pax/ui';
import { api } from '@/lib/api';
import { useResource } from '@/lib/data';
import { fill, useT } from '@/lib/i18n';
import { FormDialog, TextField, useToast } from '@/lib/ui';
import type { SiteOverview, WorkItem } from './site';

type TrackedBy = 'quantity' | 'location' | 'tag' | 'tag+location';
interface Place { id: string; parentId: string | null; code: string; name: string; kind: string; seq: number; active: boolean }
interface Part { id: string; code: string; name: string; holdPoint: boolean; seq: number; active: boolean }
interface Setup {
  locations: Place[];
  items: { id: string; trackedBy: TrackedBy; components: Part[] }[];
  tags: { id: string; tag: string; workItemId: string; locationId: string | null }[];
}
const KINDS = ['zone', 'block', 'row', 'table', 'floor', 'room', 'chainage', 'other'] as const;

export function MeasurementPanel({ projectId, o }: { projectId: string; o: SiteOverview }) {
  const { t } = useT();
  const m = t.site.m;
  const r = useResource((signal) => api<Setup>('GET', `/site/projects/${projectId}/measurement`, { signal }), [projectId]);
  const [gen, setGen] = useState(false);
  const [work, setWork] = useState<WorkItem | null>(null);
  const toast = useToast();
  const s = r.data;
  const places = s?.locations ?? [];
  const groups = places.filter((p) => !p.parentId);
  const savePlaces = async (next: Place[]) => {
    await api('PUT', `/site/projects/${projectId}/locations`, { body: { locations: next.map(({ id, parentId, code, name, kind, seq, active }) => ({ id, parentId, code, name, kind, seq, active })) } });
    r.reload();
  };
  return (
    <>
      <div data-places-panel><Panel title={m.places} icon={<MapPin className="size-4" />} flush
        actions={<Button size="sm" variant="primary" onClick={() => setGen(true)} data-make-places><Plus className="size-3.5" />{m.makePlaces}</Button>}>
        {!places.length ? <p className="p-4 text-sm text-fg-2">{m.placesHelp}</p> : (
          <ul className="divide-y divide-line">
            {groups.map((g) => {
              const kids = places.filter((p) => p.parentId === g.id);
              return (
                <li key={g.id} className="flex flex-wrap items-center gap-2 px-3 py-2" data-place-row={g.code}>
                  <span className="num w-16 text-xs font-semibold" dir="ltr">{g.code}</span>
                  <span className="min-w-[120px] text-sm">{g.name}</span>
                  <span className="flex basis-full flex-wrap gap-1 sm:flex-1 sm:basis-auto">{kids.map((k) => <Badge key={k.id} variant="outline"><span dir="ltr">{k.code}</span></Badge>)}</span>
                  <Button size="icon-sm" variant="ghost" aria-label={m.removeGroup} data-remove-group={g.code}
                    onClick={() => void savePlaces(places.filter((p) => p.id !== g.id && p.parentId !== g.id)).catch((e) => toast(String((e as Error).message), 'danger'))}><Trash2 className="size-3.5" /></Button>
                </li>
              );
            })}
          </ul>
        )}
      </Panel></div>
      <Panel title={m.tracking} icon={<Tags className="size-4" />} flush>
        <ul className="divide-y divide-line">
          {o.items.filter((i) => i.active).map((i) => {
            const x = s?.items.find((y) => y.id === i.id);
            const n = s?.tags.filter((g) => g.workItemId === i.id).length ?? 0;
            return (
              <li key={i.id} className="flex flex-wrap items-center gap-2 px-3 py-2" data-track-row={i.number}>
                <span className="num w-16 text-xs font-semibold" dir="ltr">{i.number}</span>
                <span className="min-w-[140px] flex-1 text-sm">{i.title}</span>
                <Badge tone={x && x.trackedBy !== 'quantity' ? 'info' : 'neutral'}>{m.by[x?.trackedBy ?? 'quantity']}</Badge>
                {x && x.components.length > 0 && <span className="text-xs text-fg-2">{fill(m.partsN, { n: x.components.filter((c) => c.active).length })}</span>}
                {n > 0 && <span className="text-xs text-fg-2">{fill(m.tagsN, { n })}</span>}
                <Button size="sm" variant="ghost" onClick={() => setWork(i)} data-track-edit={i.number}>{t.common.edit}</Button>
              </li>
            );
          })}
        </ul>
      </Panel>
      {gen && <MakePlaces existing={places} onClose={() => setGen(false)} onSave={async (add) => { await savePlaces([...places, ...add]); setGen(false); }} />}
      {work && s && <TrackDialog projectId={projectId} item={work} setup={s} onClose={() => setWork(null)} onSaved={() => r.reload()} />}
    </>
  );
}

/* a group and its children in one step: "Row A" with tables T-1..T-20 */
function MakePlaces({ existing, onClose, onSave }: { existing: Place[]; onClose: () => void; onSave: (add: Place[]) => Promise<void> }) {
  const { t } = useT();
  const m = t.site.m;
  const [code, setCode] = useState('R-A');
  const [name, setName] = useState('');
  const [kind, setKind] = useState<(typeof KINDS)[number]>('row');
  const [childKind, setChildKind] = useState<(typeof KINDS)[number]>('table');
  const [prefix, setPrefix] = useState('T-');
  const [from, setFrom] = useState(1);
  const [to, setTo] = useState(10);
  const taken = new Set(existing.map((p) => p.code.toLowerCase()));
  const count = Math.max(0, Math.min(2000, to - from + 1));
  const kids = Array.from({ length: count }, (_, i) => `${prefix}${from + i}`);
  const clash = [code, ...kids].filter((c) => taken.has(c.toLowerCase()));
  const ok = !!code.trim() && count > 0 && !clash.length;
  return (
    <FormDialog open onOpenChange={(v) => { if (!v) onClose(); }} title={m.makePlaces} description={m.makeHelp} submitLabel={t.common.save} canSubmit={ok}
      onSubmit={async () => {
        const gid = crypto.randomUUID();
        const seq0 = existing.length;
        await onSave([{ id: gid, parentId: null, code: code.trim(), name: name.trim() || code.trim(), kind, seq: seq0, active: true },
          ...kids.map((c, i) => ({ id: crypto.randomUUID(), parentId: gid, code: c, name: c, kind: childKind, seq: seq0 + i + 1, active: true }))]);
      }}>
      <div className="grid grid-cols-2 gap-2">
        <TextField label={m.groupCode} value={code} onChange={setCode} dir="ltr" maxLength={60} />
        <TextField label={m.groupName} value={name} onChange={setName} maxLength={200} />
        <label className="flex flex-col gap-1 text-xs text-fg-2">{m.groupKind}
          <select className="h-9 rounded-md border border-line bg-surface px-2 text-sm" value={kind} onChange={(e) => setKind(e.target.value as typeof kind)}>{KINDS.map((k) => <option key={k} value={k}>{m.kinds[k]}</option>)}</select></label>
        <label className="flex flex-col gap-1 text-xs text-fg-2">{m.childKind}
          <select className="h-9 rounded-md border border-line bg-surface px-2 text-sm" value={childKind} onChange={(e) => setChildKind(e.target.value as typeof childKind)}>{KINDS.map((k) => <option key={k} value={k}>{m.kinds[k]}</option>)}</select></label>
        <TextField label={m.childPrefix} value={prefix} onChange={setPrefix} dir="ltr" maxLength={40} />
        <div className="grid grid-cols-2 gap-2">
          <TextField label={m.from} value={String(from)} onChange={(v) => setFrom(Math.max(0, Math.floor(Number(v) || 0)))} dir="ltr" inputMode="numeric" />
          <TextField label={m.to} value={String(to)} onChange={(v) => setTo(Math.max(0, Math.floor(Number(v) || 0)))} dir="ltr" inputMode="numeric" />
        </div>
      </div>
      <p className="text-xs text-fg-2" data-make-preview>{fill(m.preview, { n: count, first: kids[0] ?? '—', last: kids[kids.length - 1] ?? '—' })}</p>
      {clash.length > 0 && <p className="text-xs text-danger" data-make-clash>{fill(m.clash, { list: clash.slice(0, 6).join(', ') })}</p>}
    </FormDialog>
  );
}

/* how one work is tracked, its parts in order (hold points marked) and its tags from a range */
function TrackDialog({ projectId, item, setup, onClose, onSaved }: { projectId: string; item: WorkItem; setup: Setup; onClose: () => void; onSaved: () => void }) {
  const { t } = useT();
  const m = t.site.m;
  const toast = useToast();
  const cur = setup.items.find((x) => x.id === item.id);
  const [by, setBy] = useState<TrackedBy>(cur?.trackedBy ?? 'quantity');
  const [parts, setParts] = useState<Part[]>(cur?.components ?? []);
  const [range, setRange] = useState('');
  const registered = useMemo(() => new Set(setup.tags.filter((x) => x.workItemId === item.id).map((x) => x.tag)), [setup.tags, item.id]);
  const listed = [...new Set(range.split(/[,;\n]+/).map((x) => x.trim()).filter(Boolean).flatMap((x) => expandTagRange(x)))];
  const fresh = listed.filter((x) => !registered.has(x));
  const byTag = by === 'tag' || by === 'tag+location';
  const codes = parts.map((p) => p.code.trim().toLowerCase());
  const ok = parts.every((p) => p.code.trim() && p.name.trim()) && new Set(codes).size === codes.length;
  return (
    <FormDialog open onOpenChange={(v) => { if (!v) onClose(); }} title={`${item.number} — ${item.title}`} description={m.trackHelp} submitLabel={t.common.save} canSubmit={ok} wide
      onSubmit={async () => {
        await api('PUT', `/site/projects/${projectId}/items/${item.id}/components`, { body: { trackedBy: by, components: parts.map((p, i) => ({ id: p.id, code: p.code.trim(), name: p.name.trim(), holdPoint: p.holdPoint, seq: i + 1, active: p.active })) } });
        if (byTag && listed.length) {
          const x = await api<{ added: number; existing: number }>('POST', `/site/projects/${projectId}/tags`, { body: { workItemId: item.id, tags: listed.slice(0, 2000) } });
          toast(fill(m.tagsAdded, { n: x.added, e: x.existing }), 'success');
        }
        onSaved(); onClose();
      }}>
      <Segmented ariaLabel={m.trackedBy} value={by} onChange={setBy} options={(['quantity', 'location', 'tag', 'tag+location'] as const).map((k) => ({ value: k, label: m.by[k] }))} />
      <p className="text-xs text-fg-2">{m.byHelp[by]}</p>
      <fieldset className="flex flex-col gap-1.5" data-parts>
        <legend className="mb-1 text-sm font-medium">{m.parts}</legend>
        {parts.map((p, i) => (
          <div key={p.id} className="grid grid-cols-[5rem_1fr_auto_auto] items-center gap-2" data-part={i}>
            <input className="h-9 rounded-md border border-line bg-surface px-2 text-sm" dir="ltr" aria-label={m.partCode} value={p.code} maxLength={40} onChange={(e) => setParts(parts.map((x, j) => (j === i ? { ...x, code: e.target.value } : x)))} />
            <input className="h-9 rounded-md border border-line bg-surface px-2 text-sm" aria-label={m.partName} value={p.name} maxLength={200} onChange={(e) => setParts(parts.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} />
            <label className="flex items-center gap-1 whitespace-nowrap text-xs"><Checkbox checked={p.holdPoint} onCheckedChange={(v) => setParts(parts.map((x, j) => (j === i ? { ...x, holdPoint: v === true } : x)))} />{t.site.holdPoint}</label>
            <Button size="icon-sm" variant="ghost" aria-label={t.site.removeRow} onClick={() => setParts(parts.filter((_, j) => j !== i))}><Trash2 className="size-3.5" /></Button>
          </div>
        ))}
        <Button size="sm" variant="ghost" className="self-start" data-add-part onClick={() => setParts([...parts, { id: crypto.randomUUID(), code: '', name: '', holdPoint: false, seq: parts.length + 1, active: true }])}><Plus className="size-3.5" />{m.addPart}</Button>
      </fieldset>
      {byTag && (
        <label className="flex flex-col gap-1 text-xs text-fg-2">{m.addTags}
          <textarea className="min-h-16 rounded-md border border-line bg-surface p-2 text-sm" dir="ltr" value={range} maxLength={20000} onChange={(e) => setRange(e.target.value)} placeholder="PT-101..PT-130, FT-201..FT-215" data-tag-range />
          <span className="text-2xs text-fg-3" data-tag-preview>{fill(m.tagPreview, { n: listed.length, fresh: fresh.length, have: registered.size })}</span>
        </label>
      )}
    </FormDialog>
  );
}
