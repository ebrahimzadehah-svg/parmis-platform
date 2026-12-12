/* Quality assurance and control, step Q-2 (docs/modules/QUALITY_DESIGN.md): checklists filled from the company's
   templates, quality audits with their findings, incoming materials with supplier scores, the company's template library
   and its own audits. The rules are the server's (@pax/domain quality-audit.ts); the checklist screen shows the same
   conditional items and result as it will compute. */
import { useMemo, useState } from 'react';
import { Archive, BadgeCheck, ClipboardList, FileSearch, FileText, FolderKanban, PackageCheck, Pencil, Plus, ShieldCheck, Trash2 } from 'lucide-react';
import { Badge, Button, CaseHero, Checkbox, cn, EmptyState, FlowDiagram, HeroFact, KpiTile, Panel, RingGauge, StageRail, type Tone } from '@pax/ui';
import { evaluateChecklist, itemFailed, visibleItems, type Answers, type ChecklistItem, type ChecklistTemplate, type FindingGrade } from '@pax/domain';
import { api } from '@/lib/api';
import { invalidate, useResource } from '@/lib/data';
import type { FileMeta } from '@/lib/files';
import { fill, useT } from '@/lib/i18n';
import { navigate, useRoute } from '@/lib/router';
import { RowLink } from '@/lib/row-link';
import { useQualityNav, qualityViewOf } from '@/lib/quality-nav';
import { NowLine } from '@/lib/now';
import { useReady } from '@/lib/session';
import { useProjects } from '@/lib/project';
import { useUnits } from '@/lib/context';
import { Alert, errorText, FormDialog, SelectField, TextField, useToast } from '@/lib/ui';
import { Shell } from '@/shell/shell';
import { Loaded, PageHeader } from '../common';
import { usePeopleList } from '../forms/fields';
import { FilesInput } from '../forms/files';
import { ActionTable, NewActionDialog, type HseAction } from '../hse/hse';
import { FromLibraryButton } from '../library/library';

type AuditState = 'planned' | 'in-progress' | 'reported' | 'closed' | 'cancelled';
const AUDIT_TONE: Record<AuditState, Tone> = { planned: 'neutral', 'in-progress': 'info', reported: 'warning', closed: 'success', cancelled: 'neutral' };
const GRADE_TONE: Record<FindingGrade, Tone> = { major: 'danger', minor: 'warning', observation: 'info', opportunity: 'neutral' };
const RES_TONE: Record<string, Tone> = { accepted: 'success', 'accepted-with-concession': 'info', quarantine: 'warning', rejected: 'danger' };
interface Records {
  checklists: { id: string; number: string | null; title: string; templateVersion: number; state: 'draft' | 'submitted' | 'void'; result: 'pass' | 'fail' | null; score: number | null; createdBy: string; createdAt: string | null; workLabel: string | null }[];
  receiving: { id: string; number: string | null; supplier: string; material: string; poRef: string | null; quantity: number | null; unit: string | null; certificateRequired: boolean; certificateRef: string | null; result: string | null; ncrId: string | null; createdAt: string }[];
  templates: { id: string; name: string; version: number }[];
  suppliers: { supplier: string; lots: number; accepted: number; rejected: number; ncrs: number; acceptance: number | null }[];
  copq: Record<string, number>; can: { request: boolean; manage: boolean }; names: Record<string, string | null>;
}
interface AuditRow { id: string; number: string | null; title: string; standard: string | null; plannedOn: string; auditor: string | null; auditorName: string | null; auditee: string | null; auditeeName: string | null; state: AuditState; findings: { major: number; minor: number; other: number } }

/* ---------------------------------------------------------------- the Q-2 views of a place's quality tab */
export function useRecords(base: string) { return useResource((signal) => api<Records>('GET', `${base}/records`, { signal }), [base], ['quality']); }

export function ChecklistsView({ base }: { base: string }) {
  const { t, fmt } = useT();
  const q = t.quality;
  const r = useRecords(base);
  const [open, setOpen] = useState(false);
  return (
    <Loaded r={r}>{(d) => (
      <Panel flush title={q.views.checklists} actions={d.can.request && <Button size="sm" variant="secondary" onClick={() => setOpen(true)} disabled={!d.templates.length}><Plus className="size-3.5" />{q.newChecklist}</Button>}>
        {!d.templates.length && <p className="border-b border-line px-3 py-2 text-xs text-fg-2">{q.noTemplates}</p>}
        {d.checklists.length === 0 ? <EmptyState title={q.noChecklists} /> : (
          <ul className="divide-y divide-line">{d.checklists.map((c) => (
            <li key={c.id}><a href={`#/quality/checklist/${c.id}`} className="flex flex-wrap items-center gap-2 px-3 py-2 text-sm hover:bg-surface-2/60">
              <span className="num text-xs text-fg-2" dir="ltr">{c.number ?? '—'}</span><span className="flex-1">{c.title}{c.workLabel && <span className="text-2xs text-fg-2"> · {c.workLabel}</span>}</span>
              <span className="text-2xs text-fg-2">{d.names[c.createdBy] ?? ''}{c.createdAt && `${fmt.sep}${fmt.date(c.createdAt.slice(0, 10))}`}</span>
              {c.state === 'draft' ? <Badge tone="neutral">{q.draft}</Badge> : c.state === 'void' ? <Badge tone="neutral">{q.voidState}</Badge> : <Badge tone={c.result === 'pass' ? 'success' : 'danger'}>{q.checkResults[c.result!]}{c.score !== null && `${fmt.sep}${fmt.num(c.score)}%`}</Badge>}
            </a></li>))}</ul>
        )}
        {open && <NewChecklistDialog base={base} templates={d.templates} onClose={() => setOpen(false)} />}
      </Panel>
    )}</Loaded>
  );
}

function NewChecklistDialog({ base, templates, onClose }: { base: string; templates: Records['templates']; onClose: () => void }) {
  const { t } = useT();
  const q = t.quality;
  const [tid, setTid] = useState(templates[0]?.id ?? '');
  const [label, setLabel] = useState('');
  const [location, setLocation] = useState('');
  return (
    <FormDialog open onOpenChange={(v) => { if (!v) onClose(); }} title={q.newChecklist} submitLabel={q.start} canSubmit={!!tid}
      onSubmit={async () => { const x = await api<{ id: string }>('POST', `${base}/checklists`, { body: { templateId: tid, workLabel: label.trim() || null, location: location.trim() || null, answers: {}, submit: false } }); invalidate('quality'); navigate(`/quality/checklist/${x.id}`); }}>
      <SelectField label={q.template} value={tid} onChange={setTid} options={templates.map((x) => ({ value: x.id, label: `${x.name} (v${x.version})` }))} />
      <TextField label={q.work} value={label} onChange={setLabel} maxLength={200} optional />
      <TextField label={q.location} value={location} onChange={setLocation} maxLength={300} optional />
    </FormDialog>
  );
}

/* ---------------------------------------------------------------- filling a checklist */
interface ChecklistDetail { id: string; number: string | null; title: string; templateId: string; templateVersion: number; workItemId: string | null; workLabel: string | null; location: string | null; answers: Answers; state: 'draft' | 'submitted' | 'void'; result: 'pass' | 'fail' | null; score: number | null; sections: ChecklistTemplate['sections']; can: { edit: boolean; void: boolean }; version: number; projectId: string | null; unitId: string | null; createdBy: string; submittedBy: string | null; submittedAt: string | null; voidReason: string | null; names: Record<string, string | null> }

export function ChecklistPage({ id }: { id: string }) {
  const { t } = useT();
  const q = t.quality;
  const r = useResource((signal) => api<ChecklistDetail>('GET', `/quality/checklists/${id}`, { signal }), [id], ['quality']);
  return (
    <Shell crumbs={[...(r.data ? [{ label: q.title, path: r.data.projectId ? `/p/${r.data.projectId}?tab=quality` : r.data.unitId ? `/u/${r.data.unitId}?tab=quality` : '/quality' }] : []), { label: r.data?.number ?? q.draft }]}>
      <Loaded r={r}>{(d) => <ChecklistForm key={d.version} d={d} />}</Loaded>
    </Shell>
  );
}

function ChecklistForm({ d }: { d: ChecklistDetail }) {
  const { t, fmt } = useT();
  const q = t.quality;
  const toast = useToast();
  const [answers, setAnswers] = useState<Answers>(d.answers);
  const [raise, setRaise] = useState<Record<string, 'ncr' | 'punch' | ''>>({});
  const [meta, setMeta] = useState<Record<string, FileMeta>>({});
  const t2: ChecklistTemplate = { sections: d.sections };
  const shown = useMemo(() => new Set(visibleItems(t2, answers).map((i) => i.id)), [answers, d.sections]);
  const ev = evaluateChecklist(t2, answers);
  const edit = d.can.edit;
  const set = (id: string, patch: Partial<Answers[string]>) => setAnswers((a) => ({ ...a, [id]: { ...(a[id] ?? { value: null }), ...patch } }));
  const save = async (submit: boolean) => {
    try {
      const x = await api<{ result: string | null; raised: unknown[] }>('PUT', `/quality/checklists/${d.id}`, { body: { templateId: d.templateId, workItemId: d.workItemId, workLabel: d.workLabel, location: d.location, answers, submit, raise: Object.entries(raise).filter(([k, v]) => v && ev.failed.includes(k)).map(([itemId, as]) => ({ itemId, as })), expectedVersion: d.version } });
      invalidate('quality'); toast(submit ? fill(q.submitted, { n: String(x.raised.length) }) : t.common.saved, 'success');
    } catch (e) { const m = errorText(t, e); if (m) toast(m, 'danger'); }
  };
  return (
    <div className="flex flex-col gap-4 pt-5">
      <CaseHero className="mb-0" reference={d.number ?? `v${d.templateVersion}`} title={d.title} tone={ev.result === 'pass' ? 'success' : 'danger'}
        kicker={<>{[d.workLabel, d.location].filter(Boolean).join(' · ')}{d.number && <> · v{d.templateVersion}</>}</>}
        chips={<Badge tone={ev.result === 'pass' ? 'success' : 'danger'}>{q.checkResults[ev.result]}{ev.score !== null && `${fmt.sep}${fmt.num(ev.score)}%`}</Badge>} />
      {d.state === 'void' && <Alert tone="warning">{fill(q.voided, { r: d.voidReason ?? '' })}</Alert>}
      {d.state === 'submitted' && <Alert tone="info">{fill(q.submittedBy, { p: d.names[d.submittedBy ?? ''] ?? '—', d: d.submittedAt ? fmt.dateTime(d.submittedAt) : '' })}</Alert>}
      {d.sections.map((s, si) => (
        <Panel key={si} title={s.title}>
          <ol className="flex flex-col divide-y divide-line">{s.items.filter((it) => shown.has(it.id)).map((it) => (
            <ItemRow key={it.id} it={it} a={answers[it.id]} edit={edit} failed={itemFailed(it, answers[it.id])} need={ev.needs.filter((n) => n.itemId === it.id).map((n) => n.what)} missing={ev.missing.includes(it.id)}
              onChange={(p) => set(it.id, p)} meta={meta} onMeta={(m) => setMeta((x) => ({ ...x, [m.id]: m }))}
              raise={raise[it.id] ?? ''} onRaise={(v) => setRaise((x) => ({ ...x, [it.id]: v }))} />
          ))}</ol>
        </Panel>
      ))}
      {edit && <div className="sticky bottom-0 flex gap-2 border-t border-line bg-canvas py-3">
        <span className="text-xs text-fg-2">{ev.missing.length ? fill(q.toAnswer, { n: fmt.num(ev.missing.length) }) : ev.needs.length ? q.failNeeds : q.readyToSubmit}</span>
        <Button variant="secondary" className="ms-auto" onClick={() => save(false)}>{t.common.save}</Button>
        <Button onClick={() => save(true)} disabled={ev.missing.length > 0 || ev.needs.length > 0}>{q.submit}</Button>
      </div>}
    </div>
  );
}

function ItemRow({ it, a, edit, failed, need, missing, onChange, meta, onMeta, raise, onRaise }: { it: ChecklistItem; a: Answers[string] | undefined; edit: boolean; failed: boolean; need: string[]; missing: boolean; onChange: (p: Partial<Answers[string]>) => void; meta: Record<string, FileMeta>; onMeta: (m: FileMeta) => void; raise: string; onRaise: (v: 'ncr' | 'punch' | '') => void }) {
  const { t } = useT();
  const q = t.quality;
  const v = a?.value ?? '';
  const opts = it.type === 'pass-fail' ? [['pass', q.pass], ['fail', q.fail], ['na', q.na]] : it.type === 'yes-no' ? [['yes', q.yes], ['no', q.no], ['na', q.na]] : [];
  return (
    <li className={cn('flex flex-col gap-2 py-2.5', failed && 'bg-danger-soft/40')}>
      <div className="flex flex-wrap items-center gap-2">
        <span className="flex-1 text-sm">{it.text}{it.required && <span className="text-danger"> *</span>}{it.type === 'number' && (it.min != null || it.max != null) && <span className="text-2xs text-fg-2" dir="ltr"> ({it.min ?? "…"}–{it.max ?? "…"} {it.unit ?? ""})</span>}</span>
        {opts.length > 0 && <div className="flex gap-1">{opts.map(([k, l]) => (
          <button key={k} type="button" disabled={!edit} onClick={() => onChange({ value: v === k ? null : k })}
            className={cn('rounded-md border px-2.5 py-1 text-xs', v === k ? (k === 'fail' || (it.type === 'yes-no' && k === it.failOn) ? 'border-danger bg-danger text-white' : k === 'na' ? 'border-line bg-surface-2' : 'border-success bg-success text-white') : 'border-line-input bg-surface hover:bg-surface-2')}>{l}</button>))}</div>}
        {it.type === 'number' && <input aria-label={it.text} disabled={!edit} inputMode="decimal" dir="ltr" value={v} onChange={(e) => onChange({ value: e.target.value })} className="h-8 w-28 rounded-lg border border-line-input bg-surface px-2 text-sm" />}
      </div>
      {it.type === 'text' && <input aria-label={it.text} disabled={!edit} value={v} onChange={(e) => onChange({ value: e.target.value })} className="h-8 w-full rounded-lg border border-line-input bg-surface px-2 text-sm" />}
      {missing && edit && <span className="text-2xs text-warning">{q.required}</span>}
      {failed && <div className="flex flex-col gap-2 ps-3">
        <input aria-label={q.note} placeholder={need.includes('note') ? q.noteRequired : q.note} disabled={!edit} value={a?.note ?? ''} onChange={(e) => onChange({ note: e.target.value })} className={cn('h-9 w-full rounded-lg border bg-surface px-2 text-sm', need.includes('note') ? 'border-danger' : 'border-line-input')} />
        {(it.failPhoto || (a?.fileIds?.length ?? 0) > 0) && edit && <div className={cn(need.includes('photo') && 'rounded-md ring-1 ring-danger')}><FilesInput compact value={a?.fileIds ?? []} onChange={(ids) => onChange({ fileIds: ids })} meta={meta} onMeta={onMeta} max={5} /></div>}
        {edit && <SelectField label={q.raiseFor} value={raise} onChange={(x) => onRaise(x as 'ncr' | 'punch' | '')} options={[{ value: '', label: q.raiseNothing }, { value: 'ncr', label: q.raiseNcr }, { value: 'punch', label: q.addPunch }]} />}
      </div>}
    </li>
  );
}

/* ---------------------------------------------------------------- audits */
export function AuditsView({ base, company }: { base: string; company?: boolean }) {
  const { t, fmt } = useT();
  const q = t.quality;
  const r = useResource((signal) => api<{ items: AuditRow[]; can: { manage: boolean }; names: Record<string, string | null> }>('GET', `${base}/audits`, { signal }), [base], ['quality']);
  const [open, setOpen] = useState(false);
  return (
    <Loaded r={r}>{(d) => (
      <Panel flush title={company ? q.companyAudits : q.views.audits} icon={<FileSearch className="size-4" />} actions={d.can.manage && <Button size="sm" variant="secondary" onClick={() => setOpen(true)}><Plus className="size-3.5" />{q.planAudit}</Button>}>
        {d.items.length === 0 ? <EmptyState title={q.noAudits} /> : (
          <ul className="divide-y divide-line">{d.items.map((x) => (
            <li key={x.id}><a href={`#/quality/audit/${x.id}`} className="flex flex-wrap items-center gap-2 px-3 py-2 text-sm hover:bg-surface-2/60">
              <span className="num text-xs text-fg-2" dir="ltr">{x.number}</span><span className="flex-1 font-medium">{x.title}{x.standard && <span className="ms-1 text-2xs font-normal text-fg-2">{x.standard}</span>}</span>
              <span className="text-2xs text-fg-2">{fmt.date(x.plannedOn)}{fmt.sep}{x.auditor ? d.names[x.auditor] : x.auditorName}</span>
              {(x.findings.major + x.findings.minor + x.findings.other) > 0 && <span className="text-2xs">{x.findings.major > 0 && <Badge tone="danger">{fmt.num(x.findings.major)}</Badge>} {x.findings.minor > 0 && <Badge tone="warning">{fmt.num(x.findings.minor)}</Badge>}</span>}
              <Badge tone={AUDIT_TONE[x.state]}>{q.auditStates[x.state]}</Badge>
            </a></li>))}</ul>
        )}
        {open && <PlanAuditDialog base={base} onClose={() => setOpen(false)} />}
      </Panel>
    )}</Loaded>
  );
}

function PlanAuditDialog({ base, onClose }: { base: string; onClose: () => void }) {
  const { t } = useT();
  const q = t.quality;
  const people = usePeopleList();
  const [title, setTitle] = useState('');
  const [standard, setStandard] = useState('ISO 9001:2015');
  const [scope, setScope] = useState('');
  const [area, setArea] = useState('');
  const [on, setOn] = useState('');
  const [auditor, setAuditor] = useState('');
  const [auditorName, setAuditorName] = useState('');
  const [auditee, setAuditee] = useState('');
  const opts = [{ value: '', label: '—' }, ...(people.data?.items ?? []).map((p) => ({ value: p.userId, label: p.displayName ?? p.userId.slice(0, 8) }))];
  return (
    <FormDialog open onOpenChange={(v) => { if (!v) onClose(); }} title={q.planAudit} description={q.planAuditHelp} submitLabel={q.planAudit} wide canSubmit={title.trim().length >= 3 && !!on && (!!auditor || auditorName.trim().length >= 3) && (!auditor || auditor !== auditee)}
      onSubmit={async () => { const x = await api<{ id: string }>('POST', `${base}/audits`, { body: { title: title.trim(), standard: standard.trim() || null, scope: scope.trim() || null, area: area.trim() || null, plannedOn: on, auditor: auditor || null, auditorName: auditor ? null : auditorName.trim() || null, auditee: auditee || null } }); invalidate('quality'); navigate(`/quality/audit/${x.id}`); }}>
      <TextField label={q.auditTitle} value={title} onChange={setTitle} maxLength={300} autoFocus />
      <div className="grid gap-3 sm:grid-cols-3">
        <TextField label={q.standard} value={standard} onChange={setStandard} maxLength={120} optional />
        <TextField label={q.area} value={area} onChange={setArea} maxLength={200} optional />
        <TextField label={q.plannedOn} type="date" dir="ltr" value={on} onChange={setOn} />
        <SelectField label={q.auditor} value={auditor} onChange={setAuditor} options={opts} />
        {!auditor && <TextField label={q.auditorName} value={auditorName} onChange={setAuditorName} maxLength={200} />}
        <SelectField label={q.auditee} value={auditee} onChange={setAuditee} options={opts} />
      </div>
      {auditor && auditor === auditee && <Alert tone="warning">{q.impartiality}</Alert>}
      <TextField label={q.scope} value={scope} onChange={setScope} maxLength={2000} optional />
    </FormDialog>
  );
}

interface AuditDetail extends AuditRow { scope: string | null; criteria: string | null; area: string | null; summary: string | null; conclusion: string | null; version: number; projectId: string | null; unitId: string | null; place: { code: string; name: string };
  findings: never; history: { at: string; by: string; step: string; note: string | null }[];
  can: { manage: boolean; steps: ('start' | 'report' | 'close' | 'reopen' | 'cancel')[]; findings: boolean }; blockers: { missingActions: number; openActions: number }; names: Record<string, string | null> }
interface Finding { id: string; seq: number; grade: FindingGrade; clause: string | null; statement: string; evidence: string | null; needsAction: boolean; actions: HseAction[]; openActions: number }

export function AuditPage({ id }: { id: string }) {
  const { t, fmt } = useT();
  const q = t.quality;
  const r = useResource((signal) => api<Omit<AuditDetail, 'findings'> & { findings: Finding[] }>('GET', `/quality/audits/${id}`, { signal }), [id], ['quality', 'hse']);
  const [dlg, setDlg] = useState<null | 'finding' | { step: 'start' | 'report' | 'close' | 'reopen' | 'cancel' } | { action: string }>(null);
  return (
    <Shell crumbs={[{ label: q.title, path: r.data?.projectId ? `/p/${r.data.projectId}?tab=quality` : r.data?.unitId ? `/u/${r.data.unitId}?tab=quality` : '/quality' }, { label: r.data?.number ?? '…' }]}>
      <Loaded r={r}>{(d) => (
        <div className="flex flex-col gap-4 pt-5">
          <CaseHero className="mb-0" reference={d.number} title={d.title} tone={d.state === 'closed' ? 'success' : d.state === 'cancelled' ? 'neutral' : 'accent'}
            kicker={<>{d.standard && `${d.standard}${fmt.sep}`}{d.place.name || q.company}{fmt.sep}{fmt.date(d.plannedOn)}</>}
            chips={<Badge tone={AUDIT_TONE[d.state]}>{q.auditStates[d.state]}</Badge>}
            facts={<>
              <HeroFact label={q.auditor}>{d.auditor ? d.names[d.auditor] : d.auditorName}</HeroFact>
              <HeroFact label={q.auditee}>{d.auditee ? d.names[d.auditee] : d.auditeeName ?? '—'}</HeroFact>
              <HeroFact label={q.findings}>{fmt.num(d.findings.length)}</HeroFact>
            </>} />
          {d.state !== 'cancelled' && <StageRail className="mb-0" label={q.auditStates[d.state]} stages={(['planned', 'in-progress', 'reported', 'closed'] as const).map((s, i, all) => {
            const at = all.indexOf(d.state as typeof all[number]);
            return { key: s, label: q.auditStates[s], state: i < at || d.state === 'closed' ? 'done' : i === at ? 'current' : 'todo' };
          })} />}
          {(d.can.findings || d.can.steps.length > 0) && <div className="flex flex-wrap items-center gap-2">
            {d.can.steps.filter((s) => s !== 'cancel' && s !== 'reopen').map((s) => <Button key={s} size="lg" variant="primary" onClick={() => setDlg({ step: s })}>{q.auditSteps[s]}</Button>)}
            {d.can.findings && <Button variant="secondary" onClick={() => setDlg('finding')}><Plus className="size-3.5" />{q.addFinding}</Button>}
            {d.can.steps.filter((s) => s === 'cancel' || s === 'reopen').map((s) => <Button key={s} variant="ghost" onClick={() => setDlg({ step: s })}>{q.auditSteps[s]}</Button>)}
          </div>}
          {d.state === 'reported' && (d.blockers.missingActions > 0 || d.blockers.openActions > 0) && <Alert tone="warning">{fill(q.auditBlockers, { a: fmt.num(d.blockers.missingActions), b: fmt.num(d.blockers.openActions) })}</Alert>}
          {(d.scope || d.summary) && <Panel title={q.details}><dl className="grid grid-cols-[minmax(120px,auto)_1fr] gap-x-4 gap-y-2 text-sm">
            {d.scope && <><dt className="text-fg-2">{q.scope}</dt><dd className="whitespace-pre-wrap">{d.scope}</dd></>}
            {d.summary && <><dt className="text-fg-2">{q.summary}</dt><dd className="whitespace-pre-wrap">{d.summary}</dd></>}
            {d.conclusion && <><dt className="text-fg-2">{q.conclusion}</dt><dd className="whitespace-pre-wrap">{d.conclusion}</dd></>}
          </dl></Panel>}
          <Panel flush title={q.findings}>
            {d.findings.length === 0 ? <EmptyState title={q.noFindings} /> : (
              <ol className="divide-y divide-line">{d.findings.map((f) => (
                <li key={f.id} className="flex flex-col gap-2 p-3 text-sm">
                  <div className="flex flex-wrap items-center gap-2"><span className="num text-xs text-fg-2">F{f.seq}</span><Badge tone={GRADE_TONE[f.grade]}>{q.grades[f.grade]}</Badge>{f.clause && <span className="text-xs text-fg-2" dir="ltr">{f.clause}</span>}
                    {d.can.manage && f.needsAction && d.state !== 'closed' && d.state !== 'cancelled' && <Button size="sm" variant="secondary" className="ms-auto" onClick={() => setDlg({ action: f.id })}><Plus className="size-3.5" />{t.hse.addAction}</Button>}</div>
                  <p>{f.statement}</p>{f.evidence && <p className="text-xs text-fg-2">{q.evidence}: {f.evidence}</p>}
                  {f.actions.length > 0 && <div className="rounded-md border border-line"><ActionTable rows={f.actions} manage={d.can.manage} me="" names={d.names} base="/quality/actions" /></div>}
                  {f.needsAction && f.actions.length === 0 && <span className="text-2xs text-warning">{q.needsAction}</span>}
                </li>))}</ol>
            )}
          </Panel>
          {dlg === 'finding' && <FindingDialog auditId={d.id} onClose={() => setDlg(null)} />}
          {dlg && typeof dlg === 'object' && 'step' in dlg && <AuditStepDialog d={d} step={dlg.step} onClose={() => setDlg(null)} />}
          {dlg && typeof dlg === 'object' && 'action' in dlg && <NewActionDialog path={`/quality/findings/${dlg.action}/actions`} onClose={() => { setDlg(null); invalidate('quality'); }} />}
        </div>
      )}</Loaded>
    </Shell>
  );
}

function FindingDialog({ auditId, onClose }: { auditId: string; onClose: () => void }) {
  const { t } = useT();
  const q = t.quality;
  const [grade, setGrade] = useState<FindingGrade>('minor');
  const [clause, setClause] = useState('');
  const [statement, setStatement] = useState('');
  const [evidence, setEvidence] = useState('');
  return (
    <FormDialog open onOpenChange={(v) => { if (!v) onClose(); }} title={q.addFinding} submitLabel={t.common.save} wide canSubmit={statement.trim().length >= 5}
      onSubmit={async () => { await api('POST', `/quality/audits/${auditId}/findings`, { body: { grade, clause: clause.trim() || null, statement: statement.trim(), evidence: evidence.trim() || null } }); invalidate('quality'); }}>
      <div className="grid gap-3 sm:grid-cols-2">
        <SelectField label={q.grade} value={grade} onChange={(v) => setGrade(v as FindingGrade)} options={(['major', 'minor', 'observation', 'opportunity'] as const).map((k) => ({ value: k, label: q.grades[k] }))} />
        <TextField label={q.clause} value={clause} onChange={setClause} maxLength={120} dir="ltr" optional />
      </div>
      <p className="-mt-2 text-2xs text-fg-2">{q.gradeHelp}</p>
      <TextField label={q.statement} value={statement} onChange={setStatement} maxLength={3000} />
      <TextField label={q.evidence} value={evidence} onChange={setEvidence} maxLength={3000} optional />
    </FormDialog>
  );
}

function AuditStepDialog({ d, step, onClose }: { d: { id: string; version: number; summary: string | null; conclusion: string | null }; step: 'start' | 'report' | 'close' | 'reopen' | 'cancel'; onClose: () => void }) {
  const { t } = useT();
  const q = t.quality;
  const [summary, setSummary] = useState(d.summary ?? '');
  const [conclusion, setConclusion] = useState(d.conclusion ?? '');
  const [note, setNote] = useState('');
  const reason = step === 'cancel' || step === 'reopen';
  return (
    <FormDialog open onOpenChange={(v) => { if (!v) onClose(); }} title={q.auditSteps[step]} submitLabel={q.auditSteps[step]} wide={step === 'report'} canSubmit={(!reason || note.trim().length >= 3) && (step !== 'report' || summary.trim().length >= 3)}
      onSubmit={async () => { await api('POST', `/quality/audits/${d.id}/step`, { body: { step, summary: step === 'report' ? summary.trim() : undefined, conclusion: step === 'report' ? conclusion.trim() || null : undefined, note: note.trim() || null, expectedVersion: d.version } }); invalidate('quality'); }}>
      {step === 'report' && <>
        <label className="flex flex-col gap-1 text-sm"><span className="font-medium">{q.summary}</span><textarea rows={4} value={summary} onChange={(e) => setSummary(e.target.value)} className="w-full rounded-lg border border-line-input bg-surface p-2 text-sm" dir="auto" /></label>
        <TextField label={q.conclusion} value={conclusion} onChange={setConclusion} maxLength={8000} optional />
      </>}
      {reason && <TextField label={q.reason} value={note} onChange={setNote} maxLength={1000} />}
    </FormDialog>
  );
}

/* ---------------------------------------------------------------- incoming materials */
export function ReceivingView({ base }: { base: string }) {
  const { t, fmt } = useT();
  const q = t.quality;
  const r = useRecords(base);
  const [open, setOpen] = useState(false);
  const [res, setRes] = useState<Records['receiving'][number] | null>(null);
  return (
    <Loaded r={r}>{(d) => (
      <div className="flex flex-col gap-4">
        <Panel flush title={q.views.receiving} icon={<PackageCheck className="size-4" />} actions={d.can.request && <Button size="sm" variant="secondary" onClick={() => setOpen(true)}><Plus className="size-3.5" />{q.newDelivery}</Button>}>
          {d.receiving.length === 0 ? <EmptyState title={q.noDeliveries} /> : (
            <ul className="divide-y divide-line">{d.receiving.map((x) => (
              <li key={x.id} className="flex flex-wrap items-center gap-2 px-3 py-2 text-sm">
                <span className="num text-xs text-fg-2" dir="ltr">{x.number}</span>
                <span className="flex-1"><span className="font-medium">{x.material}</span>{fmt.sep}{x.supplier}{x.quantity !== null && <span className="text-2xs text-fg-2">{fmt.sep}{fmt.num(x.quantity)} {x.unit}</span>}{x.poRef && <span className="text-2xs text-fg-2" dir="ltr">{fmt.sep}{x.poRef}</span>}</span>
                {x.certificateRequired && <Badge tone="neutral">{q.certificate}{x.certificateRef && `: ${x.certificateRef}`}</Badge>}
                {x.result ? <Badge tone={RES_TONE[x.result]}>{(q.receivingResults as Record<string, string>)[x.result]}</Badge> : <Badge tone="warning">{q.waiting}</Badge>}
                {x.ncrId && <a className="text-xs text-accent hover:underline" href={`#/quality/ncr/${x.ncrId}`}>NCR</a>}
                {(!x.result || x.result === 'quarantine') && d.can.manage && <Button size="sm" onClick={() => setRes(x)}>{q.recordResult}</Button>}
              </li>))}</ul>
          )}
        </Panel>
        {d.suppliers.length > 0 && <Panel flush title={q.suppliers}>
          <table className="w-full text-sm"><thead className="bg-surface-2 text-2xs text-fg-2"><tr className="[&>th]:px-3 [&>th]:py-1.5 [&>th]:text-start [&>th]:font-medium"><th>{q.supplier}</th><th>{q.lots}</th><th>{q.acceptance}</th><th>NCR</th></tr></thead>
            <tbody className="divide-y divide-line">{d.suppliers.map((s) => <tr key={s.supplier} className="[&>td]:px-3 [&>td]:py-1.5"><td>{s.supplier}</td><td className="num">{fmt.num(s.lots)}</td><td className={cn('num', (s.acceptance ?? 100) < 90 && 'font-medium text-danger')}>{s.acceptance === null ? '—' : `${fmt.num(s.acceptance)}%`}</td><td className="num">{fmt.num(s.ncrs)}</td></tr>)}</tbody></table>
        </Panel>}
        {open && <DeliveryDialog base={base} onClose={() => setOpen(false)} />}
        {res && <ReceivingResultDialog x={res} onClose={() => setRes(null)} />}
      </div>
    )}</Loaded>
  );
}

function DeliveryDialog({ base, onClose }: { base: string; onClose: () => void }) {
  const { t } = useT();
  const q = t.quality;
  const [supplier, setSupplier] = useState('');
  const [material, setMaterial] = useState('');
  const [po, setPo] = useState('');
  const [dn, setDn] = useState('');
  const [qty, setQty] = useState('');
  const [unit, setUnit] = useState('');
  const [cert, setCert] = useState(true);
  const [certRef, setCertRef] = useState('');
  return (
    <FormDialog open onOpenChange={(v) => { if (!v) onClose(); }} title={q.newDelivery} submitLabel={t.common.save} wide canSubmit={supplier.trim().length >= 2 && material.trim().length >= 2}
      onSubmit={async () => { await api('POST', `${base}/receiving`, { body: { supplier: supplier.trim(), material: material.trim(), poRef: po.trim() || null, deliveryRef: dn.trim() || null, quantity: qty ? Number(qty) : null, unit: unit.trim() || null, certificateRequired: cert, certificateRef: certRef.trim() || null } }); invalidate('quality'); }}>
      <div className="grid gap-3 sm:grid-cols-2">
        <TextField label={q.supplier} value={supplier} onChange={setSupplier} maxLength={200} autoFocus />
        <TextField label={q.material} value={material} onChange={setMaterial} maxLength={300} />
        <TextField label={q.po} value={po} onChange={setPo} maxLength={120} dir="ltr" optional />
        <TextField label={q.deliveryNote} value={dn} onChange={setDn} maxLength={120} dir="ltr" optional />
        <TextField label={q.quantity} value={qty} onChange={setQty} inputMode="numeric" dir="ltr" optional />
        <TextField label={q.unit} value={unit} onChange={setUnit} maxLength={20} optional />
      </div>
      <label className="flex items-center gap-2 text-sm"><Checkbox checked={cert} onCheckedChange={(v) => setCert(v === true)} />{q.certificateRequired}</label>
      {cert && <TextField label={q.certificateRef} value={certRef} onChange={setCertRef} maxLength={200} optional />}
    </FormDialog>
  );
}

function ReceivingResultDialog({ x, onClose }: { x: Records['receiving'][number]; onClose: () => void }) {
  const { t } = useT();
  const q = t.quality;
  const [result, setResult] = useState('accepted');
  const [ok, setOk] = useState(false);
  const [concession, setConcession] = useState('');
  const [comments, setComments] = useState('');
  const can = (!x.certificateRequired || ok || result === 'rejected' || result === 'quarantine') && (result !== 'accepted-with-concession' || concession.trim().length >= 2) && ((result !== 'rejected' && result !== 'quarantine') || comments.trim().length >= 3);
  return (
    <FormDialog open onOpenChange={(v) => { if (!v) onClose(); }} title={`${q.recordResult}: ${x.number}`} description={`${x.material} · ${x.supplier}`} submitLabel={t.common.save} canSubmit={can}
      onSubmit={async () => { const r = await api<{ ncrId: string | null }>('POST', `/quality/receiving/${x.id}/result`, { body: { result, certificateOk: ok, concession: concession.trim() || null, comments: comments.trim() || null } }); invalidate('quality'); if (r.ncrId) navigate(`/quality/ncr/${r.ncrId}`); }}>
      <SelectField label={q.result} value={result} onChange={setResult} options={(['accepted', 'accepted-with-concession', 'quarantine', 'rejected'] as const).map((k) => ({ value: k, label: q.receivingResults[k] }))} />
      {x.certificateRequired && <label className="flex items-center gap-2 text-sm"><Checkbox checked={ok} onCheckedChange={(v) => setOk(v === true)} />{fill(q.certificateChecked, { r: x.certificateRef ?? '' })}</label>}
      {result === 'accepted-with-concession' && <TextField label={q.concession} value={concession} onChange={setConcession} maxLength={300} />}
      <TextField label={q.comments} value={comments} onChange={setComments} maxLength={3000} optional={result !== 'rejected' && result !== 'quarantine'} />
      {result === 'rejected' && <p className="text-2xs text-fg-2">{q.rejectRaises}</p>}
    </FormDialog>
  );
}

export function CopqTile({ base }: { base: string }) {
  const { t, fmt } = useT();
  const r = useRecords(base);
  const entries = Object.entries(r.data?.copq ?? {});
  return <KpiTile label={t.quality.copq} value={entries.length ? entries.map(([c, v]) => `${fmt.num(v)} ${c}`).join(fmt.sep) : '—'} sub={t.quality.copqSub} />;
}

/* ---------------------------------------------------------------- the company: overview, template library, its audits */
/* ADR-085: one menu (the quality menu takes over the side menu, its switch between templates and audits is gone); the
   overview gathers the indicators of every project and site the reader may see, read through each place's own rights */
export function QualityHomePage() {
  const { t } = useT();
  const q = t.quality;
  const route = useRoute();
  const view = qualityViewOf(route.query.get('view'));
  const moduleNav = useQualityNav();
  const { ready } = useReady();
  const title = view === 'templates' ? q.templates : view === 'audits' ? q.companyAudits : t.moduleNames.quality;
  return (
    <Shell crumbs={view === 'home' ? [{ label: q.title }] : [{ label: q.title, path: '/quality' }, { label: title }]} moduleNav={moduleNav}>
      <PageHeader kicker={view === 'home' ? <NowLine name={ready.user.displayName} /> : undefined} title={title} sub={view === 'home' ? q.homeSub : undefined} />
      {view === 'templates' ? <TemplateLibrary /> : view === 'audits' ? <AuditsView base="/quality" company /> : <QualityOverview />}
    </Shell>
  );
}

interface PlaceQuality { kind: 'projects' | 'units'; id: string; code: string; name: string; ind: { firstTimePass: number | null; inspections: number; awaiting: number; ncrOpen: number; ncrBySeverity: Record<string, number>; ncrMedianDaysOpen: number | null; punchOpen: Record<'A' | 'B' | 'C', number> } }

function QualityOverview() {
  const { t, fmt, lang } = useT();
  const Q = t.qualityNav;
  const projects = useProjects(); const units = useUnits();
  const places = [...(projects.data?.items ?? []).map((p) => ({ kind: 'projects' as const, id: p.id, code: p.code, name: p.name })), ...(units.data?.items ?? []).map((u) => ({ kind: 'units' as const, id: u.id, code: u.code, name: u.name }))].slice(0, 16);
  const key = places.map((p) => p.id).join(',');
  const r = useResource(async (signal) => {
    const got = await Promise.all(places.map((p) => api<{ indicators: PlaceQuality['ind'] }>('GET', `/quality/${p.kind}/${p.id}`, { signal, quiet: true }).then((x) => ({ ...p, ind: x.indicators }), () => null)));
    return got.filter((x): x is PlaceQuality => !!x);
  }, [key], ['quality']);
  const card = 'min-w-0 rounded-[var(--radius-card)] border border-line bg-surface p-4';
  const open = (p: PlaceQuality) => navigate(p.kind === 'projects' ? `/p/${p.id}` : `/u/${p.id}`, { tab: 'quality' });
  return (
    <Loaded r={r}>{(list) => {
      const inspections = list.reduce((a, p) => a + p.ind.inspections, 0);
      /* first-time pass of the company: each place weighted by its inspections, never an average of rates */
      const passed = list.reduce((a, p) => a + (p.ind.firstTimePass ?? 0) * p.ind.inspections, 0);
      /* the server gives each place's first-time pass as a percentage (0 to 100) */
      const ftp = inspections ? passed / inspections / 100 : null;
      const awaiting = list.reduce((a, p) => a + p.ind.awaiting, 0);
      const ncrOpen = list.reduce((a, p) => a + p.ind.ncrOpen, 0);
      const critical = list.reduce((a, p) => a + (p.ind.ncrBySeverity.critical ?? 0), 0);
      const punch = (['A', 'B', 'C'] as const).map((c) => list.reduce((a, p) => a + (p.ind.punchOpen[c] ?? 0), 0));
      const work = list.flatMap((p) => [
        ...(p.ind.awaiting ? [{ key: `a:${p.id}`, text: fill(Q.items.awaiting, { p: p.name }), n: p.ind.awaiting, go: () => open(p) }] : []),
        ...(p.ind.ncrOpen ? [{ key: `n:${p.id}`, text: fill(Q.items.ncr, { p: p.name }), n: p.ind.ncrOpen, go: () => open(p) }] : []),
        ...(p.ind.punchOpen.A ? [{ key: `p:${p.id}`, text: fill(Q.items.punchA, { p: p.name }), n: p.ind.punchOpen.A, go: () => open(p) }] : []),
      ]);
      return (
        <div className="grid gap-4" data-quality-home>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <KpiTile label={Q.ftp} value={<span data-figure="ftp">{ftp === null ? '—' : fmt.pct(ftp)}</span>} sub={fill(Q.ftpNote, { n: fmt.num(inspections) })} />
            <KpiTile label={Q.awaiting} value={<span data-figure="awaiting">{fmt.num(awaiting)}</span>} />
            <KpiTile label={Q.ncrOpen} value={<span data-figure="ncr">{fmt.num(ncrOpen)}</span>} sub={critical ? `${fmt.num(critical)}${fmt.sep}${Q.critical}` : undefined} tone={critical ? 'danger' : undefined} />
            <KpiTile label={Q.punchOpen} value={<span data-figure="punch">{punch.map((x) => fmt.num(x)).join(' / ')}</span>} />
          </div>
          {list.length === 0 ? <Panel><p className="text-sm text-fg-2" data-quality-empty>{Q.none}</p></Panel> : (
            <div className="grid gap-4 lg:grid-cols-3">
              <Panel title={Q.places} icon={<ClipboardList className="size-4" />} flush className="lg:col-span-2">
                <div className="overflow-x-auto scroll-thin"><table className="w-full min-w-[560px] text-sm">
                  <thead className="bg-surface-2 text-2xs text-fg-2"><tr className="[&>th]:px-3 [&>th]:py-1.5 [&>th]:text-start [&>th]:font-medium"><th>{Q.place}</th><th>{Q.ftp}</th><th>{Q.inspections}</th><th>{Q.awaiting}</th><th>{Q.ncrOpen}</th><th>{Q.punchOpen}</th></tr></thead>
                  <tbody className="divide-y divide-line">{list.map((p) => (
                    <tr key={p.id} className="cursor-pointer hover:bg-surface-2/60 [&>td]:px-3 [&>td]:py-1.5 [&>td]:text-xs" onClick={() => open(p)} data-quality-place={p.code}>
                      <td><RowLink to={p.kind === 'projects' ? `/p/${p.id}` : `/u/${p.id}`} query={{ tab: 'quality' }}><span className="num me-1 text-fg-2" dir="ltr">{p.code}</span>{p.name}</RowLink></td>
                      <td className="num">{p.ind.firstTimePass === null ? '—' : fmt.pct(p.ind.firstTimePass / 100)}</td><td className="num">{fmt.num(p.ind.inspections)}</td>
                      <td className="num">{fmt.num(p.ind.awaiting)}</td><td className={cn('num', p.ind.ncrOpen > 0 && 'font-medium text-danger')}>{fmt.num(p.ind.ncrOpen)}</td>
                      <td className="num">{(['A', 'B', 'C'] as const).map((c) => fmt.num(p.ind.punchOpen[c] ?? 0)).join(' / ')}</td>
                    </tr>))}</tbody>
                </table></div>
              </Panel>
              <section className={cn(card, 'flex flex-col gap-5 p-5')}>
                <RingGauge value={ftp} ariaValue={ftp === null ? '—' : fmt.pct(ftp)} label={Q.ftp} note={fill(Q.ftpNote, { n: fmt.num(inspections) })} />
                <dl className="mt-auto divide-y divide-line border-t border-line text-[13px]">
                  <div className="flex items-center justify-between gap-3 py-2.5"><dt className="text-fg-2">{Q.awaiting}</dt><dd className="num font-[510] text-fg">{fmt.num(awaiting)}</dd></div>
                  <div className="flex items-center justify-between gap-3 py-2.5"><dt className="text-fg-2">{Q.critical}</dt><dd className={cn('num font-[510]', critical ? 'text-danger' : 'text-fg')}>{fmt.num(critical)}</dd></div>
                </dl>
              </section>
            </div>
          )}
          <div className="grid items-start gap-4 md:grid-cols-2">
            <section className={card}>
              <h2 className="mb-2 text-[13px] font-[510] text-fg">{Q.work}</h2>
              {work.length === 0 ? <p className="text-sm text-fg-2" data-work-empty>{Q.nothingWaiting}</p> : (
                <ul className="flex flex-col gap-0.5" data-work>{work.slice(0, 8).map((w) => (
                  <li key={w.key}><button type="button" onClick={w.go} className="flex w-full items-center gap-3 rounded-lg px-2 py-2 text-start text-sm hover:bg-surface-2" data-work-item={w.key}>
                    <span className="num grid h-6 min-w-6 place-items-center rounded-full bg-warning-soft px-1.5 text-xs font-semibold text-warning">{fmt.num(w.n)}</span><span className="flex-1">{w.text}</span>
                  </button></li>))}</ul>
              )}
            </section>
            <section className={card} data-links>
              <h2 className="mb-1 text-[13px] font-[510] text-fg">{Q.connections}</h2>
              <p className="mb-3 text-xs text-fg-3">{Q.connectionsSub}</p>
              <FlowDiagram dir={lang === 'fa' ? 'rtl' : 'ltr'} ariaLabel={Q.connections} className="mx-auto max-w-[440px]"
                root={{ key: 'quality', label: Q.title, icon: <BadgeCheck />, tone: 'neutral' }}
                nodes={[
                  { key: 'docs', label: Q.links.docs, sub: Q.links.docsSub, tone: 'indigo' as const, icon: <FileText />, onSelect: () => navigate('/m/documents') },
                  { key: 'procurement', label: Q.links.procurement, sub: Q.links.procurementSub, tone: 'yellow' as const, icon: <PackageCheck />, onSelect: () => navigate('/m/procurement') },
                  { key: 'projects', label: Q.links.projects, sub: Q.links.projectsSub, tone: 'teal' as const, icon: <FolderKanban />, onSelect: () => navigate('/projects') },
                  { key: 'hse', label: Q.links.hse, sub: Q.links.hseSub, tone: 'green' as const, icon: <ShieldCheck />, onSelect: () => navigate('/hse') },
                ]} />
            </section>
          </div>
        </div>
      );
    }}</Loaded>
  );
}

function TemplateLibrary() {
  const { t, fmt } = useT();
  const q = t.quality;
  const toast = useToast();
  const r = useResource((signal) => api<{ items: { id: string; name: string; description: string | null; tags: string[]; status: 'active' | 'retired'; version: number; updatedAt: string | null }[]; can: { manage: boolean } }>('GET', '/quality/templates', { signal }), [], ['quality']);
  return (
    <Loaded r={r}>{(d) => (
      <Panel flush title={q.templates} icon={<ClipboardList className="size-4" />} actions={d.can.manage && <div className="flex gap-2"><FromLibraryButton category="checklist" /><Button size="sm" variant="secondary" onClick={() => navigate('/quality/template/new')}><Plus className="size-3.5" />{q.newTemplate}</Button></div>}>
        <p className="border-b border-line px-3 py-2 text-xs text-fg-2">{q.templatesHelp}</p>
        {d.items.length === 0 ? <EmptyState title={q.noTemplates} hint={t.library.fromLibraryHint}><FromLibraryButton category="checklist" variant="primary" /></EmptyState> : (
          <ul className="divide-y divide-line">{d.items.map((x) => (
            <li key={x.id} className={cn('flex flex-wrap items-center gap-2 px-3 py-2 text-sm', x.status === 'retired' && 'opacity-60')}>
              <span className="flex-1 font-medium">{x.name}<span className="ms-2 text-2xs font-normal text-fg-2">v{x.version}{x.updatedAt && `${fmt.sep}${fmt.date(x.updatedAt.slice(0, 10))}`}</span></span>
              {x.tags.map((g) => <span key={g} className="rounded bg-surface-2 px-1.5 py-0.5 text-2xs text-fg-2">{g}</span>)}
              {x.status === 'retired' && <Badge tone="neutral">{q.retired}</Badge>}
              {d.can.manage && <Button size="icon-sm" variant="ghost" aria-label={t.common.edit} onClick={() => navigate(`/quality/template/${x.id}`)}><Pencil className="size-3.5" /></Button>}
              {d.can.manage && <Button size="icon-sm" variant="ghost" aria-label={x.status === 'retired' ? q.restore : q.retire} onClick={async () => { try { await api('POST', `/quality/templates/${x.id}/retire`, { body: { retire: x.status !== 'retired' } }); invalidate('quality'); } catch (e) { const m = errorText(t, e); if (m) toast(m, 'danger'); } }}><Archive className="size-3.5" /></Button>}
            </li>))}</ul>
        )}
      </Panel>
    )}</Loaded>
  );
}

type EditItem = ChecklistItem;
const newId = () => Math.random().toString(36).slice(2, 8);

export function TemplateEditorPage({ id }: { id: string | null }) {
  const { t } = useT();
  const q = t.quality;
  const r = useResource((signal) => (id ? api<{ id: string; name: string; description: string | null; tags: string[]; version: number; sections: ChecklistTemplate['sections'] }>('GET', `/quality/templates/${id}`, { signal }) : Promise.resolve(null)), [id], ['quality']);
  return (
    <Shell crumbs={[{ label: q.title, path: '/quality' }, { label: id ? r.data?.name ?? '…' : q.newTemplate }]}>
      <Loaded r={r}>{(d) => <TemplateEditor key={d?.version ?? 0} id={id} initial={d} />}</Loaded>
    </Shell>
  );
}

function TemplateEditor({ id, initial }: { id: string | null; initial: { name: string; description: string | null; tags: string[]; version: number; sections: ChecklistTemplate['sections'] } | null }) {
  const { t } = useT();
  const q = t.quality;
  const toast = useToast();
  const [name, setName] = useState(initial?.name ?? '');
  const [description, setDescription] = useState(initial?.description ?? '');
  const [tags, setTags] = useState((initial?.tags ?? []).join(', '));
  const [sections, setSections] = useState<{ title: string; items: EditItem[] }[]>(initial?.sections ?? [{ title: q.section1, items: [{ id: newId(), text: '', type: 'pass-fail', required: true }] }]);
  const setItem = (si: number, ii: number, p: Partial<EditItem>) => setSections((s) => s.map((x, i) => (i !== si ? x : { ...x, items: x.items.map((it, j) => (j === ii ? { ...it, ...p } : it)) })));
  const all = sections.flatMap((s) => s.items);
  const inp = 'h-8 rounded-lg border border-line-input bg-surface px-2 text-sm';
  const ok = name.trim().length >= 3 && all.length > 0 && all.every((it) => it.text.trim().length >= 2) && sections.every((s) => s.title.trim().length >= 1);
  return (
    <div className="flex flex-col gap-4 pt-5">
      {id && <Alert tone="info">{fill(q.newVersionNote, { v: String((initial?.version ?? 0) + 1) })}</Alert>}
      <div className="grid gap-3 sm:grid-cols-2"><TextField label={q.templateName} value={name} onChange={setName} maxLength={200} /><TextField label={q.tags} value={tags} onChange={setTags} maxLength={400} optional /></div>
      <TextField label={q.description} value={description} onChange={setDescription} maxLength={1000} optional />
      {sections.map((s, si) => (
        <Panel key={si} title={s.title || q.sectionTitle}
          actions={<Button size="icon-sm" variant="ghost" aria-label={t.common.remove} onClick={() => setSections((x) => x.filter((_, i) => i !== si))}><Trash2 className="size-3.5" /></Button>}>
          <input aria-label={q.sectionTitle} placeholder={q.sectionTitle} value={s.title} onChange={(e) => setSections((x) => x.map((y, i) => (i === si ? { ...y, title: e.target.value } : y)))} className={cn(inp, 'mb-2 w-full sm:w-80')} />
          <ol className="flex flex-col gap-2">{s.items.map((it, ii) => {
            const earlier = sections.slice(0, si).flatMap((x) => x.items).concat(s.items.slice(0, ii)).filter((x) => x.type === 'pass-fail' || x.type === 'yes-no');
            return (
              <li key={it.id} className="flex flex-col gap-2 rounded-lg border border-line p-2">
                <div className="flex flex-wrap gap-2">
                  <input aria-label={q.itemText} placeholder={q.itemText} value={it.text} onChange={(e) => setItem(si, ii, { text: e.target.value })} className={cn(inp, 'min-w-[240px] flex-1')} />
                  <select aria-label={q.itemType} value={it.type} onChange={(e) => setItem(si, ii, { type: e.target.value as EditItem['type'] })} className={inp}>{(['pass-fail', 'yes-no', 'number', 'text'] as const).map((k) => <option key={k} value={k}>{q.itemTypes[k]}</option>)}</select>
                  <Button size="icon-sm" variant="ghost" aria-label={t.common.remove} onClick={() => setSections((x) => x.map((y, i) => (i === si ? { ...y, items: y.items.filter((_, j) => j !== ii) } : y)))}><Trash2 className="size-3.5" /></Button>
                </div>
                <div className="flex flex-wrap items-center gap-3 text-xs">
                  <label className="flex items-center gap-1"><Checkbox checked={it.required} onCheckedChange={(v) => setItem(si, ii, { required: v === true })} />{q.requiredItem}</label>
                  {it.type !== 'text' && <><label className="flex items-center gap-1"><Checkbox checked={!!it.failNote} onCheckedChange={(v) => setItem(si, ii, { failNote: v === true })} />{q.failNote}</label>
                    <label className="flex items-center gap-1"><Checkbox checked={!!it.failPhoto} onCheckedChange={(v) => setItem(si, ii, { failPhoto: v === true })} />{q.failPhoto}</label></>}
                  {it.type === 'yes-no' && <label className="flex items-center gap-1">{q.failOn}<select value={it.failOn ?? 'no'} onChange={(e) => setItem(si, ii, { failOn: e.target.value as 'yes' | 'no' })} className={inp}><option value="no">{q.no}</option><option value="yes">{q.yes}</option></select></label>}
                  {it.type === 'number' && <><input aria-label={q.min} placeholder={q.min} dir="ltr" value={it.min ?? ''} onChange={(e) => setItem(si, ii, { min: e.target.value === '' ? null : Number(e.target.value) })} className={cn(inp, 'w-20')} /><input aria-label={q.max} placeholder={q.max} dir="ltr" value={it.max ?? ''} onChange={(e) => setItem(si, ii, { max: e.target.value === '' ? null : Number(e.target.value) })} className={cn(inp, 'w-20')} /><input aria-label={q.unit} placeholder={q.unit} value={it.unit ?? ''} onChange={(e) => setItem(si, ii, { unit: e.target.value || null })} className={cn(inp, 'w-20')} /></>}
                  {earlier.length > 0 && <label className="flex items-center gap-1">{q.showIf}
                    <select value={it.showIf?.itemId ?? ''} onChange={(e) => setItem(si, ii, { showIf: e.target.value ? { itemId: e.target.value, equals: it.showIf?.equals ?? 'no' } : null })} className={cn(inp, 'max-w-[180px]')}><option value="">{q.always}</option>{earlier.map((x) => <option key={x.id} value={x.id}>{x.text.slice(0, 40) || x.id}</option>)}</select>
                    {it.showIf && <select value={it.showIf.equals} onChange={(e) => setItem(si, ii, { showIf: { ...it.showIf!, equals: e.target.value } })} className={inp}>{['pass', 'fail', 'yes', 'no', 'na'].map((k) => <option key={k} value={k}>{(q as unknown as Record<string, string>)[k]}</option>)}</select>}</label>}
                </div>
              </li>
            );
          })}</ol>
          <Button size="sm" variant="secondary" className="mt-2" onClick={() => setSections((x) => x.map((y, i) => (i === si ? { ...y, items: [...y.items, { id: newId(), text: '', type: 'pass-fail', required: true }] } : y)))}><Plus className="size-3.5" />{q.addItem}</Button>
        </Panel>
      ))}
      <div className="flex gap-2">
        <Button variant="secondary" onClick={() => setSections((x) => [...x, { title: '', items: [{ id: newId(), text: '', type: 'pass-fail', required: true }] }])}><Plus className="size-4" />{q.addSection}</Button>
        <Button className="ms-auto" disabled={!ok} onClick={async () => {
          try {
            const body = { name: name.trim(), description: description.trim() || null, tags: tags.split(/[,،]/).map((x) => x.trim()).filter(Boolean), sections: sections.map((s) => ({ title: s.title.trim(), items: s.items.map((it) => ({ ...it, text: it.text.trim(), failOn: it.type === 'yes-no' ? it.failOn ?? 'no' : undefined })) })) };
            await api(id ? 'PUT' : 'POST', id ? `/quality/templates/${id}` : '/quality/templates', { body }); invalidate('quality'); navigate('/quality');
          } catch (e) { const m = errorText(t, e); if (m) toast(m, 'danger'); }
        }}>{t.common.save}</Button>
      </div>
    </div>
  );
}
