/* Engineering and document control (ADR-089; docs/modules/ENGINEERING_DESIGN.md). One module, one side menu: the
   overview of a project's documents, the document register (MDR), the transmittals, the comment sheet, the drawings
   usable for construction and the project's settings. The rules are the server's (@pax/domain engineering.ts): the page
   shows the review status and the construction verdict the server derives, never its own. */
import { useEffect, useState } from 'react';
import { BadgeCheck, CheckCircle2, Download, FileText, FolderKanban, HardHat, Plus, Send, Upload } from 'lucide-react';
import { mdrFromRows, mdrToRows, readXlsx, writeXlsx, type MdrIssue, type MdrRow } from '@pax/domain';
import { Badge, BarChart, Button, cn, EmptyState, FlowDiagram, KpiTile, Panel, RingGauge, type Tone } from '@pax/ui';
import { CREDIT_PRESETS } from '@pax/domain';
import { api } from '@/lib/api';
import { invalidate, useResource } from '@/lib/data';
import { fill, useT } from '@/lib/i18n';
import { navigate, useRoute } from '@/lib/router';
import { useProjects } from '@/lib/project';
import { RowLink } from '@/lib/row-link';
import { useReady } from '@/lib/session';
import { Alert, errorText, FormDialog, SelectField, TextField, useToast } from '@/lib/ui';
import { NowLine } from '@/lib/now';
import { engViewOf, useEngineeringNav, type EngView } from '@/lib/engineering-nav';
import { Shell } from '@/shell/shell';
import { Loaded, PageHeader } from '../common';
import { IncomingView, PackagesView } from './vendor';
import { QueriesView } from './queries';
import { HandoverView } from './handover';
import { TagsView } from './tags';
import { DistributionView } from './distribution';

export type ReviewStatus = 'draft' | 'internal-review' | 'ready' | 'with-client' | 'client-overdue' | 'approved' | 'approved-with-comments' | 'revise-resubmit' | 'rejected' | 'noted' | 'issued' | 'superseded' | 'cancelled';
export const STATUS_TONE: Record<ReviewStatus, Tone> = {
  draft: 'neutral', 'internal-review': 'info', ready: 'info', 'with-client': 'info', 'client-overdue': 'danger', approved: 'success', 'approved-with-comments': 'success',
  'revise-resubmit': 'warning', rejected: 'danger', noted: 'neutral', issued: 'info', superseded: 'neutral', cancelled: 'neutral',
};
export type Construction = { usable: true; revisionId: string; code: string } | { usable: false; reason: 'not-issued' | 'not-for-construction' | 'awaiting-client' | 'client-rejected' };
interface RegisterItem {
  id: string; number: string; clientNumber: string | null; activityId: string | null; title: string; discipline: string; docType: string; originator: string; weight: number | null; weightUsed?: { weight: number; source: 'budget' | 'type' | 'none' }; plannedOn: string | null; clientApproval: boolean; status: 'active' | 'cancelled';
  current: { id: string; code: string; purpose: string | null; clientCode: string | null; issuedOn: string | null } | null;
  latest: { id: string; code: string; state: string; status: ReviewStatus; requestId: string | null } | null; progress: number; late: boolean; openComments: number; construction: Construction; version: number; resubmitDue: string | null;
}
interface Register { project: { id: string; code: string; name: string }; settings: Settings; items: RegisterItem[]; disciplines: string[]; docTypes: string[]; can: { manage: boolean; approve: boolean; send: boolean } }
export interface CodeDef { code: string; label: { fa: string; en: string; fr: string }; kind: 'approved' | 'approved-with-comments' | 'revise-resubmit' | 'rejected' | 'noted' | 'not-required'; proceed: boolean; resubmit: boolean; approval: boolean }
type Credits = Record<'STARTED' | 'IDC' | 'IFR' | 'IFA' | 'APPROVED' | 'IFC' | 'ABD', number>;
export interface Settings { revFormat: 'alpha-then-numeric' | 'n' | 'n2' | 'a'; codes: CodeDef[]; credits: { default: Credits; byType?: Record<string, Credits>; typeHours?: Record<string, number>; approvalOnIfr?: boolean }; clientApproval: boolean; answerDays: number; resubmitDays: number | null; workingDays: boolean; externalReview: boolean; asBuiltRequired?: boolean; deemed?: { code: string; clause: string } | null }
/* the client's code as the project's set names it (research 1405/09/15: each project has its own set) */
export function codeLabel(codes: readonly CodeDef[], code: string, lang: 'fa' | 'en' | 'fr'): string {
  const c = codes.find((x) => x.code === code);
  return c ? `${c.code} · ${c.label[lang] || c.label.en || c.label.fa}` : code;
}
export const codeTone = (codes: readonly CodeDef[], code: string): Tone => { const c = codes.find((x) => x.code === code); return !c ? 'neutral' : c.approval ? 'success' : c.resubmit ? 'warning' : 'neutral'; };
interface Overview {
  project: { id: string; code: string; name: string };
  indicators: { documents: number; progress: number | null; unweighted?: number; inReview: number; ready: number; withClient: number; overdueAnswers: number; late: number; openComments: number; overdueComments: number; forConstruction: number };
  byDiscipline: { discipline: string; documents: number; progress: number }[];
  work: { kind: 'copy' | 'review' | 'transmit' | 'chase' | 'comments'; id: string; label: string; sub: string }[];
  can: { manage: boolean; approve: boolean; send: boolean };
}

/* the reason the server gave, in the reader's words (its issue codes), else the common error text */
export function engError(t: ReturnType<typeof useT>['t'], e: unknown): string {
  const known = ((e as { errors?: { message: string }[] }).errors ?? []).map((i) => (t.eng.issues as Record<string, string>)[i.message]).filter(Boolean);
  return known.length ? known.join(' ') : errorText(t, e);
}

/* ---------------------------------------------------------------- the module page */
export function EngineeringPage() {
  const { t } = useT();
  const E = t.eng;
  const route = useRoute();
  const view = engViewOf(route.query.get('view'));
  const projects = useProjects();
  const { ready } = useReady();
  const list = projects.data?.items ?? [];
  const projectId = route.query.get('project') ?? list[0]?.id ?? null;
  const moduleNav = useEngineeringNav(projectId, view);
  /* the project chosen stays in the address, so a reload or a shared link keeps it */
  useEffect(() => { if (!route.query.get('project') && list[0]) navigate('/eng', { ...Object.fromEntries(route.query.entries()), project: list[0].id }, { replace: true }); }, [list.length]);
  const title = view === 'home' ? t.moduleNames.engineering : E.nav[view];
  const picker = list.length > 1 && (
    <select aria-label={E.project} value={projectId ?? ''} onChange={(e) => navigate('/eng', { project: e.target.value, view: view === 'home' ? undefined : view })} className="h-8 rounded-lg border border-line-input bg-surface px-2 text-sm" data-eng-project>
      {list.map((p) => <option key={p.id} value={p.id}>{p.code} — {p.name}</option>)}
    </select>
  );
  return (
    <Shell crumbs={view === 'home' ? [{ label: t.moduleNames.engineering }] : [{ label: t.moduleNames.engineering, path: '/eng' }, { label: title }]} moduleNav={moduleNav}>
      <PageHeader kicker={view === 'home' ? <NowLine name={ready.user.displayName} /> : undefined} title={title} sub={view === 'home' ? E.homeSub : undefined}>{picker}</PageHeader>
      {projects.loading ? null : !projectId ? <EmptyState title={E.noProject} /> : <EngView key={`${projectId}:${view}`} projectId={projectId} view={view} />}
    </Shell>
  );
}

function EngView({ projectId, view }: { projectId: string; view: EngView }) {
  switch (view) {
    case 'register': return <RegisterView projectId={projectId} />;
    case 'transmittals': return <TransmittalsView projectId={projectId} />;
    case 'comments': return <CommentsView projectId={projectId} />;
    case 'construction': return <ConstructionView projectId={projectId} />;
    case 'settings': return <SettingsView projectId={projectId} />;
    case 'packages': return <PackagesView projectId={projectId} />;
    case 'incoming': return <IncomingView projectId={projectId} />;
    case 'queries': return <QueriesView projectId={projectId} />;
    case 'handover': return <HandoverView projectId={projectId} />;
    case 'distribution': return <DistributionPane projectId={projectId} />;
    case 'tags': return <TagsView projectId={projectId} />;
    default: return <HomeView projectId={projectId} />;
  }
}

/* ---------------------------------------------------------------- the home: figures, ring, disciplines, work, connections */
function HomeView({ projectId }: { projectId: string }) {
  const { t, fmt, lang } = useT();
  const E = t.eng;
  const r = useResource((signal) => api<Overview>('GET', `/engineering/projects/${projectId}/overview`, { signal }), [projectId], ['engineering']);
  const go = (view: EngView) => navigate('/eng', { project: projectId, view: view === 'home' ? undefined : view });
  const card = 'min-w-0 rounded-[var(--radius-card)] border border-line bg-surface p-4';
  return (
    <Loaded r={r}>{(d) => {
      const i = d.indicators;
      return (
        <div className="grid gap-4" data-eng-home>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <KpiTile label={E.ind.inReview} value={<span data-figure="in-review">{fmt.num(i.inReview)}</span>} onClick={() => go('register')} />
            <KpiTile label={E.ind.ready} value={<span data-figure="ready">{fmt.num(i.ready)}</span>} onClick={() => go('transmittals')} />
            <KpiTile label={E.ind.withClient} value={<span data-figure="with-client">{fmt.num(i.withClient)}</span>} sub={i.overdueAnswers ? `${fmt.num(i.overdueAnswers)}${fmt.sep}${E.ind.overdue}` : undefined} tone={i.overdueAnswers ? 'danger' : undefined} onClick={() => go('transmittals')} />
            <KpiTile label={E.ind.openComments} value={<span data-figure="comments">{fmt.num(i.openComments)}</span>} sub={i.overdueComments ? fill(E.ind.overdueComments, { n: fmt.num(i.overdueComments) }) : undefined} tone={i.overdueComments ? 'warning' : undefined} onClick={() => go('comments')} />
          </div>
          {i.documents === 0 ? <Panel><EmptyState title={E.none}>{d.can.manage && <Button size="sm" onClick={() => go('register')}><Plus className="size-3.5" />{E.newDoc}</Button>}</EmptyState></Panel> : (
            <div className="grid gap-4 lg:grid-cols-3">
              <Panel title={E.byDiscipline} icon={<FileText className="size-4" />} className="lg:col-span-2">
                <div data-eng-disciplines>
                  <BarChart data={d.byDiscipline.map((b) => ({ x: b.discipline, values: [b.progress] }))} series={[E.ind.progress]} xLabel={(x) => x} yFormat={(v) => fmt.pct(v)} valueFormat={(v) => fmt.pct(v)} ariaLabel={E.byDiscipline}
                    onSelect={() => go('register')} showValues height={200} />
                </div>
              </Panel>
              <section className={cn(card, 'flex flex-col gap-5 p-5')} data-eng-ring>
                <RingGauge value={i.progress} ariaValue={i.progress === null ? '—' : fmt.pct(i.progress)} label={E.ind.progress} note={i.unweighted ? `${fill(E.ind.progressNote, { n: fmt.num(i.documents) })}${fmt.sep}${fill(E.unweighted, { n: fmt.num(i.unweighted) })}` : fill(E.ind.progressNote, { n: fmt.num(i.documents) })} />
                <dl className="mt-auto divide-y divide-line border-t border-line text-[13px]">
                  <div className="flex items-center justify-between gap-3 py-2.5"><dt className="text-fg-2">{E.ind.forConstruction}</dt><dd className="num font-[510] text-fg" data-figure="construction">{fmt.num(i.forConstruction)}</dd></div>
                  <div className="flex items-center justify-between gap-3 py-2.5"><dt className="text-fg-2">{E.ind.late}</dt><dd className={cn('num font-[510]', i.late ? 'text-warning' : 'text-fg')}>{fmt.num(i.late)}</dd></div>
                </dl>
              </section>
            </div>
          )}
          <div className="grid items-start gap-4 md:grid-cols-2">
            <section className={card}>
              <h2 className="mb-2 text-[13px] font-[510] text-fg">{E.work}</h2>
              {d.work.length === 0 ? <p className="text-sm text-fg-2" data-work-empty>{E.nothingWaiting}</p> : (
                <ul className="flex flex-col gap-0.5" data-work>{d.work.slice(0, 10).map((w) => (
                  <li key={`${w.kind}:${w.id}:${w.label}`}><button type="button" data-work-item={w.kind}
                    onClick={() => (w.kind === 'copy' ? navigate('/eng/copies') : w.kind === 'chase' ? navigate(`/eng/tr/${w.id}`) : w.kind === 'comments' ? go('comments') : w.kind === 'transmit' ? go('transmittals') : navigate(`/eng/doc/${w.id}`))}
                    className="flex w-full items-center gap-3 rounded-lg px-2 py-2 text-start text-sm hover:bg-surface-2">
                    <Badge tone={w.kind === 'chase' ? 'danger' : w.kind === 'review' ? 'info' : 'warning'}>{w.kind === 'comments' ? fill(E.workKinds.comments, { n: w.label }) : E.workKinds[w.kind]}</Badge>
                    {w.kind !== 'comments' && <span className="flex-1"><bdi className="num" dir="ltr">{w.label}</bdi> <span className="text-fg-2">{w.sub}</span></span>}
                  </button></li>))}</ul>
              )}
            </section>
            <section className={card} data-links>
              <h2 className="mb-1 text-[13px] font-[510] text-fg">{E.connections}</h2>
              <p className="mb-3 text-xs text-fg-3">{E.connectionsSub}</p>
              <FlowDiagram dir={lang === 'fa' ? 'rtl' : 'ltr'} ariaLabel={E.connections} className="mx-auto max-w-[440px]"
                root={{ key: 'eng', label: t.moduleNames.engineering, icon: <FileText />, tone: 'neutral' }}
                nodes={[
                  { key: 'site', label: E.links.site, sub: E.links.siteSub, tone: 'yellow' as const, icon: <HardHat />, onSelect: () => go('construction') },
                  { key: 'quality', label: E.links.quality, sub: E.links.qualitySub, tone: 'teal' as const, icon: <BadgeCheck />, onSelect: () => navigate(`/p/${projectId}`, { tab: 'quality' }) },
                  { key: 'controls', label: E.links.controls, sub: E.links.controlsSub, tone: 'indigo' as const, icon: <FolderKanban />, onSelect: () => navigate(`/p/${projectId}`) },
                ]} />
            </section>
          </div>
        </div>
      );
    }}</Loaded>
  );
}

/* ---------------------------------------------------------------- the register (MDR) */
function RegisterView({ projectId }: { projectId: string }) {
  const { t, fmt } = useT();
  const E = t.eng;
  const route = useRoute();
  const r = useResource((signal) => api<Register>('GET', `/engineering/projects/${projectId}/documents`, { signal }), [projectId], ['engineering']);
  /* filters in the address (DEF-055): Back from a document keeps them */
  const q = route.query.get('q') ?? ''; const disc = route.query.get('disc') ?? '';
  const set = (k: string, v: string) => { const next = Object.fromEntries(route.query.entries()); if (v) next[k] = v; else delete next[k]; navigate('/eng', next, { replace: true }); };
  const [text, setText] = useState(q);
  useEffect(() => { const h = setTimeout(() => { if (text.trim() !== q) set('q', text.trim()); }, 250); return () => clearTimeout(h); }, [text]);
  const [adding, setAdding] = useState(false);
  const [importing, setImporting] = useState(false);
  const acts = useResource((signal) => api<{ items: { id: string; code: string }[] }>('GET', `/engineering/projects/${projectId}/activities`, { signal, quiet: true }), [projectId], ['engineering']);
  /* the register as an Excel sheet with the same columns the import reads back */
  const exportMdr = (d: Register) => {
    const code = (id: string | null) => (id ? acts.data?.items.find((a) => a.id === id)?.code ?? null : null);
    const rows = mdrToRows(d.items.map((i) => ({ number: i.number, clientNumber: i.clientNumber, title: i.title, discipline: i.discipline, docType: i.docType, originator: i.originator, weight: i.weight, plannedOn: i.plannedOn, activityCode: code(i.activityId), rev: i.current?.code ?? i.latest?.code ?? null, status: i.latest ? E.statuses[i.latest.status] : '', progress: i.progress })),
      { number: E.cols.number, clientNumber: E.clientNumber, title: E.cols.title, discipline: E.cols.discipline, docType: E.cols.type, originator: E.originator, weight: E.weight, plannedOn: E.cols.planned, activity: E.activity, rev: E.cols.rev, status: E.cols.status, progress: E.cols.progress });
    const data = writeXlsx([{ name: 'MDR', rows, rtl: document.dir === 'rtl', widths: [22, 18, 40, 10, 14, 14, 8, 12, 12, 6, 18, 10] }]);
    const url = URL.createObjectURL(new Blob([data as BlobPart], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
    const a = document.createElement('a'); a.href = url; a.download = `MDR-${d.project.code}.xlsx`; a.click(); setTimeout(() => URL.revokeObjectURL(url), 2000);
  };
  return (
    <Loaded r={r}>{(d) => {
      const needle = q.toLowerCase();
      const items = d.items.filter((i) => (!disc || i.discipline === disc) && (!needle || i.number.toLowerCase().includes(needle) || i.title.toLowerCase().includes(needle)));
      return (
        <Panel flush title={E.nav.register} actions={<div className="flex flex-wrap items-end gap-2">
          <TextField label={E.search} value={text} onChange={setText} />
          <select aria-label={E.discipline} value={disc} onChange={(e) => set('disc', e.target.value)} className="h-8 rounded-lg border border-line-input bg-surface px-2 text-xs"><option value="">{E.allDisciplines}</option>{d.disciplines.map((x) => <option key={x} value={x}>{x}</option>)}</select>
          <Button size="sm" variant="ghost" onClick={() => exportMdr(d)} data-export-mdr><Download className="size-3.5" />{E.excel}</Button>
          {d.can.manage && <Button size="sm" variant="ghost" onClick={() => setImporting(true)} data-import-mdr><Upload className="size-3.5" />{E.importExcel}</Button>}
          {d.can.manage && <Button size="sm" onClick={() => setAdding(true)} data-new-doc><Plus className="size-3.5" />{E.newDoc}</Button>}
        </div>}>
          {d.items.length === 0 ? <EmptyState title={E.none} /> : items.length === 0 ? <p className="p-4 text-sm text-fg-2">{E.noneFiltered}</p> : (
            <div className="overflow-x-auto scroll-thin"><table className="w-full min-w-[860px] text-sm" data-eng-register>
              <thead className="bg-surface-2 text-2xs text-fg-2"><tr className="[&>th]:px-3 [&>th]:py-1.5 [&>th]:text-start [&>th]:font-medium">
                <th>{E.cols.number}</th><th>{E.cols.title}</th><th>{E.cols.discipline}</th><th>{E.cols.type}</th><th>{E.cols.rev}</th><th>{E.cols.status}</th><th>{E.cols.progress}</th><th>{E.cols.comments}</th>
              </tr></thead>
              <tbody className="divide-y divide-line">{items.map((i) => (
                <tr key={i.id} className={cn('cursor-pointer hover:bg-surface-2/60 [&>td]:px-3 [&>td]:py-1.5', i.status === 'cancelled' && 'text-fg-3 line-through')} onClick={() => navigate(`/eng/doc/${i.id}`)} data-doc={i.number}>
                  <td className="num whitespace-nowrap text-xs" dir="ltr"><RowLink to={`/eng/doc/${i.id}`}>{i.number}</RowLink>{i.clientNumber && <div className="text-2xs text-fg-3">{i.clientNumber}</div>}</td>
                  <td>{i.title}{i.late && <Badge tone="warning" className="ms-2">{E.late}</Badge>}</td>
                  <td className="text-xs">{i.discipline}</td>
                  <td className="text-xs">{(E.types as Record<string, string>)[i.docType] ?? i.docType}</td>
                  <td className="num text-xs" dir="ltr">{i.current?.code ?? i.latest?.code ?? '—'}</td>
                  <td>{i.resubmitDue && <div className="mb-0.5 text-2xs text-warning" data-resubmit-due>{fill(E.resubmitDue, { d: fmt.date(i.resubmitDue) })}</div>}{i.status === 'cancelled' ? <Badge tone="neutral">{E.cancelled}</Badge> : i.latest ? <span data-status={i.latest.status}><Badge tone={STATUS_TONE[i.latest.status]}>{E.statuses[i.latest.status]}</Badge></span> : '—'}</td>
                  <td className="num text-xs">{fmt.pct(i.progress)}{i.weightUsed?.source === 'none' && i.status === 'active' && <span className="ms-1" title={E.noWeightHelp} data-no-weight><Badge tone="warning">{E.noWeight}</Badge></span>}</td>
                  <td className={cn('num text-xs', i.openComments > 0 && 'font-medium text-warning')}>{fmt.num(i.openComments)}</td>
                </tr>))}</tbody>
            </table></div>
          )}
          {adding && <DocumentDialog projectId={projectId} register={d} onClose={() => setAdding(false)} />}
          {importing && <ImportDialog projectId={projectId} onClose={() => setImporting(false)} />}
        </Panel>
      );
    }}</Loaded>
  );
}

export function DocumentDialog({ projectId, register, doc, pkg, onClose }: { projectId: string; register: { disciplines: string[]; docTypes: string[]; settings: Settings }; doc?: { id: string; number: string; clientNumber?: string | null; vendorNumber?: string | null; packageId?: string | null; handoverSection?: string | null; handoverRequired?: boolean; activityId?: string | null; title: string; discipline: string; docType: string; originator: string; weight: number | null; plannedOn: string | null; clientApproval: boolean; version: number };
  /* E-2a: a line of a vendor package's document list */ pkg?: { id: string; discipline: string }; onClose: () => void }) {
  const { t } = useT();
  const E = t.eng;
  const toast = useToast();
  const [number, setNumber] = useState(doc?.number ?? ''); const [title, setTitle] = useState(doc?.title ?? '');
  const [discipline, setDiscipline] = useState(doc?.discipline ?? pkg?.discipline ?? register.disciplines[0] ?? 'GN'); const [docType, setDocType] = useState(doc?.docType ?? (pkg ? 'vendor-document' : 'drawing'));
  const [originator, setOriginator] = useState(doc?.originator ?? (pkg ? 'vendor' : 'own'));
  const inPackage = !!(pkg ?? doc?.packageId); const [vendorNumber, setVendorNumber] = useState(doc?.vendorNumber ?? '');
  /* E-2d: its section of the handover book, and whether it is handed over at all */
  const [hoSection, setHoSection] = useState(doc?.handoverSection ?? ''); const [hoRequired, setHoRequired] = useState(doc?.handoverRequired ?? true); const [weight, setWeight] = useState(doc?.weight === null || doc?.weight === undefined ? '' : String(doc.weight));
  const [plannedOn, setPlannedOn] = useState(doc?.plannedOn ?? ''); const [clientApproval, setClientApproval] = useState(doc?.clientApproval ?? register.settings.clientApproval);
  const [clientNumber, setClientNumber] = useState(doc?.clientNumber ?? ''); const [activityId, setActivityId] = useState(doc?.activityId ?? '');
  /* ADR-089: the schedule's activities this document may drive */
  const acts = useResource((signal) => api<{ items: { id: string; code: string; name: string }[]; schedule: boolean }>('GET', `/engineering/projects/${projectId}/activities`, { signal, quiet: true }), [projectId], ['engineering']);
  const body = { number: number.trim(), clientNumber: clientNumber.trim() || null, activityId: activityId || null, title: title.trim(), discipline, docType, originator, weight: weight.trim() ? Number(weight) : null, plannedOn: plannedOn || null, clientApproval,
    ...(inPackage ? { vendorNumber: vendorNumber.trim() || null } : {}), ...(pkg && !doc ? { packageId: pkg.id } : {}), handoverSection: hoSection.trim() || null, handoverRequired: hoRequired };
  return (
    <FormDialog open onOpenChange={(o) => !o && onClose()} title={doc ? E.editDoc : E.newDoc} submitLabel={t.common.save} canSubmit={!!number.trim() && !!title.trim()}
      onSubmit={async () => {
        if (doc) await api('PUT', `/engineering/documents/${doc.id}`, { body: { ...body, expectedVersion: doc.version } });
        else { const x = await api<{ id: string }>('POST', `/engineering/projects/${projectId}/documents`, { body }); toast(fill(E.registered, { n: number })); navigate(`/eng/doc/${x.id}`); }
        invalidate('engineering'); onClose();
      }}>
      <TextField label={E.number} hint={E.numberHelp} value={number} onChange={(v) => setNumber(v.toUpperCase())} dir="ltr" maxLength={80} />
      <TextField label={E.clientNumber} hint={E.clientNumberHelp} value={clientNumber} onChange={setClientNumber} dir="ltr" optional maxLength={80} />
      {inPackage && <TextField label={E.v.vendorNumber} hint={E.v.vendorNumberHelp} value={vendorNumber} onChange={setVendorNumber} dir="ltr" optional maxLength={80} />}
      <TextField label={E.docTitle} value={title} onChange={setTitle} maxLength={300} />
      {/* modules stay independent: only a company that also has project controls links documents to its schedule */}
      {acts.data?.schedule !== false && <>
        <SelectField label={E.activity} value={activityId} onChange={setActivityId} optional
          options={[{ value: '', label: (acts.data?.items.length ?? 0) ? E.noActivity : E.noSchedule }, ...(acts.data?.items ?? []).map((a) => ({ value: a.id, label: `${a.code} — ${a.name}` }))]} />
        <p className="-mt-2 text-2xs text-fg-3">{E.activityHelp}</p>
      </>}
      <div className="grid gap-3 sm:grid-cols-2">
        <SelectField label={E.discipline} value={discipline} onChange={setDiscipline} options={register.disciplines.map((x) => ({ value: x, label: x }))} />
        <SelectField label={E.docType} value={docType} onChange={setDocType} options={register.docTypes.map((x) => ({ value: x, label: (E.types as Record<string, string>)[x] ?? x }))} />
        <SelectField label={E.originator} value={originator} onChange={setOriginator} options={Object.entries(E.originators).filter(([value]) => !inPackage || value === 'vendor' || value === 'subcontractor').map(([value, label]) => ({ value, label }))} />
        <TextField label={E.weight} hint={E.weightHelp} value={weight} onChange={(v) => setWeight(v.replace(/[^\d.]/g, ''))} inputMode="numeric" dir="ltr" optional />
        <TextField label={inPackage ? E.v.expectedOn : E.plannedOn} type="date" value={plannedOn} onChange={setPlannedOn} dir="ltr" optional />
      </div>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={clientApproval} onChange={(e) => setClientApproval(e.target.checked)} />{E.clientApproval}</label>
      <div className="grid gap-3 sm:grid-cols-2">
        <TextField label={E.ho.docSection} hint={E.ho.sectionHelp} value={hoSection} onChange={(v) => setHoSection(v.slice(0, 40))} dir="ltr" optional />
        <label className="flex items-center gap-2 self-end pb-2 text-sm"><input type="checkbox" checked={!hoRequired} onChange={(e) => setHoRequired(!e.target.checked)} data-not-handed-over />{E.ho.notHandedOver}</label>
      </div>
    </FormDialog>
  );
}

/* the register from an Excel sheet: read here, previewed by the server (nothing written), then imported */
function ImportDialog({ projectId, onClose }: { projectId: string; onClose: () => void }) {
  const { t, fmt } = useT();
  const E = t.eng;
  const [docs, setDocs] = useState<MdrRow[] | null>(null);
  const [issues, setIssues] = useState<{ row: number; field: string; code: string }[]>([]);
  const [preview, setPreview] = useState<{ willCreate: string[]; exists: string[] } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const body = (dryRun: boolean) => ({ dryRun, docs: (docs ?? []).map((d) => ({ row: d.row, number: d.number, clientNumber: d.clientNumber, title: d.title, discipline: d.discipline, docType: d.docType, originator: d.originator, weight: d.weight, plannedOn: d.plannedOn, activityCode: d.activityCode })) });
  const read = async (f: File) => {
    setErr(null); setPreview(null);
    try {
      const r = await readXlsx(await f.arrayBuffer());
      const x = mdrFromRows(r.rows);
      setDocs(x.docs);
      const p = x.docs.length ? await api<{ willCreate: string[]; exists: string[]; issues: { row: number; field: string; code: string }[] }>('POST', `/engineering/projects/${projectId}/documents/import`, { body: { dryRun: true, docs: x.docs.map((d) => ({ row: d.row, number: d.number, clientNumber: d.clientNumber, title: d.title, discipline: d.discipline, docType: d.docType, originator: d.originator, weight: d.weight, plannedOn: d.plannedOn, activityCode: d.activityCode })) } }) : { willCreate: [], exists: [], issues: [] };
      setIssues([...x.issues.map((i: MdrIssue) => ({ row: i.row, field: i.field, code: i.code })), ...p.issues]);
      setPreview({ willCreate: p.willCreate, exists: p.exists });
    } catch (e) { setErr(engError(t, e)); }
  };
  return (
    <FormDialog open onOpenChange={(o) => !o && onClose()} title={E.importExcel} description={E.importHelp} submitLabel={preview ? fill(E.importGo, { n: fmt.num(preview.willCreate.length) }) : E.importExcel} canSubmit={!!preview?.willCreate.length} wide
      onSubmit={async () => { await api('POST', `/engineering/projects/${projectId}/documents/import`, { body: body(false) }); invalidate('engineering'); onClose(); }}>
      <input type="file" accept=".xlsx,.xlsm" aria-label={E.importFile} onChange={(e) => { const f = e.target.files?.[0]; if (f) void read(f); }} data-import-file />
      {err && <Alert>{err}</Alert>}
      {preview && (
        <div className="grid gap-2 text-sm" data-import-preview>
          <p><span className="num font-semibold" data-will-create>{fmt.num(preview.willCreate.length)}</span> {E.importNew}{fmt.sep}<span className="num" data-exists>{fmt.num(preview.exists.length)}</span> {E.importExists}{fmt.sep}<span className={cn('num', issues.length && 'text-danger')} data-issues>{fmt.num(issues.length)}</span> {E.importIssues}</p>
          {issues.length > 0 && <ul className="max-h-48 overflow-auto rounded-lg border border-line text-xs" data-issue-list>{issues.map((i, k) => <li key={k} className="border-b border-line px-2 py-1 last:border-0">{fill(E.importRow, { n: fmt.num(i.row) })}: {(E.importCodes as Record<string, string>)[i.code] ?? i.code}</li>)}</ul>}
        </div>
      )}
    </FormDialog>
  );
}

/* ---------------------------------------------------------------- transmittals */
interface TrLine { id: string; documentId: string; revisionId: string; number: string; title: string; code: string; sheets: number | null; copies: number | null; clientCode: string | null; answeredOn: string | null; answerRef: string | null; deemed?: boolean; deemable?: boolean }
export interface Transmittal { id: string; number: string | null; kind: 'issue' | 'return'; packageId: string | null; recipient: string; via: string; purpose: string; note: string | null; state: 'draft' | 'sent' | 'answered' | 'cancelled'; sentOn: string | null; dueOn: string | null; lines: TrLine[]; answered: number; total: number; overdue: boolean; lateSend?: string | null; version: number }
function TransmittalsView({ projectId }: { projectId: string }) {
  const { t, fmt } = useT();
  const E = t.eng;
  const r = useResource((signal) => api<{ items: Transmittal[]; ready: ReadyRev[]; settings: Settings; can: { send: boolean } }>('GET', `/engineering/projects/${projectId}/transmittals`, { signal }), [projectId], ['engineering']);
  const [creating, setCreating] = useState(false);
  return (
    <Loaded r={r}>{(d) => (
      <div className="grid gap-4">
        <Panel title={E.readyToSend} icon={<Send className="size-4" />} actions={d.can.send && d.ready.length > 0 ? <Button size="sm" onClick={() => setCreating(true)} data-new-transmittal><Plus className="size-3.5" />{E.newTransmittal}</Button> : undefined}>
          {d.ready.length === 0 ? <p className="text-sm text-fg-2" data-no-ready>{E.noReady}</p> : (
            <ul className="flex flex-col gap-1 text-sm" data-ready>{d.ready.map((x) => <li key={x.revisionId}><RowLink to={`/eng/doc/${x.documentId}`} className="num" ><bdi dir="ltr">{x.number}</bdi></RowLink> · {fill(E.rev, { c: x.code })} · <span className="text-fg-2">{x.title}</span>{x.vendor && <VendorTag v={x.vendor} />}</li>)}</ul>
          )}
        </Panel>
        <Panel flush title={E.transmittals}>
          {d.items.length === 0 ? <EmptyState title={E.noTransmittals} /> : (
            <div className="overflow-x-auto scroll-thin"><table className="w-full min-w-[720px] text-sm" data-transmittals>
              <thead className="bg-surface-2 text-2xs text-fg-2"><tr className="[&>th]:px-3 [&>th]:py-1.5 [&>th]:text-start [&>th]:font-medium"><th>{E.cols.number}</th><th>{E.recipient}</th><th>{E.purpose}</th><th>{E.sentOn}</th><th>{E.dueOn2}</th><th>{E.cols.status}</th></tr></thead>
              <tbody className="divide-y divide-line">{d.items.map((x) => (
                <tr key={x.id} className="cursor-pointer hover:bg-surface-2/60 [&>td]:px-3 [&>td]:py-1.5" onClick={() => navigate(`/eng/tr/${x.id}`)} data-transmittal={x.number ?? 'draft'}>
                  <td className="num whitespace-nowrap text-xs" dir="ltr"><RowLink to={`/eng/tr/${x.id}`}>{x.number ?? `(${E.draftTr})`}</RowLink>{x.lateSend && <span className="ms-1" title={x.lateSend} data-late-flag><Badge tone="warning">{E.lateSend.badge}</Badge></span>}</td>
                  <td>{x.recipient}</td><td className="text-xs">{x.kind === 'return' ? E.v.returnKind : (E.purposes as Record<string, string>)[x.purpose]}</td>
                  <td className="num text-xs">{x.sentOn ? fmt.date(x.sentOn) : '—'}</td><td className="num text-xs">{x.dueOn ? fmt.date(x.dueOn) : '—'}</td>
                  <td>{x.overdue ? <Badge tone="danger">{E.overdueTr}</Badge> : <Badge tone={x.state === 'answered' ? 'success' : x.state === 'sent' ? 'info' : 'neutral'}>{E.states[x.state]}</Badge>}{x.state !== 'draft' && <span className="ms-2 text-2xs text-fg-2">{fill(E.answered, { a: fmt.num(x.answered), n: fmt.num(x.total) })}</span>}{x.lines.some((l) => l.deemable) && <span className="ms-2" data-deemable><Badge tone="warning">{E.dm.available}</Badge></span>}</td>
                </tr>))}</tbody>
            </table></div>
          )}
        </Panel>
        {creating && <NewTransmittalDialog projectId={projectId} ready={d.ready} inPax={d.settings.externalReview} onClose={() => setCreating(false)} />}
      </div>
    )}</Loaded>
  );
}

/* E-2g: a vendor document going on to the client, with its package and our code */
type ReadyRev = { revisionId: string; documentId: string; number: string; title: string; code: string; vendor: { package: string; code: string } | null };
function VendorTag({ v }: { v: { package: string; code: string } }) {
  const { t } = useT();
  return <span className="ms-2 inline-flex" data-vendor-tag={v.package}><Badge tone="neutral">{fill(t.eng.v.vendorTag, { p: v.package, c: v.code })}</Badge></span>;
}
function NewTransmittalDialog({ projectId, ready, inPax, onClose }: { projectId: string; ready: ReadyRev[]; inPax: boolean; onClose: () => void }) {
  const { t } = useT();
  const E = t.eng;
  const [recipient, setRecipient] = useState(''); const [via, setVia] = useState(inPax ? 'pax' : 'email'); const [purpose, setPurpose] = useState('IFA'); const [note, setNote] = useState('');
  const [picked, setPicked] = useState<string[]>(ready.map((r) => r.revisionId));
  return (
    <FormDialog open onOpenChange={(o) => !o && onClose()} title={E.newTransmittal} submitLabel={t.common.save} canSubmit={!!recipient.trim() && picked.length > 0} wide
      onSubmit={async () => { const x = await api<{ id: string }>('POST', `/engineering/projects/${projectId}/transmittals`, { body: { recipient: recipient.trim(), via, purpose, note: note.trim() || null, lines: picked.map((revisionId) => ({ revisionId })) } }); invalidate('engineering'); onClose(); navigate(`/eng/tr/${x.id}`); }}>
      <TextField label={E.recipient} value={recipient} onChange={setRecipient} maxLength={200} />
      <div className="grid gap-3 sm:grid-cols-2">
        <SelectField label={E.via} value={via} onChange={setVia} options={Object.entries(E.vias).filter(([value]) => value !== 'pax' || inPax).map(([value, label]) => ({ value, label }))} />
        <SelectField label={E.purpose} value={purpose} onChange={setPurpose} options={Object.entries(E.purposes).map(([value, label]) => ({ value, label }))} />
      </div>
      <TextField label={E.note} value={note} onChange={setNote} optional maxLength={1000} />
      <fieldset className="grid gap-1" data-pick-lines><legend className="mb-1 text-xs font-medium text-fg-2">{E.lines}</legend>
        {ready.map((r) => <label key={r.revisionId} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={picked.includes(r.revisionId)} onChange={(e) => setPicked((x) => (e.target.checked ? [...x, r.revisionId] : x.filter((y) => y !== r.revisionId)))} /><bdi className="num" dir="ltr">{r.number}</bdi> · {fill(E.rev, { c: r.code })} · <span className="text-fg-2">{r.title}</span>{r.vendor && <VendorTag v={r.vendor} />}</label>)}
        {ready.some((r) => r.vendor) && <p className="text-2xs text-fg-3" data-forward-help>{E.v.forwardHelp}</p>}
      </fieldset>
    </FormDialog>
  );
}

/* ---------------------------------------------------------------- the comment sheet of the project */
export interface Comment { id: string; revisionId: string; documentId: string; seq: number; source: 'client' | 'consultant' | 'internal'; text: string; responsible: string | null; dueOn: string | null; state: 'open' | 'answered' | 'closed'; response: string | null; responseKind: string | null; overdue: boolean; version: number;
  /* E-2i: its place on the sheet */ mark?: import('@pax/domain').Mark | null }
function CommentsView({ projectId }: { projectId: string }) {
  const { t, fmt } = useT();
  const E = t.eng;
  const route = useRoute();
  const r = useResource((signal) => api<{ items: (Comment & { documentNumber: string; documentTitle: string; revisionCode: string })[]; names: Record<string, string | null>; can: { manage: boolean; close: boolean } }>('GET', `/engineering/projects/${projectId}/comments`, { signal }), [projectId], ['engineering']);
  const st = route.query.get('state') ?? 'open';
  const setState = (v: string) => { const next = Object.fromEntries(route.query.entries()); next.state = v; navigate('/eng', next, { replace: true }); };
  return (
    <Loaded r={r}>{(d) => {
      const items = d.items.filter((c) => st === 'all' || c.state === st);
      return (
        <Panel flush title={E.nav.comments} actions={<select aria-label={E.cols.status} value={st} onChange={(e) => setState(e.target.value)} className="h-8 rounded-lg border border-line-input bg-surface px-2 text-xs">
          {(['open', 'answered', 'closed'] as const).map((s) => <option key={s} value={s}>{E.commentStates[s]}</option>)}<option value="all">{E.allStates}</option></select>}>
          {items.length === 0 ? <EmptyState title={E.noComments} /> : (
            <div className="overflow-x-auto scroll-thin"><table className="w-full min-w-[760px] text-sm" data-eng-comments>
              <thead className="bg-surface-2 text-2xs text-fg-2"><tr className="[&>th]:px-3 [&>th]:py-1.5 [&>th]:text-start [&>th]:font-medium"><th>{E.cols.number}</th><th>{E.source}</th><th>{E.text}</th><th>{E.responsible}</th><th>{E.dueOn}</th><th>{E.cols.status}</th></tr></thead>
              <tbody className="divide-y divide-line">{items.map((c) => (
                <tr key={c.id} className="cursor-pointer hover:bg-surface-2/60 [&>td]:px-3 [&>td]:py-1.5" onClick={() => navigate(`/eng/doc/${c.documentId}`)}>
                  <td className="num whitespace-nowrap text-xs" dir="ltr"><RowLink to={`/eng/doc/${c.documentId}`}>{c.documentNumber} · {c.revisionCode} · {c.seq}</RowLink></td>
                  <td className="text-xs">{E.sources[c.source]}</td><td className="max-w-[360px] text-xs">{c.text}</td>
                  <td className="text-xs">{c.responsible ? d.names[c.responsible] ?? '' : '—'}</td>
                  <td className={cn('num text-xs', c.overdue && 'font-medium text-danger')}>{c.dueOn ? fmt.date(c.dueOn) : '—'}</td>
                  <td><Badge tone={c.state === 'open' ? (c.overdue ? 'danger' : 'warning') : c.state === 'answered' ? 'info' : 'success'}>{E.commentStates[c.state]}</Badge></td>
                </tr>))}</tbody>
            </table></div>
          )}
        </Panel>
      );
    }}</Loaded>
  );
}

/* ---------------------------------------------------------------- drawings for construction (site and quality) */
function ConstructionView({ projectId }: { projectId: string }) {
  const { t } = useT();
  const E = t.eng;
  const r = useResource((signal) => api<{ items: { documentId: string; number: string; title: string; discipline: string; usable: boolean; reason: string | null; code: string | null }[] }>('GET', `/engineering/projects/${projectId}/construction`, { signal }), [projectId], ['engineering']);
  return (
    <Loaded r={r}>{(d) => (
      <Panel flush title={E.construction}>
        <p className="border-b border-line px-4 py-2 text-xs text-fg-2">{E.constructionSub}</p>
        {d.items.length === 0 ? <EmptyState title={E.noConstruction} /> : (
          <ul className="divide-y divide-line" data-construction>{[...d.items].sort((a, b) => Number(b.usable) - Number(a.usable)).map((x) => (
            <li key={x.documentId} className="flex flex-wrap items-center gap-3 px-4 py-2 text-sm" data-construction-doc={x.number} data-usable={x.usable ? 'yes' : 'no'}>
              {x.usable ? <CheckCircle2 className="size-4 text-success" aria-hidden /> : <span aria-hidden className="size-4 rounded-full border border-line-strong" />}
              <RowLink to={`/eng/doc/${x.documentId}`} className="num"><bdi dir="ltr">{x.number}</bdi></RowLink>
              <span className="flex-1">{x.title} <span className="text-2xs text-fg-3">{x.discipline}</span></span>
              {x.usable ? <Badge tone="success">{fill(E.usable, { c: x.code ?? '' })}</Badge> : <Badge tone="neutral">{(E.notUsable as Record<string, string>)[x.reason ?? ''] ?? x.reason}</Badge>}
            </li>))}</ul>
        )}
      </Panel>
    )}</Loaded>
  );
}

/* ---------------------------------------------------------------- the project's settings */
function SettingsView({ projectId }: { projectId: string }) {
  const { t, lang } = useT();
  const E = t.eng;
  const toast = useToast();
  const r = useResource((signal) => api<{ settings: Settings; can: { manage: boolean } }>('GET', `/engineering/projects/${projectId}/settings`, { signal }), [projectId], ['engineering']);
  const [s, setS] = useState<Settings | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => { if (r.data) setS(r.data.settings); }, [r.data]);
  const setCode = (i: number, patch: Partial<CodeDef>) => setS((x) => x && { ...x, codes: x.codes.map((c, k) => (k === i ? { ...c, ...patch } : c)) });
  const setLabel = (i: number, v: string) => setS((x) => x && { ...x, codes: x.codes.map((c, k) => (k === i ? { ...c, label: { ...c.label, [lang]: v } } : c)) });
  const STAGES = ['STARTED', 'IDC', 'IFR', 'IFA', 'APPROVED', 'IFC', 'ABD'] as const;
  return (
    <Loaded r={r}>{(d) => s && (
      <div className="grid gap-4" data-eng-settings>
        <Panel title={E.settings}>
          <div className="grid max-w-xl gap-3">
            <SelectField label={E.revFormat} value={s.revFormat} onChange={(v) => setS({ ...s, revFormat: v as Settings['revFormat'] })} options={Object.entries(E.formats).map(([value, label]) => ({ value, label }))} />
            <p className="-mt-2 text-2xs text-fg-3">{E.formatFixed}</p>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={s.clientApproval} onChange={(e) => setS({ ...s, clientApproval: e.target.checked })} />{E.clientDefault}</label>
            <div className="grid gap-3 sm:grid-cols-2">
              <TextField label={E.answerDays} value={String(s.answerDays)} onChange={(v) => setS({ ...s, answerDays: Number(v.replace(/\D/g, '') || 0) })} inputMode="numeric" dir="ltr" />
              <TextField label={E.resubmitDays} value={s.resubmitDays === null ? '' : String(s.resubmitDays)} onChange={(v) => setS({ ...s, resubmitDays: v.replace(/\D/g, '') ? Number(v.replace(/\D/g, '')) : null })} inputMode="numeric" dir="ltr" optional />
            </div>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={s.workingDays} onChange={(e) => setS({ ...s, workingDays: e.target.checked })} />{E.workingDays}</label>
            <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1" checked={s.externalReview} onChange={(e) => setS({ ...s, externalReview: e.target.checked })} data-external-review /><span>{E.externalReview}<span className="block text-2xs text-fg-3">{E.externalReviewHelp}</span></span></label>
            {/* E-2d */}
            <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1" checked={s.asBuiltRequired ?? true} onChange={(e) => setS({ ...s, asBuiltRequired: e.target.checked })} data-as-built-required /><span>{E.ho.asBuiltRequired}<span className="block text-2xs text-fg-3">{E.ho.asBuiltRequiredHelp}</span></span></label>
            {/* E-2e (owner, 1405/09/15): off by default; on only where the contract says so, with its code and clause */}
            <fieldset className="grid gap-2 rounded-lg border border-line p-3" data-deemed-settings>
              <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1" checked={!!s.deemed} data-deemed-on
                onChange={(e) => setS({ ...s, deemed: e.target.checked ? { code: s.codes.find((c) => c.approval)?.code ?? '', clause: '' } : null })} /><span>{E.dm.on}<span className="block text-2xs text-fg-3">{E.dm.help}</span></span></label>
              {s.deemed && <div className="grid gap-3 sm:grid-cols-2">
                <SelectField label={E.dm.code} value={s.deemed.code} onChange={(v) => setS({ ...s, deemed: { ...s.deemed!, code: v } })} options={s.codes.filter((c) => c.approval).map((c) => ({ value: c.code, label: codeLabel(s.codes, c.code, lang) }))} />
                <TextField label={E.dm.clause} hint={E.dm.clauseHint} value={s.deemed.clause} onChange={(v) => setS({ ...s, deemed: { ...s.deemed!, clause: v } })} maxLength={200} />
              </div>}
            </fieldset>
          </div>
        </Panel>
        {/* the client's code set: each code says what it means (research 1405/09/15) */}
        <Panel title={E.codeSet} flush actions={d.can.manage ? <select aria-label={E.codePreset} defaultValue="" onChange={(e) => { const p = CODE_PRESETS_WEB[e.target.value]; if (p) setS({ ...s, codes: p.map((c) => ({ ...c, label: { ...c.label } })) }); e.target.value = ''; }} className="h-8 rounded-lg border border-line-input bg-surface px-2 text-xs" data-code-preset>
          <option value="">{E.codePreset}</option>{Object.keys(CODE_PRESETS_WEB).map((k) => <option key={k} value={k}>{(E.codePresets as Record<string, string>)[k] ?? k}</option>)}</select> : undefined}>
          <p className="border-b border-line px-4 py-2 text-xs text-fg-2">{E.codeSetHelp}</p>
          <div className="overflow-x-auto scroll-thin"><table className="w-full min-w-[760px] text-sm" data-code-set>
            <thead className="bg-surface-2 text-2xs text-fg-2"><tr className="[&>th]:px-3 [&>th]:py-1.5 [&>th]:text-start [&>th]:font-medium"><th>{E.code}</th><th>{E.codeName}</th><th>{E.codeKind}</th><th>{E.proceed}</th><th>{E.resubmit}</th><th>{E.approval}</th><th /></tr></thead>
            <tbody className="divide-y divide-line">{s.codes.map((c, i) => (
              <tr key={i} className="[&>td]:px-3 [&>td]:py-1" data-code-row={c.code}>
                <td><input aria-label={E.code} value={c.code} onChange={(e) => setCode(i, { code: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4) })} className="h-8 w-16 rounded-lg border border-line-input bg-surface px-2 text-sm" dir="ltr" /></td>
                <td><input aria-label={E.codeName} value={c.label[lang]} onChange={(e) => setLabel(i, e.target.value)} className="h-8 w-full rounded-lg border border-line-input bg-surface px-2 text-sm" /></td>
                <td><select aria-label={E.codeKind} value={c.kind} onChange={(e) => setCode(i, { kind: e.target.value as CodeDef['kind'] })} className="h-8 rounded-lg border border-line-input bg-surface px-2 text-xs">{Object.entries(E.kinds).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></td>
                <td><input type="checkbox" aria-label={E.proceed} checked={c.proceed} onChange={(e) => setCode(i, { proceed: e.target.checked })} /></td>
                <td><input type="checkbox" aria-label={E.resubmit} checked={c.resubmit} onChange={(e) => setCode(i, { resubmit: e.target.checked })} /></td>
                <td><input type="checkbox" aria-label={E.approval} checked={c.approval} onChange={(e) => setCode(i, { approval: e.target.checked })} /></td>
                <td>{s.codes.length > 1 && <button type="button" className="text-xs text-fg-2 hover:text-danger" onClick={() => setS({ ...s, codes: s.codes.filter((_, k) => k !== i) })}>{t.common.remove}</button>}</td>
              </tr>))}</tbody>
          </table></div>
          {s.codes.length < 12 && <div className="border-t border-line px-4 py-2"><Button size="sm" variant="ghost" onClick={() => setS({ ...s, codes: [...s.codes, { code: '', label: { fa: '', en: '', fr: '' }, kind: 'noted', proceed: true, resubmit: false, approval: false }] })}><Plus className="size-3.5" />{E.addCode}</Button></div>}
        </Panel>
        {/* the progress credits, the project's default and per document type */}
        <Panel title={E.credits} flush actions={d.can.manage ? <select aria-label={E.creditPreset} defaultValue="" onChange={(e) => { const p = CREDIT_PRESETS_WEB[e.target.value]; if (p) setS({ ...s, credits: { ...s.credits, default: { ...p } } }); e.target.value = ''; }} className="h-8 rounded-lg border border-line-input bg-surface px-2 text-xs" data-credit-preset>
          <option value="">{E.creditPreset}</option>{Object.keys(CREDIT_PRESETS_WEB).map((k) => <option key={k} value={k}>{(E.creditPresets as Record<string, string>)[k] ?? k}</option>)}</select> : undefined}>
          <p className="border-b border-line px-4 py-2 text-xs text-fg-2">{E.creditsHelp}</p>
          <label className="flex items-start gap-2 border-b border-line px-4 py-2 text-xs"><input type="checkbox" className="mt-0.5" checked={!!s.credits.approvalOnIfr} disabled={!d.can.manage} onChange={(e) => setS({ ...s, credits: { ...s.credits, approvalOnIfr: e.target.checked } })} data-approval-on-ifr /><span><span className="font-medium">{E.approvalOnIfr}</span> <span className="text-fg-2">{E.approvalOnIfrHelp}</span></span></label>
          <div className="overflow-x-auto scroll-thin"><table className="w-full min-w-[640px] text-sm" data-credits>
            <thead className="bg-surface-2 text-2xs text-fg-2"><tr className="[&>th]:px-3 [&>th]:py-1.5 [&>th]:text-start [&>th]:font-medium"><th>{E.docType}</th>{STAGES.map((k) => <th key={k}>{(E.stageNames as Record<string, string>)[k]}</th>)}</tr></thead>
            <tbody className="divide-y divide-line">
              {[['', s.credits.default] as const, ...Object.entries(s.credits.byType ?? {})].map(([type, c]) => c && (
                <tr key={type || 'default'} className="[&>td]:px-3 [&>td]:py-1" data-credit-row={type || 'default'}>
                  <td className="text-xs">{type ? (E.types as Record<string, string>)[type] ?? type : E.allTypes}</td>
                  {STAGES.map((k) => <td key={k}><input aria-label={`${(E.stageNames as Record<string, string>)[k]} ${type || E.allTypes}`} value={String(Math.round(c[k] * 100))} inputMode="numeric" dir="ltr" className="h-8 w-14 rounded-lg border border-line-input bg-surface px-2 text-sm"
                    onChange={(e) => { const v = Math.min(100, Number(e.target.value.replace(/\D/g, '') || 0)) / 100; setS({ ...s, credits: type ? { ...s.credits, byType: { ...s.credits.byType, [type]: { ...c, [k]: v } } } : { ...s.credits, default: { ...c, [k]: v } } }); }} /></td>)}
                </tr>))}
            </tbody>
          </table></div>
          <div className="flex flex-wrap items-center gap-2 border-t border-line px-4 py-2">
            <select aria-label={E.addTypeCredits} defaultValue="" onChange={(e) => { const k = e.target.value; if (k && !s.credits.byType?.[k]) setS({ ...s, credits: { ...s.credits, byType: { ...s.credits.byType, [k]: { ...s.credits.default } } } }); e.target.value = ''; }} className="h-8 rounded-lg border border-line-input bg-surface px-2 text-xs">
              <option value="">{E.addTypeCredits}</option>{Object.entries(E.types).filter(([k]) => !s.credits.byType?.[k]).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
          </div>
        </Panel>
        {err && <Alert>{err}</Alert>}
        {d.can.manage && <div><Button onClick={async () => { setErr(null); try { await api('PUT', `/engineering/projects/${projectId}/settings`, { body: s }); invalidate('engineering'); toast(E.saved); } catch (e) { setErr(engError(t, e)); } }} data-save-settings>{t.common.save}</Button></div>}
      </div>
    )}</Loaded>
  );
}

/* the presets the server knows (packages/domain engineering.ts CODE_PRESETS, CREDIT_PRESETS), offered to start from */
const L3 = (fa: string, en: string, fr: string) => ({ fa, en, fr });
const C = (code: string, label: { fa: string; en: string; fr: string }, kind: CodeDef['kind'], proceed: boolean, resubmit: boolean, approval: boolean): CodeDef => ({ code, label, kind, proceed, resubmit, approval });
const CODE_PRESETS_WEB: Record<string, CodeDef[]> = {
  pax: [C('1', L3('تأیید', 'Approved', 'Approuvé'), 'approved', true, false, true), C('2', L3('تأیید با نظر', 'Approved with comments', 'Approuvé avec observations'), 'approved-with-comments', true, false, true), C('3', L3('اصلاح و ارسال دوباره', 'Revise and resubmit', 'À reprendre et resoumettre'), 'revise-resubmit', false, true, false), C('4', L3('رد', 'Rejected', 'Refusé'), 'rejected', false, true, false), C('I', L3('دیده شد', 'Noted', 'Pris note'), 'noted', true, false, false)],
  abcde: [C('A', L3('بررسی شد، ادامه دهید', 'Reviewed, proceed', 'Revu, poursuivre'), 'approved', true, false, true), C('B', L3('با نظر؛ اصلاح و ارسال، ادامه دهید', 'Comments: revise and resubmit, proceed', 'Observations : reprendre, poursuivre'), 'approved-with-comments', true, true, false), C('C', L3('اعتراض؛ ادامه ندهید', 'Objection: do not proceed', 'Objection : ne pas poursuivre'), 'revise-resubmit', false, true, false), C('D', L3('رد؛ ادامه ندهید', 'Rejected: do not proceed', 'Refusé : ne pas poursuivre'), 'rejected', false, true, false), C('E', L3('بررسی لازم نیست', 'Review not required', 'Revue non requise'), 'not-required', true, false, true)],
  'expro-internal': [C('1', L3('کار ادامه یابد', 'Work may proceed', 'Les travaux peuvent commencer'), 'approved', true, false, true), C('2', L3('ادامه با اعمال نظرها', 'Proceed, incorporate comments', 'Poursuivre en intégrant les observations'), 'approved-with-comments', true, true, false), C('3', L3('ادامه ندهید؛ ارسال دوباره', 'May not proceed, resubmit', 'Ne pas poursuivre, resoumettre'), 'revise-resubmit', false, true, false), C('4', L3('بررسی لازم نیست', 'Review not required', 'Revue non requise'), 'not-required', true, false, true)],
  'ir-epc': [C('AP', L3('تأیید', 'Approved', 'Approuvé'), 'approved', true, false, true), C('AN', L3('تأیید با یادداشت', 'Approved as noted', 'Approuvé avec annotations'), 'approved-with-comments', true, false, true), C('CM', L3('دارای نظر؛ اصلاح و ارسال', 'Commented: revise and resubmit', 'Commenté : reprendre'), 'revise-resubmit', false, true, false), C('RJ', L3('رد', 'Rejected', 'Refusé'), 'rejected', false, true, false), C('NC', L3('بدون نظر (برای اطلاع)', 'No comment (information)', 'Sans observation (information)'), 'noted', true, false, false)],
  'fr-visa': [C('VSO', L3('ویزا بدون نظر', 'Visa without observation', 'Visa sans observation'), 'approved', true, false, true), C('VAO', L3('ویزا با نظر', 'Visa with observations', 'Visa avec observations'), 'approved-with-comments', true, false, true), C('REF', L3('رد', 'Refused', 'Refusé'), 'rejected', false, true, false)],
};
/* the standard's tables (PROGRESS_RULES_STANDARD.md section 3), the same as the server's */
const CREDIT_PRESETS_WEB: Record<string, Credits> = CREDIT_PRESETS as unknown as Record<string, Credits>;

/* E-2f: the matrix with the register's disciplines and types */
function DistributionPane({ projectId }: { projectId: string }) {
  const r = useResource((signal) => api<Register>('GET', `/engineering/projects/${projectId}/documents`, { signal }), [projectId], ['engineering']);
  return <Loaded r={r}>{(d) => <DistributionView projectId={projectId} disciplines={d.disciplines} docTypes={d.docTypes} />}</Loaded>;
}
