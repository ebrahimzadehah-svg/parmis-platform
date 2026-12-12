/* Technical queries (RFI / TQ), E-2b (ADR-089; docs/modules/ENGINEERING_DESIGN.md section 10). The register of a project's
   queries (to the client, from a vendor or subcontractor, internal from site), whose turn it is and what is overdue; one
   query with its references at their revision, the answer, the impacts and the steps; its A4 letter; and, for the
   client's reviewer in PAX, the queries sent to them with their answer. The rules are the server's (@pax/domain
   engineering-query). */
import { useState } from 'react';
import { AlertTriangle, CheckCheck, HelpCircle, Pencil, Plus, Printer, RotateCcw, Send, X } from 'lucide-react';
import { Badge, Button, CaseHero, cn, EmptyState, KpiTile, Panel, Segmented, type Tone } from '@pax/ui';
import { api } from '@/lib/api';
import { invalidate, useResource } from '@/lib/data';
import type { FileMeta } from '@/lib/files';
import { fill, useT } from '@/lib/i18n';
import { navigate } from '@/lib/router';
import { RowLink } from '@/lib/row-link';
import { PrintDocument, PrintSection, PrintSignatures } from '@/lib/print';
import { useEngineeringNav } from '@/lib/engineering-nav';
import { Alert, FormDialog, SelectField, TextField, useToast } from '@/lib/ui';
import { Shell } from '@/shell/shell';
import { FileChips, FilesInput } from '../forms/files';
import { Loaded } from '../common';
import { engError, type Settings } from './engineering';

type Dir = 'outgoing' | 'incoming' | 'internal';
type QState = 'draft' | 'open' | 'answered' | 'closed' | 'void';
type Impact = 'none' | 'tbd' | 'yes';
type Ball = 'us' | 'them' | 'none';
export interface Query {
  id: string; number: string | null; direction: Dir; party: string | null; packageId: string | null; theirRef: string | null; via: string | null; subject: string; question: string; proposal: string | null;
  discipline: string; priority: 'normal' | 'urgent'; location: string | null; refs: { documentId: string; revisionId: string | null }[]; requiredBy: string | null; raisedOn: string | null; dueOn: string | null;
  costImpact: Impact; costNote: string | null; scheduleImpact: Impact; scheduleDays: number | null; revisionNeeded: boolean; responsible: string | null; state: QState; ball: Ball; overdue: boolean;
  answer: string | null; answerRef: string | null; answeredOn: string | null; answeredBy: string | null; closedOn: string | null; closedBy: string | null; voidReason: string | null; changeProposedOn: string | null;
  raisedBy: string; history: { at: string; by: string; step: string; note: string | null }[]; version: number;
}
interface RefView { documentId: string; number: string; title: string; revisionId: string | null; code: string | null; currentCode: string | null; stale: boolean }
const STATE_TONE: Record<QState, Tone> = { draft: 'neutral', open: 'info', answered: 'warning', closed: 'success', void: 'neutral' };
const todayIso = () => new Date().toISOString().slice(0, 10);

/* ---------------------------------------------------------------- the register */
export function QueriesView({ projectId }: { projectId: string }) {
  const { t, fmt } = useT();
  const Q = t.eng.q;
  const r = useResource((signal) => api<{ items: Query[]; stats: { open: number; onUs: number; onThem: number; overdue: number; answerDays: number | null }; names: Record<string, string | null>; can: { raise: boolean; raiseOutside: boolean }; settings: Settings }>('GET', `/engineering/projects/${projectId}/queries`, { signal }), [projectId], ['engineering']);
  const [filter, setFilter] = useState<'open' | 'us' | 'them' | 'overdue' | 'all'>('open');
  const [creating, setCreating] = useState(false);
  return (
    <Loaded r={r}>{(d) => {
      const list = d.items.filter((x) => filter === 'all' ? true : filter === 'open' ? x.state === 'open' || x.state === 'answered' || x.state === 'draft' : filter === 'us' ? x.ball === 'us' : filter === 'them' ? x.ball === 'them' : x.overdue);
      return (
        <div className="grid gap-4" data-queries>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
            <KpiTile label={Q.k.open} value={<span data-figure="q-open">{fmt.num(d.stats.open)}</span>} />
            <KpiTile label={Q.k.onUs} value={<span data-figure="q-us">{fmt.num(d.stats.onUs)}</span>} onClick={() => setFilter('us')} />
            <KpiTile label={Q.k.onThem} value={<span data-figure="q-them">{fmt.num(d.stats.onThem)}</span>} onClick={() => setFilter('them')} />
            <KpiTile label={Q.k.overdue} value={<span data-figure="q-overdue">{fmt.num(d.stats.overdue)}</span>} tone={d.stats.overdue ? 'danger' : undefined} onClick={() => setFilter('overdue')} />
            <KpiTile label={Q.k.answerDays} value={d.stats.answerDays === null ? '—' : fmt.num(d.stats.answerDays)} sub={Q.k.answerDaysSub} />
          </div>
          <Panel flush title={Q.title} meta={fmt.num(list.length)} actions={<div className="flex flex-wrap items-center gap-2">
            <Segmented ariaLabel={Q.title} value={filter} onChange={setFilter} options={(['open', 'us', 'them', 'overdue', 'all'] as const).map((value) => ({ value, label: Q.filters[value] }))} />
            {d.can.raise && <Button size="sm" variant="primary" onClick={() => setCreating(true)} data-new-query><Plus className="size-3.5" />{Q.new}</Button>}
          </div>}>
            {list.length === 0 ? <EmptyState title={Q.none} /> : (
              <div className="overflow-x-auto scroll-thin"><table className="w-full min-w-[900px] text-sm" data-query-list>
                <thead className="bg-surface-2 text-2xs text-fg-2"><tr className="[&>th]:px-3 [&>th]:py-1.5 [&>th]:text-start [&>th]:font-medium">
                  <th>{Q.cols.number}</th><th>{Q.cols.subject}</th><th>{Q.cols.direction}</th><th>{Q.cols.party}</th><th>{Q.cols.due}</th><th>{Q.cols.ball}</th><th>{Q.cols.state}</th>
                </tr></thead>
                <tbody className="divide-y divide-line">{list.map((x) => (
                  <tr key={x.id} className="cursor-pointer hover:bg-surface-2/60 [&>td]:px-3 [&>td]:py-1.5" onClick={() => navigate(`/eng/q/${x.id}`)} data-query={x.number ?? `draft:${x.subject}`}>
                    <td className="num whitespace-nowrap text-xs"><RowLink to={`/eng/q/${x.id}`}><bdi dir="ltr">{x.number ?? Q.draftNo}</bdi></RowLink></td>
                    <td>{x.priority === 'urgent' && <span className="me-1"><Badge tone="danger">{Q.urgent}</Badge></span>}{x.subject}<div className="text-2xs text-fg-3">{x.discipline}{(x.costImpact === 'yes' || x.scheduleImpact === 'yes') && <> · {Q.hasImpact}</>}</div></td>
                    <td className="text-xs">{Q.directions[x.direction]}</td>
                    <td className="text-xs text-fg-2">{x.direction === 'internal' ? d.names[x.raisedBy] ?? '' : x.party ?? '—'}</td>
                    <td className={cn('num text-xs', x.overdue && 'font-medium text-danger')}>{x.dueOn ? fmt.date(x.dueOn) : '—'}{x.overdue && <span className="ms-1" data-overdue><Badge tone="danger">{Q.overdue}</Badge></span>}</td>
                    <td className="text-xs" data-ball={x.ball}>{x.ball === 'none' ? '—' : Q.ball[x.ball]}</td>
                    <td><Badge tone={STATE_TONE[x.state]}>{Q.states[x.state]}</Badge></td>
                  </tr>))}</tbody>
              </table></div>
            )}
          </Panel>
          {creating && <QueryDialog projectId={projectId} settings={d.settings} outside={d.can.raiseOutside} onClose={() => setCreating(false)} />}
        </div>
      );
    }}</Loaded>
  );
}

/* ---------------------------------------------------------------- raising or editing a query */
function QueryDialog({ projectId, settings, outside, q, onClose }: { projectId: string; settings: Settings; outside: boolean; q?: Query; onClose: () => void }) {
  const { t } = useT();
  const E = t.eng; const Q = E.q;
  const toast = useToast();
  const reg = useResource((signal) => api<{ items: { id: string; number: string; title: string; status: string }[] }>('GET', `/engineering/projects/${projectId}/documents`, { signal }), [projectId], ['engineering']);
  const pk = useResource((signal) => api<{ items: { id: string; number: string; supplier: string }[] }>('GET', `/engineering/projects/${projectId}/packages`, { signal, quiet: true }).catch(() => ({ items: [] })), [projectId], ['engineering']);
  const [dir, setDir] = useState<Dir>(q?.direction ?? (outside ? 'outgoing' : 'internal'));
  const [party, setParty] = useState(q?.party ?? ''); const [packageId, setPackageId] = useState(q?.packageId ?? ''); const [via, setVia] = useState(q?.via ?? 'email'); const [theirRef, setTheirRef] = useState(q?.theirRef ?? '');
  const [subject, setSubject] = useState(q?.subject ?? ''); const [question, setQuestion] = useState(q?.question ?? ''); const [proposal, setProposal] = useState(q?.proposal ?? '');
  const [discipline, setDiscipline] = useState(q?.discipline ?? 'ST'); const [priority, setPriority] = useState(q?.priority ?? 'normal'); const [location, setLocation] = useState(q?.location ?? ''); const [requiredBy, setRequiredBy] = useState(q?.requiredBy ?? '');
  const [refs, setRefs] = useState<string[]>(q?.refs.map((r) => r.documentId) ?? []); const [pick, setPick] = useState('');
  const [cost, setCost] = useState<Impact>(q?.costImpact ?? 'none'); const [costNote, setCostNote] = useState(q?.costNote ?? ''); const [sched, setSched] = useState<Impact>(q?.scheduleImpact ?? 'none'); const [days, setDays] = useState(q?.scheduleDays ? String(q.scheduleDays) : '');
  const [files, setFiles] = useState<string[]>([]); const [meta, setMeta] = useState<Record<string, FileMeta>>({});
  const [err, setErr] = useState<string | null>(null);
  const asked = q?.state === 'open';
  const docs = (reg.data?.items ?? []).filter((x) => x.status === 'active');
  const ok = subject.trim() && question.trim() && (dir === 'internal' || party.trim()) && (sched !== 'yes' || Number(days) > 0);
  const impacts = (['none', 'tbd', 'yes'] as const).map((value) => ({ value, label: Q.impacts[value] }));
  return (
    <FormDialog open onOpenChange={(o) => !o && onClose()} title={q ? Q.edit : Q.new} description={!q ? Q.dirHelp[dir] : undefined} submitLabel={q ? t.common.save : dir === 'outgoing' ? Q.saveDraft : Q.raise} canSubmit={!!ok} wide
      onSubmit={async () => {
        setErr(null);
        const body = { direction: dir, party: dir === 'internal' ? null : party.trim(), packageId: dir === 'incoming' && packageId ? packageId : null, senderKind: dir === 'incoming' && packageId ? 'vendor' : null, via: dir === 'outgoing' ? via : null, theirRef: theirRef.trim() || null,
          subject: subject.trim(), question: question.trim(), proposal: proposal.trim() || null, discipline, priority, location: location.trim() || null, refs: refs.map((documentId) => ({ documentId, revisionId: q?.refs.find((r) => r.documentId === documentId)?.revisionId ?? null })),
          requiredBy: requiredBy || null, costImpact: cost, costNote: costNote.trim() || null, scheduleImpact: sched, scheduleDays: sched === 'yes' ? Number(days) : null, ...(asked ? {} : { fileIds: files }) };
        try {
          if (q) await api('PUT', `/engineering/queries/${q.id}`, { body: { ...body, expectedVersion: q.version } });
          else { const x = await api<{ id: string; number: string | null }>('POST', `/engineering/projects/${projectId}/queries`, { body }); toast(x.number ? fill(Q.raised, { n: x.number }) : Q.drafted); navigate(`/eng/q/${x.id}`); }
          invalidate('engineering'); onClose();
        } catch (e) { setErr(engError(t, e)); throw e; }
      }}>
      {err && <Alert>{err}</Alert>}
      <div className="grid gap-3 sm:grid-cols-2">
        <SelectField label={Q.direction} value={dir} onChange={(v) => setDir(v as Dir)} options={(['outgoing', 'incoming', 'internal'] as const).filter((x) => !q ? outside || x === 'internal' : x === q.direction).map((value) => ({ value, label: Q.directions[value] }))} />
        {dir !== 'internal' && <TextField label={dir === 'outgoing' ? Q.toParty : Q.fromParty} value={party} onChange={setParty} maxLength={200} />}
        {dir === 'incoming' && <SelectField label={E.v.package} value={packageId} onChange={(v) => { setPackageId(v); const p = pk.data?.items.find((x) => x.id === v); if (p && !party.trim()) setParty(p.supplier); }} options={[{ value: '', label: Q.noPackage }, ...(pk.data?.items ?? []).map((p) => ({ value: p.id, label: `${p.number} — ${p.supplier}` }))]} />}
        {dir === 'outgoing' && !asked && <SelectField label={E.via} value={via} onChange={setVia} options={Object.entries(E.vias).filter(([value]) => value !== 'pax' || settings.externalReview).map(([value, label]) => ({ value, label }))} />}
        {dir !== 'internal' && <TextField label={dir === 'outgoing' ? Q.ourRef : Q.theirRef} value={theirRef} onChange={setTheirRef} dir="ltr" optional maxLength={80} />}
      </div>
      <TextField label={Q.subject} value={subject} onChange={setSubject} maxLength={300} />
      <label className="grid gap-1 text-sm"><span className="text-xs font-medium text-fg-2">{Q.question}</span>
        <textarea className="min-h-24 rounded-lg border border-line-input bg-surface px-3 py-2 text-sm disabled:opacity-60" value={question} onChange={(e) => setQuestion(e.target.value)} maxLength={4000} disabled={asked} data-q-question /></label>
      <label className="grid gap-1 text-sm"><span className="text-xs font-medium text-fg-2">{Q.proposal} <span className="text-fg-3">({t.common.optional})</span></span>
        <textarea className="min-h-16 rounded-lg border border-line-input bg-surface px-3 py-2 text-sm disabled:opacity-60" value={proposal} onChange={(e) => setProposal(e.target.value)} maxLength={4000} disabled={asked} /></label>
      <div className="grid gap-3 sm:grid-cols-4">
        <TextField label={E.discipline} value={discipline} onChange={(v) => setDiscipline(v.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 10))} dir="ltr" />
        <SelectField label={Q.priority} value={priority} onChange={(v) => setPriority(v as 'normal' | 'urgent')} options={[{ value: 'normal', label: Q.normal }, { value: 'urgent', label: Q.urgent }]} />
        <TextField label={Q.requiredBy} type="date" value={requiredBy} onChange={setRequiredBy} dir="ltr" optional />
        <TextField label={Q.location} value={location} onChange={setLocation} optional maxLength={200} />
      </div>
      <fieldset className="grid gap-2" data-q-refs><legend className="mb-1 text-xs font-medium text-fg-2">{Q.refs}</legend>
        <div className="flex flex-wrap gap-1">{refs.map((id) => { const x = docs.find((y) => y.id === id); return <span key={id} className="inline-flex items-center gap-1 rounded-md border border-line px-2 py-0.5 text-xs"><bdi dir="ltr">{x?.number ?? id}</bdi>{!asked && <button type="button" aria-label={Q.removeRef} onClick={() => setRefs((r) => r.filter((y) => y !== id))}><X className="size-3" /></button>}</span>; })}</div>
        {!asked && <div className="flex gap-2"><div className="grow"><SelectField label={Q.addRef} value={pick} onChange={setPick} options={[{ value: '', label: '—' }, ...docs.filter((x) => !refs.includes(x.id)).map((x) => ({ value: x.id, label: `${x.number} — ${x.title}` }))]} /></div>
          <Button size="sm" variant="secondary" className="self-end" disabled={!pick} onClick={() => { setRefs((r) => [...r, pick]); setPick(''); }} data-add-ref><Plus className="size-3.5" />{Q.addRefBtn}</Button></div>}
      </fieldset>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="grid gap-2"><SelectField label={Q.costImpact} value={cost} onChange={(v) => setCost(v as Impact)} options={impacts} />{cost !== 'none' && <TextField label={Q.costNote} value={costNote} onChange={setCostNote} optional maxLength={200} />}</div>
        <div className="grid gap-2"><SelectField label={Q.scheduleImpact} value={sched} onChange={(v) => setSched(v as Impact)} options={impacts} />{sched === 'yes' && <TextField label={Q.scheduleDays} value={days} onChange={(v) => setDays(v.replace(/\D/g, '').slice(0, 4))} inputMode="numeric" dir="ltr" />}</div>
      </div>
      {!asked && <div><p className="mb-1 text-xs font-medium text-fg-2">{Q.files}</p><FilesInput value={files} onChange={setFiles} meta={meta} onMeta={(m) => setMeta((x) => ({ ...x, [m.id]: m }))} max={30} compact /></div>}
    </FormDialog>
  );
}

/* ---------------------------------------------------------------- one query */
interface Detail { project: { id: string; code: string; name: string; legalEntityId: string }; query: Omit<Query, 'refs'> & { refs: RefView[]; package: { id: string; number: string; supplier: string } | null }; files: FileMeta[]; answerFiles: FileMeta[]; names: Record<string, string | null>;
  can: { edit: boolean; send: boolean; answer: boolean; close: boolean; reopen: boolean; void: boolean; proposeChange: boolean } }
export function QueryPage({ id }: { id: string }) {
  const { t, fmt } = useT();
  const E = t.eng; const Q = E.q;
  const toast = useToast();
  const r = useResource((signal) => api<Detail>('GET', `/engineering/queries/${id}`, { signal }), [id], ['engineering']);
  const s = useResource((signal) => (r.data ? api<{ settings: Settings }>('GET', `/engineering/projects/${r.data.project.id}/settings`, { signal, quiet: true }) : Promise.resolve(null)), [r.data?.project.id ?? ''], ['engineering']);
  const moduleNav = useEngineeringNav(r.data?.project.id ?? null, 'queries');
  const [dialog, setDialog] = useState<'edit' | 'answer' | 'close' | 'reopen' | 'void' | null>(null);
  const [err, setErr] = useState<string | null>(null);
  return (
    <Shell crumbs={[{ label: t.moduleNames.engineering, path: '/eng' }, { label: Q.title, path: `/eng?project=${r.data?.project.id ?? ''}&view=queries` }, { label: r.data?.query.number ?? Q.draftNo }]} moduleNav={moduleNav}>
      <Loaded r={r}>{(d) => {
        const x = d.query;
        const step = async (body: Record<string, unknown>) => { setErr(null); try { await api('POST', `/engineering/queries/${x.id}/step`, { body: { ...body, expectedVersion: x.version } }); invalidate('engineering'); } catch (e) { setErr(engError(t, e)); throw e; } };
        return (
          <div className="grid gap-4" data-eng-query={x.number ?? 'draft'} data-state={x.state}>
            <CaseHero reference={<bdi dir="ltr">{x.number ?? Q.draftNo}</bdi>} kicker={`${Q.directions[x.direction]} · ${x.discipline}`} title={x.subject}
              chips={<span className="flex flex-wrap gap-1"><Badge tone={STATE_TONE[x.state]}>{Q.states[x.state]}</Badge>{x.ball !== 'none' && <span data-ball={x.ball}><Badge tone={x.ball === 'us' ? 'warning' : 'info'}>{fill(Q.ballX, { b: Q.ball[x.ball] })}</Badge></span>}
                {x.priority === 'urgent' && <Badge tone="danger">{Q.urgent}</Badge>}{x.overdue && <span data-overdue><Badge tone="danger">{Q.overdue}</Badge></span>}</span>}
              actions={<div className="flex flex-wrap gap-2 print:hidden">
                {d.can.send && <Button size="sm" variant="primary" onClick={() => void step({ step: 'send' }).then(() => toast(Q.sentToast))} data-q-send><Send className="size-3.5" />{x.direction === 'outgoing' ? Q.send : Q.raise}</Button>}
                {d.can.answer && <Button size="sm" variant="primary" onClick={() => setDialog('answer')} data-q-answer><CheckCheck className="size-3.5" />{x.direction === 'outgoing' ? Q.recordAnswer : Q.answerIt}</Button>}
                {d.can.close && <Button size="sm" variant="primary" onClick={() => setDialog('close')} data-q-close><CheckCheck className="size-3.5" />{Q.close}</Button>}
                {d.can.reopen && <Button size="sm" variant="secondary" onClick={() => setDialog('reopen')} data-q-reopen><RotateCcw className="size-3.5" />{Q.reopen}</Button>}
                {d.can.proposeChange && <Button size="sm" variant="secondary" onClick={async () => { setErr(null); try { await api('POST', `/engineering/queries/${x.id}/propose-change`); toast(Q.changeProposed); invalidate('engineering'); } catch (e) { setErr(engError(t, e)); } }} data-q-propose><AlertTriangle className="size-3.5" />{Q.proposeChange}</Button>}
                {d.can.edit && <Button size="sm" variant="ghost" onClick={() => setDialog('edit')}><Pencil className="size-3.5" />{t.common.edit}</Button>}
                {d.can.void && <Button size="sm" variant="ghost" onClick={() => setDialog('void')} data-q-void><X className="size-3.5" />{Q.void}</Button>}
                {x.direction === 'outgoing' && x.number && <Button size="sm" variant="ghost" onClick={() => window.print()}><Printer className="size-3.5" />{E.print}</Button>}
              </div>}
              facts={<dl className="grid grid-cols-2 gap-x-6 gap-y-1 text-xs sm:grid-cols-4">
                <div><dt className="text-fg-3">{x.direction === 'internal' ? Q.raisedBy : x.direction === 'outgoing' ? Q.toParty : Q.fromParty}</dt><dd>{x.direction === 'internal' ? d.names[x.raisedBy] ?? '' : x.party ?? '—'}{x.package && <> · <RowLink to={`/eng/pkg/${x.package.id}`}><bdi dir="ltr">{x.package.number}</bdi></RowLink></>}</dd></div>
                <div><dt className="text-fg-3">{Q.raisedOn}</dt><dd className="num">{x.raisedOn ? fmt.date(x.raisedOn) : '—'}</dd></div>
                <div><dt className="text-fg-3">{Q.cols.due}</dt><dd className={cn('num', x.overdue && 'text-danger')}>{x.dueOn ? fmt.date(x.dueOn) : x.requiredBy ? fmt.date(x.requiredBy) : '—'}</dd></div>
                <div><dt className="text-fg-3">{Q.location}</dt><dd>{x.location ?? '—'}</dd></div>
                {x.theirRef && <div><dt className="text-fg-3">{x.direction === 'outgoing' ? Q.ourRef : Q.theirRef}</dt><dd dir="ltr">{x.theirRef}</dd></div>}
              </dl>} />
            {x.state === 'void' && <Alert tone="warning">{Q.states.void}: {x.voidReason}</Alert>}
            {err && <Alert>{err}</Alert>}
            <div className="grid gap-4 lg:grid-cols-2">
              <Panel title={Q.question} icon={<HelpCircle className="size-4" />}>
                <p className="whitespace-pre-wrap text-sm" data-q-text>{x.question}</p>
                {x.proposal && <><p className="mt-3 text-xs font-medium text-fg-2">{Q.proposal}</p><p className="whitespace-pre-wrap text-sm">{x.proposal}</p></>}
                {d.files.length > 0 && <div className="mt-3"><FileChips ids={d.files.map((f) => f.id)} meta={Object.fromEntries(d.files.map((f) => [f.id, f]))} href={(f) => `/api/v1/engineering/queries/${x.id}/files/${f}`} /></div>}
              </Panel>
              <Panel title={Q.answer} icon={<CheckCheck className="size-4" />}>
                {x.answer ? <div data-q-answer-text>
                  <p className="whitespace-pre-wrap text-sm">{x.answer}</p>
                  <p className="mt-2 text-2xs text-fg-3">{x.answeredOn && fmt.date(x.answeredOn)}{x.answeredBy && <>{fmt.sep}{d.names[x.answeredBy] ?? ''}</>}{x.answerRef && <>{fmt.sep}<bdi dir="ltr">{x.answerRef}</bdi></>}</p>
                  {x.revisionNeeded && <p className="mt-2" data-revision-needed><Badge tone="warning">{Q.revisionNeeded}</Badge></p>}
                  {d.answerFiles.length > 0 && <div className="mt-3"><FileChips ids={d.answerFiles.map((f) => f.id)} meta={Object.fromEntries(d.answerFiles.map((f) => [f.id, f]))} href={(f) => `/api/v1/engineering/queries/${x.id}/answer-files/${f}`} /></div>}
                </div> : <p className="text-sm text-fg-2">{x.state === 'draft' ? Q.notSent : Q.noAnswer}</p>}
              </Panel>
            </div>
            <div className="grid gap-4 lg:grid-cols-2">
              <Panel title={Q.refs} flush>
                {x.refs.length === 0 ? <p className="p-4 text-sm text-fg-2">—</p> : <ul className="divide-y divide-line" data-q-ref-list>{x.refs.map((rf) => (
                  <li key={rf.documentId} className="flex flex-wrap items-center gap-2 px-4 py-2 text-sm" data-q-ref={rf.number}>
                    <RowLink to={`/eng/doc/${rf.documentId}`} className="num"><bdi dir="ltr">{rf.number}</bdi></RowLink><span className="text-fg-2">{rf.title}</span>
                    {rf.code && <span className="text-xs">{fill(E.rev, { c: rf.code })}</span>}
                    {rf.stale && <span data-stale-ref><Badge tone="warning">{fill(Q.staleRef, { c: rf.currentCode ?? '' })}</Badge></span>}
                  </li>))}</ul>}
              </Panel>
              <Panel title={Q.impact}>
                <dl className="grid grid-cols-2 gap-3 text-sm" data-q-impact>
                  <div><dt className="text-xs text-fg-3">{Q.costImpact}</dt><dd><Badge tone={x.costImpact === 'yes' ? 'warning' : 'neutral'}>{Q.impacts[x.costImpact]}</Badge>{x.costNote && <div className="mt-1 text-xs text-fg-2">{x.costNote}</div>}</dd></div>
                  <div><dt className="text-xs text-fg-3">{Q.scheduleImpact}</dt><dd><Badge tone={x.scheduleImpact === 'yes' ? 'warning' : 'neutral'}>{x.scheduleImpact === 'yes' && x.scheduleDays ? fill(Q.daysX, { n: fmt.num(x.scheduleDays) }) : Q.impacts[x.scheduleImpact]}</Badge></dd></div>
                </dl>
                {x.changeProposedOn && <p className="mt-3 text-xs text-fg-2" data-change-proposed>{fill(Q.changeProposedOn, { d: fmt.date(x.changeProposedOn) })}</p>}
              </Panel>
            </div>
            <Panel title={E.history}>
              <ol className="flex flex-col gap-1 text-xs" data-q-history>{x.history.map((h, i) => <li key={i}><span className="num text-fg-2">{fmt.dateTime(h.at)}</span>{fmt.sep}{(Q.steps as Record<string, string>)[h.step] ?? h.step}{fmt.sep}{d.names[h.by] ?? ''}{h.note && <span className="text-fg-2"> — {h.note}</span>}</li>)}</ol>
            </Panel>
            {x.direction === 'outgoing' && x.number && <PrintDocument title={Q.printTitle} subtitle={`${d.project.code} — ${d.project.name}`} entityId={d.project.legalEntityId} reference={x.number}
              meta={[{ label: Q.cols.number, value: x.number, ltr: true }, { label: Q.toParty, value: x.party ?? '' }, { label: Q.subject, value: x.subject }, { label: E.discipline, value: x.discipline }, { label: Q.raisedOn, value: x.raisedOn ? fmt.date(x.raisedOn) : null }, { label: Q.requiredBy, value: x.dueOn ? fmt.date(x.dueOn) : null }]}>
              <PrintSection title={Q.question}><p className="whitespace-pre-wrap text-[12px]">{x.question}</p>{x.proposal && <><p className="mt-2 text-[11px] font-semibold">{Q.proposal}</p><p className="whitespace-pre-wrap text-[12px]">{x.proposal}</p></>}</PrintSection>
              {x.refs.length > 0 && <PrintSection title={Q.refs}><ul className="text-[11px]">{x.refs.map((rf) => <li key={rf.documentId}><bdi dir="ltr">{rf.number}</bdi> {rf.code ? fill(E.rev, { c: rf.code }) : ''} — {rf.title}</li>)}</ul></PrintSection>}
              <PrintSection title={Q.answer}><div className="min-h-32 border border-black/40 p-2 text-[12px]">{x.answer ?? ''}</div></PrintSection>
              <PrintSignatures boxes={[{ key: 'asked', title: Q.printAskedBy, name: '', date: x.raisedOn ? fmt.date(x.raisedOn) : '' }, { key: 'answered', title: Q.printAnsweredBy, name: '', date: '' }]} />
            </PrintDocument>}
            {dialog === 'edit' && s.data && <QueryDialog projectId={d.project.id} settings={s.data.settings} outside q={{ ...x, refs: x.refs.map((rf) => ({ documentId: rf.documentId, revisionId: rf.revisionId })) }} onClose={() => setDialog(null)} />}
            {dialog === 'answer' && <AnswerDialog q={x} onClose={() => setDialog(null)} onSubmit={(b) => step({ step: 'answer', ...b }).then(() => toast(Q.answeredToast))} />}
            {dialog === 'close' && <CloseDialog q={x} onClose={() => setDialog(null)} onSubmit={(b) => step({ step: 'close', ...b }).then(() => toast(Q.closedToast))} />}
            {(dialog === 'reopen' || dialog === 'void') && <NoteDialog title={dialog === 'reopen' ? Q.reopen : Q.void} help={dialog === 'reopen' ? Q.reopenHelp : Q.voidHelp} onClose={() => setDialog(null)} onSubmit={(note) => step({ step: dialog, note })} />}
          </div>
        );
      }}</Loaded>
    </Shell>
  );
}

function ImpactFields({ cost, setCost, sched, setSched, days, setDays }: { cost: Impact; setCost: (v: Impact) => void; sched: Impact; setSched: (v: Impact) => void; days: string; setDays: (v: string) => void }) {
  const { t } = useT();
  const Q = t.eng.q;
  const impacts = (['none', 'tbd', 'yes'] as const).map((value) => ({ value, label: Q.impacts[value] }));
  return (
    <div className="grid gap-3 sm:grid-cols-3">
      <SelectField label={Q.costImpact} value={cost} onChange={(v) => setCost(v as Impact)} options={impacts} />
      <SelectField label={Q.scheduleImpact} value={sched} onChange={(v) => setSched(v as Impact)} options={impacts} />
      {sched === 'yes' && <TextField label={Q.scheduleDays} value={days} onChange={(v) => setDays(v.replace(/\D/g, '').slice(0, 4))} inputMode="numeric" dir="ltr" />}
    </div>
  );
}

function AnswerDialog({ q, onClose, onSubmit }: { q: Detail['query']; onClose: () => void; onSubmit: (b: Record<string, unknown>) => Promise<void> }) {
  const { t } = useT();
  const Q = t.eng.q;
  const [answer, setAnswer] = useState(''); const [ref, setRef] = useState(''); const [on, setOn] = useState(todayIso()); const [rev, setRev] = useState(false);
  const [cost, setCost] = useState<Impact>(q.costImpact); const [sched, setSched] = useState<Impact>(q.scheduleImpact); const [days, setDays] = useState(q.scheduleDays ? String(q.scheduleDays) : '');
  const [files, setFiles] = useState<string[]>([]); const [meta, setMeta] = useState<Record<string, FileMeta>>({});
  const outgoing = q.direction === 'outgoing';
  return (
    <FormDialog open onOpenChange={(o) => !o && onClose()} title={outgoing ? Q.recordAnswer : Q.answerIt} description={outgoing ? Q.recordHelp : Q.answerHelp} submitLabel={t.common.save} canSubmit={!!answer.trim() && (sched !== 'yes' || Number(days) > 0)} wide
      onSubmit={async () => { await onSubmit({ answer: answer.trim(), answerRef: ref.trim() || null, answeredOn: outgoing ? on : null, revisionNeeded: rev, costImpact: cost, scheduleImpact: sched, scheduleDays: sched === 'yes' ? Number(days) : null, fileIds: files }); onClose(); }}>
      <label className="grid gap-1 text-sm"><span className="text-xs font-medium text-fg-2">{Q.answer}</span>
        <textarea className="min-h-28 rounded-lg border border-line-input bg-surface px-3 py-2 text-sm" value={answer} onChange={(e) => setAnswer(e.target.value)} maxLength={4000} data-q-answer-input /></label>
      {outgoing && <div className="grid gap-3 sm:grid-cols-2"><TextField label={Q.answerRef} value={ref} onChange={setRef} dir="ltr" optional maxLength={120} /><TextField label={Q.answeredOn} type="date" value={on} onChange={setOn} dir="ltr" /></div>}
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={rev} onChange={(e) => setRev(e.target.checked)} data-q-rev-needed />{Q.revisionNeeded}</label>
      <ImpactFields cost={cost} setCost={setCost} sched={sched} setSched={setSched} days={days} setDays={setDays} />
      <div><p className="mb-1 text-xs font-medium text-fg-2">{Q.files}</p><FilesInput value={files} onChange={setFiles} meta={meta} onMeta={(m) => setMeta((x) => ({ ...x, [m.id]: m }))} max={30} compact /></div>
    </FormDialog>
  );
}

function CloseDialog({ q, onClose, onSubmit }: { q: Detail['query']; onClose: () => void; onSubmit: (b: Record<string, unknown>) => Promise<void> }) {
  const { t } = useT();
  const Q = t.eng.q;
  const [cost, setCost] = useState<Impact>(q.costImpact); const [sched, setSched] = useState<Impact>(q.scheduleImpact); const [days, setDays] = useState(q.scheduleDays ? String(q.scheduleDays) : '');
  const impact = cost === 'yes' || sched === 'yes';
  const [propose, setPropose] = useState(true);
  return (
    <FormDialog open onOpenChange={(o) => !o && onClose()} title={Q.close} description={Q.closeHelp} submitLabel={Q.close} canSubmit={sched !== 'yes' || Number(days) > 0}
      onSubmit={async () => { await onSubmit({ costImpact: cost, scheduleImpact: sched, scheduleDays: sched === 'yes' ? Number(days) : null, proposeChange: impact && propose }); onClose(); }}>
      <ImpactFields cost={cost} setCost={setCost} sched={sched} setSched={setSched} days={days} setDays={setDays} />
      {impact && <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1" checked={propose} onChange={(e) => setPropose(e.target.checked)} data-q-propose-on-close /><span>{Q.proposeOnClose}<span className="block text-2xs text-fg-3">{Q.proposeHelp}</span></span></label>}
    </FormDialog>
  );
}

function NoteDialog({ title, help, onClose, onSubmit }: { title: string; help: string; onClose: () => void; onSubmit: (note: string) => Promise<void> }) {
  const { t } = useT();
  const [note, setNote] = useState('');
  return (
    <FormDialog open onOpenChange={(o) => !o && onClose()} title={title} description={help} submitLabel={title} canSubmit={note.trim().length >= 3}
      onSubmit={async () => { await onSubmit(note.trim()); onClose(); }}>
      <TextField label={t.eng.q.why} value={note} onChange={setNote} maxLength={500} large />
    </FormDialog>
  );
}

/* ---------------------------------------------------------------- the queries that refer to a document (its page) */
export function DocumentQueries({ documentId }: { documentId: string }) {
  const { t, fmt } = useT();
  const Q = t.eng.q;
  const r = useResource((signal) => api<{ items: Query[] }>('GET', `/engineering/documents/${documentId}/queries`, { signal, quiet: true }).catch(() => ({ items: [] as Query[] })), [documentId], ['engineering']);
  const items = r.data?.items ?? [];
  if (!items.length) return null;
  return (
    <Panel title={Q.title} icon={<HelpCircle className="size-4" />}>
      <ul className="flex flex-col gap-1 text-sm" data-doc-queries>{items.map((x) => (
        <li key={x.id} className="flex flex-wrap items-center gap-2"><RowLink to={`/eng/q/${x.id}`} className="num"><bdi dir="ltr">{x.number}</bdi></RowLink><span>{x.subject}</span><Badge tone={STATE_TONE[x.state]}>{Q.states[x.state]}</Badge>{x.overdue && <Badge tone="danger">{Q.overdue}</Badge>}{x.dueOn && <span className="num text-2xs text-fg-3">{fmt.date(x.dueOn)}</span>}</li>))}</ul>
    </Panel>
  );
}

/* ---------------------------------------------------------------- the client's reviewer in PAX */
export function ReviewerQueries() {
  const { t, fmt } = useT();
  const Q = t.eng.q;
  const toast = useToast();
  const r = useResource((signal) => api<{ items: { id: string; number: string; subject: string; question: string; proposal: string | null; discipline: string; priority: string; dueOn: string | null; state: QState; answer: string | null; answeredOn: string | null; overdue: boolean; version: number }[] }>('GET', '/engineering/review/queries', { signal, quiet: true }).catch(() => ({ items: [] })), [], ['engineering']);
  const [text, setText] = useState<Record<string, string>>({});
  const [err, setErr] = useState<string | null>(null);
  const items = r.data?.items ?? [];
  if (!items.length) return null;
  return (
    <Panel title={Q.forYou} icon={<HelpCircle className="size-4" />}>
      {err && <div className="mb-2"><Alert>{err}</Alert></div>}
      <ul className="grid gap-3" data-reviewer-queries>{items.map((x) => (
        <li key={x.id} className="grid gap-2 rounded-lg border border-line p-3" data-reviewer-query={x.number}>
          <div className="flex flex-wrap items-center gap-2 text-sm"><bdi className="num" dir="ltr">{x.number}</bdi><span className="font-medium">{x.subject}</span><Badge tone={STATE_TONE[x.state]}>{Q.states[x.state]}</Badge>{x.overdue && <Badge tone="danger">{Q.overdue}</Badge>}{x.dueOn && <span className="num text-2xs text-fg-3">{fmt.date(x.dueOn)}</span>}</div>
          <p className="whitespace-pre-wrap text-sm">{x.question}</p>
          {x.proposal && <p className="whitespace-pre-wrap text-xs text-fg-2">{Q.proposal}: {x.proposal}</p>}
          {x.state === 'open' ? <>
            <textarea aria-label={Q.answer} className="min-h-20 rounded-lg border border-line-input bg-surface px-3 py-2 text-sm" value={text[x.id] ?? ''} onChange={(e) => setText((s) => ({ ...s, [x.id]: e.target.value }))} maxLength={4000} />
            <div><Button size="sm" variant="primary" disabled={!(text[x.id] ?? '').trim()} onClick={async () => { setErr(null); try { await api('POST', `/engineering/review/queries/${x.id}/answer`, { body: { answer: (text[x.id] ?? '').trim(), expectedVersion: x.version } }); toast(Q.answeredToast); invalidate('engineering'); } catch (e) { setErr(engError(t, e)); } }} data-reviewer-answer>{Q.answerIt}</Button></div>
          </> : x.answer && <p className="whitespace-pre-wrap rounded bg-surface-2 p-2 text-sm">{x.answer}</p>}
        </li>))}</ul>
    </Panel>
  );
}
