/* The daily site report (PHASE6_PLAN 6.3; docs/modules/site.md; legacy dr.js, LEGACY_SITE_INVENTORY). Plain data and pure
   functions shared by the browser and the server: the content of a report, its checks before sending (legacy drValidate,
   with the fixes of the inventory), the people and man-hours of the day (drHeads, one rule for everyone), and the
   progress a schedule activity gets from the approved reports (drApply, one combination rule). */

export const SITE_PHASES = ['O', 'G', 'E', 'P', 'C'] as const;
export type SitePhase = (typeof SITE_PHASES)[number];
export const WEATHER = ['clear', 'cloudy', 'rain', 'heavy-rain', 'snow', 'wind', 'dust', 'heat'] as const;
export const STOPPAGE_CAUSES = ['client', 'consultant', 'supplier', 'permits', 'force-majeure', 'contractor', 'other'] as const;
export const OFFICE_STATUS = ['P', 'A', 'L', 'M'] as const;
/* the parts of the form; a unit shows the ones of its phase (legacy DR_FS, DR_NAT) */
export const SITE_SECTIONS = ['work', 'completed', 'attendance', 'office', 'equipment', 'deliveries', 'conditions', 'stoppages', 'notes', 'photos', 'piecework', 'stages', 'quality', 'letters', 'procurement'] as const;
/* F-020: the parts added for the nature of a unit (legacy drnat.js); a unit saved before them shows its phase's defaults for these */
export const NATURE_SECTIONS = ['piecework', 'stages', 'quality', 'letters', 'procurement'] as const;
export type SiteSection = (typeof SITE_SECTIONS)[number];
export const DEFAULT_SECTIONS: Record<SitePhase, SiteSection[]> = {
  C: ['work', 'completed', 'attendance', 'piecework', 'equipment', 'deliveries', 'conditions', 'quality', 'stoppages', 'notes', 'photos'],
  O: ['office', 'letters', 'stoppages', 'notes', 'photos'],
  E: ['work', 'completed', 'office', 'letters', 'stoppages', 'notes', 'photos'],
  P: ['completed', 'stages', 'procurement', 'deliveries', 'letters', 'stoppages', 'notes', 'photos'],
  G: ['completed', 'stages', 'letters', 'stoppages', 'notes', 'photos'],
};
/* the sections a unit shows: its own list; the nature parts it never chose either way follow its phase */
export function unitSections(phase: SitePhase, saved: readonly string[] | null | undefined): SiteSection[] {
  if (!saved) return [...DEFAULT_SECTIONS[phase]];
  const own = saved.filter((k): k is SiteSection => (SITE_SECTIONS as readonly string[]).includes(k));
  if (own.some((k) => (NATURE_SECTIONS as readonly string[]).includes(k))) return own;
  return [...own, ...DEFAULT_SECTIONS[phase].filter((k) => (NATURE_SECTIONS as readonly string[]).includes(k))];
}

/* a person: a member of the company (user id) or a name of someone outside it */
export type PersonRef = string;
export interface WorkLine {
  id: string;
  kind: 'crew' | 'subcontract' | 'staff';
  /* from the list of works, or a work outside it (title and unit, flagged for pricing) */
  workItemId?: string | null; free?: { title: string; unit: string; activityId?: string | null } | null;
  quantity?: number | null; done?: boolean;
  hours?: number | null; location?: string | null; note?: string | null;
  foreman?: PersonRef | null; helpers?: PersonRef[]; subcontractor?: string | null; people?: number | null;
  /* S-3d-1 (ADR-093): the measurement keys (quantities only) */
  componentId?: string | null; locationIds?: string[]; tags?: string[]; extra?: Record<string, string | number | boolean | null>;
  /* F-020: a subcontractor's work against a line of its signed subcontract (contracts); the quantity is the line's unit */
  contractId?: string | null; contractItem?: string | null;
}
/* F-020: piecework (legacy ktr): a person who took a job by the piece today; counted a full day */
export interface PieceworkLine { id: string; person: PersonRef; work: string; quantity?: number | null; unit?: string | null; note?: string | null }
/* F-020: a procurement or permit stage completed today: a step of a staged activity of the schedule (legacy r.pk) */
export interface StageLine { id: string; activityId: string; step: string; note?: string | null }
export interface DailyReportContent {
  work: WorkLine[];
  completed: string[];
  attendance: { person: PersonRef; role?: string | null; hours?: number | null }[];
  office: { person: PersonRef; status: (typeof OFFICE_STATUS)[number]; hours?: number | null; tasks?: string | null; issues?: string | null }[];
  equipment: { name: string; count: number; hours?: number | null; idle?: number | null; machineId?: string | null }[];
  conditions: {
    weather?: (typeof WEATHER)[number] | null; tMax?: number | null; tMin?: number | null;
    incidents?: number | null; nearMiss?: number | null; lti?: number | null; toolbox?: boolean; toolboxPeople?: number | null;
    inspections?: number | null; unsafeSeen?: number | null; unsafeFixed?: number | null; trainingHours?: number | null; note?: string | null;
  };
  stoppages: { cause: (typeof STOPPAGE_CAUSES)[number]; hours: number; activityId?: string | null; note?: string | null; logId?: string | null }[];
  /* S-2: materials received on site (legacy r.dv: supplied by the client or bought) */
  deliveries?: { id: string; materialId?: string | null; name?: string | null; unit?: string | null; quantity: number; supplier?: string | null; waybill?: string | null; note?: string | null }[];
  notes: { summary?: string | null; problems?: string | null; problemsOwner?: string | null; tomorrow?: string | null };
  photos: string[];
  piecework?: PieceworkLine[];
  stages?: StageLine[];
}
export const emptyReport = (): DailyReportContent => ({ work: [], completed: [], attendance: [], office: [], equipment: [], deliveries: [], conditions: {}, stoppages: [], notes: {}, photos: [] });

export interface SiteWorkItem { id: string; number: string; title: string; unit: string; quantity: number | null; activityId: string | null; weight: number; /* S-3d-1: 'quantity' (default), or measured by place ('location', 'tag', 'tag+location') */ trackedBy?: string }
export interface ReportIssue { path: string; code: 'required' | 'positive' | 'over-remaining' | 'unit' | 'who' | 'cause' | 'hours' | 'unknown-work' | 'too-many' | 'range' | 'future' | 'machine-count' | 'machine-twice' | 'places' | 'line' | 'stage-twice' }

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const txt = (v: unknown) => (typeof v === 'string' ? v.trim() : '');

/* rows left completely empty are dropped before saving (a row with only a note is kept: legacy drPrune lost them) */
export function pruneReport(c: DailyReportContent): DailyReportContent {
  const hasWork = (w: WorkLine) => !!(w.workItemId || txt(w.free?.title) || num(w.quantity) || w.done || txt(w.note) || w.foreman || (w.helpers ?? []).length || txt(w.subcontractor));
  return {
    ...c,
    work: c.work.filter(hasWork),
    attendance: c.attendance.filter((a) => txt(a.person)),
    office: c.office.filter((o) => txt(o.person)),
    equipment: c.equipment.filter((e) => txt(e.name)),
    stoppages: c.stoppages.filter((s) => num(s.hours) || txt(s.note) || s.activityId),
    deliveries: (c.deliveries ?? []).filter((d) => d.materialId || txt(d.name) || num(d.quantity)),
    piecework: (c.piecework ?? []).filter((k) => txt(k.person) || txt(k.work) || num(k.quantity)),
    stages: (c.stages ?? []).filter((x) => x.activityId || txt(x.step) || txt(x.note)),
    completed: [...new Set(c.completed)],
    photos: [...new Set(c.photos)],
  };
}

/* the checks before sending (legacy drValidate). remaining: what is left of each work item after the approved reports
   and the other reports waiting for approval (fix of inventory weakness 5) */
export function checkReport(c: DailyReportContent, items: ReadonlyMap<string, SiteWorkItem>, remaining: ReadonlyMap<string, number>): ReportIssue[] {
  const out: ReportIssue[] = [];
  const used = new Map<string, number>();
  c.work.forEach((w, i) => {
    const p = `work.${i}`;
    const item = w.workItemId ? items.get(w.workItemId) : null;
    if (w.workItemId && !item) out.push({ path: p, code: 'unknown-work' });
    /* F-020: a subcontractor's line of contract names the work by itself (its description and unit) */
    const onLine = w.kind === 'subcontract' && !!w.contractId && !!w.contractItem;
    if (!item && !onLine && !txt(w.free?.title)) out.push({ path: `${p}.title`, code: 'required' });
    if (!item && !onLine && txt(w.free?.title) && !txt(w.free?.unit)) out.push({ path: `${p}.unit`, code: 'unit' });
    if (w.kind === 'subcontract' && w.contractId && !w.contractItem) out.push({ path: `${p}.line`, code: 'line' });
    /* DEF-212: a work measured by place or tag counts its places (ADR-093; PCX-01 refuses a quantity or "done" on it), so
       it needs places, not a quantity */
    const keyed = !!item?.trackedBy && item.trackedBy !== 'quantity';
    const lump = item ? item.quantity === null : false;
    if (keyed) { if (!(w.tags ?? []).length && !(w.locationIds ?? []).length) out.push({ path: `${p}.places`, code: 'places' }); }
    else if (lump) { if (!w.done) out.push({ path: `${p}.quantity`, code: 'positive' }); }
    else if (!(num(w.quantity) && w.quantity > 0)) out.push({ path: `${p}.quantity`, code: 'positive' });
    if (w.kind === 'crew' && !w.foreman && !(w.helpers ?? []).length) out.push({ path: `${p}.who`, code: 'who' });
    if (w.kind === 'subcontract' && !txt(w.subcontractor) && !w.contractId) out.push({ path: `${p}.who`, code: 'who' });
    if (num(w.hours) && (w.hours < 0 || w.hours > 24)) out.push({ path: `${p}.hours`, code: 'hours' });
    if (item && item.quantity !== null && num(w.quantity)) used.set(item.id, (used.get(item.id) ?? 0) + w.quantity);
  });
  for (const [id, q] of used) { const left = remaining.get(id); if (left !== undefined && q > left + 1e-9) out.push({ path: `work.${c.work.findIndex((w) => w.workItemId === id)}.quantity`, code: 'over-remaining' }); }
  c.stoppages.forEach((s, i) => {
    if (!s.cause) out.push({ path: `stoppages.${i}.cause`, code: 'cause' });
    if (!(num(s.hours) && s.hours > 0 && s.hours <= 24)) out.push({ path: `stoppages.${i}.hours`, code: 'hours' });
  });
  (c.deliveries ?? []).forEach((d, i) => {
    if (!d.materialId && !txt(d.name)) out.push({ path: `deliveries.${i}.material`, code: 'required' });
    if (!(num(d.quantity) && d.quantity > 0)) out.push({ path: `deliveries.${i}.quantity`, code: 'positive' });
  });
  (c.piecework ?? []).forEach((k, i) => {
    if (!txt(k.person)) out.push({ path: `piecework.${i}.person`, code: 'who' });
    if (!txt(k.work)) out.push({ path: `piecework.${i}.work`, code: 'required' });
    if (k.quantity !== null && k.quantity !== undefined && !(num(k.quantity) && k.quantity > 0)) out.push({ path: `piecework.${i}.quantity`, code: 'positive' });
  });
  (c.stages ?? []).forEach((x, i) => {
    if (!x.activityId || !txt(x.step)) out.push({ path: `stages.${i}.step`, code: 'required' });
    else if ((c.stages ?? []).findIndex((y) => y.activityId === x.activityId && txt(y.step) === txt(x.step)) !== i) out.push({ path: `stages.${i}.step`, code: 'stage-twice' });
  });
  c.attendance.forEach((a, i) => { if (num(a.hours) && (a.hours < 0 || a.hours > 24)) out.push({ path: `attendance.${i}.hours`, code: 'hours' }); });
  c.office.forEach((o, i) => { if (num(o.hours) && (o.hours < 0 || o.hours > 24)) out.push({ path: `office.${i}.hours`, code: 'hours' }); });
  c.equipment.forEach((e, i) => { if (!(num(e.count) && e.count >= 1)) out.push({ path: `equipment.${i}.count`, code: 'positive' });
    if (e.machineId && e.count !== 1) out.push({ path: `equipment.${i}.count`, code: 'machine-count' });
    if (e.machineId && c.equipment.findIndex((x) => x.machineId === e.machineId) !== i) out.push({ path: `equipment.${i}.machineId`, code: 'machine-twice' }); if (num(e.hours) && (e.hours < 0 || e.hours > 24)) out.push({ path: `equipment.${i}.hours`, code: 'hours' }); });
  const t = c.conditions;
  if (num(t.tMax) && num(t.tMin) && t.tMin > t.tMax) out.push({ path: 'conditions.tMin', code: 'range' });
  if (num(t.unsafeFixed) && num(t.unsafeSeen) && t.unsafeFixed > t.unsafeSeen) out.push({ path: 'conditions.unsafeFixed', code: 'range' });
  if (c.photos.length > 12) out.push({ path: 'photos', code: 'too-many' });
  return out;
}

/* who was on site and the man-hours (legacy drHeads, one rule: each person once; a row without hours counts the
   standard day, so man-hours are never silently zero: inventory weakness 9) */
export function reportSummary(c: DailyReportContent, standardHours = 8): { people: number; manHours: number; contractorPeople: number; stoppageHours: number } {
  const seen = new Map<string, number>();
  const add = (p: PersonRef | null | undefined, h: number | null | undefined) => { const k = txt(p); if (!k) return; seen.set(k, Math.max(seen.get(k) ?? 0, num(h) ? h : standardHours)); };
  let contractorPeople = 0; let contractorHours = 0;
  for (const w of c.work) {
    if (w.kind === 'subcontract') { const n = num(w.people) ? w.people : 0; contractorPeople += n; contractorHours += n * (num(w.hours) ? w.hours : standardHours); continue; }
    add(w.foreman, w.hours); for (const h of w.helpers ?? []) add(h, w.hours);
  }
  for (const a of c.attendance) add(a.person, a.hours);
  /* F-020: piecework counts the person a full day whatever the hours (legacy ktr in the attendance) */
  for (const k of c.piecework ?? []) add(k.person, standardHours);
  for (const o of c.office) if (o.status === 'P') add(o.person, o.hours);
  const own = [...seen.values()];
  return {
    people: own.length + contractorPeople, contractorPeople,
    manHours: Math.round((own.reduce((x, h) => x + h, 0) + contractorHours) * 100) / 100,
    stoppageHours: Math.round(c.stoppages.reduce((x, s) => x + (num(s.hours) ? s.hours : 0), 0) * 100) / 100,
  };
}

/* The progress of schedule activities from approved reports (legacy drApply, one combination rule: inventory
   weaknesses 6 and 19). An activity's percent is the weighted mean of its works' done fractions (approved quantity ÷
   total, capped at 1; a lump work counts only when done); "completed" in a report makes it 100. The actual start is the
   first approved report that reports it; the finish, the report that brings it to 100. */
/* overrides: the client's figure for a work line (line id → quantity) once we accepted it or agreed on another (legacy rule 15) */
export interface ApprovedReport { date: string; content: Pick<DailyReportContent, 'work' | 'completed'> & Partial<Pick<DailyReportContent, 'deliveries'>>; overrides?: Record<string, number> }
export interface ActivityProgress { activityId: string; percent: number; actualStart: string | null; actualFinish: string | null }
export function progressFromReports(reports: readonly ApprovedReport[], items: readonly SiteWorkItem[]): ActivityProgress[] {
  const byActivity = new Map<string, SiteWorkItem[]>();
  for (const it of items) if (it.activityId) byActivity.set(it.activityId, [...(byActivity.get(it.activityId) ?? []), it]);
  const sorted = [...reports].sort((a, b) => a.date.localeCompare(b.date));
  const qty = new Map<string, number>(); const lumpDone = new Set<string>();
  const start = new Map<string, string>(); const finish = new Map<string, string>(); const forced = new Map<string, string>();
  const freeStart = (aid: string, d: string) => { if (!start.has(aid)) start.set(aid, d); };
  const pct = (aid: string) => {
    if (forced.has(aid)) return 100;
    const list = byActivity.get(aid) ?? [];
    const w = list.reduce((x, i) => x + (i.weight > 0 ? i.weight : 1), 0);
    if (!list.length || !w) return 0;
    const done = list.reduce((x, i) => x + (i.weight > 0 ? i.weight : 1) * (i.quantity === null ? (lumpDone.has(i.id) ? 1 : 0) : Math.min(1, (qty.get(i.id) ?? 0) / (i.quantity || 1))), 0);
    return Math.round((done / w) * 10000) / 100;
  };
  for (const r of sorted) {
    const touched = new Set<string>();
    for (const w of r.content.work) {
      const it = w.workItemId ? items.find((x) => x.id === w.workItemId) : null;
      if (it) {
        /* audit PCX-01: a work measured by place earns by its parts in project controls (PC-x), never by a quantity here */
        if (it.trackedBy && it.trackedBy !== 'quantity') { if (it.activityId) touched.add(it.activityId); continue; }
        const q = r.overrides && num(r.overrides[w.id]) ? r.overrides[w.id]! : num(w.quantity) ? w.quantity : 0;
        if (it.quantity === null) { if (w.done) lumpDone.add(it.id); } else qty.set(it.id, (qty.get(it.id) ?? 0) + q);
        if (it.activityId) touched.add(it.activityId);
      } else if (w.free?.activityId && UUID.test(w.free.activityId)) freeStart(w.free.activityId, r.date);
    }
    for (const aid of r.content.completed) { forced.set(aid, r.date); touched.add(aid); }
    for (const aid of touched) { freeStart(aid, r.date); if (!finish.has(aid) && pct(aid) >= 100) finish.set(aid, r.date); }
  }
  const ids = new Set([...byActivity.keys(), ...forced.keys(), ...start.keys()]);
  return [...ids].filter((aid) => start.has(aid)).map((aid) => ({ activityId: aid, percent: pct(aid), actualStart: start.get(aid) ?? null, actualFinish: finish.get(aid) ?? null }));
}

/* F-020: the status columns of a printed report (legacy dr print): for each work of the list measured by quantity, the
   quantity today, the cumulative (approved before the day + today), the total of the work and the percent done (capped
   display at the total, never hidden beyond it: an excess shows above 100). Works outside the list and works by place
   have no total here (their progress is project controls'). */
export interface WorkStatusRow { workItemId: string; today: number; cumulative: number; total: number; percent: number }
export function workStatus(work: readonly Pick<WorkLine, 'workItemId' | 'quantity'>[], items: ReadonlyMap<string, SiteWorkItem>, approvedBefore: Readonly<Record<string, number>>): WorkStatusRow[] {
  const today = new Map<string, number>();
  for (const w of work) {
    const it = w.workItemId ? items.get(w.workItemId) : null;
    if (!it || it.quantity === null || (it.trackedBy && it.trackedBy !== 'quantity')) continue;
    today.set(it.id, (today.get(it.id) ?? 0) + (num(w.quantity) ? w.quantity : 0));
  }
  const r = (n: number) => Math.round(n * 10000) / 10000;
  return [...today].map(([id, q]) => {
    const it = items.get(id)!; const total = it.quantity!; const cumulative = r((approvedBefore[id] ?? 0) + q);
    return { workItemId: id, today: r(q), cumulative, total, percent: total > 0 ? Math.round((cumulative / total) * 10000) / 100 : 0 };
  });
}

/* ---------- S-2: materials (legacy drBal) ---------- */

export interface SiteMaterial { id: string; code: string; name: string; unit: string; required: number | null; group?: string | null }
/* a work consumes materials: factor = material per unit of work (e.g. 1.02 m3 of concrete per m3 poured) */
export interface WorkMaterials { workItemId: string; materials: { materialId: string; factor: number }[] }
export interface BalanceRow { materialId: string; required: number | null; received: number; consumed: number; stock: number; left: number | null; linked: boolean }

/* received: deliveries of approved reports; consumed: approved quantities of works × their factor; stock = received −
   consumed (negative: a use recorded whose delivery was not, or a wrong factor); left to deliver = required − received */
export function materialBalance(materials: readonly SiteMaterial[], works: readonly WorkMaterials[], reports: readonly ApprovedReport[]): BalanceRow[] {
  const received = new Map<string, number>(); const done = new Map<string, number>();
  for (const r of reports) {
    for (const d of r.content.deliveries ?? []) if (d.materialId && num(d.quantity)) received.set(d.materialId, (received.get(d.materialId) ?? 0) + d.quantity);
    for (const w of r.content.work) if (w.workItemId) done.set(w.workItemId, (done.get(w.workItemId) ?? 0) + (r.overrides && num(r.overrides[w.id]) ? r.overrides[w.id]! : num(w.quantity) ? w.quantity : 0));
  }
  const consumed = new Map<string, number>(); const linked = new Set<string>();
  for (const w of works) for (const m of w.materials) { linked.add(m.materialId); consumed.set(m.materialId, (consumed.get(m.materialId) ?? 0) + (done.get(w.workItemId) ?? 0) * (num(m.factor) ? m.factor : 0)); }
  const r2 = (n: number) => Math.round(n * 1000) / 1000;
  return materials.map((m) => {
    const rec = r2(received.get(m.id) ?? 0); const use = r2(consumed.get(m.id) ?? 0);
    return { materialId: m.id, required: m.required, received: rec, consumed: use, stock: r2(rec - use), left: m.required === null ? null : r2(Math.max(0, m.required - rec)), linked: linked.has(m.id) };
  });
}

/* ---------- S-2: safety figures of the site (legacy drHseData) ---------- */

/* LTIFR per million hours worked; TRIR per 200 000 hours (OSHA); days since the last lost-time injury */
export function safetyRates(manHours: number, lti: number, recordable: number): { ltifr: number | null; trir: number | null } {
  if (!(manHours > 0)) return { ltifr: null, trir: null };
  return { ltifr: Math.round((lti * 1_000_000 / manHours) * 100) / 100, trir: Math.round((recordable * 200_000 / manHours) * 100) / 100 };
}

/* days of a stoppage, both days included (an open one counts to today) */
export function stoppageDays(start: string, end: string | null, today: string): number {
  const to = end ?? today;
  return to >= start ? Math.round((Date.parse(to) - Date.parse(start)) / 86_400_000) + 1 : 0;
}

/* ---------------------------------------------------------------- site S-3a: faster entry (research SITE-DAILY-REPORT §4) */
export interface TodayActivity { id: string; code: string; name: string; start: string | null; finish: string | null; progress: number; ready?: boolean; blockedBy?: string[] }

/* the activities of the day's work: not finished, started or due to start within the next week, not finished long ago in
   the plan; the ready ones first (every predecessor done), then by planned start. A blocked activity stays in the list
   with its blockers: work on it gets a warning, never a refusal. */
export function todaysActivities<T extends TodayActivity>(acts: T[], date: string, horizonDays = 7): T[] {
  const day = (s: string) => Math.round(Date.parse(`${s}T00:00:00Z`) / 86_400_000);
  const d = day(date);
  return acts
    .filter((a) => a.progress < 100 && (!a.start || day(a.start) <= d + horizonDays))
    .sort((a, b) => Number(b.ready !== false) - Number(a.ready !== false) || (a.start ?? '9999').localeCompare(b.start ?? '9999') || a.code.localeCompare(b.code));
}

/* a quantity entered exactly as in each of the last reports (default: the last two) is a sign of copying without
   measuring; the work items concerned get a warning (not a refusal) */
export function repeatedQuantities(work: Pick<WorkLine, 'workItemId' | 'quantity'>[], recent: Record<string, (number | null)[]>, times = 2): string[] {
  const out: string[] = [];
  for (const w of work) {
    if (!w.workItemId || typeof w.quantity !== 'number' || w.quantity <= 0) continue;
    const r = recent[w.workItemId] ?? [];
    if (r.length >= times && r.slice(0, times).every((q) => q === w.quantity) && !out.includes(w.workItemId)) out.push(w.workItemId);
  }
  return out;
}
