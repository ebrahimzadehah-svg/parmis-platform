/* Engineering and document control (ADR-089; docs/modules/ENGINEERING_DESIGN.md). One module, one side menu: the
   overview of a project's documents, the document register (MDR), the transmittals, the comment sheet, the drawings
   usable for construction and the project's settings. The rules are the server's (@pax/domain engineering.ts): the page
   shows the review status and the construction verdict the server derives, never its own. */
import { useEffect, useMemo, useState } from 'react';
import { BadgeCheck, CheckCircle2, FileText, FolderKanban, HardHat, Plus, Send } from 'lucide-react';
import { Badge, BarChart, Button, cn, EmptyState, FlowDiagram, KpiTile, Panel, RingGauge, type Tone } from '@pax/ui';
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

export type ReviewStatus = 'draft' | 'internal-review' | 'ready' | 'with-client' | 'client-overdue' | 'approved' | 'approved-with-comments' | 'revise-resubmit' | 'rejected' | 'noted' | 'issued' | 'superseded' | 'cancelled';
export const STATUS_TONE: Record<ReviewStatus, Tone> = {
  draft: 'neutral', 'internal-review': 'info', ready: 'info', 'with-client': 'info', 'client-overdue': 'danger', approved: 'success', 'approved-with-comments': 'success',
  'revise-resubmit': 'warning', rejected: 'danger', noted: 'neutral', issued: 'info', superseded: 'neutral', cancelled: 'neutral',
};
export type Construction = { usable: true; revisionId: string; code: string } | { usable: false; reason: 'not-issued' | 'not-for-construction' | 'awaiting-client' | 'client-rejected' };
interface RegisterItem {
  id: string; number: string; clientNumber: string | null; activityId: string | null; title: string; discipline: string; docType: string; originator: string; weight: number | null; plannedOn: string | null; clientApproval: boolean; status: 'active' | 'cancelled';
  current: { id: string; code: string; purpose: string | null; clientCode: string | null; issuedOn: string | null } | null;
  latest: { id: string; code: string; state: string; status: ReviewStatus; requestId: string | null } | null; progress: number; late: boolean; openComments: number; construction: Construction; version: number;
}
interface Register { project: { id: string; code: string; name: string }; settings: Settings; items: RegisterItem[]; disciplines: string[]; docTypes: string[]; can: { manage: boolean; approve: boolean; send: boolean } }
interface Settings { revFormat: 'alpha-then-numeric' | 'n' | 'n2' | 'a'; awcFinal: boolean; clientApproval: boolean; answerDays: number }
interface Overview {
  project: { id: string; code: string; name: string };
  indicators: { documents: number; progress: number | null; inReview: number; ready: number; withClient: number; overdueAnswers: number; late: number; openComments: number; overdueComments: number; forConstruction: number };
  byDiscipline: { discipline: string; documents: number; progress: number }[];
  work: { kind: 'review' | 'transmit' | 'chase' | 'comments'; id: string; label: string; sub: string }[];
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
            <KpiTile label={E.ind.withClient} value={<span data-figure="with-client">{fmt.num(i.withClient)}</span>} sub={i.overdueAnswers ? `${fmt.num(i.overdueAnswers)} · ${E.ind.overdue}` : undefined} tone={i.overdueAnswers ? 'danger' : undefined} onClick={() => go('transmittals')} />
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
                <RingGauge value={i.progress} ariaValue={i.progress === null ? '—' : fmt.pct(i.progress)} label={E.ind.progress} note={fill(E.ind.progressNote, { n: fmt.num(i.documents) })} />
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
                    onClick={() => (w.kind === 'chase' ? navigate(`/eng/tr/${w.id}`) : w.kind === 'comments' ? go('comments') : w.kind === 'transmit' ? go('transmittals') : navigate(`/eng/doc/${w.id}`))}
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
  return (
    <Loaded r={r}>{(d) => {
      const needle = q.toLowerCase();
      const items = d.items.filter((i) => (!disc || i.discipline === disc) && (!needle || i.number.toLowerCase().includes(needle) || i.title.toLowerCase().includes(needle)));
      return (
        <Panel flush title={E.nav.register} actions={<div className="flex flex-wrap items-end gap-2">
          <TextField label={E.search} value={text} onChange={setText} />
          <select aria-label={E.discipline} value={disc} onChange={(e) => set('disc', e.target.value)} className="h-8 rounded-lg border border-line-input bg-surface px-2 text-xs"><option value="">{E.allDisciplines}</option>{d.disciplines.map((x) => <option key={x} value={x}>{x}</option>)}</select>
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
                  <td>{i.status === 'cancelled' ? <Badge tone="neutral">{E.cancelled}</Badge> : i.latest ? <span data-status={i.latest.status}><Badge tone={STATUS_TONE[i.latest.status]}>{E.statuses[i.latest.status]}</Badge></span> : '—'}</td>
                  <td className="num text-xs">{fmt.pct(i.progress)}</td>
                  <td className={cn('num text-xs', i.openComments > 0 && 'font-medium text-warning')}>{fmt.num(i.openComments)}</td>
                </tr>))}</tbody>
            </table></div>
          )}
          {adding && <DocumentDialog projectId={projectId} register={d} onClose={() => setAdding(false)} />}
        </Panel>
      );
    }}</Loaded>
  );
}

export function DocumentDialog({ projectId, register, doc, onClose }: { projectId: string; register: { disciplines: string[]; docTypes: string[]; settings: Settings }; doc?: { id: string; number: string; clientNumber?: string | null; activityId?: string | null; title: string; discipline: string; docType: string; originator: string; weight: number | null; plannedOn: string | null; clientApproval: boolean; version: number }; onClose: () => void }) {
  const { t } = useT();
  const E = t.eng;
  const toast = useToast();
  const [number, setNumber] = useState(doc?.number ?? ''); const [title, setTitle] = useState(doc?.title ?? '');
  const [discipline, setDiscipline] = useState(doc?.discipline ?? register.disciplines[0] ?? 'GN'); const [docType, setDocType] = useState(doc?.docType ?? 'drawing');
  const [originator, setOriginator] = useState(doc?.originator ?? 'own'); const [weight, setWeight] = useState(doc?.weight === null || doc?.weight === undefined ? '' : String(doc.weight));
  const [plannedOn, setPlannedOn] = useState(doc?.plannedOn ?? ''); const [clientApproval, setClientApproval] = useState(doc?.clientApproval ?? register.settings.clientApproval);
  const [clientNumber, setClientNumber] = useState(doc?.clientNumber ?? ''); const [activityId, setActivityId] = useState(doc?.activityId ?? '');
  /* ADR-089: the schedule's activities this document may drive */
  const acts = useResource((signal) => api<{ items: { id: string; code: string; name: string }[] }>('GET', `/engineering/projects/${projectId}/activities`, { signal, quiet: true }), [projectId], ['engineering']);
  const body = { number: number.trim(), clientNumber: clientNumber.trim() || null, activityId: activityId || null, title: title.trim(), discipline, docType, originator, weight: weight.trim() ? Number(weight) : null, plannedOn: plannedOn || null, clientApproval };
  return (
    <FormDialog open onOpenChange={(o) => !o && onClose()} title={doc ? E.editDoc : E.newDoc} submitLabel={t.common.save} canSubmit={!!number.trim() && !!title.trim()}
      onSubmit={async () => {
        if (doc) await api('PUT', `/engineering/documents/${doc.id}`, { body: { ...body, expectedVersion: doc.version } });
        else { const x = await api<{ id: string }>('POST', `/engineering/projects/${projectId}/documents`, { body }); toast(fill(E.registered, { n: number })); navigate(`/eng/doc/${x.id}`); }
        invalidate('engineering'); onClose();
      }}>
      <TextField label={E.number} hint={E.numberHelp} value={number} onChange={(v) => setNumber(v.toUpperCase())} dir="ltr" maxLength={80} />
      <TextField label={E.clientNumber} hint={E.clientNumberHelp} value={clientNumber} onChange={setClientNumber} dir="ltr" optional maxLength={80} />
      <TextField label={E.docTitle} value={title} onChange={setTitle} maxLength={300} />
      <SelectField label={E.activity} value={activityId} onChange={setActivityId} optional
        options={[{ value: '', label: (acts.data?.items.length ?? 0) ? E.noActivity : E.noSchedule }, ...(acts.data?.items ?? []).map((a) => ({ value: a.id, label: `${a.code} — ${a.name}` }))]} />
      <p className="-mt-2 text-2xs text-fg-3">{E.activityHelp}</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <SelectField label={E.discipline} value={discipline} onChange={setDiscipline} options={register.disciplines.map((x) => ({ value: x, label: x }))} />
        <SelectField label={E.docType} value={docType} onChange={setDocType} options={register.docTypes.map((x) => ({ value: x, label: (E.types as Record<string, string>)[x] ?? x }))} />
        <SelectField label={E.originator} value={originator} onChange={setOriginator} options={Object.entries(E.originators).map(([value, label]) => ({ value, label }))} />
        <TextField label={E.weight} hint={E.weightHelp} value={weight} onChange={(v) => setWeight(v.replace(/[^\d.]/g, ''))} inputMode="numeric" dir="ltr" optional />
        <TextField label={E.plannedOn} type="date" value={plannedOn} onChange={setPlannedOn} dir="ltr" optional />
      </div>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={clientApproval} onChange={(e) => setClientApproval(e.target.checked)} />{E.clientApproval}</label>
    </FormDialog>
  );
}

/* ---------------------------------------------------------------- transmittals */
interface TrLine { id: string; documentId: string; revisionId: string; number: string; title: string; code: string; sheets: number | null; copies: number | null; clientCode: string | null; answeredOn: string | null; answerRef: string | null }
export interface Transmittal { id: string; number: string | null; recipient: string; via: string; purpose: string; note: string | null; state: 'draft' | 'sent' | 'answered' | 'cancelled'; sentOn: string | null; dueOn: string | null; lines: TrLine[]; answered: number; total: number; overdue: boolean; version: number }
function TransmittalsView({ projectId }: { projectId: string }) {
  const { t, fmt } = useT();
  const E = t.eng;
  const r = useResource((signal) => api<{ items: Transmittal[]; ready: { revisionId: string; documentId: string; number: string; title: string; code: string }[]; settings: Settings; can: { send: boolean } }>('GET', `/engineering/projects/${projectId}/transmittals`, { signal }), [projectId], ['engineering']);
  const [creating, setCreating] = useState(false);
  return (
    <Loaded r={r}>{(d) => (
      <div className="grid gap-4">
        <Panel title={E.readyToSend} icon={<Send className="size-4" />} actions={d.can.send && d.ready.length > 0 ? <Button size="sm" onClick={() => setCreating(true)} data-new-transmittal><Plus className="size-3.5" />{E.newTransmittal}</Button> : undefined}>
          {d.ready.length === 0 ? <p className="text-sm text-fg-2" data-no-ready>{E.noReady}</p> : (
            <ul className="flex flex-col gap-1 text-sm" data-ready>{d.ready.map((x) => <li key={x.revisionId}><RowLink to={`/eng/doc/${x.documentId}`} className="num" ><bdi dir="ltr">{x.number}</bdi></RowLink> · {fill(E.rev, { c: x.code })} · <span className="text-fg-2">{x.title}</span></li>)}</ul>
          )}
        </Panel>
        <Panel flush title={E.transmittals}>
          {d.items.length === 0 ? <EmptyState title={E.noTransmittals} /> : (
            <div className="overflow-x-auto scroll-thin"><table className="w-full min-w-[720px] text-sm" data-transmittals>
              <thead className="bg-surface-2 text-2xs text-fg-2"><tr className="[&>th]:px-3 [&>th]:py-1.5 [&>th]:text-start [&>th]:font-medium"><th>{E.cols.number}</th><th>{E.recipient}</th><th>{E.purpose}</th><th>{E.sentOn}</th><th>{E.dueOn2}</th><th>{E.cols.status}</th></tr></thead>
              <tbody className="divide-y divide-line">{d.items.map((x) => (
                <tr key={x.id} className="cursor-pointer hover:bg-surface-2/60 [&>td]:px-3 [&>td]:py-1.5" onClick={() => navigate(`/eng/tr/${x.id}`)} data-transmittal={x.number ?? 'draft'}>
                  <td className="num whitespace-nowrap text-xs" dir="ltr"><RowLink to={`/eng/tr/${x.id}`}>{x.number ?? `(${E.draftTr})`}</RowLink></td>
                  <td>{x.recipient}</td><td className="text-xs">{(E.purposes as Record<string, string>)[x.purpose]}</td>
                  <td className="num text-xs">{x.sentOn ? fmt.date(x.sentOn) : '—'}</td><td className="num text-xs">{x.dueOn ? fmt.date(x.dueOn) : '—'}</td>
                  <td>{x.overdue ? <Badge tone="danger">{E.overdueTr}</Badge> : <Badge tone={x.state === 'answered' ? 'success' : x.state === 'sent' ? 'info' : 'neutral'}>{E.states[x.state]}</Badge>}{x.state !== 'draft' && <span className="ms-2 text-2xs text-fg-2">{fill(E.answered, { a: fmt.num(x.answered), n: fmt.num(x.total) })}</span>}</td>
                </tr>))}</tbody>
            </table></div>
          )}
        </Panel>
        {creating && <NewTransmittalDialog projectId={projectId} ready={d.ready} onClose={() => setCreating(false)} />}
      </div>
    )}</Loaded>
  );
}

function NewTransmittalDialog({ projectId, ready, onClose }: { projectId: string; ready: { revisionId: string; number: string; title: string; code: string }[]; onClose: () => void }) {
  const { t } = useT();
  const E = t.eng;
  const [recipient, setRecipient] = useState(''); const [via, setVia] = useState('email'); const [purpose, setPurpose] = useState('IFA'); const [note, setNote] = useState('');
  const [picked, setPicked] = useState<string[]>(ready.map((r) => r.revisionId));
  return (
    <FormDialog open onOpenChange={(o) => !o && onClose()} title={E.newTransmittal} submitLabel={t.common.save} canSubmit={!!recipient.trim() && picked.length > 0} wide
      onSubmit={async () => { const x = await api<{ id: string }>('POST', `/engineering/projects/${projectId}/transmittals`, { body: { recipient: recipient.trim(), via, purpose, note: note.trim() || null, lines: picked.map((revisionId) => ({ revisionId })) } }); invalidate('engineering'); onClose(); navigate(`/eng/tr/${x.id}`); }}>
      <TextField label={E.recipient} value={recipient} onChange={setRecipient} maxLength={200} />
      <div className="grid gap-3 sm:grid-cols-2">
        <SelectField label={E.via} value={via} onChange={setVia} options={Object.entries(E.vias).map(([value, label]) => ({ value, label }))} />
        <SelectField label={E.purpose} value={purpose} onChange={setPurpose} options={Object.entries(E.purposes).map(([value, label]) => ({ value, label }))} />
      </div>
      <TextField label={E.note} value={note} onChange={setNote} optional maxLength={1000} />
      <fieldset className="grid gap-1" data-pick-lines><legend className="mb-1 text-xs font-medium text-fg-2">{E.lines}</legend>
        {ready.map((r) => <label key={r.revisionId} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={picked.includes(r.revisionId)} onChange={(e) => setPicked((x) => (e.target.checked ? [...x, r.revisionId] : x.filter((y) => y !== r.revisionId)))} /><bdi className="num" dir="ltr">{r.number}</bdi> · {fill(E.rev, { c: r.code })} · <span className="text-fg-2">{r.title}</span></label>)}
      </fieldset>
    </FormDialog>
  );
}

/* ---------------------------------------------------------------- the comment sheet of the project */
export interface Comment { id: string; revisionId: string; documentId: string; seq: number; source: 'client' | 'consultant' | 'internal'; text: string; responsible: string | null; dueOn: string | null; state: 'open' | 'answered' | 'closed'; response: string | null; responseKind: string | null; overdue: boolean; version: number }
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
  const { t } = useT();
  const E = t.eng;
  const toast = useToast();
  const r = useResource((signal) => api<{ settings: Settings; can: { manage: boolean } }>('GET', `/engineering/projects/${projectId}/settings`, { signal }), [projectId], ['engineering']);
  const [s, setS] = useState<Settings | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => { if (r.data) setS(r.data.settings); }, [r.data]);
  const days = useMemo(() => String(s?.answerDays ?? ''), [s?.answerDays]);
  return (
    <Loaded r={r}>{(d) => s && (
      <Panel title={E.settings}>
        <div className="grid max-w-xl gap-3" data-eng-settings>
          <SelectField label={E.revFormat} value={s.revFormat} onChange={(v) => setS({ ...s, revFormat: v as Settings['revFormat'] })} options={Object.entries(E.formats).map(([value, label]) => ({ value, label }))} />
          <p className="-mt-2 text-2xs text-fg-3">{E.formatFixed}</p>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={s.awcFinal} onChange={(e) => setS({ ...s, awcFinal: e.target.checked })} />{E.awcFinal}</label>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={s.clientApproval} onChange={(e) => setS({ ...s, clientApproval: e.target.checked })} />{E.clientDefault}</label>
          <TextField label={E.answerDays} value={days} onChange={(v) => setS({ ...s, answerDays: Number(v.replace(/\D/g, '') || 0) })} inputMode="numeric" dir="ltr" />
          {err && <Alert>{err}</Alert>}
          {d.can.manage && <div><Button onClick={async () => { setErr(null); try { await api('PUT', `/engineering/projects/${projectId}/settings`, { body: s }); invalidate('engineering'); toast(E.saved); } catch (e) { setErr(errorText(t, e)); } }}>{t.common.save}</Button></div>}
        </div>
      </Panel>
    )}</Loaded>
  );
}
