/* The tag register and the structured handover, E-2k (ADR-089; docs/modules/ENGINEERING_DESIGN.md section 19). The
   project's tags (equipment, instruments, lines) with how many documents describe each; on a document, the tags it
   describes; on the handover page, the client's document class for each type, what still stops a clean handover of the
   data (@pax/domain dataGaps), and the data itself as four linked CSV tables in one ZIP (CFIHOS-style). */
import { useEffect, useMemo, useState } from 'react';
import { Database, Download, Pencil, Plus, Tags, Upload, X } from 'lucide-react';
import { readXlsx, tagsFromRows, tagsToRows, writeXlsx, type TagRow as SheetTag } from '@pax/domain';

import { Badge, Button, Dialog, DialogContent, EmptyState, KpiTile, Panel, Segmented, cn } from '@pax/ui';
import { api } from '@/lib/api';
import { invalidate, useResource } from '@/lib/data';
import { fill, useT } from '@/lib/i18n';
import { Alert, FormDialog, TextField, shownError } from '@/lib/ui';
import { Loaded } from '../common';
import { engError } from './engineering';

interface TagRow { id: string; number: string; description: string; tagClass: string | null; classCode?: string | null; discipline: string | null; state: 'active' | 'void'; voidReason: string | null; documents: number; /* E-2o */ values?: number; version: number }

/* ---------------------------------------------------------------- the register of tags */
export function TagsView({ projectId }: { projectId: string }) {
  const { t, fmt } = useT();
  const G = t.eng.tg;
  const r = useResource((signal) => api<{ items: TagRow[]; can: { manage: boolean } }>('GET', `/engineering/projects/${projectId}/tags`, { signal }), [projectId], ['engineering']);
  const [q, setQ] = useState(''); const [editing, setEditing] = useState<TagRow | 'new' | null>(null); const [voiding, setVoiding] = useState<TagRow | null>(null);
  const [showing, setShowing] = useState<TagRow | null>(null);
  const [importing, setImporting] = useState(false);
  const [valuing, setValuing] = useState<TagRow | null>(null);
  return (
    <Loaded r={r}>{(d) => {
      const s = q.trim().toLowerCase();
      const shown = d.items.filter((x) => !s || x.number.toLowerCase().includes(s) || x.description.toLowerCase().includes(s) || (x.tagClass ?? '').toLowerCase().includes(s));
      return (
        <div className="grid gap-4" data-tags>
          <p className="text-sm text-fg-2">{G.intro}</p>
          <Panel flush title={G.title} icon={<Tags className="size-4" />} meta={fmt.num(d.items.filter((x) => x.state === 'active').length)}
>
            {/* DEF-084: the actions beside the search, wrapping on a phone, so the panel's title keeps its room */}
            <div className="flex flex-wrap items-center gap-2 border-b border-line p-2" data-tag-toolbar>
              <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={G.search} aria-label={G.search} className="h-9 min-w-[12rem] flex-1 rounded-lg border border-line-input bg-surface px-2 text-sm sm:max-w-sm" data-tag-search />
              <div className="flex flex-wrap gap-1 sm:ms-auto">
                <Button size="sm" variant="ghost" onClick={() => void exportTags(projectId, G)} data-tag-export><Download className="size-3.5" />{t.eng.excel}</Button>
                {d.can.manage && <Button size="sm" variant="ghost" onClick={() => setImporting(true)} data-tag-import><Upload className="size-3.5" />{G.importExcel}</Button>}
                {d.can.manage && <Button size="sm" variant="primary" onClick={() => setEditing('new')} data-tag-add><Plus className="size-3.5" />{G.add}</Button>}
              </div>
            </div>
            {shown.length === 0 ? <EmptyState title={d.items.length ? G.noMatch : G.none} /> : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm" data-tag-table>
                  <thead className="bg-surface-2 text-2xs text-fg-2"><tr className="[&>th]:px-3 [&>th]:py-1.5 [&>th]:text-start [&>th]:font-medium"><th>{G.number}</th><th>{G.description}</th><th>{G.tagClass}</th><th>{G.discipline}</th><th className="text-end">{G.documents}</th><th className="text-end">{G.valuesCol}</th><th /></tr></thead>
                  <tbody className="divide-y divide-line">{shown.map((x) => (
                    <tr key={x.id} className={cn('[&>td]:px-3 [&>td]:py-1.5', x.state === 'void' && 'opacity-60')} data-tag={x.number} data-tag-state={x.state}>
                      <td className="num whitespace-nowrap text-xs font-medium"><bdi dir="ltr">{x.number}</bdi></td>
                      <td className="min-w-[13rem]">{x.description}{x.state === 'void' && <span className="block text-xs text-fg-3">{G.voided}: {x.voidReason}</span>}</td>
                      <td className="whitespace-nowrap text-xs">{x.tagClass ? (x.classCode
                        ? <button type="button" className="text-accent underline-offset-2 hover:underline" onClick={() => setShowing(x)} data-tag-class={x.classCode}><bdi dir="ltr">{x.tagClass}</bdi></button>
                        : <bdi dir="ltr">{x.tagClass}</bdi>) : <span className="text-warning">{G.noClass}</span>}</td>
                      <td className="text-xs">{x.discipline ?? '—'}</td>
                      <td className={cn('num text-end text-xs', x.state === 'active' && !x.documents && 'text-warning')}>{fmt.num(x.documents)}</td>
                      <td className="text-end text-xs">{x.classCode
                        ? <button type="button" className={cn('num underline-offset-2 hover:underline', !x.values && x.state === 'active' ? 'text-warning' : 'text-accent')} onClick={() => setValuing(x)} data-tag-values={x.number}>{fmt.num(x.values ?? 0)}</button>
                        : <span className="text-fg-3">—</span>}</td>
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
          {showing && <ClassDialog tag={showing} onClose={() => setShowing(null)} />}
          {importing && <ImportTags projectId={projectId} onClose={() => setImporting(false)} />}
          {valuing && <ValuesDialog projectId={projectId} tag={valuing} onClose={() => setValuing(null)} />}
        </div>
      );
    }}</Loaded>
  );
}

function TagDialog({ projectId, tag, onClose }: { projectId: string; tag: TagRow | null; onClose: () => void }) {
  const { t } = useT();
  const G = t.eng.tg;
  const ref = useReference(projectId);
  const [number, setNumber] = useState(tag?.number ?? ''); const [description, setDescription] = useState(tag?.description ?? '');
  const [tagClass, setTagClass] = useState(tag?.tagClass ?? ''); const [discipline, setDiscipline] = useState(tag?.discipline ?? '');
  const [classCode, setClassCode] = useState<string | null>(tag?.classCode ?? null);
  const [picked, setSource] = useState<'cfihos' | 'dexpi' | null>(null);
  const source = picked ?? (ref?.available ? 'cfihos' : 'dexpi');
  const [err, setErr] = useState<string | null>(null);
  return (
    <FormDialog open onOpenChange={(o) => !o && onClose()} title={tag ? fill(G.editTitle, { n: tag.number }) : G.add} submitLabel={t.common.save} canSubmit={!!number.trim() && !!description.trim()}
      onSubmit={async () => {
        setErr(null);
        const body = { number: number.trim(), description: description.trim(), tagClass: tagClass.trim() || null, discipline: discipline.trim() || null, classCode };
        try { if (tag) await api('PUT', `/engineering/tags/${tag.id}`, { body: { ...body, expectedVersion: tag.version } }); else await api('POST', `/engineering/projects/${projectId}/tags`, { body }); }
        catch (e) { setErr(engError(t, e)); throw shownError(e); }
        invalidate('engineering'); onClose();
      }}>
      {err && <Alert tone="danger">{err}</Alert>}
      <TextField label={G.number} value={number} onChange={setNumber} maxLength={60} dir="ltr" hint={G.numberHelp} />
      <TextField label={G.description} value={description} onChange={setDescription} maxLength={200} />
      {/* E-2l: the class from the reference library of the PAX library, when the company has it */}
      {(ref?.available || ref?.dexpi?.available) && (
        <div className="grid gap-1" data-class-pick>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-medium text-fg-2">{G.fromLib}</p>
            {/* E-2m: CFIHOS or DEXPI, when the library has both */}
            {ref.available && ref.dexpi?.available && !classCode && (
              <Segmented ariaLabel={G.source} value={source} onChange={(v) => setSource(v as 'cfihos' | 'dexpi')} options={[{ value: 'cfihos', label: `CFIHOS ${ref.edition ?? ''}` }, { value: 'dexpi', label: `DEXPI ${ref.dexpi.edition ?? ''}` }]} />
            )}
          </div>
          {classCode ? (
            <div className="flex items-center gap-2 rounded-lg border border-accent/40 bg-accent/5 px-2 py-1.5 text-sm" data-class-chosen={classCode}>
              <span className="flex-1"><bdi dir="ltr">{tagClass}</bdi> <span className="num text-xs text-fg-3" dir="ltr">{classCode}</span></span>
              <Button size="sm" variant="ghost" onClick={() => { setClassCode(null); setTagClass(''); }} aria-label={G.clearClass} data-class-clear><X className="size-3.5" /></Button>
            </div>
          ) : <RefPicker key={source} projectId={projectId} tbl={source === 'dexpi' ? 'dexpi-class' : 'tag-class'} label={G.findClass} onPick={(x) => { setClassCode(x.code); setTagClass(x.name); }} />}
        </div>
      )}
      {!classCode && <TextField label={G.tagClass} value={tagClass} onChange={setTagClass} maxLength={60} dir="ltr" optional hint={G.classHelp} />}
      <TextField label={G.discipline} value={discipline} onChange={setDiscipline} maxLength={10} dir="ltr" optional />
    </FormDialog>
  );
}

/* ---------------------------------------------------------------- the reference library (E-2l) */
interface RefState { available: boolean; key: string; versionNo: number | null; edition: string | null; publisher: string | null; /* E-2m */ dexpi?: { available: boolean; versionNo: number | null; edition: string | null } }
export function useReference(projectId: string): RefState | null {
  const r = useResource((signal) => api<RefState>('GET', `/engineering/projects/${projectId}/reference`, { signal }), [projectId], ['engineering']);
  return r.data ?? null;
}
interface RefHit { code: string; short: string | null; name: string; parent: string | null; definition: string | null }
/* a search in one table of the reference library: what is typed, after a pause, the best matches to choose from */
export function RefPicker({ projectId, tbl, label, onPick }: { projectId: string; tbl: 'tag-class' | 'document-type' | 'dexpi-class' | 'unit'; label: string; onPick: (x: RefHit) => void }) {
  const { t } = useT();
  const G = t.eng.tg;
  const [q, setQ] = useState(''); const [d, setD] = useState('');
  useEffect(() => { const h = setTimeout(() => setD(q.trim()), 250); return () => clearTimeout(h); }, [q]);
  const r = useResource((signal) => (d.length < 2 ? Promise.resolve({ items: [] as RefHit[] }) : api<{ items: RefHit[] }>('GET', `/engineering/projects/${projectId}/reference/${tbl}?q=${encodeURIComponent(d)}`, { signal })), [projectId, tbl, d], ['engineering']);
  return (
    <div className="grid gap-1" data-ref-picker={tbl}>
      <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={label} aria-label={label} dir="ltr" className="h-9 w-full rounded-lg border border-line-input bg-surface px-2 text-sm" />
      {d.length >= 2 && (
        <ul className="max-h-56 overflow-auto rounded-lg border border-line" data-ref-hits>
          {(r.data?.items ?? []).length === 0 ? <li className="px-2 py-1.5 text-xs text-fg-3">{r.loading ? '…' : G.noHit}</li> : r.data!.items.map((x) => (
            <li key={x.code}><button type="button" className="grid w-full gap-0.5 px-2 py-1.5 text-start hover:bg-surface-2" onClick={() => { onPick(x); setQ(''); }} data-ref-hit={x.code}>
              <span className="text-sm" dir="ltr">{x.name}{x.short && <span className="num ms-1 text-xs text-fg-3">{x.short}</span>}</span>
              {x.definition && <span className="line-clamp-2 text-2xs text-fg-2" dir="ltr">{x.definition}</span>}
            </button></li>))}
        </ul>
      )}
    </div>
  );
}

/* a tag's class: its definition, its properties, and the documents it requires with who covers each */
interface ClassInfo { source?: 'cfihos' | 'dexpi'; class: { code: string; name: string; parent: string | null; definition: string | null } | null; properties: { code: string; name: string; unit: string | null }[]; documents: { code: string; name: string; short: string | null; by: string[] }[] }
function ClassDialog({ tag, onClose }: { tag: TagRow; onClose: () => void }) {
  const { t, fmt } = useT();
  const G = t.eng.tg;
  const r = useResource((signal) => api<ClassInfo>('GET', `/engineering/tags/${tag.id}/class`, { signal }), [tag.id], ['engineering']);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent title={fill(G.classOf, { n: tag.number })} closeLabel={t.common.close} className="w-[min(680px,calc(100vw-32px))]">
        <div className="max-h-[70vh] overflow-y-auto p-5 pt-3" data-class-dialog>
        <Loaded r={r}>{(d) => !d.class ? <p className="text-sm text-fg-3">{G.noRefClass}</p> : (
          <div className="grid gap-3 text-sm">
            <div><p className="font-medium" dir="ltr">{d.class.name} <span className="num text-xs text-fg-3">{d.class.code}</span></p>
              {d.class.parent && <p className="text-xs text-fg-2" dir="ltr">{d.class.parent} › {d.class.name}</p>}
              {d.class.definition && <p className="mt-1 text-fg-2" dir="ltr">{d.class.definition}</p>}</div>
            {d.source === 'dexpi' ? <p className="text-xs text-fg-2" data-class-dexpi>{G.dexpiNoDocs}</p> : <div data-class-docs><p className="mb-1 text-xs font-medium text-fg-2">{G.requiredDocs} ({fmt.num(d.documents.filter((x) => x.by.length).length)}/{fmt.num(d.documents.length)})</p>
              {d.documents.length === 0 ? <p className="text-xs text-fg-3">—</p> : <ul className="grid gap-1">{d.documents.map((x) => (
                <li key={x.code} className="flex flex-wrap items-center gap-2" data-class-doc={x.code} data-covered={x.by.length ? 'yes' : 'no'}>
                  <Badge tone={x.by.length ? 'success' : 'warning'}>{x.by.length ? G.covered : G.missingDoc}</Badge>
                  <span dir="ltr">{x.name}</span>{x.by.length > 0 && <span className="num text-xs text-fg-3" dir="ltr">{x.by.join(', ')}</span>}
                </li>))}</ul>}</div>}
            <div data-class-props><p className="mb-1 text-xs font-medium text-fg-2">{G.properties} ({fmt.num(d.properties.length)})</p>
              <ul className="flex flex-wrap gap-1">{d.properties.map((p) => <li key={p.code} className="rounded border border-line px-1.5 py-0.5 text-xs" dir="ltr">{p.name}{p.unit && <span className="text-fg-3"> ({p.unit})</span>}</li>)}</ul></div>
            <p className="text-2xs text-fg-3">{d.source === 'dexpi' ? G.refSourceDexpi : G.refSource}</p>
          </div>
        )}</Loaded>
        </div>
      </DialogContent>
    </Dialog>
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

/* ---------------------------------------------------------------- property values (E-2o) */
interface ValuesInfo { tag: { id: string; number: string }; class: { code: string; name: string } | null; properties: { code: string; name: string; unit: string | null; type?: string | null; value: string; unitWritten: string | null }[]; can: { manage: boolean } }
function ValuesDialog({ projectId, tag, onClose }: { projectId: string; tag: TagRow; onClose: () => void }) {
  const { t } = useT();
  const G = t.eng.tg;
  const r = useResource((signal) => api<ValuesInfo>('GET', `/engineering/tags/${tag.id}/values`, { signal }), [tag.id], ['engineering']);
  const [v, setV] = useState<Record<string, { value: string; unit: string }> | null>(null);
  const [bad, setBad] = useState<Record<string, string>>({});
  const [err, setErr] = useState<string | null>(null);
  const [finding, setFinding] = useState<string | null>(null);
  const d = r.data;
  const cur = v ?? Object.fromEntries((d?.properties ?? []).map((p) => [p.code, { value: p.value, unit: p.unitWritten ?? p.unit ?? '' }]));
  const set = (code: string, k: 'value' | 'unit', x: string) => setV({ ...cur, [code]: { ...cur[code]!, [k]: x } });
  return (
    <FormDialog open onOpenChange={(o) => !o && onClose()} title={fill(G.valuesOf, { n: tag.number })} description={d?.class ? d.class.name : undefined} submitLabel={t.common.save} canSubmit={!!d?.can.manage && !!d.properties.length} wide
      onSubmit={async () => {
        setErr(null); setBad({});
        try { await api('PUT', `/engineering/tags/${tag.id}/values`, { body: { values: Object.entries(cur).map(([property, x]) => ({ property, value: x.value, unit: x.unit || null })) } }); }
        catch (e) {
          const issues = ((e as { errors?: { message: string }[] }).errors ?? []).map((i) => i.message).filter((m) => m.startsWith('value:'));
          setBad(Object.fromEntries(issues.map((m) => { const [, code, what] = m.split(':'); return [code!, (G.valueIssues as Record<string, string>)[what!] ?? what!]; })));
          setErr(issues.length ? G.valuesBad : engError(t, e)); throw shownError(e);
        }
        invalidate('engineering'); onClose();
      }}>
      {err && <Alert tone="danger">{err}</Alert>}
      <Loaded r={r}>{(x) => x.properties.length === 0 ? <p className="text-sm text-fg-3">{G.noProps}</p> : (
        <div className="grid max-h-[55vh] gap-2 overflow-y-auto" data-values-form>
          {x.properties.map((p) => (
            <div key={p.code} className="grid grid-cols-[minmax(0,1fr)_7rem_6rem] items-center gap-2" data-value={p.code}>
              <label htmlFor={`v-${p.code}`} className="text-sm" dir="ltr">{p.name}{p.type && <span className="ms-1 text-2xs text-fg-3">({p.type})</span>}</label>
              <input id={`v-${p.code}`} value={cur[p.code]?.value ?? ''} onChange={(e) => set(p.code, 'value', e.target.value)} disabled={!x.can.manage} maxLength={200}
                className={cn('h-8 rounded-lg border bg-surface px-2 text-sm', bad[p.code] ? 'border-danger' : 'border-line-input')} aria-invalid={!!bad[p.code]} dir="ltr" />
              <div className="flex gap-1">
                <input aria-label={`${G.unit} ${p.name}`} value={cur[p.code]?.unit ?? ''} onChange={(e) => set(p.code, 'unit', e.target.value)} disabled={!x.can.manage} maxLength={40} placeholder={G.unit} className="h-8 min-w-0 flex-1 rounded-lg border border-line-input bg-surface px-2 text-xs" dir="ltr" />
                {/* E-2p: a unit of the reference library (its UNECE Rec 20 code beside it) */}
                {x.can.manage && <button type="button" className="h-8 rounded-lg border border-line px-1.5 text-xs text-fg-2 hover:bg-surface-2" onClick={() => setFinding(finding === p.code ? null : p.code)} aria-label={`${G.findUnit} ${p.name}`} data-find-unit={p.code}>⌕</button>}
              </div>
              {finding === p.code && <div className="col-span-3"><RefPicker projectId={projectId} tbl="unit" label={G.findUnit} onPick={(u) => { set(p.code, 'unit', u.definition || u.name); setFinding(null); }} /></div>}
              {bad[p.code] && <p className="col-span-3 text-xs text-danger" role="alert" data-value-error={p.code}>{bad[p.code]}</p>}
            </div>
          ))}
        </div>
      )}</Loaded>
    </FormDialog>
  );
}

/* ---------------------------------------------------------------- the register to and from Excel (E-2n) */
type G_ = ReturnType<typeof useT>['t']['eng']['tg'];
const sheetLabels = (G: G_) => ({ number: G.number, description: G.description, tagClass: G.tagClass, classCode: G.classCode, discipline: G.discipline, documents: G.documents, state: G.state });
/* the register as an Excel sheet with the same columns the import reads back */
async function exportTags(projectId: string, G: G_) {
  const r = await api<{ project: string; items: { number: string; description: string; tagClass: string | null; classCode: string | null; discipline: string | null; documents: string[]; state: string }[] }>('GET', `/engineering/projects/${projectId}/tags/rows`);
  const data = writeXlsx([{ name: 'Tags', rows: tagsToRows(r.items.map((x) => ({ ...x, state: x.state === 'void' ? G.voided : '' })), sheetLabels(G)), rtl: document.dir === 'rtl', widths: [18, 40, 24, 28, 10, 40, 10] }]);
  const url = URL.createObjectURL(new Blob([data as BlobPart], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  const a = document.createElement('a'); a.href = url; a.download = `TAGS-${r.project}.xlsx`; a.click(); setTimeout(() => URL.revokeObjectURL(url), 2000);
}
interface ImportPreview { willCreate: string[]; exists: string[]; links: number; issues: { row: number; field: string; code: string }[] }
function ImportTags({ projectId, onClose }: { projectId: string; onClose: () => void }) {
  const { t, fmt } = useT();
  const E = t.eng; const G = E.tg;
  const [tags, setTags] = useState<SheetTag[]>([]);
  const [preview, setPreview] = useState<(ImportPreview & { sheet: { row: number; field: string; code: string }[] }) | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const body = (dryRun: boolean, list: SheetTag[]) => ({ dryRun, tags: list.map((x) => ({ row: x.row, number: x.number, description: x.description, tagClass: x.tagClass, classCode: x.classCode, discipline: x.discipline, documents: x.documents })) });
  const read = async (f: File) => {
    setErr(null); setPreview(null);
    try {
      const x = tagsFromRows((await readXlsx(await f.arrayBuffer())).rows);
      setTags(x.tags);
      const p = x.tags.length ? await api<ImportPreview>('POST', `/engineering/projects/${projectId}/tags/import`, { body: body(true, x.tags) }) : { willCreate: [], exists: [], links: 0, issues: [] };
      setPreview({ ...p, sheet: x.issues });
    } catch (e) { setErr(engError(t, e)); }
  };
  const issues = preview ? [...preview.sheet, ...preview.issues].sort((a, b) => a.row - b.row) : [];
  return (
    <FormDialog open onOpenChange={(o) => !o && onClose()} title={G.importExcel} description={G.importHelp} submitLabel={preview ? fill(G.importGo, { n: fmt.num(preview.willCreate.length) }) : G.importExcel} canSubmit={!!preview?.willCreate.length} wide
      onSubmit={async () => { await api('POST', `/engineering/projects/${projectId}/tags/import`, { body: body(false, tags) }); invalidate('engineering'); onClose(); }}>
      <input type="file" accept=".xlsx,.xlsm" aria-label={E.importFile} onChange={(e) => { const f = e.target.files?.[0]; if (f) void read(f); }} data-tag-import-file />
      {err && <Alert>{err}</Alert>}
      {preview && (
        <div className="grid gap-2 text-sm" data-tag-import-preview>
          <p><span className="num font-semibold" data-will-create>{fmt.num(preview.willCreate.length)}</span> {E.importNew}{fmt.sep}<span className="num" data-links>{fmt.num(preview.links)}</span> {G.links}{fmt.sep}<span className="num" data-exists>{fmt.num(preview.exists.length)}</span> {E.importExists}{fmt.sep}<span className={cn('num', issues.length && 'text-danger')} data-issues>{fmt.num(issues.length)}</span> {E.importIssues}</p>
          {issues.length > 0 && <ul className="max-h-48 overflow-auto rounded-lg border border-line text-xs" data-issue-list>{issues.map((i, k) => <li key={k} className="border-b border-line px-2 py-1 last:border-0" data-issue={`${i.row}:${i.code}`}>{fill(E.importRow, { n: fmt.num(i.row) })}: {(G.importCodes as Record<string, string>)[i.code] ?? i.code}</li>)}</ul>}
        </div>
      )}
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
interface Data { classes: Record<string, string>; types: string[]; gaps: { unmapped: string[]; tagsWithoutClass: string[]; tagsWithoutDocument: string[]; documentsWithoutTag: string[]; tagsWithoutValues?: string[] }; counts: { documents: number; tags: number; links: number }; can: { manage: boolean } }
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
      const clean = !g.unmapped.length && !g.tagsWithoutClass.length && !g.tagsWithoutDocument.length && !g.documentsWithoutTag.length && !(g.tagsWithoutValues ?? []).length;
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
                {list('tagsWithoutValues', g.tagsWithoutValues ?? [], G.gNoValues)}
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
  const ref = useReference(projectId); const [finding, setFinding] = useState<string | null>(null);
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
        <div key={k} className="grid gap-1">
          <TextField label={(t.eng.types as Record<string, string>)[k] ?? k} value={m[k] ?? ''} onChange={(v) => setM((x) => ({ ...x, [k]: v }))} maxLength={30} dir="ltr" optional />
          {/* E-2l: or chosen from the reference library's document types */}
          {ref?.available && (finding === k
            ? <RefPicker projectId={projectId} tbl="document-type" label={G.findDocType} onPick={(x) => { setM((y) => ({ ...y, [k]: x.code })); setFinding(null); }} />
            : <button type="button" className="justify-self-start text-xs text-accent hover:underline" onClick={() => setFinding(k)} data-find-doctype={k}>{fill(G.findIn, { e: ref.edition ?? '' })}</button>)}
        </div>
      ))}
    </FormDialog>
  );
}
