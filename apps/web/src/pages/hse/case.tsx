/* The professional incident case (ADR-046 phase B; docs/architecture/INCIDENT_MANAGEMENT_ARCHITECTURE.md). A full page
   for the safety officers: the header says what matters (reference, actual and potential severity, status, whether the
   information is still preliminary, the investigation leader and deadlines, overdue actions and notifications), the
   lifecycle bar offers only the steps the case allows and says what blocks the others, and the tabs follow the case:
   people affected (medical details for the safety officers only), classification with its history, investigation,
   actions, process safety (when there is a loss of containment, an Enterprise profile or a high-risk place),
   regulatory and client reporting, history. The reporter sees his report and its progress. */
import { useEffect, useState } from 'react';
import { ArrowLeft, ArrowRight, CalendarClock, ClipboardCheck, FileClock, Flame, Gavel, History, MapPin, Plus, Timer, Trash2, UserRound, Users, XCircle } from 'lucide-react';
import { AsideStat, Badge, Button, CaseHero, Checkbox, cn, EmptyState, HeroFact, NextActionCard, Panel, Segmented, StageRail, type RailState, type Tone } from '@pax/ui';
import { DIMENSIONS, EVENT_TYPES, INJURY_CLASSES, INJURY_NATURES, PSE_CONSEQUENCES, belowNature, injuryNatureOf, TIER3_KINDS, suggestTier, type PseConsequence } from '@pax/domain';
import { api } from '@/lib/api';
import { invalidate, useResource } from '@/lib/data';
import type { FileMeta } from '@/lib/files';
import { fill, useT } from '@/lib/i18n';
import { useReady } from '@/lib/session';
import { Alert, errorText, FormDialog, SelectField, TextField, useToast } from '@/lib/ui';
import { Shell } from '@/shell/shell';
import { Loaded } from '../common';
import { usePeopleList } from '../forms/fields';
import { FileChips, FilesInput } from '../forms/files';
import { InvestigationWorkspace } from './investigation';
import { SheetProgress, StageSheetPanel, hasSheet, type SheetRecord } from './stage-sheet';
import { IncidentLessons } from './lessons';
import { Obligations } from './obligations';
import { ClockBadge, LifecycleBar, ProcedureTimeline, liveClock, nextDeadline, type ProcDeadline, type ProcNodeView, type ProcTimeline } from '../workflow/procedure';
type ProcRead = { timeline: ProcTimeline | null; can: { stages: string[]; deadlines: Record<string, { ask: boolean; decide: boolean }> }; sheets?: Record<string, SheetRecord> };
import { ActionTable, CategoryBadge, INC_TONE, NewActionDialog, PersonPick, SeverityBadge, type HseAction, type IncidentStatus } from './hse';

type Sev = Record<'people' | 'environment' | 'asset' | 'operations', number>;
interface Person { id: string; seq: number; person: string | null; employer: 'own' | 'subcontractor' | 'third-party'; employerName: string | null; jobTitle?: string | null; injuryClass: string | null; illness?: boolean; permanent?: boolean; bodyPart?: string | null; nature?: string | null; daysAway?: number; daysRestricted?: number; returnToWork?: string | null; hidden?: boolean }
interface Case {
  id: string; number: string; status: IncidentStatus; kind: string; eventTypes: string[]; occurredOn: string; occurredTime: string | null; title: string; location: string | null;
  description: string | null; immediateAction: string | null; privacy: boolean; severity: { actual: Sev; potential: Sev }; actualSeverity: number; potentialSeverity: number; highPotential: boolean; sifPotential: boolean;
  category: 1 | 2 | 3 | 4 | 5 | 6; verified: boolean; assessedBy: string | null; assessedAt: string | null; investigationRequired: boolean; investigationOwner: string | null; investigationDue: string | null; investigationOverdue: boolean;
  reviewedBy: string | null; reviewedAt: string | null;
  processSafety: null | { lopc: boolean; consequences: PseConsequence[]; tier3?: string | null; material?: string | null; confirmedTier?: number | null; suggestedTier: number; note?: string | null };
  regulatory: null | { reportable: 'yes' | 'no' | 'to-assess'; jurisdiction?: string | null; authority?: string | null; deadline?: string | null; notifiedOn?: string | null; reference?: string | null; clientRequired?: boolean; clientReference?: string | null; clientNotifiedOn?: string | null; insuranceReference?: string | null };
  projectId: string | null; unitId: string | null; discoveredAt: string | null; employerAwareAt: string | null; emergency: string | null; toVerify: string[];
  regulatoryOverdue: boolean; reopened: number; reportedBy: string; reportedAt: string | null; closedAt: string | null; voidReason: string | null; version: number;
  persons: Person[]; cases: { cases: number; recordable: number; lti: number; thirdParty: number }; personsCount: number; actions: HseAction[]; photos: FileMeta[];
  history: { kind: string; from: unknown; to: unknown; note: string | null; by: string; at: string | null }[];
  steps: { step: string; blockedBy: string | null }[]; facts: { investigationRequired: boolean; reviewRequired: boolean; reviewWhy: string | null; highPotential: boolean; classified: boolean };
  next: Next;
  pseSuggestionFromPersons: PseConsequence[]; can: { edit: boolean; manage: boolean; medical: boolean; view: boolean }; controls: Record<string, boolean | string>; names: Record<string, string | null>;
}
type Goto = 'people' | 'classification' | 'investigation' | 'causes' | 'actions' | 'procedure' | 'details' | null;
type Stage = 'report' | 'assess' | 'investigate' | 'actions' | 'verify' | 'close';
interface Next {
  stage: Stage; stages: { stage: Stage; state: RailState }[]; key: string; step: string | null; ready: boolean; goto: Goto;
  checklist: { key: string; done: boolean; blocking: boolean; goto: Goto; n?: number; list?: string[] }[];
  who: 'reporter' | 'hse' | 'leader' | 'reviewer' | 'owners' | 'verifier' | null; others: string[]; owners: string[]; actionDue: string | null;
}
/* the investigation section each missing point is done in */
const INV_SECTION: Record<string, string> = { 'root-cause': 'causes', 'human-factors': 'causes', 'terms-of-reference': 'scope', team: 'scope', report: 'report' };

export function IncidentPage({ id }: { id: string }) {
  const { t } = useT();
  const r = useResource((signal) => api<Case>('GET', `/hse/incidents/${id}`, { signal }), [id], ['hse']);
  return (
    <Shell crumbs={[...(r.data && !r.data.projectId && r.data.unitId ? [{ label: t.ops.title, path: '/operations' }, { label: t.hse.tab, path: `/u/${r.data.unitId}?tab=hse` }]
      : [{ label: t.nav.projects, path: '/projects' }, ...(r.data ? [{ label: t.hse.tab, path: `/p/${r.data.projectId}?tab=hse&view=incidents` }] : [])]), { label: r.data?.number ?? '…' }]}>
      <Loaded r={r}>{(d) => <CaseView key={`${d.id}-${d.version}`} d={d} />}</Loaded>
    </Shell>
  );
}

function CaseView({ d }: { d: Case }) {
  const { t, fmt } = useT();
  const h = t.hse;
  const c = h.caseUi;
  const me = useReady().ready.user.id;
  /* the open tab and stage survive a save (the view is rebuilt on each new version of the case) */
  const [tab, setTab] = useSticky(`case-tab:${d.id}`, 'overview');
  const [invFocus, setInvFocus] = useState<string | null>(null);
  const [stageFocus, setStageFocus] = useSticky<string | null>(`case-stage:${d.id}`, null);
  const [procDlg, setProcDlg] = useState<null | { stage: ProcNodeView } | { extend: ProcDeadline } | { decide: string }>(null);
  const [dlg, setDlg] = useState<null | 'details' | 'persons' | 'classify' | 'action' | 'pse' | 'reg' | 'void' | { step: string }>(null);
  /* ADR-047: the procedure the case follows, when it has one */
  const proc = useResource((signal) => (d.can.view ? api<ProcRead>('GET', `/hse/incidents/${d.id}/procedure`, { signal }) : Promise.resolve({ timeline: null, can: { stages: [], deadlines: {} } } as ProcRead)), [d.id, d.version], ['hse']);
  const showPse = d.can.manage && (d.eventTypes.includes('loss-of-containment') || !!d.processSafety || d.controls['hse.process-safety-classification'] === true);
  const tabs = [
    { value: 'overview', label: c.tabs.overview }, { value: 'people', label: `${c.tabs.people}${d.personsCount ? ` (${fmt.num(d.personsCount)})` : ''}` },
    ...(d.can.manage || d.verified ? [{ value: 'classification', label: c.tabs.classification }] : []),
    ...(d.can.manage || d.investigationOwner === me || (d.can.view && ['assessed', 'investigating', 'review', 'actions', 'closed', 'archived'].includes(d.status)) ? [{ value: 'investigation', label: c.tabs.investigation }] : []),
    { value: 'actions', label: `${c.tabs.actions}${d.actions.length ? ` (${fmt.num(d.actions.length)})` : ''}` },
    ...(showPse ? [{ value: 'pse', label: c.tabs.pse }] : []),
    ...(d.can.manage ? [{ value: 'regulatory', label: c.tabs.regulatory }, { value: 'history', label: c.tabs.history }] : []),
    ...(proc.data?.timeline ? [{ value: 'procedure', label: t.proc.procedure }] : []),
  ];
  const open = !['closed', 'archived', 'void'].includes(d.status);
  const name = (u: string | null) => (u ? d.names[u] ?? '—' : '—');
  const nx = c.next;
  const heroTone: Tone = d.status === 'void' ? 'neutral' : d.sifPotential || d.actualSeverity >= 4 ? 'danger' : d.highPotential || d.actualSeverity >= 3 ? 'warning' : !open ? 'success' : 'accent';
  const railTone: Tone = d.next.ready ? 'accent' : 'warning';
  /* the place where a missing point is done: the tab, and the dialog or investigation section when there is one */
  /* every jump lands on its target: the tab is opened and the page moves to it (or to the stage), also behind a dialog,
     so that closing the dialog leaves the person where the work is (the owner, 1405/09/08: links used to drop the page
     back to its top) */
  const goTo = (g: Goto | 'regulatory', item?: string) => {
    let dialog: typeof dlg = null;
    if (g === 'people') { setTab('people'); if (d.can.manage && open) dialog = 'persons'; }
    else if (g === 'classification') { setTab(d.can.manage || d.verified ? 'classification' : 'overview'); if (d.can.manage && open) dialog = 'classify'; }
    else if (g === 'causes' || g === 'investigation') { setInvFocus((item && INV_SECTION[item]) ?? (g === 'causes' ? 'causes' : null)); setTab('investigation'); }
    else if (g === 'actions') setTab('actions');
    else if (g === 'regulatory') setTab(d.can.manage ? 'regulatory' : 'overview');
    else if (g === 'procedure') { setStageFocus(item && item !== 'procedure-stages' ? item : d.next.checklist.find((x) => x.key === 'procedure-stages')?.list?.[0] ?? null); setTab(proc.data?.timeline ? 'procedure' : 'overview'); }
    else if (g === 'details') { setTab('overview'); if (d.can.edit && open) dialog = 'details'; }
    const target = g === 'procedure' ? (item && item !== 'procedure-stages' ? item : d.next.checklist.find((x) => x.key === 'procedure-stages')?.list?.[0]) : null;
    /* move first, then open the dialog: an open dialog locks the page's scrolling */
    setTimeout(() => {
      (document.getElementById(target ? `stage-${target}` : 'case-tabs') ?? document.getElementById('case-tabs'))?.scrollIntoView({ block: 'start' });
      if (dialog) setDlg(dialog);
    }, 80);
  };;
  return (
    <>
      {/* ADR-051: hero header, stage rail and the one next required action, all read from the real state of the case */}
      <CaseHero reference={d.number} title={d.title} tone={heroTone}
        kicker={<>{d.eventTypes.map((e) => (h.eventTypes as Record<string, string>)[e] ?? e).join(' · ')}<span className="text-fg-3">{fmt.sep}</span>{fmt.date(d.occurredOn)}{d.occurredTime && ` ${d.occurredTime}`}<span className="text-fg-3">{fmt.sep}</span>{h.reportedBy}: {name(d.reportedBy)}</>}
        chips={<><Badge tone={INC_TONE[d.status]}>{h.statuses[d.status]}</Badge>{d.verified ? <CategoryBadge c={d.category} /> : <Badge tone="warning" variant="outline">{nx.pending}</Badge>}
          {d.highPotential && <Badge tone="danger" icon={<Flame className="size-3" />}>{d.sifPotential ? c.sif : d.facts.reviewRequired ? nx.hipoReview : h.hipoShort}</Badge>}
          {d.location && <span className="inline-flex items-center gap-1 text-xs text-fg-2"><MapPin className="size-3.5" />{d.location}</span>}</>}
        actions={d.can.edit && open && <Button variant="secondary" onClick={() => setDlg('details')}>{t.common.edit}</Button>}
        facts={<>
          <HeroFact label={c.actual} pending={!d.verified && open ? nx.pending : undefined}><SeverityBadge v={d.actualSeverity} /></HeroFact>
          <HeroFact label={c.potential} pending={!d.verified && open ? nx.pending : undefined}><SeverityBadge v={d.potentialSeverity} /></HeroFact>
          <HeroFact label={c.people}>{fmt.num(d.personsCount)}{d.cases.recordable ? <span className="ms-1 text-xs font-medium text-fg-2">({fill(c.recordableN, { n: fmt.num(d.cases.recordable) })})</span> : null}</HeroFact>
          <HeroFact label={c.leader}>{name(d.investigationOwner)}</HeroFact>
          <HeroFact label={c.actionsOpen} tone={d.actions.some((a) => a.overdue) ? 'danger' : undefined}>{fmt.num(d.actions.filter((a) => a.status === 'open' || a.status === 'done').length)}</HeroFact>
          <HeroFact label={c.reporting} tone={d.regulatoryOverdue ? 'danger' : undefined}>{d.regulatory ? (h.reportable as Record<string, string>)[d.regulatory.reportable] : '—'}</HeroFact>
        </>} />
      {d.status === 'void' && <div className="mb-3"><Alert>{fill(h.voidedBecause, { r: d.voidReason ?? '' })}</Alert></div>}
      {d.status !== 'void' && <StageRail label={nx.rail} tone={railTone} stages={d.next.stages.map((s) => ({ key: s.stage, label: nx.stages[s.stage], state: s.state,
        hint: s.state === 'current' ? (d.status === 'review' && s.stage === 'investigate' ? nx.review : nx.now) : undefined }))} />}
      {d.status !== 'void' && <NextAction d={d} proc={proc.data?.timeline ?? null} name={name} onStep={(step) => setDlg({ step })} onGo={goTo} />}
      {proc.data?.timeline && <ProcedureStrip tl={proc.data.timeline} onOpen={(stage?: string) => goTo('procedure', stage ?? d.next.checklist.find((x) => x.key === 'procedure-stages')?.list?.[0] ?? proc.data?.timeline?.nodes.find((n) => n.status === 'active')?.id)} />}

      {/* the tab area is at least a screen high: a jump can always bring the tab bar to the top, and the page does not
         jump when a short tab replaces a long one */}
      <section className="min-h-[90vh]">
      <div id="case-tabs" className="mb-4 max-w-full scroll-mt-4 overflow-x-auto scroll-thin"><Segmented ariaLabel={c.tabs.overview} value={tab} onChange={setTab} options={tabs} /></div>

      {tab === 'overview' && <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
        <Panel title={h.details}>
          <dl className="grid grid-cols-[minmax(120px,auto)_1fr] gap-x-4 gap-y-1.5 text-sm">
            <dt className="text-fg-2">{h.location}</dt><dd>{d.location ?? '—'}</dd>
            <dt className="text-fg-2">{h.categoryL}</dt><dd className="flex items-center gap-2">{d.verified || !open ? <><CategoryBadge c={d.category} /><span className="text-xs text-fg-2">{h.cats[d.category]}</span></> : <Badge tone="warning" variant="outline">{nx.pending}</Badge>}</dd>
            {d.discoveredAt && <><dt className="text-fg-2">{h.flash.discoveredAt}</dt><dd className="num">{fmt.dateTime(d.discoveredAt)}</dd></>}
            {d.employerAwareAt && <><dt className="text-fg-2">{h.flash.awareAt}</dt><dd className="num">{fmt.dateTime(d.employerAwareAt)}</dd></>}
            {d.emergency && <><dt className="text-fg-2">{h.flash.emergency}</dt><dd>{(h.flash.emergencies as Record<string, string>)[d.emergency]}</dd></>}
            {(d.toVerify ?? []).length > 0 && <><dt className="text-fg-2">{h.flash.toVerify}</dt><dd className="flex flex-wrap gap-1">{d.toVerify.map((k) => <Badge key={k} tone="warning">{(h.flash.verifyKeys as Record<string, string>)[k]}</Badge>)}</dd></>}
          </dl>
          {d.description && <p className="mt-3 whitespace-pre-wrap text-sm"><b className="text-fg-2">{h.description}: </b>{d.description}</p>}
          {d.immediateAction && <p className="mt-2 whitespace-pre-wrap text-sm"><b className="text-fg-2">{h.immediateAction}: </b>{d.immediateAction}</p>}
          {d.photos.length > 0 && <div className="mt-3"><FileChips ids={d.photos.map((p) => p.id)} meta={Object.fromEntries(d.photos.map((p) => [p.id, p]))} href={(f) => `/api/v1/hse/incidents/${d.id}/photos/${f}`} /></div>}
        </Panel>
        <Panel title={h.summary}>
          <dl className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-1 text-sm">
            <dt className="text-fg-2">{h.reportedAt}</dt><dd className="num text-xs">{fmt.dateTime(d.reportedAt)}</dd>
            <dt className="text-fg-2">{c.assessedAt}</dt><dd className="num text-xs">{d.assessedAt ? `${fmt.dateTime(d.assessedAt)}${fmt.sep}${name(d.assessedBy)}` : '—'}</dd>
            {d.reviewedAt && <><dt className="text-fg-2">{c.reviewedAt}</dt><dd className="num text-xs">{fmt.dateTime(d.reviewedAt)}{fmt.sep}{name(d.reviewedBy)}</dd></>}
            {d.closedAt && <><dt className="text-fg-2">{h.closedAt}</dt><dd className="num text-xs">{fmt.dateTime(d.closedAt)}</dd></>}
            {d.reopened > 0 && <><dt className="text-fg-2">{c.reopened}</dt><dd className="num">{fmt.num(d.reopened)}</dd></>}
          </dl>
          {d.can.manage && d.status !== 'void' && <Button size="sm" variant="ghost" className="mt-3" onClick={() => setDlg('void')}><XCircle className="size-3.5" />{h.void}</Button>}
        </Panel>
      </div>}

      {tab === 'people' && <Panel title={c.tabs.people} icon={<Users className="size-4" />} flush actions={d.can.manage && open && <Button size="sm" variant="secondary" onClick={() => setDlg('persons')}>{t.common.edit}</Button>}>
        {d.persons.length === 0 ? <EmptyState title={c.noPeople} /> : (
          <div className="overflow-x-auto scroll-thin"><table className="w-full min-w-[720px] text-sm">
            <thead className="bg-surface-2 text-2xs text-fg-2"><tr className="[&>th]:px-3 [&>th]:py-1.5 [&>th]:text-start [&>th]:font-medium"><th>{h.person}</th><th>{h.employer}</th><th>{h.injuryClass}</th><th>{c.days}</th>{d.can.medical && <><th>{h.bodyPart}</th><th>{h.nature}</th><th>{c.rtw}</th></>}</tr></thead>
            <tbody className="divide-y divide-line">{d.persons.map((p) => (
              <tr key={p.id} className="[&>td]:px-3 [&>td]:py-1.5 [&>td]:text-xs">
                <td>{p.hidden ? <span className="text-fg-3">{h.hidden}</span> : p.person ? (/^[0-9a-f-]{36}$/i.test(p.person) ? name(p.person) : p.person) : '—'}{p.jobTitle && <span className="text-fg-2"> · {p.jobTitle}</span>}</td>
                <td>{h.employers[p.employer]}{p.employerName && ` — ${p.employerName}`}</td>
                <td>{p.injuryClass ? <>{(h.classes as Record<string, string>)[p.injuryClass]}{p.permanent && <Badge className="ms-1" tone="danger">{c.permanentShort}</Badge>}{belowNature(asPerson(p as Person)) && <Badge className="ms-1" tone="danger">{nx.checks['nature-class']}</Badge>}</> : <span className="text-warning">{c.toClassify}</span>}</td>
                <td className="num">{fmt.num(p.daysAway ?? 0)} / {fmt.num(p.daysRestricted ?? 0)}</td>
                {d.can.medical && <><td>{p.bodyPart ?? '—'}</td><td>{p.nature ? (c.natures as Record<string, string>)[p.nature] ?? p.nature : '—'}{p.illness && ` · ${c.illness}`}</td><td>{p.returnToWork ? (c.rtwStates as Record<string, string>)[p.returnToWork] : '—'}</td></>}
              </tr>))}</tbody>
          </table></div>)}
        {!d.can.medical && <p className="border-t border-line px-3 py-2 text-xs text-fg-2">{c.medicalNote}</p>}
      </Panel>}

      {tab === 'classification' && <Panel title={c.tabs.classification} icon={<Gavel className="size-4" />} actions={d.can.manage && open && <Button size="sm" variant="secondary" onClick={() => setDlg('classify')}>{t.common.edit}</Button>}>
        <table className="w-full max-w-xl text-sm"><thead className="text-2xs text-fg-2"><tr className="[&>th]:py-1 [&>th]:text-start"><th>{c.dimension}</th><th>{c.actual}</th><th>{c.potential}</th></tr></thead>
          <tbody>{DIMENSIONS.map((k) => <tr key={k} className="[&>td]:py-1"><td>{c.dims[k]}</td><td><SeverityBadge v={d.severity.actual[k]} /></td><td><SeverityBadge v={d.severity.potential[k]} /></td></tr>)}</tbody></table>
        <p className="mt-3 text-xs text-fg-2">{c.scaleHelp}</p>
        <ul className="mt-2 grid gap-1 text-2xs text-fg-2 sm:grid-cols-2">{[0, 1, 2, 3, 4, 5].map((v) => <li key={v}><SeverityBadge v={v} /> {h.sevScale[v as 0]}</li>)}</ul>
        {d.facts.highPotential && <Alert tone="info">{d.facts.reviewWhy ? c.hipoNote : c.hipoNoteNoReview}</Alert>}
      </Panel>}

      {tab === 'investigation' && <InvestigationWorkspace key={invFocus ?? ''} incidentId={d.id} title={d.title} actions={d.actions} canAddAction={d.can.manage && open && d.status !== 'draft'} focus={invFocus} />}

      {tab === 'actions' && <Panel title={h.actions} icon={<ClipboardCheck className="size-4" />} flush actions={d.can.manage && open && d.status !== 'draft' && <Button size="sm" variant="secondary" onClick={() => setDlg('action')}><Plus className="size-3.5" />{h.addAction}</Button>}>
        {d.actions.length === 0 ? <EmptyState title={h.noActions} /> : <ActionTable rows={d.actions} manage={d.can.manage} me={me} names={d.names} selfVerify={d.controls['hse.independent-verification'] === false} />}
        <p className="border-t border-line px-3 py-2 text-2xs text-fg-2">{h.capa.controlHelp}</p>
      </Panel>}
      {tab === 'actions' && d.status !== 'draft' && d.status !== 'void' && <div className="mt-4"><IncidentLessons incidentId={d.id} title={d.title} origin={d.projectId ? { projectId: d.projectId } : d.unitId ? { unitId: d.unitId } : null} canWrite={d.can.manage} /></div>}

      {tab === 'procedure' && proc.data?.timeline && <ProcedureTimeline tl={proc.data.timeline} initial={stageFocus} onSelect={setStageFocus}
        stageMeta={(n) => <SheetProgress n={n} record={proc.data!.sheets?.[n.id]} />}
        stageBody={(n) => hasSheet(n.id) ? <StageSheetPanel key={`${n.id}-${n.round}-${d.version}`} incidentId={d.id} version={d.version} n={n} record={proc.data!.sheets?.[n.id]} canEdit={proc.data!.can.stages.includes(n.id)} names={{ ...d.names, ...proc.data!.timeline!.names }}
          onGo={(l) => l === 'scope' ? goTo('investigation', 'team') : l === 'report' ? goTo('investigation', 'report') : goTo(l)} /> : null}
        stageAction={(n) => proc.data!.can.stages.includes(n.id) && !hasSheet(n.id) ? <Button size="sm" variant="secondary" onClick={() => setProcDlg({ stage: n })}>{t.proc.markDone}</Button> : null}
        deadlineAction={(d2) => {
          const r2 = proc.data!.can.deadlines[d2.id];
          const pending = d2.extensions.find((x) => x.status === 'pending');
          if (pending && r2?.decide) return <Button size="sm" variant="secondary" onClick={() => setProcDlg({ decide: pending.id })}>{t.proc.decide}</Button>;
          if (!pending && r2?.ask) return <Button size="sm" variant="ghost" onClick={() => setProcDlg({ extend: d2 })}>{t.proc.askMore}</Button>;
          return null;
        }} />}
      {procDlg && 'stage' in procDlg && <StageDoneDialog d={d} n={procDlg.stage} onClose={() => setProcDlg(null)} />}
      {procDlg && 'extend' in procDlg && <ExtendDialog d={d} dl={procDlg.extend} onClose={() => setProcDlg(null)} />}
      {procDlg && 'decide' in procDlg && <DecideDialog d={d} extensionId={procDlg.decide} onClose={() => setProcDlg(null)} />}

      {tab === 'pse' && <ProcessSafetyPanel d={d} onEdit={() => setDlg('pse')} />}

      {tab === 'regulatory' && <div className="mb-4"><Obligations incidentId={d.id} /></div>}
      {tab === 'regulatory' && <Panel title={c.tabs.regulatory} icon={<FileClock className="size-4" />} actions={d.can.manage && d.status !== 'void' && <Button size="sm" variant="secondary" onClick={() => setDlg('reg')}>{t.common.edit}</Button>}>
        {!d.regulatory ? <p className="text-sm text-fg-2">{c.noRegulatory}</p> : (
          <dl className="grid grid-cols-[minmax(160px,auto)_1fr] gap-x-4 gap-y-1.5 text-sm">
            <dt className="text-fg-2">{c.reportableQ}</dt><dd>{(h.reportable as Record<string, string>)[d.regulatory.reportable]}{d.regulatoryOverdue && <Badge className="ms-2" tone="danger">{h.regOverdue}</Badge>}</dd>
            <dt className="text-fg-2">{c.authority}</dt><dd>{[d.regulatory.jurisdiction, d.regulatory.authority].filter(Boolean).join(' · ') || '—'}</dd>
            <dt className="text-fg-2">{c.deadline}</dt><dd>{d.regulatory.deadline ? fmt.date(d.regulatory.deadline) : '—'}</dd>
            <dt className="text-fg-2">{c.notifiedOn}</dt><dd>{d.regulatory.notifiedOn ? `${fmt.date(d.regulatory.notifiedOn)}${d.regulatory.reference ? `${fmt.sep}${d.regulatory.reference}` : ''}` : '—'}</dd>
            <dt className="text-fg-2">{c.client}</dt><dd>{d.regulatory.clientRequired ? `${d.regulatory.clientNotifiedOn ? fmt.date(d.regulatory.clientNotifiedOn) : c.notYet}${d.regulatory.clientReference ? ` · ${d.regulatory.clientReference}` : ''}` : '—'}</dd>
            <dt className="text-fg-2">{c.insurance}</dt><dd>{d.regulatory.insuranceReference ?? '—'}</dd>
          </dl>)}
        <p className="mt-3 text-xs text-fg-2">{c.regulatoryNote}</p>
      </Panel>}

      {tab === 'history' && <Panel title={c.tabs.history} icon={<History className="size-4" />}>
        <ol className="flex flex-col gap-1.5 text-xs">{[...d.history].reverse().map((x, i) => (
          <li key={i} className="rounded-md bg-surface-2 px-2 py-1.5"><span className="num text-fg-2">{fmt.dateTime(x.at)}</span>{fmt.sep}{name(x.by)}{fmt.sep}<b>{(c.historyKinds as Record<string, string>)[x.kind] ?? x.kind}</b>
            {x.kind === 'status' && <span>: {x.from ? (h.statuses as Record<string, string>)[String(x.from)] ?? String(x.from) : '—'} → {(h.statuses as Record<string, string>)[String(x.to)] ?? String(x.to)}</span>}
            {x.note && <p className="mt-0.5">{x.note}</p>}</li>))}</ol>
      </Panel>}

      </section>

      {dlg === 'details' && <DetailsDialog d={d} onClose={() => setDlg(null)} />}
      {dlg === 'persons' && <PersonsDialog d={d} onClose={() => setDlg(null)} />}
      {dlg === 'classify' && <ClassifyDialog d={d} onClose={() => setDlg(null)} />}
      {dlg === 'action' && <NewActionDialog path={`/hse/incidents/${d.id}/actions`} onClose={() => setDlg(null)} />}
      {dlg === 'pse' && <PseDialog d={d} onClose={() => setDlg(null)} />}
      {dlg === 'reg' && <RegulatoryDialog d={d} onClose={() => setDlg(null)} />}
      {dlg === 'void' && <ReasonForm title={h.voidTitle} onClose={() => setDlg(null)} onSubmit={async (reason) => { await api('POST', `/hse/incidents/${d.id}/void`, { body: { reason } }); invalidate('hse'); }} />}
      {typeof dlg === 'object' && dlg && <StepDialog d={d} step={dlg.step} onClose={() => setDlg(null)} />}
    </>
  );
}

/* ADR-051: the next required action. Ready: one large button does the step. Not ready: the button opens the first
   missing point, and each point of the list opens the place where it is done. Responsible, next deadline and time
   since the report sit beside it. Those who only follow the case see it without the buttons. */
function NextAction({ d, proc, name, onStep, onGo }: { d: Case; proc: ProcTimeline | null; name: (u: string | null) => string; onStep: (step: string) => void; onGo: (g: Goto, item?: string) => void }) {
  const { t, fmt, lang } = useT();
  const c = t.hse.caseUi;
  const nx = c.next;
  const n = d.next;
  const now = useNow();
  const canAct = d.steps.length > 0;
  const stageName = (id: string) => proc?.nodes.find((x) => x.id === id)?.name[lang] ?? id;
  const who = n.who === 'leader' ? name(d.investigationOwner) : n.who === 'reporter' ? name(d.reportedBy) : n.who === 'owners' && n.owners.length ? n.owners.map((u) => name(u)).join('، ') : n.who ? nx.who[n.who] : '—';
  const pd = proc ? nextDeadline(proc) : null;
  const dues = [pd?.due ?? null, d.status === 'investigating' ? d.investigationDue : null, n.stage === 'actions' ? n.actionDue : null].filter((x): x is string => !!x).sort((a, b) => Date.parse(a) - Date.parse(b));
  const due = dues[0] ?? null;
  const late = !!due && Date.parse(due.length === 10 ? `${due}T23:59:59` : due) < now;
  const since = d.reportedAt ? Math.max(0, now - Date.parse(d.reportedAt)) : null;
  const elapsed = since === null ? '—' : since >= 86_400_000 ? fill(nx.dh, { d: fmt.num(Math.floor(since / 86_400_000)), h: fmt.num(Math.floor((since % 86_400_000) / 3_600_000)) }) : fill(nx.h, { h: fmt.num(Math.floor(since / 3_600_000)), m: fmt.num(Math.floor((since % 3_600_000) / 60_000)) });
  const first = n.checklist.find((x) => x.blocking && !x.done) ?? null;
  const Arrow = <><ArrowRight className="rtl:hidden" /><ArrowLeft className="hidden rtl:block" /></>;
  const title = (nx.titles as Record<string, string>)[n.key] ?? n.key;
  const body = !canAct && d.status === 'reported' ? c.preliminary : (nx.bodies as Record<string, string>)[n.key];
  const primary = !canAct || n.key === 'closed' ? null : n.ready && n.step
    ? <Button size="xl" variant="primary" data-testid="next-primary" onClick={() => onStep(n.step!)}>{(c.steps as Record<string, string>)[n.step] ?? title}{Arrow}</Button>
    : first ? <Button size="xl" variant="primary" data-testid="next-primary" onClick={() => onGo(first.goto, first.key)}>{nx.continue[(first.goto ?? 'details') as keyof typeof nx.continue]}{Arrow}</Button> : null;
  const others = canAct ? [...n.others, ...d.steps.filter((s) => s.step !== n.step && !n.others.includes(s.step)).map((s) => s.step)] : [];
  return (
    <NextActionCard kicker={nx.kicker} title={title} body={body} ready={n.ready || n.key === 'closed'} tone={n.key === 'closed' ? 'success' : undefined}
      checks={n.checklist.map((x) => ({
        key: x.key, done: x.done, blocking: x.blocking, label: (nx.checks as Record<string, string>)[x.key] ?? x.key,
        how: fill((nx.hows as Record<string, string>)[x.key] ?? '', { n: fmt.num(x.n ?? 0), list: (x.list ?? []).map(stageName).join('، ') }) || undefined,
        onGo: canAct && x.goto ? () => onGo(x.goto, x.key) : undefined, goLabel: x.goto ? nx.go[x.goto] : undefined,
      }))}
      primary={primary}
      secondary={others.length > 0 && <div className="flex flex-wrap items-center gap-1.5"><span className="text-xs text-fg-2">{nx.otherSteps}:</span>{others.map((s) => {
        const blocked = d.steps.find((x) => x.step === s)?.blockedBy;
        return <Button key={s} size="sm" variant="ghost" disabled={!!blocked} onClick={() => onStep(s)}>{(c.steps as Record<string, string>)[s]}</Button>; })}</div>}
      blockedNote={canAct && !n.ready ? nx.blocked : undefined}
      aside={<>
        <AsideStat icon={<UserRound />} label={nx.responsible}>{who}</AsideStat>
        <AsideStat icon={<CalendarClock />} label={nx.deadline} tone={late ? 'danger' : undefined}>{due ? <>{due.length === 10 ? fmt.date(due) : fmt.dateTime(due)}{late && <Badge className="ms-1.5" tone="danger">{nx.overdue}</Badge>}</> : <span className="font-medium text-fg-2">{nx.noDeadline}</span>}</AsideStat>
        <AsideStat icon={<Timer />} label={nx.elapsed}><span className="num">{elapsed}</span></AsideStat>
      </>} />
  );
}
function useSticky<T>(key: string, initial: T): [T, (v: T) => void] {
  const [v, setV] = useState<T>(() => { try { const x = sessionStorage.getItem(key); return x === null ? initial : (JSON.parse(x) as T); } catch { return initial; } });
  return [v, (x: T) => { setV(x); try { sessionStorage.setItem(key, JSON.stringify(x)); } catch { /* private mode */ } }];
}
function useNow(every = 60_000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const h = setInterval(() => setNow(Date.now()), every); return () => clearInterval(h); }, [every]);
  return now;
}

function StepDialog({ d, step, onClose }: { d: Case; step: string; onClose: () => void }) {
  const { t } = useT();
  const c = t.hse.caseUi;
  const toast = useToast();
  const people = usePeopleList();
  const [note, setNote] = useState('');
  const [owner, setOwner] = useState(useReady().ready.user.id);
  const [due, setDue] = useState(new Date(Date.now() + 14 * 86_400_000).toISOString().slice(0, 10));
  const needsNote = step === 'reopen' || step === 'return-review';
  return (
    <FormDialog open onOpenChange={(v) => { if (!v) onClose(); }} title={(c.steps as Record<string, string>)[step]} description={(c.stepHelp as Record<string, string>)[step]} submitLabel={(c.steps as Record<string, string>)[step]} canSubmit={!needsNote || note.trim().length >= 3}
      onSubmit={async () => { try { await api('POST', `/hse/incidents/${d.id}/step`, { body: { step, note: note.trim() || null, ...(step === 'start-investigation' ? { owner, due: due || null } : {}), expectedVersion: d.version } }); invalidate('hse'); } catch (e) { const m = errorText(t, e); if (m) toast(m, 'danger'); throw e; } }}>
      {step === 'start-investigation' && <div className="grid gap-3 sm:grid-cols-2">
        <SelectField label={c.leader} value={owner} onChange={setOwner} options={(people.data?.items ?? []).map((p) => ({ value: p.userId, label: p.displayName ?? p.userId.slice(0, 8) }))} />
        <TextField label={c.due} type="date" dir="ltr" value={due} onChange={setDue} optional />
      </div>}
      <TextField label={c.note} value={note} onChange={setNote} maxLength={1000} optional={!needsNote} />
    </FormDialog>
  );
}

function DetailsDialog({ d, onClose }: { d: Case; onClose: () => void }) {
  const { t } = useT();
  const h = t.hse;
  const [title, setTitle] = useState(d.title);
  const [types, setTypes] = useState<string[]>(d.eventTypes);
  const [occurredOn, setOccurredOn] = useState(d.occurredOn);
  const [occurredTime, setOccurredTime] = useState(d.occurredTime ?? '');
  const [location, setLocation] = useState(d.location ?? '');
  const [description, setDescription] = useState(d.description ?? '');
  const [immediateAction, setImmediateAction] = useState(d.immediateAction ?? '');
  const [privacy, setPrivacy] = useState(d.privacy);
  const [photos, setPhotos] = useState(d.photos.map((p) => p.id));
  const [meta, setMeta] = useState<Record<string, FileMeta>>(() => Object.fromEntries(d.photos.map((p) => [p.id, p])));
  return (
    <FormDialog open onOpenChange={(v) => { if (!v) onClose(); }} title={t.common.edit} submitLabel={t.common.save} wide canSubmit={title.trim().length >= 3 && types.length > 0}
      onSubmit={async () => { await api('PUT', `/hse/incidents/${d.id}`, { body: { title: title.trim(), eventTypes: types, occurredOn, occurredTime: occurredTime || null, location: location.trim() || null, description: description.trim() || null, immediateAction: immediateAction.trim() || null, privacy, photos, expectedVersion: d.version } }); invalidate('hse'); }}>
      <div className="flex flex-wrap gap-1.5">{EVENT_TYPES.map((k) => <button key={k} type="button" aria-pressed={types.includes(k)} onClick={() => setTypes((x) => (x.includes(k) ? x.filter((y) => y !== k) : [...x, k]))} className={cn('rounded-full border px-2.5 py-1 text-xs', types.includes(k) ? 'border-accent bg-accent/10' : 'border-line text-fg-2')}>{h.eventTypes[k]}</button>)}</div>
      <TextField label={h.title} value={title} onChange={setTitle} maxLength={300} />
      <div className="grid gap-3 sm:grid-cols-3">
        <TextField label={h.date} type="date" dir="ltr" value={occurredOn} onChange={setOccurredOn} />
        <TextField label={h.time} type="time" dir="ltr" value={occurredTime} onChange={setOccurredTime} optional />
        <TextField label={h.location} value={location} onChange={setLocation} maxLength={200} optional />
      </div>
      <label className="flex flex-col gap-1 text-sm font-medium">{h.description}<textarea rows={3} maxLength={5000} value={description} onChange={(e) => setDescription(e.target.value)} className="rounded-lg border border-line-input bg-surface px-2 py-1.5 text-sm font-normal" /></label>
      <label className="flex flex-col gap-1 text-sm font-medium">{h.immediateAction}<textarea rows={2} maxLength={3000} value={immediateAction} onChange={(e) => setImmediateAction(e.target.value)} className="rounded-lg border border-line-input bg-surface px-2 py-1.5 text-sm font-normal" /></label>
      <label className="flex items-start gap-2 text-sm"><Checkbox checked={privacy} onCheckedChange={(v) => setPrivacy(v === true)} /><span>{h.privacy}<span className="block text-xs text-fg-2">{h.privacyHelp}</span></span></label>
      <div className="flex flex-col gap-1 text-sm font-medium">{h.photos}<FilesInput value={photos} onChange={setPhotos} meta={meta} onMeta={(m) => setMeta((x) => ({ ...x, [m.id]: m }))} max={8} /></div>
    </FormDialog>
  );
}

/* the people affected and their outcome (safety officers) */
const asPerson = (p: Person) => ({ injuryClass: (p.injuryClass || null) as (typeof INJURY_CLASSES)[number] | null, nature: p.nature ?? null });
function PersonsDialog({ d, onClose }: { d: Case; onClose: () => void }) {
  const { t } = useT();
  const h = t.hse;
  const c = h.caseUi;
  const [rows, setRows] = useState<Person[]>(d.persons.map((p) => ({ ...p, person: p.person ?? '' })));
  const [justification, setJustification] = useState('');
  const set = (i: number, x: Partial<Person>) => setRows((r) => r.map((y, j) => (j === i ? { ...y, ...x } : y)));
  const inp = 'h-8 w-full rounded-lg border border-line-input bg-surface px-2 text-sm';
  return (
    <FormDialog open onOpenChange={(v) => { if (!v) onClose(); }} title={c.tabs.people} description={c.peopleHelp} submitLabel={t.common.save} wide canSubmit={rows.every((r) => (r.person ?? '').trim() && !belowNature(asPerson(r)))}
      onSubmit={async () => { await api('PUT', `/hse/incidents/${d.id}/persons`, { body: { persons: rows.map((r) => ({ person: (r.person ?? '').trim(), employer: r.employer, employerName: r.employerName || null, jobTitle: r.jobTitle || null, injuryClass: r.injuryClass || null, illness: !!r.illness, permanent: !!r.permanent, bodyPart: r.bodyPart || null, nature: r.nature || null, daysAway: r.injuryClass === 'lost-time' ? r.daysAway ?? 0 : 0, daysRestricted: r.injuryClass === 'restricted' || r.injuryClass === 'lost-time' ? r.daysRestricted ?? 0 : 0, returnToWork: r.returnToWork || null })), justification: justification.trim() || null, expectedVersion: d.version } }); invalidate('hse'); }}>
      {rows.map((p, i) => (
        <div key={i} className="flex flex-col gap-2 rounded-lg border border-line p-3">
          <div className="flex items-center gap-2"><span className="text-xs font-medium">{fill(c.personN, { n: String(i + 1) })}</span><Button size="icon-sm" variant="ghost" className="ms-auto" aria-label={t.common.remove} onClick={() => setRows((r) => r.filter((_, j) => j !== i))}><Trash2 className="size-3.5" /></Button></div>
          <PersonPick value={p.person ?? ''} onChange={(person) => set(i, { person })} />
          <div className="grid gap-2 sm:grid-cols-3">
            <select className={inp} value={p.employer} aria-label={h.employer} onChange={(e) => set(i, { employer: e.target.value as Person['employer'] })}>{(['own', 'subcontractor', 'third-party'] as const).map((k) => <option key={k} value={k}>{h.employers[k]}</option>)}</select>
            <input className={inp} placeholder={h.employerName} aria-label={h.employerName} value={p.employerName ?? ''} onChange={(e) => set(i, { employerName: e.target.value })} />
            <input className={inp} placeholder={h.jobTitle} aria-label={h.jobTitle} value={p.jobTitle ?? ''} onChange={(e) => set(i, { jobTitle: e.target.value })} />
            <select className={inp} value={p.injuryClass ?? ''} aria-label={h.injuryClass} onChange={(e) => set(i, { injuryClass: e.target.value || null })}><option value="">{c.toClassify}</option>{INJURY_CLASSES.map((k) => <option key={k} value={k} disabled={belowNature({ injuryClass: k, nature: p.nature })}>{h.classes[k]} — {h.classHelp[k]}</option>)}</select>
            {p.injuryClass === 'lost-time' && <input className={inp} type="number" min={0} max={180} dir="ltr" placeholder={h.daysAwayL} aria-label={h.daysAwayL} value={p.daysAway ?? 0} onChange={(e) => set(i, { daysAway: Math.max(0, Math.min(180, Math.round(Number(e.target.value) || 0))) })} />}
            {(p.injuryClass === 'restricted' || p.injuryClass === 'lost-time') && <input className={inp} type="number" min={0} max={180} dir="ltr" placeholder={h.daysRestrictedL} aria-label={h.daysRestrictedL} value={p.daysRestricted ?? 0} onChange={(e) => set(i, { daysRestricted: Math.max(0, Math.min(180, Math.round(Number(e.target.value) || 0))) })} />}
            <input className={inp} placeholder={h.bodyPart} aria-label={h.bodyPart} value={p.bodyPart ?? ''} onChange={(e) => set(i, { bodyPart: e.target.value })} />
            <select className={inp} value={p.nature ?? ''} aria-label={h.nature} onChange={(e) => set(i, { nature: e.target.value || null })}>
              <option value="">{h.nature}</option>
              {p.nature && !(INJURY_NATURES as readonly string[]).includes(p.nature) && <option value={p.nature}>{p.nature}</option>}
              {INJURY_NATURES.map((k) => <option key={k} value={k}>{c.natures[k]}</option>)}
            </select>
            <select className={inp} value={p.returnToWork ?? ''} aria-label={c.rtw} onChange={(e) => set(i, { returnToWork: e.target.value || null })}><option value="">{c.rtw}</option>{(['not-off', 'off', 'restricted', 'returned'] as const).map((k) => <option key={k} value={k}>{c.rtwStates[k]}</option>)}</select>
          </div>
          {belowNature(asPerson(p)) && <p role="alert" className="rounded-md bg-danger-soft px-2 py-1.5 text-xs font-medium text-danger">{fill(c.natureClass, { n: c.natures[injuryNatureOf(p.nature) ?? 'other'], c: (h.classes as Record<string, string>)[p.injuryClass ?? ''] ?? '' })}</p>}
          <div className="flex flex-wrap gap-4">
            <label className="flex items-center gap-2 text-sm"><Checkbox checked={!!p.permanent} onCheckedChange={(v) => set(i, { permanent: v === true })} />{h.permanent}</label>
            <label className="flex items-center gap-2 text-sm"><Checkbox checked={!!p.illness} onCheckedChange={(v) => set(i, { illness: v === true })} />{c.illness}</label>
          </div>
        </div>))}
      {rows.length < 50 && <Button size="sm" variant="ghost" className="self-start" onClick={() => setRows((r) => [...r, { id: String(r.length), seq: r.length, person: '', employer: 'own', employerName: null, injuryClass: null }])}><Plus className="size-3.5" />{h.addPersonQ}</Button>}
      {d.verified && <TextField label={c.justification} value={justification} onChange={setJustification} maxLength={1000} hint={c.justificationHelp} optional />}
    </FormDialog>
  );
}

function ClassifyDialog({ d, onClose }: { d: Case; onClose: () => void }) {
  const { t } = useT();
  const h = t.hse;
  const c = h.caseUi;
  const [actual, setActual] = useState(d.severity.actual);
  const [potential, setPotential] = useState(d.severity.potential);
  const [justification, setJustification] = useState('');
  const sel = (v: number, on: (n: number) => void, label: string, min = 0) => <select className="h-8 rounded-lg border border-line-input bg-surface px-2 text-sm" aria-label={label} value={v} onChange={(e) => on(Number(e.target.value))}>{[0, 1, 2, 3, 4, 5].filter((x) => x >= min).map((x) => <option key={x} value={x}>{x} — {h.sevScale[x as 0]}</option>)}</select>;
  return (
    <FormDialog open onOpenChange={(v) => { if (!v) onClose(); }} title={c.tabs.classification} description={c.classifyHelp} submitLabel={t.common.save} wide
      onSubmit={async () => { await api('PUT', `/hse/incidents/${d.id}/classification`, { body: { actual: { environment: actual.environment, asset: actual.asset, operations: actual.operations }, potential, justification: justification.trim() || null, expectedVersion: d.version } }); invalidate('hse'); }}>
      <table className="w-full text-sm"><thead className="text-2xs text-fg-2"><tr className="[&>th]:py-1 [&>th]:text-start"><th>{c.dimension}</th><th>{c.actual}</th><th>{c.potential}</th></tr></thead>
        <tbody>{DIMENSIONS.map((k) => (
          <tr key={k} className="[&>td]:py-1"><td>{c.dims[k]}</td>
            <td>{k === 'people' ? <span className="text-xs text-fg-2"><SeverityBadge v={actual.people} /> {c.fromPeople}</span> : sel(actual[k], (n) => { setActual((x) => ({ ...x, [k]: n })); setPotential((x) => ({ ...x, [k]: Math.max(x[k], n) })); }, `${c.actual} ${c.dims[k]}`)}</td>
            <td>{sel(potential[k], (n) => setPotential((x) => ({ ...x, [k]: n })), `${c.potential} ${c.dims[k]}`, actual[k])}</td></tr>))}</tbody></table>
      {d.verified && <TextField label={c.justification} value={justification} onChange={setJustification} maxLength={1000} hint={c.justificationHelp} optional />}
    </FormDialog>
  );
}

/* process safety: suggested tier from the consequences, confirmed by a person */
function ProcessSafetyPanel({ d, onEdit }: { d: Case; onEdit: () => void }) {
  const { t } = useT();
  const c = t.hse.caseUi;
  const ps = d.processSafety;
  return (
    <Panel title={c.tabs.pse} icon={<Flame className="size-4" />} actions={d.can.manage && d.status !== 'void' && <Button size="sm" variant="secondary" onClick={onEdit}>{t.common.edit}</Button>}>
      {!ps ? <p className="text-sm text-fg-2">{c.noPse}</p> : (
        <div className="flex flex-col gap-2 text-sm">
          <p>{ps.lopc ? c.lopcYes : c.lopcNo}{ps.material && ` · ${ps.material}`}</p>
          {ps.consequences.length > 0 && <ul className="list-disc ps-5 text-xs">{ps.consequences.map((x) => <li key={x}>{(c.pseCons as Record<string, string>)[x]}</li>)}</ul>}
          {ps.tier3 && <p className="text-xs">{c.tier3}: {(c.tier3Kinds as Record<string, string>)[ps.tier3]}</p>}
          <p className="flex flex-wrap items-center gap-2"><span className="text-xs text-fg-2">{c.suggested}</span><Badge tone="warning">{ps.suggestedTier ? fill(c.tierN, { n: String(ps.suggestedTier) }) : c.noTier}</Badge>
            <span className="text-xs text-fg-2">{c.confirmed}</span>{ps.confirmedTier === null || ps.confirmedTier === undefined ? <span className="text-xs text-warning">{c.notConfirmed}</span> : <Badge tone={ps.confirmedTier === 1 ? 'danger' : ps.confirmedTier === 2 ? 'warning' : 'neutral'}>{ps.confirmedTier ? fill(c.tierN, { n: String(ps.confirmedTier) }) : c.noTier}</Badge>}</p>
        </div>)}
      <p className="mt-3 text-xs text-fg-2">{c.pseNote}</p>
    </Panel>
  );
}

function PseDialog({ d, onClose }: { d: Case; onClose: () => void }) {
  const { t } = useT();
  const c = t.hse.caseUi;
  const ps = d.processSafety;
  const [lopc, setLopc] = useState(ps?.lopc ?? d.eventTypes.includes('loss-of-containment'));
  const [cons, setCons] = useState<PseConsequence[]>(ps?.consequences ?? d.pseSuggestionFromPersons);
  const [tier3, setTier3] = useState(ps?.tier3 ?? '');
  const [material, setMaterial] = useState(ps?.material ?? '');
  const [confirmed, setConfirmed] = useState<string>(ps?.confirmedTier === null || ps?.confirmedTier === undefined ? '' : String(ps.confirmedTier));
  const [note, setNote] = useState('');
  const suggestion = suggestTier({ lopc, consequences: cons, tier3: (tier3 || null) as never });
  return (
    <FormDialog open onOpenChange={(v) => { if (!v) onClose(); }} title={c.tabs.pse} description={c.pseHelp} submitLabel={t.common.save} wide
      onSubmit={async () => { await api('PUT', `/hse/incidents/${d.id}/process-safety`, { body: { lopc, consequences: cons, tier3: tier3 || null, material: material.trim() || null, confirmedTier: confirmed === '' ? null : Number(confirmed), note: note.trim() || null, expectedVersion: d.version } }); invalidate('hse'); }}>
      <label className="flex items-start gap-2 text-sm"><Checkbox checked={lopc} onCheckedChange={(v) => setLopc(v === true)} /><span>{c.lopc}<span className="block text-xs text-fg-2">{c.lopcHelp}</span></span></label>
      <TextField label={c.material} value={material} onChange={setMaterial} maxLength={200} optional />
      <fieldset className="flex flex-col gap-1"><legend className="mb-1 text-sm font-medium">{c.consequences}</legend>
        {PSE_CONSEQUENCES.map((k) => <label key={k} className="flex items-start gap-2 text-sm"><Checkbox checked={cons.includes(k)} onCheckedChange={(v) => setCons((x) => (v === true ? [...x, k] : x.filter((y) => y !== k)))} /><span>{c.pseCons[k]}</span></label>)}</fieldset>
      <SelectField label={c.tier3} value={tier3} onChange={setTier3} options={[{ value: '', label: '—' }, ...TIER3_KINDS.map((k) => ({ value: k, label: c.tier3Kinds[k] }))]} />
      <p className="text-sm">{c.suggested}: <Badge tone="warning">{suggestion ? fill(c.tierN, { n: String(suggestion) }) : c.noTier}</Badge></p>
      <SelectField label={c.confirmTier} value={confirmed} onChange={setConfirmed} options={[{ value: '', label: c.notConfirmed }, { value: '1', label: fill(c.tierN, { n: '1' }) }, { value: '2', label: fill(c.tierN, { n: '2' }) }, { value: '3', label: fill(c.tierN, { n: '3' }) }, { value: '0', label: c.noTier }]} />
      <TextField label={c.note} value={note} onChange={setNote} maxLength={1000} hint={c.tierNoteHelp} optional />
    </FormDialog>
  );
}

function RegulatoryDialog({ d, onClose }: { d: Case; onClose: () => void }) {
  const { t } = useT();
  const h = t.hse;
  const c = h.caseUi;
  const r = d.regulatory;
  const [reportable, setReportable] = useState<'yes' | 'no' | 'to-assess'>(r?.reportable ?? 'to-assess');
  const [jurisdiction, setJurisdiction] = useState(r?.jurisdiction ?? '');
  const [authority, setAuthority] = useState(r?.authority ?? '');
  const [deadline, setDeadline] = useState(r?.deadline ?? '');
  const [notifiedOn, setNotifiedOn] = useState(r?.notifiedOn ?? '');
  const [reference, setReference] = useState(r?.reference ?? '');
  const [clientRequired, setClientRequired] = useState(!!r?.clientRequired);
  const [clientReference, setClientReference] = useState(r?.clientReference ?? '');
  const [clientNotifiedOn, setClientNotifiedOn] = useState(r?.clientNotifiedOn ?? '');
  const [insurance, setInsurance] = useState(r?.insuranceReference ?? '');
  return (
    <FormDialog open onOpenChange={(v) => { if (!v) onClose(); }} title={c.tabs.regulatory} description={c.regulatoryNote} submitLabel={t.common.save} wide
      onSubmit={async () => { await api('PUT', `/hse/incidents/${d.id}/regulatory`, { body: { reportable, jurisdiction: jurisdiction.trim() || null, authority: authority.trim() || null, deadline: deadline || null, notifiedOn: notifiedOn || null, reference: reference.trim() || null, clientRequired, clientReference: clientReference.trim() || null, clientNotifiedOn: clientNotifiedOn || null, insuranceReference: insurance.trim() || null, expectedVersion: d.version } }); invalidate('hse'); }}>
      <SelectField label={c.reportableQ} value={reportable} onChange={(v) => setReportable(v as typeof reportable)} options={(['to-assess', 'yes', 'no'] as const).map((k) => ({ value: k, label: h.reportable[k] }))} />
      <div className="grid gap-3 sm:grid-cols-2">
        <TextField label={c.jurisdiction} value={jurisdiction} onChange={setJurisdiction} maxLength={80} optional />
        <TextField label={c.authority} value={authority} onChange={setAuthority} maxLength={200} optional />
        <TextField label={c.deadline} type="date" dir="ltr" value={deadline} onChange={setDeadline} optional />
        <TextField label={c.notifiedOn} type="date" dir="ltr" value={notifiedOn} onChange={setNotifiedOn} optional />
        <TextField label={c.reference} value={reference} onChange={setReference} maxLength={120} optional />
        <TextField label={c.insurance} value={insurance} onChange={setInsurance} maxLength={120} optional />
      </div>
      <label className="flex items-center gap-2 text-sm"><Checkbox checked={clientRequired} onCheckedChange={(v) => setClientRequired(v === true)} />{c.clientRequired}</label>
      {clientRequired && <div className="grid gap-3 sm:grid-cols-2">
        <TextField label={c.clientNotifiedOn} type="date" dir="ltr" value={clientNotifiedOn} onChange={setClientNotifiedOn} optional />
        <TextField label={c.clientReference} value={clientReference} onChange={setClientReference} maxLength={120} optional />
      </div>}
    </FormDialog>
  );
}

function ReasonForm({ title, onClose, onSubmit }: { title: string; onClose: () => void; onSubmit: (reason: string) => Promise<void> }) {
  const { t } = useT();
  const [reason, setReason] = useState('');
  return <FormDialog open onOpenChange={(v) => { if (!v) onClose(); }} title={title} submitLabel={t.common.save} canSubmit={reason.trim().length >= 3} onSubmit={() => onSubmit(reason.trim())}>
    <TextField label={t.site.reason} value={reason} onChange={setReason} maxLength={1000} autoFocus />
  </FormDialog>;
}

/* ---------------------------------------------------------------- the procedure of the case (ADR-047) */

/* under the header: where the procedure stands, and its nearest deadline */
function ProcedureStrip({ tl, onOpen }: { tl: ProcTimeline; onOpen: (stage?: string) => void }) {
  const { t, lang } = useT();
  const nd = nextDeadline(tl);
  const node = nd?.nodeId ? tl.nodes.find((n) => n.id === nd.nodeId) : null;
  return (
    <div className="mb-3 rounded-xl border border-line bg-surface p-3">
      <div className="mb-2 flex flex-wrap items-center gap-2 text-xs">
        <button type="button" className="font-medium hover:text-accent hover:underline" onClick={() => onOpen()}>{t.proc.procedure}: {tl.procedure.name[lang]}</button>
        {nd && <span className="ms-auto inline-flex items-center gap-2 text-fg-2">{t.proc.next}: {node ? node.name[lang] : nd.label}<ClockBadge c={liveClock(nd, Date.parse(tl.now))} /></span>}
      </div>
      <LifecycleBar tl={tl} onSelect={(id) => onOpen(id)} />
    </div>
  );
}

function StageDoneDialog({ d, n, onClose }: { d: Case; n: ProcNodeView; onClose: () => void }) {
  const { t, lang } = useT();
  const toast = useToast();
  const [note, setNote] = useState('');
  return (
    <FormDialog open onOpenChange={(v) => { if (!v) onClose(); }} title={fill(t.proc.markDoneTitle, { s: n.name[lang] })} description={t.proc.markDoneHelp} submitLabel={t.proc.markDone}
      onSubmit={async () => { try { await api('POST', `/hse/incidents/${d.id}/procedure/stages/${n.id}`, { body: { note: note.trim() || null, expectedVersion: d.version } }); invalidate('hse'); } catch (e) { const m = errorText(t, e); if (m) toast(m, 'danger'); throw e; } }}>
      <TextField label={t.hse.caseUi.note} value={note} onChange={setNote} maxLength={1000} optional />
    </FormDialog>
  );
}

function ExtendDialog({ d, dl, onClose }: { d: Case; dl: ProcDeadline; onClose: () => void }) {
  const { t } = useT();
  const toast = useToast();
  const [to, setTo] = useState('');
  const [reason, setReason] = useState('');
  return (
    <FormDialog open onOpenChange={(v) => { if (!v) onClose(); }} title={t.proc.askMore} description={t.hse.capa.extHelp} submitLabel={t.proc.askMore} canSubmit={!!to && reason.trim().length >= 5 && new Date(to).getTime() > Date.parse(dl.due ?? '')}
      onSubmit={async () => { try { await api('POST', `/hse/incidents/${d.id}/procedure/deadlines/${dl.id}/extension`, { body: { to: new Date(to).toISOString(), reason: reason.trim() } }); invalidate('hse'); } catch (e) { const m = errorText(t, e); if (m) toast(m, 'danger'); throw e; } }}>
      <TextField label={t.proc.newDue} type="datetime-local" dir="ltr" value={to} onChange={setTo} />
      <TextField label={t.proc.reason} value={reason} onChange={setReason} maxLength={1000} />
    </FormDialog>
  );
}

function DecideDialog({ d, extensionId, onClose }: { d: Case; extensionId: string; onClose: () => void }) {
  const { t } = useT();
  const toast = useToast();
  const [note, setNote] = useState('');
  const decide = async (approve: boolean) => { try { await api('POST', `/hse/incidents/${d.id}/procedure/extensions/${extensionId}/decide`, { body: { approve, note: note.trim() || null } }); invalidate('hse'); onClose(); } catch (e) { const m = errorText(t, e); if (m) toast(m, 'danger'); } };
  return (
    <FormDialog open onOpenChange={(v) => { if (!v) onClose(); }} title={t.proc.decide} description={t.hse.capa.extHelp} submitLabel={t.proc.grant} onSubmit={() => decide(true)}>
      <TextField label={t.hse.caseUi.note} value={note} onChange={setNote} maxLength={1000} optional />
      <Button variant="ghost" size="sm" className="self-start" disabled={note.trim().length < 3} onClick={() => void decide(false)}>{t.proc.refuse}</Button>
    </FormDialog>
  );
}
