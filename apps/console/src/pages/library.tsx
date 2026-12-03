/* Console: the global PAX library (ADR-054 T-7). Items and their versions, written by one person, reviewed by someone
   else, published by a third (an owner); specialist reviews recorded and never removed. The API checks every step
   (packages/domain checkLibraryStep); the buttons here only show what the signed-in person may try. */
import { useState } from 'react';
import { Library, Plus } from 'lucide-react';
import { Badge, Button, Panel, type Tone } from '@pax/ui';
import { LIBRARY_CATEGORIES } from '@pax/shared';
import { api, ApiError } from '@/lib/api';
import { invalidate, useResource } from '@/lib/data';
import { useT } from '@/lib/i18n';
import { navigate } from '@/lib/router';
import { useStaff } from '@/lib/session';
import { Alert, FormDialog, SelectField, TextArea, TextField, useToast } from '@/lib/ui';
import { Shell } from '@/shell';
import { Loaded, PageHeader } from './common';

type L3 = { fa: string; en: string; fr: string };
type State = 'draft' | 'in-review' | 'reviewed' | 'published' | 'superseded' | 'retired' | 'recalled';
type Validity = 'draft' | 'source-read' | 'tested' | 'specialist-confirmed' | 'confirmed-with-remarks' | 'rejected';
interface Ref { standard: string; edition?: string | null; clause?: string | null }
interface Meta { references: Ref[]; jurisdictions: string[]; industries: string[]; languages: ('fa' | 'en' | 'fr')[]; dependencies: { modules: string[]; items: { key: string; minVersion: number; maxVersion?: number | null }[] }; reviewDueOn?: string | null; validUntil?: string | null }
interface Version {
  versionNo: number; changeKind: 'major' | 'minor'; changeNote: L3 | null; payloadType: string; hash: string; meta: Meta; validity: Validity; state: State;
  author: string | null; authorLabel: string | null; reviewer: string | null; publisher: string | null; publishedAt: string | null; note: string | null; recallReason?: string | null; recalledAt?: string | null; payload: unknown;
  reviews: { reviewerName: string; qualification: string; organisation: string | null; jurisdiction: string; verdict: string; remarks: string | null; reviewedOn: string; nextReviewOn: string | null }[];
}
interface Item { id: string; key: string; category: string; module: string; title: L3; summary: L3 | null; tags: string[]; industries: string[]; countries: string[]; status: 'active' | 'retired'; currentVersionNo: number | null }

const STATE_TONE: Record<State, Tone> = { draft: 'neutral', 'in-review': 'info', reviewed: 'info', published: 'success', superseded: 'neutral', retired: 'neutral', recalled: 'danger' };
const VALIDITY_TONE: Record<Validity, Tone> = { draft: 'warning', 'source-read': 'info', tested: 'info', 'specialist-confirmed': 'success', 'confirmed-with-remarks': 'success', rejected: 'danger' };
const csv = (s: string) => s.split(',').map((x) => x.trim()).filter(Boolean);
const TH = '[&>th]:px-3 [&>th]:py-1.5 [&>th]:text-start [&>th]:font-medium';

export function LibraryPage() {
  const { t, lang } = useT();
  const L = t.lib;
  const { can } = useStaff();
  const [creating, setCreating] = useState(false);
  const r = useResource((signal) => api<{ items: (Item & { latest: { versionNo: number; state: State; validity: Validity } | null })[] }>('GET', '/console/library', { signal }), [], ['library']);
  return (
    <Shell crumbs={[{ label: L.nav }]}>
      <PageHeader title={L.title} sub={L.sub} icon={<Library />}>{can('operator') && <Button variant="primary" onClick={() => setCreating(true)}><Plus className="size-4" />{L.newItem}</Button>}</PageHeader>
      <Loaded r={r}>{(d) => (
        <Panel flush>
          <div className="overflow-x-auto scroll-thin">
            <table className="w-full min-w-[820px] text-sm" data-library-table>
              <thead className="bg-surface-2 text-2xs text-fg-2"><tr className={TH}><th>{L.titleF}</th><th>{L.key}</th><th>{L.category}</th><th>{L.latest}</th><th>{L.validity}</th></tr></thead>
              <tbody className="divide-y divide-line">
                {d.items.map((i) => (
                  <tr key={i.key} className="cursor-pointer hover:bg-surface-2 [&>td]:px-3 [&>td]:py-2" onClick={() => navigate(`/library/${i.key}`)}>
                    <td><button type="button" className="text-start font-medium text-accent-text hover:underline" onClick={() => navigate(`/library/${i.key}`)}>{i.title[lang] || i.title.en}</button>{i.status === 'retired' && <Badge tone="neutral">{L.states.retired}</Badge>}</td>
                    <td className="text-xs" dir="ltr">{i.key}</td>
                    <td className="text-xs">{i.category}</td>
                    <td className="text-xs">{i.latest ? <>v{i.latest.versionNo} · <Badge tone={STATE_TONE[i.latest.state]}>{L.states[i.latest.state]}</Badge></> : L.none}</td>
                    <td className="text-xs">{i.latest && <Badge tone={VALIDITY_TONE[i.latest.validity]}>{L.validities[i.latest.validity]}</Badge>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      )}</Loaded>
      {creating && <NewItemDialog onClose={() => setCreating(false)} />}
    </Shell>
  );
}

function NewItemDialog({ onClose }: { onClose: () => void }) {
  const { t } = useT();
  const L = t.lib;
  const [f, setF] = useState({ key: '', category: 'checklist', en: '', fr: '', fa: '', tags: '', industries: '', countries: 'INTL' });
  const set = (k: keyof typeof f) => (v: string) => setF((x) => ({ ...x, [k]: v }));
  return (
    <FormDialog open onOpenChange={(o) => { if (!o) onClose(); }} title={L.newItem} submitLabel={L.newItem} canSubmit={/^[a-z][a-z0-9-]*(\.[a-z0-9-]+)+$/.test(f.key) && !!(f.en || f.fa || f.fr)}
      onSubmit={async () => {
        await api('POST', '/console/library', { body: { key: f.key, category: f.category, title: { en: f.en, fr: f.fr, fa: f.fa }, summary: null, tags: csv(f.tags), industries: csv(f.industries), countries: csv(f.countries) } });
        invalidate('library'); navigate(`/library/${f.key}`);
      }}>
      <TextField label={L.key} value={f.key} onChange={set('key')} dir="ltr" placeholder="checklist.example-name" />
      <SelectField label={L.category} value={f.category} onChange={set('category')} options={LIBRARY_CATEGORIES.map((c) => ({ value: c.key, label: `${c.key}${c.status === 'planned' ? ' (planned)' : ''}` }))} />
      <TextField label={`${L.titleF} (EN)`} value={f.en} onChange={set('en')} dir="ltr" />
      <TextField label={`${L.titleF} (FR)`} value={f.fr} onChange={set('fr')} dir="ltr" />
      <TextField label={`${L.titleF} (FA)`} value={f.fa} onChange={set('fa')} dir="rtl" />
      <TextField label={L.tags} value={f.tags} onChange={set('tags')} dir="ltr" optional />
      <TextField label={L.industries} value={f.industries} onChange={set('industries')} dir="ltr" optional />
      <TextField label={L.countries} value={f.countries} onChange={set('countries')} dir="ltr" />
    </FormDialog>
  );
}

export function LibraryItemPage({ itemKey }: { itemKey: string }) {
  const { t, lang } = useT();
  const L = t.lib;
  const toast = useToast();
  const { staff, can } = useStaff();
  const [drafting, setDrafting] = useState<Version | null | 'new'>(null);
  const [reviewing, setReviewing] = useState<number | null>(null);
  const [returning, setReturning] = useState<number | null>(null);
  const [recalling, setRecalling] = useState<number | null>(null);
  const r = useResource((signal) => api<Item & { versions: Version[] }>('GET', `/console/library/${itemKey}`, { signal }), [itemKey], ['library']);
  const step = async (no: number, s: string, note?: string) => {
    try { await api('POST', `/console/library/${itemKey}/versions/${no}/step`, { body: { step: s, note: note ?? null } }); invalidate('library'); toast(L.states[s === 'submit' ? 'in-review' : s === 'accept-review' ? 'reviewed' : s === 'return' ? 'draft' : s === 'publish' ? 'published' : 'retired'], 'success'); }
    catch (e) { toast(e instanceof ApiError ? e.message : String(e), 'danger'); }
  };
  return (
    <Shell crumbs={[{ label: L.nav, path: '/library' }, { label: itemKey }]}>
      <Loaded r={r}>{(d) => {
        const open = d.versions.find((v) => ['draft', 'in-review', 'reviewed'].includes(v.state));
        const cat = LIBRARY_CATEGORIES.find((c) => c.key === d.category);
        return (
          <>
            <PageHeader title={d.title[lang] || d.title.en} sub={<span dir="ltr">{d.key} · {d.category} → {d.module}</span>} icon={<Library />}>
              {can('operator') && d.status === 'active' && (!open || (open.state === 'draft' && open.author === staff.id)) && cat?.status === 'available'
                && <Button variant="primary" onClick={() => setDrafting(open ?? 'new')}>{open ? L.editDraft : L.draft}</Button>}
            </PageHeader>
            {cat?.status === 'planned' && <div className="mb-4"><Alert tone="info">{L.planned}</Alert></div>}
            <div className="mb-4"><Alert tone="info">{L.threePeople}</Alert></div>
            <div className="flex flex-col gap-3" data-library-versions>
              {d.versions.map((v) => (
                <Panel key={v.versionNo} title={`v${v.versionNo} · ${v.changeKind === 'major' ? L.major : L.minor}`}
                  actions={<div className="flex flex-wrap gap-1.5"><Badge tone={STATE_TONE[v.state]}>{L.states[v.state]}</Badge><Badge tone={VALIDITY_TONE[v.validity]}>{L.validities[v.validity]}</Badge></div>}>
                  <div className="flex flex-col gap-2 text-sm">
                    {v.changeNote && <p>{v.changeNote[lang] || v.changeNote.en}</p>}
                    <p className="text-xs text-fg-2">{L.author}: {v.authorLabel === 'system-import' ? L.systemImport : v.author === staff.id ? staff.displayName : v.author}{v.reviewer && ` · ${L.reviewer}: ${v.reviewer === staff.id ? staff.displayName : v.reviewer}`}{v.publisher && ` · ${L.publisher}: ${v.publisher === staff.id ? staff.displayName : v.publisher}`}</p>
                    {v.meta.references.length > 0 && <p className="text-xs" dir="ltr">{v.meta.references.map((x) => [x.standard, x.edition, x.clause && `§${x.clause}`].filter(Boolean).join(' ')).join(' · ')}</p>}
                    <p className="text-2xs text-fg-3" dir="ltr">{L.hash}: {v.hash.slice(0, 16)}…</p>
                    {v.note && <Alert tone="info">{L.note}: {v.note}</Alert>}
                    {v.state === 'recalled' && <div data-recall-reason><Alert tone="danger">{L.recallReason}: {v.recallReason}</Alert></div>}
                    <details><summary className="cursor-pointer text-xs text-fg-2">{L.payload}</summary><pre dir="ltr" className="mt-1 max-h-64 overflow-auto rounded-lg bg-surface-2 p-2 text-2xs">{JSON.stringify(v.payload, null, 2)}</pre></details>
                    <div>
                      <p className="text-xs font-semibold">{L.reviews}</p>
                      {v.reviews.length === 0 ? <p className="text-xs text-fg-2">{L.noReviews}</p> : (
                        <ul className="text-xs">{v.reviews.map((x, i) => <li key={i}>{x.reviewedOn} · {x.reviewerName} ({x.qualification}) · {x.jurisdiction} · {(L.verdicts as Record<string, string>)[x.verdict]}{x.remarks && ` — ${x.remarks}`}</li>)}</ul>
                      )}
                    </div>
                    <div className="flex flex-wrap justify-end gap-2">
                      {v.state === 'draft' && v.author === staff.id && <Button size="sm" variant="primary" onClick={() => step(v.versionNo, 'submit')}>{L.steps.submit}</Button>}
                      {v.state === 'in-review' && can('operator') && v.author !== staff.id && <>
                        <Button size="sm" variant="primary" onClick={() => step(v.versionNo, 'accept-review')}>{L.steps['accept-review']}</Button>
                        <Button size="sm" variant="secondary" onClick={() => setReturning(v.versionNo)}>{L.steps.return}</Button></>}
                      {v.state === 'reviewed' && can('owner') && v.author !== staff.id && v.reviewer !== staff.id && <Button size="sm" variant="primary" onClick={() => step(v.versionNo, 'publish')}>{L.steps.publish}</Button>}
                      {v.state === 'reviewed' && can('operator') && <Button size="sm" variant="secondary" onClick={() => setReturning(v.versionNo)}>{L.steps.return}</Button>}
                      {['reviewed', 'published', 'superseded'].includes(v.state) && can('operator') && <Button size="sm" variant="secondary" onClick={() => setReviewing(v.versionNo)}>{L.review}</Button>}
                      {v.state === 'published' && can('owner') && d.status === 'active' && <Button size="sm" variant="ghost" onClick={() => step(v.versionNo, 'retire')}>{L.steps.retire}</Button>}
                      {['published', 'superseded', 'retired'].includes(v.state) && can('owner') && <Button size="sm" variant="danger" data-recall onClick={() => setRecalling(v.versionNo)}>{L.recall}</Button>}
                    </div>
                  </div>
                </Panel>
              ))}
            </div>
            {drafting && <DraftDialog itemKey={itemKey} category={d.category} base={drafting === 'new' ? d.versions[0] ?? null : drafting} onClose={() => setDrafting(null)} />}
            {reviewing !== null && <ReviewDialog itemKey={itemKey} versionNo={reviewing} onClose={() => setReviewing(null)} />}
            {returning !== null && <ReturnDialog onClose={() => setReturning(null)} onSubmit={(note) => step(returning, 'return', note)} />}
            {recalling !== null && <RecallDialog itemKey={itemKey} versionNo={recalling} onClose={() => setRecalling(null)} />}
          </>
        );
      }}</Loaded>
    </Shell>
  );
}

/* the empty content of a first version, by category (the contract of its payload) */
const EMPTY_PAYLOAD: Record<string, unknown> = { checklist: { sections: [] }, form: { templateKey: '', definition: { schemaVersion: 1, fields: [] } } };

function DraftDialog({ itemKey, category, base, onClose }: { itemKey: string; category: string; base: Version | null; onClose: () => void }) {
  const { t } = useT();
  const L = t.lib;
  const toast = useToast();
  const [kind, setKind] = useState<'major' | 'minor'>(base ? 'minor' : 'major');
  const [note, setNote] = useState(base?.state === 'draft' ? base.changeNote?.en ?? '' : '');
  const [payload, setPayload] = useState(JSON.stringify(base ? base.payload : EMPTY_PAYLOAD[category] ?? {}, null, 2));
  const [refs, setRefs] = useState((base?.meta.references ?? []).map((x) => [x.standard, x.edition ?? '', x.clause ?? ''].join(' | ')).join('\n'));
  const [juris, setJuris] = useState((base?.meta.jurisdictions ?? ['INTL']).join(', '));
  const [inds, setInds] = useState((base?.meta.industries ?? []).join(', '));
  const [issues, setIssues] = useState<{ path: string; message: string }[]>([]);
  return (
    <FormDialog open wide onOpenChange={(o) => { if (!o) onClose(); }} title={base?.state === 'draft' ? L.editDraft : L.draft} submitLabel={t.common.save} canSubmit={note.trim().length > 0}
      onSubmit={async () => {
        let parsed: unknown;
        try { parsed = JSON.parse(payload); } catch { setIssues([{ path: 'payload', message: 'JSON' }]); throw new Error('JSON'); }
        const references = refs.split('\n').map((l) => l.split('|').map((s) => s.trim())).filter((p) => p[0]).map(([standard, edition, clause]) => ({ standard: standard!, edition: edition || null, clause: clause || null }));
        const meta: Meta = { references, jurisdictions: csv(juris), industries: csv(inds), languages: base?.meta.languages ?? ['en', 'fr', 'fa'], dependencies: base?.meta.dependencies ?? { modules: [], items: [] }, reviewDueOn: base?.meta.reviewDueOn ?? null, validUntil: base?.meta.validUntil ?? null };
        const res = await api<{ versionNo: number; issues: { path: string; message: string }[] }>('PUT', `/console/library/${itemKey}/draft`, { body: { changeKind: kind, changeNote: { en: note, fr: '', fa: '' }, payload: parsed, meta } });
        invalidate('library');
        setIssues(res.issues);
        toast(L.saved, 'success');
        if (res.issues.length) throw new Error(L.issues);
      }}>
      <SelectField label={L.changeKind} value={kind} onChange={(v) => setKind(v as 'major' | 'minor')} options={[{ value: 'major', label: L.major }, { value: 'minor', label: L.minor }]} />
      <TextField label={L.changeNote} value={note} onChange={setNote} dir="ltr" maxLength={1000} />
      <TextArea label={L.payload} value={payload} onChange={setPayload} rows={12} maxLength={200000} />
      <TextArea label={L.references} value={refs} onChange={setRefs} rows={3} optional />
      <TextField label={L.jurisdictions} value={juris} onChange={setJuris} dir="ltr" />
      <TextField label={L.industries} value={inds} onChange={setInds} dir="ltr" optional />
      {issues.length > 0 && <Alert>{L.issues}<ul dir="ltr" className="mt-1 list-disc ps-5 text-xs">{issues.map((i, n) => <li key={n}>{i.path}: {i.message}</li>)}</ul></Alert>}
    </FormDialog>
  );
}

function ReviewDialog({ itemKey, versionNo, onClose }: { itemKey: string; versionNo: number; onClose: () => void }) {
  const { t } = useT();
  const L = t.lib;
  const [f, setF] = useState({ reviewerName: '', qualification: '', organisation: '', jurisdiction: 'INTL', verdict: 'confirmed', remarks: '', reviewedOn: new Date().toISOString().slice(0, 10), nextReviewOn: '' });
  const set = (k: keyof typeof f) => (v: string) => setF((x) => ({ ...x, [k]: v }));
  return (
    <FormDialog open onOpenChange={(o) => { if (!o) onClose(); }} title={`${L.review} · v${versionNo}`} submitLabel={L.review} canSubmit={f.reviewerName.trim().length >= 3 && f.qualification.trim().length >= 3}
      onSubmit={async () => {
        await api('POST', `/console/library/${itemKey}/reviews`, { body: { versionNo, reviewerName: f.reviewerName, qualification: f.qualification, organisation: f.organisation || null, jurisdiction: f.jurisdiction, verdict: f.verdict, remarks: f.remarks || null, reviewedOn: f.reviewedOn, nextReviewOn: f.nextReviewOn || null } });
        invalidate('library');
      }}>
      <TextField label={L.reviewerName} value={f.reviewerName} onChange={set('reviewerName')} />
      <TextField label={L.qualification} value={f.qualification} onChange={set('qualification')} />
      <TextField label={L.organisation} value={f.organisation} onChange={set('organisation')} optional />
      <TextField label={L.jurisdiction} value={f.jurisdiction} onChange={set('jurisdiction')} dir="ltr" />
      <SelectField label={L.verdict} value={f.verdict} onChange={set('verdict')} options={Object.entries(L.verdicts).map(([value, label]) => ({ value, label }))} />
      <TextArea label={L.remarks} value={f.remarks} onChange={set('remarks')} optional rows={3} />
      <TextField label={L.reviewedOn} value={f.reviewedOn} onChange={set('reviewedOn')} type="date" />
      <TextField label={L.nextReview} value={f.nextReviewOn} onChange={set('nextReviewOn')} type="date" optional />
    </FormDialog>
  );
}

function ReturnDialog({ onClose, onSubmit }: { onClose: () => void; onSubmit: (note: string) => Promise<void> }) {
  const { t } = useT();
  const L = t.lib;
  const [note, setNote] = useState('');
  return (
    <FormDialog open onOpenChange={(o) => { if (!o) onClose(); }} title={L.steps.return} submitLabel={L.steps.return} canSubmit={note.trim().length >= 3} onSubmit={() => onSubmit(note.trim())}>
      <TextArea label={L.returnReason} value={note} onChange={setNote} rows={3} />
    </FormDialog>
  );
}

/* AUD-LIB-004: an owner recalls an adopted version that proved wrong; companies that adopted it are told why */
function RecallDialog({ itemKey, versionNo, onClose }: { itemKey: string; versionNo: number; onClose: () => void }) {
  const { t } = useT();
  const L = t.lib;
  const toast = useToast();
  const [reason, setReason] = useState('');
  return (
    <FormDialog open onOpenChange={(o) => { if (!o) onClose(); }} title={`${L.recall} · v${versionNo}`} submitLabel={L.recall} canSubmit={reason.trim().length >= 10}
      onSubmit={async () => {
        await api('POST', `/console/library/${itemKey}/versions/${versionNo}/recall`, { body: { reason: reason.trim() } });
        invalidate('library'); toast(L.states.recalled, 'success'); onClose();
      }}>
      <Alert tone="danger">{L.recallWarn}</Alert>
      <TextArea label={L.recallReason} value={reason} onChange={setReason} rows={3} />
    </FormDialog>
  );
}
