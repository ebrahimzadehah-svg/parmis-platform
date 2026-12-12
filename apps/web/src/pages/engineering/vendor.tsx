/* Vendor documents and incoming transmittals, E-2a (ADR-089; docs/modules/ENGINEERING_DESIGN.md section 9). A package per
   purchase order with the documents its vendor owes (VDRL), what came in waiting in the holding area until document
   control accepts or refuses it, and the return of reviewed documents to the vendor. The counts and the rules are the
   server's (@pax/domain engineering-vendor). */
import { useState } from 'react';
import { Check, Inbox, Package, Plus, Send, Undo2, X } from 'lucide-react';
import { Badge, Button, CaseHero, cn, EmptyState, KpiTile, Panel } from '@pax/ui';
import { api } from '@/lib/api';
import { invalidate, useResource } from '@/lib/data';
import { fill, useT } from '@/lib/i18n';
import { navigate } from '@/lib/router';
import { RowLink } from '@/lib/row-link';
import { useEngineeringNav } from '@/lib/engineering-nav';
import { Alert, FormDialog, SelectField, TextField, useToast } from '@/lib/ui';
import { Shell } from '@/shell/shell';
import { FileChips, FilesInput } from '../forms/files';
import type { FileMeta } from '@/lib/files';
import { Loaded } from '../common';
import { codeLabel, codeTone, DocumentDialog, engError, type CodeDef, type Settings } from './engineering';

type Sender = 'vendor' | 'subcontractor' | 'client' | 'consultant';
type Purpose = 'IFI' | 'IFR' | 'IFA' | 'IFC' | 'ABD';
interface PackageStatus { required: number; received: number; missingLate: number; receivedLate: number; holding: number; inReview: number; resubmitOverdue: number }
interface Pkg { id: string; number: string; supplier: string; title: string; discipline: string; critical: boolean; orderedOn: string | null; resubmitDays: number | null; state: 'open' | 'closed'; version: number }
interface VdrlDoc {
  documentId: string; number: string; vendorNumber: string | null; title: string; docType: string; plannedOn: string | null; firstReceivedOn: string | null; cancelled: boolean;
  holding: boolean; inReview: boolean; awaitingReturn: boolean; toReturn: { revisionId: string; rev: string; what: 'ours' | 'client'; code: string } | null; withClient: boolean; clientCode: string | null; resubmitDueOn: string | null; resubmitted: boolean; lastCode: string | null; lastState: string | null; ourCode: string | null; current: string | null; lateDays: number; resubmitOverdue: boolean;
}
interface HoldLine { lineId: string; incomingId: string; incomingNumber: string; sender: string; receivedOn: string; documentId: string | null; number: string; title: string; code: string; purpose: Purpose }
const todayIso = () => new Date().toISOString().slice(0, 10);

/* the server's line issues ("2:not-theirs") in the reader's words */
function useIssueText() {
  const { t, fmt } = useT();
  const V = t.eng.v;
  return (e: unknown) => {
    const xs = ((e as { errors?: { message: string }[] }).errors ?? []).map((i) => i.message);
    const said = xs.map((m) => { const [n, code] = m.includes(':') ? m.split(':') : ['', m]; const txt = (V.issues as Record<string, string>)[code ?? ''] ?? (t.eng.issues as Record<string, string>)[code ?? '']; return txt ? (n && /^\d+$/.test(n) ? fill(V.lineIssue, { n: fmt.num(Number(n)), t: txt }) : txt) : null; }).filter(Boolean);
    return said.length ? said.join(' ') : engError(t, e);
  };
}

/* ---------------------------------------------------------------- the packages of a project */
export function PackagesView({ projectId }: { projectId: string }) {
  const { t, fmt } = useT();
  const V = t.eng.v;
  const r = useResource((signal) => api<{ items: (Pkg & { status: PackageStatus })[]; can: { manage: boolean } }>('GET', `/engineering/projects/${projectId}/packages`, { signal }), [projectId], ['engineering']);
  const [creating, setCreating] = useState(false);
  return (
    <Loaded r={r}>{(d) => {
      const sum = (k: keyof PackageStatus) => d.items.reduce((n, x) => n + x.status[k], 0);
      return (
        <div className="grid gap-4" data-packages>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
            <KpiTile label={V.k.required} value={fmt.num(sum('required'))} />
            <KpiTile label={V.k.late} value={<span data-figure="late">{fmt.num(sum('missingLate'))}</span>} tone={sum('missingLate') ? 'danger' : undefined} sub={fill(V.k.lateSub, { n: fmt.num(sum('receivedLate')) })} />
            <KpiTile label={V.k.holding} value={<span data-figure="holding">{fmt.num(sum('holding'))}</span>} onClick={() => navigate('/eng', { project: projectId, view: 'incoming' })} />
            <KpiTile label={V.k.inReview} value={<span data-figure="in-review">{fmt.num(sum('inReview'))}</span>} />
            <KpiTile label={V.k.overdue} value={<span data-figure="overdue">{fmt.num(sum('resubmitOverdue'))}</span>} tone={sum('resubmitOverdue') ? 'warning' : undefined} />
          </div>
          <Panel flush title={V.packages} meta={fmt.num(d.items.length)} actions={d.can.manage ? <Button size="sm" variant="primary" onClick={() => setCreating(true)} data-new-package><Plus className="size-3.5" />{V.newPackage}</Button> : undefined}>
            {d.items.length === 0 ? <EmptyState title={V.noPackages} /> : (
              <div className="overflow-x-auto scroll-thin"><table className="w-full min-w-[820px] text-sm">
                <thead className="bg-surface-2 text-2xs text-fg-2"><tr className="[&>th]:px-3 [&>th]:py-1.5 [&>th]:text-start [&>th]:font-medium">
                  <th>{V.number}</th><th>{V.supplier}</th><th>{V.title}</th><th className="text-end">{V.k.required}</th><th className="text-end">{V.k.received}</th><th className="text-end">{V.k.late}</th><th className="text-end">{V.k.inReview}</th><th className="text-end">{V.k.overdue}</th>
                </tr></thead>
                <tbody className="divide-y divide-line">{d.items.map((x) => (
                  <tr key={x.id} className="cursor-pointer hover:bg-surface-2/60 [&>td]:px-3 [&>td]:py-1.5" onClick={() => navigate(`/eng/pkg/${x.id}`)} data-package={x.number}>
                    <td className="num whitespace-nowrap text-xs" dir="ltr"><RowLink to={`/eng/pkg/${x.id}`}>{x.number}</RowLink></td>
                    <td>{x.supplier}{x.critical && <span className="ms-2"><Badge tone="warning">{V.critical}</Badge></span>}{x.state === 'closed' && <span className="ms-2"><Badge tone="neutral">{V.closed}</Badge></span>}</td>
                    <td className="text-fg-2">{x.title}</td>
                    <td className="num text-end text-xs">{fmt.num(x.status.required)}</td><td className="num text-end text-xs">{fmt.num(x.status.received)}</td>
                    <td className={cn('num text-end text-xs', x.status.missingLate && 'font-medium text-danger')}>{fmt.num(x.status.missingLate)}</td>
                    <td className="num text-end text-xs">{fmt.num(x.status.inReview)}</td>
                    <td className={cn('num text-end text-xs', x.status.resubmitOverdue && 'font-medium text-warning')}>{fmt.num(x.status.resubmitOverdue)}</td>
                  </tr>))}</tbody>
              </table></div>
            )}
          </Panel>
          {creating && <PackageDialog projectId={projectId} onClose={() => setCreating(false)} />}
        </div>
      );
    }}</Loaded>
  );
}

function PackageDialog({ projectId, pkg, onClose }: { projectId: string; pkg?: Pkg; onClose: () => void }) {
  const { t } = useT();
  const E = t.eng; const V = E.v;
  const [number, setNumber] = useState(pkg?.number ?? ''); const [supplier, setSupplier] = useState(pkg?.supplier ?? ''); const [title, setTitle] = useState(pkg?.title ?? '');
  const [discipline, setDiscipline] = useState(pkg?.discipline ?? 'ME'); const [critical, setCritical] = useState(pkg?.critical ?? false);
  const [orderedOn, setOrderedOn] = useState(pkg?.orderedOn ?? ''); const [days, setDays] = useState(pkg?.resubmitDays ? String(pkg.resubmitDays) : '');
  const body = { number: number.trim(), supplier: supplier.trim(), title: title.trim(), discipline, critical, orderedOn: orderedOn || null, resubmitDays: days ? Number(days) : null };
  return (
    <FormDialog open onOpenChange={(o) => !o && onClose()} title={pkg ? V.editPackage : V.newPackage} submitLabel={t.common.save} canSubmit={!!body.number && !!body.supplier && !!body.title}
      onSubmit={async () => {
        if (pkg) await api('PUT', `/engineering/packages/${pkg.id}`, { body: { ...body, expectedVersion: pkg.version } });
        else { const x = await api<{ id: string }>('POST', `/engineering/projects/${projectId}/packages`, { body }); navigate(`/eng/pkg/${x.id}`); }
        invalidate('engineering'); onClose();
      }}>
      <div className="grid gap-3 sm:grid-cols-2">
        <TextField label={V.number} value={number} onChange={setNumber} dir="ltr" maxLength={60} />
        <TextField label={V.supplier} value={supplier} onChange={setSupplier} maxLength={200} />
      </div>
      <TextField label={V.title} value={title} onChange={setTitle} maxLength={300} />
      <div className="grid gap-3 sm:grid-cols-3">
        <TextField label={E.discipline} value={discipline} onChange={(v) => setDiscipline(v.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 10))} dir="ltr" />
        <TextField label={V.orderedOn} type="date" value={orderedOn} onChange={setOrderedOn} dir="ltr" optional />
        <TextField label={V.resubmitDays} hint={V.resubmitDaysHelp} value={days} onChange={(v) => setDays(v.replace(/\D/g, '').slice(0, 3))} inputMode="numeric" dir="ltr" optional />
      </div>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={critical} onChange={(e) => setCritical(e.target.checked)} />{V.critical} <span className="text-2xs text-fg-3">{V.criticalHelp}</span></label>
    </FormDialog>
  );
}

/* ---------------------------------------------------------------- one package */
export function PackagePage({ id }: { id: string }) {
  const { t, fmt, lang } = useT();
  const E = t.eng; const V = E.v;
  const r = useResource((signal) => api<{ project: { id: string; code: string; name: string }; package: Pkg; status: PackageStatus; documents: VdrlDoc[]; incoming: { id: string; number: string; theirNumber: string | null; receivedOn: string }[]; returns: { id: string; number: string; sentOn: string; dueOn: string | null }[]; settings: Settings; can: { manage: boolean; review: boolean; send: boolean } }>('GET', `/engineering/packages/${id}`, { signal }), [id], ['engineering']);
  const moduleNav = useEngineeringNav(r.data?.project.id ?? null, 'packages');
  const [adding, setAdding] = useState(false); const [editing, setEditing] = useState(false); const [receiving, setReceiving] = useState(false); const [giving, setGiving] = useState(false);
  return (
    <Shell crumbs={[{ label: t.moduleNames.engineering, path: '/eng' }, { label: V.packages, path: `/eng?project=${r.data?.project.id ?? ''}&view=packages` }, { label: r.data?.package.number ?? '…' }]} moduleNav={moduleNav}>
      <Loaded r={r}>{(d) => {
        const p = d.package;
        const ready = d.documents.filter((x) => x.awaitingReturn);
        return (
          <div className="grid gap-4" data-eng-package={p.number}>
            <CaseHero reference={<bdi dir="ltr">{p.number}</bdi>} kicker={`${p.discipline} · ${p.supplier}`} title={p.title}
              chips={<span className="flex gap-1">{p.critical && <Badge tone="warning">{V.critical}</Badge>}<Badge tone={p.state === 'open' ? 'info' : 'neutral'}>{p.state === 'open' ? V.open : V.closed}</Badge></span>}
              actions={<div className="flex flex-wrap gap-2">
                {d.can.manage && p.state === 'open' && <Button size="sm" onClick={() => setReceiving(true)} data-receive><Inbox className="size-3.5" />{V.register}</Button>}
                {d.can.send && ready.length > 0 && <Button size="sm" variant="primary" onClick={() => setGiving(true)} data-give-back><Undo2 className="size-3.5" />{V.giveBack}</Button>}
                {d.can.manage && <Button size="sm" variant="ghost" onClick={() => setEditing(true)}>{V.editPackage}</Button>}
              </div>}
              facts={<dl className="grid grid-cols-2 gap-x-6 gap-y-1 text-xs sm:grid-cols-4">
                <div><dt className="text-fg-3">{E.project}</dt><dd>{d.project.code} — {d.project.name}</dd></div>
                <div><dt className="text-fg-3">{V.orderedOn}</dt><dd className="num">{p.orderedOn ? fmt.date(p.orderedOn) : '—'}</dd></div>
                <div><dt className="text-fg-3">{V.resubmitDays}</dt><dd className="num">{(p.resubmitDays ?? d.settings.resubmitDays) === null ? '—' : fmt.num((p.resubmitDays ?? d.settings.resubmitDays)!)}</dd></div>
                <div><dt className="text-fg-3">{V.k.received}</dt><dd className="num" data-received>{fill(V.ofRequired, { a: fmt.num(d.status.received), n: fmt.num(d.status.required) })}</dd></div>
              </dl>} />
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <KpiTile label={V.k.late} value={<span data-figure="late">{fmt.num(d.status.missingLate)}</span>} tone={d.status.missingLate ? 'danger' : undefined} sub={fill(V.k.lateSub, { n: fmt.num(d.status.receivedLate) })} />
              <KpiTile label={V.k.holding} value={<span data-figure="holding">{fmt.num(d.status.holding)}</span>} />
              <KpiTile label={V.k.inReview} value={<span data-figure="in-review">{fmt.num(d.status.inReview)}</span>} />
              <KpiTile label={V.k.overdue} value={<span data-figure="overdue">{fmt.num(d.status.resubmitOverdue)}</span>} tone={d.status.resubmitOverdue ? 'warning' : undefined} />
            </div>
            <Panel flush title={V.vdrl} meta={fmt.num(d.documents.length)} actions={d.can.manage ? <Button size="sm" onClick={() => setAdding(true)} data-add-vdrl><Plus className="size-3.5" />{V.addDoc}</Button> : undefined}>
              {d.documents.length === 0 ? <EmptyState title={V.noVdrl} /> : (
                <div className="overflow-x-auto scroll-thin"><table className="w-full min-w-[900px] text-sm" data-vdrl>
                  <thead className="bg-surface-2 text-2xs text-fg-2"><tr className="[&>th]:px-3 [&>th]:py-1.5 [&>th]:text-start [&>th]:font-medium">
                    <th>{V.cols.number}</th><th>{V.cols.title}</th><th>{V.cols.planned}</th><th>{V.cols.received}</th><th>{V.cols.rev}</th><th>{V.cols.ourCode}</th><th>{V.cols.resubmit}</th>
                  </tr></thead>
                  <tbody className="divide-y divide-line">{d.documents.map((x) => (
                    <tr key={x.documentId} className={cn('[&>td]:px-3 [&>td]:py-1.5', x.cancelled && 'text-fg-3 line-through')} data-vdrl-doc={x.number}>
                      <td className="num whitespace-nowrap text-xs" dir="ltr"><RowLink to={`/eng/doc/${x.documentId}`}>{x.number}</RowLink>{x.vendorNumber && <div className="text-2xs text-fg-3">{x.vendorNumber}</div>}</td>
                      <td>{x.title}</td>
                      <td className="num text-xs">{x.plannedOn ? fmt.date(x.plannedOn) : '—'}</td>
                      <td className="num text-xs">{x.firstReceivedOn ? fmt.date(x.firstReceivedOn) : <span className="text-fg-3">{V.missing}</span>}{x.lateDays > 0 && <span className="ms-1" data-late={x.lateDays}><Badge tone={x.firstReceivedOn ? 'warning' : 'danger'}>{fill(V.lateDays, { n: fmt.num(x.lateDays) })}</Badge></span>}</td>
                      <td className="text-xs">{x.lastCode ? <><bdi className="num" dir="ltr">{x.lastCode}</bdi> · {x.holding ? V.intake.pending : x.inReview ? V.inReview : x.toReturn?.what === 'client' ? <span data-client-back>{V.clientBack} · {V.toReturn}</span> : x.awaitingReturn ? V.toReturn : x.withClient ? <span data-with-client>{V.withClient}</span> : x.lastState === 'issued' ? V.returnedState : (E.states as Record<string, string>)[x.lastState ?? ''] ?? x.lastState}</> : x.holding ? V.intake.pending : '—'}</td>
                      <td>{x.ourCode ? <span data-our-code={x.ourCode}><Badge tone={codeTone(d.settings.codes, x.ourCode)}>{codeLabel(d.settings.codes, x.ourCode, lang)}</Badge></span> : '—'}
                        {/* E-2g: the client's code, which decides */}
                        {x.clientCode && <span className="mt-1 flex items-center gap-1 text-2xs text-fg-2" data-client-code={x.clientCode}>{E.cols.client}: <Badge tone={codeTone(d.settings.codes, x.clientCode)}>{codeLabel(d.settings.codes, x.clientCode, lang)}</Badge></span>}</td>
                      <td className={cn('num text-xs', x.resubmitOverdue && 'font-medium text-warning')}>{x.resubmitDueOn && !x.resubmitted ? <>{fmt.date(x.resubmitDueOn)}{x.resubmitOverdue && <span className="ms-1" data-resubmit-overdue><Badge tone="warning">{V.overdue}</Badge></span>}</> : '—'}</td>
                    </tr>))}</tbody>
                </table></div>
              )}
            </Panel>
            <div className="grid gap-4 lg:grid-cols-2">
              <Panel title={V.incoming} icon={<Inbox className="size-4" />}>
                {d.incoming.length === 0 ? <p className="text-sm text-fg-2">{V.noIncoming}</p> : <ul className="flex flex-col gap-1 text-sm">{d.incoming.map((x) => <li key={x.id}><RowLink to={`/eng/in/${x.id}`} className="num"><bdi dir="ltr">{x.number}</bdi></RowLink>{fmt.sep}<span className="num text-fg-2">{fmt.date(x.receivedOn)}</span>{x.theirNumber && <span className="ms-1 text-fg-3" dir="ltr">{x.theirNumber}</span>}</li>)}</ul>}
              </Panel>
              <Panel title={V.returns} icon={<Send className="size-4" />}>
                {d.returns.length === 0 ? <p className="text-sm text-fg-2">{V.noReturns}</p> : <ul className="flex flex-col gap-1 text-sm" data-returns>{d.returns.map((x) => <li key={x.id}><RowLink to={`/eng/tr/${x.id}`} className="num"><bdi dir="ltr">{x.number}</bdi></RowLink>{fmt.sep}<span className="num text-fg-2">{fmt.date(x.sentOn)}</span>{x.dueOn && <span className="ms-1 text-2xs text-fg-3">{fill(V.resubmitBy, { d: fmt.date(x.dueOn) })}</span>}</li>)}</ul>}
              </Panel>
            </div>
            {adding && <DocumentDialog projectId={d.project.id} register={{ disciplines: [...new Set([p.discipline, 'GN', 'CV', 'ST', 'ME', 'EL', 'IC'])], docTypes: ['vendor-document', 'drawing', 'datasheet', 'calculation', 'procedure', 'list', 'report', 'other'], settings: d.settings }} pkg={{ id: p.id, discipline: p.discipline }} onClose={() => setAdding(false)} />}
            {editing && <PackageDialog projectId={d.project.id} pkg={p} onClose={() => setEditing(false)} />}
            {receiving && <IncomingDialog projectId={d.project.id} preset={{ kind: 'vendor', packageId: p.id, sender: p.supplier }} onClose={() => setReceiving(false)} />}
            {giving && <ReturnDialog pkg={p} ready={ready} codes={d.settings.codes} onClose={() => setGiving(false)} />}
          </div>
        );
      }}</Loaded>
    </Shell>
  );
}

function ReturnDialog({ pkg, ready, codes, onClose }: { pkg: Pkg; ready: VdrlDoc[]; codes: CodeDef[]; onClose: () => void }) {
  const { t, lang } = useT();
  const E = t.eng; const V = E.v;
  const toast = useToast();
  const issueText = useIssueText();
  const [picked, setPicked] = useState<string[] | null>(null);
  const [sentOn, setSentOn] = useState(todayIso()); const [via, setVia] = useState('email'); const [note, setNote] = useState('');
  const [err, setErr] = useState<string | null>(null);
  /* E-2g: what goes back now: our code, or the client's answer (the deciding code) */
  const rows = ready.filter((x) => x.toReturn).map((x) => ({ doc: x, rev: x.toReturn! }));
  const chosen = picked ?? rows.map((x) => x.rev.revisionId);
  return (
    <FormDialog open onOpenChange={(o) => !o && onClose()} title={V.giveBack} description={fill(V.giveBackHelp, { s: pkg.supplier })} submitLabel={V.send} canSubmit={chosen.length > 0} wide
      onSubmit={async () => {
        try { const x = await api<{ id: string; number: string }>('POST', `/engineering/packages/${pkg.id}/return`, { body: { revisionIds: chosen, sentOn, via, note: note.trim() || null } }); toast(fill(V.returned, { n: x.number })); invalidate('engineering'); onClose(); }
        catch (e) { setErr(issueText(e)); throw e; }
      }}>
      {err && <Alert>{err}</Alert>}
      <fieldset className="grid gap-1" data-return-lines><legend className="mb-1 text-xs font-medium text-fg-2">{E.lines}</legend>
        {rows.map(({ doc, rev }) => (
          <label key={rev.revisionId} className="flex flex-wrap items-center gap-2 text-sm" data-return-line={doc.number}><input type="checkbox" checked={chosen.includes(rev.revisionId)} onChange={(e) => setPicked(e.target.checked ? [...chosen, rev.revisionId] : chosen.filter((y) => y !== rev.revisionId))} />
            <bdi className="num" dir="ltr">{doc.number}</bdi> · {fill(E.rev, { c: rev.rev })} <Badge tone={codeTone(codes, rev.code)}>{codeLabel(codes, rev.code, lang)}</Badge>{rev.what === 'client' && <span className="text-2xs text-fg-2" data-client-answer>{V.clientBack}</span>}</label>))}
      </fieldset>
      <div className="grid gap-3 sm:grid-cols-2">
        <TextField label={E.sentOn} type="date" value={sentOn} onChange={setSentOn} dir="ltr" />
        <SelectField label={E.via} value={via} onChange={setVia} options={Object.entries(E.vias).filter(([value]) => value !== 'pax').map(([value, label]) => ({ value, label }))} />
      </div>
      <TextField label={E.note} value={note} onChange={setNote} optional maxLength={1000} />
    </FormDialog>
  );
}

/* ---------------------------------------------------------------- what came in, and the holding area */
export function IncomingView({ projectId }: { projectId: string }) {
  const { t, fmt } = useT();
  const V = t.eng.v;
  const r = useResource((signal) => api<{ items: { id: string; number: string; senderKind: Sender; sender: string; theirNumber: string | null; receivedOn: string; package: { id: string; number: string } | null; lines: number; pending: number; refused: number }[]; holding: HoldLine[]; packages: { id: string; number: string; supplier: string }[]; can: { manage: boolean } }>('GET', `/engineering/projects/${projectId}/incoming`, { signal }), [projectId], ['engineering']);
  const [receiving, setReceiving] = useState(false);
  return (
    <Loaded r={r}>{(d) => (
      <div className="grid gap-4" data-incoming>
        <Panel title={V.holding} icon={<Inbox className="size-4" />} meta={fmt.num(d.holding.length)} actions={d.can.manage ? <Button size="sm" variant="primary" onClick={() => setReceiving(true)} data-register-incoming><Plus className="size-3.5" />{V.register}</Button> : undefined}>
          <p className="mb-2 text-xs text-fg-2">{V.holdingHelp}</p>
          {d.holding.length === 0 ? <p className="text-sm text-fg-2" data-holding-empty>{V.holdingEmpty}</p> : <HoldingList lines={d.holding} canManage={d.can.manage} />}
        </Panel>
        <Panel flush title={V.incoming} meta={fmt.num(d.items.length)}>
          {d.items.length === 0 ? <EmptyState title={V.noIncoming} /> : (
            <div className="overflow-x-auto scroll-thin"><table className="w-full min-w-[720px] text-sm" data-incoming-list>
              <thead className="bg-surface-2 text-2xs text-fg-2"><tr className="[&>th]:px-3 [&>th]:py-1.5 [&>th]:text-start [&>th]:font-medium"><th>{V.cols.inNumber}</th><th>{V.senderKind}</th><th>{V.sender}</th><th>{V.receivedOn}</th><th>{V.package}</th><th>{V.lines}</th></tr></thead>
              <tbody className="divide-y divide-line">{d.items.map((x) => (
                <tr key={x.id} className="cursor-pointer hover:bg-surface-2/60 [&>td]:px-3 [&>td]:py-1.5" onClick={() => navigate(`/eng/in/${x.id}`)} data-incoming-row={x.number}>
                  <td className="num whitespace-nowrap text-xs" dir="ltr"><RowLink to={`/eng/in/${x.id}`}>{x.number}</RowLink>{x.theirNumber && <div className="text-2xs text-fg-3">{x.theirNumber}</div>}</td>
                  <td className="text-xs">{V.senders[x.senderKind]}</td><td>{x.sender}</td><td className="num text-xs">{fmt.date(x.receivedOn)}</td>
                  <td className="num text-xs">{x.package ? <bdi dir="ltr">{x.package.number}</bdi> : '—'}</td>
                  <td className="text-xs">{fmt.num(x.lines)}{x.pending > 0 && <span className="ms-2"><Badge tone="info">{fill(V.nPending, { n: fmt.num(x.pending) })}</Badge></span>}{x.refused > 0 && <span className="ms-2"><Badge tone="danger">{fill(V.nRefused, { n: fmt.num(x.refused) })}</Badge></span>}</td>
                </tr>))}</tbody>
            </table></div>
          )}
        </Panel>
        {receiving && <IncomingDialog projectId={projectId} packages={d.packages} onClose={() => setReceiving(false)} />}
      </div>
    )}</Loaded>
  );
}

function HoldingList({ lines, canManage }: { lines: HoldLine[]; canManage: boolean }) {
  const { t, fmt } = useT();
  const E = t.eng; const V = E.v;
  const toast = useToast();
  const issueText = useIssueText();
  const [refusing, setRefusing] = useState<HoldLine | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const accept = async (l: HoldLine) => {
    setErr(null);
    try { await api('POST', `/engineering/incoming/lines/${l.lineId}/intake`, { body: { decision: 'accept' } }); toast(V.accepted); invalidate('engineering'); } catch (e) { setErr(issueText(e)); }
  };
  return (
    <>
      {err && <div className="mb-2"><Alert>{err}</Alert></div>}
      <ul className="divide-y divide-line" data-holding>{lines.map((l) => (
        <li key={l.lineId} className="flex flex-wrap items-center gap-2 py-2 text-sm" data-hold={`${l.number}:${l.code}`}>
          <bdi className="num" dir="ltr">{l.number}</bdi><span>{fill(E.rev, { c: l.code })}</span><span className="text-fg-2">{l.title}</span>
          <span className="text-2xs text-fg-3"><RowLink to={`/eng/in/${l.incomingId}`}><bdi dir="ltr">{l.incomingNumber}</bdi></RowLink>{fmt.sep}{l.sender}{fmt.sep}<span className="num">{fmt.date(l.receivedOn)}</span>{!l.documentId && <>{fmt.sep}<Badge tone="neutral">{V.newDocument}</Badge></>}</span>
          {canManage && <span className="ms-auto flex gap-2"><Button size="sm" onClick={() => void accept(l)} data-accept><Check className="size-3.5" />{V.accept}</Button><Button size="sm" variant="ghost" onClick={() => setRefusing(l)} data-refuse><X className="size-3.5" />{V.refuse}</Button></span>}
        </li>))}</ul>
      {refusing && <RefuseDialog line={refusing} onClose={() => setRefusing(null)} />}
    </>
  );
}

function RefuseDialog({ line, onClose }: { line: { lineId: string; number: string; code: string }; onClose: () => void }) {
  const { t } = useT();
  const V = t.eng.v;
  const [reason, setReason] = useState('');
  return (
    <FormDialog open onOpenChange={(o) => !o && onClose()} title={fill(V.refuseTitle, { n: line.number, c: line.code })} description={V.refuseHelp} submitLabel={V.refuse} canSubmit={reason.trim().length >= 3}
      onSubmit={async () => { await api('POST', `/engineering/incoming/lines/${line.lineId}/intake`, { body: { decision: 'refuse', reason: reason.trim() } }); invalidate('engineering'); onClose(); }}>
      <TextField label={V.reason} value={reason} onChange={setReason} maxLength={500} large />
    </FormDialog>
  );
}

interface DraftLine { key: number; documentId: string; number: string; title: string; code: string; purpose: Purpose; fileIds: string[] }
function IncomingDialog({ projectId, packages, preset, onClose }: { projectId: string; packages?: { id: string; number: string; supplier: string }[]; preset?: { kind: Sender; packageId: string; sender: string }; onClose: () => void }) {
  const { t } = useT();
  const E = t.eng; const V = E.v;
  const toast = useToast();
  const issueText = useIssueText();
  const reg = useResource((signal) => api<{ items: { id: string; number: string; title: string; originator: string; packageId: string | null; status: string }[] }>('GET', `/engineering/projects/${projectId}/documents`, { signal }), [projectId], ['engineering']);
  const [kind, setKind] = useState<Sender>(preset?.kind ?? 'vendor');
  const [packageId, setPackageId] = useState(preset?.packageId ?? packages?.[0]?.id ?? '');
  const [sender, setSender] = useState(preset?.sender ?? packages?.[0]?.supplier ?? '');
  const [theirNumber, setTheirNumber] = useState(''); const [receivedOn, setReceivedOn] = useState(todayIso()); const [note, setNote] = useState('');
  const [lines, setLines] = useState<DraftLine[]>([{ key: 1, documentId: '', number: '', title: '', code: '', purpose: 'IFA', fileIds: [] }]);
  const [meta, setMeta] = useState<Record<string, FileMeta>>({});
  const [err, setErr] = useState<string | null>(null);
  const byPackage = kind === 'vendor' || kind === 'subcontractor';
  /* the documents of the sender's side: the package's, or the client's own */
  const docs = (reg.data?.items ?? []).filter((x) => x.status === 'active' && (byPackage ? x.packageId === packageId : x.originator === 'client'));
  const set = (k: number, p: Partial<DraftLine>) => setLines((ls) => ls.map((l) => (l.key === k ? { ...l, ...p } : l)));
  const ok = !!sender.trim() && (!byPackage || !!packageId) && lines.length > 0 && lines.every((l) => l.code.trim() && l.fileIds.length && (l.documentId || (l.number.trim() && l.title.trim())));
  return (
    <FormDialog open onOpenChange={(o) => !o && onClose()} title={V.register} submitLabel={V.registerIt} canSubmit={ok} wide
      onSubmit={async () => {
        setErr(null);
        try {
          const x = await api<{ id: string; number: string }>('POST', `/engineering/projects/${projectId}/incoming`, { body: { senderKind: kind, packageId: byPackage ? packageId : null, sender: sender.trim(), theirNumber: theirNumber.trim() || null, receivedOn, note: note.trim() || null,
            lines: lines.map((l) => ({ documentId: l.documentId || null, number: l.documentId ? null : l.number.trim(), title: l.documentId ? null : l.title.trim(), code: l.code.trim().toUpperCase(), purpose: l.purpose, fileIds: l.fileIds })) } });
          toast(fill(V.registered, { n: x.number })); invalidate('engineering'); onClose();
        } catch (e) { setErr(issueText(e)); throw e; }
      }}>
      {err && <Alert>{err}</Alert>}
      <div className="grid gap-3 sm:grid-cols-2">
        <SelectField label={V.senderKind} value={kind} onChange={(v) => setKind(v as Sender)} options={(Object.entries(V.senders) as [Sender, string][]).filter(([k]) => !preset || k === preset.kind).map(([value, label]) => ({ value, label }))} />
        {byPackage && packages && !preset && <SelectField label={V.package} value={packageId} onChange={(v) => { setPackageId(v); setSender(packages.find((p) => p.id === v)?.supplier ?? sender); }} options={[{ value: '', label: V.pickPackage }, ...packages.map((p) => ({ value: p.id, label: `${p.number} — ${p.supplier}` }))]} />}
        <TextField label={V.sender} value={sender} onChange={setSender} maxLength={200} />
        <TextField label={V.theirNumber} value={theirNumber} onChange={setTheirNumber} dir="ltr" optional maxLength={80} />
        <TextField label={V.receivedOn} type="date" value={receivedOn} onChange={setReceivedOn} dir="ltr" />
      </div>
      <div className="grid gap-3" data-incoming-lines>
        {lines.map((l, i) => (
          <fieldset key={l.key} className="grid gap-2 rounded-lg border border-line p-3" data-incoming-line={i + 1}>
            <legend className="px-1 text-xs font-medium text-fg-2">{fill(V.lineN, { n: String(i + 1) })}</legend>
            <SelectField label={V.document} value={l.documentId} onChange={(v) => set(l.key, { documentId: v })} options={[{ value: '', label: V.newDocument }, ...docs.map((x) => ({ value: x.id, label: `${x.number} — ${x.title}` }))]} />
            {!l.documentId && <div className="grid gap-2 sm:grid-cols-2"><TextField label={V.docNumber} value={l.number} onChange={(v) => set(l.key, { number: v.toUpperCase() })} dir="ltr" maxLength={80} /><TextField label={V.docTitle} value={l.title} onChange={(v) => set(l.key, { title: v })} maxLength={300} /></div>}
            <div className="grid gap-2 sm:grid-cols-2">
              <TextField label={V.code} value={l.code} onChange={(v) => set(l.key, { code: v.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 3) })} dir="ltr" />
              <SelectField label={V.purpose} value={l.purpose} onChange={(v) => set(l.key, { purpose: v as Purpose })} options={Object.entries(E.purposes).map(([value, label]) => ({ value, label }))} />
            </div>
            <div><p className="mb-1 text-xs font-medium text-fg-2">{V.files}</p><FilesInput value={l.fileIds} onChange={(ids) => set(l.key, { fileIds: ids })} meta={meta} onMeta={(m) => setMeta((x) => ({ ...x, [m.id]: m }))} max={30} compact /></div>
            {lines.length > 1 && <Button size="sm" variant="ghost" onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))}><X className="size-3.5" />{V.removeLine}</Button>}
          </fieldset>))}
        <Button size="sm" variant="secondary" onClick={() => setLines((ls) => [...ls, { key: Math.max(...ls.map((x) => x.key)) + 1, documentId: '', number: '', title: '', code: '', purpose: 'IFA', fileIds: [] }])} data-add-line><Plus className="size-3.5" />{V.addLine}</Button>
      </div>
      <TextField label={E.note} value={note} onChange={setNote} optional maxLength={1000} />
    </FormDialog>
  );
}

/* ---------------------------------------------------------------- one incoming transmittal */
export function IncomingPage({ id }: { id: string }) {
  const { t, fmt } = useT();
  const E = t.eng; const V = E.v;
  const r = useResource((signal) => api<{ project: { id: string; code: string; name: string }; incoming: { id: string; number: string; senderKind: Sender; sender: string; theirNumber: string | null; receivedOn: string; note: string | null; package: { id: string; number: string; supplier: string } | null };
    lines: { id: string; seq: number; documentId: string | null; number: string; title: string; code: string; purpose: Purpose; intake: 'pending' | 'accepted' | 'refused'; reason: string | null; revisionId: string | null; files: FileMeta[] }[]; can: { manage: boolean } }>('GET', `/engineering/incoming/${id}`, { signal }), [id], ['engineering']);
  const moduleNav = useEngineeringNav(r.data?.project.id ?? null, 'incoming');
  const toast = useToast();
  const issueText = useIssueText();
  const [refusing, setRefusing] = useState<{ lineId: string; number: string; code: string } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  return (
    <Shell crumbs={[{ label: t.moduleNames.engineering, path: '/eng' }, { label: E.nav.incoming, path: `/eng?project=${r.data?.project.id ?? ''}&view=incoming` }, { label: r.data?.incoming.number ?? '…' }]} moduleNav={moduleNav}>
      <Loaded r={r}>{(d) => {
        const x = d.incoming;
        return (
          <div className="grid gap-4" data-eng-incoming={x.number}>
            <CaseHero reference={<bdi dir="ltr">{x.number}</bdi>} kicker={V.senders[x.senderKind]} title={x.sender}
              chips={<Badge tone="neutral">{fill(V.nLines, { n: fmt.num(d.lines.length) })}</Badge>}
              facts={<dl className="grid grid-cols-2 gap-x-6 gap-y-1 text-xs sm:grid-cols-4">
                <div><dt className="text-fg-3">{V.receivedOn}</dt><dd className="num">{fmt.date(x.receivedOn)}</dd></div>
                <div><dt className="text-fg-3">{V.theirNumber}</dt><dd dir="ltr">{x.theirNumber ?? '—'}</dd></div>
                <div><dt className="text-fg-3">{V.package}</dt><dd>{x.package ? <RowLink to={`/eng/pkg/${x.package.id}`}><bdi dir="ltr">{x.package.number}</bdi></RowLink> : '—'}</dd></div>
                <div><dt className="text-fg-3">{E.project}</dt><dd>{d.project.code} — {d.project.name}</dd></div>
              </dl>} />
            {x.note && <p className="text-sm text-fg-2">{x.note}</p>}
            {err && <Alert>{err}</Alert>}
            <Panel title={V.lines} flush>
              <ul className="divide-y divide-line" data-in-lines>{d.lines.map((l) => (
                <li key={l.id} className="grid gap-2 px-4 py-3" data-in-line={`${l.number}:${l.code}`} data-intake={l.intake}>
                  <div className="flex flex-wrap items-center gap-2 text-sm">
                    {l.documentId ? <RowLink to={`/eng/doc/${l.documentId}`} className="num"><bdi dir="ltr">{l.number}</bdi></RowLink> : <bdi className="num" dir="ltr">{l.number}</bdi>}
                    <span>{fill(E.rev, { c: l.code })}</span><span className="text-fg-2">{l.title}</span><span className="text-2xs text-fg-3">{(E.purposes as Record<string, string>)[l.purpose]}</span>
                    <span className="ms-auto"><Badge tone={l.intake === 'accepted' ? 'success' : l.intake === 'refused' ? 'danger' : 'info'}>{V.intake[l.intake]}</Badge></span>
                  </div>
                  {l.reason && <p className="text-xs text-danger">{l.reason}</p>}
                  <FileChips ids={l.files.map((f) => f.id)} meta={Object.fromEntries(l.files.map((f) => [f.id, f]))} href={(f) => `/api/v1/engineering/incoming/lines/${l.id}/files/${f}`} />
                  {l.intake === 'pending' && d.can.manage && <div className="flex gap-2">
                    <Button size="sm" onClick={async () => { setErr(null); try { await api('POST', `/engineering/incoming/lines/${l.id}/intake`, { body: { decision: 'accept' } }); toast(V.accepted); invalidate('engineering'); } catch (e) { setErr(issueText(e)); } }} data-accept><Check className="size-3.5" />{V.accept}</Button>
                    <Button size="sm" variant="ghost" onClick={() => setRefusing({ lineId: l.id, number: l.number, code: l.code })} data-refuse><X className="size-3.5" />{V.refuse}</Button>
                  </div>}
                </li>))}</ul>
            </Panel>
            {refusing && <RefuseDialog line={refusing} onClose={() => setRefusing(null)} />}
          </div>
        );
      }}</Loaded>
    </Shell>
  );
}

/* ---------------------------------------------------------------- our review of a vendor's revision (on the document page) */
export function VendorReviewPanel({ revisionId, version, code, codes, onDone }: { revisionId: string; version: number; code: string; codes: CodeDef[]; onDone?: () => void }) {
  const { t, lang } = useT();
  const V = t.eng.v;
  const toast = useToast();
  const issueText = useIssueText();
  const [c, setC] = useState(codes[0]?.code ?? '');
  const [text, setText] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const def = codes.find((x) => x.code === c);
  const comments = text.split('\n').map((x) => x.trim()).filter(Boolean);
  return (
    <Panel title={V.review} icon={<Package className="size-4" />}>
      <div className="grid gap-3" data-vendor-review>
        <p className="text-xs text-fg-2">{fill(V.reviewHelp, { c: code })}</p>
        {err && <Alert>{err}</Alert>}
        <SelectField label={V.giveCode} value={c} onChange={setC} options={codes.map((x) => ({ value: x.code, label: codeLabel(codes, x.code, lang) }))} />
        <label className="grid gap-1 text-sm"><span className="text-xs font-medium text-fg-2">{V.comments}{def?.resubmit && <span className="ms-1 text-danger">*</span>}</span>
          <textarea className="min-h-24 rounded-lg border border-line-input bg-surface px-3 py-2 text-sm" value={text} onChange={(e) => setText(e.target.value)} maxLength={10000} data-review-comments /></label>
        <div><Button size="sm" variant="primary" disabled={busy || !c || (!!def?.resubmit && !comments.length)} data-submit-review
          onClick={async () => { setBusy(true); setErr(null); try { await api('POST', `/engineering/revisions/${revisionId}/vendor-review`, { body: { code: c, comments, expectedVersion: version } }); toast(fill(V.reviewed, { c })); invalidate('engineering'); onDone?.(); } catch (e) { setErr(issueText(e)); } finally { setBusy(false); } }}>
          {V.submitReview}</Button></div>
      </div>
    </Panel>
  );
}
