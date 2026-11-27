/* Health and safety in a project (6.3a, step H-1; docs/modules/hse-quality.md). Four views: the statistics of a period
   (rates, months, leading counts, events, manual man-hours), the incidents, the observations and the corrective and
   preventive actions. Anyone on the project reports an incident or an observation in a minute; the safety officers do
   the rest on the record's own page. */
import { useMemo, useState } from 'react';
import { Activity, AlertTriangle, ClipboardCheck, Download, Eye, Plus, ShieldAlert, Trash2 } from 'lucide-react';
import { Badge, BarChart, Button, Checkbox, KpiTile, Panel, Segmented, cn, ordinal, type Tone } from '@pax/ui';
import {
  INCIDENT_CATEGORIES, INCIDENT_KINDS, incidentCategory, INJURY_CLASSES, OBS_CATEGORIES, OBS_KINDS, POTENTIALS, RISKS, checkIncident, hseStats, toCsv,
  type HseStats, type IncidentCategory, type IncidentKind, type InjuryClass, type Potential,
} from '@pax/domain';
import { api } from '@/lib/api';
import { invalidate, useResource } from '@/lib/data';
import type { FileMeta } from '@/lib/files';
import { fill, useT } from '@/lib/i18n';
import { navigate, useRoute } from '@/lib/router';
import { ConfirmDialog, errorText, FormDialog, SelectField, TextField, useToast } from '@/lib/ui';
import { Loaded } from '../common';
import { usePeopleList } from '../forms/fields';
import { FilesInput } from '../forms/files';

export type IncidentStatus = 'reported' | 'investigating' | 'closed' | 'void';
export const INC_TONE: Record<IncidentStatus, Tone> = { reported: 'warning', investigating: 'info', closed: 'success', void: 'neutral' };
export const POT_TONE: Record<Potential, Tone> = { low: 'neutral', medium: 'info', high: 'warning', critical: 'danger' };
export const RISK_TONE: Record<string, Tone> = { low: 'neutral', medium: 'warning', high: 'danger' };
/* category 1 is the gravest */
export const CAT_TONE: Record<IncidentCategory, Tone> = { 1: 'danger', 2: 'danger', 3: 'warning', 4: 'info', 5: 'neutral', 6: 'neutral' };
export function CategoryBadge({ c }: { c: IncidentCategory }) { const { t } = useT(); return <span title={t.hse.cats[c]}><Badge tone={CAT_TONE[c]}>{t.hse.catN.replace('{n}', String(c))}</Badge></span>; }
export const ACT_TONE: Record<string, Tone> = { open: 'warning', done: 'info', verified: 'success', cancelled: 'neutral' };
export interface Incident {
  id: string; number: string; kind: IncidentKind; occurredOn: string; occurredTime: string | null; title: string; location: string | null; potential: Potential; injuryClass: InjuryClass | null;
  daysAway: number; daysRestricted: number; status: IncidentStatus; reportedBy: string; openActions?: number; overdueActions?: number; permanent?: boolean; category: IncidentCategory;
}
export interface Observation {
  id: string; number: string; kind: string; category: string; observedOn: string; location: string | null; description: string; risk: string; stopWork: boolean;
  assignee: string | null; dueOn: string | null; status: 'open' | 'closed' | 'void'; overdue: boolean; reportedBy: string;
}
export interface HseAction {
  id: string; sourceType: 'incident' | 'observation'; sourceId: string; sourceNumber?: string | null; title: string; kind: 'corrective' | 'preventive'; owner: string; dueOn: string;
  status: 'open' | 'done' | 'verified' | 'cancelled'; history: { at: string; by: string; step: string; note: string | null }[]; verifiedBy: string | null; overdue: boolean;
}

export const todayIso = () => { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };
const shiftDays = (d: string, n: number) => new Date(Date.parse(`${d}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const TH = '[&>th]:px-2 [&>th]:py-1.5 [&>th]:text-start [&>th]:font-medium';
const safe = (v: string | number | null) => (typeof v === 'string' && /^[=+\-@\t\r]/.test(v) ? `'${v}` : v);
export function downloadCsv(rows: (string | number | null)[][], name: string) {
  const url = URL.createObjectURL(new Blob([toCsv(rows.map((r) => r.map(safe)))], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url);
}

export function HsePage({ projectId, projectCode }: { projectId: string; projectCode: string }) {
  const { t } = useT();
  const h = t.hse;
  const route = useRoute();
  const inc = useResource((signal) => api<{ items: Incident[]; can: { create: boolean; view: boolean; manage: boolean } }>('GET', `/hse/projects/${projectId}/incidents`, { signal }), [projectId], ['hse']);
  const [dlg, setDlg] = useState<null | 'incident' | 'observation'>(null);
  const view = route.query.get('view');
  const go = (v: string) => navigate(`/p/${projectId}`, { tab: 'hse', view: v }, { replace: true });
  return (
    <Loaded r={inc}>{(d) => {
      /* who only reports does not see the statistics (needs the right to see the records; the API checks too) */
      const sees = d.can.view;
      const opts = [
        { value: 'dashboard', label: <span className="inline-flex items-center gap-1.5"><Activity className="size-3.5" />{h.views.dashboard}</span> },
        { value: 'incidents', label: <span className="inline-flex items-center gap-1.5"><ShieldAlert className="size-3.5" />{h.views.incidents}</span> },
        { value: 'observations', label: <span className="inline-flex items-center gap-1.5"><Eye className="size-3.5" />{h.views.observations}</span> },
        { value: 'actions', label: <span className="inline-flex items-center gap-1.5"><ClipboardCheck className="size-3.5" />{h.views.actions}</span> },
      ];
      const shown = sees ? opts : opts.filter((o) => o.value !== 'dashboard');
      const v = view && shown.some((o) => o.value === view) ? view : shown[0]!.value;
      return (
        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center gap-2">
            <div className="max-w-full overflow-x-auto scroll-thin"><Segmented ariaLabel={h.tab} value={v} onChange={go} options={shown} /></div>
            {d.can.create && <div className="ms-auto flex gap-2">
              <Button size="sm" variant="secondary" onClick={() => setDlg('observation')}><Eye className="size-3.5" />{h.newObservation}</Button>
              <Button size="sm" variant="primary" onClick={() => setDlg('incident')}><AlertTriangle className="size-3.5" />{h.newIncident}</Button>
            </div>}
          </div>
          {v === 'incidents' ? <Incidents projectId={projectId} code={projectCode} /> : v === 'observations' ? <Observations projectId={projectId} code={projectCode} />
            : v === 'actions' ? <Actions projectId={projectId} /> : <Dashboard projectId={projectId} manage={d.can.manage} />}
          {dlg === 'incident' && <IncidentDialog projectId={projectId} onClose={() => setDlg(null)} />}
          {dlg === 'observation' && <ObservationDialog projectId={projectId} onClose={() => setDlg(null)} />}
        </div>
      );
    }}</Loaded>
  );
}

/* ---------------------------------------------------------------- statistics */

interface Dash {
  from: string; to: string; site: boolean; stats: HseStats; days: { date: string; hours: number }[];
  incidents: (Pick<Incident, 'id' | 'number' | 'occurredOn' | 'kind' | 'potential' | 'injuryClass' | 'permanent' | 'category' | 'daysAway' | 'daysRestricted' | 'status' | 'title'>)[];
  observations: { createdOn: string; kind: 'unsafe-act' | 'unsafe-condition' | 'positive' | 'environment'; status: string }[];
}

function Dashboard({ projectId, manage }: { projectId: string; manage: boolean }) {
  const { t, fmt } = useT();
  const h = t.hse;
  const today = todayIso();
  const [period, setPeriod] = useState<'month' | '3m' | 'year' | 'all'>('3m');
  const [all, setAll] = useState(false);
  const from = period === 'month' ? shiftDays(today, -29) : period === '3m' ? shiftDays(today, -89) : period === 'year' ? shiftDays(today, -364) : '2000-01-01';
  const r = useResource((signal) => api<Dash>('GET', `/hse/projects/${projectId}/dashboard?from=${from}&to=${today}${all ? '&all=1' : ''}`, { signal }), [projectId, from, today, all], ['hse']);
  const rate = (v: number | null) => (v === null ? '—' : fmt.qty(v));
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <Segmented ariaLabel={h.period} value={period} onChange={setPeriod} options={(['month', '3m', 'year', 'all'] as const).map((k) => ({ value: k, label: h.periods[k] }))} />
        <label className="flex items-center gap-1.5 text-sm"><Checkbox checked={all} onCheckedChange={(x) => setAll(x === true)} />{h.allUnits}</label>
      </div>
      <Loaded r={r}>{(d) => {
        const s = d.stats;
        return (
          <>
            <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-6">
              <KpiTile label={h.kpi.daysWithoutLti} value={s.daysWithoutLti === null ? '—' : fmt.num(s.daysWithoutLti)} tone={s.lti ? 'warning' : 'success'} sub={s.lastLti ? fill(h.kpi.lastLti, { d: fmt.date(s.lastLti) }) : undefined} />
              <KpiTile label={h.kpi.manHours} value={fmt.compact(s.manHours)} sub={d.site ? h.kpi.fromReports : h.kpi.manualOnly} />
              <KpiTile label="TRIR" value={rate(s.trir)} sub={fill(h.kpi.recordable, { n: fmt.num(s.recordable) })} tone={s.recordable ? 'warning' : undefined} />
              <KpiTile label="LTIFR" value={rate(s.ltifr)} sub={fill(h.kpi.lti, { n: fmt.num(s.lti) })} tone={s.lti ? 'danger' : undefined} />
              <KpiTile label="DART" value={rate(s.dart)} sub={fill(h.kpi.severity, { n: rate(s.severity) })} />
              <KpiTile label={h.kpi.nearMisses} value={fmt.num(s.nearMisses)} sub={fill(h.kpi.serious, { n: fmt.num(s.seriousNearMisses) })} tone={s.seriousNearMisses ? 'warning' : undefined} />
              <KpiTile label={h.kpi.observations} value={fmt.num(s.observations)} sub={s.closeRate === null ? '—' : fill(h.kpi.closeRate, { n: fmt.num(s.closeRate) })} />
              <KpiTile label={h.kpi.actions} value={fmt.num(s.openActions)} sub={fill(h.kpi.overdue, { n: fmt.num(s.overdueActions) })} tone={s.overdueActions ? 'danger' : undefined} />
              <KpiTile label={h.kpi.firstAid} value={fmt.num(s.firstAid)} sub={fill(h.kpi.daysAway, { n: fmt.num(s.daysAway) })} />
              <KpiTile label={h.kpi.toolbox} value={fmt.num(s.lead.toolbox)} sub={fill(h.kpi.people, { n: fmt.num(s.lead.toolboxPeople) })} />
              <KpiTile label={h.kpi.inspections} value={s.lead.perThousandHours.inspections === null ? fmt.num(s.lead.inspections) : fmt.qty(s.lead.perThousandHours.inspections)} sub={h.kpi.perThousand} />
              <KpiTile label={h.kpi.leading} value={s.lead.leadingToLagging === null ? '—' : fmt.qty(s.lead.leadingToLagging)} sub={h.kpi.leadingHelp} tone={s.lead.leadingToLagging !== null && s.lead.leadingToLagging < 10 ? 'warning' : undefined} />
            </div>
            <Categories s={s} />
            <Months d={d} />
            <Events d={d} />
            <Exposure projectId={projectId} manage={manage} />
          </>
        );
      }}</Loaded>
    </div>
  );
}

/* incidents of the period by category, with what each category means */
function Categories({ s }: { s: HseStats }) {
  const { t, fmt } = useT();
  const h = t.hse;
  return (
    <Panel title={h.categoriesTitle}>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-6">
        {INCIDENT_CATEGORIES.map((c) => (
          <div key={c} className={cn('rounded-lg border p-2', s.byCategory[c] && c <= 2 ? 'border-danger/50 bg-danger/5' : 'border-line')}>
            <div className="flex items-center justify-between gap-2"><CategoryBadge c={c} /><span className="num text-lg font-semibold">{fmt.num(s.byCategory[c])}</span></div>
            <p className="mt-1 text-2xs leading-4 text-fg-2">{h.cats[c]}</p>
          </div>
        ))}
      </div>
      <p className="mt-2 text-xs text-fg-2">{h.categoriesHelp}</p>
    </Panel>
  );
}

/* the same engine per month of the reader's calendar */
function Months({ d }: { d: Dash }) {
  const { t, fmt } = useT();
  const h = t.hse;
  const rows = useMemo(() => {
    const months = new Map<string, { label: string; from: string; to: string }>();
    for (const x of d.days) { const m = fmt.monthOf(x.date); const c = months.get(m.key); months.set(m.key, { label: m.label, from: c ? (c.from < x.date ? c.from : x.date) : x.date, to: c ? (c.to > x.date ? c.to : x.date) : x.date }); }
    for (const i of d.incidents) { const m = fmt.monthOf(i.occurredOn); if (!months.has(m.key)) months.set(m.key, { label: m.label, from: i.occurredOn, to: i.occurredOn }); }
    const hours = new Map(d.days.map((x) => [x.date, x.hours]));
    return [...months.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([key, m]) => {
      const keyOf = (iso: string) => fmt.monthOf(iso).key === key;
      const s = hseStats({ from: '0000-01-01', to: '9999-12-31', hours: new Map([...hours].filter(([x]) => keyOf(x))), incidents: d.incidents.filter((i) => keyOf(i.occurredOn)), observations: d.observations.filter((o) => keyOf(o.createdOn)), actions: [], lead: { toolbox: 0, toolboxPeople: 0, inspections: 0, trainingHours: 0 }, today: d.to });
      return { key, label: m.label, s };
    });
  }, [d, fmt]);
  if (!rows.length) return null;
  return (
    <Panel title={h.months} flush>
      <div className="p-3"><BarChart data={rows.map((r) => ({ x: r.key, values: [r.s.recordable, r.s.firstAid, r.s.nearMisses] }))} mode="stacked" series={[{ label: h.kpi.recordableS, color: ordinal(3)[0] }, { label: h.kpi.firstAid, color: ordinal(3)[1] }, { label: h.kpi.nearMisses, color: ordinal(3)[2] }]} height={180}
        xLabel={(x) => rows.find((r) => r.key === x)?.label ?? x} yFormat={(v) => fmt.qty(v)} valueFormat={(v) => fmt.num(v)} ariaLabel={h.months} /></div>
      <div className="overflow-x-auto scroll-thin">
        <table className="w-full min-w-[720px] text-sm">
          <thead className="bg-surface-2 text-2xs text-fg-2"><tr className={TH}><th>{h.month}</th><th>{h.kpi.manHours}</th><th>{h.kpi.recordableS}</th><th>LTI</th><th>{h.kpi.daysAwayS}</th><th>{h.kpi.nearMisses}</th><th>TRIR</th><th>LTIFR</th><th>{h.kpi.observations}</th></tr></thead>
          <tbody className="divide-y divide-line">
            {rows.map((r) => (
              <tr key={r.key} className="[&>td]:px-2 [&>td]:py-1.5 [&>td]:text-xs">
                <td>{r.label}</td><td className="num">{fmt.num(r.s.manHours)}</td><td className="num">{fmt.num(r.s.recordable)}</td><td className={cn('num', r.s.lti && 'font-medium text-danger')}>{fmt.num(r.s.lti)}</td>
                <td className="num">{fmt.num(r.s.daysAway)}</td><td className="num">{fmt.num(r.s.nearMisses)}</td><td className="num">{r.s.trir === null ? '—' : fmt.qty(r.s.trir)}</td><td className="num">{r.s.ltifr === null ? '—' : fmt.qty(r.s.ltifr)}</td><td className="num">{fmt.num(r.s.observations)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Panel>
  );
}

function Events({ d }: { d: Dash }) {
  const { t, fmt } = useT();
  const h = t.hse;
  if (!d.incidents.length) return null;
  return (
    <Panel title={h.events} flush>
      <ul className="divide-y divide-line">
        {[...d.incidents].sort((a, b) => b.occurredOn.localeCompare(a.occurredOn)).slice(0, 40).map((i) => (
          <li key={i.id}><a href={`#/hse/inc/${i.id}`} className="flex flex-wrap items-center gap-2 px-3 py-2 text-sm hover:bg-surface-2">
            <span className="num w-24 text-xs text-fg-2">{fmt.date(i.occurredOn)}</span><span className="num text-xs" dir="ltr">{i.number}</span>
            <span className="min-w-0 flex-1 truncate">{i.title}</span>
            <CategoryBadge c={i.category} />
            <Badge tone={POT_TONE[i.potential]}>{h.kinds[i.kind]}{i.injuryClass ? ` · ${h.classes[i.injuryClass]}` : ''}</Badge>
            <Badge tone={INC_TONE[i.status]}>{h.statuses[i.status]}</Badge>
          </a></li>
        ))}
      </ul>
    </Panel>
  );
}

/* man-hours entered by hand (timesheets of a subcontractor, a month without daily reports): they replace the daily reports' figure for their days */
function Exposure({ projectId, manage }: { projectId: string; manage: boolean }) {
  const { t, fmt } = useT();
  const h = t.hse;
  const toast = useToast();
  const r = useResource((signal) => api<{ items: { id: string; from: string; to: string; hours: number; people: number | null; note: string | null }[]; can: { manage: boolean }; site: boolean }>('GET', `/hse/projects/${projectId}/exposure`, { signal }), [projectId], ['hse']);
  const [open, setOpen] = useState(false);
  const [del, setDel] = useState<string | null>(null);
  return (
    <Loaded r={r}>{(d) => (d.items.length === 0 && !manage ? null : (
      <Panel title={h.exposure} flush actions={manage && <Button size="sm" variant="secondary" onClick={() => setOpen(true)}><Plus className="size-3.5" />{h.addExposure}</Button>}>
        <p className="border-b border-line px-3 py-2 text-xs text-fg-2">{d.site ? h.exposureHelp : h.exposureHelpNoSite}</p>
        {d.items.length === 0 ? <p className="p-3 text-sm text-fg-3">{h.noExposure}</p> : (
          <ul className="divide-y divide-line">{d.items.map((x) => (
            <li key={x.id} className="flex flex-wrap items-center gap-3 px-3 py-2 text-sm">
              <span className="num text-xs">{fmt.date(x.from)} — {fmt.date(x.to)}</span><span className="num font-medium">{fmt.num(x.hours)}</span>
              {x.people !== null && <span className="text-xs text-fg-2">{fill(h.kpi.people, { n: fmt.num(x.people) })}</span>}
              <span className="flex-1 text-xs text-fg-2">{x.note}</span>
              {manage && <Button size="icon-sm" variant="ghost" aria-label={t.common.remove} onClick={() => setDel(x.id)}><Trash2 className="size-3.5" /></Button>}
            </li>))}</ul>
        )}
        {open && <ExposureDialog projectId={projectId} onClose={() => setOpen(false)} />}
        <ConfirmDialog open={!!del} onOpenChange={(v) => { if (!v) setDel(null); }} title={h.removeExposure} confirmLabel={t.common.remove} danger
          onConfirm={async () => { try { await api('DELETE', `/hse/projects/${projectId}/exposure/${del}`); invalidate('hse'); } catch (e) { const m = errorText(t, e); if (m) toast(m, 'danger'); } setDel(null); }} />
      </Panel>
    ))}</Loaded>
  );
}

function ExposureDialog({ projectId, onClose }: { projectId: string; onClose: () => void }) {
  const { t } = useT();
  const h = t.hse;
  const [from, setFrom] = useState(shiftDays(todayIso(), -29));
  const [to, setTo] = useState(todayIso());
  const [hours, setHours] = useState('');
  const [people, setPeople] = useState('');
  const [note, setNote] = useState('');
  return (
    <FormDialog open onOpenChange={(v) => { if (!v) onClose(); }} title={h.addExposure} description={h.exposureHelp} submitLabel={t.common.save} canSubmit={!!from && !!to && from <= to && to <= todayIso() && Number(hours) > 0}
      onSubmit={async () => { await api('POST', `/hse/projects/${projectId}/exposure`, { body: { from, to, hours: Number(hours), people: people ? Math.round(Number(people)) : null, note: note.trim() || null } }); invalidate('hse'); }}>
      <div className="grid gap-3 sm:grid-cols-2">
        <TextField label={h.from} type="date" dir="ltr" value={from} onChange={setFrom} />
        <TextField label={h.to} type="date" dir="ltr" value={to} onChange={setTo} />
        <TextField label={h.kpi.manHours} type="number" dir="ltr" value={hours} onChange={setHours} />
        <TextField label={h.peopleCount} type="number" dir="ltr" value={people} onChange={setPeople} optional />
      </div>
      <TextField label={h.note} value={note} onChange={setNote} maxLength={500} optional />
    </FormDialog>
  );
}

/* ---------------------------------------------------------------- incidents */

function Incidents({ projectId, code }: { projectId: string; code: string }) {
  const { t, fmt } = useT();
  const h = t.hse;
  const [status, setStatus] = useState('');
  const [kind, setKind] = useState('');
  const qs = new URLSearchParams({ ...(status ? { status } : {}), ...(kind ? { kind } : {}) }).toString();
  const r = useResource((signal) => api<{ items: Incident[]; names: Record<string, string | null> }>('GET', `/hse/projects/${projectId}/incidents${qs ? `?${qs}` : ''}`, { signal }), [projectId, qs], ['hse']);
  const sel = 'h-8 rounded-md border border-line-input bg-surface px-2 text-sm';
  return (
    <Panel flush>
      <div className="flex flex-wrap items-center gap-2 border-b border-line px-3 py-2">
        <select className={sel} value={status} onChange={(e) => setStatus(e.target.value)} aria-label={h.status}><option value="">{h.allStatuses}</option>{(Object.keys(h.statuses) as IncidentStatus[]).map((s) => <option key={s} value={s}>{h.statuses[s]}</option>)}</select>
        <select className={sel} value={kind} onChange={(e) => setKind(e.target.value)} aria-label={h.kind}><option value="">{h.allKinds}</option>{INCIDENT_KINDS.map((k) => <option key={k} value={k}>{h.kinds[k]}</option>)}</select>
        <Button size="sm" variant="secondary" className="ms-auto" disabled={!r.data?.items.length} onClick={() => r.data && downloadCsv([[h.number, h.date, h.categoryL, h.kind, h.injuryClass, h.potential, h.title, h.status, h.daysAwayL],
          ...r.data.items.map((i) => [i.number, i.occurredOn, i.category, h.kinds[i.kind], i.injuryClass ? h.classes[i.injuryClass] : '', h.potentials[i.potential], i.title, h.statuses[i.status], i.daysAway])], `${code}-incidents-${todayIso()}.csv`)}><Download className="size-3.5" />CSV</Button>
      </div>
      <Loaded r={r}>{(d) => d.items.length === 0 ? <p className="p-4 text-sm text-fg-2">{h.noIncidents}</p> : (
        <div className="overflow-x-auto scroll-thin">
          <table className="w-full min-w-[820px] text-sm">
            <thead className="bg-surface-2 text-2xs text-fg-2"><tr className={TH}><th>{h.number}</th><th>{h.date}</th><th>{h.title}</th><th>{h.categoryL}</th><th>{h.kind}</th><th>{h.potential}</th><th>{h.actions}</th><th>{h.status}</th></tr></thead>
            <tbody className="divide-y divide-line">
              {d.items.map((i) => (
                <tr key={i.id} className="cursor-pointer hover:bg-surface-2/60 [&>td]:px-2 [&>td]:py-1.5" onClick={() => navigate(`/hse/inc/${i.id}`)}>
                  <td className="num whitespace-nowrap text-xs" dir="ltr">{i.number}</td>
                  <td className="num whitespace-nowrap text-xs">{fmt.date(i.occurredOn)}</td>
                  <td className="text-xs">{i.title}</td>
                  <td><CategoryBadge c={i.category} /></td>
                  <td className="text-xs">{h.kinds[i.kind]}{i.injuryClass && <span className="text-fg-2"> · {h.classes[i.injuryClass]}</span>}</td>
                  <td><Badge tone={POT_TONE[i.potential]}>{h.potentials[i.potential]}</Badge></td>
                  <td className="num text-xs">{i.openActions ? <span className={cn(i.overdueActions && 'text-danger')}>{fmt.num(i.openActions)}</span> : '—'}</td>
                  <td><Badge tone={INC_TONE[i.status]}>{h.statuses[i.status]}</Badge></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}</Loaded>
    </Panel>
  );
}

/* the person: a member of the company, or a name (a subcontractor's worker) */
export function PersonPick({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const { t } = useT();
  const people = usePeopleList();
  const list = people.data?.items ?? [];
  const member = list.some((p) => p.userId === value);
  const [byName, setByName] = useState(!!value && !member);
  return (
    <div className="flex gap-1">
      <select className="h-9 w-40 shrink-0 rounded-md border border-line-input bg-surface px-2 text-sm" value={byName ? '__name' : value} aria-label={t.hse.person}
        onChange={(e) => { if (e.target.value === '__name') { setByName(true); onChange(''); } else { setByName(false); onChange(e.target.value); } }}>
        <option value="">{t.forms.person.pick}</option>{list.map((p) => <option key={p.userId} value={p.userId}>{p.displayName ?? p.userId.slice(0, 8)}</option>)}<option value="__name">{t.hse.byName}</option>
      </select>
      {byName && <input className="h-9 min-w-0 flex-1 rounded-md border border-line-input bg-surface px-2 text-sm" value={value} maxLength={200} placeholder={t.forms.person.name} aria-label={t.hse.person} onChange={(e) => onChange(e.target.value)} />}
    </div>
  );
}

export interface IncidentForm {
  kind: IncidentKind; occurredOn: string; occurredTime: string; title: string; location: string; description: string; immediateAction: string; potential: Potential;
  injuryClass: InjuryClass | ''; daysAway: string; daysRestricted: string; permanent: boolean; person: string; employer: 'own' | 'subcontractor'; employerName: string; jobTitle: string; bodyPart: string; nature: string; privacy: boolean; photos: string[];
}
export const emptyIncident = (): IncidentForm => ({ kind: 'near-miss', occurredOn: todayIso(), occurredTime: '', title: '', location: '', description: '', immediateAction: '', potential: 'medium', injuryClass: '', daysAway: '0', daysRestricted: '0', permanent: false, person: '', employer: 'own', employerName: '', jobTitle: '', bodyPart: '', nature: '', privacy: false, photos: [] });
export const incidentBody = (f: IncidentForm) => {
  const injury = f.kind === 'injury';
  return {
    kind: f.kind, occurredOn: f.occurredOn, occurredTime: f.occurredTime || null, title: f.title.trim(), location: f.location.trim() || null, description: f.description.trim() || null, immediateAction: f.immediateAction.trim() || null,
    potential: f.potential, injuryClass: injury ? f.injuryClass || null : null, daysAway: injury ? Math.round(Number(f.daysAway) || 0) : 0, daysRestricted: injury ? Math.round(Number(f.daysRestricted) || 0) : 0,
    person: injury ? f.person.trim() || null : null, employer: injury ? f.employer : null, employerName: injury && f.employer === 'subcontractor' ? f.employerName.trim() || null : null,
    jobTitle: injury ? f.jobTitle.trim() || null : null, bodyPart: injury ? f.bodyPart.trim() || null : null, nature: injury ? f.nature.trim() || null : null, privacy: injury && f.privacy, permanent: injury && f.permanent, photos: f.photos,
  };
};

export function IncidentFields({ f, set, meta, onMeta }: { f: IncidentForm; set: (p: Partial<IncidentForm>) => void; meta: Record<string, FileMeta>; onMeta: (m: FileMeta) => void }) {
  const { t } = useT();
  const h = t.hse;
  const issues = checkIncident({ ...incidentBody(f), title: f.title || ' ' }, todayIso());
  const at = (p: string) => issues.filter((i) => i.path === p).map((i) => h.issues[i.code]).join(' · ') || undefined;
  const injury = f.kind === 'injury';
  return (
    <>
      <Segmented ariaLabel={h.kind} value={f.kind} onChange={(kind) => set({ kind })} options={INCIDENT_KINDS.map((k) => ({ value: k, label: h.kinds[k] }))} />
      <p className="flex items-center gap-2 text-xs text-fg-2"><CategoryBadge c={incidentCategory({ kind: f.kind, injuryClass: f.injuryClass || null, permanent: f.permanent })} />{h.cats[incidentCategory({ kind: f.kind, injuryClass: f.injuryClass || null, permanent: f.permanent })]}</p>
      <TextField label={h.title} value={f.title} onChange={(title) => set({ title })} maxLength={300} autoFocus />
      <div className="grid gap-3 sm:grid-cols-3">
        <TextField label={h.date} type="date" dir="ltr" value={f.occurredOn} onChange={(occurredOn) => set({ occurredOn })} error={at('occurredOn')} />
        <TextField label={h.time} type="time" dir="ltr" value={f.occurredTime} onChange={(occurredTime) => set({ occurredTime })} optional />
        <TextField label={h.location} value={f.location} onChange={(location) => set({ location })} maxLength={200} optional />
      </div>
      <SelectField label={h.potential} value={f.potential} onChange={(v) => set({ potential: v as Potential })} options={POTENTIALS.map((p) => ({ value: p, label: `${h.potentials[p]} — ${h.potentialHelp[p]}` }))} />
      {injury && <div className="flex flex-col gap-3 rounded-lg border border-line p-3">
        <SelectField label={h.injuryClass} value={f.injuryClass} onChange={(v) => set({ injuryClass: v as InjuryClass, ...(v !== 'lost-time' ? { daysAway: '0' } : {}), ...(v === 'first-aid' || v === 'medical' ? { daysRestricted: '0' } : {}) })}
          options={[{ value: '', label: '—' }, ...INJURY_CLASSES.map((c) => ({ value: c, label: `${h.classes[c]} — ${h.classHelp[c]}` }))]} />
        {f.injuryClass === 'lost-time' && <TextField label={h.daysAwayL} type="number" dir="ltr" value={f.daysAway} onChange={(daysAway) => set({ daysAway })} error={at('daysAway')} hint={h.daysHint} />}
        {(f.injuryClass === 'restricted' || f.injuryClass === 'lost-time') && <TextField label={h.daysRestrictedL} type="number" dir="ltr" value={f.daysRestricted} onChange={(daysRestricted) => set({ daysRestricted })} error={at('daysRestricted')} />}
        <label className="flex items-start gap-2 text-sm"><Checkbox checked={f.permanent} onCheckedChange={(v) => set({ permanent: v === true })} /><span>{h.permanent}<span className="block text-xs text-fg-2">{h.permanentHelp}</span></span></label>
        <label className="flex flex-col gap-1 text-sm font-medium">{h.person}<PersonPick value={f.person} onChange={(person) => set({ person })} /></label>
        <div className="grid gap-3 sm:grid-cols-2">
          <SelectField label={h.employer} value={f.employer} onChange={(v) => set({ employer: v as 'own' | 'subcontractor' })} options={[{ value: 'own', label: h.employers.own }, { value: 'subcontractor', label: h.employers.subcontractor }]} />
          {f.employer === 'subcontractor' && <TextField label={h.employerName} value={f.employerName} onChange={(employerName) => set({ employerName })} maxLength={200} />}
          <TextField label={h.jobTitle} value={f.jobTitle} onChange={(jobTitle) => set({ jobTitle })} maxLength={120} optional />
          <TextField label={h.bodyPart} value={f.bodyPart} onChange={(bodyPart) => set({ bodyPart })} maxLength={120} optional />
          <TextField label={h.nature} value={f.nature} onChange={(nature) => set({ nature })} maxLength={200} optional />
        </div>
        <label className="flex items-start gap-2 text-sm"><Checkbox checked={f.privacy} onCheckedChange={(v) => set({ privacy: v === true })} /><span>{h.privacy}<span className="block text-xs text-fg-2">{h.privacyHelp}</span></span></label>
      </div>}
      <label className="flex flex-col gap-1 text-sm font-medium">{h.description}
        <textarea rows={3} maxLength={5000} value={f.description} onChange={(e) => set({ description: e.target.value })} className="rounded-md border border-line-input bg-surface px-2 py-1.5 text-sm font-normal" /></label>
      <label className="flex flex-col gap-1 text-sm font-medium">{h.immediateAction}
        <textarea rows={2} maxLength={3000} value={f.immediateAction} onChange={(e) => set({ immediateAction: e.target.value })} className="rounded-md border border-line-input bg-surface px-2 py-1.5 text-sm font-normal" /></label>
      <div className="flex flex-col gap-1 text-sm font-medium">{h.photos}<FilesInput value={f.photos} onChange={(photos) => set({ photos })} meta={meta} onMeta={onMeta} max={8} /></div>
    </>
  );
}

function IncidentDialog({ projectId, onClose }: { projectId: string; onClose: () => void }) {
  const { t } = useT();
  const h = t.hse;
  const toast = useToast();
  const [f, setF] = useState<IncidentForm>(emptyIncident);
  const [meta, setMeta] = useState<Record<string, FileMeta>>({});
  const ok = checkIncident(incidentBody(f), todayIso()).length === 0 && f.title.trim().length >= 3;
  return (
    <FormDialog open onOpenChange={(v) => { if (!v) onClose(); }} title={h.newIncident} description={h.newIncidentHelp} submitLabel={h.report} wide canSubmit={ok}
      onSubmit={async () => { const x = await api<{ id: string; number: string }>('POST', `/hse/projects/${projectId}/incidents`, { body: incidentBody(f) }); invalidate('hse'); toast(fill(h.reported, { n: x.number })); navigate(`/hse/inc/${x.id}`); }}>
      <IncidentFields f={f} set={(p) => setF((x) => ({ ...x, ...p }))} meta={meta} onMeta={(m) => setMeta((x) => ({ ...x, [m.id]: m }))} />
    </FormDialog>
  );
}

/* ---------------------------------------------------------------- observations */

function Observations({ projectId, code }: { projectId: string; code: string }) {
  const { t, fmt } = useT();
  const h = t.hse;
  const [status, setStatus] = useState<'' | 'open' | 'closed' | 'void'>('open');
  const r = useResource((signal) => api<{ items: Observation[]; names: Record<string, string | null> }>('GET', `/hse/projects/${projectId}/observations${status ? `?status=${status}` : ''}`, { signal }), [projectId, status], ['hse']);
  return (
    <Panel flush>
      <div className="flex flex-wrap items-center gap-2 border-b border-line px-3 py-2">
        <Segmented ariaLabel={h.status} value={status} onChange={setStatus} options={[{ value: 'open', label: h.obsStatuses.open }, { value: 'closed', label: h.obsStatuses.closed }, { value: '', label: h.allStatuses }]} />
        <Button size="sm" variant="secondary" className="ms-auto" disabled={!r.data?.items.length} onClick={() => r.data && downloadCsv([[h.number, h.date, h.obsKind, h.category, h.risk, h.description, h.assignee, h.dueOn, h.status],
          ...r.data.items.map((o) => [o.number, o.observedOn, h.obsKinds[o.kind as keyof typeof h.obsKinds], h.categories[o.category as keyof typeof h.categories], h.risks[o.risk as keyof typeof h.risks], o.description, o.assignee ? r.data!.names[o.assignee] ?? '' : '', o.dueOn, h.obsStatuses[o.status]])], `${code}-observations-${todayIso()}.csv`)}><Download className="size-3.5" />CSV</Button>
      </div>
      <Loaded r={r}>{(d) => d.items.length === 0 ? <p className="p-4 text-sm text-fg-2">{h.noObservations}</p> : (
        <div className="overflow-x-auto scroll-thin">
          <table className="w-full min-w-[860px] text-sm">
            <thead className="bg-surface-2 text-2xs text-fg-2"><tr className={TH}><th>{h.number}</th><th>{h.date}</th><th>{h.description}</th><th>{h.category}</th><th>{h.risk}</th><th>{h.assignee}</th><th>{h.dueOn}</th><th>{h.status}</th></tr></thead>
            <tbody className="divide-y divide-line">
              {d.items.map((o) => (
                <tr key={o.id} className="cursor-pointer hover:bg-surface-2/60 [&>td]:px-2 [&>td]:py-1.5" onClick={() => navigate(`/hse/obs/${o.id}`)}>
                  <td className="num whitespace-nowrap text-xs" dir="ltr">{o.number}</td>
                  <td className="num whitespace-nowrap text-xs">{fmt.date(o.observedOn)}</td>
                  <td className="text-xs"><span className="text-fg-2">{h.obsKinds[o.kind as keyof typeof h.obsKinds]}</span> · {o.description}{o.stopWork && <Badge className="ms-2" tone="danger">{h.stopWork}</Badge>}</td>
                  <td className="text-xs">{h.categories[o.category as keyof typeof h.categories]}</td>
                  <td>{o.kind === 'positive' ? <Badge tone="success">{h.obsKinds.positive}</Badge> : <Badge tone={RISK_TONE[o.risk]}>{h.risks[o.risk as keyof typeof h.risks]}</Badge>}</td>
                  <td className="text-xs">{o.assignee ? d.names[o.assignee] ?? '—' : '—'}</td>
                  <td className={cn('num whitespace-nowrap text-xs', o.overdue && 'font-medium text-danger')}>{o.dueOn ? fmt.date(o.dueOn) : '—'}</td>
                  <td><Badge tone={o.status === 'open' ? 'warning' : o.status === 'closed' ? 'success' : 'neutral'}>{h.obsStatuses[o.status]}</Badge></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}</Loaded>
    </Panel>
  );
}

function ObservationDialog({ projectId, onClose }: { projectId: string; onClose: () => void }) {
  const { t } = useT();
  const h = t.hse;
  const toast = useToast();
  const people = usePeopleList();
  const [kind, setKind] = useState<(typeof OBS_KINDS)[number]>('unsafe-condition');
  const [category, setCategory] = useState<(typeof OBS_CATEGORIES)[number]>('housekeeping');
  const [observedOn, setObservedOn] = useState(todayIso());
  const [location, setLocation] = useState('');
  const [description, setDescription] = useState('');
  const [risk, setRisk] = useState<(typeof RISKS)[number]>('medium');
  const [stopWork, setStopWork] = useState(false);
  const [assignee, setAssignee] = useState('');
  const [dueOn, setDueOn] = useState(shiftDays(todayIso(), 2));
  const [photos, setPhotos] = useState<string[]>([]);
  const [meta, setMeta] = useState<Record<string, FileMeta>>({});
  const positive = kind === 'positive';
  return (
    <FormDialog open onOpenChange={(v) => { if (!v) onClose(); }} title={h.newObservation} description={h.newObservationHelp} submitLabel={t.common.save} wide
      canSubmit={description.trim().length >= 3 && observedOn <= todayIso() && (positive || !dueOn || dueOn >= observedOn)}
      onSubmit={async () => {
        const x = await api<{ number: string }>('POST', `/hse/projects/${projectId}/observations`, { body: { kind, category, observedOn, location: location.trim() || null, description: description.trim(), risk: positive ? 'low' : risk, stopWork: !positive && stopWork, photos, assignee: !positive && assignee ? assignee : null, dueOn: !positive && dueOn ? dueOn : null } });
        invalidate('hse'); toast(fill(h.recorded, { n: x.number }));
      }}>
      <Segmented ariaLabel={h.obsKind} value={kind} onChange={setKind} options={OBS_KINDS.map((k) => ({ value: k, label: h.obsKinds[k] }))} />
      <div className="grid gap-3 sm:grid-cols-3">
        <SelectField label={h.category} value={category} onChange={(v) => setCategory(v as typeof category)} options={OBS_CATEGORIES.map((c) => ({ value: c, label: h.categories[c] }))} />
        <TextField label={h.date} type="date" dir="ltr" value={observedOn} onChange={setObservedOn} />
        <TextField label={h.location} value={location} onChange={setLocation} maxLength={200} optional />
      </div>
      <label className="flex flex-col gap-1 text-sm font-medium">{h.whatSeen}
        <textarea rows={3} maxLength={3000} value={description} onChange={(e) => setDescription(e.target.value)} autoFocus className="rounded-md border border-line-input bg-surface px-2 py-1.5 text-sm font-normal" /></label>
      {!positive && <>
        <div className="grid gap-3 sm:grid-cols-3">
          <SelectField label={h.risk} value={risk} onChange={(v) => setRisk(v as typeof risk)} options={RISKS.map((x) => ({ value: x, label: h.risks[x] }))} />
          <SelectField label={h.assignee} value={assignee} onChange={setAssignee} options={[{ value: '', label: '—' }, ...(people.data?.items ?? []).map((p) => ({ value: p.userId, label: p.displayName ?? p.userId.slice(0, 8) }))]} />
          <TextField label={h.dueOn} type="date" dir="ltr" value={dueOn} onChange={setDueOn} optional />
        </div>
        <label className="flex items-start gap-2 text-sm"><Checkbox checked={stopWork} onCheckedChange={(v) => setStopWork(v === true)} /><span>{h.stopWork}<span className="block text-xs text-fg-2">{h.stopWorkHelp}</span></span></label>
      </>}
      <div className="flex flex-col gap-1 text-sm font-medium">{h.photos}<FilesInput value={photos} onChange={setPhotos} meta={meta} onMeta={(m) => setMeta((x) => ({ ...x, [m.id]: m }))} max={6} /></div>
    </FormDialog>
  );
}

/* ---------------------------------------------------------------- actions */

function Actions({ projectId }: { projectId: string }) {
  const { t } = useT();
  const h = t.hse;
  const [mine, setMine] = useState(false);
  const r = useResource((signal) => api<{ items: HseAction[]; can: { manage: boolean }; controls: Record<string, boolean | string>; me: string; names: Record<string, string | null> }>('GET', `/hse/projects/${projectId}/actions${mine ? '?mine=1' : ''}`, { signal }), [projectId, mine], ['hse']);
  const [open, setOpen] = useState(true);
  return (
    <Panel flush>
      <div className="flex flex-wrap items-center gap-3 border-b border-line px-3 py-2">
        <label className="flex items-center gap-1.5 text-sm"><Checkbox checked={mine} onCheckedChange={(v) => setMine(v === true)} />{h.onlyMine}</label>
        <label className="flex items-center gap-1.5 text-sm"><Checkbox checked={open} onCheckedChange={(v) => setOpen(v === true)} />{h.onlyOpen}</label>
        <span className="text-xs text-fg-2">{h.actionsHelp}</span>
      </div>
      <Loaded r={r}>{(d) => {
        const rows = d.items.filter((a) => !open || a.status === 'open' || a.status === 'done');
        return rows.length === 0 ? <p className="p-4 text-sm text-fg-2">{h.noActions}</p> : <ActionTable rows={rows} manage={d.can.manage} me={d.me} names={d.names} withSource selfVerify={d.controls['hse.independent-verification'] === false} />;
      }}</Loaded>
    </Panel>
  );
}

/* selfVerify: the profile lets a safety officer verify his own action (Essentials, not at a high-risk place) */
export function ActionTable({ rows, manage, me, names, withSource, selfVerify }: { rows: HseAction[]; manage: boolean; me: string; names: Record<string, string | null>; withSource?: boolean; selfVerify?: boolean }) {
  const { t, fmt } = useT();
  const h = t.hse;
  const toast = useToast();
  const [dlg, setDlg] = useState<null | { a: HseAction; step: 'done' | 'verify' | 'reopen' | 'cancel' }>(null);
  return (
    <>
      <div className="overflow-x-auto scroll-thin">
        <table className="w-full min-w-[760px] text-sm">
          <thead className="bg-surface-2 text-2xs text-fg-2"><tr className={TH}>{withSource && <th>{h.source}</th>}<th>{h.actionTitle}</th><th>{h.owner}</th><th>{h.dueOn}</th><th>{h.status}</th><th /></tr></thead>
          <tbody className="divide-y divide-line">
            {rows.map((a) => {
              const last = a.history[a.history.length - 1];
              return (
                <tr key={a.id} className="align-top [&>td]:px-2 [&>td]:py-1.5">
                  {withSource && <td className="text-xs"><a className="num text-accent hover:underline" dir="ltr" href={`#/hse/${a.sourceType === 'incident' ? 'inc' : 'obs'}/${a.sourceId}`}>{a.sourceNumber ?? '—'}</a></td>}
                  <td className="text-xs"><p className="font-medium">{a.title}</p><p className="text-fg-2">{h.actionKinds[a.kind]}</p>{last?.note && <p className="text-2xs text-fg-2">{h.steps[last.step as keyof typeof h.steps]}: {last.note}</p>}</td>
                  <td className="text-xs">{names[a.owner] ?? '—'}</td>
                  <td className={cn('num whitespace-nowrap text-xs', a.overdue && 'font-medium text-danger')}>{fmt.date(a.dueOn)}{a.overdue && <p className="text-2xs">{h.overdue}</p>}</td>
                  <td><Badge tone={ACT_TONE[a.status]}>{h.actionStatuses[a.status]}</Badge></td>
                  <td className="whitespace-nowrap">
                    {a.status === 'open' && (a.owner === me || manage) && <Button size="sm" variant="secondary" onClick={() => setDlg({ a, step: 'done' })}>{h.markDone}</Button>}
                    {a.status === 'done' && manage && (a.owner !== me || selfVerify) && <Button size="sm" variant="secondary" onClick={() => setDlg({ a, step: 'verify' })}>{h.verify}</Button>}
                    {(a.status === 'done' || a.status === 'verified') && manage && <Button size="sm" variant="ghost" onClick={() => setDlg({ a, step: 'reopen' })}>{h.reopen}</Button>}
                    {(a.status === 'open' || a.status === 'done') && manage && <Button size="sm" variant="ghost" onClick={() => setDlg({ a, step: 'cancel' })}>{h.cancelAction}</Button>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {dlg && <StepDialog a={dlg.a} step={dlg.step} onClose={() => setDlg(null)} onDone={(m) => toast(m)} />}
    </>
  );
}

function StepDialog({ a, step, onClose, onDone }: { a: HseAction; step: 'done' | 'verify' | 'reopen' | 'cancel'; onClose: () => void; onDone: (m: string) => void }) {
  const { t } = useT();
  const h = t.hse;
  const [note, setNote] = useState('');
  const needs = step !== 'verify';
  return (
    <FormDialog open onOpenChange={(v) => { if (!v) onClose(); }} title={`${h.stepTitles[step]}: ${a.title}`} description={h.stepHelp[step]} submitLabel={h.stepTitles[step]} canSubmit={!needs || note.trim().length >= 3}
      onSubmit={async () => { await api('POST', `/hse/actions/${a.id}/step`, { body: { step, note: note.trim() || null } }); invalidate('hse'); onDone(t.common.saved); }}>
      <TextField label={h.stepNotes[step]} value={note} onChange={setNote} maxLength={1000} autoFocus optional={!needs} />
    </FormDialog>
  );
}

export function NewActionDialog({ path, onClose }: { path: string; onClose: () => void }) {
  const { t } = useT();
  const h = t.hse;
  const people = usePeopleList();
  const [title, setTitle] = useState('');
  const [kind, setKind] = useState<'corrective' | 'preventive'>('corrective');
  const [owner, setOwner] = useState('');
  const [dueOn, setDueOn] = useState(shiftDays(todayIso(), 7));
  return (
    <FormDialog open onOpenChange={(v) => { if (!v) onClose(); }} title={h.addAction} description={h.addActionHelp} submitLabel={t.common.save} canSubmit={title.trim().length >= 3 && !!owner && !!dueOn}
      onSubmit={async () => { await api('POST', path, { body: { title: title.trim(), kind, owner, dueOn } }); invalidate('hse'); }}>
      <TextField label={h.actionTitle} value={title} onChange={setTitle} maxLength={300} autoFocus />
      <div className="grid gap-3 sm:grid-cols-3">
        <SelectField label={h.actionKind} value={kind} onChange={(v) => setKind(v as typeof kind)} options={[{ value: 'corrective', label: h.actionKinds.corrective }, { value: 'preventive', label: h.actionKinds.preventive }]} />
        <SelectField label={h.owner} value={owner} onChange={setOwner} options={[{ value: '', label: '—' }, ...(people.data?.items ?? []).map((p) => ({ value: p.userId, label: p.displayName ?? p.userId.slice(0, 8) }))]} />
        <TextField label={h.dueOn} type="date" dir="ltr" value={dueOn} onChange={setDueOn} />
      </div>
    </FormDialog>
  );
}
