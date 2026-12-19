/* Schedule workspace of project controls (design B, ADR-033; PHASE6_PLAN 6.1 step PC-1; legacy inventory:
   docs/modules/LEGACY_PROJECT_CONTROLS_INVENTORY.md). Full width: WBS grid synced with an interactive Gantt, a tabbed
   details panel below. Every edit is calculated at once in the browser with the SAME engine as the server
   (@pax/domain calculateSchedule: D-01 cycles and D-02 zero durations refused); Save sends the whole schedule and the
   server calculates again and is the authority (PUT /project-controls/projects/:id/schedule, version guarded).
   Only real data: no progress, baseline or resource figures are shown until those steps exist. */
import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent, type ReactNode } from 'react';
import {
  AlertTriangle, ArrowDown, ArrowRightLeft, Eye, Printer, ArrowUp, Baseline, CalendarClock, Download, ChevronDown, ChevronRight, Columns3, Diamond, Filter, FolderTree, GitBranch, IndentDecrease,
  IndentIncrease, Link2, Minus, PanelBottomClose, Copy, ArrowDownWideNarrow, Spline, Group, PanelBottomOpen, Plus, Redo2, Save, Search, Settings2, ShieldCheck, Trash2, Undo2, Upload, Zap,
} from 'lucide-react';
import {
  Badge, Button, cn, Dialog, DialogContent, DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
  Tabs, TabsContent, TabsList, TabsTrigger, Tooltip,
} from '@pax/ui';
import { activityCosts, calculateSchedule, dcma, windowOf, workCalendar, type ScheduledActivity, type ScheduleInput } from '@pax/domain';
import { DcmaTable, dcmaScore } from './dcma';
import { NetworkView, PrintSheet } from './views';
import { api, ApiError } from '@/lib/api';
import { invalidate, useResource } from '@/lib/data';
import { fill, useT } from '@/lib/i18n';
import { usePrefs } from '@/lib/prefs';
import { useProjects } from '@/lib/project';
import { errorText, SelectField, TextField, useToast } from '@/lib/ui';
import type { IoSchedule } from '@pax/domain';
import { ImportDialog, useExport } from './io';
import { BaselinesDialog, DelaysDialog, SetBaselineDialog, type BaselineInfo } from './baselines';

type Rel = 'FS' | 'SS' | 'FF' | 'SF' | 'FSM';
type Cal = 'all' | 'fri' | 'thufri';
type Zoom = 'day' | 'week' | 'month';
/* F-001: the legacy filters too (activities only, not finished, longest path, critical with current progress, negative float, no contract item) */
type FilterKey = 'all' | 'critical' | 'near' | 'milestones' | 'late' | 'activities' | 'open' | 'longest' | 'fcrit' | 'negative' | 'noItem';
type GroupKey = 'none' | 'responsible' | 'status' | 'critical';
interface SavedView { name: string; cols: Record<string, boolean>; filter: FilterKey; zoom: Zoom; show: Record<string, boolean> }
/* ready-made views (P6 layouts): the columns, filter, zoom and bars each kind of work needs */
const PRESET_VIEWS: Record<'standard' | 'critical' | 'progress' | 'baseline' | 'resources' | 'milestones', { cols: Record<string, boolean>; filter: FilterKey; zoom: Zoom; show: Record<string, boolean> }> = {
  standard: { cols: { start: true, finish: true, float: true, pct: true, status: true }, filter: 'all', zoom: 'week', show: { critical: true, links: true, baseline: true } },
  critical: { cols: { start: true, finish: true, float: true, ffloat: true, preds: true }, filter: 'critical', zoom: 'week', show: { critical: true, links: true } },
  progress: { cols: { pct: true, planned: true, status: true, astart: true, afinish: true, fc: true }, filter: 'all', zoom: 'week', show: { dataDate: true, baseline: false } },
  baseline: { cols: { start: true, finish: true, bstart: true, bfinish: true, variance: true }, filter: 'all', zoom: 'week', show: { baseline: true } },
  resources: { cols: { start: true, finish: true, resp: true, cost: true }, filter: 'all', zoom: 'month', show: { links: false } },
  milestones: { cols: { finish: true, bfinish: true, variance: true, resp: true, status: true }, filter: 'milestones', zoom: 'month', show: { links: false } },
};
interface Row {
  id: string; parentId: string | null; code: string; name: string; dur: number; milestone: boolean; kind: 'start' | 'finish' | null;
  preds: { id: string; type: Rel; lag: number }[]; constraint: { type: string; date: string | null } | null;
  progress: number; actualStart: string | null; actualFinish: string | null;
  /* PC-5: responsible party, contract section (empty = the parent's) and evidence of completion */
  responsible: Responsible | null; phase: Phase | null; evidenceRef: string | null; evidenceUrl: string | null;
  /* PC-6: internal estimated duration and assigned resources */
  internalDays: number | null; res: Assign[];
  /* PC-9: activity calendar, manual weight and weighted steps */
  calendarId: string | null; weight: number | null; steps: Step[] | null;
  /* F-001: contract item, remaining working days of a started activity, resume date after a suspension, note */
  contractItem: string | null; remaining: number | null; resumeDate: string | null; note: string | null;
}
export interface Step { name: string; weight: number; done: boolean }
export interface CalendarRow { id: string; name: string; workdays: number[]; holidays: string[]; extraWorkdays: string[] }
export type WeightMode = 'duration' | 'manual' | 'cost' | 'physical';
/* the percentage of an activity measured by its steps (the server does the same) */
export const stepsPct = (steps: Step[] | null) => { if (!steps?.length) return null; const w = steps.reduce((n, x) => n + x.weight, 0); return w > 0 ? Math.round((steps.filter((x) => x.done).reduce((n, x) => n + x.weight, 0) / w) * 10000) / 100 : null; };
export interface Assign { resourceId: string; unitsPerDay?: number | null; quantity?: number | null }
export type ResourceKind = 'labor' | 'equipment' | 'material' | 'subcontract' | 'other';
export interface ResourceView { id: string; libraryId: string | null; code: string; name: string; kind: ResourceKind; unit: string; unitPrice: number | null; currency: string; capacity: number | null; group: string | null; note: string | null; active: boolean; costAccountId?: string | null }
export interface OverheadView { resourceId: string; unitsPerDay: number; from: string | null; to: string | null; note: string | null }
export type Responsible = 'employer' | 'contractor' | 'consultant' | 'other';
export type Phase = 'G' | 'E' | 'P' | 'C';
export const RESPONSIBLES: Responsible[] = ['employer', 'contractor', 'consultant', 'other'];
export const PHASES: Phase[] = ['G', 'E', 'P', 'C'];
const NEW_PC5 = { responsible: null, phase: null, evidenceRef: null, evidenceUrl: null, internalDays: null, res: [] as Assign[], calendarId: null, weight: null, steps: null, contractItem: null, remaining: null, resumeDate: null, note: null };
export interface Settings {
  startDate: string; calendar: Cal; holidays: string[]; deadline: string | null; dataDate: string | null;
  /* PC-9 (D-04): the week as ISO days (null: the mode), extra working dates, activity calendars, weighting */
  workdays: number[] | null; extraWorkdays: string[]; calendars: CalendarRow[]; weightMode: WeightMode;
}
/* the project calendar for @pax/domain */
export const calOf = (s: Pick<Settings, 'calendar' | 'holidays' | 'workdays' | 'extraWorkdays'>) => ({ mode: s.calendar, holidays: s.holidays, workdays: s.workdays ?? null, extraWorkdays: s.extraWorkdays ?? [] });
export interface ScheduleData {
  schedule: null | { version: number; startDate: string; calendar: Cal; holidays: string[]; deadline: string | null; dataDate: string | null; calculatedAt: string | null; finish: string | null;
    workdays?: number[] | null; extraWorkdays?: string[]; calendars?: CalendarRow[]; weightMode?: WeightMode; weights?: Record<string, number> | null;
    totals?: { plannedPct: number; actualPct: number; forecastFinish: string; curve: { date: string; planned: number }[]; baselineFinish?: string | null; finishVariance?: number | null } | null; progressPoints?: { dataDate: string; planned: number; actual: number; forecastFinish: string; currency?: string | null; bac?: number | null; pv?: number | null; ev?: number | null; ac?: number | null; eac?: number | null }[] };
  activities: { id: string; parentId: string | null; code: string; name: string; durationDays: number; milestone: boolean; milestoneKind: 'start' | 'finish' | null; constraint: { type: string; date: string | null } | null; predecessors: { id: string; type: Rel; lagDays: number }[]; result?: ScheduledActivity | null;
    progress?: number; actualStart?: string | null; actualFinish?: string | null; responsible?: Responsible | null; phase?: Phase | null; evidenceRef?: string | null; evidenceUrl?: string | null; internalDays?: number | null; resources?: Assign[]; calendarId?: string | null; weight?: number | null; steps?: Step[] | null; contractItem?: string | null; remainingDays?: number | null; resumeDate?: string | null; note?: string | null }[];
  canManage: boolean;
  canProgress?: boolean;
  canBaseline?: boolean;
  baselines?: BaselineInfo[];
  currentBaseline?: null | { id: string; number: number; dates: Record<string, { start: string; finish: string }> };
  contractScope?: string[];
  resources?: ResourceView[]; overheads?: OverheadView[]; canResources?: boolean; canCost?: boolean;
}

/* the contract section of an activity: its own, else the nearest parent's */
export function phaseOf(id: string, byId: Map<string, { parentId: string | null; phase?: Phase | null }>): Phase | null {
  let x = byId.get(id);
  while (x) { if (x.phase) return x.phase; x = x.parentId ? byId.get(x.parentId) : undefined; }
  return null;
}

/* the body of a whole-schedule save (also used by the milestones page) */
export function scheduleBody(d: ScheduleData, acts: ScheduleData['activities']) {
  const s = d.schedule!;
  const parents = new Set(acts.map((a) => a.parentId).filter(Boolean));
  return {
    version: s.version, startDate: s.startDate, calendar: s.calendar, holidays: s.holidays, deadline: s.deadline, dataDate: s.dataDate,
    workdays: s.workdays ?? null, extraWorkdays: s.extraWorkdays ?? [], calendars: s.calendars ?? [], weightMode: s.weightMode ?? 'duration',
    activities: acts.map((a) => ({ id: a.id, parentId: a.parentId, code: a.code, name: a.name, durationDays: a.milestone || parents.has(a.id) ? 0 : a.durationDays, milestone: a.milestone && !parents.has(a.id), milestoneKind: a.milestone ? a.milestoneKind ?? 'finish' : null,
      constraint: a.constraint, predecessors: parents.has(a.id) ? [] : a.predecessors, responsible: a.responsible ?? null, phase: a.phase ?? null, evidenceRef: a.evidenceRef ?? null, evidenceUrl: a.evidenceUrl ?? null,
      internalDays: parents.has(a.id) ? null : a.internalDays ?? null, resources: parents.has(a.id) || a.milestone ? [] : a.resources ?? [],
      calendarId: a.calendarId ?? null, weight: a.weight ?? null, steps: a.steps ?? null,
      contractItem: a.contractItem ?? null, note: a.note ?? null, remainingDays: parents.has(a.id) ? null : a.remainingDays ?? null, resumeDate: parents.has(a.id) ? null : a.resumeDate ?? null,
      ...(parents.has(a.id) ? {} : { progress: a.actualFinish ? 100 : a.progress ?? 0, actualStart: a.actualStart ?? null, actualFinish: a.actualFinish ?? null }) })),
  };
}
interface Model { rows: Row[]; settings: Settings }

const PPD: Record<Zoom, number> = { day: 22, week: 7, month: 2.4 };
const DAY = 86_400_000;
const dn = (iso: string) => Math.round(Date.parse(`${iso.slice(0, 10)}T00:00:00Z`) / DAY);
const iso = (n: number) => new Date(n * DAY).toISOString().slice(0, 10);
const today = () => new Date().toISOString().slice(0, 10);

function fromApi(d: ScheduleData): Model {
  return {
    rows: d.activities.map((a) => ({ id: a.id, parentId: a.parentId, code: a.code, name: a.name, dur: a.durationDays, milestone: a.milestone, kind: a.milestoneKind, preds: a.predecessors.map((p) => ({ id: p.id, type: p.type, lag: p.lagDays })), constraint: a.constraint, progress: a.progress ?? 0, actualStart: a.actualStart ?? null, actualFinish: a.actualFinish ?? null,
      responsible: a.responsible ?? null, phase: a.phase ?? null, evidenceRef: a.evidenceRef ?? null, evidenceUrl: a.evidenceUrl ?? null, internalDays: a.internalDays ?? null, res: a.resources ?? [],
      calendarId: a.calendarId ?? null, weight: a.weight ?? null, steps: a.steps ?? null,
      contractItem: a.contractItem ?? null, remaining: a.remainingDays ?? null, resumeDate: a.resumeDate ?? null, note: a.note ?? null })),
    settings: d.schedule ? { startDate: d.schedule.startDate, calendar: d.schedule.calendar, holidays: d.schedule.holidays, deadline: d.schedule.deadline, dataDate: d.schedule.dataDate,
      workdays: d.schedule.workdays ?? null, extraWorkdays: d.schedule.extraWorkdays ?? [], calendars: d.schedule.calendars ?? [], weightMode: d.schedule.weightMode ?? 'duration' }
      : { startDate: today(), calendar: 'fri', holidays: [], deadline: null, dataDate: null, workdays: null, extraWorkdays: [], calendars: [], weightMode: 'duration' },
  };
}

interface Ok { ok: true; finish: string; rows: Map<string, ScheduledActivity>; ms: number; totals: { plannedPct: number; actualPct: number; forecastFinish: string; baselineFinish?: string | null; finishVariance?: number | null } }
interface Bad { ok: false; issues: { code: string; activityIds: string[] }[]; ms: number }
/* the engine input of the model being edited */
function inputOf(m: Model, kids: Map<string, string[]>, baseline: Record<string, { start: string; finish: string }> | null, costWeights: Record<string, number> | null = null): ScheduleInput {
  const manual = m.settings.weightMode === 'manual' ? Object.fromEntries(m.rows.filter((a) => !kids.has(a.id) && (a.weight ?? 0) > 0).map((a) => [a.id, a.weight!])) : null;
  return {
    start: m.settings.startDate, calendar: calOf(m.settings), deadline: m.settings.deadline, dataDate: m.settings.dataDate, baseline,
    calendars: m.settings.calendars.map((c) => ({ id: c.id, mode: 'all' as const, holidays: c.holidays, workdays: c.workdays, extraWorkdays: c.extraWorkdays })),
    weights: manual && Object.keys(manual).length ? manual : m.settings.weightMode === 'cost' || m.settings.weightMode === 'physical' ? costWeights : null,
    activities: m.rows.map((a) => ({
      id: a.id, name: a.name, parentId: a.parentId, durationDays: a.milestone || kids.has(a.id) ? 0 : a.dur, milestone: a.milestone && !kids.has(a.id), milestoneKind: a.kind ?? undefined,
      predecessors: kids.has(a.id) ? [] : a.preds.map((p) => ({ id: p.id, type: p.type, lagDays: p.lag })), constraint: a.constraint ? { type: a.constraint.type as never, date: a.constraint.date } : null,
      progress: kids.has(a.id) ? 0 : a.actualFinish ? 1 : a.progress / 100, actualStart: kids.has(a.id) ? null : a.actualStart, actualFinish: kids.has(a.id) ? null : a.actualFinish,
      calendarId: kids.has(a.id) ? null : a.calendarId,
      /* F-001: the engine reads the remaining days and the resume date of a started activity */
      remainingDays: kids.has(a.id) ? null : a.remaining, resumeDate: kids.has(a.id) ? null : a.resumeDate,
    })),
  };
}

function calc(m: Model, kids: Map<string, string[]>, baseline: Record<string, { start: string; finish: string }> | null, costWeights: Record<string, number> | null = null): Ok | Bad {
  const t0 = performance.now();
  if (!m.rows.length) return { ok: true, finish: m.settings.startDate, rows: new Map(), ms: 0, totals: { plannedPct: 0, actualPct: 0, forecastFinish: m.settings.startDate } };
  const r = calculateSchedule(inputOf(m, kids, baseline, costWeights));
  const ms = performance.now() - t0;
  return r.ok ? { ok: true, finish: r.projectFinish, rows: new Map(r.activities.map((x) => [x.id, x])), ms, totals: r.totals } : { ok: false, issues: r.issues, ms };
}

export function ScheduleWorkspace({ projectId, data, project }: { projectId: string; data: ScheduleData; project: { code: string; name: string } }) {
  const entityId = useProjects().data?.items.find((p) => p.id === projectId)?.legalEntityId ?? null;
  const { t, fmt } = useT();
  const s = t.schedule; const w = t.schedule.ws;
  const toast = useToast();
  const { density, dir } = usePrefs();
  const rtl = dir === 'rtl';
  const rowH = density === 'compact' ? 28 : 34;
  const edit = data.canManage;
  /* progress-only users (project-controls.progress.update) change progress fields and nothing else */
  const editProgress = edit || Boolean(data.canProgress);

  /* model with undo/redo; `saved` is what the server holds */
  const saved = useMemo(() => fromApi(data), [data]);
  const [hist, setHist] = useState<{ past: Model[]; now: Model; future: Model[] }>(() => ({ past: [], now: saved, future: [] }));
  const m = hist.now;
  const commit = useCallback((next: Model) => setHist((h) => ({ past: [...h.past.slice(-79), h.now], now: next, future: [] })), []);
  const undo = () => setHist((h) => (h.past.length ? { past: h.past.slice(0, -1), now: h.past[h.past.length - 1]!, future: [h.now, ...h.future] } : h));
  const redo = () => setHist((h) => (h.future.length ? { past: [...h.past, h.now], now: h.future[0]!, future: h.future.slice(1) } : h));
  const dirty = m !== saved && JSON.stringify(m) !== JSON.stringify(saved);
  useEffect(() => { if (!dirty) return; const h = (e: BeforeUnloadEvent) => e.preventDefault(); window.addEventListener('beforeunload', h); return () => window.removeEventListener('beforeunload', h); }, [dirty]);

  const byId = useMemo(() => new Map(m.rows.map((a) => [a.id, a])), [m.rows]);
  const kids = useMemo(() => { const k = new Map<string, string[]>(); for (const a of m.rows) if (a.parentId) k.set(a.parentId, [...(k.get(a.parentId) ?? []), a.id]); return k; }, [m.rows]);
  const level = useMemo(() => { const l = new Map<string, number>(); for (const a of m.rows) l.set(a.id, a.parentId ? (l.get(a.parentId) ?? 0) + 1 : 0); return l; }, [m.rows]);
  const succs = useMemo(() => { const k = new Map<string, { id: string; type: Rel; lag: number }[]>(); for (const a of m.rows) for (const p of a.preds) k.set(p.id, [...(k.get(p.id) ?? []), { id: a.id, type: p.type, lag: p.lag }]); return k; }, [m.rows]);
  const baselineDates = data.currentBaseline?.dates ?? null;
  const costWeights = data.schedule?.weights ?? null;
  const result = useMemo(() => calc(m, kids, baselineDates, costWeights), [m, kids, baselineDates, costWeights]);
  /* what-if (PC-9): the saved schedule, to show what the unsaved changes would do */
  const savedKids = useMemo(() => { const k = new Map<string, string[]>(); for (const a of saved.rows) if (a.parentId) k.set(a.parentId, [...(k.get(a.parentId) ?? []), a.id]); return k; }, [saved]);
  const savedResult = useMemo(() => (saved.rows.length ? calc(saved, savedKids, baselineDates, costWeights) : null), [saved, savedKids, baselineDates, costWeights]);
  const [lastGood, setLastGood] = useState<Ok | null>(null);
  useEffect(() => { if (result.ok) setLastGood(result); }, [result]);
  const cur: Ok | null = result.ok ? result : lastGood;
  const bad = new Set(result.ok ? [] : result.issues.flatMap((i) => i.activityIds));

  /* cost of each activity and summary by currency (PC-6; only with the cost permission) */
  const costs = useMemo(() => {
    const out = new Map<string, Record<string, number>>();
    if (!data.canCost || !cur || !(data.resources ?? []).length) return out;
    const map = activityCosts({ calendar: calOf(m.settings), projectStart: m.settings.startDate, projectFinish: cur.finish, overheads: [],
      activities: m.rows.filter((a) => !kids.has(a.id) && cur.rows.has(a.id)).map((a) => { const r = cur.rows.get(a.id)!; return { id: a.id, start: r.forecastStart ?? r.earlyStart, durationDays: a.dur, internalDays: a.internalDays, milestone: a.milestone, actualStart: a.actualStart, actualFinish: a.actualFinish, assignments: a.res }; }) },
      (data.resources ?? []).map((x) => ({ id: x.id, code: x.code, name: x.name, kind: x.kind, unit: x.unit, unitPrice: x.unitPrice, currency: x.currency, capacity: x.capacity })));
    for (const [id, c] of map) {
      let x: Row | undefined = byId.get(id);
      while (x) { const o = out.get(x.id) ?? {}; for (const [k, v] of Object.entries(c.byCurrency)) o[k] = (o[k] ?? 0) + v; out.set(x.id, o); x = x.parentId ? byId.get(x.parentId) : undefined; }
    }
    return out;
  }, [data.canCost, data.resources, cur, m.rows, m.settings, kids, byId]);
  const [sel, setSel] = useState<string | null>(() => { const q0 = new URLSearchParams(window.location.hash.split('?')[1] ?? '').get('sel'); return q0 && m.rows.some((r) => r.id === q0) ? q0 : m.rows[0]?.id ?? null; });
  const scope = data.contractScope ?? ['G', 'E', 'P', 'C'];
  const outOfScope = (id: string) => { const ph = phaseOf(id, byId); return ph !== null && !scope.includes(ph); };
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [zoom, setZoom] = useState<Zoom>('week');
  const [filter, setFilter] = useState<FilterKey>('all');
  const xw = t.pc1.ws;
  /* F-002: link mode on the Gantt and grouping of the activities */
  const [linkMode, setLinkMode] = useState(false);
  const [group, setGroup] = useState<GroupKey>('none');
  const [q, setQ] = useState('');
  const [show, setShow] = useState({ critical: true, links: true, dataDate: true, baseline: true });
  /* saved views (PC-9, like P6 layouts): ready-made views and the user's own, kept in the user's settings */
  const views = useResource((signal) => api<{ value: SavedView[] | null }>('GET', '/company-core/me/settings/pc.schedule.views', { signal, quiet: true }).catch(() => ({ value: null })), [], ['me-settings']);
  const [viewName, setViewName] = useState<string | null>(null);
  const [cols, setCols] = useState({ start: true, finish: true, float: true, ffloat: false, ls: false, lf: false, preds: false, pct: true, status: true, planned: false, astart: false, afinish: false, fc: false, bstart: false, bfinish: false, variance: Boolean(data.currentBaseline), resp: false, phase: false, cost: false, item: false, weight: false });
  const [panel, setPanel] = useState(() => window.innerWidth >= 768);
  const [leftW, setLeftW] = useState(() => (window.innerWidth < 768 ? 230 : 560));
  const [editing, setEditing] = useState<{ id: string; field: 'dur' | 'name' | 'code' } | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [serverIssues, setServerIssues] = useState<Set<string>>(new Set());
  const [importing, setImporting] = useState(false);
  const [blDialog, setBlDialog] = useState<'set' | 'list' | 'delays' | null>(null);
  const [dcmaOpen, setDcmaOpen] = useState(false);
  const [pane, setPane] = useState<'gantt' | 'network'>('gantt');
  const exportFile = useExport();

  /* import: one undoable edit; new ids, codes kept unique against what stays */
  const applyImport = (io: IoSchedule, mode: 'replace' | 'append') => {
    const ids = new Map(io.activities.map((x) => [x.key, crypto.randomUUID()]));
    /* F-014: the file's named calendars join the schedule's (same name: the existing one is used) */
    const calIds = new Map<string, string>(); const newCals: CalendarRow[] = [];
    for (const c of io.calendars ?? []) {
      const same = m.settings.calendars.find((x) => x.name.trim().toLowerCase() === c.name.trim().toLowerCase());
      if (same) calIds.set(c.key, same.id); else { const id = crypto.randomUUID(); calIds.set(c.key, id); newCals.push({ id, name: c.name.slice(0, 120), workdays: c.workdays.length ? c.workdays : [1, 2, 3, 4, 5, 6, 7], holidays: c.holidays, extraWorkdays: [] }); }
    }
    const keep = mode === 'append' ? m.rows : [];
    const used = new Set(keep.map((r) => r.code.toLowerCase()));
    const rows: Row[] = io.activities.map((x) => {
      let code = x.code; let n = 2; while (used.has(code.toLowerCase())) code = `${x.code}-${n++}`; used.add(code.toLowerCase());
      return { id: ids.get(x.key)!, parentId: x.parentKey ? ids.get(x.parentKey) ?? null : null, code, name: x.name || code, dur: x.milestone ? 0 : Math.max(1, Math.round(x.durationDays)), milestone: x.milestone, kind: x.milestone ? x.milestoneKind ?? 'finish' : null,
        preds: x.predecessors.filter((p) => ids.has(p.key)).map((p) => ({ id: ids.get(p.key)!, type: p.type, lag: p.lagDays })), constraint: x.constraint ?? null, progress: 0, actualStart: null, actualFinish: null, ...NEW_PC5,
        calendarId: x.calendarKey ? calIds.get(x.calendarKey) ?? null : null };
    });
    const settings = { ...m.settings, calendars: [...m.settings.calendars, ...newCals],
      /* replacing the schedule takes the file's start, week and holidays too */
      ...(mode === 'replace' ? { ...(io.start ? { startDate: io.start } : {}), ...(io.workdays?.length ? { workdays: io.workdays } : {}), ...(io.holidays ? { holidays: io.holidays } : {}) } : {}) };
    commit({ rows: [...keep, ...rows], settings });
    setSel(rows[0]?.id ?? null);
    toast(fill(t.schedule.io.applied, { n: fmt.num(rows.length) }));
  };
  /* F-014: the full Excel workbook (legacy exp.js wbsXlsx): parameters, calendars, progress and weights, milestones, months */
  const workbookSheets = () => {
    const xs = t.pc1.xl; const pgx = t.schedule.pg;
    const r = (id: string) => cur?.rows.get(id);
    const pct = (v: number | undefined) => (v === undefined ? null : Math.round(v * 10000) / 100);
    const dayNames = [1, 2, 3, 4, 5, 6, 7].map((d) => new Intl.DateTimeFormat(fmt.lang === 'fa' ? 'fa-IR' : fmt.lang, { weekday: 'short', timeZone: 'UTC' }).format(new Date(Date.UTC(2024, 0, d))));
    const week = (wd: number[]) => wd.map((d) => dayNames[d - 1]).join(' ');
    const projectWeek = m.settings.workdays ?? (m.settings.calendar === 'all' ? [1, 2, 3, 4, 5, 6, 7] : m.settings.calendar === 'thufri' ? [1, 2, 3, 6, 7] : [1, 2, 3, 4, 6, 7]);
    const leaves = m.rows.filter((a) => !kids.has(a.id));
    const months = new Map<string, { planned: number; actual: number | null }>();
    for (const p of data.schedule?.totals?.curve ?? []) months.set(fmt.monthOf(p.date).key, { planned: p.planned, actual: months.get(fmt.monthOf(p.date).key)?.actual ?? null });
    for (const p of data.schedule?.progressPoints ?? []) { const k = fmt.monthOf(p.dataDate).key; months.set(k, { planned: months.get(k)?.planned ?? p.planned, actual: p.actual }); }
    return [
      { name: xs.params, widths: [34, 40], rows: [[xs.param, xs.value], [xs.project, `${project.code} — ${project.name}`], [t.projects.startDate, m.settings.startDate], [pgx.dataDate, m.settings.dataDate], [s.deadline, m.settings.deadline], [xs.week, week(projectWeek)], [xs.holidays, m.settings.holidays.join(', ')], [t.cal.weighting, t.cal.weightModes[m.settings.weightMode]], [s.finish, cur?.finish ?? null], [pgx.forecast, cur?.totals.forecastFinish ?? null], [`${pgx.overallActual} %`, pct(cur?.totals.actualPct)], [`${pgx.overallPlanned} %`, pct(cur?.totals.plannedPct)]] },
      { name: xs.calendars, widths: [28, 28, 60], rows: [[xs.calendar, xs.week, xs.holidays], [xs.projectCalendar, week(projectWeek), m.settings.holidays.join(', ')], ...m.settings.calendars.map((c) => [c.name, week(c.workdays), c.holidays.join(', ')])] },
      { name: xs.progress, widths: [12, 40, 12, 10, 10, 10, 12, 12, 10, 12, 12, 12, 8, 14, 10, 40], rows: [[s.code, s.name, xw.item, xw.weight, pgx.planned, pgx.actual, pgx.actualStart, pgx.actualFinish, xw.remaining, xw.resume, t.schedule.bl.bStart, t.schedule.bl.bFinish, t.schedule.bl.variance, t.milestones.responsible, t.milestones.phase, xw.note],
        ...leaves.map((a) => { const x = r(a.id); const ph = phaseOf(a.id, byId); return [a.code, a.name, a.contractItem, m.settings.weightMode === 'manual' ? a.weight : costWeights?.[a.id] !== undefined ? pct(costWeights[a.id]) : null, pct(x?.plannedPct), pct(x?.actualPct), a.actualStart, a.actualFinish, a.remaining, a.resumeDate, x?.baselineStart ?? null, x?.baselineFinish ?? null, x?.finishVariance ?? null, a.responsible ? t.milestones.responsibles[a.responsible] : null, ph ? t.milestones.phases[ph] : null, a.note]; })] },
      { name: xs.milestones, widths: [12, 40, 14, 12, 12, 12, 8], rows: [[s.code, s.name, t.milestones.responsible, t.schedule.bl.bFinish, pgx.forecastFinish, pgx.actualFinish, t.schedule.bl.variance],
        ...m.rows.filter((a) => a.milestone && !kids.has(a.id)).map((a) => { const x = r(a.id); return [a.code, a.name, a.responsible ? t.milestones.responsibles[a.responsible] : null, x?.baselineFinish ?? null, x?.forecastFinish ?? null, a.actualFinish, x?.finishVariance ?? null]; })] },
      { name: xs.months, widths: [14, 14, 14], rows: [[xs.month, `${pgx.planned} %`, `${pgx.actual} %`], ...[...months.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => [k, pct(v.planned), v.actual === null ? null : pct(v.actual)])] },
    ];
  };
  const doExport = (kind: 'xer' | 'msp' | 'xlsx' | 'csv') => {
    const name = exportFile(kind, {
      projectCode: project.code, projectName: project.name, ...(kind === 'xlsx' ? { more: workbookSheets() } : {}),
      schedule: { start: m.settings.startDate, calendar: m.settings.calendar, holidays: m.settings.holidays, warnings: [], workdays: m.settings.workdays,
        calendars: m.settings.calendars.map((c) => ({ key: c.id, name: c.name, workdays: c.workdays, holidays: c.holidays })),
        activities: m.rows.map((r) => ({ key: r.id, parentKey: r.parentId, code: r.code, name: r.name, durationDays: r.milestone || kids.has(r.id) ? 0 : r.dur, milestone: r.milestone && !kids.has(r.id), milestoneKind: r.kind ?? undefined, constraint: r.constraint as never, predecessors: kids.has(r.id) ? [] : r.preds.map((p) => ({ key: p.id, type: p.type, lagDays: p.lag })), calendarKey: kids.has(r.id) ? null : r.calendarId })) },
      dates: new Map([...(cur?.rows.values() ?? [])].map((x) => [x.id, { start: x.earlyStart, finish: x.earlyFinish, float: x.totalFloat }])),
    });
    toast(fill(t.schedule.io.exported, { f: name }));
  };

  /* calendar of this schedule, for converting drags into working days */
  const projectCal = useMemo(() => workCalendar(calOf(m.settings)), [m.settings]);
  const working = useCallback((d: number) => projectCal.isWork(d), [projectCal]);
  const workDays = (from: number, to: number) => { let c = 0; for (let d = from; d <= to; d++) if (working(d)) c++; return c; };

  /* visible rows */
  const rows = useMemo(() => {
    const ql = q.trim().toLowerCase();
    const match = (a: Row) => {
      if (kids.has(a.id)) return false;
      if (ql && !(a.code.toLowerCase().includes(ql) || a.name.toLowerCase().includes(ql))) return false;
      const r = cur?.rows.get(a.id);
      if (filter === 'critical') return Boolean(r?.critical);
      if (filter === 'near') return r ? (r.totalFloat ?? 99) <= 10 : false;
      if (filter === 'milestones') return a.milestone;
      if (filter === 'late') return (r?.finishVariance ?? 0) > 0;
      if (filter === 'activities') return !a.milestone;
      if (filter === 'open') return !a.actualFinish && (r?.actualPct ?? 0) < 1;
      if (filter === 'longest') return Boolean(r?.longestPath);
      if (filter === 'fcrit') return Boolean(r?.forecastCritical);
      if (filter === 'negative') return (r?.totalFloat ?? 0) < 0;
      if (filter === 'noItem') return !a.milestone && !a.contractItem;
      return true;
    };
    const filtered = filter !== 'all' || Boolean(ql);
    const keep = new Set<string>();
    if (filtered) for (const a of m.rows) if (match(a)) { let x: Row | undefined = a; while (x) { keep.add(x.id); x = x.parentId ? byId.get(x.parentId) : undefined; } }
    const hidden = (a: Row) => { let x = a.parentId ? byId.get(a.parentId) : undefined; while (x) { if (collapsed.has(x.id)) return true; x = x.parentId ? byId.get(x.parentId) : undefined; } return false; };
    const shown = m.rows.filter((a) => (filtered ? keep.has(a.id) : !hidden(a)));
    if (group === 'none') return shown;
    /* F-002 (legacy Gantt grouping): the activities under a heading per responsible, status or critical, summaries left out */
    const keyOf = (a: Row): [string, string] => {
      const r = cur?.rows.get(a.id);
      if (group === 'responsible') return a.responsible ? [a.responsible, t.milestones.responsibles[a.responsible]] : ['~', xw.noResponsible];
      if (group === 'critical') return r?.critical ? ['0', xw.critical] : ['1', xw.notCritical];
      const st = r?.status ?? 'not-started'; return [st, t.schedule.pg.statuses[st]];
    };
    const groups = new Map<string, { label: string; rows: Row[] }>();
    for (const a of m.rows) { if (kids.has(a.id) || (filtered && !keep.has(a.id))) continue; const [k, label] = keyOf(a); const g = groups.get(k) ?? { label, rows: [] }; g.rows.push(a); groups.set(k, g); }
    return [...groups.entries()].sort(([x], [y]) => x.localeCompare(y)).flatMap(([k, g]) => [{ ...g.rows[0]!, ...NEW_PC5, id: `group:${k}`, parentId: null, code: '', name: `${g.label} (${g.rows.length})`, dur: 0, milestone: false, kind: null, preds: [], constraint: null, progress: 0, actualStart: null, actualFinish: null } as Row, ...g.rows]);
  }, [m.rows, collapsed, filter, q, cur, kids, byId, group]); // eslint-disable-line react-hooks/exhaustive-deps

  /* timeline */
  const [t0, t1] = useMemo(() => {
    let lo = dn(m.settings.startDate); let hi = lo + 120;
    if (cur) for (const r of cur.rows.values()) { lo = Math.min(lo, dn(r.earlyStart)); hi = Math.max(hi, dn(r.earlyFinish)); }
    return [lo - 7, hi + 30];
  }, [cur, m.settings.startDate]);
  const ppd = PPD[zoom];
  const W = (t1 - t0) * ppd;
  const X = (d: number, wid = 0) => (rtl ? W - (d - t0) * ppd - wid : (d - t0) * ppd);

  /* ---------- structure editing ---------- */
  const setRow = (id: string, patch: Partial<Row>) => commit({ ...m, rows: m.rows.map((a) => (a.id === id ? { ...a, ...patch } : a)) });
  const subtreeEnd = (rs: Row[], idx: number) => { const id = rs[idx]!.id; let e = idx; const inSub = (r: Row) => { let p = r.parentId; while (p) { if (p === id) return true; p = rs.find((x) => x.id === p)?.parentId ?? null; } return false; }; while (e + 1 < rs.length && inSub(rs[e + 1]!)) e++; return e; };
  const nextCode = (prefix: string) => { let n = (m.rows.length + 1) * 10; const used = new Set(m.rows.map((r) => r.code.toLowerCase())); while (used.has(`${prefix}${n}`.toLowerCase())) n += 10; return `${prefix}${n}`; };
  const add = (kind: 'activity' | 'milestone' | 'summary') => {
    const id = crypto.randomUUID();
    const s0 = sel ? byId.get(sel) : undefined;
    const parent = s0 ? (kids.has(s0.id) ? s0.id : s0.parentId) : null;
    const row: Row = {
      id, parentId: parent, code: nextCode(kind === 'milestone' ? 'M' : kind === 'summary' ? 'W' : 'A'),
      name: kind === 'milestone' ? w.newMilestone : kind === 'summary' ? w.newSummary : w.newName, dur: kind === 'activity' ? 5 : 0,
      milestone: kind === 'milestone', kind: kind === 'milestone' ? 'finish' : null,
      preds: s0 && !kids.has(s0.id) && kind !== 'summary' ? [{ id: s0.id, type: 'FS', lag: 0 }] : [], constraint: null, progress: 0, actualStart: null, actualFinish: null, ...NEW_PC5,
    };
    let rs = [...m.rows];
    const idx = s0 ? rs.findIndex((r) => r.id === s0.id) : rs.length - 1;
    const at = idx < 0 ? rs.length : (kids.has(s0!.id) ? subtreeEnd(rs, idx) : subtreeEnd(rs, idx)) + 1;
    rs = [...rs.slice(0, at), row, ...rs.slice(at)];
    if (kind === 'summary') { const child: Row = { id: crypto.randomUUID(), parentId: id, code: nextCode('A'), name: w.newName, dur: 5, milestone: false, kind: null, preds: [], constraint: null, progress: 0, actualStart: null, actualFinish: null, ...NEW_PC5 }; rs = [...rs.slice(0, at + 1), child, ...rs.slice(at + 1)]; }
    commit({ ...m, rows: rs }); setSel(id); setEditing({ id, field: 'name' });
  };
  const remove = () => {
    const a = sel ? byId.get(sel) : undefined; if (!a) return;
    if (kids.has(a.id)) { toast(w.summaryDelete, 'danger'); return; }
    const i = m.rows.findIndex((r) => r.id === a.id);
    commit({ ...m, rows: m.rows.filter((r) => r.id !== a.id).map((r) => ({ ...r, preds: r.preds.filter((p) => p.id !== a.id) })) });
    setSel(m.rows[i + 1]?.id ?? m.rows[i - 1]?.id ?? null);
    toast(fill(w.deleted, { name: a.name }));
  };
  const indent = () => {
    const a = sel ? byId.get(sel) : undefined; if (!a) return;
    const i = m.rows.findIndex((r) => r.id === a.id);
    const prevSibling = [...m.rows.slice(0, i)].reverse().find((r) => r.parentId === a.parentId);
    if (!prevSibling || prevSibling.milestone) return;
    commit({ ...m, rows: m.rows.map((r) => (r.id === a.id ? { ...r, parentId: prevSibling.id } : r.id === prevSibling.id ? { ...r, preds: [] } : r)) });
  };
  const outdent = () => {
    const a = sel ? byId.get(sel) : undefined; if (!a || !a.parentId) return;
    const parent = byId.get(a.parentId)!;
    let rs = [...m.rows]; const i = rs.findIndex((r) => r.id === a.id); const e = subtreeEnd(rs, i);
    const block = rs.slice(i, e + 1); rs = [...rs.slice(0, i), ...rs.slice(e + 1)];
    const pi = rs.findIndex((r) => r.id === parent.id); const pe = subtreeEnd(rs, pi);
    block[0] = { ...block[0]!, parentId: parent.parentId };
    rs = [...rs.slice(0, pe + 1), ...block, ...rs.slice(pe + 1)];
    commit({ ...m, rows: rs });
  };
  const move = (dirn: -1 | 1) => {
    const a = sel ? byId.get(sel) : undefined; if (!a) return;
    let rs = [...m.rows]; const i = rs.findIndex((r) => r.id === a.id); const e = subtreeEnd(rs, i);
    const sibs = rs.map((r, k) => ({ r, k })).filter(({ r }) => r.parentId === a.parentId);
    const pos = sibs.findIndex(({ r }) => r.id === a.id); const other = sibs[pos + dirn]; if (!other) return;
    const block = rs.slice(i, e + 1);
    if (dirn < 0) { const oi = other.k; rs = [...rs.slice(0, oi), ...block, ...rs.slice(oi, i), ...rs.slice(e + 1)]; }
    else { const oe = subtreeEnd(rs, other.k); rs = [...rs.slice(0, i), ...rs.slice(e + 1, oe + 1), ...block, ...rs.slice(oe + 1)]; }
    commit({ ...m, rows: rs });
  };

  /* F-001 (legacy dupTask): the selected activity or summary with everything under it, copied right after it; links
     inside the block point to the copies, links to outside are kept, progress and actual dates cleared */
  const duplicate = () => {
    const a = sel ? byId.get(sel) : undefined; if (!a) return;
    const i = m.rows.findIndex((r) => r.id === a.id); const e = subtreeEnd(m.rows, i);
    const block = m.rows.slice(i, e + 1);
    const ids = new Map(block.map((r) => [r.id, crypto.randomUUID()]));
    const used = new Set(m.rows.map((r) => r.code.toLowerCase()));
    const codeOf = (c: string) => { let k = `${c}-C`; let n = 2; while (used.has(k.toLowerCase())) k = `${c}-C${n++}`; used.add(k.toLowerCase()); return k.slice(0, 40); };
    const copy: Row[] = block.map((r) => ({ ...r, id: ids.get(r.id)!, parentId: r.id === a.id ? r.parentId : ids.get(r.parentId!) ?? r.parentId, code: codeOf(r.code),
      preds: r.preds.map((p) => ({ ...p, id: ids.get(p.id) ?? p.id })), progress: 0, actualStart: null, actualFinish: null, remaining: null, resumeDate: null, evidenceRef: null, evidenceUrl: null,
      steps: r.steps ? r.steps.map((x) => ({ ...x, done: false })) : null }));
    commit({ ...m, rows: [...m.rows.slice(0, e + 1), ...copy, ...m.rows.slice(e + 1)] });
    setSel(copy[0]!.id);
    toast(fill(xw.duplicated, { n: fmt.num(copy.length) }));
  };
  /* F-001 (legacy "sort siblings by early start"): the selected row's siblings, each with its subtree, in the order of
     their calculated start */
  const sortSiblings = () => {
    const a = sel ? byId.get(sel) : undefined; if (!a || !cur) return;
    const parent = a.parentId;
    const blocks: Row[][] = []; const rest: { at: number; rows: Row[] }[] = [];
    let k = 0; const rs = m.rows;
    while (k < rs.length) {
      const r = rs[k]!;
      if (r.parentId === parent) { const e = subtreeEnd(rs, k); blocks.push(rs.slice(k, e + 1)); k = e + 1; }
      else { rest.push({ at: blocks.length, rows: [r] }); k++; }
    }
    const startOf = (b: Row[]) => cur.rows.get(b[0]!.id)?.earlyStart ?? '9999';
    const sorted = [...blocks].sort((x, y) => startOf(x).localeCompare(startOf(y)));
    if (sorted.every((b, n) => b === blocks[n])) { toast(xw.sorted); return; }
    /* rows outside the sibling group keep their place before the first and after the last sibling */
    const first = rs.findIndex((r) => r.parentId === parent); const lastBlock = blocks[blocks.length - 1]!; const last = rs.indexOf(lastBlock[lastBlock.length - 1]!);
    commit({ ...m, rows: [...rs.slice(0, first), ...sorted.flat(), ...rs.slice(last + 1)] });
    toast(xw.sorted);
  };
  /* F-002 (legacy link mode): a finish-to-start link dragged from one bar to another */
  const link = (fromId: string, toId: string) => {
    const from = byId.get(fromId); const to = byId.get(toId);
    const reach = (x: string, target: string, seen = new Set<string>()): boolean => { if (x === target) return true; if (seen.has(x)) return false; seen.add(x); return (succs.get(x) ?? []).some((q) => reach(q.id, target, seen)); };
    if (!from || !to || from.id === to.id || kids.has(from.id) || kids.has(to.id) || to.preds.some((p) => p.id === from.id) || reach(to.id, from.id)) { toast(xw.linkBad, 'danger'); return; }
    setRow(to.id, { preds: [...to.preds, { id: from.id, type: 'FS', lag: 0 }] });
    toast(fill(xw.linked, { a: from.code, b: to.code }));
  };

  /* ---------- save ---------- */
  const saveProgress = async () => {
    if (!data.schedule || !m.settings.dataDate) { toast(t.schedule.pg.setDataDate, 'danger'); return; }
    const before = new Map(saved.rows.map((r) => [r.id, r]));
    const items = m.rows.filter((r) => !kids.has(r.id)).filter((r) => { const b = before.get(r.id); return !b || b.progress !== r.progress || b.actualStart !== r.actualStart || b.actualFinish !== r.actualFinish || b.evidenceRef !== r.evidenceRef || b.evidenceUrl !== r.evidenceUrl || JSON.stringify(b.steps) !== JSON.stringify(r.steps); })
      .map((r) => ({ id: r.id, progress: r.actualFinish ? 100 : r.progress, actualStart: r.actualStart, actualFinish: r.actualFinish, evidenceRef: r.evidenceRef, evidenceUrl: r.evidenceUrl, ...(r.steps?.length ? { stepsDone: r.steps.map((x) => x.done) } : {}) }));
    setSaving(true);
    try { await api('PUT', `/project-controls/projects/${projectId}/schedule/progress`, { body: { version: data.schedule.version, dataDate: m.settings.dataDate, items } }); toast(t.schedule.pg.saved); invalidate('schedule'); }
    catch (e) {
      if (e instanceof ApiError && e.code === 'schedule-invalid') { setServerIssues(new Set(e.errors.flatMap((x) => x.message.split(',')))); toast(e.errors.some((x) => x.path === 'actual-after-data-date') ? t.schedule.pg.afterDataDate : s.invalid, 'danger'); }
      else if (e instanceof ApiError && e.code === 'conflict') toast(s.conflict, 'danger');
      else if (e instanceof ApiError && e.code === 'period-closed') toast(fill(t.period.locked, { d: fmt.date(e.errors[0]?.message ?? null) }), 'danger');
      else toast(errorText(t, e), 'danger');
    } finally { setSaving(false); }
  };
  const save = async () => {
    if (!edit) { await saveProgress(); return; }
    if (!result.ok) { toast(w.invalidNow + result.issues.flatMap((i) => i.activityIds.map((id) => byId.get(id)?.code ?? id)).join(', '), 'danger'); return; }
    setSaving(true);
    try {
      await api('PUT', `/project-controls/projects/${projectId}/schedule`, { body: {
        version: data.schedule?.version ?? null, startDate: m.settings.startDate, calendar: m.settings.calendar, holidays: m.settings.holidays, deadline: m.settings.deadline, dataDate: m.settings.dataDate,
        workdays: m.settings.workdays, extraWorkdays: m.settings.extraWorkdays, calendars: m.settings.calendars, weightMode: m.settings.weightMode,
        activities: m.rows.map((a) => ({ id: a.id, parentId: a.parentId, code: a.code.trim(), name: a.name.trim() || a.code, durationDays: a.milestone || kids.has(a.id) ? 0 : a.dur, milestone: a.milestone && !kids.has(a.id), milestoneKind: a.milestone ? a.kind ?? 'finish' : null, constraint: a.constraint, predecessors: kids.has(a.id) ? [] : a.preds.map((p) => ({ id: p.id, type: p.type, lagDays: p.lag })),
          responsible: a.responsible, phase: a.phase, evidenceRef: a.evidenceRef, evidenceUrl: a.evidenceUrl,
          internalDays: kids.has(a.id) ? null : a.internalDays, resources: kids.has(a.id) || a.milestone ? [] : a.res.filter((x) => (x.unitsPerDay ?? 0) > 0 || (x.quantity ?? 0) > 0),
          calendarId: kids.has(a.id) ? null : a.calendarId, weight: kids.has(a.id) ? null : a.weight, steps: kids.has(a.id) || !a.steps?.some((x) => x.name.trim()) ? null : a.steps.filter((x) => x.name.trim()).map((x) => ({ ...x, name: x.name.trim() })),
          contractItem: a.contractItem?.trim() || null, note: a.note?.trim() || null, remainingDays: kids.has(a.id) ? null : a.remaining, resumeDate: kids.has(a.id) ? null : a.resumeDate,
          ...(kids.has(a.id) ? {} : { progress: a.actualFinish ? 100 : a.progress, actualStart: a.actualStart, actualFinish: a.actualFinish }) })),
      } });
      toast(s.saved); setServerIssues(new Set()); invalidate('schedule');
    } catch (e) {
      if (e instanceof ApiError && e.code === 'schedule-invalid') { setServerIssues(new Set(e.errors.flatMap((x) => x.message.split(',')))); toast(s.invalid, 'danger'); }
      else if (e instanceof ApiError && e.code === 'period-closed') toast(fill(t.period.locked, { d: fmt.date(e.errors[0]?.message ?? null) }), 'danger');
      else if (e instanceof ApiError && e.code === 'conflict') toast(s.conflict, 'danger');
      else toast(errorText(t, e), 'danger');
    } finally { setSaving(false); }
  };

  /* ---------- keyboard ---------- */
  const onKey = (e: React.KeyboardEvent) => {
    if (editing) return;
    const mod = e.metaKey || e.ctrlKey;
    if (mod && e.key.toLowerCase() === 's') { e.preventDefault(); if (editProgress && dirty) void save(); return; }
    const i = rows.findIndex((r) => r.id === sel);
    if (e.key === 'ArrowDown' && !e.altKey) { e.preventDefault(); if (i < rows.length - 1) setSel(rows[i + 1]!.id); }
    else if (e.key === 'ArrowUp' && !e.altKey) { e.preventDefault(); if (i > 0) setSel(rows[i - 1]!.id); }
    else if (!edit) return;
    else if (e.altKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) { e.preventDefault(); if ((e.key === 'ArrowLeft') === rtl) indent(); else outdent(); }
    else if (e.altKey && e.key === 'ArrowUp') { e.preventDefault(); move(-1); }
    else if (e.altKey && e.key === 'ArrowDown') { e.preventDefault(); move(1); }
    else if (e.key === 'Enter' && sel && !kids.has(sel) && !byId.get(sel)?.milestone) { e.preventDefault(); setEditing({ id: sel, field: 'dur' }); }
    else if (e.key === 'F2' && sel) { e.preventDefault(); setEditing({ id: sel, field: 'name' }); }
    else if (e.key === 'Insert') { e.preventDefault(); add('activity'); }
    else if (e.key === 'Delete') { e.preventDefault(); remove(); }
    else if (mod && e.key.toLowerCase() === 'z') { e.preventDefault(); if (e.shiftKey) redo(); else undo(); }
    else if (mod && e.key.toLowerCase() === 'y') { e.preventDefault(); redo(); }
  };

  /* ---------- health (live subset of DCMA-14) ---------- */
  const health = useMemo(() => {
    const leaves = m.rows.filter((a) => !kids.has(a.id));
    const noPred = leaves.filter((a) => a.preds.length === 0 && !(a.milestone && a.kind === 'start')).length;
    const lastId = cur ? [...cur.rows.values()].filter((r) => !r.summary).sort((a, b) => b.earlyFinish.localeCompare(a.earlyFinish))[0]?.id : undefined;
    const noSucc = leaves.filter((a) => !(succs.get(a.id)?.length) && a.id !== lastId).length;
    const neg = cur ? [...cur.rows.values()].filter((r) => (r.totalFloat ?? 0) < 0).length : 0;
    const hard = m.rows.filter((a) => a.constraint && !['SNET', 'FNET'].includes(a.constraint.type)).length;
    const noFinish = cur ? [...cur.rows.values()].filter((r) => r.status === 'complete-no-finish').length : 0;
    return { noPred, noSucc, neg, hard, noFinish, n: noPred + noSucc + neg + noFinish };
  }, [m.rows, kids, succs, cur]);

  const a = sel ? byId.get(sel) : undefined;
  const filterLabel = { all: w.all, critical: w.critical, near: w.near, milestones: w.milestones, late: t.schedule.bl.lateFilter, ...xw.filters } as Record<FilterKey, string>;
  const crit = cur ? [...cur.rows.values()].filter((r) => r.critical && !r.summary).length : 0;
  const late = cur && m.settings.deadline ? cur.finish > m.settings.deadline : false;
  const pg = t.schedule.pg;
  const gridRef = useRef<HTMLDivElement>(null);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {/* header strip */}
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2 border-b border-line bg-surface px-4 py-2">
        <Stat label={s.finish} value={cur && m.rows.length ? <span className={late ? 'text-danger' : undefined}>{fmt.date(cur.finish)}</span> : '—'} />
        {m.settings.deadline && <Stat label={s.deadline} value={fmt.date(m.settings.deadline)} />}
        <Stat label={w.critical} value={fmt.num(crit)} />
        {m.settings.dataDate && cur && <>
          <Stat label={`${pg.overallActual} / ${pg.overallPlanned}`} value={<span><span className={cur.totals.actualPct + 1e-9 < cur.totals.plannedPct ? 'text-danger' : 'text-success'}>{fmt.pct(cur.totals.actualPct)}</span> / {fmt.pct(cur.totals.plannedPct)}</span>} />
          {cur.totals.finishVariance !== null && cur.totals.finishVariance !== undefined && <Stat label={t.schedule.bl.projectVariance} value={<span className={cur.totals.finishVariance > 0 ? 'text-danger' : 'text-success'}>{cur.totals.finishVariance > 0 ? '+' : ''}{fill(t.schedule.bl.varianceDays, { n: fmt.num(cur.totals.finishVariance) })}</span>} />}
          <Stat label={pg.forecast} value={<span className={m.settings.deadline && cur.totals.forecastFinish > m.settings.deadline ? 'text-danger' : undefined}>{fmt.date(cur.totals.forecastFinish)}</span>} />
        </>}
        {editProgress ? (
          <label className="leading-tight"><span className="block text-2xs text-fg-2">{pg.dataDate}</span>
            <input type="date" value={m.settings.dataDate ?? ''} onChange={(e) => commit({ ...m, settings: { ...m.settings, dataDate: e.target.value || null } })} className="num h-6 rounded border border-line-input bg-surface px-1 text-xs" dir="ltr" /></label>
        ) : m.settings.dataDate && <Stat label={pg.dataDate} value={fmt.date(m.settings.dataDate)} />}
        <Stat label={s.calendar} value={m.settings.workdays ? t.cal.customWeek : s.calendars[m.settings.calendar]} />
        {m.rows.length > 0 && (
          <Tooltip content={`${w.noPred} ${fmt.num(health.noPred)}${fmt.sep}${w.noSucc} ${fmt.num(health.noSucc)}${fmt.sep}${w.negFloat} ${fmt.num(health.neg)}${fmt.sep}${w.hardC} ${fmt.num(health.hard)}${fmt.sep}${t.schedule.pg.noFinish} ${fmt.num(health.noFinish)}`}>
            <span role="button" tabIndex={0} onClick={() => setDcmaOpen(true)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setDcmaOpen(true); } }} aria-label={t.dcma.open} className={cn('inline-flex cursor-pointer items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium hover:ring-1 hover:ring-current', health.n === 0 ? 'bg-success-soft text-success' : 'bg-warning-soft text-warning')}>
              {health.n === 0 ? <ShieldCheck className="size-3.5" /> : <AlertTriangle className="size-3.5" />}{w.health}: {health.n === 0 ? w.healthGood : fill(w.issuesN, { n: fmt.num(health.n) })}
            </span>
          </Tooltip>
        )}
        <span className="ms-auto inline-flex items-center gap-1 text-2xs text-fg-2"><Zap className="size-3 text-accent" />{w.live} · <span className="num" dir="ltr">{result.ms.toFixed(1)} ms</span></span>
        {data.schedule && <span className="text-2xs text-fg-2">{fill(s.calculated, { at: fmt.dateTime(data.schedule.calculatedAt), v: fmt.num(data.schedule.version) })}</span>}
      </div>

      {/* toolbar */}
      <div className="flex flex-wrap items-center gap-1.5 border-b border-line bg-surface px-3 py-1.5">
        {edit && <>
          <DropdownMenu>
            <DropdownMenuTrigger asChild><Button size="sm" variant="primary"><Plus className="size-3.5" />{w.addActivity}<ChevronDown className="size-3" /></Button></DropdownMenuTrigger>
            <DropdownMenuContent align="start">
              <DropdownMenuItem onSelect={() => add('activity')}><Plus className="size-4" />{w.addActivity}<span className="ms-auto text-2xs text-fg-2" dir="ltr">Insert</span></DropdownMenuItem>
              <DropdownMenuItem onSelect={() => add('milestone')}><Diamond className="size-4" />{w.addMilestone}</DropdownMenuItem>
              <DropdownMenuItem onSelect={() => add('summary')}><FolderTree className="size-4" />{w.addSummary}</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          <IconBtn label={w.delete} onClick={remove} disabled={!a}><Trash2 /></IconBtn>
          <IconBtn label={s.outdent} onClick={outdent} disabled={!a?.parentId}><IndentDecrease className="flip-rtl" /></IconBtn>
          <IconBtn label={s.indent} onClick={indent} disabled={!a}><IndentIncrease className="flip-rtl" /></IconBtn>
          <IconBtn label={s.up} onClick={() => move(-1)} disabled={!a}><ArrowUp /></IconBtn>
          <IconBtn label={s.down} onClick={() => move(1)} disabled={!a}><ArrowDown /></IconBtn>
          <IconBtn label={xw.duplicate} onClick={duplicate} disabled={!a}><Copy /></IconBtn>
          <IconBtn label={xw.sort} onClick={sortSiblings} disabled={!a || !cur}><ArrowDownWideNarrow /></IconBtn>
          <Toggle on={linkMode} onClick={() => setLinkMode((v) => !v)} icon={<Spline />} label={xw.linkMode} />
          <span className="mx-1 h-5 w-px bg-line" />
          <IconBtn label={w.undo} onClick={undo} disabled={!hist.past.length}><Undo2 /></IconBtn>
          <IconBtn label={w.redo} onClick={redo} disabled={!hist.future.length}><Redo2 /></IconBtn>
          <span className="mx-1 h-5 w-px bg-line" />
        </>}
        <div className="relative">
          <Search className="pointer-events-none absolute start-2 top-1/2 size-3.5 -translate-y-1/2 text-fg-2" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={w.search} aria-label={w.search} className="h-7 w-44 rounded-md border border-line bg-surface-2 ps-7 pe-2 text-xs outline-none focus:border-accent" />
        </div>
        <DropdownMenu>
          <DropdownMenuTrigger asChild><Button size="sm" variant="secondary"><Eye className="size-3.5" />{t.cal.views}<ChevronDown className="size-3" /></Button></DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="min-w-56">
            <DropdownMenuLabel>{t.cal.viewsBuiltIn}</DropdownMenuLabel>
            {(Object.keys(PRESET_VIEWS) as (keyof typeof PRESET_VIEWS)[]).map((k) => <DropdownMenuItem key={k} onSelect={() => { const v = PRESET_VIEWS[k]; setFilter(v.filter); setZoom(v.zoom); setShow((x) => ({ ...x, ...v.show })); setCols((c) => ({ ...(Object.fromEntries(Object.keys(c).map((n) => [n, false])) as typeof c), ...v.cols, cost: Boolean(v.cols.cost && data.canCost) })); }}>{t.cal.presetViews[k]}</DropdownMenuItem>)}
            {(views.data?.value ?? []).length > 0 && <><DropdownMenuSeparator /><DropdownMenuLabel>{t.cal.viewsMine}</DropdownMenuLabel></>}
            {(views.data?.value ?? []).map((v) => (
              <DropdownMenuItem key={v.name} onSelect={() => { setFilter(v.filter); setZoom(v.zoom); setShow((x) => ({ ...x, ...v.show })); setCols((c) => ({ ...c, ...v.cols })); }}>
                <span className="flex-1">{v.name}</span>
                <button type="button" aria-label={t.cal.viewDelete} className="rounded p-0.5 text-fg-3 hover:text-danger" onClick={(e) => { e.stopPropagation(); e.preventDefault(); void api('PUT', '/company-core/me/settings/pc.schedule.views', { body: { value: (views.data?.value ?? []).filter((x) => x.name !== v.name) } }).then(() => invalidate('me-settings')); }}><Trash2 className="size-3" /></button>
              </DropdownMenuItem>
            ))}
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => setViewName('')}>{t.cal.viewSave}</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        <DropdownMenu>
          <DropdownMenuTrigger asChild><Button size="sm" variant={filter === 'all' ? 'secondary' : 'subtle'}><Filter className="size-3.5" />{filterLabel[filter]}<ChevronDown className="size-3" /></Button></DropdownMenuTrigger>
          <DropdownMenuContent align="start">{(['all', 'critical', 'near', 'milestones', ...(data.currentBaseline ? ['late'] : []), 'activities', 'open', 'longest', ...(m.settings.dataDate ? ['fcrit'] : []), 'negative', 'noItem'] as FilterKey[]).map((f) => <DropdownMenuItem key={f} onSelect={() => setFilter(f)}>{filterLabel[f]}</DropdownMenuItem>)}</DropdownMenuContent>
        </DropdownMenu>
        <DropdownMenu>
          <DropdownMenuTrigger asChild><Button size="sm" variant="secondary"><Columns3 className="size-3.5" />{w.columns}</Button></DropdownMenuTrigger>
          <DropdownMenuContent align="start">
            <DropdownMenuLabel>{w.columns}</DropdownMenuLabel>
            {([['start', s.es], ['finish', s.ef], ['float', s.tf], ['ffloat', w.floats], ['ls', w.lateStart], ['lf', w.lateFinish], ['preds', s.predecessors], ['pct', pg.actual], ['planned', pg.planned], ['status', pg.status], ['astart', pg.actualStart], ['afinish', pg.actualFinish], ['fc', pg.forecastFinish], ['bstart', t.schedule.bl.bStart], ['bfinish', t.schedule.bl.bFinish], ['variance', t.schedule.bl.variance], ['resp', t.milestones.responsible], ['phase', t.milestones.phase], ...(data.canCost ? [['cost', t.res.cols.cost]] : []), ['item', t.pc1.ws.item], ['weight', t.pc1.ws.weight]] as [keyof typeof cols, string][]).map(([k, l]) => (
              <DropdownMenuCheckboxItem key={k} checked={cols[k]} onCheckedChange={(v) => setCols((c) => ({ ...c, [k]: v === true }))} onSelect={(e) => e.preventDefault()}>{l}</DropdownMenuCheckboxItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
        <DropdownMenu>
          <DropdownMenuTrigger asChild><Button size="sm" variant={group === 'none' ? 'secondary' : 'subtle'} data-group={group}><Group className="size-3.5" />{group === 'none' ? xw.group : xw.groups[group]}<ChevronDown className="size-3" /></Button></DropdownMenuTrigger>
          <DropdownMenuContent align="start">{(['none', 'responsible', 'status', 'critical'] as GroupKey[]).map((g) => <DropdownMenuItem key={g} onSelect={() => setGroup(g)}>{xw.groups[g]}</DropdownMenuItem>)}</DropdownMenuContent>
        </DropdownMenu>
        <IconBtn label={collapsed.size ? w.expandAll : w.collapseAll} onClick={() => setCollapsed((c) => (c.size ? new Set() : new Set(kids.keys())))}><FolderTree /></IconBtn>
        <span className="mx-1 h-5 w-px bg-line" />
        <div role="radiogroup" aria-label={w.network} className="inline-flex h-7 items-center rounded-md border border-line bg-surface-2 p-0.5">
          {(['gantt', 'network'] as const).map((z) => <button key={z} type="button" role="radio" aria-checked={pane === z} onClick={() => setPane(z)} className={cn('h-full rounded px-2 text-xs font-medium', pane === z ? 'bg-surface text-fg shadow-sm' : 'text-fg-2 hover:text-fg')}>{w[z]}</button>)}
        </div>
        <IconBtn label={w.print} onClick={() => window.print()}><Printer /></IconBtn>
        <div role="radiogroup" aria-label={w.zoom} className="inline-flex h-7 items-center rounded-md border border-line bg-surface-2 p-0.5">
          {(['day', 'week', 'month'] as Zoom[]).map((z) => <button key={z} type="button" role="radio" aria-checked={zoom === z} onClick={() => setZoom(z)} className={cn('h-full rounded px-2 text-xs font-medium', zoom === z ? 'bg-surface text-fg shadow-sm' : 'text-fg-2 hover:text-fg')}>{w[z]}</button>)}
        </div>
        <Toggle on={show.critical} onClick={() => setShow((x) => ({ ...x, critical: !x.critical }))} icon={<GitBranch />} label={w.criticalPath} />
        <Toggle on={show.links} onClick={() => setShow((x) => ({ ...x, links: !x.links }))} icon={<Link2 />} label={w.links} />
        {data.currentBaseline && <Toggle on={show.baseline} onClick={() => setShow((x) => ({ ...x, baseline: !x.baseline }))} icon={<Baseline />} label={t.schedule.bl.showBaseline} />}
        {m.settings.dataDate && <Toggle on={show.dataDate} onClick={() => setShow((x) => ({ ...x, dataDate: !x.dataDate }))} icon={<CalendarClock />} label={w.dataDate} />}
        <div className="ms-auto flex items-center gap-1">
          {(data.schedule || (data.baselines?.length ?? 0) > 0) && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild><Button size="sm" variant={data.currentBaseline ? 'subtle' : 'ghost'}><Baseline className="size-3.5" />{data.currentBaseline ? fill(t.schedule.bl.current, { n: String(data.currentBaseline.number) }) : t.schedule.bl.none}<ChevronDown className="size-3" /></Button></DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                {data.canBaseline && <DropdownMenuItem disabled={!data.schedule} onSelect={() => { if (dirty) { toast(t.schedule.bl.saveFirst, 'danger'); return; } setBlDialog('set'); }}>{fill(t.schedule.bl.set, { n: String((data.baselines ?? []).reduce((n, b) => Math.max(n, b.number + 1), 0)) })}</DropdownMenuItem>}
                <DropdownMenuItem disabled={!(data.baselines?.length)} onSelect={() => setBlDialog('list')}>{t.schedule.bl.manage}</DropdownMenuItem>
                <DropdownMenuItem disabled={!data.currentBaseline} onSelect={() => setBlDialog('delays')}>{t.schedule.bl.delays}</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          )}
          <DropdownMenu>
            <DropdownMenuTrigger asChild><Button size="sm" variant="ghost"><Upload className="size-3.5" />{t.schedule.io.menu}<ChevronDown className="size-3" /></Button></DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {edit && <><DropdownMenuItem onSelect={() => setImporting(true)}><Upload className="size-4" />{t.schedule.io.import}</DropdownMenuItem><DropdownMenuSeparator /></>}
              <DropdownMenuLabel>{t.schedule.io.export}</DropdownMenuLabel>
              {(['xer', 'msp', 'xlsx', 'csv'] as const).map((k) => <DropdownMenuItem key={k} disabled={!m.rows.length || !result.ok} onSelect={() => doExport(k)}><Download className="size-4" />{t.schedule.io[k]}</DropdownMenuItem>)}
            </DropdownMenuContent>
          </DropdownMenu>
          <IconBtn label={w.settings} onClick={() => setSettingsOpen(true)}><Settings2 /></IconBtn>
          <IconBtn label={panel ? w.hideDetails : w.showDetails} onClick={() => setPanel((v) => !v)}>{panel ? <PanelBottomClose /> : <PanelBottomOpen />}</IconBtn>
          {editProgress && <Button size="sm" variant={dirty ? 'primary' : 'secondary'} onClick={() => void save()} disabled={!dirty || saving}><Save className="size-3.5" />{saving ? w.saving : edit ? w.saveNow : pg.saveProgress}{dirty && <span className="ms-1 size-1.5 rounded-full bg-on-accent" aria-label={w.unsavedN} />}</Button>}
        </div>
      </div>

      {!edit && <div className="border-b border-line bg-info-soft px-4 py-1.5 text-xs text-info">{editProgress ? pg.progressMode : w.readOnly}</div>}
      {!result.ok && (
        <div className="flex items-center gap-2 border-b border-line bg-danger-soft px-4 py-2 text-sm text-danger">
          <AlertTriangle className="size-4 shrink-0" />
          <span className="flex-1">{result.issues[0]?.code === 'cycle' ? w.loop : w.invalidNow}<span dir="ltr">{result.issues.flatMap((i) => i.activityIds.map((id) => byId.get(id)?.code ?? id)).join(' → ')}</span> · {(s.issues as Record<string, string>)[result.issues[0]?.code ?? ''] ?? ''}</span>
          <Button size="sm" variant="secondary" onClick={undo} disabled={!hist.past.length}><Undo2 className="size-3.5" />{w.undo.split(' ')[0]}</Button>
        </div>
      )}

      {dirty && edit && result.ok && savedResult?.ok && (() => {
        const fin = (r: Ok) => (m.settings.dataDate ? r.totals.forecastFinish : r.finish);
        const critOf = (r: Ok) => [...r.rows.values()].filter((x) => x.critical && !x.summary).length;
        const a = fin(savedResult); const b = fin(result); const d = Math.round((Date.parse(b) - Date.parse(a)) / DAY);
        return (
          <div className="flex flex-wrap items-center gap-3 border-b border-warning/40 bg-warning-soft/40 px-4 py-1.5 text-xs" role="status">
            <span className="font-semibold text-warning">{t.cal.whatIf}</span>
            <span>{d === 0 ? t.cal.whatIfSame : <>{fill(t.cal.whatIfFinish, { a: fmt.date(a), b: fmt.date(b) })} <b className={d > 0 ? 'text-danger' : 'text-success'}>({d > 0 ? '+' : ''}{fmt.num(d)})</b></>}</span>
            <span className="text-fg-2">{fill(t.cal.whatIfCrit, { a: fmt.num(critOf(savedResult)), b: fmt.num(critOf(result)) })}</span>
            <Button size="sm" variant="ghost" className="ms-auto" onClick={() => setHist({ past: [], now: saved, future: [] })}>{t.cal.whatIfDiscard}</Button>
          </div>
        );
      })()}
      {m.rows.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-3 p-8 text-center">
          <span className="flex size-12 items-center justify-center rounded-full bg-accent-soft text-accent-text"><FolderTree className="size-6" /></span>
          <p className="text-base font-semibold" data-schedule-empty={edit ? 'editor' : 'viewer'}>{edit ? w.emptyTitle : w.emptyViewTitle}</p><p className="max-w-md text-sm text-fg-2">{edit ? w.emptyBody : w.emptyViewBody}</p>
          {edit && <div className="flex flex-wrap justify-center gap-2"><Button variant="primary" onClick={() => add('summary')}><FolderTree className="size-4" />{w.addSummary}</Button><Button variant="secondary" onClick={() => add('activity')}><Plus className="size-4" />{w.addActivity}</Button><Button variant="secondary" onClick={() => setImporting(true)}><Upload className="size-4" />{t.schedule.io.import}</Button><Button variant="ghost" onClick={() => setSettingsOpen(true)}><Settings2 className="size-4" />{w.settings}</Button></div>}
          {edit && <p className="text-xs text-fg-3">{t.schedule.io.formats}</p>}
        </div>
      ) : pane === 'network' ? (
        <NetworkView rows={rows.map((r) => ({ id: r.id, parentId: r.parentId, code: r.code, name: r.name, milestone: r.milestone, preds: r.preds }))} results={cur?.rows ?? new Map()} kids={kids} sel={sel} setSel={setSel} rtl={rtl} />
      ) : (
        <div ref={gridRef} tabIndex={0} onKeyDown={onKey} aria-label={s.activities} className="relative min-h-0 flex-1 overflow-auto bg-surface outline-none scroll-thin focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent">
          <div className="flex min-w-max">
            {/* grid */}
            <div className="sticky start-0 z-20 shrink-0 border-e border-line bg-surface" style={{ width: Math.max(leftW, gridMin(cols)) }}>
              <div className="sticky top-0 z-10 flex h-[46px] items-end border-b border-line bg-surface-2 text-2xs font-medium text-fg-2">
                <GridRow h={45} cols={cols} head>
                  <span>{s.code}</span><span>{s.name}</span><span className="text-end">{s.duration}</span>
                  {cols.start && <span>{s.es}</span>}{cols.finish && <span>{s.ef}</span>}{cols.ls && <span>{w.lateStart}</span>}{cols.lf && <span>{w.lateFinish}</span>}
                  {cols.float && <span className="text-end">{s.tf}</span>}{cols.ffloat && <span className="text-end">FF</span>}{cols.preds && <span>{s.predecessors}</span>}
                  {cols.pct && <span>{pg.actual}</span>}{cols.planned && <span className="text-end">{pg.planned}</span>}{cols.status && <span>{pg.status}</span>}
                  {cols.astart && <span>{pg.actualStart}</span>}{cols.afinish && <span>{pg.actualFinish}</span>}{cols.fc && <span>{pg.forecastFinish}</span>}
                  {cols.bstart && <span>{t.schedule.bl.bStart}</span>}{cols.bfinish && <span>{t.schedule.bl.bFinish}</span>}{cols.variance && <span className="text-end">{t.schedule.bl.variance}</span>}
                  {cols.resp && <span>{t.milestones.responsible}</span>}{cols.phase && <span>{t.milestones.phase}</span>}{cols.cost && <span className="text-end">{t.res.cols.cost}</span>}
                  {cols.item && <span>{xw.item}</span>}{cols.weight && <span className="text-end">{xw.weight}</span>}
                </GridRow>
              </div>
              {rows.map((r) => {
                if (r.id.startsWith('group:')) return <div key={r.id} data-group-row={r.id.slice(6)} className="flex items-center border-b border-line bg-surface-2 px-2 text-xs font-semibold text-fg-2" style={{ height: rowH }}>{r.name}</div>;
                const res = cur?.rows.get(r.id); const sum = kids.has(r.id); const lv = level.get(r.id) ?? 0; const isSel = r.id === sel;
                return (
                  <div key={r.id} onClick={() => { setSel(r.id); gridRef.current?.focus({ preventScroll: true }); }} onDoubleClick={() => edit && !sum && !r.milestone && setEditing({ id: r.id, field: 'dur' })} aria-selected={isSel}
                    className={cn('border-b border-line/70 text-[12.5px]', isSel ? 'bg-accent-soft' : sum ? 'bg-surface-2/70' : 'hover:bg-surface-2/60', (bad.has(r.id) || serverIssues.has(r.id)) && 'bg-danger-soft')}>
                    <GridRow h={rowH} cols={cols}>
                      <span className="truncate text-2xs text-fg-2" dir="ltr" onDoubleClick={(e) => { if (edit) { e.stopPropagation(); setEditing({ id: r.id, field: 'code' }); } }}>
                        {editing?.id === r.id && editing.field === 'code' ? <CellInput value={r.code} onDone={(v) => { setEditing(null); if (v?.trim() && !m.rows.some((x) => x.id !== r.id && x.code.toLowerCase() === v.trim().toLowerCase())) setRow(r.id, { code: v.trim() }); }} /> : r.code}
                      </span>
                      <span className="flex min-w-0 items-center gap-1" style={{ paddingInlineStart: lv * 14 }}>
                        {sum ? (
                          <button type="button" aria-label={collapsed.has(r.id) ? w.expandAll : w.collapseAll} onClick={(e) => { e.stopPropagation(); setCollapsed((c) => { const n = new Set(c); if (n.has(r.id)) n.delete(r.id); else n.add(r.id); return n; }); }} className="rounded p-0.5 hover:bg-surface-3">
                            {collapsed.has(r.id) ? <ChevronRight className="size-3.5 flip-rtl" /> : <ChevronDown className="size-3.5" />}
                          </button>
                        ) : r.milestone ? <Diamond className="size-3 shrink-0 text-accent" /> : <span className="w-[18px] shrink-0" />}
                        {editing?.id === r.id && editing.field === 'name'
                          ? <CellInput value={r.name} onDone={(v) => { setEditing(null); if (v !== null && v.trim()) setRow(r.id, { name: v.trim() }); }} />
                          : <span title={outOfScope(r.id) ? t.milestones.byOthers : undefined} className={cn('truncate', sum && 'font-semibold', res?.critical && show.critical && !sum && 'text-danger', outOfScope(r.id) && 'text-fg-3 italic')} onDoubleClick={(e) => { if (edit) { e.stopPropagation(); setEditing({ id: r.id, field: 'name' }); } }}>{r.name}</span>}
                      </span>
                      <span className="num text-end">
                        {editing?.id === r.id && editing.field === 'dur'
                          ? <CellInput num value={String(r.dur)} onDone={(v) => { setEditing(null); if (v !== null && Number(v) >= 1) setRow(r.id, { dur: Math.round(Number(v)) }); }} />
                          : r.milestone ? '—' : fmt.num(res && sum ? res.durationDays : r.dur)}
                      </span>
                      {cols.start && <span className="num truncate">{res ? fmt.date(res.earlyStart) : '—'}</span>}
                      {cols.finish && <span className="num truncate">{res ? fmt.date(res.earlyFinish) : '—'}</span>}
                      {cols.ls && <span className="num truncate text-fg-2">{fmt.date(res?.lateStart ?? null)}</span>}
                      {cols.lf && <span className="num truncate text-fg-2">{fmt.date(res?.lateFinish ?? null)}</span>}
                      {cols.float && <span className={cn('num text-end', res && !sum && (res.totalFloat ?? 0) <= 0 && 'font-semibold text-danger')}>{res && res.totalFloat !== null ? fmt.num(res.totalFloat) : '—'}</span>}
                      {cols.ffloat && <span className="num text-end text-fg-2">{res && res.freeFloat !== null ? fmt.num(res.freeFloat) : '—'}</span>}
                      {cols.preds && <span className="truncate text-2xs text-fg-2" dir="ltr">{r.preds.map((p) => `${byId.get(p.id)?.code ?? '?'}${p.type === 'FS' ? '' : p.type}${p.lag ? (p.lag > 0 ? '+' : '') + p.lag : ''}`).join(', ')}</span>}
                      {cols.pct && <span className="flex items-center gap-1"><span className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-3"><span className="block h-full rounded-full bg-accent" style={{ width: `${(res?.actualPct ?? 0) * 100}%` }} /></span><span className="num w-8 text-end text-2xs">{fmt.pct(res?.actualPct ?? 0)}</span></span>}
                      {cols.planned && <span className="num text-end text-2xs text-fg-2">{m.settings.dataDate ? fmt.pct(res?.plannedPct ?? 0) : '—'}</span>}
                      {cols.status && <span>{res && !sum && m.settings.dataDate ? <StatusChip st={res.status} /> : null}</span>}
                      {cols.astart && <span className="num truncate">{fmt.date(sum ? null : r.actualStart)}</span>}
                      {cols.afinish && <span className="num truncate">{fmt.date(sum ? null : r.actualFinish)}</span>}
                      {cols.fc && <span className="num truncate text-fg-2">{res ? fmt.date(res.forecastFinish) : '—'}</span>}
                      {cols.bstart && <span className="num truncate text-fg-2">{fmt.date(res?.baselineStart ?? null)}</span>}
                      {cols.bfinish && <span className="num truncate text-fg-2">{fmt.date(res?.baselineFinish ?? null)}</span>}
                      {cols.variance && <span className={cn('num text-end', (res?.finishVariance ?? 0) > 0 ? 'font-semibold text-danger' : (res?.finishVariance ?? 0) < 0 ? 'text-success' : 'text-fg-3')}>{res?.finishVariance === null || res?.finishVariance === undefined ? '—' : `${res.finishVariance > 0 ? '+' : ''}${fmt.num(res.finishVariance)}`}</span>}
                      {cols.resp && <span className="truncate text-2xs">{r.responsible ? t.milestones.responsibles[r.responsible] : ''}</span>}
                      {cols.phase && <span className={cn('truncate text-2xs', r.phase ? '' : 'text-fg-3')}>{(() => { const ph = phaseOf(r.id, byId); return ph ? t.milestones.phases[ph] : ''; })()}</span>}
                      {cols.cost && <span className={cn('num truncate text-end text-2xs', sum && 'font-semibold')} title={Object.entries(costs.get(r.id) ?? {}).map(([c, v]) => fmt.money(v, c)).join(' + ')}>{Object.entries(costs.get(r.id) ?? {}).map(([c, v]) => fmt.money(v, c)).join(' + ')}</span>}
                      {cols.item && <span className="truncate text-2xs" dir="ltr" data-item={r.contractItem ?? ''}>{sum ? '' : r.contractItem ?? ''}</span>}
                      {cols.weight && <span className="num truncate text-end text-2xs">{sum || r.milestone ? '' : m.settings.weightMode === 'manual' ? (r.weight === null ? '—' : fmt.qty(r.weight)) : costWeights?.[r.id] !== undefined ? fmt.pct(costWeights[r.id]!) : '—'}</span>}
                    </GridRow>
                  </div>
                );
              })}
              <Resizer onResize={(dx) => setLeftW((v) => Math.min(1000, Math.max(220, v + (rtl ? -dx : dx))))} />
            </div>

            <Gantt rows={rows} rowH={rowH} cur={cur} W={W} t0={t0} t1={t1} ppd={ppd} X={X} zoom={zoom} rtl={rtl} show={show} kids={kids} sel={sel} setSel={setSel} edit={edit} linkMode={edit && linkMode} onLink={link}
              dataDate={m.settings.dataDate} byId={byId} working={working}
              onResize={(id, newEf) => { const r = cur?.rows.get(id); if (!r) return; const n = Math.max(1, workDays(dn(r.earlyStart), newEf)); setRow(id, { dur: n }); toast(fill(w.resized, { n: fmt.num(n) })); }}
              onMove={(id, newEs) => { setRow(id, { constraint: { type: 'SNET', date: iso(newEs) } }); toast(fill(w.moved, { date: fmt.date(iso(newEs)) })); }} />
          </div>
        </div>
      )}

      {panel && a && m.rows.length > 0 && (
        <Details a={a} r={cur?.rows.get(a.id)} sum={kids.has(a.id)} succs={succs.get(a.id) ?? []} byId={byId} rows={m.rows} kids={kids} edit={edit} editProgress={editProgress} dataDate={m.settings.dataDate} scope={scope} resources={data.resources ?? []} canCost={Boolean(data.canCost)} calendar={m.settings} costShare={costWeights?.[a.id] ?? null}
          onChange={(patch) => setRow(a.id, patch)} onGo={(id) => setSel(id)} />
      )}
      {m.rows.length > 0 && <p className="hidden border-t border-line bg-surface px-4 py-1 text-2xs text-fg-3 lg:block">{w.keyboard}</p>}

      {blDialog === 'set' && <SetBaselineDialog open onOpenChange={(o) => !o && setBlDialog(null)} projectId={projectId} next={(data.baselines ?? []).reduce((n, b) => Math.max(n, b.number + 1), 0)} />}
      {blDialog === 'list' && <BaselinesDialog open onOpenChange={(o) => !o && setBlDialog(null)} projectId={projectId} baselines={data.baselines ?? []} canManage={Boolean(data.canBaseline)}
        plan={saved.rows.map((r) => { const x = cur?.rows.get(r.id); return { id: r.id, code: r.code, name: r.name, start: x?.earlyStart ?? m.settings.startDate, finish: x?.earlyFinish ?? m.settings.startDate, duration: r.dur, milestone: r.milestone, summary: kids.has(r.id), preds: r.preds.map((p) => ({ id: p.id, type: p.type, lagDays: p.lag })) }; })} />}
      {viewName !== null && (
        <Dialog open onOpenChange={(o) => { if (!o) setViewName(null); }}>
          <DialogContent title={t.cal.viewSave} closeLabel={t.common.close}>
            <form className="flex flex-col gap-3 p-4" onSubmit={async (e) => { e.preventDefault(); const name = viewName.trim(); if (!name) return; const next = [...(views.data?.value ?? []).filter((x) => x.name !== name), { name, cols, filter, zoom, show }].slice(-20); await api('PUT', '/company-core/me/settings/pc.schedule.views', { body: { value: next } }); invalidate('me-settings'); toast(t.cal.viewSaved); setViewName(null); }}>
              <TextField label={t.cal.viewName} value={viewName} onChange={setViewName} maxLength={60} autoFocus />
              <div className="flex justify-end gap-2"><Button variant="secondary" type="button" onClick={() => setViewName(null)}>{t.common.cancel}</Button><Button variant="primary" type="submit" disabled={!viewName.trim()}>{t.common.save}</Button></div>
            </form>
          </DialogContent>
        </Dialog>
      )}
      {cur && <PrintSheet entityId={entityId} title={`${project.code} — ${project.name} · ${s.title}`} sub={fill(w.printSub, { d: fmt.date(m.settings.dataDate), p: fmt.date(today()) })} rows={rows} kids={kids} level={level} results={cur.rows} dataDate={m.settings.dataDate}
        legend={{ critical: w.legendCritical, normal: w.legendNormal, summary: w.legendSummary, dataDate: w.legendDataDate }}
        cols={[
          { key: 'code', title: s.code, value: (id) => byId.get(id)?.code ?? '' },
          { key: 'name', title: s.name, value: (id) => byId.get(id)?.name ?? '' },
          { key: 'dur', title: s.duration, num: true, value: (id) => { const r = cur.rows.get(id); return r && !byId.get(id)?.milestone ? fmt.num(r.durationDays) : ''; } },
          { key: 'start', title: s.es, value: (id) => fmt.date(cur.rows.get(id)?.earlyStart ?? null) },
          { key: 'finish', title: s.ef, value: (id) => fmt.date(cur.rows.get(id)?.earlyFinish ?? null) },
          { key: 'tf', title: s.tf, num: true, value: (id) => { const r = cur.rows.get(id); return r && !r.summary && r.totalFloat !== null ? fmt.num(r.totalFloat) : ''; } },
          ...(m.settings.dataDate ? [{ key: 'pct', title: t.schedule.pg.actual, num: true, value: (id: string) => fmt.pct(cur.rows.get(id)?.actualPct ?? 0) }] : []),
          ...(data.currentBaseline ? [{ key: 'var', title: t.schedule.bl.variance, num: true, value: (id: string) => { const v = cur.rows.get(id)?.finishVariance; return v === null || v === undefined ? '' : `${v > 0 ? '+' : ''}${fmt.num(v)}`; } }] : []),
        ]} />}
      {dcmaOpen && <DcmaDialog m={m} kids={kids} baseline={baselineDates} onClose={() => setDcmaOpen(false)} onGo={(id) => { setSel(id); setDcmaOpen(false); }} />}
      {blDialog === 'delays' && <DelaysDialog open onOpenChange={(o) => !o && setBlDialog(null)} onGo={(id) => setSel(id)} rows={m.rows.flatMap((r) => { const x = cur?.rows.get(r.id); return x ? [{ id: r.id, code: r.code, name: r.name, r: x }] : []; })} />}
      {edit && <ImportDialog open={importing} onOpenChange={setImporting} existing={m.rows.length} start={m.settings.startDate} calendar={m.settings.calendar} onApply={applyImport} />}
      <SettingsDialog open={settingsOpen} onOpenChange={setSettingsOpen} value={m.settings} edit={edit} onSave={(st) => commit({ ...m, settings: st })} />
    </div>
  );
}

/* ---------------------------------------------------------------- small parts */

function StatusChip({ st }: { st: ScheduledActivity['status'] }) {
  const { t } = useT();
  const tone = st === 'done' ? 'bg-success-soft text-success' : st === 'late' || st === 'late-start' ? 'bg-danger-soft text-danger' : st === 'complete-no-finish' ? 'bg-warning-soft text-warning' : st === 'in-progress' ? 'bg-info-soft text-info' : 'bg-neutral-soft text-fg-2';
  return <span className={cn('inline-flex h-5 max-w-full items-center truncate rounded-full px-2 text-2xs font-medium', tone)}>{t.schedule.pg.statuses[st]}</span>;
}

function Stat({ label, value }: { label: string; value: ReactNode }) {
  return <div className="leading-tight"><div className="text-2xs text-fg-2">{label}</div><div className="num text-sm font-semibold">{value}</div></div>;
}
function IconBtn({ label, onClick, disabled, children }: { label: string; onClick: () => void; disabled?: boolean; children: ReactNode }) {
  return <Tooltip content={label}><button type="button" aria-label={label} onClick={onClick} disabled={disabled} className="inline-flex size-7 items-center justify-center rounded-md text-fg-2 hover:bg-surface-2 hover:text-fg disabled:opacity-40 [&_svg]:size-4">{children}</button></Tooltip>;
}
function Toggle({ on, onClick, icon, label }: { on: boolean; onClick: () => void; icon: ReactNode; label: string }) {
  return <Tooltip content={label}><button type="button" aria-pressed={on} aria-label={label} onClick={onClick} className={cn('inline-flex size-7 items-center justify-center rounded-md [&_svg]:size-4', on ? 'bg-accent-soft text-accent-text' : 'text-fg-2 hover:bg-surface-2')}>{icon}</button></Tooltip>;
}
/* the grid never squeezes its columns: it is at least as wide as the columns shown */
function gridMin(cols: Record<string, boolean>) {
  const w: Record<string, number> = { start: 80, finish: 80, ls: 80, lf: 80, float: 40, ffloat: 40, preds: 110, pct: 84, planned: 48, status: 96, astart: 80, afinish: 80, fc: 80, bstart: 80, bfinish: 80, variance: 52, resp: 76, phase: 76, cost: 110, item: 80, weight: 56 };
  if (typeof window !== 'undefined' && window.innerWidth < 768) return 0;
  return 68 + 170 + 46 + Object.entries(cols).reduce((n, [k, on]) => n + (on ? (w[k] ?? 0) + 8 : 0), 0) + 40;
}

function GridRow({ children, h, cols, head }: { children: ReactNode; h: number; cols: Record<string, boolean>; head?: boolean }) {
  const tpl = ['68px', 'minmax(170px,1fr)', '46px', cols.start && '80px', cols.finish && '80px', cols.ls && '80px', cols.lf && '80px', cols.float && '40px', cols.ffloat && '40px', cols.preds && '110px',
    cols.pct && '84px', cols.planned && '48px', cols.status && '96px', cols.astart && '80px', cols.afinish && '80px', cols.fc && '80px', cols.bstart && '80px', cols.bfinish && '80px', cols.variance && '52px', cols.resp && '76px', cols.phase && '76px', cols.cost && '110px', cols.item && '80px', cols.weight && '56px'].filter(Boolean).join(' ');
  return <div className={cn('grid items-center gap-2 px-2', head && 'pb-1.5')} style={{ gridTemplateColumns: tpl, height: h }}>{children}</div>;
}
function CellInput({ value, onDone, num }: { value: string; onDone: (v: string | null) => void; num?: boolean }) {
  const [v, setV] = useState(value);
  return (
    <input autoFocus value={v} inputMode={num ? 'numeric' : undefined} onChange={(e) => setV(e.target.value)} onBlur={() => onDone(v)} onClick={(e) => e.stopPropagation()} onFocus={(e) => e.target.select()}
      onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Enter') onDone(v); if (e.key === 'Escape') onDone(null); }}
      className={cn('h-6 w-full rounded border border-accent bg-surface px-1 text-[12.5px] outline-none', num && 'num text-end')} />
  );
}
function Resizer({ onResize }: { onResize: (dx: number) => void }) {
  const start = useRef<number | null>(null);
  return (
    <div role="separator" aria-orientation="vertical" className="absolute inset-y-0 end-[-3px] z-30 w-1.5 cursor-col-resize hover:bg-accent/40"
      onPointerDown={(e) => { start.current = e.clientX; (e.target as HTMLElement).setPointerCapture(e.pointerId); }}
      onPointerMove={(e) => { if (start.current === null) return; onResize(e.clientX - start.current); start.current = e.clientX; }}
      onPointerUp={() => { start.current = null; }} />
  );
}

/* ---------------------------------------------------------------- Gantt */

function Gantt({ rows, rowH, cur, W, t0, t1, ppd, X, zoom, rtl, show, kids, sel, setSel, edit, linkMode, onLink, dataDate, byId, working, onResize, onMove }: {
  rows: Row[]; rowH: number; cur: Ok | null; W: number; t0: number; t1: number; ppd: number; X: (d: number, w?: number) => number; zoom: Zoom; rtl: boolean;
  show: { critical: boolean; links: boolean; dataDate: boolean; baseline: boolean }; kids: Map<string, string[]>; sel: string | null; setSel: (id: string) => void; edit: boolean;
  dataDate: string | null; byId: Map<string, Row>; working: (d: number) => boolean; onResize: (id: string, newEf: number) => void; onMove: (id: string, newEs: number) => void;
  linkMode: boolean; onLink: (fromId: string, toId: string) => void;
}) {
  const { t, fmt } = useT();
  const { lang } = usePrefs();
  const ticks = useMemo(() => {
    const cal = lang === 'fa' ? 'fa-IR-u-ca-persian' : lang === 'fr' ? 'fr-FR' : 'en-GB';
    const mf = new Intl.DateTimeFormat(cal, { month: 'short', year: '2-digit', timeZone: 'UTC' });
    const df = new Intl.DateTimeFormat(cal, { day: 'numeric', timeZone: 'UTC' });
    const months: { d: number; label: string }[] = []; const minor: { d: number; label: string }[] = [];
    let prev = '';
    for (let d = t0; d <= t1; d++) {
      const date = new Date(d * DAY); const mo = mf.format(date);
      if (mo !== prev) { months.push({ d, label: mo }); prev = mo; }
      if (zoom === 'day' || (zoom === 'week' && date.getUTCDay() === 6)) minor.push({ d, label: df.format(date) });
    }
    return { months, minor };
  }, [t0, t1, zoom, lang]);
  const yOf = new Map(rows.map((a, i) => [a.id, i * rowH + rowH / 2]));
  const H = rows.length * rowH;
  const [drag, setDrag] = useState<{ id: string; mode: 'end' | 'move'; x0: number; dx: number } | null>(null);
  const days = (dx: number) => Math.round((rtl ? -dx : dx) / ppd);
  /* F-002: in link mode a drag from a bar draws a line; dropped on another bar it links them finish to start */
  const boxRef = useRef<HTMLDivElement>(null);
  const [linking, setLinking] = useState<{ id: string; x0: number; y0: number; x: number; y: number } | null>(null);
  const at = (e: RPointerEvent) => { const b = boxRef.current!.getBoundingClientRect(); return { x: e.clientX - b.left, y: e.clientY - b.top }; };
  const linkPointer = (id: string) => ({
    onPointerDown: (e: RPointerEvent) => { e.stopPropagation(); setSel(id); (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); const p = at(e); setLinking({ id, x0: p.x, y0: p.y, ...p }); },
    onPointerMove: (e: RPointerEvent) => { if (linking && linking.id === id) setLinking({ ...linking, ...at(e) }); },
    onPointerUp: (e: RPointerEvent) => {
      if (linking && linking.id === id) {
        (e.currentTarget as HTMLElement).releasePointerCapture?.(e.pointerId);
        const target = (document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null)?.closest('[data-bar-id]')?.getAttribute('data-bar-id');
        if (target && target !== id) onLink(id, target);
      }
      setLinking(null);
    },
  });
  const pointer = (id: string, mode: 'end' | 'move') => (linkMode ? (mode === 'move' ? linkPointer(id) : {}) : edit ? {
    onPointerDown: (e: RPointerEvent) => { e.stopPropagation(); setSel(id); (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); setDrag({ id, mode, x0: e.clientX, dx: 0 }); },
    onPointerMove: (e: RPointerEvent) => { if (drag && drag.id === id) setDrag({ ...drag, dx: e.clientX - drag.x0 }); },
    onPointerUp: () => { if (drag && drag.id === id) { const r = cur?.rows.get(id); const n = days(drag.dx); if (r && n !== 0) { if (drag.mode === 'end') onResize(id, dn(r.earlyFinish) + n); else onMove(id, dn(r.earlyStart) + n); } } setDrag(null); },
  } : { onPointerDown: () => setSel(id) });
  return (
    <div className="relative shrink-0" style={{ width: W }}>
      <div className="sticky top-0 z-10 h-[46px] border-b border-line bg-surface-2" style={{ width: W }}>
        {ticks.months.map((mo) => <span key={mo.d} className="absolute top-0 h-6 border-s border-line px-1.5 pt-1 text-2xs font-medium text-fg-2" style={{ insetInlineStart: (mo.d - t0) * ppd }}>{mo.label}</span>)}
        {ticks.minor.map((mo) => <span key={mo.d} className="num absolute bottom-0 h-5 border-s border-line/60 px-1 text-[10px] text-fg-3" style={{ insetInlineStart: (mo.d - t0) * ppd }}>{mo.label}</span>)}
      </div>
      <div ref={boxRef} className="relative" style={{ height: H, width: W }} data-link-mode={linkMode ? 'on' : 'off'}>
        {linking && <svg className="pointer-events-none absolute inset-0 z-[9]" width={W} height={H} aria-hidden><line x1={linking.x0} y1={linking.y0} x2={linking.x} y2={linking.y} stroke="var(--accent)" strokeWidth={1.5} strokeDasharray="4 3" /></svg>}
        {zoom === 'day' && Array.from({ length: t1 - t0 }, (_, i) => t0 + i).filter((d) => !working(d)).map((d) => <span key={d} className="absolute inset-y-0 bg-surface-2" style={{ insetInlineStart: (d - t0) * ppd, width: ppd }} />)}
        {ticks.months.map((mo) => <span key={mo.d} className="absolute inset-y-0 w-px bg-line/60" style={{ insetInlineStart: (mo.d - t0) * ppd }} />)}
        {rows.map((r, i) => <div key={r.id} onClick={() => setSel(r.id)} className={cn('absolute inset-x-0 border-b border-line/50', r.id === sel && 'bg-accent-soft/60')} style={{ top: i * rowH, height: rowH }} />)}
        {show.dataDate && dataDate && <span className="absolute inset-y-0 z-[5] border-s-2 border-dashed border-info" style={{ insetInlineStart: (dn(dataDate) - t0) * ppd }}><span className="absolute top-1 ms-1 whitespace-nowrap rounded bg-info px-1 text-[10px] text-white">{t.schedule.ws.dataDate}</span></span>}
        {show.links && cur && (
          <svg className="pointer-events-none absolute inset-0 z-[6] overflow-visible" width={W} height={H} aria-hidden>
            <defs><marker id="pax-arr" viewBox="0 0 6 6" refX="5" refY="3" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0,0 L6,3 L0,6 z" fill="var(--fg-2)" /></marker></defs>
            {rows.flatMap((r) => r.preds.map((p) => {
              const ya = yOf.get(r.id); const yp = yOf.get(p.id); const ra = cur.rows.get(r.id); const rp = cur.rows.get(p.id);
              if (ya === undefined || yp === undefined || !ra || !rp) return null;
              const fromEnd = p.type === 'FS' || p.type === 'FF' || p.type === 'FSM'; const toEnd = p.type === 'FF' || p.type === 'SF';
              const xf = fromEnd ? X(dn(rp.earlyFinish) + 1) : X(dn(rp.earlyStart));
              const xt = toEnd ? X(dn(ra.earlyFinish) + 1) : X(dn(ra.earlyStart));
              const d = rtl ? -1 : 1; const c = show.critical && ra.critical && rp.critical;
              return <path key={`${p.id}-${r.id}`} d={`M${xf},${yp} H${xf + d * 6} V${ya} H${xt - d * 2}`} fill="none" stroke={c ? 'var(--danger)' : 'var(--line-strong)'} strokeWidth={c ? 1.4 : 1} markerEnd="url(#pax-arr)" />;
            }))}
          </svg>
        )}
        {cur && rows.map((r, i) => {
          const res = cur.rows.get(r.id); if (!res) return null;
          const sum = kids.has(r.id); let es = dn(res.earlyStart); let ef = dn(res.earlyFinish);
          if (drag?.id === r.id) { const n = days(drag.dx); if (drag.mode === 'end') ef = Math.max(es, ef + n); else { es += n; ef += n; } }
          const wid = Math.max(ppd, (ef - es + 1) * ppd); const x = X(es, wid);
          const crit = show.critical && res.critical && !sum;
          return (
            <div key={r.id} className="absolute z-[7]" style={{ top: i * rowH, height: rowH, insetInlineStart: 0, width: W }}>
              {show.baseline && res.baselineStart && res.baselineFinish && !r.milestone && (() => { const bs = dn(res.baselineStart); const bf = dn(res.baselineFinish); const bw = Math.max(ppd, (bf - bs + 1) * ppd); return <span className="absolute h-1 rounded-full bg-fg-3/80" style={{ left: X(bs, bw), width: bw, top: rowH - 6 }} title={`${t.schedule.bl.bFinish}: ${fmt.date(res.baselineFinish)}`} />; })()}
              {show.baseline && r.milestone && res.baselineFinish && <span className="absolute size-2 rotate-45 border border-fg-3" style={{ left: X(dn(res.baselineFinish)) - 4, top: rowH - 9 }} title={`${t.schedule.bl.bFinish}: ${fmt.date(res.baselineFinish)}`} />}
              {dataDate && !sum && !r.milestone && (res.forecastStart !== res.earlyStart || res.forecastFinish !== res.earlyFinish) && (() => { const fs = dn(res.forecastStart); const ff = dn(res.forecastFinish); const fw = Math.max(ppd, (ff - fs + 1) * ppd); return <span className="absolute h-[3px] rounded-full bg-warning" style={{ left: X(fs, fw), width: fw, top: 2 }} title={`${t.schedule.pg.forecastFinish}: ${fmt.date(res.forecastFinish)}`} />; })()}
              {r.milestone && !sum ? (
                <span data-bar-id={r.id} {...(linkMode ? linkPointer(r.id) : {})} className={cn('absolute size-3 rotate-45 border border-surface', linkMode && 'cursor-crosshair')} style={{ left: X(es) - 6, top: rowH / 2 - 7, background: crit ? 'var(--danger)' : 'var(--fg)' }} title={`${r.name}${fmt.sep}${fmt.date(res.earlyFinish)}`} />
              ) : sum ? (
                <span className="absolute h-2 rounded-sm bg-fg/80" style={{ left: x, width: wid, top: rowH / 2 - 5 }} title={`${r.name}${fmt.sep}${fmt.date(res.earlyStart)} → ${fmt.date(res.earlyFinish)}`} />
              ) : (
                <span data-bar-id={r.id} {...pointer(r.id, 'move')} title={`${r.code}${fmt.sep}${r.name}${fmt.sep}${fmt.date(iso(es))} → ${fmt.date(iso(ef))}${byId.get(r.id)?.constraint ? `${fmt.sep}${byId.get(r.id)!.constraint!.type}` : ''}`}
                  className={cn('group absolute touch-none overflow-hidden rounded-[4px] shadow-sm', linkMode ? 'cursor-crosshair' : edit ? 'cursor-grab active:cursor-grabbing' : 'cursor-default', r.id === sel && 'ring-2 ring-accent ring-offset-1 ring-offset-surface')}
                  style={{ left: x, width: wid, top: rowH / 2 - 7, height: 14, background: crit ? 'color-mix(in oklab, var(--danger) 35%, var(--surface))' : 'color-mix(in oklab, var(--accent) 35%, var(--surface))' }}>
                  <span className="absolute inset-y-0 start-0" style={{ width: `${(res.actualPct ?? 0) * 100}%`, background: crit ? 'var(--danger)' : 'var(--accent)' }} />
                  {edit && !linkMode && <span {...pointer(r.id, 'end')} className="absolute inset-y-0 end-0 w-2 cursor-ew-resize bg-black/20 opacity-0 group-hover:opacity-100" />}
                </span>
              )}
              {!sum && zoom !== 'month' && <span className="pointer-events-none absolute whitespace-nowrap text-[10.5px] text-fg-2" style={{ left: rtl ? undefined : x + wid + 6, right: rtl ? W - x + 6 : undefined, top: rowH / 2 - 8 }}>{r.milestone ? fmt.date(res.earlyFinish) : r.name}</span>}
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------- details panel */

function Details({ a, r, sum, succs, byId, rows, kids, edit, editProgress, dataDate, scope, resources, canCost, calendar, costShare, onChange, onGo }: {
  a: Row; r?: ScheduledActivity; sum: boolean; succs: { id: string; type: Rel; lag: number }[]; byId: Map<string, Row>; rows: Row[]; kids: Map<string, string[]>; edit: boolean; editProgress: boolean; dataDate: string | null; scope: string[];
  resources: ResourceView[]; canCost: boolean; calendar: Settings; costShare: number | null;
  onChange: (p: Partial<Row>) => void; onGo: (id: string) => void;
}) {
  const { t, fmt } = useT();
  const s = t.schedule; const w = t.schedule.ws;
  const [newPred, setNewPred] = useState('');
  const field = (label: string, value: ReactNode) => <div className="min-w-0"><dt className="text-2xs text-fg-2">{label}</dt><dd className="num truncate text-sm">{value}</dd></div>;
  const ms = t.milestones;
  const parentPhase = a.parentId ? phaseOf(a.parentId, byId) : null;
  const phase = a.phase ?? parentPhase;
  const others = phase !== null && !scope.includes(phase);
  const sel = 'h-7 max-w-full rounded-lg border border-line-input bg-surface px-1.5 text-sm';
  return (
    <div className="h-[240px] shrink-0 border-t border-line bg-surface">
      <Tabs defaultValue="general" className="flex h-full flex-col">
        <div className="flex items-center gap-3 border-b border-line px-3">
          <div className="flex min-w-0 items-center gap-2 py-1.5"><span className="text-xs text-fg-2" dir="ltr">{a.code}</span><span className="truncate text-sm font-semibold">{a.name}</span>
            {r?.critical && !sum && <span className="rounded-full bg-danger-soft px-2 text-2xs font-medium text-danger">{w.critical}</span>}
            {a.milestone && <span className="rounded-full bg-accent-soft px-2 text-2xs font-medium text-accent-text">{s.milestone}</span>}
            {others && <span className="rounded-full bg-surface-3 px-2 text-2xs font-medium text-fg-2">{ms.byOthers}</span>}</div>
          <TabsList className="ms-auto">
            <TabsTrigger value="general">{w.general}</TabsTrigger>
            {!sum && <TabsTrigger value="progress">{t.schedule.pg.tab}</TabsTrigger>}
            {!sum && <TabsTrigger value="rel" count={a.preds.length + succs.length}>{w.relationships}</TabsTrigger>}
            {!sum && !a.milestone && <TabsTrigger value="res" count={a.res.length}>{t.res.detailTab}</TabsTrigger>}
          </TabsList>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto p-3 scroll-thin">
          <TabsContent value="general">
            <dl className="grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-4 lg:grid-cols-6">
              <div><dt className="text-2xs text-fg-2">{w.durationWd}</dt><dd>{sum || a.milestone || !edit ? <span className="num text-sm">{r ? fmt.num(sum ? r.durationDays : a.dur) : '—'}</span> : <input type="number" min={1} value={a.dur} onChange={(e) => onChange({ dur: Math.max(1, Number(e.target.value) || 1) })} className="num h-7 w-20 rounded-lg border border-line-input bg-surface px-2 text-sm" />}</dd></div>
              {field(s.es, r ? fmt.date(r.earlyStart) : '—')}
              {field(s.ef, r ? fmt.date(r.earlyFinish) : '—')}
              {field(w.lateStart, fmt.date(r?.lateStart ?? null))}
              {field(w.lateFinish, fmt.date(r?.lateFinish ?? null))}
              {field(w.floats, r ? `${r.totalFloat === null ? '—' : fmt.num(r.totalFloat)} / ${r.freeFloat === null ? '—' : fmt.num(r.freeFloat)}` : '—')}
              {field(w.wbs, <span dir="ltr">{r?.wbs ?? '—'}</span>)}
              <div><dt className="text-2xs text-fg-2">{w.constraint}</dt><dd className="flex items-center gap-1 text-sm">{a.constraint ? <><span dir="ltr">{a.constraint.type}</span> {fmt.date(a.constraint.date)} {edit && <button type="button" className="text-xs text-accent-text" onClick={() => onChange({ constraint: null })}>{w.removeConstraint}</button>}</> : '—'}</dd></div>
              <div className="min-w-0"><dt className="text-2xs text-fg-2">{ms.responsible}</dt><dd className="text-sm">{edit
                ? <select value={a.responsible ?? ''} onChange={(e) => onChange({ responsible: (e.target.value || null) as Responsible | null })} aria-label={ms.responsible} className={sel}><option value="">—</option>{RESPONSIBLES.map((k) => <option key={k} value={k}>{ms.responsibles[k]}</option>)}</select>
                : a.responsible ? ms.responsibles[a.responsible] : '—'}</dd></div>
              <div className="min-w-0"><dt className="text-2xs text-fg-2">{ms.phase}</dt><dd className="text-sm">{edit
                ? <select value={a.phase ?? ''} onChange={(e) => onChange({ phase: (e.target.value || null) as Phase | null })} aria-label={ms.phase} className={sel}><option value="">{parentPhase ? fill(ms.inherited, { p: ms.phases[parentPhase] }) : '—'}</option>{PHASES.map((k) => <option key={k} value={k}>{ms.phases[k]}{scope.includes(k) ? '' : ' ✕'}</option>)}</select>
                : phase ? (a.phase ? ms.phases[phase] : fill(ms.inherited, { p: ms.phases[phase] })) : '—'}</dd></div>
              {!sum && (calendar.calendars.length > 0 || a.calendarId) && <div className="min-w-0"><dt className="text-2xs text-fg-2">{t.cal.activityCalendar}</dt><dd className="text-sm">{edit
                ? <select value={a.calendarId ?? ''} onChange={(e) => onChange({ calendarId: e.target.value || null })} aria-label={t.cal.activityCalendar} className={sel}><option value="">{t.cal.projectCalendar}</option>{calendar.calendars.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
                : calendar.calendars.find((c) => c.id === a.calendarId)?.name ?? t.cal.projectCalendar}</dd></div>}
              {!sum && !a.milestone && calendar.weightMode !== 'duration' && <div className="min-w-0"><dt className="text-2xs text-fg-2">{t.cal.weight}</dt><dd className="text-sm">{calendar.weightMode === 'manual' && edit
                ? <input type="number" min={0} step="any" value={a.weight ?? ''} onChange={(e) => onChange({ weight: e.target.value === '' ? null : Math.max(0, Number(e.target.value)) })} aria-label={t.cal.weight} className="num h-7 w-24 rounded-lg border border-line-input bg-surface px-2 text-sm" />
                : <span className="num">{calendar.weightMode === 'manual' ? (a.weight === null ? '—' : fmt.qty(a.weight)) : costShare === null ? '—' : fmt.pct(costShare)}</span>}</dd></div>}
              {!a.milestone && <div className="min-w-0"><dt className="text-2xs text-fg-2">{t.pc1.ws.item}</dt><dd className="text-sm">{edit
                ? <input value={a.contractItem ?? ''} maxLength={60} dir="ltr" onChange={(e) => onChange({ contractItem: e.target.value || null })} aria-label={t.pc1.ws.item} className="h-7 w-28 rounded-lg border border-line-input bg-surface px-2 text-sm" />
                : <span dir="ltr">{a.contractItem ?? '—'}</span>}</dd></div>}
              <div className="col-span-2 min-w-0 sm:col-span-4 lg:col-span-6"><dt className="text-2xs text-fg-2">{t.pc1.ws.note}</dt><dd className="text-sm">{edit
                ? <input value={a.note ?? ''} maxLength={2000} onChange={(e) => onChange({ note: e.target.value || null })} aria-label={t.pc1.ws.note} className="h-7 w-full rounded-lg border border-line-input bg-surface px-2 text-sm" />
                : <span className="whitespace-pre-wrap">{a.note ?? '—'}</span>}</dd></div>
              {!sum && edit && <div><dt className="text-2xs text-fg-2">{s.milestone}</dt><dd><label className="inline-flex items-center gap-2 text-sm"><input type="checkbox" checked={a.milestone} onChange={(e) => onChange({ milestone: e.target.checked, kind: e.target.checked ? 'finish' : null, dur: e.target.checked ? 0 : Math.max(1, a.dur || 1) })} />{s.milestone}</label></dd></div>}
            </dl>
          </TabsContent>
          {!sum && (
            <TabsContent value="progress">
              <ProgressPanel a={a} r={r} edit={editProgress} plan={edit} dataDate={dataDate} onChange={onChange} />
            </TabsContent>
          )}
          {!sum && !a.milestone && (
            <TabsContent value="res">
              <AssignPanel a={a} r={r} edit={edit} resources={resources} canCost={canCost} calendar={calendar} onChange={onChange} />
            </TabsContent>
          )}
          {!sum && (
            <TabsContent value="rel">
              <div className="grid gap-4 md:grid-cols-2">
                <RelList title={w.predecessors} items={a.preds} byId={byId} onGo={onGo}
                  onType={edit ? (id, type) => onChange({ preds: a.preds.map((p) => (p.id === id ? { ...p, type } : p)) }) : undefined}
                  onLag={edit ? (id, lag) => onChange({ preds: a.preds.map((p) => (p.id === id ? { ...p, lag } : p)) }) : undefined}
                  onRemove={edit ? (id) => onChange({ preds: a.preds.filter((p) => p.id !== id) }) : undefined}
                  add={edit && (
                    <div className="mt-2 flex items-center gap-1.5">
                      <select value={newPred} onChange={(e) => setNewPred(e.target.value)} aria-label={w.addPred} className="h-7 flex-1 rounded-lg border border-line-input bg-surface px-1.5 text-xs">
                        <option value="">{w.addPred}</option>
                        {rows.filter((x) => !kids.has(x.id) && x.id !== a.id && !a.preds.some((p) => p.id === x.id)).map((x) => <option key={x.id} value={x.id}>{x.code} · {x.name}</option>)}
                      </select>
                      <Button size="sm" variant="secondary" disabled={!newPred} onClick={() => { onChange({ preds: [...a.preds, { id: newPred, type: 'FS', lag: 0 }] }); setNewPred(''); }}><Plus className="size-3.5" /></Button>
                    </div>
                  )} />
                <RelList title={w.successors} items={succs} byId={byId} onGo={onGo} />
              </div>
            </TabsContent>
          )}
        </div>
      </Tabs>
    </div>
  );
}

function ProgressPanel({ a, r, edit, plan, dataDate, onChange }: { a: Row; r?: ScheduledActivity; edit: boolean; plan: boolean; dataDate: string | null; onChange: (p: Partial<Row>) => void }) {
  const { t, fmt } = useT();
  const pg = t.schedule.pg;
  const pct = a.actualFinish ? 100 : a.progress;
  const bad = (d: string | null) => Boolean(d && dataDate && d > dataDate);
  if (!dataDate) return <p className="text-sm text-fg-2">{pg.setDataDate}</p>;
  const date = (label: string, v: string | null, set: (v: string | null) => void) => (
    <div><dt className="text-2xs text-fg-2">{label}</dt><dd className="flex items-center gap-1">
      {edit ? <input type="date" aria-label={label} value={v ?? ''} max={dataDate} onChange={(e) => set(e.target.value || null)} className={cn('num h-7 rounded-md border bg-surface px-2 text-sm', bad(v) ? 'border-danger' : 'border-line-input')} dir="ltr" /> : <span className="num text-sm">{fmt.date(v)}</span>}
      {edit && !v && <button type="button" className="text-2xs text-accent-text" onClick={() => set(dataDate)}>{pg.fillToday}</button>}
    </dd></div>
  );
  return (
    <div className="flex flex-col gap-3">
      <dl className="grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-4 lg:grid-cols-6">
        <div className="sm:col-span-2"><dt className="mb-1 flex justify-between text-2xs text-fg-2"><span>{pg.actual}</span><span className="num font-medium text-fg">{fmt.pct(pct / 100)}</span></dt>
          <dd className="flex items-center gap-2">{edit && !a.milestone
            ? <><input type="range" min={0} max={100} step={5} value={pct} disabled={Boolean(a.actualFinish) || Boolean(a.steps?.length)} onChange={(e) => onChange({ progress: Number(e.target.value), actualStart: a.actualStart ?? (Number(e.target.value) > 0 ? dataDate : null) })} className="flex-1 accent-[var(--accent)]" aria-label={pg.actual} />
                <input type="number" min={0} max={100} value={pct} disabled={Boolean(a.actualFinish) || Boolean(a.steps?.length)} onChange={(e) => onChange({ progress: Math.min(100, Math.max(0, Number(e.target.value) || 0)) })} className="num h-7 w-16 rounded-lg border border-line-input bg-surface px-2 text-sm" aria-label={pg.actual} /></>
            : edit && a.milestone ? <label className="inline-flex items-center gap-2 text-sm"><input type="checkbox" checked={pct >= 100} onChange={(e) => onChange({ progress: e.target.checked ? 100 : 0, actualFinish: e.target.checked ? a.actualFinish ?? dataDate : null, actualStart: e.target.checked ? a.actualStart ?? dataDate : null })} />{pg.statuses.done}</label>
            : <span className="h-2 flex-1 overflow-hidden rounded-full bg-surface-3"><span className="block h-full bg-accent" style={{ width: `${pct}%` }} /></span>}</dd></div>
        {!a.milestone && date(pg.actualStart, a.actualStart, (v) => onChange({ actualStart: v }))}
        {date(pg.actualFinish, a.actualFinish, (v) => onChange({ actualFinish: v, progress: v ? 100 : Math.min(a.progress, 95), actualStart: v ? a.actualStart ?? v : a.actualStart }))}
        <div><dt className="text-2xs text-fg-2">{pg.status}</dt><dd className="pt-1">{r ? <StatusChip st={r.status} /> : '—'}</dd></div>
        <div><dt className="text-2xs text-fg-2">{pg.planned}</dt><dd className="num text-sm">{fmt.pct(r?.plannedPct ?? 0)}</dd></div>
        <div><dt className="text-2xs text-fg-2">{pg.forecastStart}</dt><dd className="num text-sm">{fmt.date(r?.forecastStart ?? null)}</dd></div>
        <div><dt className="text-2xs text-fg-2">{pg.forecastFinish}</dt><dd className="num text-sm">{fmt.date(r?.forecastFinish ?? null)}</dd></div>
        {!a.milestone && a.actualStart && !a.actualFinish && <>
          <div><dt className="text-2xs text-fg-2">{t.pc1.ws.remaining}</dt><dd>{plan
            ? <input type="number" min={1} value={a.remaining ?? ''} placeholder={String(Math.max(1, Math.ceil(a.dur * (1 - pct / 100))))} title={t.pc1.ws.remainingHint} aria-label={t.pc1.ws.remaining} onChange={(e) => onChange({ remaining: e.target.value === '' ? null : Math.max(1, Math.round(Number(e.target.value))) })} className="num h-7 w-20 rounded-md border border-line-input bg-surface px-2 text-sm" />
            : <span className="num text-sm">{a.remaining ?? '—'}</span>}</dd></div>
          <div><dt className="text-2xs text-fg-2">{t.pc1.ws.resume}</dt><dd>{plan
            ? <input type="date" value={a.resumeDate ?? ''} aria-label={t.pc1.ws.resume} onChange={(e) => onChange({ resumeDate: e.target.value || null })} className="num h-7 rounded-md border border-line-input bg-surface px-2 text-sm" dir="ltr" />
            : <span className="num text-sm">{fmt.date(a.resumeDate)}</span>}</dd></div>
        </>}
      </dl>
      {!a.milestone && <Steps a={a} edit={edit} plan={plan} dataDate={dataDate} onChange={onChange} />}
      {a.milestone && (
        <div className="flex flex-wrap items-end gap-3">
          <label className="text-2xs text-fg-2">{t.milestones.evidenceRef}
            {edit ? <input value={a.evidenceRef ?? ''} maxLength={120} onChange={(e) => onChange({ evidenceRef: e.target.value || null })} className="mt-0.5 block h-7 w-48 rounded-lg border border-line-input bg-surface px-2 text-sm text-fg" /> : <span className="block text-sm text-fg">{a.evidenceRef ?? '—'}</span>}</label>
          <label className="text-2xs text-fg-2">{t.milestones.evidenceUrl}
            {edit ? <input value={a.evidenceUrl ?? ''} maxLength={500} dir="ltr" placeholder="https://" onChange={(e) => onChange({ evidenceUrl: e.target.value.trim() || null })} className={cn('mt-0.5 block h-7 w-72 rounded-md border bg-surface px-2 text-sm text-fg', a.evidenceUrl && !/^https:\/\/\S+$/.test(a.evidenceUrl) ? 'border-danger' : 'border-line-input')} /> : null}</label>
          {a.evidenceUrl && /^https:\/\/\S+$/.test(a.evidenceUrl) && <a href={a.evidenceUrl} target="_blank" rel="noopener noreferrer" className="pb-1 text-xs text-accent-text underline">{t.milestones.openLink}</a>}
        </div>
      )}
      <p className="text-2xs text-fg-2">{pct >= 100 && !a.actualFinish ? <span className="text-warning">{pg.needFinish}</span> : pg.finishSets100}{(bad(a.actualStart) || bad(a.actualFinish)) && <span className="ms-2 text-danger">{pg.afterDataDate}</span>}</p>
    </div>
  );
}

/* Activity steps (PC-9, like P6): the percentage follows the weighted steps that are done. The plan (names and weights)
   is edited by whoever may edit the schedule; the steps are ticked by whoever records progress. */
function Steps({ a, edit, plan, dataDate, onChange }: { a: Row; edit: boolean; plan: boolean; dataDate: string | null; onChange: (p: Partial<Row>) => void }) {
  const { t, fmt } = useT();
  const c = t.cal;
  const steps = a.steps ?? [];
  const set = (next: Step[]) => { const pct = stepsPct(next); onChange({ steps: next.length ? next : null, ...(pct !== null && !a.actualFinish ? { progress: pct, actualStart: a.actualStart ?? (pct > 0 ? dataDate : null) } : {}) }); };
  if (!steps.length && !plan) return null;
  const pct = stepsPct(steps);
  return (
    <div className="rounded-md border border-line p-2">
      <div className="mb-1 flex items-center gap-2"><span className="text-xs font-semibold">{c.steps}</span>{pct !== null && <span className="text-2xs text-fg-2">{fmt.pct(pct / 100)} {c.fromSteps}</span>}
        {plan && <Button size="sm" variant="ghost" className="ms-auto" onClick={() => set([...steps, { name: '', weight: 1, done: false }])}><Plus className="size-3.5" />{c.addStep}</Button>}</div>
      {!steps.length ? <p className="text-2xs text-fg-3">{c.noSteps}</p> : (
        <ul className="flex flex-col gap-1">
          {steps.map((x, i) => (
            <li key={i} className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={x.done} disabled={!edit || Boolean(a.actualFinish)} aria-label={x.name} onChange={(e) => set(steps.map((q, j) => (j === i ? { ...q, done: e.target.checked } : q)))} />
              {plan ? <input value={x.name} maxLength={200} placeholder={c.stepName} aria-label={c.stepName} onChange={(e) => set(steps.map((q, j) => (j === i ? { ...q, name: e.target.value } : q)))} className="h-7 flex-1 rounded-lg border border-line-input bg-surface px-2 text-sm" /> : <span className={cn('flex-1', x.done && 'text-fg-2 line-through')}>{x.name}</span>}
              {plan ? <input type="number" min={0.01} step="any" value={x.weight} aria-label={c.stepWeight} onChange={(e) => set(steps.map((q, j) => (j === i ? { ...q, weight: Math.max(0.01, Number(e.target.value) || 0.01) } : q)))} className="num h-7 w-16 rounded-lg border border-line-input bg-surface px-2 text-sm" /> : <span className="num text-2xs text-fg-3">{fmt.qty(x.weight)}</span>}
              {plan && <button type="button" aria-label={t.res.remove} className="rounded p-1 text-fg-3 hover:text-danger" onClick={() => set(steps.filter((_, j) => j !== i))}><Trash2 className="size-3.5" /></button>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/* Resources of one activity (PC-6): labor and equipment per working day, the other kinds by quantity, over the internal
   estimated duration (the planned duration when empty) */
function AssignPanel({ a, r, edit, resources, canCost, calendar, onChange }: { a: Row; r?: ScheduledActivity; edit: boolean; resources: ResourceView[]; canCost: boolean; calendar: Settings; onChange: (p: Partial<Row>) => void }) {
  const { t, fmt } = useT();
  const rs = t.res;
  const [pick, setPick] = useState('');
  const byId = new Map(resources.map((x) => [x.id, x]));
  const cal = workCalendar(calOf(calendar));
  const win = r ? windowOf({ id: a.id, start: r.forecastStart ?? r.earlyStart, durationDays: a.dur, internalDays: a.internalDays, actualStart: a.actualStart, actualFinish: a.actualFinish, assignments: [] }, cal) : null;
  const days = win?.days ?? Math.max(1, a.internalDays || a.dur);
  const rate = (k: ResourceKind) => k === 'labor' || k === 'equipment';
  const set = (i: number, v: number | null) => onChange({ res: a.res.map((x, j) => { if (j !== i) return x; const k = byId.get(x.resourceId)?.kind ?? 'other'; return rate(k) ? { resourceId: x.resourceId, unitsPerDay: v } : { resourceId: x.resourceId, quantity: v }; }) });
  const total: Record<string, number> = {};
  const inp = 'num h-7 w-24 rounded-lg border border-line-input bg-surface px-2 text-sm';
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-end gap-4">
        <label className="text-2xs text-fg-2">{rs.internalDays}
          {edit ? <input type="number" min={1} value={a.internalDays ?? ''} placeholder={String(a.dur)} onChange={(e) => onChange({ internalDays: Number(e.target.value) > 0 ? Math.round(Number(e.target.value)) : null })} className={cn(inp, 'mt-0.5 block')} />
            : <span className="num block text-sm text-fg">{a.internalDays ?? a.dur}</span>}</label>
        <p className="max-w-md text-2xs text-fg-3">{rs.internalHint}{win && `${fmt.sep}${fill(rs.windowDays, { n: fmt.num(win.days) })}`}</p>
      </div>
      {resources.length === 0 ? <p className="text-sm text-fg-2">{rs.noProjectResources}</p> : (
        <table className="w-full max-w-3xl text-sm">
          <thead className="text-2xs text-fg-2"><tr className="[&>th]:py-1 [&>th]:text-start [&>th]:font-medium"><th>{rs.cols.resources}</th><th>{rs.cols.kind}</th><th /><th className="text-end">{rs.cols.quantity}</th>{canCost && <th className="text-end">{rs.cols.cost}</th>}<th /></tr></thead>
          <tbody className="divide-y divide-line">
            {a.res.map((x, i) => {
              const res = byId.get(x.resourceId); const k = res?.kind ?? 'other';
              const q = (x.unitsPerDay ?? 0) * days + (x.quantity ?? 0);
              const cost = res && res.unitPrice !== null ? q * res.unitPrice : null;
              if (cost !== null && res) total[res.currency] = (total[res.currency] ?? 0) + cost;
              return (
                <tr key={`${x.resourceId}-${i}`} className="[&>td]:py-1">
                  <td><span className="text-2xs text-fg-2" dir="ltr">{res?.code}</span> {res?.name ?? '?'}</td>
                  <td className="text-2xs text-fg-2">{rs.kinds[k]}</td>
                  <td>{edit ? <input type="number" min={0} step="any" value={(rate(k) ? x.unitsPerDay : x.quantity) ?? ''} onChange={(e) => set(i, e.target.value === '' ? null : Math.max(0, Number(e.target.value)))} aria-label={rate(k) ? rs.perDayShort : rs.qtyShort} className={inp} />
                    : <span className="num">{fmt.qty((rate(k) ? x.unitsPerDay : x.quantity) ?? 0)}</span>} <span className="text-2xs text-fg-3">{rate(k) ? rs.perDayShort : res?.unit}</span></td>
                  <td className="num text-end">{fmt.qty(q)} <span className="text-2xs text-fg-3">{res?.unit}</span></td>
                  {canCost && <td className="num text-end">{cost === null ? '—' : fmt.money(cost, res!.currency)}</td>}
                  <td className="text-end">{edit && <button type="button" aria-label={rs.remove} className="rounded p-1 text-fg-3 hover:text-danger" onClick={() => onChange({ res: a.res.filter((_, j) => j !== i) })}><Trash2 className="size-3.5" /></button>}</td>
                </tr>
              );
            })}
          </tbody>
          {canCost && Object.keys(total).length > 0 && <tfoot><tr className="text-sm font-semibold"><td colSpan={4} className="pt-1 text-end">{rs.cols.cost}</td><td className="num pt-1 text-end">{Object.entries(total).map(([c, v]) => fmt.money(v, c)).join(' + ')}</td><td /></tr></tfoot>}
        </table>
      )}
      {edit && resources.length > 0 && (
        <div className="flex items-center gap-1.5">
          <select value={pick} onChange={(e) => setPick(e.target.value)} aria-label={rs.addAssign} className="h-7 max-w-xs flex-1 rounded-lg border border-line-input bg-surface px-1.5 text-xs">
            <option value="">{rs.addAssign}</option>
            {(['labor', 'equipment', 'material', 'subcontract', 'other'] as ResourceKind[]).map((k) => {
              const of = resources.filter((x) => x.kind === k && x.active && !a.res.some((y) => y.resourceId === x.id));
              return of.length ? <optgroup key={k} label={rs.kinds[k]}>{of.map((x) => <option key={x.id} value={x.id}>{x.code} · {x.name} ({x.unit})</option>)}</optgroup> : null;
            })}
          </select>
          <Button size="sm" variant="secondary" disabled={!pick} onClick={() => { const k = byId.get(pick)!.kind; onChange({ res: [...a.res, rate(k) ? { resourceId: pick, unitsPerDay: 1 } : { resourceId: pick, quantity: 1 }] }); setPick(''); }}><Plus className="size-3.5" /></Button>
          <span className="text-2xs text-fg-3">{rs.saveSchedule}</span>
        </div>
      )}
    </div>
  );
}

/* the full DCMA 14-point check on the schedule being edited (PC-8) */
function DcmaDialog({ m, kids, baseline, onClose, onGo }: { m: Model; kids: Map<string, string[]>; baseline: Record<string, { start: string; finish: string }> | null; onClose: () => void; onGo: (id: string) => void }) {
  const { t, fmt } = useT();
  const checks = useMemo(() => { const input = inputOf(m, kids, baseline); return dcma(input, calculateSchedule(input), { assignments: Object.fromEntries(m.rows.map((r) => [r.id, r.res])) }); }, [m, kids, baseline]);
  const score = dcmaScore(checks);
  const names = new Map(m.rows.map((r) => [r.id, { code: r.code, name: r.name }]));
  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent title={t.dcma.title} description={t.dcma.sub} closeLabel={t.common.close} className="w-[min(920px,calc(100vw-32px))]">
        <div className="flex max-h-[72vh] flex-col gap-3 overflow-y-auto p-4">
          <p className={cn('text-sm font-semibold', score.ok === score.n ? 'text-success' : score.ok >= score.n - 3 ? 'text-warning' : 'text-danger')}>{fill(t.dcma.result, { ok: fmt.num(score.ok), n: fmt.num(score.n) })}</p>
          <div className="overflow-x-auto scroll-thin rounded-lg border border-line"><DcmaTable checks={checks} names={names} onPick={onGo} /></div>
          <p className="text-2xs text-fg-3">{t.dcma.hint}</p>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function RelList({ title, items, byId, onGo, onType, onLag, onRemove, add }: {
  title: string; items: { id: string; type: Rel; lag: number }[]; byId: Map<string, Row>; onGo: (id: string) => void;
  onType?: (id: string, t: Rel) => void; onLag?: (id: string, l: number) => void; onRemove?: (id: string) => void; add?: ReactNode;
}) {
  const { t } = useT();
  const w = t.schedule.ws;
  return (
    <div>
      <div className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold"><ArrowRightLeft className="size-3.5 text-fg-2" />{title}</div>
      {items.length === 0 ? <p className="text-xs text-fg-2">{w.none}</p> : (
        <ul className="divide-y divide-line rounded-md border border-line">
          {items.map((p) => (
            <li key={p.id} className="flex items-center gap-2 px-2 py-1 text-xs">
              <button type="button" onClick={() => onGo(p.id)} className="w-16 shrink-0 text-start text-accent-text hover:underline" dir="ltr">{byId.get(p.id)?.code ?? '?'}</button>
              <span className="min-w-0 flex-1 truncate">{byId.get(p.id)?.name ?? '?'}</span>
              {onType ? <select value={p.type} onChange={(e) => onType(p.id, e.target.value as Rel)} aria-label="type" className="h-6 rounded border border-line-input bg-surface px-1">{(['FS', 'SS', 'FF', 'SF', 'FSM'] as Rel[]).map((x) => <option key={x}>{x}</option>)}</select> : <span dir="ltr">{p.type}</span>}
              {onLag ? <input type="number" value={p.lag} onChange={(e) => onLag(p.id, Number(e.target.value) || 0)} aria-label="lag" className="num h-6 w-12 rounded border border-line-input bg-surface px-1 text-end" /> : <span className="num w-8 text-end">{p.lag ? (p.lag > 0 ? '+' : '') + p.lag : ''}</span>}
              {onRemove && <button type="button" onClick={() => onRemove(p.id)} aria-label={w.delete} className="rounded p-0.5 text-fg-2 hover:text-danger"><Minus className="size-3.5" /></button>}
            </li>
          ))}
        </ul>
      )}
      {add}
    </div>
  );
}

/* ISO days in the reader's week order (Saturday first in Persian) with short names */
function useWeekDays() {
  const { lang } = useT();
  return useMemo(() => {
    const f = new Intl.DateTimeFormat(lang === 'fa' ? 'fa-IR' : lang, { weekday: 'short', timeZone: 'UTC' });
    /* 2024-01-01 is a Monday (ISO 1) */
    const name = (k: number) => f.format(new Date(Date.UTC(2024, 0, k)));
    const order = lang === 'fa' ? [6, 7, 1, 2, 3, 4, 5] : [1, 2, 3, 4, 5, 6, 7];
    return order.map((k) => ({ k, name: name(k) }));
  }, [lang]);
}
const PRESETS: Record<'thufri' | 'fri' | 'all' | 'monfri', number[]> = { thufri: [6, 7, 1, 2, 3], fri: [6, 7, 1, 2, 3, 4], all: [1, 2, 3, 4, 5, 6, 7], monfri: [1, 2, 3, 4, 5] };
const daysOf = (v: Pick<Settings, 'calendar' | 'workdays'>) => v.workdays ?? PRESETS[v.calendar];
const sameDays = (a: number[], b: number[]) => a.length === b.length && a.every((x) => b.includes(x));
const parseDates = (txt: string) => txt.split(/[,;\s]+/).filter(Boolean);
const datesOk = (xs: string[]) => xs.every((h) => /^\d{4}-\d{2}-\d{2}$/.test(h));

function WeekPicker({ days, onChange, disabled }: { days: number[]; onChange: (d: number[]) => void; disabled?: boolean }) {
  const week = useWeekDays();
  return (
    <div className="flex flex-wrap gap-1">
      {week.map(({ k, name }) => (
        <button key={k} type="button" disabled={disabled} aria-pressed={days.includes(k)} onClick={() => onChange(days.includes(k) ? days.filter((x) => x !== k) : [...days, k])}
          className={cn('h-7 min-w-10 rounded-md border px-2 text-xs font-medium', days.includes(k) ? 'border-accent bg-accent-soft text-accent-text' : 'border-line text-fg-3 line-through', disabled && 'opacity-60')}>{name}</button>
      ))}
    </div>
  );
}

function SettingsDialog({ open, onOpenChange, value, edit, onSave }: { open: boolean; onOpenChange: (o: boolean) => void; value: Settings; edit: boolean; onSave: (s: Settings) => void }) {
  const { t } = useT();
  const s = t.schedule; const w = t.schedule.ws; const c = t.cal;
  const [v, setV] = useState(value);
  const [hol, setHol] = useState(value.holidays.join(', '));
  const [ext, setExt] = useState(value.extraWorkdays.join(', '));
  const [cals, setCals] = useState(value.calendars.map((x) => ({ ...x, hol: x.holidays.join(', ') })));
  useEffect(() => { if (open) { setV(value); setHol(value.holidays.join(', ')); setExt(value.extraWorkdays.join(', ')); setCals(value.calendars.map((x) => ({ ...x, hol: x.holidays.join(', ') }))); } }, [open, value]);
  const hs = parseDates(hol); const es = parseDates(ext);
  const days = daysOf(v);
  const preset = (Object.keys(PRESETS) as (keyof typeof PRESETS)[]).find((k) => sameDays(PRESETS[k], days)) ?? 'custom';
  /* the three legacy presets keep their legacy mode; any other week is stored as days */
  const setDays = (d: number[]) => { if (!d.length) return; const k = (['thufri', 'fri', 'all'] as const).find((x) => sameDays(PRESETS[x], d)); setV({ ...v, calendar: k ?? 'all', workdays: k ? null : [...d].sort() }); };
  const ok = /^\d{4}-\d{2}-\d{2}$/.test(v.startDate) && datesOk(hs) && datesOk(es) && cals.every((x) => x.name.trim() && x.workdays.length && datesOk(parseDates(x.hol)));
  const sec = 'flex flex-col gap-2 rounded-lg border border-line p-3';
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title={w.settings} description={w.settingsSaveHint} closeLabel={t.shell.close} className="w-[min(760px,calc(100vw-32px))]">
        <div className="flex max-h-[72vh] flex-col gap-3 overflow-y-auto p-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <TextField label={s.start} type="date" value={v.startDate} onChange={(x) => setV({ ...v, startDate: x })} dir="ltr" />
            <TextField label={s.deadline} type="date" value={v.deadline ?? ''} onChange={(x) => setV({ ...v, deadline: x || null })} optional dir="ltr" />
            <TextField label={w.dataDate} type="date" value={v.dataDate ?? ''} onChange={(x) => setV({ ...v, dataDate: x || null })} optional dir="ltr" />
          </div>
          <section className={sec}>
            <p className="text-sm font-semibold">{c.week}</p>
            <div className="flex flex-wrap gap-1.5">
              {(['thufri', 'fri', 'all', 'monfri'] as const).map((k) => <Button key={k} size="sm" variant={preset === k ? 'primary' : 'secondary'} disabled={!edit} onClick={() => setDays(PRESETS[k])}>{c.presets[k]}</Button>)}
              {preset === 'custom' && <Badge tone="accent">{c.presets.custom}</Badge>}
            </div>
            <WeekPicker days={days} onChange={setDays} disabled={!edit} />
            <TextField label={c.holidays} value={hol} onChange={setHol} optional dir="ltr" placeholder="2026-03-21, 2026-03-22" hint={s.holidaysHint} error={datesOk(hs) ? undefined : c.badDates} />
            <TextField label={c.extra} value={ext} onChange={setExt} optional dir="ltr" placeholder="2026-03-27" hint={c.extraHint} error={datesOk(es) ? undefined : c.badDates} />
          </section>
          <section className={sec}>
            <div className="flex items-center gap-2"><p className="flex-1 text-sm font-semibold">{c.calendars}</p>
              {edit && <Button size="sm" variant="secondary" onClick={() => setCals([...cals, { id: crypto.randomUUID(), name: '', workdays: [1, 2, 3, 4, 5, 6, 7], holidays: [], extraWorkdays: [], hol: '' }])}><Plus className="size-3.5" />{c.addCalendar}</Button>}</div>
            <p className="text-2xs text-fg-3">{c.calendarsSub}</p>
            {cals.length === 0 ? <p className="text-xs text-fg-2">{c.noCalendars}</p> : cals.map((x, i) => (
              <div key={x.id} className="flex flex-col gap-2 rounded-md bg-surface-2 p-2">
                <div className="flex items-center gap-2">
                  <input value={x.name} maxLength={120} disabled={!edit} placeholder={c.name} aria-label={c.name} onChange={(e) => setCals(cals.map((q, j) => (j === i ? { ...q, name: e.target.value } : q)))} className="h-8 flex-1 rounded-lg border border-line-input bg-surface px-2 text-sm" />
                  {edit && <button type="button" aria-label={t.res.remove} className="rounded p-1 text-fg-3 hover:text-danger" onClick={() => setCals(cals.filter((_, j) => j !== i))}><Trash2 className="size-3.5" /></button>}
                </div>
                <WeekPicker days={x.workdays} disabled={!edit} onChange={(d) => d.length && setCals(cals.map((q, j) => (j === i ? { ...q, workdays: [...d].sort() } : q)))} />
                <input value={x.hol} disabled={!edit} dir="ltr" placeholder={c.holidays} aria-label={c.holidays} onChange={(e) => setCals(cals.map((q, j) => (j === i ? { ...q, hol: e.target.value } : q)))} className={cn('h-8 rounded-md border bg-surface px-2 text-xs', datesOk(parseDates(x.hol)) ? 'border-line-input' : 'border-danger')} />
              </div>
            ))}
          </section>
          <section className={sec}>
            <SelectField label={c.weighting} value={v.weightMode} onChange={(x) => setV({ ...v, weightMode: x as WeightMode })} options={(['duration', 'manual', 'cost', 'physical'] as WeightMode[]).map((k) => ({ value: k, label: c.weightModes[k] }))} />
            <p className="text-2xs text-fg-3">{c.weightHint}</p>
          </section>
        </div>
        <div className="flex justify-end gap-2 border-t border-line p-3">
          <Button variant="secondary" onClick={() => onOpenChange(false)}>{t.common.cancel}</Button>
          {edit && <Button variant="primary" disabled={!ok} onClick={() => { onSave({ ...v, holidays: hs, extraWorkdays: es, calendars: cals.map(({ hol: h, ...x }) => ({ ...x, name: x.name.trim(), holidays: parseDates(h) })) }); onOpenChange(false); }}>{t.common.save}</Button>}
        </div>
      </DialogContent>
    </Dialog>
  );
}
