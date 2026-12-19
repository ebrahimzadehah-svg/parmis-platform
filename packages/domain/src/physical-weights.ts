/* Physical progress weights in three levels and versioned stage percentages (F-006; legacy phys.js pmModel and the
   versioned procedure tables). Pure rules shared by the server and the browser.
   Three levels: the contract section (phase G/E/P/C, default 5/10/50/35), then the unit inside the section (the WBS
   ancestor at the chosen level), then the activity inside the unit. Each share is either given by hand or derived
   (planned duration, equal, or estimated cost). An activity's weight = section % × unit share × activity share; the
   weights of all activities add up to 1. A section out of the contract scope, an activity done by the employer or
   others, and a milestone weigh nothing; the sections left share 100 % in proportion to their given weights.
   Stage percentages: for documents and packages measured by stages (procurement, permits, quality forms, transmittals),
   each stage reached is worth a cumulative percent of the activity. Every change of a table is a new dated version; a
   stage reached is measured with the version in force on its date, so earlier reports keep their figures. */

export type PhaseKey = 'G' | 'E' | 'P' | 'C';
export const PHASE_KEYS: readonly PhaseKey[] = ['G', 'E', 'P', 'C'];
export const DEFAULT_PHASE_WEIGHTS: Record<PhaseKey, number> = { G: 5, E: 10, P: 50, C: 35 };
export type ShareMethod = 'duration' | 'equal' | 'cost' | 'manual';

export interface WeightActivity {
  id: string; parentId: string | null; name: string;
  /* own section; a leaf without one inherits its nearest ancestor's */
  phase: PhaseKey | null; milestone: boolean;
  /* baseline duration when there is one, else the planned duration (working days) */
  durationDays: number; cost: number | null;
  responsible: 'employer' | 'contractor' | 'consultant' | 'other' | null;
}
export interface WeightSetDef {
  phaseWeights: Record<PhaseKey, number>;
  /* the WBS level whose summaries are the units (1 = top) */
  unitLevel: number;
  unitMethod: ShareMethod; unitManual: Record<string, number>;
  activityMethod: ShareMethod; activityManual: Record<string, number>;
}
export const DEFAULT_WEIGHT_SET: WeightSetDef = { phaseWeights: { ...DEFAULT_PHASE_WEIGHTS }, unitLevel: 1, unitMethod: 'duration', unitManual: {}, activityMethod: 'duration', activityManual: {} };

export interface UnitWeight { key: string; unitId: string; name: string; share: number; weight: number; activities: number }
export interface PhaseWeight { phase: PhaseKey; given: number; weight: number; units: UnitWeight[] }
export interface PhysicalWeights {
  /* every weighted leaf, fractions of 1 */
  weights: Record<string, number>;
  phases: PhaseWeight[];
  /* leaves with no section, out of scope or done by others: they weigh nothing */
  noPhase: string[]; outOfScope: string[]; byOthers: string[];
  issues: ('phases-sum' | 'no-phase' | 'no-weighted-activity' | 'manual-missing')[];
}

/* the unit key of a section and a WBS unit: one WBS unit may hold activities of several sections */
export const unitKey = (phase: PhaseKey, unitId: string) => `${phase}:${unitId}`;

export function physicalWeights(acts: readonly WeightActivity[], def: WeightSetDef, scope: readonly PhaseKey[] = PHASE_KEYS): PhysicalWeights {
  const byId = new Map(acts.map((a) => [a.id, a]));
  const parents = new Set(acts.map((a) => a.parentId).filter((x): x is string => !!x));
  const level = new Map<string, number>();
  const levelOf = (a: WeightActivity): number => { const k = level.get(a.id); if (k !== undefined) return k; const v = a.parentId && byId.has(a.parentId) ? levelOf(byId.get(a.parentId)!) + 1 : 1; level.set(a.id, v); return v; };
  const phaseOf = (a: WeightActivity): PhaseKey | null => { for (let x: WeightActivity | undefined = a; x; x = x.parentId ? byId.get(x.parentId) : undefined) if (x.phase) return x.phase; return null; };
  const unitOf = (a: WeightActivity): WeightActivity => { let x = a; while (levelOf(x) > def.unitLevel && x.parentId && byId.has(x.parentId)) x = byId.get(x.parentId)!; return x; };
  const issues = new Set<PhysicalWeights['issues'][number]>();
  const noPhase: string[] = [], outOfScope: string[] = [], byOthers: string[] = [];
  /* the leaves that carry weight, grouped by section and unit */
  const groups = new Map<PhaseKey, Map<string, { unit: WeightActivity; leaves: WeightActivity[] }>>();
  for (const a of acts) {
    if (parents.has(a.id) || a.milestone) continue;
    const ph = phaseOf(a);
    if (!ph) { noPhase.push(a.id); continue; }
    if (!scope.includes(ph)) { outOfScope.push(a.id); continue; }
    if (a.responsible === 'employer' || a.responsible === 'other') { byOthers.push(a.id); continue; }
    const u = unitOf(a);
    const g = groups.get(ph) ?? new Map(); groups.set(ph, g);
    const e = g.get(u.id) ?? { unit: u, leaves: [] }; g.set(u.id, e);
    e.leaves.push(a);
  }
  if (noPhase.length) issues.add('no-phase');
  const given = PHASE_KEYS.reduce((n, p) => n + Math.max(0, def.phaseWeights[p] ?? 0), 0);
  if (Math.abs(given - 100) > 0.01) issues.add('phases-sum');
  /* the sections that hold weighted activities share 100 % in proportion to their given weights */
  const live = PHASE_KEYS.filter((p) => groups.has(p) && (def.phaseWeights[p] ?? 0) > 0);
  const liveSum = live.reduce((n, p) => n + def.phaseWeights[p], 0);
  const sizeOf = (leaves: WeightActivity[], method: ShareMethod) => (method === 'equal' ? leaves.length : method === 'cost' ? leaves.reduce((n, a) => n + Math.max(0, a.cost ?? 0), 0) : leaves.reduce((n, a) => n + Math.max(0, a.durationDays), 0));
  /* shares of items by a method; a manual share missing counts 0 and is said; nothing to share → equal */
  const share = <T>(items: T[], method: ShareMethod, size: (x: T) => number, manual: (x: T) => number | undefined): number[] => {
    const raw = items.map((x) => { if (method === 'manual') { const m = manual(x); if (m === undefined) issues.add('manual-missing'); return Math.max(0, m ?? 0); } return size(x); });
    const t = raw.reduce((n, v) => n + v, 0);
    return t > 0 ? raw.map((v) => v / t) : items.map(() => 1 / (items.length || 1));
  };
  const weights: Record<string, number> = {};
  const phases: PhaseWeight[] = PHASE_KEYS.map((p) => {
    const g = groups.get(p);
    const pw = live.includes(p) && liveSum > 0 ? def.phaseWeights[p] / liveSum : 0;
    const units = g ? [...g.values()] : [];
    /* a unit's size: its planned days or its estimated cost; equal gives every unit the same share */
    const us = share(units, def.unitMethod, (u) => (def.unitMethod === 'equal' ? 1 : sizeOf(u.leaves, def.unitMethod)), (u) => def.unitManual[unitKey(p, u.unit.id)]);
    return {
      phase: p, given: def.phaseWeights[p] ?? 0, weight: pw,
      units: units.map((u, i) => {
        const as = share(u.leaves, def.activityMethod, (a) => sizeOf([a], def.activityMethod), (a) => def.activityManual[a.id]);
        u.leaves.forEach((a, k) => { const w = pw * us[i]! * as[k]!; if (w > 0) weights[a.id] = w; });
        return { key: unitKey(p, u.unit.id), unitId: u.unit.id, name: u.unit.name, share: us[i]!, weight: pw * us[i]!, activities: u.leaves.length };
      }),
    };
  });
  if (!Object.keys(weights).length) issues.add('no-weighted-activity');
  return { weights, phases, noPhase, outOfScope, byOthers, issues: [...issues] };
}

/* ---------- versioned stage percentages ---------- */
export type ProgressStageKind = 'procurement' | 'permit' | 'qc' | 'transmittal';
export const PROGRESS_STAGE_KINDS: readonly ProgressStageKind[] = ['procurement', 'permit', 'qc', 'transmittal'];
export interface Stage { key: string; name: string; pct: number }
export interface StageTable { kind: ProgressStageKind; version: number; effectiveFrom: string; stages: Stage[] }

/* the tables a project starts from; each project changes them as its contract says (a new version) */
export const DEFAULT_STAGE_TABLES: Record<ProgressStageKind, Stage[]> = {
  procurement: [
    { key: 'mr', name: 'Material requisition issued', pct: 5 }, { key: 'rfq', name: 'Enquiry sent', pct: 10 }, { key: 'tbe', name: 'Bids evaluated', pct: 15 },
    { key: 'po', name: 'Order placed', pct: 25 }, { key: 'vdr', name: 'Vendor documents approved', pct: 35 }, { key: 'mfg', name: 'Manufacturing', pct: 55 },
    { key: 'fat', name: 'Inspection and FAT passed', pct: 70 }, { key: 'ship', name: 'Shipped', pct: 80 }, { key: 'customs', name: 'Customs cleared', pct: 90 }, { key: 'site', name: 'Delivered to site', pct: 100 },
  ],
  permit: [{ key: 'prepared', name: 'Application prepared', pct: 20 }, { key: 'submitted', name: 'Submitted', pct: 40 }, { key: 'review', name: 'Under review', pct: 60 }, { key: 'conditions', name: 'Conditions answered', pct: 80 }, { key: 'granted', name: 'Granted', pct: 100 }],
  qc: [{ key: 'requested', name: 'Inspection requested', pct: 10 }, { key: 'inspected', name: 'Inspected', pct: 60 }, { key: 'accepted', name: 'Accepted and signed', pct: 100 }],
  transmittal: [{ key: 'ifr', name: 'Issued for review', pct: 50 }, { key: 'commented', name: 'Comments answered', pct: 70 }, { key: 'ifa', name: 'Issued for approval', pct: 85 }, { key: 'ifc', name: 'Approved for construction', pct: 100 }],
};

export type StageTableIssue = 'empty' | 'duplicate-key' | 'not-increasing' | 'over-100' | 'last-not-100';
/* the stages are in order, their percentages rise and the last one completes the activity */
export function checkStageTable(stages: readonly Stage[]): StageTableIssue[] {
  const out = new Set<StageTableIssue>();
  if (!stages.length) out.add('empty');
  if (new Set(stages.map((s) => s.key)).size !== stages.length) out.add('duplicate-key');
  stages.forEach((s, i) => { if (s.pct > 100 || s.pct < 0) out.add('over-100'); if (i && s.pct <= stages[i - 1]!.pct) out.add('not-increasing'); });
  if (stages.length && stages[stages.length - 1]!.pct !== 100) out.add('last-not-100');
  return [...out];
}

/* the version in force on a date: the latest whose start is on or before it (the first one before any) */
export function stageTableAt(tables: readonly StageTable[], kind: ProgressStageKind, date: string): StageTable | null {
  const ofKind = tables.filter((t) => t.kind === kind).sort((a, b) => a.effectiveFrom.localeCompare(b.effectiveFrom) || a.version - b.version);
  if (!ofKind.length) return null;
  let found = ofKind[0]!;
  for (const t of ofKind) if (t.effectiveFrom <= date) found = t;
  return found;
}

/* the percent of a stage reached, by the table in force on its date */
export function stagePercent(tables: readonly StageTable[], kind: ProgressStageKind, stageKey: string, date: string): { pct: number; version: number } | null {
  const t = stageTableAt(tables, kind, date);
  const s = t?.stages.find((x) => x.key === stageKey);
  return t && s ? { pct: s.pct, version: t.version } : null;
}
