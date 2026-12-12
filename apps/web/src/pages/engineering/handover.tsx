/* The handover of a project's documents, E-2d (ADR-089; docs/modules/ENGINEERING_DESIGN.md section 12). How ready the
   register is for handover (as built, approved, no comment open), by section of the handover book, with every document
   still short of it; the handover books compiled from it, each kept as it was, printed as an index, downloaded as one
   ZIP and issued to the client. The rules are the server's (@pax/domain engineering-handover). */
import { useState } from 'react';
import { Archive, BookCheck, Download, Plus, Printer, Send, X } from 'lucide-react';
import { Badge, Button, CaseHero, cn, EmptyState, HeroFact, KpiTile, Panel, RingGauge, type Tone } from '@pax/ui';
import { api } from '@/lib/api';
import { invalidate, useResource } from '@/lib/data';
import { fill, useT } from '@/lib/i18n';
import { navigate } from '@/lib/router';
import { RowLink } from '@/lib/row-link';
import { PrintDocument, PrintSection, PrintSignatures } from '@/lib/print';
import { useEngineeringNav } from '@/lib/engineering-nav';
import { Alert, FormDialog, TextField, shownError, useToast } from '@/lib/ui';
import { Shell } from '@/shell/shell';
import { HandoverData } from './tags';
import { Loaded } from '../common';
import { engError } from './engineering';

type Gap = 'not-issued' | 'as-built-missing' | 'not-approved' | 'open-comments';
interface Readiness { counted: number; ready: number; share: number | null; gaps: Record<Gap, number> }
interface Line { documentId: string; number: string; clientNumber: string | null; title: string; section: string; discipline: string; docType: string; ready: boolean; gaps: Gap[]; rev: string | null; purpose: string | null; code: string | null; issuedOn: string | null; files?: { id: string; name: string; size: number; sha256: string | null }[] }
interface Overview { all: Readiness; bySection: (Readiness & { section: string })[]; missing: Line[]; sections: string[]; disciplines: string[]; asBuiltRequired: boolean;
  books: { id: string; number: string; title: string; state: 'compiled' | 'issued' | 'void'; compiledOn: string; issuedOn: string | null; recipient: string | null; documents: number; missing: number }[]; can: { compile: boolean } }
const BOOK_TONE: Record<'compiled' | 'issued' | 'void', Tone> = { compiled: 'info', issued: 'success', void: 'neutral' };
const GAP_TONE: Record<Gap, Tone> = { 'not-issued': 'neutral', 'as-built-missing': 'warning', 'not-approved': 'warning', 'open-comments': 'danger' };

export function HandoverView({ projectId }: { projectId: string }) {
  const { t, fmt } = useT();
  const H = t.eng.ho;
  const r = useResource((signal) => api<Overview>('GET', `/engineering/projects/${projectId}/handover`, { signal }), [projectId], ['engineering']);
  const [compiling, setCompiling] = useState(false);
  return (
    <Loaded r={r}>{(d) => (
      <div className="grid gap-4" data-handover>
        <p className="text-sm text-fg-2">{d.asBuiltRequired ? H.introAsBuilt : H.intro}</p>
        <div className="grid gap-3 lg:grid-cols-[minmax(0,280px)_minmax(0,1fr)]">
          <Panel><RingGauge value={d.all.share} ariaValue={d.all.share === null ? '—' : fmt.pct(d.all.share)} label={H.ready} note={fill(H.readyNote, { a: fmt.num(d.all.ready), n: fmt.num(d.all.counted) })} /></Panel>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {(['not-issued', 'as-built-missing', 'not-approved', 'open-comments'] as const).map((g) => <KpiTile key={g} label={H.gaps[g]} value={<span data-gap-count={g}>{fmt.num(d.all.gaps[g])}</span>} tone={d.all.gaps[g] ? (g === 'open-comments' ? 'danger' : 'warning') : undefined} />)}
          </div>
        </div>
        <Panel flush title={H.bySection}>
          {d.bySection.length === 0 ? <EmptyState title={H.nothing} /> : (
            <table className="w-full text-sm" data-ho-sections>
              <thead className="bg-surface-2 text-2xs text-fg-2"><tr className="[&>th]:px-3 [&>th]:py-1.5 [&>th]:text-start [&>th]:font-medium"><th>{H.section}</th><th className="text-end">{H.counted}</th><th className="text-end">{H.readyCol}</th><th>{H.share}</th></tr></thead>
              <tbody className="divide-y divide-line">{d.bySection.map((s) => (
                <tr key={s.section} className="[&>td]:px-3 [&>td]:py-1.5" data-ho-section={s.section}>
                  <td className="num" dir="ltr">{s.section}</td><td className="num text-end">{fmt.num(s.counted)}</td><td className="num text-end">{fmt.num(s.ready)}</td>
                  <td><div className="flex items-center gap-2"><div className="h-1.5 w-40 overflow-hidden rounded-full bg-surface-2"><div className={cn('h-full rounded-full', (s.share ?? 0) >= 1 ? 'bg-success' : 'bg-accent')} style={{ width: `${Math.round((s.share ?? 0) * 100)}%` }} /></div><span className="num text-xs">{s.share === null ? '—' : fmt.pct(s.share)}</span></div></td>
                </tr>))}</tbody>
            </table>
          )}
        </Panel>
        <Panel flush title={H.missing} meta={fmt.num(d.missing.length)}>
          {d.missing.length === 0 ? <EmptyState title={H.noneMissing} /> : (
            <ul className="divide-y divide-line" data-ho-missing>{d.missing.map((m) => (
              <li key={m.documentId} className="flex flex-wrap items-center gap-2 px-4 py-2 text-sm" data-ho-doc={m.number}>
                <RowLink to={`/eng/doc/${m.documentId}`} className="num"><bdi dir="ltr">{m.number}</bdi></RowLink><span className="text-fg-2">{m.title}</span><span className="num text-2xs text-fg-3" dir="ltr">{m.section}</span>
                {m.rev && <span className="text-xs">{fill(t.eng.rev, { c: m.rev })}</span>}
                <span className="ms-auto flex flex-wrap gap-1">{m.gaps.map((g) => <span key={g} data-gap={g}><Badge tone={GAP_TONE[g]}>{H.gaps[g]}</Badge></span>)}</span>
              </li>))}</ul>
          )}
        </Panel>
        <Panel flush title={H.books} icon={<Archive className="size-4" />} actions={d.can.compile ? <Button size="sm" variant="primary" onClick={() => setCompiling(true)} data-compile-book><Plus className="size-3.5" />{H.compile}</Button> : undefined}>
          {d.books.length === 0 ? <EmptyState title={H.noBooks} /> : (
            <table className="w-full text-sm" data-ho-books>
              <thead className="bg-surface-2 text-2xs text-fg-2"><tr className="[&>th]:px-3 [&>th]:py-1.5 [&>th]:text-start [&>th]:font-medium"><th>{H.number}</th><th>{H.title}</th><th>{H.compiledOn}</th><th className="text-end">{H.documents}</th><th className="text-end">{H.notReady}</th><th>{H.state}</th></tr></thead>
              <tbody className="divide-y divide-line">{d.books.map((b) => (
                <tr key={b.id} className="cursor-pointer hover:bg-surface-2/60 [&>td]:px-3 [&>td]:py-1.5" onClick={() => navigate(`/eng/ho/${b.id}`)} data-ho-book={b.number}>
                  <td className="num whitespace-nowrap text-xs"><RowLink to={`/eng/ho/${b.id}`}><bdi dir="ltr">{b.number}</bdi></RowLink></td><td>{b.title}</td><td className="num text-xs">{fmt.date(b.compiledOn)}</td>
                  <td className="num text-end text-xs">{fmt.num(b.documents)}</td><td className={cn('num text-end text-xs', b.missing && 'text-warning')}>{fmt.num(b.missing)}</td>
                  <td><Badge tone={BOOK_TONE[b.state]}>{H.states[b.state]}</Badge></td>
                </tr>))}</tbody>
            </table>
          )}
        </Panel>
        {/* E-2k: the structured handover data */}
        <HandoverData projectId={projectId} />
        {compiling && <CompileDialog projectId={projectId} sections={d.sections} disciplines={d.disciplines} onClose={() => setCompiling(false)} />}
      </div>
    )}</Loaded>
  );
}

function CompileDialog({ projectId, sections, disciplines, onClose }: { projectId: string; sections: string[]; disciplines: string[]; onClose: () => void }) {
  const { t } = useT();
  const H = t.eng.ho;
  const toast = useToast();
  const [title, setTitle] = useState(''); const [secs, setSecs] = useState<string[]>([]); const [discs, setDiscs] = useState<string[]>([]); const [note, setNote] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const pick = (list: string[], set: (x: string[]) => void, v: string, on: boolean) => set(on ? [...list, v] : list.filter((x) => x !== v));
  return (
    <FormDialog open onOpenChange={(o) => !o && onClose()} title={H.compile} description={H.compileHelp} submitLabel={H.compileIt} canSubmit={!!title.trim()} wide
      onSubmit={async () => {
        setErr(null);
        try { const x = await api<{ id: string; number: string }>('POST', `/engineering/projects/${projectId}/handover/books`, { body: { title: title.trim(), note: note.trim() || null, scope: { sections: secs, disciplines: discs } } }); toast(fill(H.compiled, { n: x.number })); invalidate('engineering'); onClose(); navigate(`/eng/ho/${x.id}`); }
        /* the reason in the reader's words; the dialog keeps its own generic line out (the error is handled here) */
        catch (e) { setErr(engError(t, e)); throw shownError(e); }
      }}>
      {err && <Alert>{err}</Alert>}
      <TextField label={H.title} value={title} onChange={setTitle} maxLength={300} />
      <fieldset className="grid gap-1" data-scope-sections><legend className="mb-1 text-xs font-medium text-fg-2">{H.scopeSections}</legend>
        <div className="flex flex-wrap gap-3">{sections.map((s) => <label key={s} className="flex items-center gap-1 text-sm"><input type="checkbox" checked={secs.includes(s)} onChange={(e) => pick(secs, setSecs, s, e.target.checked)} /><bdi dir="ltr">{s}</bdi></label>)}</div></fieldset>
      <fieldset className="grid gap-1"><legend className="mb-1 text-xs font-medium text-fg-2">{H.scopeDisciplines}</legend>
        <div className="flex flex-wrap gap-3">{disciplines.map((s) => <label key={s} className="flex items-center gap-1 text-sm"><input type="checkbox" checked={discs.includes(s)} onChange={(e) => pick(discs, setDiscs, s, e.target.checked)} />{s}</label>)}</div></fieldset>
      <p className="text-2xs text-fg-3">{H.scopeHelp}</p>
      <TextField label={t.eng.note} value={note} onChange={setNote} optional maxLength={1000} />
    </FormDialog>
  );
}

/* ---------------------------------------------------------------- one handover book */
interface Book { id: string; number: string; title: string; state: 'compiled' | 'issued' | 'void'; compiledOn: string; issuedOn: string | null; recipient: string | null; note: string | null; lines: Line[]; missing: Line[]; files: number; bytes: number; version: number }
export function HandoverBookPage({ id }: { id: string }) {
  const { t, fmt } = useT();
  const E = t.eng; const H = E.ho;
  const toast = useToast();
  const r = useResource((signal) => api<{ project: { id: string; code: string; name: string; legalEntityId: string }; book: Book; can: { issue: boolean; void: boolean } }>('GET', `/engineering/handover/books/${id}`, { signal }), [id], ['engineering']);
  const moduleNav = useEngineeringNav(r.data?.project.id ?? null, 'handover');
  const [dialog, setDialog] = useState<'issue' | 'void' | null>(null);
  return (
    <Shell crumbs={[{ label: t.moduleNames.engineering, path: '/eng' }, { label: E.nav.handover, path: `/eng?project=${r.data?.project.id ?? ''}&view=handover` }, { label: r.data?.book.number ?? '…' }]} moduleNav={moduleNav}>
      <Loaded r={r}>{(d) => {
        const b = d.book;
        const sections = [...new Set(b.lines.map((l) => l.section))];
        return (
          <div className="grid gap-4" data-ho-book-page={b.number} data-state={b.state}>
            <CaseHero reference={<bdi dir="ltr">{b.number}</bdi>} kicker={H.bookKicker} title={b.title} chips={<Badge tone={BOOK_TONE[b.state]}>{H.states[b.state]}</Badge>}
              actions={<div className="flex flex-wrap gap-2 print:hidden">
                {d.can.issue && <Button size="sm" variant="primary" onClick={() => setDialog('issue')} data-ho-issue><Send className="size-3.5" />{H.issue}</Button>}
                <a className="inline-flex h-8 items-center gap-1 rounded-lg border border-line px-3 text-sm hover:bg-surface-2" href={`/api/v1/engineering/handover/books/${b.id}/zip`} data-ho-zip><Download className="size-3.5" />{H.zip}</a>
                <Button size="sm" variant="ghost" onClick={() => window.print()}><Printer className="size-3.5" />{E.print}</Button>
                {d.can.void && <Button size="sm" variant="ghost" onClick={() => setDialog('void')}><X className="size-3.5" />{H.void}</Button>}
              </div>}
              facts={<>
                <HeroFact label={H.compiledOn}><span className="num">{fmt.date(b.compiledOn)}</span></HeroFact>
                <HeroFact label={H.documents}><span className="num" data-ho-count>{fmt.num(b.lines.length)}</span></HeroFact>
                <HeroFact label={H.files}><span className="num">{fill(H.filesSize, { n: fmt.num(b.files), kb: fmt.num(Math.ceil(b.bytes / 1024)) })}</span></HeroFact>
                <HeroFact label={H.issuedTo}>{b.recipient ? <>{b.recipient}{fmt.sep}<span className="num">{b.issuedOn ? fmt.date(b.issuedOn) : ''}</span></> : '—'}</HeroFact>
              </>} />
            {b.missing.length > 0 && <Alert tone="warning"><span data-ho-book-missing>{fill(H.bookMissing, { n: fmt.num(b.missing.length) })}</span></Alert>}
            <Panel flush title={H.index} icon={<BookCheck className="size-4" />}>
              <table className="w-full text-sm" data-ho-index>
                <thead className="bg-surface-2 text-2xs text-fg-2"><tr className="[&>th]:px-3 [&>th]:py-1.5 [&>th]:text-start [&>th]:font-medium"><th>{H.section}</th><th>{H.number}</th><th>{H.title}</th><th>{E.cols.rev}</th><th>{E.code}</th><th className="hidden sm:table-cell">{H.files}</th></tr></thead>
                <tbody className="divide-y divide-line">{sections.map((s) => b.lines.filter((l) => l.section === s).map((l, i) => (
                  <tr key={l.documentId} className="[&>td]:px-3 [&>td]:py-1.5" data-ho-line={l.number}>
                    <td className="num text-xs" dir="ltr">{i === 0 ? s : ''}</td><td className="num whitespace-nowrap text-xs"><RowLink to={`/eng/doc/${l.documentId}`}><bdi dir="ltr">{l.number}</bdi></RowLink></td><td>{l.title}</td>
                    <td className="num text-xs" dir="ltr">{l.rev}</td><td className="text-xs">{l.code ?? '—'}</td>
                    <td className="hidden text-2xs text-fg-2 sm:table-cell">{(l.files ?? []).map((f) => <div key={f.id} title={f.sha256 ?? ''}>{f.name} <span className="num text-fg-3" dir="ltr">{f.sha256?.slice(0, 12)}</span></div>)}</td>
                  </tr>)))}</tbody>
              </table>
            </Panel>
            {b.missing.length > 0 && <Panel flush title={H.notReadyAtCompile}>
              <ul className="divide-y divide-line">{b.missing.map((m) => <li key={m.documentId} className="flex flex-wrap items-center gap-2 px-4 py-2 text-sm"><bdi className="num" dir="ltr">{m.number}</bdi><span className="text-fg-2">{m.title}</span><span className="ms-auto flex gap-1">{m.gaps.map((g) => <Badge key={g} tone={GAP_TONE[g]}>{H.gaps[g]}</Badge>)}</span></li>)}</ul>
            </Panel>}
            <PrintDocument title={H.printTitle} subtitle={`${d.project.code} — ${d.project.name}`} entityId={d.project.legalEntityId} reference={b.number}
              meta={[{ label: H.number, value: b.number, ltr: true }, { label: H.title, value: b.title }, { label: H.compiledOn, value: fmt.date(b.compiledOn) }, { label: H.documents, value: fmt.num(b.lines.length) }, { label: H.issuedTo, value: b.recipient ?? null }]}>
              <PrintSection title={H.index}>
                <table className="w-full border-collapse text-[10px]">
                  <thead><tr className="[&>th]:border [&>th]:border-black/40 [&>th]:px-1 [&>th]:py-0.5 [&>th]:text-start"><th>{H.section}</th><th>{H.number}</th><th>{H.title}</th><th>{E.cols.rev}</th><th>{E.code}</th><th>SHA-256</th></tr></thead>
                  <tbody>{b.lines.map((l) => <tr key={l.documentId} className="[&>td]:border [&>td]:border-black/40 [&>td]:px-1 [&>td]:py-0.5"><td dir="ltr">{l.section}</td><td dir="ltr">{l.number}</td><td>{l.title}</td><td dir="ltr">{l.rev}</td><td>{l.code ?? ''}</td><td dir="ltr" className="font-mono">{(l.files ?? []).map((f) => f.sha256?.slice(0, 16)).join(' ')}</td></tr>)}</tbody>
                </table>
              </PrintSection>
              <PrintSignatures boxes={[{ key: 'handed', title: H.printHandedBy, name: '', date: b.issuedOn ? fmt.date(b.issuedOn) : '' }, { key: 'received', title: H.printReceivedBy, name: b.recipient ?? '', date: '' }]} />
            </PrintDocument>
            {dialog === 'issue' && <IssueDialog onClose={() => setDialog(null)} onSubmit={async (recipient, issuedOn) => { await api('POST', `/engineering/handover/books/${b.id}/step`, { body: { step: 'issue', recipient, issuedOn, expectedVersion: b.version } }); toast(H.issued); invalidate('engineering'); }} />}
            {dialog === 'void' && <VoidDialog onClose={() => setDialog(null)} onSubmit={async (reason) => { await api('POST', `/engineering/handover/books/${b.id}/step`, { body: { step: 'void', reason, expectedVersion: b.version } }); invalidate('engineering'); }} />}
          </div>
        );
      }}</Loaded>
    </Shell>
  );
}

function IssueDialog({ onClose, onSubmit }: { onClose: () => void; onSubmit: (recipient: string, issuedOn: string) => Promise<void> }) {
  const { t } = useT();
  const H = t.eng.ho;
  const [recipient, setRecipient] = useState(''); const [on, setOn] = useState(new Date().toISOString().slice(0, 10));
  return (
    <FormDialog open onOpenChange={(o) => !o && onClose()} title={H.issue} description={H.issueHelp} submitLabel={H.issueIt} canSubmit={!!recipient.trim() && !!on}
      onSubmit={async () => { await onSubmit(recipient.trim(), on); onClose(); }}>
      <TextField label={H.recipient} value={recipient} onChange={setRecipient} maxLength={200} />
      <TextField label={H.issuedOn} type="date" value={on} onChange={setOn} dir="ltr" />
    </FormDialog>
  );
}
function VoidDialog({ onClose, onSubmit }: { onClose: () => void; onSubmit: (reason: string) => Promise<void> }) {
  const { t } = useT();
  const H = t.eng.ho;
  const [reason, setReason] = useState('');
  return (
    <FormDialog open onOpenChange={(o) => !o && onClose()} title={H.void} description={H.voidHelp} submitLabel={H.void} canSubmit={reason.trim().length >= 3}
      onSubmit={async () => { await onSubmit(reason.trim()); onClose(); }}>
      <TextField label={t.eng.q.why} value={reason} onChange={setReason} maxLength={500} large />
    </FormDialog>
  );
}
