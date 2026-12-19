/* Site and daily reports in a project (6.3; docs/modules/site.md). Three views: the day (every report unit with its
   reports of the day, the totals of the project's day, new report, copy from the previous one; legacy drMy, drDay),
   the reports (archive with filters; drList) and the settings for the site manager (report units with their reporters
   and approvers, the list of works with its schedule activity; drAclBody, drCwView). */
import { ClientReportsLink } from './client-reports';
import { useMemo, useState, type ReactNode } from 'react';
import { AlertTriangle, BarChart3, CalendarDays, CheckCircle2, ChevronLeft, ChevronRight, Copy, HardHat, OctagonPause, Package, Plus, Printer, Search, Settings2, Users, Wrench } from 'lucide-react';
import { DEFAULT_SECTIONS, SITE_SECTIONS, type SiteSection } from '@pax/domain';
import { Badge, Button, Checkbox, cn, EmptyState, KpiTile, Panel, Segmented, type Tone } from '@pax/ui';
import { api } from '@/lib/api';
import { invalidate, useResource } from '@/lib/data';
import { fill, useT } from '@/lib/i18n';
import { navigate, useRoute } from '@/lib/router';
import { RowLink } from '@/lib/row-link';
import { Alert, errorText, Field, FormDialog, SelectField, TextField, useToast } from '@/lib/ui';
import { Loaded } from '../common';
import { usePeopleList } from '../forms/fields';
import { Balance, Dashboard, Discrepancies, MaterialsPanel, Stoppages, WorkMaterialsDialog, type Material } from './extras';
import { MeasurementPanel } from './measure';

export type ReportStatus = 'draft' | 'submitted' | 'approved' | 'returned' | 'cancelled';
export const REPORT_TONE: Record<ReportStatus, Tone> = { draft: 'neutral', submitted: 'info', approved: 'success', returned: 'warning', cancelled: 'neutral' };
export interface SiteUnit { id: string; key: string; name: string; phase: 'O' | 'G' | 'E' | 'P' | 'C'; discipline: string | null; active: boolean; sections: string[]; reporters: string[]; approvers: string[] }
export interface WorkItem { id: string; number: string; title: string; unit: string; quantity: number | null; activityId: string | null; weight: number; unitId: string | null; active: boolean; materials?: { materialId: string; factor: number }[] }
export interface SiteOverview {
  project: { id: string; code: string; name: string }; units: SiteUnit[]; items: WorkItem[]; materials: Material[]; remaining: Record<string, number>;
  mine: { report: string[]; approve: string[] }; can: { manage: boolean; view: boolean; create: boolean }; schedule: boolean; lock: string | null; names: Record<string, string | null>;
}
export interface ReportSummary {
  id: string; projectId: string; unitId: string; unitKey: string; unitName: string; date: string; seq: number; number: string | null; status: ReportStatus; revision: number; author: string;
  people: number; manHours: number; stoppageHours: number; submittedAt: string | null; approvedAt: string | null; returnReason: string | null; version: number;
}
export interface Activity { id: string; code: string; name: string; start: string | null; finish: string | null; progress: number; ready?: boolean; blockedBy?: string[] }

export const todayIso = () => { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };
const shift = (d: string, n: number) => new Date(Date.parse(`${d}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

export function useSite(projectId: string) { return useResource((signal) => api<SiteOverview>('GET', `/site/projects/${projectId}`, { signal }), [projectId], ['site']); }
export function useActivities(projectId: string, on: boolean) {
  return useResource((signal) => (on ? api<{ items: Activity[] }>('GET', `/site/projects/${projectId}/activities`, { signal }) : Promise.resolve({ items: [] as Activity[] })), [projectId, on]);
}

export function SitePage({ projectId }: { projectId: string }) {
  const { t, fmt } = useT();
  const route = useRoute();
  const o = useSite(projectId);
  const view = route.query.get('view') ?? 'day';
  const go = (v: string) => navigate(`/p/${projectId}`, { tab: 'daily', view: v }, { replace: true });
  const opt = (value: string, icon: ReactNode, label: string) => ({ value, label: <span className="inline-flex items-center gap-1.5">{icon}{label}</span> });
  return (
    <Loaded r={o}>{(d) => {
      /* who reads what: reports, balance, discrepancies and dashboard with the right to see the project's reports or as an approver;
         the stoppage log also for the writers, who record stoppages */
      const reads = d.can.view || d.can.manage || d.mine.approve.length > 0;
      const views = [
        opt('day', <CalendarDays className="size-3.5" />, t.site.views.day), opt('list', <Search className="size-3.5" />, t.site.views.list),
        ...(reads || d.can.create ? [opt('stoppages', <OctagonPause className="size-3.5" />, t.site.views.stoppages)] : []),
        ...(reads ? [opt('materials', <Package className="size-3.5" />, t.site.views.materials), opt('discrepancies', <AlertTriangle className="size-3.5" />, t.site.views.discrepancies), opt('dashboard', <BarChart3 className="size-3.5" />, t.site.views.dashboard)] : []),
        ...(d.can.manage ? [opt('settings', <Settings2 className="size-3.5" />, t.site.views.settings)] : []),
      ];
      const v = views.some((x) => x.value === view) ? view : 'day';
      return (
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center gap-2">
          <div className="max-w-full overflow-x-auto scroll-thin"><Segmented ariaLabel={t.site.tab} value={v} onChange={go} options={views} /></div>
          {d.lock && <span className="text-xs text-fg-2">{fill(t.site.lockedUntil, { d: fmt.date(d.lock) })}</span>}
        </div>
        {d.units.length === 0 && v !== 'settings' ? (
          <Panel><div className="flex flex-col items-center gap-2 py-10 text-center"><HardHat className="size-9 text-fg-3" /><p className="max-w-md text-sm text-fg-2">{d.can.manage ? t.site.noUnitsManager : t.site.noUnits}</p>
            {d.can.manage && <Button variant="primary" onClick={() => go('settings')}><Settings2 className="size-4" />{t.site.views.settings}</Button>}</div></Panel>
        ) : v === 'list' ? <ReportList projectId={projectId} o={d} /> : v === 'settings' ? <Settings projectId={projectId} o={d} />
          : v === 'materials' ? <Balance projectId={projectId} o={d} /> : v === 'stoppages' ? <Stoppages projectId={projectId} o={d} />
          : v === 'discrepancies' ? <Discrepancies projectId={projectId} o={d} /> : v === 'dashboard' ? <Dashboard projectId={projectId} /> : <Day projectId={projectId} o={d} />}
      </div>
      );
    }}</Loaded>
  );
}

/* ---------------------------------------------------------------- the day */

/* S-3b: the site diary, timed entries of the day, closed when the day is approved (a contemporaneous record) */
interface DiaryEntry { id: string; at: string; kind: string; text: string; party: string | null; reference: string | null; author: string | null; mine: boolean; recordedAt: string }
const DIARY_KINDS = ['instruction', 'oral-instruction', 'visitor', 'inspection', 'weather-loss', 'handover', 'event'] as const;
function DiaryPanel({ projectId, date }: { projectId: string; date: string }) {
  const { t, fmt } = useT();
  const toast = useToast();
  const r = useResource((signal) => api<{ open: boolean; can: { write: boolean }; items: DiaryEntry[] }>('GET', `/site/projects/${projectId}/days/${date}/diary`, { signal }), [projectId, date], ['site']);
  const now = () => new Date().toTimeString().slice(0, 5);
  const [time, setTime] = useState(now()); const [kind, setKind] = useState<string>('event'); const [text, setText] = useState(''); const [party, setParty] = useState('');
  const add = async () => {
    const off = -new Date().getTimezoneOffset(); const sign = off >= 0 ? '+' : '-'; const hh = String(Math.floor(Math.abs(off) / 60)).padStart(2, '0'); const mm = String(Math.abs(off) % 60).padStart(2, '0');
    try { await api('POST', `/site/projects/${projectId}/days/${date}/diary`, { body: { at: `${date}T${time}:00${sign}${hh}:${mm}`, kind, text: text.trim(), party: party.trim() || null } }); setText(''); setParty(''); invalidate('site'); toast(t.site.diary.added); }
    catch (e) { const m = errorText(t, e); if (m) toast(m, 'danger'); }
  };
  const remove = async (id: string) => { try { await api('DELETE', `/site/projects/${projectId}/diary/${id}`); invalidate('site'); } catch (e) { const m = errorText(t, e); if (m) toast(m, 'danger'); } };
  return (
    <Panel title={t.site.diary.title} data-diary>
      <Loaded r={r}>{(d) => (
        <div className="flex flex-col gap-3">
          {d.items.length === 0 ? <p className="text-sm text-fg-2">{t.site.diary.none}</p> : (
            <ol className="flex flex-col gap-2" data-diary-list>{d.items.map((x) => (
              <li key={x.id} className="flex flex-wrap items-baseline gap-2 border-s-2 border-line ps-3 text-sm" data-diary-entry={x.kind}>
                <span className="num font-medium" dir="ltr">{x.at ? fmt.dateTime(x.at).split(' ').pop() : '—'}</span>
                <Badge tone={x.kind === 'oral-instruction' || x.kind === 'instruction' ? 'warning' : 'neutral'}>{(t.site.diary.kinds as Record<string, string>)[x.kind] ?? x.kind}</Badge>
                <span className="min-w-0 flex-1">{x.text}{x.party && <span className="text-fg-2"> · {x.party}</span>}</span>
                <span className="text-2xs text-fg-3">{x.author ?? '—'}</span>
                {x.mine && d.can.write && <button type="button" className="text-2xs text-danger hover:underline" onClick={() => void remove(x.id)} data-diary-remove>{t.site.diary.remove}</button>}
              </li>))}</ol>)}
          {d.can.write ? (
            <div className="grid gap-2 sm:grid-cols-[6rem_12rem_1fr_10rem_auto] sm:items-end" data-diary-form>
              <label className="grid gap-1 text-xs text-fg-2">{t.site.diary.time}<input type="time" dir="ltr" value={time} onChange={(e) => setTime(e.target.value)} className="h-11 sm:h-8 rounded-lg border border-line-input bg-surface px-2 text-sm" aria-label={t.site.diary.time} /></label>
              <label className="grid gap-1 text-xs text-fg-2">{t.site.diary.kind}<select value={kind} onChange={(e) => setKind(e.target.value)} className="h-11 sm:h-8 rounded-lg border border-line-input bg-surface px-2 text-sm" aria-label={t.site.diary.kind}>{DIARY_KINDS.map((k) => <option key={k} value={k}>{(t.site.diary.kinds as Record<string, string>)[k]}</option>)}</select></label>
              <label className="grid gap-1 text-xs text-fg-2">{t.site.diary.text}<input value={text} onChange={(e) => setText(e.target.value)} maxLength={4000} className="h-11 sm:h-8 rounded-lg border border-line-input bg-surface px-2 text-sm" aria-label={t.site.diary.text} /></label>
              <label className="grid gap-1 text-xs text-fg-2">{t.site.diary.party}<input value={party} onChange={(e) => setParty(e.target.value)} maxLength={200} className="h-11 sm:h-8 rounded-lg border border-line-input bg-surface px-2 text-sm" aria-label={t.site.diary.party} /></label>
              <Button size="sm" disabled={!text.trim() || !time} onClick={() => void add()} data-diary-add>{t.site.diary.add}</Button>
            </div>
          ) : !d.open && <p className="text-xs text-fg-2" data-diary-closed>{t.site.diary.closed}</p>}
        </div>
      )}</Loaded>
    </Panel>
  );
}

/* S-3b (ADR-091): the site day, approved by the site manager once every contribution is decided; then progress, attendance
   and machine hours go on from the day. Reopened only by whoever keeps the site settings, with a reason. */
function DayBar({ projectId, date, day, missing, names }: { projectId: string; date: string; day: DayState; missing: number; names: Record<string, string | null> }) {
  const { t, fmt } = useT();
  const toast = useToast();
  const [note, setNote] = useState('');
  const [reason, setReason] = useState('');
  const [open, setOpen] = useState<null | 'approve' | 'reopen'>(null);
  const [reminded, setReminded] = useState(false);
  const approved = day.state === 'approved';
  const remind = async () => {
    try { const x = await api<{ units: number; people: number }>('POST', `/site/projects/${projectId}/days/${date}/remind`, { body: {} }); setReminded(true); toast(fill(t.site.day.remindedToast, { n: fmt.num(x.people) })); }
    catch (e) { const m = errorText(t, e); if (m) toast(m, 'danger'); }
  };
  return (
    <div className={cn('flex flex-wrap items-center gap-3 rounded-xl border px-4 py-3', approved ? 'border-success/40 bg-success/5' : 'border-line bg-surface')} data-day-bar data-day-state={day.state}>
      <span className="text-sm font-medium">{approved ? fill(t.site.day.approvedBy, { n: (day.approvedBy && names[day.approvedBy]) || '—', d: day.approvedAt ? fmt.dateTime(day.approvedAt) : '' }) : t.site.day.open}</span>
      {!approved && day.why && <span className="text-xs text-fg-2" data-day-why={day.why}>{(t.site.day.why as Record<string, string>)[day.why] ?? day.why}</span>}
      {day.note && <span className="text-xs text-fg-2">{day.note}</span>}
      <span className="ms-auto flex gap-2">
        {!approved && missing > 0 && (day.can.approve || day.why === 'pending' || day.why === 'nothing-approved') && <Button size="sm" variant="secondary" disabled={reminded} onClick={() => void remind()} data-remind>{t.site.day.remind}</Button>}
        {day.can.approve && <Button size="sm" variant="primary" onClick={() => setOpen('approve')} data-approve-day><CheckCircle2 className="size-4" />{t.site.day.approve}</Button>}
        {day.can.unapprove && <Button size="sm" variant="ghost" onClick={() => setOpen('reopen')} data-reopen-day>{t.site.day.reopen}</Button>}
      </span>
      {open === 'approve' && <FormDialog open onOpenChange={(v) => { if (!v) setOpen(null); }} title={t.site.day.approve} description={t.site.day.approveHelp} submitLabel={t.site.day.approve} canSubmit={missing === 0 || note.trim().length >= 3}
        onSubmit={async () => { try { await api('POST', `/site/projects/${projectId}/days/${date}/approve`, { body: { note: note.trim() || null, expectedVersion: day.version } }); invalidate('site'); toast(t.site.day.approvedToast); setOpen(null); } catch (e) { const m = errorText(t, e); if (m) toast(m, 'danger'); } }}>
        {missing > 0 && <p className="text-sm text-warning" data-day-missing>{fill(t.site.day.missingN, { n: fmt.num(missing) })}</p>}
        <TextField label={missing > 0 ? t.site.day.noteRequired : t.site.day.note} value={note} onChange={setNote} maxLength={2000} />
      </FormDialog>}
      {open === 'reopen' && <FormDialog open onOpenChange={(v) => { if (!v) setOpen(null); }} title={t.site.day.reopen} submitLabel={t.site.day.reopen} canSubmit={reason.trim().length >= 5}
        onSubmit={async () => { try { await api('POST', `/site/projects/${projectId}/days/${date}/reopen`, { body: { reason: reason.trim() } }); invalidate('site'); toast(t.site.day.reopenedToast); setOpen(null); } catch (e) { const m = errorText(t, e); if (m) toast(m, 'danger'); } }}>
        <TextField label={t.site.reason} value={reason} onChange={setReason} maxLength={1000} />
      </FormDialog>}
    </div>
  );
}

interface DayState { mode: 'unit' | 'day'; state: string; approvedBy: string | null; approvedAt: string | null; note: string | null; version: number; pending: number; approvedContributions: number; can: { approve: boolean; unapprove: boolean }; why: string | null }
interface DayView {
  day?: DayState; date: string; units: (SiteUnit & { reports: ReportSummary[] })[];
  totals: { units: number; approved: number; waiting: number; missing: number; people: number; manHours: number; stoppageHours: number; equipment: number; incidents: number; nearMiss: number; weather: string | null };
  names: Record<string, string | null>;
}

function Day({ projectId, o }: { projectId: string; o: SiteOverview }) {
  const { t, fmt } = useT();
  const toast = useToast();
  const route = useRoute();
  const date = route.query.get('date') ?? todayIso();
  const setDate = (d: string) => navigate(`/p/${projectId}`, { tab: 'daily', view: 'day', date: d }, { replace: true });
  const r = useResource((signal) => api<DayView>('GET', `/site/projects/${projectId}/days/${date}`, { signal }), [projectId, date], ['site']);
  const [busy, setBusy] = useState<string | null>(null);
  const create = async (unitId: string, copyPrevious: boolean) => {
    setBusy(unitId);
    try { const x = await api<{ id: string }>('POST', `/site/projects/${projectId}/reports`, { body: { unitId, date, copyPrevious } }); invalidate('site'); navigate(`/dr/${x.id}`); }
    catch (e) { const m = errorText(t, e); if (m) toast(m, 'danger'); } finally { setBusy(null); }
  };
  const future = date > todayIso();
  const locked = !!o.lock && date <= o.lock;
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <Button size="icon-sm" variant="secondary" aria-label={t.site.prevDay} onClick={() => setDate(shift(date, -1))}><ChevronRight className="size-4 ltr:rotate-180" /></Button>
        <input type="date" dir="ltr" value={date} max={todayIso()} onChange={(e) => e.target.value && setDate(e.target.value)} className="h-8 rounded-lg border border-line-input bg-surface px-2 text-sm" aria-label={t.site.date} />
        <Button size="icon-sm" variant="secondary" aria-label={t.site.nextDay} disabled={date >= todayIso()} onClick={() => setDate(shift(date, 1))}><ChevronLeft className="size-4 ltr:rotate-180" /></Button>
        <Button size="sm" variant="ghost" onClick={() => setDate(todayIso())}>{t.site.today}</Button>
        <span className="text-sm font-medium">{fmt.date(date)}</span>
        <span className="ms-auto flex gap-2"><ClientReportsLink projectId={projectId} /><Button size="sm" variant="secondary" onClick={() => navigate(`/dr-day/${projectId}/${date}`)}><Printer className="size-4" />{t.site.dayPrint}</Button></span>
      </div>
      {locked && <Alert tone="info">{fill(t.site.lockedUntil, { d: fmt.date(o.lock!) })}</Alert>}
      <Loaded r={r}>{(d) => (
        <>
          {d.day && d.day.mode === 'day' && <DayBar projectId={projectId} date={date} day={d.day} missing={d.totals.missing} names={d.names} />}
          <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
            <KpiTile label={t.site.kpi.reports} value={`${fmt.num(d.totals.approved + d.totals.waiting)}/${fmt.num(d.totals.units)}`} sub={fill(t.site.kpi.missing, { n: fmt.num(d.totals.missing) })} tone={d.totals.missing ? 'warning' : undefined} />
            <KpiTile label={t.site.kpi.people} value={fmt.num(d.totals.people)} sub={fill(t.site.kpi.manHours, { n: fmt.num(d.totals.manHours) })} />
            <KpiTile label={t.site.kpi.equipment} value={fmt.num(d.totals.equipment)} />
            <KpiTile label={t.site.kpi.stoppage} value={fmt.num(d.totals.stoppageHours)} tone={d.totals.stoppageHours ? 'warning' : undefined} />
            <KpiTile label={t.site.kpi.safety} value={fmt.num(d.totals.incidents)} tone={d.totals.incidents ? 'danger' : undefined} sub={fill(t.site.kpi.nearMiss, { n: fmt.num(d.totals.nearMiss) })} />
          </div>
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {d.units.map((u) => {
              const mayReport = o.mine.report.includes(u.id) && !future && !locked;
              return (
                <div key={u.id} className="flex flex-col gap-2 rounded-xl border border-line bg-surface p-3">
                  <div className="flex items-start gap-2">
                    <div className="min-w-0 flex-1"><p className="font-medium">{u.name}</p><p className="text-2xs text-fg-2" dir="ltr">{u.key}</p></div>
                    {u.reports.length === 0 ? <Badge tone="neutral">{t.site.notYet}</Badge> : null}
                  </div>
                  <p className="text-2xs text-fg-2">{t.site.reporters}: {u.reporters.map((x) => d.names[x] ?? '—').join('، ') || '—'}</p>
                  {u.reports.length > 0 && (
                    <ul className="flex flex-col divide-y divide-line rounded-md border border-line">
                      {u.reports.map((x) => (
                        <li key={x.id}><a href={`#/dr/${x.id}`} className="flex items-center gap-2 px-2 py-1.5 text-sm hover:bg-surface-2">
                          <span className="num text-xs" dir="ltr">{x.number ?? `#${x.seq}`}</span>
                          <span className="flex-1 truncate text-xs text-fg-2">{d.names[x.author] ?? '—'}{fmt.sep}{fill(t.site.peopleN, { n: fmt.num(x.people) })}</span>
                          <Badge tone={REPORT_TONE[x.status]}>{t.site.statuses[x.status]}</Badge>
                        </a></li>
                      ))}
                    </ul>
                  )}
                  {mayReport && (
                    <div className="mt-auto flex flex-wrap gap-1.5 pt-1">
                      <Button size="sm" variant={u.reports.length ? 'secondary' : 'primary'} disabled={busy === u.id} onClick={() => void create(u.id, false)}><Plus className="size-3.5" />{u.reports.length ? t.site.anotherReport : t.site.newReport}</Button>
                      <Button size="sm" variant="ghost" disabled={busy === u.id} onClick={() => void create(u.id, true)}><Copy className="size-3.5" />{t.site.copyPrevious}</Button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
          <DiaryPanel projectId={projectId} date={date} />
        </>
      )}</Loaded>
    </div>
  );
}

/* ---------------------------------------------------------------- the reports */

function ReportList({ projectId, o }: { projectId: string; o: SiteOverview }) {
  const { t, fmt } = useT();
  const [unit, setUnit] = useState('');
  const [status, setStatus] = useState<'' | ReportStatus>('');
  const [mine, setMine] = useState(false);
  const qs = new URLSearchParams({ ...(unit ? { unitId: unit } : {}), ...(status ? { status } : {}), ...(mine ? { mine: '1' } : {}) }).toString();
  const r = useResource((signal) => api<{ items: ReportSummary[]; names: Record<string, string | null> }>('GET', `/site/projects/${projectId}/reports${qs ? `?${qs}` : ''}`, { signal }), [projectId, qs], ['site']);
  return (
    <Panel flush>
      <div className="flex flex-wrap items-center gap-2 border-b border-line px-3 py-2">
        <select value={unit} onChange={(e) => setUnit(e.target.value)} aria-label={t.site.unit} className="h-8 rounded-lg border border-line-input bg-surface px-2 text-sm">
          <option value="">{t.site.allUnits}</option>{o.units.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
        </select>
        <select value={status} onChange={(e) => setStatus(e.target.value as typeof status)} aria-label={t.site.status} className="h-8 rounded-lg border border-line-input bg-surface px-2 text-sm">
          <option value="">{t.site.allStatuses}</option>{(Object.keys(t.site.statuses) as ReportStatus[]).map((s) => <option key={s} value={s}>{t.site.statuses[s]}</option>)}
        </select>
        <label className="flex items-center gap-1.5 text-sm"><Checkbox checked={mine} onCheckedChange={(v) => setMine(v === true)} />{t.site.onlyMine}</label>
      </div>
      <Loaded r={r}>{(d) => d.items.length === 0 ? <EmptyState title={t.site.noReports} /> : (
        <div className="overflow-x-auto scroll-thin">
          <table className="w-full min-w-[760px] text-sm">
            <thead className="bg-surface-2 text-2xs text-fg-2"><tr className="[&>th]:px-3 [&>th]:py-2 [&>th]:text-start [&>th]:font-medium">
              <th>{t.site.date}</th><th>{t.site.number}</th><th>{t.site.unit}</th><th>{t.site.author}</th><th>{t.site.kpi.people}</th><th>{t.site.kpi.stoppage}</th><th>{t.site.status}</th>
            </tr></thead>
            <tbody className="divide-y divide-line">
              {d.items.map((x) => (
                <tr key={x.id} className="cursor-pointer hover:bg-surface-2/60 [&>td]:px-3 [&>td]:py-1.5" onClick={() => navigate(`/dr/${x.id}`)}>
                  <td className="num whitespace-nowrap text-xs">{fmt.date(x.date)}</td>
                  <td className="num text-xs" dir="ltr"><RowLink to={`/dr/${x.id}`}>{x.number ?? '—'}</RowLink></td>
                  <td className="text-xs">{x.unitName}</td>
                  <td className="text-xs">{d.names[x.author] ?? '—'}</td>
                  <td className="num text-xs">{fmt.num(x.people)}{fmt.sep}{fmt.num(x.manHours)}</td>
                  <td className="num text-xs">{x.stoppageHours ? fmt.num(x.stoppageHours) : '—'}</td>
                  <td><Badge tone={REPORT_TONE[x.status]}>{t.site.statuses[x.status]}</Badge></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}</Loaded>
    </Panel>
  );
}

/* ---------------------------------------------------------------- settings (site manager) */

const PHASES = ['C', 'E', 'P', 'G', 'O'] as const;

function Settings({ projectId, o }: { projectId: string; o: SiteOverview }) {
  const { t } = useT();
  const [unit, setUnit] = useState<SiteUnit | 'new' | null>(null);
  const [members, setMembers] = useState<SiteUnit | null>(null);
  return (
    <div className="flex flex-col gap-4">
      <Panel title={t.site.units} icon={<Users className="size-4" />} actions={<Button size="sm" variant="primary" onClick={() => setUnit('new')}><Plus className="size-3.5" />{t.site.addUnit}</Button>} flush>
        {o.units.length === 0 ? <p className="p-4 text-sm text-fg-2">{t.site.unitsHelp}</p> : (
          <ul className="divide-y divide-line">
            {o.units.map((u) => (
              <li key={u.id} className="flex flex-wrap items-center gap-3 px-3 py-2">
                <span className="num w-16 text-xs font-semibold" dir="ltr">{u.key}</span>
                <span className="min-w-[140px] flex-1 text-sm">{u.name}{!u.active && <Badge className="ms-2" tone="neutral">{t.site.inactive}</Badge>}</span>
                <span className="text-xs text-fg-2">{t.site.reporters}: {u.reporters.map((x) => o.names[x] ?? '—').join('، ') || '—'}</span>
                <span className="text-xs text-fg-2">{t.site.approvers}: {u.approvers.map((x) => o.names[x] ?? '—').join('، ') || <span className="text-warning">{t.site.noApprover}</span>}</span>
                <Button size="sm" variant="ghost" onClick={() => setMembers(u)}><Users className="size-3.5" />{t.site.people}</Button>
                <Button size="sm" variant="ghost" onClick={() => setUnit(u)}>{t.common.edit}</Button>
              </li>
            ))}
          </ul>
        )}
      </Panel>
      <MaterialsPanel key={JSON.stringify(o.materials)} projectId={projectId} o={o} />
      <WorkItems key={JSON.stringify(o.items)} projectId={projectId} o={o} />
      <MeasurementPanel projectId={projectId} o={o} />
      {unit && <UnitDialog projectId={projectId} unit={unit === 'new' ? null : unit} onClose={() => setUnit(null)} />}
      {members && <MembersDialog projectId={projectId} unit={members} onClose={() => setMembers(null)} />}
    </div>
  );
}

function UnitDialog({ projectId, unit, onClose }: { projectId: string; unit: SiteUnit | null; onClose: () => void }) {
  const { t } = useT();
  const [phase, setPhase] = useState<SiteUnit['phase']>(unit?.phase ?? 'C');
  const [disc, setDisc] = useState(unit ? unit.key.split('.')[1] ?? '' : '');
  const [name, setName] = useState(unit?.name ?? '');
  const [active, setActive] = useState(unit?.active ?? true);
  const [sections, setSections] = useState<SiteSection[]>((unit?.sections as SiteSection[] | undefined) ?? DEFAULT_SECTIONS.C);
  const [touched, setTouched] = useState(!!unit);
  const pickPhase = (p: SiteUnit['phase']) => { setPhase(p); if (!touched) setSections(DEFAULT_SECTIONS[p]); };
  const key = `${phase}.${disc.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8)}`;
  return (
    <FormDialog open onOpenChange={(v) => { if (!v) onClose(); }} title={unit ? t.site.editUnit : t.site.addUnit} description={t.site.unitHelp} submitLabel={t.common.save} canSubmit={!!name.trim() && /^[OGEPC]\.[A-Z0-9]{1,8}$/.test(key) && sections.length > 0}
      onSubmit={async () => { await api('PUT', `/site/projects/${projectId}/units`, { body: { key, name: name.trim(), phase, discipline: disc || null, active, sections: SITE_SECTIONS.filter((x) => sections.includes(x)) } }); invalidate('site'); }}>
      <SelectField label={t.site.phase} value={phase} onChange={(v) => pickPhase(v as SiteUnit['phase'])} options={PHASES.map((p) => ({ value: p, label: t.site.phases[p] }))} />
      <TextField label={t.site.discipline} value={disc} onChange={setDisc} dir="ltr" maxLength={8} hint={fill(t.site.keyHint, { k: key })} />
      <TextField label={t.site.unitName} value={name} onChange={setName} maxLength={120} />
      <fieldset className="flex flex-col gap-1.5">
        <legend className="mb-1 flex w-full items-center gap-2 text-sm font-medium">{t.site.x.sections}
          <Button size="sm" variant="ghost" className="ms-auto" onClick={() => { setSections(DEFAULT_SECTIONS[phase]); setTouched(true); }}>{t.site.x.defaults}</Button></legend>
        <p className="text-xs text-fg-2">{t.site.x.sectionsHelp}</p>
        <div className="grid grid-cols-2 gap-1">
          {SITE_SECTIONS.map((x) => <label key={x} className="flex items-center gap-2 text-sm"><Checkbox checked={sections.includes(x)} onCheckedChange={(on) => { setTouched(true); setSections((s) => (on === true ? [...s, x] : s.filter((y) => y !== x))); }} />{t.site.sec[x]}</label>)}
        </div>
      </fieldset>
      {unit && <label className="flex items-center gap-2 text-sm"><Checkbox checked={active} onCheckedChange={(v) => setActive(v === true)} />{t.site.active}</label>}
    </FormDialog>
  );
}

function MembersDialog({ projectId, unit, onClose }: { projectId: string; unit: SiteUnit; onClose: () => void }) {
  const { t } = useT();
  const people = usePeopleList();
  const [rep, setRep] = useState<string[]>(unit.reporters);
  const [apr, setApr] = useState<string[]>(unit.approvers);
  const list = [...(people.data?.items ?? [])].sort((a, b) => (a.displayName ?? '').localeCompare(b.displayName ?? ''));
  const toggle = (arr: string[], set: (x: string[]) => void, id: string, on: boolean) => set(on ? [...arr, id] : arr.filter((x) => x !== id));
  return (
    <FormDialog open onOpenChange={(v) => { if (!v) onClose(); }} title={fill(t.site.peopleOf, { u: unit.name })} description={t.site.peopleHelp} submitLabel={t.common.save} wide
      onSubmit={async () => { await api('PUT', `/site/projects/${projectId}/units/${unit.id}/members`, { body: { members: [...rep.map((userId) => ({ userId, role: 'reporter' })), ...apr.map((userId) => ({ userId, role: 'approver' }))] } }); invalidate('site'); }}>
      <div className="max-h-[50vh] overflow-y-auto rounded-md border border-line">
        <table className="w-full text-sm">
          <thead className="sticky top-0 bg-surface-2 text-2xs text-fg-2"><tr className="[&>th]:px-3 [&>th]:py-1.5 [&>th]:text-start"><th>{t.site.person}</th><th className="w-24">{t.site.reporter}</th><th className="w-24">{t.site.approver}</th></tr></thead>
          <tbody className="divide-y divide-line">
            {list.map((p) => (
              <tr key={p.userId} className="[&>td]:px-3 [&>td]:py-1">
                <td>{p.displayName ?? p.userId.slice(0, 8)}</td>
                <td><Checkbox checked={rep.includes(p.userId)} onCheckedChange={(v) => toggle(rep, setRep, p.userId, v === true)} aria-label={t.site.reporter} /></td>
                <td><Checkbox checked={apr.includes(p.userId)} onCheckedChange={(v) => toggle(apr, setApr, p.userId, v === true)} aria-label={t.site.approver} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-fg-2">{t.site.selfNote}</p>
    </FormDialog>
  );
}

/* the list of works (legacy CW): number, title, unit, total (empty = lump), schedule activity, weight, report unit */
function WorkItems({ projectId, o }: { projectId: string; o: SiteOverview }) {
  const { t, fmt } = useT();
  const toast = useToast();
  const acts = useActivities(projectId, o.schedule);
  const [rows, setRows] = useState<WorkItem[]>(o.items);
  const [busy, setBusy] = useState(false);
  const [mats, setMats] = useState<number | null>(null);
  const dirty = JSON.stringify(rows) !== JSON.stringify(o.items);
  const set = (i: number, p: Partial<WorkItem>) => setRows((r) => r.map((x, j) => (j === i ? { ...x, ...p } : x)));
  const add = () => setRows((r) => [...r, { id: crypto.randomUUID(), number: `CW-${String(r.length + 1).padStart(2, '0')}`, title: '', unit: '', quantity: null, activityId: null, weight: 1, unitId: o.units[0]?.id ?? null, active: true }]);
  const save = async () => {
    setBusy(true);
    try { await api('PUT', `/site/projects/${projectId}/items`, { body: { items: rows.map((r) => ({ ...r, title: r.title.trim(), unit: r.unit.trim() })) } }); invalidate('site'); toast(t.common.saved); }
    catch (e) { const m = errorText(t, e); if (m) toast(m, 'danger'); } finally { setBusy(false); }
  };
  const inp = 'h-7 w-full rounded border border-line-input bg-surface px-1.5 text-xs';
  const valid = rows.every((r) => r.number.trim() && r.title.trim() && r.unit.trim());
  return (
    <Panel title={t.site.works} icon={<Wrench className="size-4" />} flush actions={<div className="flex gap-2">
      <Button size="sm" variant="ghost" onClick={add}><Plus className="size-3.5" />{t.site.addWork}</Button>
      <Button size="sm" variant="primary" disabled={!dirty || !valid || busy} onClick={() => void save()}>{busy ? t.common.saving : t.common.save}</Button>
    </div>}>
      <p className="border-b border-line px-3 py-2 text-xs text-fg-2">{t.site.worksHelp}</p>
      {rows.length === 0 ? <EmptyState title={t.site.noWorks} /> : (
        <div className="overflow-x-auto scroll-thin">
          <table className="w-full min-w-[980px] text-sm">
            <thead className="bg-surface-2 text-2xs text-fg-2"><tr className="[&>th]:px-2 [&>th]:py-1.5 [&>th]:text-start [&>th]:font-medium">
              <th className="w-24">{t.site.number}</th><th>{t.site.workTitle}</th><th className="w-20">{t.site.measure}</th><th className="w-28">{t.site.total}</th>
              <th className="w-56">{t.site.activity}</th><th className="w-16">{t.site.weight}</th><th className="w-40">{t.site.unit}</th><th className="w-24">{t.site.left}</th><th className="w-24">{t.site.x.materialsCol}</th><th className="w-14">{t.site.active}</th>
            </tr></thead>
            <tbody className="divide-y divide-line">
              {rows.map((r, i) => (
                <tr key={r.id} className={cn('[&>td]:px-2 [&>td]:py-1', !r.active && 'opacity-60')}>
                  <td><input className={inp} dir="ltr" value={r.number} maxLength={40} onChange={(e) => set(i, { number: e.target.value })} /></td>
                  <td><input className={inp} value={r.title} maxLength={300} onChange={(e) => set(i, { title: e.target.value })} /></td>
                  <td><input className={inp} value={r.unit} maxLength={20} onChange={(e) => set(i, { unit: e.target.value })} /></td>
                  <td><input className={cn(inp, 'num')} type="number" min={0} step="any" dir="ltr" placeholder={t.site.lump} value={r.quantity ?? ''} onChange={(e) => set(i, { quantity: e.target.value === '' ? null : Math.max(0, Number(e.target.value)) || null })} /></td>
                  <td>{o.schedule ? (
                    <select className={inp} value={r.activityId ?? ''} onChange={(e) => set(i, { activityId: e.target.value || null })}>
                      <option value="">—</option>{(acts.data?.items ?? []).map((a) => <option key={a.id} value={a.id}>{a.code} — {a.name}</option>)}
                    </select>) : <span className="text-2xs text-fg-3">{t.site.noSchedule}</span>}</td>
                  <td><input className={cn(inp, 'num')} type="number" min={0} step="any" dir="ltr" value={r.weight} onChange={(e) => set(i, { weight: Math.max(0, Number(e.target.value) || 0) })} /></td>
                  <td><select className={inp} value={r.unitId ?? ''} onChange={(e) => set(i, { unitId: e.target.value || null })}><option value="">—</option>{o.units.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</select></td>
                  <td className="num text-xs">{r.quantity === null ? '—' : fmt.num(o.remaining[r.id] ?? r.quantity)}</td>
                  <td><Button size="sm" variant="ghost" disabled={!o.materials.length} onClick={() => setMats(i)}>{r.materials?.length ? fmt.num(r.materials.length) : '—'}</Button></td>
                  <td><Checkbox checked={r.active} onCheckedChange={(v) => set(i, { active: v === true })} aria-label={t.site.active} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {mats !== null && rows[mats] && <WorkMaterialsDialog materials={o.materials} value={rows[mats]!.materials ?? []} title={`${rows[mats]!.number} — ${rows[mats]!.title}`} onClose={() => setMats(null)} onChange={(materials) => set(mats, { materials })} />}
    </Panel>
  );
}

export function useWorkMap(items: WorkItem[]) { return useMemo(() => new Map(items.map((i) => [i.id, i])), [items]); }
export { Field };
