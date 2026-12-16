/* The company's library (ADR-054; docs/strategy/PAX_LIBRARY_ARCHITECTURE.md): the templates PAX publishes for the
   company's modules, each with its honest validity (published is not confirmed by a specialist), a preview, and
   adoption by the Library Manager; and the company's adopted templates with the newer PAX versions it decides on.
   Nothing changes by itself. Planned categories are shown as coming, never adopted. */
import { useEffect, useState } from 'react';
import { BookOpenCheck, ClipboardCheck, Library, Search, Sparkles } from 'lucide-react';
import { Badge, Button, cn, Dialog, DialogContent, EmptyState, Panel, Segmented, type Tone } from '@pax/ui';
import { api } from '@/lib/api';
import { invalidate, useResource } from '@/lib/data';
import { fill, useT } from '@/lib/i18n';
import { navigate, useRoute } from '@/lib/router';
import { Alert, FormDialog, TextField, useToast } from '@/lib/ui';
import { Shell } from '@/shell/shell';
import { Loaded, PageHeader } from '../common';
import { ReferenceView } from './reference';

type L3 = { fa: string; en: string; fr: string };
type ShownValidity = 'draft' | 'source-read' | 'tested' | 'specialist-confirmed' | 'confirmed-with-remarks' | 'rejected' | 'review-due' | 'expired';
type UpdateState = 'current' | 'update-available' | 'update-available-customized' | 'retired-upstream';
interface Offered {
  key: string; category: string; module: string; title: L3; summary: L3 | null; tags: string[]; industries: string[]; countries: string[];
  versionNo: number; changeNote: L3 | null; validity: ShownValidity; validityBy: 'base' | 'local' | 'international'; validityJurisdiction: string | null; references: { standard: string; edition?: string | null; clause?: string | null }[]; jurisdictions: string[];
  adopted: { versionNo: number; state: UpdateState } | null;
}
interface Catalog { categories: { key: string; module: string; status: 'available' | 'planned'; entitled: boolean }[]; items: Offered[]; can: { manage: boolean } }
interface Mine { items: { key: string; category: string; module: string; title: L3; origin: 'pax' | 'company'; originVersionNo: number | null; versionNo: number; customized: boolean; engineKey: string | null; recall?: { reason: string | null; at: string | null } | null; recalls?: RecallGroup[]; update: { state: UpdateState; latest: number | null } | null }[] }
/* AUD-001: one recalled PAX version a template's revision came from, and what is still in progress on it (only what the
   reader may open is counted) */
interface RecallGroup { versionNo: number; reason: string | null; at: string | null; current: boolean; total: number; items: { label: string; link: string | null }[]; offset: number }
interface FormField { key: string; type: string; label?: Partial<L3>; required?: boolean; columns?: FormField[] }
interface Preview { item: { key: string; title: L3; summary: L3 | null; category: string }; version: { versionNo: number; changeNote: L3 | null; payload: { sections?: { title: string; items: { id: string; text: string; type: string }[] }[]; definition?: { fields: FormField[] }; graph?: { nodes: { id: string; kind: string; name: Partial<L3> }[] };
  /* E-2l: a reference dataset's manifest */ edition?: string; publisher?: string; sourceUrl?: string; sourceFile?: string; sourceSha256?: string; permission?: string; tables?: { key: string; rows: number }[] } } }

export const VALIDITY_TONE: Record<ShownValidity, Tone> = { draft: 'warning', 'source-read': 'info', tested: 'info', 'specialist-confirmed': 'success', 'confirmed-with-remarks': 'success', rejected: 'danger', 'review-due': 'warning', expired: 'danger' };
/* AUD-001: the reason PAX gave, then the records still in progress on that version, all of them on request (page by
   page, nothing cut); the reader sees only what they may open */
function RecallReview({ itemKey, g }: { itemKey: string; g: RecallGroup }) {
  const { t } = useT();
  const L = t.library;
  const [items, setItems] = useState(g.items);
  const [busy, setBusy] = useState(false);
  useEffect(() => setItems(g.items), [g]);
  const more = async () => {
    setBusy(true);
    try { const r = await api<{ groups: RecallGroup[] }>('GET', `/library/mine/${encodeURIComponent(itemKey)}/recalls?version=${g.versionNo}&offset=${items.length}&limit=50`); setItems((x) => [...x, ...(r.groups[0]?.items ?? [])]); }
    finally { setBusy(false); }
  };
  return (
    <div className="mt-2" data-recalled data-recall-version={g.versionNo}>
      <Alert tone="danger">{fill(L.recalled, { v: String(g.versionNo), r: g.reason ?? '' })}</Alert>
      {g.total > 0 && (
        <div className="mt-2 text-sm" data-in-flight>
          <p className="font-medium">{fill(L.inFlight, { n: String(g.total) })}</p>
          <ul className="mt-1 list-disc ps-5">
            {items.map((x, k) => <li key={k}>{x.link ? <a className="text-accent-text underline" href={`#${x.link}`}>{x.label}</a> : x.label}</li>)}
          </ul>
          {g.total > items.length && <Button size="sm" variant="ghost" disabled={busy} onClick={more} data-recall-more>{fill(L.inFlightMore, { n: String(g.total - items.length) })}</Button>}
        </div>
      )}
    </div>
  );
}

const UPDATE_TONE: Record<UpdateState, Tone> = { current: 'success', 'update-available': 'info', 'update-available-customized': 'warning', 'retired-upstream': 'neutral' };
/* where the engine shows an adopted template (one per available category) */
const OPEN: Record<string, (engineKey: string) => void> = { checklist: (k) => navigate(`/quality/template/${k}`), form: (k) => navigate('/forms/new', { form: k }) };

export function LibraryPage() {
  const { t } = useT();
  const L = t.library;
  const route = useRoute();
  const view = route.query.get('view') === 'mine' ? 'mine' : route.query.get('view') === 'reference' ? 'reference' : 'offered';
  return (
    <Shell crumbs={[{ label: L.title }]}>
      <PageHeader title={L.title} sub={L.sub} icon={<Library />}>
        <Segmented ariaLabel={L.title} value={view} onChange={(v) => navigate('/library', { view: v === 'offered' ? undefined : v, category: route.query.get('category') ?? undefined }, { replace: true })}
          options={[{ value: 'offered', label: L.tabs.offered }, { value: 'mine', label: L.tabs.mine }, { value: 'reference', label: L.tabs.reference }]} />
      </PageHeader>
      {view === 'mine' ? <MineView /> : view === 'reference' ? <ReferenceView /> : <OfferedView />}
    </Shell>
  );
}

function OfferedView() {
  const { t, lang } = useT();
  const L = t.library;
  const route = useRoute();
  const category = route.query.get('category') ?? 'all';
  const [query, setQuery] = useState('');
  const [preview, setPreview] = useState<Offered | null>(null);
  const r = useResource((signal) => api<Catalog>('GET', '/library/catalog', { signal }), [], ['library']);
  const pick = (c: string) => navigate('/library', { category: c === 'all' ? undefined : c }, { replace: true });
  return (
    <Loaded r={r}>{(d) => {
      const cat = d.categories.find((c) => c.key === category);
      const q = query.trim().toLowerCase();
      const items = d.items.filter((i) => (category === 'all' || i.category === category)
        && (!q || [i.title.fa, i.title.en, i.title.fr, i.summary?.[lang] ?? '', ...i.tags].some((s) => s.toLowerCase().includes(q))));
      return (
        <div className="flex flex-col gap-4">
          <div role="radiogroup" aria-label={L.title} className="flex flex-wrap gap-1.5">
            {[{ key: 'all', status: 'available' as const, entitled: true }, ...d.categories].map((c) => {
              const on = c.key === category;
              const off = c.status === 'planned' || !c.entitled;
              return (
                <button key={c.key} type="button" role="radio" aria-checked={on} onClick={() => pick(c.key)}
                  className={cn('flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors', on ? 'border-accent bg-accent text-accent-fg' : 'border-line bg-surface hover:bg-surface-2', off && !on && 'text-fg-2')}>
                  {c.key === 'all' ? L.all : (L.categories as Record<string, string>)[c.key] ?? c.key}
                  {c.status === 'planned' && <span className={cn('rounded-full px-1.5 text-2xs', on ? 'bg-white/20' : 'bg-surface-2')}>{L.soon}</span>}
                </button>
              );
            })}
          </div>
          <div className="max-w-md"><TextField label={L.search} value={query} onChange={setQuery} placeholder={L.search} /></div>
          <Alert tone="info">{L.validityHelp}</Alert>
          {cat && cat.status === 'planned' ? <Panel><EmptyState icon={<Sparkles />} title={L.soon} hint={L.emptyHint} /></Panel>
            : cat && !cat.entitled ? <Panel><EmptyState title={L.notInPlan} /></Panel>
            : items.length === 0 ? <Panel><EmptyState icon={<BookOpenCheck />} title={L.empty} hint={L.emptyHint} /></Panel>
            : (
              <ul className="grid gap-3 md:grid-cols-2" data-library-items>
                {items.map((i) => (
                  <li key={i.key} data-library-item={i.key} className="flex flex-col gap-2 rounded-2xl border border-line bg-surface p-4 shadow-sm">
                    <div className="flex items-start gap-2">
                      <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-accent-soft text-accent-text"><ClipboardCheck className="size-4" /></span>
                      <div className="min-w-0 flex-1">
                        <p className="font-semibold leading-snug">{i.title[lang] || i.title.en}</p>
                        <p className="text-2xs text-fg-2">{(L.categories as Record<string, string>)[i.category]} · {fill(L.version, { v: String(i.versionNo) })}</p>
                      </div>
                      {i.adopted && <Badge tone={UPDATE_TONE[i.adopted.state]}>{fill(L.adopted, { v: String(i.adopted.versionNo) })}</Badge>}
                    </div>
                    {i.summary && <p className="text-sm text-fg-2">{i.summary[lang] || i.summary.en}</p>}
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge tone={VALIDITY_TONE[i.validity]}>{L.validity[i.validity]}{i.validityBy === 'international' ? ` · ${L.validityIntl}` : i.validityBy === 'local' && i.validityJurisdiction ? ` · ${i.validityJurisdiction}` : ''}</Badge>
                      {i.references.map((ref) => <span key={ref.standard} dir="ltr" className="rounded bg-surface-2 px-1.5 py-0.5 text-2xs text-fg-2">{[ref.standard, ref.edition, ref.clause && `§${ref.clause}`].filter(Boolean).join(' ')}</span>)}
                    </div>
                    <div className="mt-auto flex flex-wrap justify-end gap-2 pt-1">
                      <Button size="sm" variant="secondary" onClick={() => setPreview(i)}>{L.preview}</Button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          {preview && <PreviewDialog item={preview} canManage={d.can.manage} onClose={() => setPreview(null)} />}
        </div>
      );
    }}</Loaded>
  );
}

function PreviewDialog({ item, canManage, onClose }: { item: Offered; canManage: boolean; onClose: () => void }) {
  const { t, lang } = useT();
  const L = t.library;
  const toast = useToast();
  const [adopting, setAdopting] = useState(false);
  const [reason, setReason] = useState('');
  const r = useResource((signal) => api<Preview>('GET', `/library/items/${item.key}?version=${item.versionNo}`, { signal }), [item.key, item.versionNo]);
  const title = item.title[lang] || item.title.en;
  return (
    <>
      <Dialog open={!adopting} onOpenChange={(o) => { if (!o) onClose(); }}>
        <DialogContent title={title} description={fill(L.version, { v: String(item.versionNo) })} closeLabel={t.common.close} className="w-[min(680px,calc(100vw-32px))]">
          <div className="flex max-h-[65vh] flex-col gap-3 overflow-y-auto p-5 pt-3" data-library-preview={item.key}>
            <div className="flex flex-wrap gap-1.5"><Badge tone={VALIDITY_TONE[item.validity]}>{L.validity[item.validity]}</Badge></div>
            <p className="text-xs text-fg-2">{L.validityHelp}</p>
            <Loaded r={r}>{(p) => (
              <div className="flex flex-col gap-3">
                {p.version.changeNote && <p className="text-sm"><span className="font-semibold">{L.changeNote}: </span>{p.version.changeNote[lang] || p.version.changeNote.en}</p>}
                {p.version.payload.definition && <FormFields fields={p.version.payload.definition.fields} />}
                {p.version.payload.graph && <ProcedureStages nodes={p.version.payload.graph.nodes} />}
                {item.category === 'form' && <p className="text-xs text-fg-2">{L.formFirstUse}</p>}
                {item.category === 'reference-data' && p.version.payload.tables && (
                  <div className="grid gap-2 text-sm" data-refdata-manifest>
                    <p className="text-xs text-fg-2">{L.refUse}</p>
                    <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs">
                      <dt className="text-fg-3">{L.refPublisher}</dt><dd dir="ltr">{p.version.payload.publisher} · {p.version.payload.edition}</dd>
                      <dt className="text-fg-3">{L.refSource}</dt><dd dir="ltr" className="break-all">{p.version.payload.sourceUrl} ({p.version.payload.sourceFile})</dd>
                      <dt className="text-fg-3">SHA-256</dt><dd dir="ltr" className="num break-all">{p.version.payload.sourceSha256}</dd>
                      <dt className="text-fg-3">{L.refPermission}</dt><dd dir="ltr">{p.version.payload.permission}</dd>
                    </dl>
                    <ul className="grid gap-0.5 text-xs">{p.version.payload.tables.map((tb) => <li key={tb.key} className="flex justify-between gap-2" data-refdata-table={tb.key}><span dir="ltr">{tb.key}</span><span className="num">{tb.rows.toLocaleString()}</span></li>)}</ul>
                  </div>
                )}
                {(p.version.payload.sections ?? []).map((s, si) => (
                  <section key={si} className="rounded-xl border border-line">
                    <h3 className="border-b border-line bg-surface-2 px-3 py-2 text-sm font-semibold">{s.title} <span className="text-2xs font-normal text-fg-2">· {fill(L.items, { n: String(s.items.length) })}</span></h3>
                    <ol className="divide-y divide-line">{s.items.map((it) => <li key={it.id} className="px-3 py-1.5 text-sm">{it.text}</li>)}</ol>
                  </section>
                ))}
              </div>
            )}</Loaded>
            <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
              {item.category === 'reference-data' ? <Badge tone="info" data-refdata-direct>{L.refDirect}</Badge> : <>
              {!canManage && !item.adopted && <span className="me-auto text-xs text-fg-2">{L.manageOnly}</span>}
              {item.adopted ? <Badge tone={UPDATE_TONE[item.adopted.state]}>{fill(L.adopted, { v: String(item.adopted.versionNo) })}</Badge>
                : canManage && <Button variant="primary" data-testid="library-adopt" onClick={() => setAdopting(true)}>{L.adopt}</Button>}</>}
            </div>
          </div>
        </DialogContent>
      </Dialog>
      <FormDialog open={adopting} onOpenChange={(o) => { if (!o) setAdopting(false); }} title={fill(L.adoptTitle, { t: title })} description={fill(L.adoptHelp, { v: String(item.versionNo) })} submitLabel={L.adopt}
        onSubmit={async () => {
          const res = await api<{ engineKey: string; created: boolean }>('POST', `/library/items/${item.key}/adopt`, { body: { versionNo: item.versionNo, reason: reason.trim() || null } });
          invalidate('library'); invalidate('quality');
          toast(L.adoptedToast, 'success');
          onClose();
          OPEN[item.category]?.(res.engineKey);
        }}>
        <TextField label={L.adoptReason} value={reason} onChange={setReason} optional maxLength={500} />
      </FormDialog>
    </>
  );
}

function MineView() {
  const { t, lang } = useT();
  const L = t.library;
  const toast = useToast();
  const r = useResource((signal) => api<Mine>('GET', '/library/mine', { signal }), [], ['library']);
  const cat = useResource((signal) => api<Catalog>('GET', '/library/catalog', { signal }), [], ['library']);
  const [deciding, setDeciding] = useState<{ key: string; title: string; latest: number; customized: boolean; take: boolean } | null>(null);
  const [takeOk, setTakeOk] = useState(false);
  const canManage = cat.data?.can.manage ?? false;
  return (
    <Loaded r={r}>{(d) => d.items.length === 0 ? (
      <Panel><EmptyState icon={<Library />} title={L.mineEmpty} hint={L.mineEmptyHint}><Button variant="primary" onClick={() => navigate('/library')}>{L.tabs.offered}</Button></EmptyState></Panel>
    ) : (
      <Panel flush title={L.tabs.mine}>
        <ul className="divide-y divide-line" data-library-mine>
          {d.items.map((i) => {
            const title = i.title[lang] || i.title.en;
            const st = i.update?.state;
            return (
              <li key={i.key} data-library-mine-item={i.key} className="flex flex-wrap items-center gap-2 px-4 py-3">
                <div className="min-w-0 flex-1">
                  <p className="font-medium">{title}</p>
                  <p className="text-2xs text-fg-2">{(L.categories as Record<string, string>)[i.category]} · {i.origin === 'pax' ? fill(L.origin.pax, { v: String(i.originVersionNo ?? '') }) : L.origin.company}{i.customized && ` · ${L.customized}`}</p>
                  {i.customized && <p className="mt-1 text-2xs text-warning" data-customized-note>{L.customizedValidity}</p>}
                  {(i.recalls ?? []).map((g) => <RecallReview key={g.versionNo} itemKey={i.key} g={g} />)}
                </div>
                {st && <Badge tone={UPDATE_TONE[st]}>{fill(L.update[st], { v: String(i.update?.latest ?? '') })}</Badge>}
                {i.engineKey && OPEN[i.category] && <Button size="sm" variant="ghost" onClick={() => OPEN[i.category]!(i.engineKey!)}>{L.open}</Button>}
                {canManage && (st === 'update-available' || st === 'update-available-customized') && i.update?.latest && <>
                  <Button size="sm" variant="primary" onClick={() => setDeciding({ key: i.key, title, latest: i.update!.latest!, customized: i.customized, take: true })}>{fill(L.take, { v: String(i.update.latest) })}</Button>
                  <Button size="sm" variant="secondary" onClick={() => setDeciding({ key: i.key, title, latest: i.update!.latest!, customized: i.customized, take: false })}>{L.keep}</Button>
                </>}
              </li>
            );
          })}
        </ul>
        {deciding && (
          <FormDialog open onOpenChange={(o) => { if (!o) setDeciding(null); }} canSubmit={!deciding.take || takeOk} title={deciding.take ? fill(L.takeTitle, { v: String(deciding.latest) }) : L.keep} submitLabel={deciding.take ? fill(L.take, { v: String(deciding.latest) }) : L.keep}
            onSubmit={async () => {
              await api('POST', `/library/mine/${deciding.key}/update`, { body: { decision: deciding.take ? 'take-new' : 'keep-mine', versionNo: deciding.latest } });
              invalidate('library'); invalidate('quality');
              toast(deciding.take ? L.taken : L.kept, 'success');
            }}>
            <p className="text-sm">{deciding.take ? L.takeHelp : L.keepHelp}</p>
            {deciding.take && deciding.customized && <Alert tone="warning">{L.takeCustomized}</Alert>}
            {deciding.take && <UpdatePreview itemKey={deciding.key} version={deciding.latest} onReady={setTakeOk} />}
          </FormDialog>
        )}
      </Panel>
    )}</Loaded>
  );
}

/* For the engines' empty states: "start from the library" (ADR-054 T-12) */
export function FromLibraryButton({ category, variant = 'secondary' }: { category: string; variant?: 'primary' | 'secondary' }) {
  const { t } = useT();
  return <Button size="sm" variant={variant} onClick={() => navigate('/library', { category })}><Search className="size-3.5" />{t.library.fromLibrary}</Button>;
}

/* the fields of a ready-made form, as the form shows them: sections as headings, the rest in order with their kind */
function FormFields({ fields }: { fields: FormField[] }) {
  const { t, lang } = useT();
  const L = t.library;
  const label = (f: FormField) => f.label?.[lang] || f.label?.en || f.label?.fa || f.key;
  const shown = fields.filter((f) => f.type !== 'section');
  return (
    <section className="rounded-xl border border-line" data-library-form-fields>
      <h3 className="border-b border-line bg-surface-2 px-3 py-2 text-sm font-semibold">{fill(L.fields, { n: String(shown.length) })}</h3>
      <ol className="divide-y divide-line">
        {fields.map((f) => f.type === 'section'
          ? <li key={f.key} className="bg-surface-2/50 px-3 py-1.5 text-xs font-semibold text-fg-2">{label(f)}</li>
          : <li key={f.key} className="flex items-center justify-between gap-3 px-3 py-1.5 text-sm"><span>{label(f)}</span><span className="shrink-0 text-2xs text-fg-2">{(t.builder.types as Record<string, string>)[f.type] ?? f.type}{f.required ? ` · ${L.required}` : ''}</span></li>)}
      </ol>
    </section>
  );
}

/* the stages of a ready-made procedure in their order (start, end and the parallel joints are not stages of work) */
function ProcedureStages({ nodes }: { nodes: { id: string; kind: string; name: Partial<L3> }[] }) {
  const { t, lang } = useT();
  const L = t.library;
  const stages = nodes.filter((n) => !['start', 'end', 'parallel', 'join'].includes(n.kind));
  return (
    <section className="rounded-xl border border-line" data-library-procedure-stages>
      <h3 className="border-b border-line bg-surface-2 px-3 py-2 text-sm font-semibold">{fill(L.stages, { n: String(stages.length) })}</h3>
      <ol className="divide-y divide-line">{stages.map((n, i) => <li key={n.id} className="flex gap-2 px-3 py-1.5 text-sm"><span className="num w-5 shrink-0 text-fg-3">{i + 1}</span><span>{n.name[lang] || n.name.en || n.id}</span></li>)}</ol>
    </section>
  );
}

/* C-3b: what taking the newer PAX version would change, and the roles it needs that the company lacks (read only) */
interface Preview3b { diff: Record<'added' | 'removed' | 'changed', { id: string; label: string | Partial<L3> }[]>; missingRoles: string[]; can: { take: boolean } }
function UpdatePreview({ itemKey, version, onReady }: { itemKey: string; version: number; onReady: (ok: boolean) => void }) {
  const { t, lang } = useT();
  const L = t.library;
  const r = useResource((signal) => api<Preview3b>('GET', `/library/mine/${itemKey}/preview?version=${version}`, { signal }), [itemKey, version]);
  const label = (x: string | Partial<L3>) => (typeof x === 'string' ? x : x[lang] || x.en || x.fa || '');
  useEffect(() => { onReady(!!r.data?.can.take); }, [r.data, onReady]);
  return (
    <Loaded r={r}>{(p) => {
      const none = !p.diff.added.length && !p.diff.removed.length && !p.diff.changed.length;
      return (
        <div className="flex flex-col gap-2" data-library-update-preview>
          {p.missingRoles.length > 0 && <div data-missing-roles><Alert tone="danger">{fill(L.missingRoles, { r: p.missingRoles.join('، ') })}</Alert></div>}
          {none ? <p className="text-xs text-fg-2">{L.noChange}</p> : (['added', 'changed', 'removed'] as const).filter((k) => p.diff[k].length).map((k) => (
            <section key={k} className="rounded-lg border border-line" data-diff={k}>
              <h4 className="border-b border-line bg-surface-2 px-3 py-1.5 text-xs font-semibold">{L.diff[k]} · {p.diff[k].length}</h4>
              <ul className="max-h-40 divide-y divide-line overflow-y-auto">{p.diff[k].map((x) => <li key={x.id} className="px-3 py-1 text-sm">{label(x.label)}</li>)}</ul>
            </section>
          ))}
        </div>
      );
    }}</Loaded>
  );
}
