/* The tag register and the structured handover, E-2k (ADR-089; docs/modules/ENGINEERING_DESIGN.md section 19). The
   project's tags (equipment, instruments, lines) with how many documents describe each; on a document, the tags it
   describes; on the handover page, the client's document class for each type, what still stops a clean handover of the
   data (@pax/domain dataGaps), and the data itself as four linked CSV tables in one ZIP (CFIHOS-style). */
import { useMemo, useState } from 'react';
import { Database, Download, Pencil, Plus, Tags, X } from 'lucide-react';

import { Badge, Button, EmptyState, KpiTile, Panel, cn } from '@pax/ui';
import { api } from '@/lib/api';
import { invalidate, useResource } from '@/lib/data';
import { fill, useT } from '@/lib/i18n';
import { Alert, FormDialog, TextField, shownError } from '@/lib/ui';
import { Loaded } from '../common';
import { engError } from './engineering';

interface TagRow { id: string; number: string; description: string; tagClass: string | null; discipline: string | null; state: 'active' | 'void'; voidReason: string | null; documents: number; version: number }

/* ---------------------------------------------------------------- the register of tags */
export function TagsView({ projectId }: { projectId: string }) {
  const { t, fmt } = useT();
  const G = t.eng.tg;
  const r = useResource((signal) => api<{ items: TagRow[]; can: { manage: boolean } }>('GET', `/engineering/projects/${projectId}/tags`, { signal }), [projectId], ['engineering']);
  const [q, setQ] = useState(''); const [editing, setEditing] = useState<TagRow | 'new' | null>(null); const [voiding, setVoiding] = useState<TagRow | null>(null);
  return (
    <Loaded r={r}>{(d) => {
      const s = q.trim().toLowerCase();
      const shown = d.items.filter((x) => !s || x.number.toLowerCase().includes(s) || x.description.toLowerCase().includes(s) || (x.tagClass ?? '').toLowerCase().includes(s));
      return (
        <div className="grid gap-4" data-tags>
          <p className="text-sm text-fg-2">{G.intro}</p>
          <Panel flush title={G.title} icon={<Tags className="size-4" />} meta={fmt.num(d.items.filter((x) => x.state === 'active').length)}
            actions={d.can.manage ? <Button size="sm" variant="primary" onClick={() => setEditing('new')} data-tag-add><Plus className="size-3.5" />{G.add}</Button> : undefined}>
            <div className="border-b border-line p-2"><input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={G.search} aria-label={G.search} className="h-9 w-full max-w-sm rounded-lg border border-line-input bg-surface px-2 text-sm" data-tag-search /></div>
            {shown.length === 0 ? <EmptyState title={d.items.length ? G.noMatch : G.none} /> : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm" data-tag-table>
                  <thead className="bg-surface-2 text-2xs text-fg-2"><tr className="[&>th]:px-3 [&>th]:py-1.5 [&>th]:text-start [&>th]:font-medium"><th>{G.number}</th><th>{G.description}</th><th>{G.tagClass}</th><th>{G.discipline}</th><th className="text-end">{G.documents}</th><th /></tr></thead>
                  <tbody className="divide-y divide-line">{shown.map((x) => (
                    <tr key={x.id} className={cn('[&>td]:px-3 [&>td]:py-1.5', x.state === 'void' && 'opacity-60')} data-tag={x.number} data-tag-state={x.state}>
                      <td className="num whitespace-nowrap text-xs font-medium"><bdi dir="ltr">{x.number}</bdi></td>
                      <td className="min-w-[13rem]">{x.description}{x.state === 'void' && <span className="block text-xs text-fg-3">{G.voided}: {x.voidReason}</span>}</td>
                      <td className="whitespace-nowrap text-xs">{x.tagClass ? <bdi dir="ltr">{x.tagClass}</bdi> : <span className="text-warning">{G.noClass}</span>}</td>
                      <td className="text-xs">{x.discipline ?? '—'}</td>
                      <td className={cn('num text-end text-xs', x.state === 'active' && !x.documents && 'text-warning')}>{fmt.num(x.documents)}</td>
                      <td className="whitespace-nowrap text-end">{d.can.manage && x.state === 'active' && <>
                        <Button size="sm" variant="ghost" onClick={() => setEditing(x)} aria-label={`${G.edit} ${x.number}`} data-tag-edit><Pencil className="size-3.5" /></Button>
                        <Button size="sm" variant="ghost" onClick={() => setVoiding(x)} aria-label={`${G.void} ${x.number}`} data-tag-void><X className="size-3.5" /></Button></>}</td>
                    </tr>))}</tbody>
                </table>
              </div>
            )}
          </Panel>
          {editing && <TagDialog projectId={projectId} tag={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
          {voiding && <VoidDialog tag={voiding} onClose={() => setVoiding(null)} />}
        </div>
      );
    }}</Loaded>
  );
}

function TagDialog({ projectId, tag, onClose }: { projectId: string; tag: TagRow | null; onClose: () => void }) {
  const { t } = useT();
  const G = t.eng.tg;
  const [number, setNumber] = useState(tag?.number ?? ''); const [description, setDescription] = useState(tag?.description ?? '');
  const [tagClass, setTagClass] = useState(tag?.tagClass ?? ''); const [discipline, setDiscipline] = useState(tag?.discipline ?? '');
  const [err, setErr] = useState<string | null>(null);
  return (
    <FormDialog open onOpenChange={(o) => !o && onClose()} title={tag ? fill(G.editTitle, { n: tag.number }) : G.add} submitLabel={t.common.save} canSubmit={!!number.trim() && !!description.trim()}
      onSubmit={async () => {
        setErr(null);
        const body = { number: number.trim(), description: description.trim(), tagClass: tagClass.trim() || null, discipline: discipline.trim() || null };
        try { if (tag) await api('PUT', `/engineering/tags/${tag.id}`, { body: { ...body, expectedVersion: tag.version } }); else await api('POST', `/engineering/projects/${projectId}/tags`, { body }); }
        catch (e) { setErr(engError(t, e)); throw shownError(e); }
        invalidate('engineering'); onClose();
      }}>
      {err && <Alert tone="danger">{err}</Alert>}
      <TextField label={G.number} value={number} onChange={setNumber} maxLength={60} dir="ltr" hint={G.numberHelp} />
      <TextField label={G.description} value={description} onChange={setDescription} maxLength={200} />
      <TextField label={G.tagClass} value={tagClass} onChange={setTagClass} maxLength={60} dir="ltr" optional hint={G.classHelp} />
      <TextField label={G.discipline} value={discipline} onChange={setDiscipline} maxLength={10} dir="ltr" optional />
    </FormDialog>
  );
}

function VoidDialog({ tag, onClose }: { tag: TagRow; onClose: () => void }) {
  const { t } = useT();
  const G = t.eng.tg;
  const [reason, setReason] = useState('');
  return (
    <FormDialog open onOpenChange={(o) => !o && onClose()} title={fill(G.voidTitle, { n: tag.number })} description={G.voidHelp} submitLabel={G.void} canSubmit={!!reason.trim()}
      onSubmit={async () => { await api('POST', `/engineering/tags/${tag.id}/void`, { body: { reason: reason.trim(), expectedVersion: tag.version } }); invalidate('engineering'); onClose(); }}>
      <TextField label={G.reason} value={reason} onChange={setReason} maxLength={300} />
    </FormDialog>
  );
}

/* ---------------------------------------------------------------- a document's tags */
export function DocumentTags({ documentId, projectId }: { documentId: string; projectId: string }) {
  const { t, fmt } = useT();
  const G = t.eng.tg;
  const r = useResource((signal) => api<{ items: TagRow[]; can: { manage: boolean } }>('GET', `/engineering/documents/${documentId}/tags`, { signal }), [documentId], ['engineering']);
  const [editing, setEditing] = useState(false);
  return (
    <Loaded r={r}>{(d) => (d.items.length === 0 && !d.can.manage ? null : (
      <Panel title={G.ofDocument} icon={<Tags className="size-4" />} meta={fmt.num(d.items.length)}
        actions={d.can.manage ? <Button size="sm" variant="ghost" onClick={() => setEditing(true)} data-doc-tags-edit><Pencil className="size-3.5" />{G.choose}</Button> : undefined}>
        {d.items.length === 0 ? <p className="text-sm text-fg-3" data-doc-tags-none>{G.noneOnDocument}</p> : (
          <ul className="flex flex-wrap gap-1.5" data-doc-tags>{d.items.map((x) => (
            <li key={x.id} className="rounded-md border border-line px-2 py-1 text-xs" data-doc-tag={x.number} title={x.description}>
              <bdi dir="ltr" className="num font-medium">{x.number}</bdi> <span className="text-fg-2">{x.description}</span>{x.state === 'void' && <Badge tone="neutral">{G.voided}</Badge>}
            </li>))}</ul>
        )}
        {editing && <ChooseTags documentId={documentId} projectId={projectId} chosen={d.items.filter((x) => x.state === 'active').map((x) => x.id)} onClose={() => setEditing(false)} />}
      </Panel>
    ))}</Loaded>
  );
}

function ChooseTags({ documentId, projectId, chosen, onClose }: { documentId: string; projectId: string; chosen: string[]; onClose: () => void }) {
  const { t } = useT();
  const G = t.eng.tg;
  const r = useResource((signal) => api<{ items: TagRow[] }>('GET', `/engineering/projects/${projectId}/tags`, { signal }), [projectId], ['engineering']);
  const [sel, setSel] = useState<string[]>(chosen); const [q, setQ] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const active = useMemo(() => (r.data?.items ?? []).filter((x) => x.state === 'active'), [r.data]);
  const s = q.trim().toLowerCase();
  const shown = active.filter((x) => !s || x.number.toLowerCase().includes(s) || x.description.toLowerCase().includes(s));
  return (
    <FormDialog open onOpenChange={(o) => !o && onClose()} title={G.choose} description={G.chooseHelp} submitLabel={t.common.save}
      onSubmit={async () => {
        setErr(null);
        try { await api('PUT', `/engineering/documents/${documentId}/tags`, { body: { tagIds: sel } }); }
        catch (e) { setErr(engError(t, e)); throw shownError(e); }
        invalidate('engineering'); onClose();
      }}>
      {err && <Alert tone="danger">{err}</Alert>}
      <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={G.search} aria-label={G.search} className="h-9 w-full rounded-lg border border-line-input bg-surface px-2 text-sm" />
      {active.length === 0 ? <p className="text-sm text-fg-3">{G.none}</p> : (
        <ul className="grid max-h-72 gap-1 overflow-auto" data-choose-tags>{shown.map((x) => (
          <li key={x.id}><label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={sel.includes(x.id)} onChange={(e) => setSel((v) => (e.target.checked ? [...v, x.id] : v.filter((y) => y !== x.id)))} aria-label={x.number} />
            <bdi dir="ltr" className="num font-medium">{x.number}</bdi><span className="text-fg-2">{x.description}</span>
          </label></li>))}</ul>
      )}
    </FormDialog>
  );
}

/* ---------------------------------------------------------------- the structured handover (on the handover page) */
interface Data { classes: Record<string, string>; types: string[]; gaps: { unmapped: string[]; tagsWithoutClass: string[]; tagsWithoutDocument: string[]; documentsWithoutTag: string[] }; counts: { documents: number; tags: number; links: number }; can: { manage: boolean } }
export function HandoverData({ projectId }: { projectId: string }) {
  const { t, fmt } = useT();
  const G = t.eng.tg;
  const r = useResource((signal) => api<Data>('GET', `/engineering/projects/${projectId}/handover-data`, { signal }), [projectId], ['engineering']);
  const [mapping, setMapping] = useState(false);
  return (
    <Loaded r={r}>{(d) => {
      const g = d.gaps;
      const list = (k: keyof Data['gaps'], items: string[], label: string) => items.length > 0 && (
        <div data-data-gap={k}><p className="text-xs font-medium text-fg-2">{label} ({fmt.num(items.length)})</p>
          <p className="text-xs"><bdi dir="ltr">{items.slice(0, 30).join(' · ')}</bdi>{items.length > 30 && ' …'}</p></div>
      );
      const clean = !g.unmapped.length && !g.tagsWithoutClass.length && !g.tagsWithoutDocument.length && !g.documentsWithoutTag.length;
      return (
        <div data-handover-data><Panel title={G.dataTitle} icon={<Database className="size-4" />}>
          <div className="grid gap-3">
            <p className="text-sm text-fg-2">{G.dataIntro}</p>
            {/* DEF-083: the actions in the body, wrapping, never past the screen's edge on a phone */}
            <div className="flex flex-wrap gap-2" data-data-actions>
              <a className="inline-flex h-8 items-center gap-1 rounded-lg border border-line px-2 text-sm hover:bg-surface-2" href={`/api/v1/engineering/projects/${projectId}/handover-data/zip`} data-data-zip><Download className="size-3.5" />{G.download}</a>
              {d.can.manage && <Button size="sm" variant="ghost" onClick={() => setMapping(true)} data-map-classes><Pencil className="size-3.5" />{G.classes}</Button>}
            </div>
            <div className="grid grid-cols-3 gap-3">
              <KpiTile label={G.kDocuments} value={<span data-data-count="documents">{fmt.num(d.counts.documents)}</span>} />
              <KpiTile label={G.kTags} value={<span data-data-count="tags">{fmt.num(d.counts.tags)}</span>} />
              <KpiTile label={G.kLinks} value={<span data-data-count="links">{fmt.num(d.counts.links)}</span>} />
            </div>
            {clean ? <Alert tone="success"><span data-data-clean>{G.clean}</span></Alert> : (
              <div className="grid gap-2 rounded-lg border border-warning/40 bg-warning/5 p-3" data-data-gaps>
                {list('unmapped', g.unmapped.map((x) => (t.eng.types as Record<string, string>)[x] ?? x), G.gUnmapped)}
                {list('tagsWithoutClass', g.tagsWithoutClass, G.gNoClass)}
                {list('tagsWithoutDocument', g.tagsWithoutDocument, G.gNoDocument)}
                {list('documentsWithoutTag', g.documentsWithoutTag, G.gNoTag)}
              </div>
            )}
          </div>
          {mapping && <ClassesDialog projectId={projectId} d={d} onClose={() => setMapping(false)} />}
        </Panel></div>
      );
    }}</Loaded>
  );
}

function ClassesDialog({ projectId, d, onClose }: { projectId: string; d: Data; onClose: () => void }) {
  const { t } = useT();
  const G = t.eng.tg;
  const types = [...new Set([...d.types, ...Object.keys(d.classes)])];
  const [m, setM] = useState<Record<string, string>>({ ...d.classes });
  const [err, setErr] = useState<string | null>(null);
  return (
    <FormDialog open onOpenChange={(o) => !o && onClose()} title={G.classes} description={G.classesHelp} submitLabel={t.common.save}
      onSubmit={async () => {
        setErr(null);
        try { await api('PUT', `/engineering/projects/${projectId}/handover-data/classes`, { body: { classes: m } }); }
        catch (e) { setErr(engError(t, e)); throw shownError(e); }
        invalidate('engineering'); onClose();
      }}>
      {err && <Alert tone="danger">{err}</Alert>}
      {types.length === 0 ? <p className="text-sm text-fg-3">{G.noTypes}</p> : types.map((k) => (
        <TextField key={k} label={(t.eng.types as Record<string, string>)[k] ?? k} value={m[k] ?? ''} onChange={(v) => setM((x) => ({ ...x, [k]: v }))} maxLength={30} dir="ltr" optional />
      ))}
    </FormDialog>
  );
}
