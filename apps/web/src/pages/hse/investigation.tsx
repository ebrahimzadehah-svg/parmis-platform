/* The investigation workspace of an incident (ADR-046 phase C; docs/architecture/INCIDENT_INVESTIGATION_WORKFLOW.md).
   One place for the safety officers, the leader and the team: scope and terms of reference, team and methods, a
   timeline of facts and hypotheses, an evidence register with its custody, interviews (confidential ones read by the
   safety officers and the leader only), causes at several levels linked to their evidence and validated by a safety
   officer, shown as a list, the five whys, a fishbone and a cause tree, the barriers with a bow-tie, findings and
   recommendations that become actions, and the report. The software never validates a conclusion: a person does. */
import { useMemo, useState, type ReactNode } from 'react';
import { CheckCircle2, Circle, Plus, Save, Send, Trash2, Undo2 } from 'lucide-react';
import { Badge, Button, Checkbox, Panel, Segmented, cn, type Tone } from '@pax/ui';
import { CAUSE_CATEGORIES, CAUSE_LEVELS, METHODS, causeTree, fishbone, whyChain, type Cause, type CauseNode } from '@pax/domain';
import { api } from '@/lib/api';
import { invalidate, useResource } from '@/lib/data';
import type { FileMeta } from '@/lib/files';
import { fill, useT } from '@/lib/i18n';
import { useReady } from '@/lib/session';
import { Alert, errorText, useToast } from '@/lib/ui';
import { Loaded } from '../common';
import { usePeopleList } from '../forms/fields';
import { FileChips, FilesInput } from '../forms/files';
import { NewActionDialog, type HseAction } from './hse';

type Claim = 'hypothesis' | 'validated' | 'rejected';
interface TimelineEntry { id: string; at: string; text: string; kind: 'fact' | 'hypothesis'; source?: string | null }
interface Evidence { id: string; kind: 'photo' | 'document' | 'physical' | 'record' | 'data' | 'statement'; description: string; location?: string | null; collectedBy?: string | null; collectedAt?: string | null; fileIds: string[]; custody: { at: string; by: string; action: string }[] }
interface Interview { id: string; person: string; role?: string | null; date: string; interviewer?: string | null; summary: string; fileIds: string[]; confidential: boolean; hidden?: boolean }
interface Barrier { id: string; name: string; side: 'prevention' | 'mitigation'; state: 'effective' | 'failed' | 'missing' | 'not-tested'; causeId?: string | null; note?: string | null }
interface Finding { id: string; text: string; status: 'fact' | 'hypothesis' | 'approved'; evidenceIds: string[] }
interface Recommendation { id: string; text: string; causeId?: string | null; actionId?: string | null }
interface Workspace {
  scope?: string | null; objectives?: string | null; termsOfReference?: string | null; plan?: string | null; team: string[]; methods: string[];
  timeline: TimelineEntry[]; evidence: Evidence[]; interviews: Interview[]; causes: Cause[]; barriers: Barrier[]; findings: Finding[]; recommendations: Recommendation[];
  topEvent?: string | null; threats?: string[]; consequences?: string[];
  report: { summary?: string | null; conclusions?: string | null; status: 'draft' | 'submitted' | 'approved'; submittedBy?: string | null; submittedAt?: string | null; approvedBy?: string | null; approvedAt?: string | null };
}
interface Loaded extends Workspace { version: number; files: FileMeta[]; formal: boolean; blocks: string[]; can: { edit: boolean; validate: boolean; submit: boolean; withdraw: boolean }; names: Record<string, string | null> }

const SECTIONS = ['scope', 'timeline', 'evidence', 'interviews', 'causes', 'barriers', 'findings', 'report'] as const;
type Section = (typeof SECTIONS)[number];
const newId = () => Math.random().toString(36).slice(2, 10);
const CLAIM_TONE: Record<Claim, Tone> = { hypothesis: 'warning', validated: 'success', rejected: 'neutral' };
const BARRIER_TONE: Record<Barrier['state'], Tone> = { effective: 'success', failed: 'danger', missing: 'danger', 'not-tested': 'neutral' };
const inp = 'h-8 w-full rounded-md border border-line-input bg-surface px-2 text-sm disabled:bg-surface-2 disabled:text-fg-2';
const area = 'w-full rounded-md border border-line-input bg-surface px-2 py-1.5 text-sm disabled:bg-surface-2 disabled:text-fg-2';

export function InvestigationWorkspace({ incidentId, title, actions, canAddAction }: { incidentId: string; title: string; actions: HseAction[]; canAddAction: boolean }) {
  const r = useResource((signal) => api<Loaded>('GET', `/hse/incidents/${incidentId}/investigation`, { signal }), [incidentId], ['hse']);
  return <Loaded r={r}>{(d) => <Editor key={`${incidentId}-${d.version}`} incidentId={incidentId} title={title} d={d} actions={actions} canAddAction={canAddAction} />}</Loaded>;
}

function Editor({ incidentId, title, d, actions, canAddAction }: { incidentId: string; title: string; d: Loaded; actions: HseAction[]; canAddAction: boolean }) {
  const { t, fmt } = useT();
  const v = t.hse.inv;
  const toast = useToast();
  const [w, setW] = useState<Workspace>(() => structuredClone(d));
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [section, setSection] = useState<Section>('scope');
  const [meta, setMeta] = useState<Record<string, FileMeta>>(() => Object.fromEntries(d.files.map((f) => [f.id, f])));
  const [toAction, setToAction] = useState<Recommendation | null>(null);
  const ro = !d.can.edit;
  const upd = (f: (x: Workspace) => void) => { setW((x) => { const y = structuredClone(x); f(y); return y; }); setDirty(true); };
  const name = (u?: string | null) => (u ? d.names[u] ?? '—' : '—');
  const fileHref = (f: string) => `/api/v1/hse/incidents/${incidentId}/investigation/files/${f}`;
  const onMeta = (m: FileMeta) => setMeta((x) => ({ ...x, [m.id]: m }));

  const save = async () => {
    setBusy(true);
    try {
      await api('PUT', `/hse/incidents/${incidentId}/investigation`, { body: {
        scope: w.scope || null, objectives: w.objectives || null, termsOfReference: w.termsOfReference || null, plan: w.plan || null, team: w.team, methods: w.methods,
        timeline: w.timeline.map((x) => ({ ...x, source: x.source || null })),
        evidence: w.evidence.map((x) => ({ ...x, location: x.location || null, collectedBy: x.collectedBy || null, collectedAt: x.collectedAt || null })),
        interviews: w.interviews.filter((i) => !i.hidden).map(({ hidden, ...i }) => { void hidden; return { ...i, role: i.role || null, interviewer: i.interviewer || null }; }),
        causes: w.causes.map((c) => ({ id: c.id, level: c.level, category: c.category, text: c.text, status: c.status, parentId: c.parentId || null, evidenceIds: c.evidenceIds })),
        barriers: w.barriers.map((x) => ({ ...x, causeId: x.causeId || null, note: x.note || null })), findings: w.findings,
        recommendations: w.recommendations.map((x) => ({ ...x, causeId: x.causeId || null, actionId: x.actionId ?? null })),
        topEvent: w.topEvent || null, threats: (w.threats ?? []).filter((x) => x.trim()), consequences: (w.consequences ?? []).filter((x) => x.trim()),
        summary: w.report.summary || null, conclusions: w.report.conclusions || null, expectedVersion: d.version,
      } });
      setDirty(false); toast(v.saved); invalidate('hse');
    } catch (e) { const m = errorText(t, e); if (m) toast(m, 'danger'); } finally { setBusy(false); }
  };
  const reportStep = async (step: 'submit' | 'withdraw') => {
    setBusy(true);
    try { await api('POST', `/hse/incidents/${incidentId}/investigation/report`, { body: { step, expectedVersion: d.version } }); invalidate('hse'); }
    catch (e) { const m = errorText(t, e); if (m) toast(m, 'danger'); } finally { setBusy(false); }
  };
  const count: Partial<Record<Section, number>> = { timeline: w.timeline.length, evidence: w.evidence.length, interviews: w.interviews.length, causes: w.causes.length, barriers: w.barriers.length, findings: w.findings.length + w.recommendations.length };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2 rounded-lg border border-line bg-surface p-3">
        <p className="min-w-0 flex-1 text-xs text-fg-2">{v.intro}</p>
        <Badge tone={w.report.status === 'approved' ? 'success' : w.report.status === 'submitted' ? 'info' : 'neutral'}>{v.reportStatus[w.report.status]}</Badge>
        {dirty && <span className="text-2xs text-warning">{v.unsaved}</span>}
        {!ro && <Button size="sm" disabled={!dirty || busy} onClick={save}><Save className="size-3.5" />{v.save}</Button>}
      </div>
      {ro && <Alert tone="info">{v.readOnly}</Alert>}
      <Checklist d={d} />
      <div className="max-w-full overflow-x-auto scroll-thin">
        <Segmented ariaLabel={t.hse.caseUi.tabs.investigation} value={section} onChange={(x) => setSection(x as Section)}
          options={SECTIONS.map((s) => ({ value: s, label: `${v.sections[s]}${count[s] ? ` (${fmt.num(count[s]!)})` : ''}` }))} />
      </div>

      {section === 'scope' && <Panel title={v.sections.scope}>
        <div className="grid gap-3 lg:grid-cols-2">
          <Area label={v.scope} value={w.scope} onChange={(x) => upd((y) => { y.scope = x; })} ro={ro} max={3000} />
          <Area label={v.objectives} value={w.objectives} onChange={(x) => upd((y) => { y.objectives = x; })} ro={ro} max={3000} />
          <Area label={v.tor} hint={v.torHelp} value={w.termsOfReference} onChange={(x) => upd((y) => { y.termsOfReference = x; })} ro={ro} max={5000} rows={4} />
          <Area label={v.plan} value={w.plan} onChange={(x) => upd((y) => { y.plan = x; })} ro={ro} max={3000} rows={4} />
        </div>
        <div className="mt-3 grid gap-3 lg:grid-cols-2">
          <TeamPick team={w.team} ro={ro} names={d.names} onChange={(team) => upd((y) => { y.team = team; })} />
          <fieldset><legend className="mb-1 text-sm font-medium">{v.methods}</legend>
            <div className="flex flex-wrap gap-1.5">{METHODS.map((m) => <Chip key={m} on={w.methods.includes(m)} ro={ro} onClick={() => upd((y) => { y.methods = y.methods.includes(m) ? y.methods.filter((z) => z !== m) : [...y.methods, m]; })}>{v.methodNames[m]}</Chip>)}</div>
          </fieldset>
        </div>
      </Panel>}

      {section === 'timeline' && <Panel title={v.sections.timeline} actions={!ro && <AddBtn onClick={() => upd((y) => { y.timeline.push({ id: newId(), at: new Date().toISOString().slice(0, 16), text: '', kind: 'fact', source: null }); })} />}>
        {w.timeline.length === 0 ? <Empty>{v.noTimeline}</Empty> : (
          <ol className="flex flex-col gap-2">{[...w.timeline].map((x, i) => ({ x, i })).sort((a, b) => a.x.at.localeCompare(b.x.at)).map(({ x, i }) => (
            <li key={x.id} className={cn('grid gap-2 rounded-md border-s-4 bg-surface-2 p-2 sm:grid-cols-[170px_120px_1fr_160px_auto]', x.kind === 'fact' ? 'border-accent' : 'border-warning')}>
              <input className={inp} type="datetime-local" dir="ltr" aria-label={v.at} disabled={ro} value={x.at} onChange={(e) => upd((y) => { y.timeline[i]!.at = e.target.value; })} />
              <select className={inp} aria-label={v.kind} disabled={ro} value={x.kind} onChange={(e) => upd((y) => { y.timeline[i]!.kind = e.target.value as TimelineEntry['kind']; })}><option value="fact">{v.fact}</option><option value="hypothesis">{v.hypothesis}</option></select>
              <input className={inp} aria-label={v.text} placeholder={v.text} maxLength={1000} disabled={ro} value={x.text} onChange={(e) => upd((y) => { y.timeline[i]!.text = e.target.value; })} />
              <input className={inp} aria-label={v.source} placeholder={v.source} maxLength={200} disabled={ro} value={x.source ?? ''} onChange={(e) => upd((y) => { y.timeline[i]!.source = e.target.value; })} />
              {!ro && <DelBtn onClick={() => upd((y) => { y.timeline.splice(i, 1); })} />}
            </li>))}</ol>)}
      </Panel>}

      {section === 'evidence' && <Panel title={v.sections.evidence} actions={!ro && <AddBtn onClick={() => upd((y) => { y.evidence.push({ id: newId(), kind: 'photo', description: '', location: null, collectedBy: null, collectedAt: null, fileIds: [], custody: [] }); })} />}>
        {w.evidence.length === 0 ? <Empty>{v.noEvidence}</Empty> : <div className="flex flex-col gap-3">{w.evidence.map((x, i) => (
          <div key={x.id} className="flex flex-col gap-2 rounded-lg border border-line p-3">
            <div className="flex items-center gap-2"><Badge tone="neutral">E{i + 1}</Badge><span className="text-xs text-fg-2">{v.evKinds[x.kind]}</span>{!ro && <DelBtn className="ms-auto" onClick={() => upd((y) => { y.evidence.splice(i, 1); })} />}</div>
            <div className="grid gap-2 sm:grid-cols-4">
              <select className={inp} aria-label={v.kind} disabled={ro} value={x.kind} onChange={(e) => upd((y) => { y.evidence[i]!.kind = e.target.value as Evidence['kind']; })}>{(Object.keys(v.evKinds) as Evidence['kind'][]).map((k) => <option key={k} value={k}>{v.evKinds[k]}</option>)}</select>
              <input className={cn(inp, 'sm:col-span-3')} aria-label={v.description} placeholder={v.description} maxLength={1000} disabled={ro} value={x.description} onChange={(e) => upd((y) => { y.evidence[i]!.description = e.target.value; })} />
              <input className={inp} aria-label={v.location} placeholder={v.location} maxLength={200} disabled={ro} value={x.location ?? ''} onChange={(e) => upd((y) => { y.evidence[i]!.location = e.target.value; })} />
              <input className={inp} aria-label={v.collectedBy} placeholder={v.collectedBy} maxLength={200} disabled={ro} value={x.collectedBy ?? ''} onChange={(e) => upd((y) => { y.evidence[i]!.collectedBy = e.target.value; })} />
              <input className={inp} type="date" dir="ltr" aria-label={v.collectedAt} disabled={ro} value={x.collectedAt ?? ''} onChange={(e) => upd((y) => { y.evidence[i]!.collectedAt = e.target.value; })} />
            </div>
            {ro ? (x.fileIds.length > 0 && <FileChips ids={x.fileIds} meta={meta} href={fileHref} />) : <div className="text-sm">{v.files}<FilesInput compact value={x.fileIds} onChange={(ids) => upd((y) => { y.evidence[i]!.fileIds = ids; })} meta={meta} onMeta={onMeta} max={10} /></div>}
            <Custody e={x} ro={ro} onAdd={(c) => upd((y) => { y.evidence[i]!.custody.push(c); })} />
          </div>))}</div>}
      </Panel>}

      {section === 'interviews' && <Panel title={v.sections.interviews} actions={!ro && <AddBtn onClick={() => upd((y) => { y.interviews.push({ id: newId(), person: '', role: null, date: new Date().toISOString().slice(0, 10), interviewer: null, summary: '', fileIds: [], confidential: false }); })} />}>
        {w.interviews.length === 0 ? <Empty>{v.noInterviews}</Empty> : <div className="flex flex-col gap-3">{w.interviews.map((x, i) => x.hidden ? (
          <p key={x.id} className="rounded-md bg-surface-2 px-3 py-2 text-xs text-fg-2">🔒 {v.hiddenInterview} · {fmt.date(x.date)}</p>
        ) : (
          <div key={x.id} className="flex flex-col gap-2 rounded-lg border border-line p-3">
            <div className="grid gap-2 sm:grid-cols-4">
              <input className={inp} aria-label={v.person} placeholder={v.person} maxLength={200} disabled={ro} value={x.person} onChange={(e) => upd((y) => { y.interviews[i]!.person = e.target.value; })} />
              <input className={inp} aria-label={v.role} placeholder={v.role} maxLength={120} disabled={ro} value={x.role ?? ''} onChange={(e) => upd((y) => { y.interviews[i]!.role = e.target.value; })} />
              <input className={inp} type="date" dir="ltr" aria-label={v.date} disabled={ro} value={x.date} onChange={(e) => upd((y) => { y.interviews[i]!.date = e.target.value; })} />
              <input className={inp} aria-label={v.interviewer} placeholder={v.interviewer} maxLength={200} disabled={ro} value={x.interviewer ?? ''} onChange={(e) => upd((y) => { y.interviews[i]!.interviewer = e.target.value; })} />
            </div>
            <textarea className={area} rows={3} aria-label={v.summary} placeholder={v.summary} maxLength={5000} disabled={ro} value={x.summary} onChange={(e) => upd((y) => { y.interviews[i]!.summary = e.target.value; })} />
            <div className="flex flex-wrap items-center gap-3">
              <label className="flex items-start gap-2 text-sm"><Checkbox disabled={ro} checked={x.confidential} onCheckedChange={(c) => upd((y) => { y.interviews[i]!.confidential = c === true; })} /><span>{v.confidential}<span className="block text-2xs text-fg-2">{v.confidentialHelp}</span></span></label>
              {!ro && <DelBtn className="ms-auto" onClick={() => upd((y) => { y.interviews.splice(i, 1); })} />}
            </div>
            {ro ? (x.fileIds.length > 0 && <FileChips ids={x.fileIds} meta={meta} href={fileHref} />) : <FilesInput compact value={x.fileIds} onChange={(ids) => upd((y) => { y.interviews[i]!.fileIds = ids; })} meta={meta} onMeta={onMeta} max={5} />}
          </div>))}</div>}
      </Panel>}

      {section === 'causes' && <Causes w={w} d={d} ro={ro} upd={upd} title={title} name={name} />}

      {section === 'barriers' && <Barriers w={w} ro={ro} upd={upd} title={title} />}

      {section === 'findings' && <div className="grid gap-3 lg:grid-cols-2">
        <Panel title={v.finding} actions={!ro && <AddBtn onClick={() => upd((y) => { y.findings.push({ id: newId(), text: '', status: 'hypothesis', evidenceIds: [] }); })} />}>
          {w.findings.length === 0 ? <Empty>{v.noFindings}</Empty> : <div className="flex flex-col gap-2">{w.findings.map((x, i) => (
            <div key={x.id} className="flex flex-col gap-1.5 rounded-md border border-line p-2">
              <textarea className={area} rows={2} aria-label={v.finding} maxLength={2000} disabled={ro} value={x.text} onChange={(e) => upd((y) => { y.findings[i]!.text = e.target.value; })} />
              <div className="flex flex-wrap items-center gap-2">
                <select className={cn(inp, 'w-auto')} aria-label={v.state} disabled={ro} value={x.status} onChange={(e) => upd((y) => { y.findings[i]!.status = e.target.value as Finding['status']; })}>{(['fact', 'hypothesis', 'approved'] as const).map((k) => <option key={k} value={k}>{v.findingStates[k]}</option>)}</select>
                <EvidencePick all={w.evidence} value={x.evidenceIds} ro={ro} onChange={(ids) => upd((y) => { y.findings[i]!.evidenceIds = ids; })} />
                {!ro && <DelBtn className="ms-auto" onClick={() => upd((y) => { y.findings.splice(i, 1); })} />}
              </div>
            </div>))}</div>}
        </Panel>
        <Panel title={v.recommendation} actions={!ro && <AddBtn onClick={() => upd((y) => { y.recommendations.push({ id: newId(), text: '', causeId: null, actionId: null }); })} />}>
          {w.recommendations.length === 0 ? <Empty>{v.noRecommendations}</Empty> : <div className="flex flex-col gap-2">{w.recommendations.map((x, i) => {
            const act = x.actionId ? actions.find((a) => a.id === x.actionId) : undefined;
            return (
              <div key={x.id} className="flex flex-col gap-1.5 rounded-md border border-line p-2">
                <input className={inp} aria-label={v.recommendation} maxLength={1000} disabled={ro} value={x.text} onChange={(e) => upd((y) => { y.recommendations[i]!.text = e.target.value; })} />
                <div className="flex flex-wrap items-center gap-2">
                  <CausePick causes={w.causes} value={x.causeId ?? ''} ro={ro} onChange={(c) => upd((y) => { y.recommendations[i]!.causeId = c || null; })} />
                  {x.actionId ? <Badge tone="info">{fill(v.actionOf, { n: act?.reference ?? act?.title ?? '' })}</Badge>
                    : canAddAction && <Button size="sm" variant="secondary" disabled={dirty || !x.text.trim()} title={dirty ? v.saveFirst : undefined} onClick={() => setToAction(x)}>{v.toAction}</Button>}
                  {!ro && !x.actionId && <DelBtn className="ms-auto" onClick={() => upd((y) => { y.recommendations.splice(i, 1); })} />}
                </div>
              </div>);
          })}</div>}
        </Panel>
      </div>}

      {section === 'report' && <Panel title={v.sections.report}>
        <div className="grid gap-3 lg:grid-cols-2">
          <Area label={v.reportSummary} value={w.report.summary} onChange={(x) => upd((y) => { y.report.summary = x; })} ro={ro} max={5000} rows={6} />
          <Area label={v.conclusions} value={w.report.conclusions} onChange={(x) => upd((y) => { y.report.conclusions = x; })} ro={ro} max={5000} rows={6} />
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-fg-2">
          {w.report.submittedAt && <span>{fill(v.submittedBy, { n: name(w.report.submittedBy), d: fmt.dateTime(w.report.submittedAt) })}</span>}
          {w.report.approvedAt && <span>· {fill(v.approvedBy, { n: name(w.report.approvedBy), d: fmt.dateTime(w.report.approvedAt) })}</span>}
          <span className="ms-auto flex gap-2">
            {d.can.submit && <Button size="sm" disabled={dirty || busy} title={dirty ? v.saveFirst : undefined} onClick={() => reportStep('submit')}><Send className="size-3.5" />{v.submit}</Button>}
            {d.can.withdraw && <Button size="sm" variant="secondary" disabled={busy} onClick={() => reportStep('withdraw')}><Undo2 className="size-3.5" />{v.withdraw}</Button>}
          </span>
        </div>
        <p className="mt-2 text-2xs text-fg-2">{v.approvedOnComplete}</p>
      </Panel>}

      {toAction && <NewActionDialog path={`/hse/incidents/${incidentId}/actions`} causes={w.causes} preset={{ title: toAction.text, causeId: toAction.causeId ?? null, recommendationId: toAction.id }} onClose={() => setToAction(null)} />}
    </div>
  );
}

/* what is still missing before the investigation can be completed */
function Checklist({ d }: { d: Loaded }) {
  const { t } = useT();
  const v = t.hse.inv;
  const items = (d.formal ? ['root-cause', 'terms-of-reference', 'team', 'report'] : ['root-cause']) as (keyof typeof v.blocks)[];
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-lg border border-line bg-surface px-3 py-2 text-xs">
      <span className="font-medium">{v.checklist}</span>
      {items.map((k) => { const ok = !d.blocks.includes(k); return <span key={k} className={cn('inline-flex items-center gap-1', ok ? 'text-success' : 'text-fg-2')}>{ok ? <CheckCircle2 className="size-3.5" /> : <Circle className="size-3.5" />}{v.blocks[k]}</span>; })}
      {d.formal && <span className="text-2xs text-fg-3">{v.formal}</span>}
    </div>
  );
}

function Causes({ w, d, ro, upd, title, name }: { w: Workspace; d: Loaded; ro: boolean; upd: (f: (x: Workspace) => void) => void; title: string; name: (u?: string | null) => string }) {
  const { t } = useT();
  const v = t.hse.inv;
  const h = t.hse;
  const [view, setView] = useState<'list' | 'why' | 'fishbone' | 'tree'>('list');
  return (
    <Panel title={v.sections.causes} actions={<div className="flex items-center gap-2">
      <Segmented ariaLabel={v.sections.causes} value={view} onChange={(x) => setView(x as typeof view)} options={(['list', 'why', 'fishbone', 'tree'] as const).map((k) => ({ value: k, label: v.views[k] }))} />
      {!ro && view === 'list' && <AddBtn onClick={() => upd((y) => { y.causes.push({ id: newId(), level: 'direct', category: 'procedure', text: '', status: 'hypothesis', parentId: null, evidenceIds: [] }); })} />}
    </div>}>
      {view === 'list' && (w.causes.length === 0 ? <Empty>{v.noCauses}</Empty> : <div className="flex flex-col gap-2">{w.causes.map((c, i) => {
        const server = d.causes.find((x) => x.id === c.id);
        return (
          <div key={c.id} className={cn('flex flex-col gap-1.5 rounded-md border p-2', c.level === 'root' ? 'border-accent/50' : 'border-line', c.status === 'rejected' && 'opacity-60')}>
            <div className="grid gap-2 sm:grid-cols-[130px_150px_1fr]">
              <select className={inp} aria-label={v.level} disabled={ro} value={c.level} onChange={(e) => upd((y) => { y.causes[i]!.level = e.target.value as Cause['level']; })}>{CAUSE_LEVELS.map((k) => <option key={k} value={k}>{v.levels[k]}</option>)}</select>
              <select className={inp} aria-label={v.category} disabled={ro} value={c.category} onChange={(e) => upd((y) => { y.causes[i]!.category = e.target.value as Cause['category']; })}>{CAUSE_CATEGORIES.map((k) => <option key={k} value={k}>{h.causes[k]}</option>)}</select>
              <input className={inp} aria-label={v.text} maxLength={1000} disabled={ro} value={c.text} onChange={(e) => upd((y) => { y.causes[i]!.text = e.target.value; })} />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <label className="flex items-center gap-1 text-2xs text-fg-2">{v.parent}
                <select className={cn(inp, 'h-7 w-auto max-w-[220px]')} disabled={ro} value={c.parentId ?? ''} onChange={(e) => upd((y) => { y.causes[i]!.parentId = e.target.value || null; })}>
                  <option value="">{v.none}</option>{w.causes.filter((x) => x.id !== c.id).map((x) => <option key={x.id} value={x.id}>{x.text.slice(0, 50) || x.id}</option>)}</select></label>
              <EvidencePick all={w.evidence} value={c.evidenceIds} ro={ro} onChange={(ids) => upd((y) => { y.causes[i]!.evidenceIds = ids; })} />
              <Badge tone={CLAIM_TONE[c.status]}>{v.claim[c.status]}</Badge>
              {server?.validatedBy && c.status === server.status && c.status !== 'hypothesis' && <span className="text-2xs text-fg-2">{fill(v.validatedBy, { n: name(server.validatedBy) })}</span>}
              <span className="ms-auto flex gap-1">
                {d.can.validate && !ro && c.status !== 'validated' && <Button size="sm" variant="secondary" onClick={() => upd((y) => { y.causes[i]!.status = 'validated'; })}>{v.validate}</Button>}
                {d.can.validate && !ro && c.status !== 'rejected' && <Button size="sm" variant="ghost" onClick={() => upd((y) => { y.causes[i]!.status = 'rejected'; })}>{v.reject}</Button>}
                {d.can.validate && !ro && c.status !== 'hypothesis' && <Button size="sm" variant="ghost" onClick={() => upd((y) => { y.causes[i]!.status = 'hypothesis'; })}>{v.backToHypothesis}</Button>}
                {!ro && <DelBtn onClick={() => upd((y) => { y.causes.splice(i, 1); for (const x of y.causes) if (x.parentId === c.id) x.parentId = null; })} />}
              </span>
            </div>
          </div>);
      })}</div>)}
      {view === 'why' && <WhyChain causes={w.causes} />}
      {view === 'fishbone' && <Fishbone causes={w.causes} head={w.topEvent || title} />}
      {view === 'tree' && (w.causes.length === 0 ? <Empty>{v.noCauses}</Empty> : <ul className="flex flex-col gap-1">{causeTree(w.causes).map((n) => <TreeNode key={n.cause.id} n={n} />)}</ul>)}
    </Panel>
  );
}

function WhyChain({ causes }: { causes: Cause[] }) {
  const { t } = useT();
  const v = t.hse.inv;
  const chain = whyChain(causes);
  if (chain.length < 2) return <Empty>{v.noChain}</Empty>;
  return (
    <ol className="flex flex-col gap-1.5">{chain.map((c, i) => (
      <li key={c.id} className="flex items-start gap-2">
        <span className="mt-0.5 shrink-0 rounded-full bg-accent/15 px-2 py-0.5 text-2xs font-medium">{fill(v.whyN, { n: String(i + 1) })}</span>
        <span className="text-sm">{c.text}</span><Badge className="ms-auto shrink-0" tone={c.level === 'root' ? 'warning' : 'neutral'}>{v.levels[c.level]}</Badge><Badge className="shrink-0" tone={CLAIM_TONE[c.status]}>{v.claim[c.status]}</Badge>
      </li>))}</ol>
  );
}

function TreeNode({ n }: { n: CauseNode }) {
  const { t } = useT();
  const v = t.hse.inv;
  return (
    <li>
      <div className={cn('inline-flex flex-wrap items-center gap-1.5 rounded-md border px-2 py-1 text-xs', n.cause.level === 'root' ? 'border-accent/60 bg-accent/5' : 'border-line', n.cause.status === 'rejected' && 'line-through opacity-60')}>
        <Badge tone={n.cause.level === 'root' ? 'warning' : 'neutral'}>{v.levels[n.cause.level]}</Badge>{n.cause.text}<Badge tone={CLAIM_TONE[n.cause.status]}>{v.claim[n.cause.status]}</Badge>
      </div>
      {n.children.length > 0 && <ul className="ms-5 mt-1 flex flex-col gap-1 border-s border-line ps-3">{n.children.map((c) => <TreeNode key={c.cause.id} n={c} />)}</ul>}
    </li>
  );
}

/* the fishbone: the event at the head, one bone per branch; drawn with the theme's colours */
function Fishbone({ causes, head }: { causes: Cause[]; head: string }) {
  const { t, lang } = useT();
  const h = t.hse;
  const v = h.inv;
  const bones = useMemo(() => fishbone(causes), [causes]);
  const rtl = lang === 'fa';
  const W = 900; const H = 420; const spineY = H / 2; const headW = 170;
  const x0 = rtl ? W - 20 : 20; const xHead = rtl ? headW + 20 : W - headW - 20;
  const X = (x: number) => (rtl ? W - x : x);
  const cut = (s: string, n = 34) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
  return (
    <div className="overflow-x-auto scroll-thin">
      <svg viewBox={`0 0 ${W} ${H}`} className="min-w-[720px] text-fg" role="img" aria-label={v.views.fishbone}>
        <line x1={x0} y1={spineY} x2={xHead} y2={spineY} className="stroke-current text-fg-3" strokeWidth={3} />
        <rect x={rtl ? 20 : W - headW - 20} y={spineY - 34} width={headW} height={68} rx={8} className="fill-current text-accent/15 stroke-current" strokeWidth={0} />
        <foreignObject x={rtl ? 24 : W - headW - 16} y={spineY - 30} width={headW - 8} height={60}><div className="flex h-full items-center justify-center text-center text-xs font-medium leading-tight">{cut(head || v.event, 70)}</div></foreignObject>
        {CAUSE_CATEGORIES.map((k, i) => {
          const top = i % 2 === 0; const col = Math.floor(i / 2);
          const bx = 140 + col * 230; const tipX = bx + 110; const endY = top ? 40 : H - 40;
          const list = bones[k];
          return (
            <g key={k}>
              <line x1={X(bx)} y1={endY} x2={X(tipX)} y2={spineY} className="stroke-current text-fg-3" strokeWidth={2} />
              <text x={X(bx)} y={top ? endY - 12 : endY + 22} textAnchor="middle" className="fill-current text-xs font-semibold">{h.causes[k]}</text>
              {list.length === 0 && <text x={X(bx + 40)} y={top ? endY + 30 : endY - 22} textAnchor="middle" className="fill-current text-2xs text-fg-3">{v.emptyBranch}</text>}
              {list.slice(0, 5).map((c, j) => {
                const f = (j + 1) / 6; const y = endY + (spineY - endY) * f; const x = bx + 110 * f;
                return <g key={c.id}>
                  <title>{c.text}</title>
                  <line x1={X(x)} y1={y} x2={X(x - 36)} y2={y} className={cn('stroke-current', c.level === 'root' ? 'text-warning' : 'text-line')} strokeWidth={1.5} />
                  {/* the label runs away from its bone in both directions of writing */}
                  <text x={X(x - 40)} y={y + 4} textAnchor="end" className={cn('fill-current text-2xs', c.status === 'validated' ? 'font-medium' : 'text-fg-2')}>{cut(c.text, 26)}</text>
                </g>;
              })}
            </g>
          );
        })}
      </svg>
    </div>
  );
}

function Barriers({ w, ro, upd, title }: { w: Workspace; ro: boolean; upd: (f: (x: Workspace) => void) => void; title: string }) {
  const { t } = useT();
  const v = t.hse.inv;
  const [view, setView] = useState<'list' | 'bowtie'>('list');
  const list = (key: 'threats' | 'consequences', label: string, addLabel: string) => (
    <div className="flex flex-col gap-1.5"><span className="text-xs font-medium">{label}</span>
      {(w[key] ?? []).map((x, i) => <div key={i} className="flex gap-1"><input className={inp} aria-label={label} maxLength={300} disabled={ro} value={x} onChange={(e) => upd((y) => { (y[key] ??= [])[i] = e.target.value; })} />{!ro && <DelBtn onClick={() => upd((y) => { (y[key] ??= []).splice(i, 1); })} />}</div>)}
      {!ro && (w[key] ?? []).length < 20 && <Button size="sm" variant="ghost" className="self-start" onClick={() => upd((y) => { (y[key] ??= []).push(''); })}><Plus className="size-3.5" />{addLabel}</Button>}
    </div>);
  return (
    <Panel title={v.sections.barriers} actions={<div className="flex items-center gap-2">
      <Segmented ariaLabel={v.sections.barriers} value={view} onChange={(x) => setView(x as typeof view)} options={[{ value: 'list', label: v.views.list }, { value: 'bowtie', label: v.bowtie }]} />
      {!ro && view === 'list' && <AddBtn onClick={() => upd((y) => { y.barriers.push({ id: newId(), name: '', side: 'prevention', state: 'failed', causeId: null, note: null }); })} />}
    </div>}>
      {view === 'list' && <>
        <div className="mb-3 grid gap-3 lg:grid-cols-3">
          {list('threats', v.threats, v.addThreat)}
          <label className="flex flex-col gap-1.5 text-xs font-medium">{v.topEvent}<input className={inp} maxLength={300} disabled={ro} placeholder={title} value={w.topEvent ?? ''} onChange={(e) => upd((y) => { y.topEvent = e.target.value; })} /></label>
          {list('consequences', v.consequences, v.addConsequence)}
        </div>
        {w.barriers.length === 0 ? <Empty>{v.noBarriers}</Empty> : <div className="flex flex-col gap-2">{w.barriers.map((b, i) => (
          <div key={b.id} className="grid gap-2 rounded-md border border-line p-2 sm:grid-cols-[1fr_170px_140px_180px_auto]">
            <input className={inp} aria-label={v.barrier} placeholder={v.barrier} maxLength={300} disabled={ro} value={b.name} onChange={(e) => upd((y) => { y.barriers[i]!.name = e.target.value; })} />
            <select className={inp} aria-label={v.side} disabled={ro} value={b.side} onChange={(e) => upd((y) => { y.barriers[i]!.side = e.target.value as Barrier['side']; })}>{(['prevention', 'mitigation'] as const).map((k) => <option key={k} value={k}>{v.sides[k]}</option>)}</select>
            <select className={inp} aria-label={v.state} disabled={ro} value={b.state} onChange={(e) => upd((y) => { y.barriers[i]!.state = e.target.value as Barrier['state']; })}>{(['effective', 'failed', 'missing', 'not-tested'] as const).map((k) => <option key={k} value={k}>{v.states[k]}</option>)}</select>
            <CausePick causes={w.causes} value={b.causeId ?? ''} ro={ro} onChange={(c) => upd((y) => { y.barriers[i]!.causeId = c || null; })} />
            {!ro && <DelBtn onClick={() => upd((y) => { y.barriers.splice(i, 1); })} />}
          </div>))}</div>}
      </>}
      {view === 'bowtie' && <BowTie w={w} title={title} />}
    </Panel>
  );
}

/* the bow-tie: threats → prevention barriers → top event → mitigation barriers → consequences */
function BowTie({ w, title }: { w: Workspace; title: string }) {
  const { t } = useT();
  const v = t.hse.inv;
  const col = (label: string, items: ReactNode[]) => <div className="flex min-w-[150px] flex-1 flex-col gap-1.5"><span className="text-2xs font-medium text-fg-2">{label}</span>{items.length ? items : <span className="text-2xs text-fg-3">—</span>}</div>;
  const barrier = (b: Barrier) => <div key={b.id} className="flex items-center justify-between gap-1 rounded-md border border-line bg-surface-2 px-2 py-1 text-xs"><span>{b.name || '—'}</span><Badge tone={BARRIER_TONE[b.state]}>{v.states[b.state]}</Badge></div>;
  return (
    <div className="flex flex-wrap items-stretch gap-3 overflow-x-auto scroll-thin">
      {col(v.threats, (w.threats ?? []).filter(Boolean).map((x, i) => <div key={i} className="rounded-md border border-line px-2 py-1 text-xs">{x}</div>))}
      {col(v.sides.prevention, w.barriers.filter((b) => b.side === 'prevention').map(barrier))}
      <div className="flex min-w-[140px] items-center justify-center rounded-full border-2 border-accent bg-accent/10 px-4 py-6 text-center text-sm font-semibold">{w.topEvent || title}</div>
      {col(v.sides.mitigation, w.barriers.filter((b) => b.side === 'mitigation').map(barrier))}
      {col(v.consequences, (w.consequences ?? []).filter(Boolean).map((x, i) => <div key={i} className="rounded-md border border-line px-2 py-1 text-xs">{x}</div>))}
    </div>
  );
}

function Custody({ e, ro, onAdd }: { e: Evidence; ro: boolean; onAdd: (c: { at: string; by: string; action: string }) => void }) {
  const { t, fmt } = useT();
  const v = t.hse.inv;
  const me = useReady().ready.user;
  const [action, setAction] = useState('');
  return (
    <div className="rounded-md bg-surface-2 p-2">
      <p className="text-2xs font-medium">{v.custody} <span className="font-normal text-fg-2">— {v.custodyHelp}</span></p>
      {e.custody.length > 0 && <ol className="mt-1 flex flex-col gap-0.5 text-2xs">{e.custody.map((c, i) => <li key={i}><span className="num text-fg-2">{fmt.dateTime(c.at)}</span> · {c.by} · {c.action}</li>)}</ol>}
      {!ro && <div className="mt-1.5 flex gap-1"><input className={cn(inp, 'h-7')} aria-label={v.custodyAction} placeholder={v.custodyAction} maxLength={300} value={action} onChange={(x) => setAction(x.target.value)} />
        <Button size="sm" variant="secondary" disabled={!action.trim()} onClick={() => { onAdd({ at: new Date().toISOString(), by: me.displayName || me.email, action: action.trim() }); setAction(''); }}>{v.addCustody}</Button></div>}
    </div>
  );
}

function TeamPick({ team, ro, names, onChange }: { team: string[]; ro: boolean; names: Record<string, string | null>; onChange: (t: string[]) => void }) {
  const { t } = useT();
  const v = t.hse.inv;
  const people = usePeopleList();
  if (ro) return <div><p className="mb-1 text-sm font-medium">{v.team}</p><p className="text-sm">{team.map((u) => names[u] ?? '—').join('، ') || '—'}</p></div>;
  return (
    <fieldset><legend className="mb-1 text-sm font-medium">{v.team}</legend>
      <div className="max-h-40 overflow-y-auto rounded-md border border-line p-2">{(people.data?.items ?? []).map((p) => <label key={p.userId} className="flex items-center gap-2 py-0.5 text-sm"><Checkbox checked={team.includes(p.userId)} onCheckedChange={(c) => onChange(c === true ? (team.length < 20 ? [...team, p.userId] : team) : team.filter((y) => y !== p.userId))} />{p.displayName}</label>)}</div>
      <p className="mt-1 text-2xs text-fg-2">{v.teamHelp}</p></fieldset>
  );
}

function EvidencePick({ all, value, ro, onChange }: { all: Evidence[]; value: string[]; ro: boolean; onChange: (ids: string[]) => void }) {
  const { t } = useT();
  const v = t.hse.inv;
  if (all.length === 0) return null;
  return <span className="inline-flex flex-wrap items-center gap-1 text-2xs text-fg-2">{v.evidenceL}:
    {all.map((e, i) => <Chip key={e.id} small on={value.includes(e.id)} ro={ro} title={e.description} onClick={() => onChange(value.includes(e.id) ? value.filter((x) => x !== e.id) : [...value, e.id])}>E{i + 1}</Chip>)}</span>;
}

function CausePick({ causes, value, ro, onChange }: { causes: Cause[]; value: string; ro: boolean; onChange: (id: string) => void }) {
  const { t } = useT();
  const v = t.hse.inv;
  return <label className="flex items-center gap-1 text-2xs text-fg-2">{v.cause}
    <select className={cn(inp, 'h-7 w-auto max-w-[220px]')} disabled={ro} value={value} onChange={(e) => onChange(e.target.value)}><option value="">{v.none}</option>{causes.filter((c) => c.status !== 'rejected').map((c) => <option key={c.id} value={c.id}>{c.text.slice(0, 50) || c.id}</option>)}</select></label>;
}

function Area({ label, hint, value, onChange, ro, max, rows = 3 }: { label: string; hint?: string; value?: string | null; onChange: (v: string) => void; ro: boolean; max: number; rows?: number }) {
  return <label className="flex flex-col gap-1 text-sm font-medium">{label}<textarea className={cn(area, 'font-normal')} rows={rows} maxLength={max} disabled={ro} value={value ?? ''} onChange={(e) => onChange(e.target.value)} />{hint && <span className="text-2xs font-normal text-fg-2">{hint}</span>}</label>;
}
function Chip({ on, ro, small, title, onClick, children }: { on: boolean; ro: boolean; small?: boolean; title?: string; onClick: () => void; children: ReactNode }) {
  return <button type="button" title={title} aria-pressed={on} disabled={ro} onClick={onClick} className={cn('rounded-full border', small ? 'px-1.5 py-0 text-2xs' : 'px-2.5 py-1 text-xs', on ? 'border-accent bg-accent/10 text-fg' : 'border-line text-fg-2', ro && 'cursor-default')}>{children}</button>;
}
function AddBtn({ onClick }: { onClick: () => void }) { const { t } = useT(); return <Button size="sm" variant="secondary" onClick={onClick}><Plus className="size-3.5" />{t.hse.inv.add}</Button>; }
function DelBtn({ onClick, className }: { onClick: () => void; className?: string }) { const { t } = useT(); return <Button size="icon-sm" variant="ghost" className={className} aria-label={t.hse.inv.remove} onClick={onClick}><Trash2 className="size-3.5" /></Button>; }
function Empty({ children }: { children: ReactNode }) { return <p className="text-sm text-fg-2">{children}</p>; }
