/* Synthetic EPC project for the website's project-controls demonstration (website audit 1405/09/23 §8).
   Fictional, but built and calculated like a real one — nothing on screen is hand-drawn:
   - a multi-level WBS (project › phase › discipline/package/area › activity) with engineering, procurement (long-lead and
     bulk packages, each RFQ → TBE → award → vendor data → manufacture → FAT → shipping), construction by area and
     commissioning by system;
   - FS / SS / FF relationships with lags, milestones, a Monday–Friday calendar;
   - the BASELINE is the plan calculated with the original durations; the CURRENT schedule has three real slips (compressor
     manufacture, rack isometrics, steel supply);
   - progress at the data date follows from the schedule: activities whose current plan finishes before the data date are
     done (actual start and finish), those spanning it are in progress with an actual start and a site productivity factor,
     the rest have not started — so no progress ever appears before an actual start;
   - dates, float, critical path, forecast, planned/actual %, baseline variance and the DCMA 14-point check come from PAX's
     own engine (@pax/domain calculateSchedule, dcma) at build time; the actual S-curve is the same engine re-run at each
     month-end data date. */
import { calculateSchedule, dcma, type ScheduleActivity, type ScheduleInput, type ScheduledActivity } from '@pax/domain';

type Rel = [string, ('FS' | 'SS' | 'FF')?, number?];
interface Def { id: string; name: string; parent: string | null; d?: number; ms?: boolean; pr?: Rel[] }

export const PROJECT_START = '2026-01-05';
export const DATA_DATE = '2026-12-14';
const CAL = { mode: 'all' as const, holidays: [], workdays: [1, 2, 3, 4, 5] };

const defs: Def[] = [];
const sum = (id: string, name: string, parent: string | null) => defs.push({ id, name, parent });
const act = (id: string, name: string, parent: string, d: number, pr: Rel[] = []) => defs.push({ id, name, parent, d, pr });
const ms = (id: string, name: string, parent: string, pr: Rel[] = []) => defs.push({ id, name, parent, ms: true, pr });

sum('NGP', 'NGP-T2 · Gas Processing Train 2', null);
ms('M00', 'Contract award · notice to proceed', 'NGP');

/* ---------- engineering ---------- */
sum('E', 'Engineering', 'NGP');
sum('E.PR', 'Process', 'E');
act('E.PR.10', 'Process design basis', 'E.PR', 25, [['M00']]);
act('E.PR.20', 'PFDs & heat and material balance', 'E.PR', 30, [['E.PR.10']]);
act('E.PR.30', 'P&IDs — issued for review', 'E.PR', 35, [['E.PR.20']]);
act('E.PR.40', 'HAZOP study & close-out', 'E.PR', 15, [['E.PR.30']]);
act('E.PR.50', 'P&IDs — issued for construction', 'E.PR', 20, [['E.PR.40']]);
sum('E.PI', 'Piping', 'E');
act('E.PI.10', 'Plot plan & equipment layout', 'E.PI', 20, [['E.PR.20', 'SS', 10]]);
act('E.PI.20', '3D model — 30 % review', 'E.PI', 30, [['E.PI.10']]);
act('E.PI.30', '3D model — 60 % review', 'E.PI', 35, [['E.PI.20'], ['E.PR.40']]);
act('E.PI.40', 'Piping MTO — lot 1 (rack & bulk)', 'E.PI', 10, [['E.PI.30']]);
act('E.PI.50', '3D model — 90 % review', 'E.PI', 30, [['E.PI.30'], ['E.PR.50']]);
act('E.PI.60', 'Isometrics — Area 30 pipe rack', 'E.PI', 35, [['E.PI.50']]);
act('E.PI.70', 'Isometrics — Area 20 compression', 'E.PI', 40, [['E.PI.50', 'SS', 15]]);
act('E.PI.80', 'Isometrics — Area 10 inlet & columns', 'E.PI', 30, [['E.PI.50']]);
act('E.PI.90', 'Piping MTO — lot 2 (area piping)', 'E.PI', 10, [['E.PI.50']]);
sum('E.CS', 'Civil & structural', 'E');
act('E.CS.10', 'Geotechnical investigation', 'E.CS', 25, [['M00']]);
act('E.CS.20', 'Foundation design — Areas 10/20/30', 'E.CS', 35, [['E.CS.10'], ['E.PI.10']]);
act('E.CS.30', 'Pipe-rack steel design PR-01…PR-05', 'E.CS', 30, [['E.PI.20']]);
act('E.CS.40', 'Steel connection design & shop drawings', 'E.CS', 25, [['E.CS.30']]);
act('E.CS.50', 'Substation & control building design', 'E.CS', 35, [['E.CS.10']]);
sum('E.ME', 'Mechanical', 'E');
act('E.ME.10', 'Datasheets — compressor K-201', 'E.ME', 20, [['E.PR.20']]);
act('E.ME.20', 'Datasheets — exchangers E-201…E-206', 'E.ME', 20, [['E.PR.20']]);
act('E.ME.30', 'Datasheets — columns C-101/C-102', 'E.ME', 20, [['E.PR.20']]);
sum('E.EI', 'Electrical & instrumentation', 'E');
act('E.EI.10', 'Single-line diagrams & load list', 'E.EI', 25, [['E.PR.10']]);
act('E.EI.20', 'Instrument index & datasheets', 'E.EI', 30, [['E.PR.30']]);
act('E.EI.30', 'Cable schedules & routing', 'E.EI', 35, [['E.PI.30']]);
act('E.EI.40', 'Loop diagrams & cause-and-effect', 'E.EI', 30, [['E.EI.20'], ['E.PR.50']]);
ms('M10', 'Engineering substantially complete', 'E', [['E.PI.60'], ['E.PI.70'], ['E.PI.80'], ['E.EI.40'], ['E.CS.40']]);

/* ---------- procurement ---------- */
sum('P', 'Procurement', 'NGP');
const pkg = (id: string, name: string, parent: string, after: Rel[], steps: [string, number][]) => {
  sum(id, name, parent);
  let prev: Rel[] = after;
  steps.forEach(([n, d], i) => { const sid = `${id}.${(i + 1) * 10}`; act(sid, n, id, d, prev); prev = [[sid]]; });
  return `${id}.${steps.length * 10}`;
};
sum('P.LL', 'Long-lead equipment', 'P');
const K201 = pkg('P.LL.K201', 'Compressor K-201', 'P.LL', [['E.ME.10']], [['RFQ & bids', 20], ['Technical bid evaluation', 15], ['Purchase order award', 10], ['Vendor drawings & data', 30], ['Casing & rotor manufacture', 44], ['Assembly', 40], ['Mechanical run test (FAT)', 10], ['Preservation & sea freight', 35]]);
const EXCH = pkg('P.LL.E200', 'Exchangers E-201…E-206', 'P.LL', [['E.ME.20']], [['RFQ & bids', 20], ['Technical bid evaluation', 12], ['Purchase order award', 8], ['Vendor drawings & data', 25], ['Material procurement', 30], ['Fabrication', 44], ['Hydrotest & FAT', 10], ['Shipping', 25]]);
const COLS = pkg('P.LL.C100', 'Columns C-101/C-102', 'P.LL', [['E.ME.30']], [['RFQ & bids', 20], ['Technical bid evaluation', 12], ['Purchase order award', 8], ['Vendor drawings & data', 25], ['Shell fabrication', 44], ['Internals & PWHT', 30], ['Inspection & FAT', 8], ['Heavy transport', 20]]);
const SWG = pkg('P.LL.SWG', 'Switchgear & MCC', 'P.LL', [['E.EI.10']], [['RFQ & bids', 15], ['Technical bid evaluation', 10], ['Purchase order award', 5], ['Vendor drawings', 20], ['Manufacture', 44], ['FAT', 5], ['Delivery', 15]]);
const DCS = pkg('P.LL.DCS', 'Control system (DCS/SIS)', 'P.LL', [['E.EI.20']], [['RFQ & bids', 15], ['Technical bid evaluation', 10], ['Purchase order award', 5], ['Configuration & build', 44], ['Integrated FAT', 10], ['Delivery', 10]]);
sum('P.BK', 'Bulk materials', 'P');
const PIPE1 = pkg('P.BK.PL1', 'Pipe & fittings — lot 1', 'P.BK', [['E.PI.40']], [['Enquiry & award', 15], ['Manufacture & mill tests', 40], ['Delivery to site', 20]]);
const PIPE2 = pkg('P.BK.PL2', 'Pipe & fittings — lot 2', 'P.BK', [['E.PI.90']], [['Enquiry & award', 15], ['Manufacture & mill tests', 40], ['Delivery to site', 20]]);
const STEEL = pkg('P.BK.STL', 'Structural steel PR-01…PR-05', 'P.BK', [['E.CS.40']], [['Enquiry & award', 12], ['Fabrication & galvanising', 40], ['Delivery to site', 10]]);
const CABLE = pkg('P.BK.CBL', 'Cables & trays', 'P.BK', [['E.EI.30']], [['Enquiry & award', 12], ['Manufacture', 35], ['Delivery to site', 15]]);
const VALVE = pkg('P.BK.VLV', 'Valves — long-lead package V-07', 'P.BK', [['E.PR.50']], [['Enquiry & award', 15], ['Manufacture & testing', 44], ['Delivery to site', 15]]);
const INSTR = pkg('P.BK.INS', 'Field instruments', 'P.BK', [['E.EI.20']], [['Enquiry & award', 15], ['Manufacture & calibration', 40], ['Delivery to site', 15]]);

/* ---------- construction ---------- */
sum('C', 'Construction', 'NGP');
sum('C.EN', 'Site enabling', 'C');
act('C.EN.10', 'Mobilisation & temporary facilities', 'C.EN', 20, [['E.CS.10']]);
act('C.EN.20', 'Site grading & drainage', 'C.EN', 30, [['C.EN.10']]);
act('C.EN.30', 'Underground utilities — Area 40', 'C.EN', 30, [['C.EN.20']]);
sum('C.30', 'Area 30 · pipe rack', 'C');
act('C.30.10', 'Foundations PR-01…PR-05', 'C.30', 35, [['C.EN.20'], ['E.CS.20']]);
act('C.30.20', 'Steel erection PR-01…PR-05', 'C.30', 40, [['C.30.10'], [STEEL]]);
act('C.30.30', 'Rack piping erection', 'C.30', 44, [['C.30.20', 'SS', 15], [PIPE1], ['E.PI.60']]);
act('C.30.40', 'Cable trays on rack', 'C.30', 25, [['C.30.20'], [CABLE]]);
ms('M30', 'Pipe rack mechanically complete', 'C.30', [['C.30.30'], ['C.30.40']]);
sum('C.20', 'Area 20 · compression', 'C');
act('C.20.10', 'Foundations — exchangers & piping', 'C.20', 35, [['C.EN.20'], ['E.CS.20']]);
act('C.20.20', 'K-201 block foundation', 'C.20', 30, [['C.EN.20'], ['E.CS.20']]);
act('C.20.30', 'Set exchangers E-201…E-206', 'C.20', 10, [['C.20.10'], [EXCH]]);
act('C.20.40', 'Set, align & grout K-201', 'C.20', 12, [['C.20.20'], [K201]]);
act('C.20.50', 'Area 20 piping erection', 'C.20', 44, [['C.20.30'], [PIPE2], ['E.PI.70']]);
act('C.20.60', 'K-201 piping & alignment check', 'C.20', 20, [['C.20.40']]);
act('C.20.70', 'Area 20 E&I installation', 'C.20', 40, [['C.20.50', 'SS', 15], [CABLE], [INSTR]]);
ms('M20', 'Area 20 mechanically complete', 'C.20', [['C.20.60'], ['C.20.70']]);
sum('C.10', 'Area 10 · inlet & columns', 'C');
act('C.10.10', 'Column foundations', 'C.10', 30, [['C.EN.20'], ['E.CS.20']]);
act('C.10.20', 'Set columns C-101/C-102', 'C.10', 15, [['C.10.10'], [COLS]]);
act('C.10.30', 'Area 10 piping erection', 'C.10', 40, [['C.10.20'], [PIPE2], ['E.PI.80']]);
act('C.10.40', 'Area 10 E&I installation', 'C.10', 30, [['C.10.30', 'SS'], [CABLE], [INSTR]]);
ms('M15', 'Area 10 mechanically complete', 'C.10', [['C.10.30'], ['C.10.40']]);
sum('C.40', 'Area 40 · substation & utilities', 'C');
act('C.40.10', 'Substation & control building', 'C.40', 44, [['C.EN.30'], ['E.CS.50']]);
act('C.40.20', 'Install switchgear & MCC', 'C.40', 20, [['C.40.10'], [SWG]]);
act('C.40.30', 'Install DCS/SIS cabinets', 'C.40', 12, [['C.40.10'], [DCS]]);
act('C.40.40', 'Cable pulling & terminations', 'C.40', 44, [['C.40.20'], ['C.30.40']]);
sum('C.MC', 'Completion', 'C');
act('C.MC.10', 'Hydrotest — test packs 01–48', 'C.MC', 35, [['M30'], ['C.20.50'], ['C.10.30']]);
act('C.MC.20', 'Insulation & painting', 'C.MC', 40, [['C.MC.10', 'SS', 15]]);
act('C.MC.30', 'Valves & instruments final installation', 'C.MC', 20, [[VALVE], ['C.MC.10', 'SS', 10]]);
ms('M40', 'Mechanical completion — Train 2', 'C.MC', [['C.MC.20'], ['C.MC.30'], ['C.40.40'], ['M20'], ['M15']]);

/* ---------- commissioning ---------- */
sum('K', 'Commissioning & start-up', 'NGP');
act('K.10', 'Pre-commissioning — systems 01–24', 'K', 40, [['C.MC.10', 'SS', 20], ['C.40.40']]);
act('K.20', 'Loop checks & function tests', 'K', 30, [['K.10', 'SS'], ['C.40.30']]);
act('K.30', 'K-201 run-in & commissioning', 'K', 20, [['M40'], ['K.20']]);
ms('M50', 'Ready for start-up', 'K', [['K.30'], ['K.10']]);
act('K.40', 'Start-up & performance test', 'K', 25, [['M50']]);
ms('M60', 'Provisional acceptance · handover', 'K', [['K.40']]);

/* the current schedule's slips against the baseline (working days added) */
export const SLIPS: Record<string, number> = { 'P.LL.K201.50': 36, 'E.PI.60': 10, 'P.BK.STL.20': 8 };

/* ---------- calculation ---------- */
const hash = (s: string) => { let h = 2166136261; for (const ch of s) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); } return (h >>> 0) / 4294967295; };
const toActs = (slip: boolean): ScheduleActivity[] => defs.map((d) => ({
  id: d.id, name: d.name, parentId: d.parent, durationDays: d.ms ? 0 : d.d ? d.d + (slip ? SLIPS[d.id] ?? 0 : 0) : 0, milestone: Boolean(d.ms),
  predecessors: (d.pr ?? []).map(([id, type = 'FS', lag = 0]) => ({ id, type, lagDays: lag })),
}));
const run = (input: ScheduleInput) => { const r = calculateSchedule(input); if (!r.ok) throw new Error(`schedule: ${JSON.stringify(r.issues)}`); return r; };
const dayDiff = (a: string, b: string) => Math.round((Date.parse(a) - Date.parse(b)) / 86_400_000);

/* baseline: the plan with the original durations */
const planBase = run({ start: PROJECT_START, calendar: CAL, activities: toActs(false) });
const baseline = Object.fromEntries(planBase.activities.filter((a) => !a.summary).map((a) => [a.id, { start: a.earlyStart, finish: a.earlyFinish }]));
/* the current plan (with the slips) gives when work actually happened up to any status date */
const planNow = run({ start: PROJECT_START, calendar: CAL, activities: toActs(true) });
const nowById = new Map(planNow.activities.map((a) => [a.id, a]));
const summaries = new Set(defs.filter((d) => defs.some((k) => k.parent === d.id)).map((d) => d.id));

/* progress at a status date: done before it, in progress across it (site productivity 0.78–1.0), not started after */
function progressAt(date: string): ScheduleActivity[] {
  return toActs(true).map((a) => {
    if (summaries.has(a.id)) return a;
    const p = nowById.get(a.id)!;
    if (p.earlyFinish < date && (a.milestone ? p.earlyStart < date : true)) return { ...a, progress: 1, actualStart: p.earlyStart, actualFinish: a.milestone ? p.earlyStart : p.earlyFinish };
    if (!a.milestone && p.earlyStart < date) {
      const span = Math.max(1, dayDiff(p.earlyFinish, p.earlyStart) + 1);
      const elapsed = dayDiff(date, p.earlyStart);
      const factor = 0.78 + 0.22 * hash(a.id);
      return { ...a, progress: Math.min(0.95, Math.max(0.02, (elapsed / span) * factor)), actualStart: p.earlyStart };
    }
    return a;
  });
}
/* progress weights (PC-9): working days × an effort factor per phase, so construction weighs as it does in man-hours */
const PHASE_W: Record<string, number> = { E: 1, P: 0.4, C: 3, K: 2 };
const weights = Object.fromEntries(defs.filter((d) => !summaries.has(d.id) && !d.ms).map((d) => [d.id, (d.d ?? 0) * (PHASE_W[d.id.split('.')[0]] ?? 1)]));
export const INPUT: ScheduleInput = { start: PROJECT_START, calendar: CAL, dataDate: DATA_DATE, baseline, weights, activities: progressAt(DATA_DATE) };
export const RESULT = run(INPUT);
export const DCMA = dcma(INPUT, RESULT);

/* actual S-curve: the same engine at every month end up to the data date */
const monthEnds: string[] = [];
for (let m = 0; ; m++) { const d = new Date(Date.UTC(2026, m + 1, 0)).toISOString().slice(0, 10); if (d >= DATA_DATE) break; monthEnds.push(d); }
export const ACTUAL_CURVE = [{ date: PROJECT_START, actual: 0 }, ...monthEnds.map((d) => ({ date: d, actual: run({ ...INPUT, dataDate: d, activities: progressAt(d) }).totals.actualPct })), { date: DATA_DATE, actual: RESULT.totals.actualPct }];
export const PLANNED_CURVE = RESULT.totals.curve;

/* ---------- what the page shows ---------- */
export interface Row extends ScheduledActivity { name: string; parent: string | null; level: number; preds: string[]; succs: string[] }
const defById = new Map(defs.map((d) => [d.id, d]));
const level = (id: string): number => { const p = defById.get(id)!.parent; return p ? level(p) + 1 : 0; };
const succs = new Map<string, string[]>();
for (const d of defs) for (const [p, t = 'FS', l = 0] of d.pr ?? []) succs.set(p, [...(succs.get(p) ?? []), `${d.id} ${t}${l ? (l > 0 ? '+' : '') + l : ''}`]);
export const ROWS: Row[] = RESULT.activities.map((a) => {
  const d = defById.get(a.id)!;
  return { ...a, name: d.name, parent: d.parent, level: level(a.id), preds: (d.pr ?? []).map(([p, t = 'FS', l = 0]) => `${p} ${t}${l ? (l > 0 ? '+' : '') + l : ''}`), succs: succs.get(a.id) ?? [] };
});
const leaves = ROWS.filter((r) => !r.summary);
export const STATS = {
  activities: leaves.filter((r) => !r.milestone).length,
  milestones: leaves.filter((r) => r.milestone).length,
  relationships: defs.reduce((n, d) => n + (d.pr?.length ?? 0), 0),
  critical: leaves.filter((r) => r.forecastCritical && r.status !== 'done').length,
  planned: RESULT.totals.plannedPct, actual: RESULT.totals.actualPct,
  spi: RESULT.totals.plannedPct ? RESULT.totals.actualPct / RESULT.totals.plannedPct : 0,
  forecastFinish: RESULT.totals.forecastFinish, baselineFinish: RESULT.totals.baselineFinish!, finishVariance: RESULT.totals.finishVariance!,
  dcmaPass: DCMA.filter((c) => c.pass === true).length, dcmaApplicable: DCMA.filter((c) => c.pass !== null).length,
};

/* The film's moment, recalculated for real: a progress report from site on the open construction activity with the least
   float is approved (+9 points) and the engine runs again — the new activity %, project % and forecast are its output. */
const target = leaves.filter((r) => r.status === 'in-progress' && r.id.startsWith('C.')).sort((a, b) => (a.forecastFloat ?? 0) - (b.forecastFloat ?? 0))[0]!;
const before = byIdInput(target.id).progress ?? 0;
const after = Math.min(0.99, before + 0.09);
const RESULT2 = run({ ...INPUT, activities: INPUT.activities.map((a) => (a.id === target.id ? { ...a, progress: after } : a)) });
function byIdInput(id: string) { return INPUT.activities.find((a) => a.id === id)!; }
export const APPROVAL = {
  id: target.id, name: target.name, from: Math.round(before * 100), to: Math.round(after * 100),
  projectFrom: RESULT.totals.actualPct, projectTo: RESULT2.totals.actualPct,
  forecastFrom: RESULT.totals.forecastFinish, forecastTo: RESULT2.totals.forecastFinish,
};

/* The cinematic window's rows (about 34): the project and its phases, the open critical path, the work in progress around
   the data date and the milestones — in WBS order, as a planner would filter the view. */
const keep = new Set<string>(['NGP', 'E', 'P', 'C', 'K', APPROVAL.id]);
for (const r of leaves) if (r.forecastCritical && r.status !== 'done') keep.add(r.id);
for (const r of leaves) if (r.milestone && ['M10', 'M30', 'M40', 'M50', 'M60'].includes(r.id)) keep.add(r.id);
for (const r of leaves.filter((r) => r.status === 'in-progress').sort((a, b) => (a.forecastFloat ?? 0) - (b.forecastFloat ?? 0))) { if (keep.size >= 34) break; keep.add(r.id); }
for (const r of leaves.filter((r) => r.status === 'done').sort((a, b) => b.earlyFinish.localeCompare(a.earlyFinish))) { if (keep.size >= 34) break; keep.add(r.id); }
export const FOCUS = ROWS.filter((r) => keep.has(r.id));
