/* One document (ADR-089): its header with the number and the construction verdict, the stages of its latest revision, the
   one next step, the revisions with their files, the comments (the resolution sheet) and the history. The server says
   what each person may do; the page never decides a status. */
import { useState } from 'react';
import { GitCompare, Inbox, PenLine, Pencil, Plus, Send, Undo2, X } from 'lucide-react';
import { Badge, Button, CaseHero, cn, NextActionCard, Panel, StageRail } from '@pax/ui';
import { api } from '@/lib/api';
import { invalidate, useResource } from '@/lib/data';
import type { FileMeta } from '@/lib/files';
import { fill, useT } from '@/lib/i18n';
import { navigate } from '@/lib/router';
import { Alert, errorText, FormDialog, SelectField, TextField, shownError } from '@/lib/ui';
import { drawableMime, type Mark } from '@pax/domain';

import { useEngineeringNav } from '@/lib/engineering-nav';
import { Shell } from '@/shell/shell';
import { DocumentCopies, type Copy } from './distribution';
import { StampButton } from './check';
import { FileChips, FilesInput } from '../forms/files';
import { Loaded } from '../common';
import { VendorReviewPanel } from './vendor';
import { DocumentQueries } from './queries';
import { DocumentTags } from './tags';
import { codeLabel, codeTone, DocumentDialog, engError, STATUS_TONE, type Comment, type Construction, type ReviewStatus, type Settings } from './engineering';

interface Step { at: string; by: string; step: string; note: string | null }
interface Revision { id: string; code: string; purpose: string | null; state: 'draft' | 'in-review' | 'approved' | 'issued' | 'superseded' | 'cancelled'; status: ReviewStatus; clientCode: string | null; issuedOn: string | null; description: string | null; author: string; requestId: string | null; files: FileMeta[]; history: Step[]; version: number;
  /* E-2a */ vendorCode: string | null; receivedOn: string | null; resubmitDueOn: string | null }
interface Detail {
  project: { id: string; code: string; name: string };
  settings: Settings;
  document: { id: string; number: string; clientNumber: string | null; vendorNumber: string | null; package: { id: string; number: string; supplier: string } | null; activityId: string | null; activity: { code: string; name: string; progress: number; proposed: number | null } | null; title: string; discipline: string; docType: string; originator: string; weight: number | null; plannedOn: string | null; clientApproval: boolean; status: 'active' | 'cancelled'; cancelReason: string | null; history: Step[]; version: number };
  revisions: Revision[]; current: string | null; construction: Construction; progress: number; nextCode: string;
  comments: Comment[]; transmittals: { id: string; number: string | null; purpose: string; state: string; sentOn: string | null; dueOn: string | null; recipient: string; revisionId: string; clientCode: string | null; answeredOn: string | null }[];
  review: { requestId: string; participant: boolean } | null; vendorReview: { revisionId: string; version: number } | null; names: Record<string, string | null>;
  copies?: Copy[];
  signatures: { revisionId: string; type: string; signer: string; method: string; statement: string; at: string; files: { name: string; sha256: string | null }[] }[]; can: { manage: boolean; approve: boolean; send: boolean };
}

export function EngDocumentPage({ id }: { id: string }) {
  const { t, fmt, lang } = useT();
  const E = t.eng;
  const r = useResource((signal) => api<Detail>('GET', `/engineering/documents/${id}`, { signal }), [id], ['engineering']);
  const moduleNav = useEngineeringNav(r.data?.project.id ?? null, 'register');
  const [editing, setEditing] = useState(false);
  const [newRev, setNewRev] = useState(false);
  const [cancelling, setCancelling] = useState<'doc' | string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const run = async (f: () => Promise<unknown>) => { setErr(null); try { await f(); invalidate('engineering'); } catch (e) { setErr(engError(t, e)); } };
  return (
    <Shell crumbs={[{ label: t.moduleNames.engineering, path: '/eng' }, { label: r.data?.document.number ?? '…' }]} moduleNav={moduleNav}>
      <Loaded r={r}>{(d) => {
        const doc = d.document;
        const latest = d.revisions.at(-1) ?? null;
        const answered = latest?.clientCode ?? null;
        /* E-2a: a vendor's document goes received → our review → our code → back to the vendor */
        const vendorDoc = !!doc.package;
        const stages = vendorDoc ? [
          { key: 'received', label: E.v.stages.received }, { key: 'review', label: E.v.stages.review }, { key: 'coded', label: E.v.stages.coded }, { key: 'returned', label: E.v.stages.returned },
        ] : [
          { key: 'draft', label: E.stages.draft }, { key: 'review', label: E.stages.review }, { key: 'approved', label: E.stages.approved },
          { key: 'issued', label: E.stages.issued }, { key: 'answered', label: E.stages.answered },
        ];
        const at = vendorDoc ? (!latest ? -1 : latest.state === 'in-review' ? 1 : latest.state === 'approved' ? 2 : latest.state === 'issued' || latest.state === 'superseded' ? 4 : -1)
          : !latest ? -1 : latest.state === 'draft' ? 0 : latest.state === 'in-review' ? 1 : latest.state === 'approved' ? 2 : latest.state === 'issued' || latest.state === 'superseded' ? (answered ? 4 : 3) : -1;
        const resubmit = !!latest && !!answered && !!d.settings.codes.find((c) => c.code === answered)?.resubmit;
        const nextKey: keyof typeof E.next = !latest || latest.state === 'cancelled' || latest.state === 'superseded' ? 'none' : resubmit ? 'resubmit' : latest.state === 'draft' ? 'draft' : latest.state === 'in-review' ? (d.review?.participant ? 'reviewYou' : 'review') : latest.state === 'approved' ? 'approved' : answered ? 'answered' : 'issued';
        /* E-2a: a vendor's document gets its revisions from the vendor, our code, and goes back on its package */
        const vendorPkg = doc.package;
        const canNewRev = d.can.manage && doc.status === 'active' && (!latest || ['issued', 'superseded', 'cancelled'].includes(latest.state));
        const vendorTitle = !vendorPkg ? null : !latest ? E.v.next.none : latest.state === 'in-review' ? E.v.next.review : latest.state === 'approved' ? E.v.next.giveBack : resubmit ? E.v.next.resubmit : latest.state === 'issued' ? E.v.next.returned : null;
        const primary = doc.status !== 'active' ? undefined
          : vendorPkg ? (latest?.state === 'approved' && d.can.send ? <Button onClick={() => navigate(`/eng/pkg/${vendorPkg.id}`)} data-go-package><Undo2 className="size-4" />{E.v.giveBack}</Button>
            : latest?.state !== 'in-review' && d.can.manage ? <Button variant="secondary" onClick={() => navigate(`/eng/pkg/${vendorPkg.id}`)} data-go-package><Inbox className="size-4" />{E.v.register}</Button> : undefined)
          : canNewRev ? <Button onClick={() => setNewRev(true)} data-new-revision><Plus className="size-4" />{fill(E.newRevision, { c: d.nextCode })}</Button>
          : latest?.state === 'draft' && d.can.manage ? <Button disabled={!latest.files.length} onClick={() => run(() => api('POST', `/engineering/revisions/${latest.id}/submit`, { body: { expectedVersion: latest.version } }))} data-submit><Send className="size-4" />{E.submit}</Button>
          : latest?.state === 'in-review' && d.review?.participant ? <Button onClick={() => navigate(`/requests/${d.review!.requestId}`)}>{E.next.reviewYou}</Button>
          : latest?.state === 'approved' && d.can.send ? <Button onClick={() => navigate('/eng', { project: d.project.id, view: 'transmittals' })}>{E.newTransmittal}</Button>
          : undefined;
        return (
          <div className="grid gap-4" data-eng-document={doc.number}>
            <CaseHero reference={<bdi dir="ltr">{doc.number}</bdi>} kicker={`${doc.discipline} · ${(E.types as Record<string, string>)[doc.docType] ?? doc.docType}`} title={doc.title}
              chips={<>
                {doc.status === 'cancelled' ? <Badge tone="neutral">{E.cancelled}</Badge> : latest && <span data-status={latest.status}><Badge tone={STATUS_TONE[latest.status]}>{vendorDoc && latest.status === 'internal-review' ? E.v.inReview : vendorDoc && latest.status === 'ready' ? E.v.toReturn : E.statuses[latest.status]}</Badge></span>}
                {d.construction.usable ? <span data-usable><Badge tone="success">{fill(E.usable, { c: d.construction.code })}</Badge></span> : <span data-not-usable={d.construction.reason}><Badge tone="neutral">{E.notUsable[d.construction.reason]}</Badge></span>}
              </>}
              actions={d.can.manage && <div className="flex gap-2">
                <Button size="sm" variant="ghost" onClick={() => setEditing(true)}><Pencil className="size-3.5" />{t.common.edit}</Button>
                <Button size="sm" variant="ghost" onClick={() => setCancelling('doc')}><X className="size-3.5" />{E.cancelDoc}</Button>
              </div>}
              facts={<dl className="grid grid-cols-2 gap-x-6 gap-y-1 text-xs sm:grid-cols-4">
                <div><dt className="text-fg-3">{E.cols.rev}</dt><dd className="num" dir="ltr">{d.revisions.find((x) => x.id === d.current)?.code ?? '—'}</dd></div>
                <div><dt className="text-fg-3">{E.cols.progress}</dt><dd className="num">{fmt.pct(d.progress)}</dd></div>
                <div><dt className="text-fg-3">{E.originator}</dt><dd>{(E.originators as Record<string, string>)[doc.originator]}</dd></div>
                <div><dt className="text-fg-3">{vendorDoc ? E.v.expectedOn : E.cols.planned}</dt><dd className="num">{doc.plannedOn ? fmt.date(doc.plannedOn) : '—'}</dd></div>
                {doc.clientNumber && <div><dt className="text-fg-3">{E.clientNumber}</dt><dd className="num" dir="ltr">{doc.clientNumber}</dd></div>}
                {vendorPkg && <div data-doc-package><dt className="text-fg-3">{E.v.package}</dt><dd><a className="hover:underline" href={`#/eng/pkg/${vendorPkg.id}`}><bdi className="num" dir="ltr">{vendorPkg.number}</bdi> · {vendorPkg.supplier}</a></dd></div>}
                {doc.vendorNumber && <div><dt className="text-fg-3">{E.v.vendorNumber}</dt><dd className="num" dir="ltr">{doc.vendorNumber}</dd></div>}
                <div data-doc-activity><dt className="text-fg-3">{E.activity}</dt><dd>{doc.activity ? <a className="hover:underline" href={`#/p/${d.project.id}?tab=schedule`}><span className="num" dir="ltr">{doc.activity.code}</span> {doc.activity.name}{fmt.sep}<span className="num">{fmt.pct(doc.activity.progress / 100)}</span></a> : '—'}{doc.activity?.proposed != null && <span className="ms-2 text-2xs text-warning" data-activity-proposed>{fill(E.proposedWaiting, { p: fmt.pct(doc.activity.proposed / 100) })}</span>}</dd></div>
              </dl>} />
            {doc.status === 'cancelled' && <Alert tone="warning">{E.cancelled}: {doc.cancelReason}</Alert>}
            {latest && <StageRail label={latest ? fill(E.rev, { c: latest.code }) : ''} stages={stages.map((s, i) => ({ key: s.key, label: s.label, state: i < at ? 'done' : i === at ? 'current' : 'todo' }))} />}
            {doc.status === 'active' && (
              <NextActionCard kicker={E.next.kicker} title={vendorTitle ?? E.next[nextKey]} ready={!!primary || nextKey === 'answered'} tone={nextKey === 'resubmit' ? 'warning' : undefined}
                body={latest?.state === 'draft' ? E.submitHelp : undefined}
                checks={latest?.state === 'draft' ? [{ key: 'file', label: E.issues['no-file'], done: latest.files.length > 0, blocking: true }] : []}
                primary={primary}
                secondary={latest && ['draft', 'in-review', 'approved'].includes(latest.state) && d.can.manage ? <Button size="sm" variant="ghost" onClick={() => setCancelling(latest.id)}>{E.cancelRevision}</Button> : undefined} />
            )}
            {d.vendorReview && d.can.approve && doc.status === 'active' && <VendorReviewPanel revisionId={d.vendorReview.revisionId} version={d.vendorReview.version} code={latest?.code ?? ''} codes={d.settings.codes} />}
            {err && <Alert>{err}</Alert>}
            <DocumentQueries documentId={doc.id} />
            {/* E-2k: the tags this document describes */}
            <DocumentTags documentId={doc.id} projectId={d.project.id} />
            <Panel title={E.revisions} flush actions={(() => {
              /* E-2c: the two latest revisions with files, compared */
              const withFiles = d.revisions.filter((v) => v.files.length && v.state !== 'cancelled');
              return withFiles.length >= 2 ? <Button size="sm" variant="secondary" onClick={() => navigate(`/eng/cmp/${doc.id}`, { a: withFiles.at(-2)!.id, b: withFiles.at(-1)!.id })} data-compare-revisions><GitCompare className="size-3.5" />{E.cmp.open}</Button> : undefined;
            })()}>
              {d.revisions.length === 0 ? <p className="p-4 text-sm text-fg-2">{E.next.none}</p> : (
                <ul className="divide-y divide-line" data-revisions>{[...d.revisions].reverse().map((v) => (
                  <li key={v.id} className={cn('grid gap-2 px-4 py-3', v.state === 'superseded' || v.state === 'cancelled' ? 'opacity-70' : '')} data-revision={v.code}>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="num font-semibold" dir="ltr">{fill(E.rev, { c: v.code })}</span>
                      {v.id === d.current && <Badge tone="accent">{E.current}</Badge>}
                      <Badge tone={STATUS_TONE[v.status]}>{E.statuses[v.status]}</Badge>
                      {v.purpose && <span className="text-xs text-fg-2">{(E.purposes as Record<string, string>)[v.purpose]}</span>}
                      {v.issuedOn && <span className="num text-xs text-fg-3">{fmt.date(v.issuedOn)}</span>}
                      {v.clientCode && <span data-rev-code={v.clientCode}><Badge tone={codeTone(d.settings.codes, v.clientCode)}>{v.vendorCode && v.clientCode === v.vendorCode ? fill(E.v.ourCode, { c: codeLabel(d.settings.codes, v.clientCode, lang) }) : codeLabel(d.settings.codes, v.clientCode, lang)}</Badge></span>}
                      {v.receivedOn && <span className="num text-xs text-fg-3">{fill(E.v.receivedOnX, { d: fmt.date(v.receivedOn) })}</span>}
                      {v.resubmitDueOn && <span className="num text-xs text-warning" data-resubmit-due>{fill(E.v.resubmitBy, { d: fmt.date(v.resubmitDueOn) })}</span>}
                      {/* E-2h: the QR stamp of the current issued revision, for the printed drawing */}
                      {v.id === d.current && <span className="ms-auto print:hidden"><StampButton revision={{ id: v.id, code: v.code, purpose: v.purpose, issuedOn: v.issuedOn }} document={{ number: doc.number, title: doc.title }} /></span>}
                    </div>
                    {v.description && <p className="text-sm text-fg-2">{v.description}</p>}
                    {v.state === 'draft' && d.can.manage ? <DraftFiles rev={v} onError={setErr} /> : <FileChips ids={v.files.map((f) => f.id)} meta={Object.fromEntries(v.files.map((f) => [f.id, f]))} href={(f) => `/api/v1/engineering/revisions/${v.id}/files/${f}`} />}
                    <RevisionComments docId={doc.id} rev={v} comments={d.comments.filter((c) => c.revisionId === v.id)} names={d.names} can={d.can} onError={setErr} />
                  </li>))}</ul>
              )}
            </Panel>
            {d.transmittals.length > 0 && (
              <Panel title={E.transmittals} flush>
                <ul className="divide-y divide-line text-sm">{d.transmittals.map((x) => (
                  <li key={`${x.id}:${x.revisionId}`} className="flex flex-wrap items-center gap-3 px-4 py-2">
                    <a className="num text-accent-text hover:underline" href={`#/eng/tr/${x.id}`} dir="ltr">{x.number ?? `(${E.draftTr})`}</a>
                    <span className="text-xs text-fg-2">{(E.purposes as Record<string, string>)[x.purpose]} · {x.recipient}</span>
                    <span className="num text-xs text-fg-3">{x.sentOn ? fmt.date(x.sentOn) : ''}</span>
                    {x.clientCode && <Badge tone={codeTone(d.settings.codes, x.clientCode)}>{codeLabel(d.settings.codes, x.clientCode, lang)}</Badge>}
                  </li>))}</ul>
              </Panel>
            )}
            {/* E-2f: who holds which revision */}
            <DocumentCopies copies={d.copies ?? []} revs={d.revisions.map((x) => ({ id: x.id, code: x.code }))} names={d.names} />
            {d.signatures.length > 0 && (
              <Panel title={E.signatures} flush>
                <ul className="divide-y divide-line text-xs" data-signatures>{d.signatures.map((x, i) => (
                  <li key={i} className="grid gap-0.5 px-4 py-2" data-signature={x.type}>
                    <span><span className="font-medium">{(E.signatureTypes as Record<string, string>)[x.type]}</span>{fmt.sep}{d.names[x.signer] ?? ''}{fmt.sep}<span className="num">{fmt.dateTime(x.at)}</span>{fmt.sep}{(E.signatureMethods as Record<string, string>)[x.method]}</span>
                    <span className="text-fg-3">{x.statement}</span>
                    {x.files.map((f) => <span key={f.name} className="num truncate text-2xs text-fg-3" dir="ltr" title={f.sha256 ?? ''}>{f.name} · SHA-256 {f.sha256 ? `${f.sha256.slice(0, 16)}…` : '—'}</span>)}
                  </li>))}</ul>
              </Panel>
            )}
            <Panel title={E.history}>
              <ol className="flex flex-col gap-1 text-xs" data-history>{[...doc.history.map((h) => ({ ...h, rev: null as string | null })), ...d.revisions.flatMap((v) => v.history.map((h) => ({ ...h, rev: v.code })))].sort((a, b) => a.at.localeCompare(b.at)).map((h, i) => (
                <li key={i}><span className="num text-fg-2">{fmt.dateTime(h.at)}</span>{fmt.sep}{h.rev ? `${fill(E.rev, { c: h.rev })}${fmt.sep}` : ''}{(E.histSteps as Record<string, string>)[h.step] ?? h.step}{fmt.sep}{d.names[h.by] ?? ''}{h.note && <span className="text-fg-2"> — {h.note}</span>}</li>))}</ol>
            </Panel>
            {editing && <DocumentDialog projectId={d.project.id} register={{ disciplines: [...new Set(['GN', 'CV', 'ST', 'AR', 'ME', 'EL', 'IC', 'HS', 'QC', 'CM', doc.discipline])], docTypes: Object.keys(E.types), settings: d.settings }} doc={doc} onClose={() => setEditing(false)} />}
            {newRev && <NewRevisionDialog documentId={doc.id} suggested={d.nextCode} onClose={() => setNewRev(false)} />}
            {cancelling && <ReasonDialog title={cancelling === 'doc' ? E.cancelDoc : E.cancelRevision} help={cancelling === 'doc' ? E.cancelDocHelp : undefined} onClose={() => setCancelling(null)}
              onSubmit={async (reason) => { await api('POST', cancelling === 'doc' ? `/engineering/documents/${doc.id}/cancel` : `/engineering/revisions/${cancelling}/cancel`, { body: { reason } }); invalidate('engineering'); }} />}
          </div>
        );
      }}</Loaded>
    </Shell>
  );
}

/* the files of a draft revision: attached here, saved at once */
function DraftFiles({ rev, onError }: { rev: Revision; onError: (m: string | null) => void }) {
  const { t } = useT();
  const [meta, setMeta] = useState<Record<string, FileMeta>>(Object.fromEntries(rev.files.map((f) => [f.id, f])));
  const save = async (ids: string[]) => {
    onError(null);
    try { await api('PUT', `/engineering/revisions/${rev.id}`, { body: { description: rev.description, fileIds: ids, expectedVersion: rev.version } }); invalidate('engineering'); } catch (e) { onError(errorText(t, e)); }
  };
  return <div data-draft-files><FilesInput value={rev.files.map((f) => f.id)} onChange={save} meta={meta} onMeta={(m) => setMeta((x) => ({ ...x, [m.id]: m }))} max={30} compact /></div>;
}

function NewRevisionDialog({ documentId, suggested, onClose }: { documentId: string; suggested: string; onClose: () => void }) {
  const { t } = useT();
  const E = t.eng;
  const [code, setCode] = useState(suggested); const [description, setDescription] = useState('');
  const [files, setFiles] = useState<string[]>([]); const [meta, setMeta] = useState<Record<string, FileMeta>>({});
  return (
    <FormDialog open onOpenChange={(o) => !o && onClose()} title={fill(E.newRevision, { c: code })} submitLabel={E.saveRevision} canSubmit={/^[A-Z0-9]{1,3}$/.test(code)}
      onSubmit={async () => { await api('POST', `/engineering/documents/${documentId}/revisions`, { body: { code, description: description.trim() || null, fileIds: files } }); invalidate('engineering'); onClose(); }}>
      <TextField label={E.revCode} hint={E.revCodeHelp} value={code} onChange={(v) => setCode(v.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 3))} dir="ltr" />
      <TextField label={E.description} value={description} onChange={setDescription} optional maxLength={1000} />
      <div><p className="mb-1 text-xs font-medium text-fg-2">{E.attachFiles}</p><FilesInput value={files} onChange={setFiles} meta={meta} onMeta={(m) => setMeta((x) => ({ ...x, [m.id]: m }))} max={30} /></div>
    </FormDialog>
  );
}

function RevisionComments({ docId, rev, comments, names, can, onError }: { docId: string; rev: Revision; comments: Comment[]; names: Record<string, string | null>; can: { manage: boolean; approve: boolean; send: boolean }; onError: (m: string | null) => void }) {
  const { t, fmt } = useT();
  const E = t.eng;
  const [adding, setAdding] = useState(false);
  const [answering, setAnswering] = useState<Comment | null>(null);
  const step = async (c: Comment, s: 'close' | 'reopen') => { onError(null); try { await api('POST', `/engineering/comments/${c.id}/step`, { body: { step: s, expectedVersion: c.version } }); invalidate('engineering'); } catch (e) { onError(errorText(t, e)); } };
  const canAdd = (can.manage || can.approve || can.send) && rev.state !== 'draft' && rev.state !== 'cancelled';
  if (!comments.length && !canAdd) return null;
  return (
    <div className="rounded-lg border border-line" data-comments={rev.code}>
      <div className="flex items-center justify-between border-b border-line px-3 py-1.5"><span className="text-xs font-medium text-fg-2">{E.comments} ({fmt.num(comments.length)})</span>
        <span className="flex gap-1">
          {rev.files.some((f) => drawableMime(f.mime)) && (comments.some((c) => c.mark) || canAdd) && <Button size="sm" variant="ghost" onClick={() => navigate(`/eng/sheet/${docId}`, { rev: rev.id })} data-open-sheet><PenLine className="size-3.5" />{E.mk.open}</Button>}
          {canAdd && <Button size="sm" variant="ghost" onClick={() => setAdding(true)} data-add-comment><Plus className="size-3.5" />{E.addComment}</Button>}
        </span></div>
      {comments.length > 0 && <ul className="divide-y divide-line">{comments.map((c) => (
        <li key={c.id} className="grid gap-1 px-3 py-2 text-sm" data-comment={c.seq} data-comment-state={c.state}>
          <div className="flex flex-wrap items-center gap-2">
            <span className="num text-xs text-fg-3">#{fmt.num(c.seq)}</span><Badge tone="neutral">{E.sources[c.source]}</Badge>
            <Badge tone={c.state === 'open' ? (c.overdue ? 'danger' : 'warning') : c.state === 'answered' ? 'info' : 'success'}>{E.commentStates[c.state]}</Badge>
            {c.mark && <button type="button" className="text-xs text-accent underline-offset-2 hover:underline" onClick={() => navigate(`/eng/sheet/${docId}`, { rev: rev.id, file: c.mark!.fileId, page: String(c.mark!.page) })} data-comment-mark><PenLine className="inline size-3" /> {E.mk.placed}</button>}
            {c.responsible && <span className="text-xs text-fg-2">{names[c.responsible] ?? ''}</span>}{c.dueOn && <span className={cn('num text-xs', c.overdue ? 'text-danger' : 'text-fg-3')}>{fmt.date(c.dueOn)}</span>}
          </div>
          <p>{c.text}</p>
          {c.response && <p className="border-s-2 border-line ps-2 text-fg-2">{c.responseKind === 'accepted' ? '✓ ' : '✕ '}{c.response}</p>}
          <div className="flex gap-2">
            {can.manage && (c.state === 'open' || c.state === 'answered') && <Button size="sm" variant="ghost" onClick={() => setAnswering(c)} data-answer-comment>{E.answer}</Button>}
            {(can.approve || can.send) && c.state === 'answered' && <><Button size="sm" variant="ghost" onClick={() => step(c, 'close')} data-close-comment>{E.close}</Button><Button size="sm" variant="ghost" onClick={() => step(c, 'reopen')}>{E.reopen}</Button></>}
          </div>
        </li>))}</ul>}
      {adding && <AddCommentDialog revisionId={rev.id} onClose={() => setAdding(false)} />}
      {answering && <AnswerCommentDialog c={answering} onClose={() => setAnswering(null)} />}
    </div>
  );
}

export function AddCommentDialog({ revisionId, onClose, mark, title }: { revisionId: string; onClose: () => void; mark?: Mark; title?: string }) {
  const { t } = useT();
  const E = t.eng;
  const [source, setSource] = useState('internal'); const [text, setText] = useState(''); const [dueOn, setDueOn] = useState('');
  const [err, setErr] = useState<string | null>(null);
  return (
    <FormDialog open onOpenChange={(o) => !o && onClose()} title={title ?? E.addComment} submitLabel={t.common.save} canSubmit={!!text.trim()}
      onSubmit={async () => {
        setErr(null);
        try { await api('POST', `/engineering/revisions/${revisionId}/comments`, { body: { source, text: text.trim(), dueOn: dueOn || null, ...(mark ? { mark } : {}) } }); }
        catch (e) { setErr(engError(t, e)); throw shownError(e); }
        invalidate('engineering'); onClose();
      }}>
      {err && <Alert tone="danger">{err}</Alert>}
      <SelectField label={E.source} value={source} onChange={setSource} options={Object.entries(E.sources).map(([value, label]) => ({ value, label }))} />
      <TextField label={E.text} value={text} onChange={setText} maxLength={2000} />
      <TextField label={E.dueOn} type="date" value={dueOn} onChange={setDueOn} dir="ltr" optional />
    </FormDialog>
  );
}

export function AnswerCommentDialog({ c, onClose }: { c: Comment; onClose: () => void }) {
  const { t } = useT();
  const E = t.eng;
  const [response, setResponse] = useState(c.response ?? ''); const [kind, setKind] = useState<'accepted' | 'not-accepted'>((c.responseKind as 'accepted' | 'not-accepted' | null) ?? 'accepted');
  return (
    <FormDialog open onOpenChange={(o) => !o && onClose()} title={`${E.answer} #${c.seq}`} description={c.text} submitLabel={t.common.save} canSubmit={!!response.trim()}
      onSubmit={async () => { await api('POST', `/engineering/comments/${c.id}/step`, { body: { step: 'answer', response: response.trim(), responseKind: kind, expectedVersion: c.version } }); invalidate('engineering'); onClose(); }}>
      <fieldset className="grid gap-1 text-sm">
        <label className="flex items-center gap-2"><input type="radio" checked={kind === 'accepted'} onChange={() => setKind('accepted')} />{E.accepted}</label>
        <label className="flex items-center gap-2"><input type="radio" checked={kind === 'not-accepted'} onChange={() => setKind('not-accepted')} />{E.notAccepted}</label>
      </fieldset>
      <TextField label={E.response} value={response} onChange={setResponse} maxLength={2000} />
    </FormDialog>
  );
}

export function ReasonDialog({ title, help, onClose, onSubmit }: { title: string; help?: string; onClose: () => void; onSubmit: (reason: string) => Promise<void> }) {
  const { t } = useT();
  const [reason, setReason] = useState('');
  return (
    <FormDialog open onOpenChange={(o) => !o && onClose()} title={title} description={help} submitLabel={t.common.confirm} canSubmit={reason.trim().length >= 3}
      onSubmit={async () => { await onSubmit(reason.trim()); onClose(); }}>
      <TextField label={t.eng.reason} value={reason} onChange={setReason} maxLength={500} />
    </FormDialog>
  );
}
