/* Project controls API bodies (docs/modules/project-controls.md). The whole schedule is saved at once (the grid in the
   project workspace) and calculated on the server; version guards against two people saving over each other. */
import { z } from 'zod';

const uuid = z.string().regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i);
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const CALENDAR_MODES = ['all', 'fri', 'thufri'] as const;
export const REL_TYPES = ['FS', 'SS', 'FF', 'SF', 'FSM'] as const;
export const CONSTRAINT_TYPES = ['SNET', 'SNLT', 'SO', 'FNET', 'FNLT', 'FO', 'MS', 'MF', 'ALAP'] as const;
/* PC-5: who is responsible for an activity or milestone, and the contract section it belongs to (inherited) */
export const RESPONSIBLES = ['employer', 'contractor', 'consultant', 'other'] as const;
export const PHASES = ['G', 'E', 'P', 'C'] as const;
/* PC-9: calendars (D-04), weights and steps */
const workdays = z.array(z.number().int().min(1).max(7)).min(1).max(7).refine((a) => new Set(a).size === a.length, 'Repeated day');
export const calendarBody = z.strictObject({ id: uuid, name: z.string().trim().min(1).max(120), workdays, holidays: z.array(date).max(400), extraWorkdays: z.array(date).max(400) });
export const stepBody = z.strictObject({ name: z.string().trim().min(1).max(200), weight: z.number().gt(0).max(1e6), done: z.boolean() });
export const WEIGHT_MODES = ['duration', 'manual', 'cost'] as const;
const evidenceRef = z.string().trim().max(120).nullable();
const evidenceUrl = z.string().trim().max(500).regex(/^https:\/\/\S+$/, 'https:// link').nullable();
export const SCHEDULE_LIMITS = { activities: 2000, predecessors: 50, holidays: 400, assignments: 40, resources: 2000, overheads: 300 } as const;

/* Resources (PC-6): five kinds; labor and equipment are counted per working day, the others by quantity */
export const RESOURCE_KINDS = ['labor', 'equipment', 'material', 'subcontract', 'other'] as const;
const qty = z.number().min(0).max(1e12);
export const assignmentBody = z.strictObject({ resourceId: uuid, unitsPerDay: qty.nullable().optional(), quantity: qty.nullable().optional() })
  .refine((a) => (a.unitsPerDay ?? 0) > 0 || (a.quantity ?? 0) > 0, { message: 'A number per day or a quantity', path: ['quantity'] });
export const resourceBody = z.strictObject({
  id: uuid, libraryId: uuid.nullable().optional(),
  code: z.string().trim().min(1).max(40), name: z.string().trim().min(1).max(200), kind: z.enum(RESOURCE_KINDS),
  unit: z.string().trim().min(1).max(20),
  /* left out by someone who may not see prices: the stored price is kept */
  unitPrice: z.number().min(0).max(1e14).nullable().optional(),
  currency: z.string().trim().regex(/^[A-Z]{3}$/),
  capacity: z.number().min(0).max(1e9).nullable().optional(),
  group: z.string().trim().max(100).nullable().optional(), note: z.string().trim().max(500).nullable().optional(), active: z.boolean().optional(),
  /* PC-7: the cost account the resource's cost rolls into */
  costAccountId: uuid.nullable().optional(),
});
export const overheadBody = z.strictObject({ resourceId: uuid, unitsPerDay: z.number().gt(0).max(1e6), from: date.nullable(), to: date.nullable(), note: z.string().trim().max(200).nullable().optional() })
  .refine((o) => !o.from || !o.to || o.from <= o.to, { message: 'From is after to', path: ['to'] });
export const saveProjectResourcesBody = z.strictObject({ resources: z.array(resourceBody).max(SCHEDULE_LIMITS.resources), overheads: z.array(overheadBody).max(SCHEDULE_LIMITS.overheads) });
export type SaveProjectResourcesBody = z.infer<typeof saveProjectResourcesBody>;
export const saveResourceLibraryBody = z.strictObject({ resources: z.array(resourceBody.omit({ libraryId: true })).max(SCHEDULE_LIMITS.resources) });
export type SaveResourceLibraryBody = z.infer<typeof saveResourceLibraryBody>;

export const scheduleActivityBody = z.strictObject({
  id: uuid,
  parentId: uuid.nullable(),
  code: z.string().trim().min(1).max(40),
  name: z.string().trim().min(1).max(300),
  durationDays: z.number().min(0).max(36500),
  milestone: z.boolean(),
  milestoneKind: z.enum(['start', 'finish']).nullable().optional(),
  constraint: z.strictObject({ type: z.enum(CONSTRAINT_TYPES), date: date.nullable() }).nullable().optional(),
  predecessors: z.array(z.strictObject({ id: uuid, type: z.enum(REL_TYPES), lagDays: z.number().min(-3650).max(3650) })).max(SCHEDULE_LIMITS.predecessors),
  /* progress (PC-3): percent 0..100 and actual dates */
  progress: z.number().min(0).max(100).optional(),
  actualStart: date.nullable().optional(),
  actualFinish: date.nullable().optional(),
  /* milestones and contract scope (PC-5) */
  responsible: z.enum(RESPONSIBLES).nullable().optional(),
  phase: z.enum(PHASES).nullable().optional(),
  evidenceRef: evidenceRef.optional(),
  evidenceUrl: evidenceUrl.optional(),
  /* resources (PC-6): the internal estimated duration and the resources of the activity */
  internalDays: z.number().min(0).max(36500).nullable().optional(),
  resources: z.array(assignmentBody).max(SCHEDULE_LIMITS.assignments).optional(),
  /* PC-9 */
  calendarId: uuid.nullable().optional(),
  weight: z.number().min(0).max(1e15).nullable().optional(),
  steps: z.array(stepBody).max(30).nullable().optional(),
});

export const saveScheduleBody = z.strictObject({
  /* null when the project has no schedule yet; otherwise the version that was read */
  version: z.number().int().min(1).nullable(),
  startDate: date,
  calendar: z.enum(CALENDAR_MODES),
  holidays: z.array(date).max(SCHEDULE_LIMITS.holidays),
  deadline: date.nullable(),
  dataDate: date.nullable(),
  activities: z.array(scheduleActivityBody).max(SCHEDULE_LIMITS.activities),
  /* PC-9: the project week (overrides the mode), extra working dates, activity calendars and the weighting */
  workdays: workdays.nullable().optional(),
  extraWorkdays: z.array(date).max(400).optional(),
  calendars: z.array(calendarBody).max(30).optional(),
  weightMode: z.enum(WEIGHT_MODES).optional(),
});
export type SaveScheduleBody = z.infer<typeof saveScheduleBody>;

/* Progress update without changing the plan (permission project-controls.progress.update) */
/* evidence (minutes, letter or archive number, and a link) is part of recording progress; left out = unchanged */
export const progressItem = z.strictObject({ id: uuid, progress: z.number().min(0).max(100), actualStart: date.nullable(), actualFinish: date.nullable(), evidenceRef: evidenceRef.optional(), evidenceUrl: evidenceUrl.optional(),
  /* which steps are done (by position); the names and weights stay as planned */
  stepsDone: z.array(z.boolean()).max(30).optional() });
export const saveProgressBody = z.strictObject({
  version: z.number().int().min(1),
  dataDate: date,
  items: z.array(progressItem).max(SCHEDULE_LIMITS.activities),
});
export type SaveProgressBody = z.infer<typeof saveProgressBody>;

/* ADR-089: progress proposed by another module (site, engineering) is approved or rejected by project controls */
export const PROGRESS_SOURCES = ['site', 'engineering'] as const;
export const progressDecisionBody = z.strictObject({
  ids: z.array(uuid).min(1).max(500),
  decision: z.enum(['approve', 'reject']),
  note: z.string().trim().max(500).nullable().optional(),
});
export type ProgressDecisionBody = z.infer<typeof progressDecisionBody>;
/* per project: does a source wait for approval, or apply at once */
export const progressPolicyBody = z.strictObject({ site: z.enum(['approve', 'auto']).optional(), engineering: z.enum(['approve', 'auto']).optional() });
export type ProgressPolicyBody = z.infer<typeof progressPolicyBody>;

/* Baselines (PC-4) */
export const BASELINE_REASONS = ['initial', 'variation', 'extension-of-time', 'excusable-delay', 'resequencing', 'other'] as const;
export const createBaselineBody = z.strictObject({ reason: z.enum(BASELINE_REASONS), note: z.string().trim().max(1000).optional(), makeCurrent: z.boolean().optional(), submitted: z.boolean().optional() });
export type CreateBaselineBody = z.infer<typeof createBaselineBody>;
/* client response: 1 and 2 approve, 3 asks for a revision; "deemed" is acceptance by the contract's deadline */
export const baselineResponseBody = z.strictObject({ code: z.enum(['1', '2', '3', 'deemed']), reference: z.string().trim().max(120).optional(), date: date, note: z.string().trim().max(1000).optional() });
export type BaselineResponseBody = z.infer<typeof baselineResponseBody>;

/* Cost control and EVM (PC-7) */
export const EAC_METHODS = ['cpispi', 'cpi', 'bac', 'mgmt', 'cbs'] as const;
const currency = z.string().trim().regex(/^[A-Z]{3}$/);
const money = z.number().min(-1e15).max(1e15);
export const costSettingsBody = z.strictObject({
  baseCurrency: currency,
  /* units of the base currency for one unit of each other currency */
  rates: z.record(currency, z.number().gt(0).max(1e12)).refine((r) => Object.keys(r).length <= 30, 'At most 30 rates'),
  eacMethod: z.enum(EAC_METHODS), etcManual: z.number().min(0).max(1e15).nullable(), bacManual: z.number().gt(0).max(1e15).nullable(), advancesInAc: z.boolean(),
});
export type CostSettingsBody = z.infer<typeof costSettingsBody>;
export const costAccountBody = z.strictObject({
  id: uuid, code: z.string().trim().min(1).max(40), name: z.string().trim().min(1).max(200), budgetMode: z.enum(['resources', 'manual']),
  budgetManual: z.number().min(0).max(1e15).nullable().optional(), budgetChanges: money.optional(), etcManual: z.number().min(0).max(1e15).nullable().optional(), note: z.string().trim().max(500).nullable().optional(),
});
export const costAccountsBody = z.strictObject({ accounts: z.array(costAccountBody).max(500) });
export type CostAccountsBody = z.infer<typeof costAccountsBody>;
export const COMMITMENT_KINDS = ['po', 'subcontract', 'service'] as const;
export const commitmentBody = z.strictObject({
  kind: z.enum(COMMITMENT_KINDS), number: z.string().trim().min(1).max(60), vendor: z.string().trim().min(1).max(200), description: z.string().trim().max(500).nullable().optional(),
  amount: z.number().min(0).max(1e15), currency, date, endDate: date.nullable().optional(), status: z.enum(['open', 'closed', 'cancelled']), costAccountId: uuid.nullable().optional(),
});
export type CommitmentBody = z.infer<typeof commitmentBody>;
/* a negative amount is a credit (a refund or a credit note) */
export const costEntryBody = z.strictObject({
  date, amount: money.refine((v) => v !== 0, 'Not zero'), currency, costAccountId: uuid.nullable().optional(), commitmentId: uuid.nullable().optional(),
  description: z.string().trim().min(1).max(500), vendor: z.string().trim().max(200).nullable().optional(), reference: z.string().trim().max(120).nullable().optional(), advance: z.boolean().optional(),
});
export type CostEntryBody = z.infer<typeof costEntryBody>;

/* Period closing (PC-8) */
export const closePeriodBody = z.strictObject({ through: date, reason: z.string().trim().max(500).optional() });
export type ClosePeriodBody = z.infer<typeof closePeriodBody>;
export const reopenPeriodBody = z.strictObject({ reason: z.string().trim().min(3).max(500) });
export type ReopenPeriodBody = z.infer<typeof reopenPeriodBody>;

/* Change management (PC-8b) */
export const CHANGE_SOURCES = ['employer', 'design', 'site', 'regulatory', 'contractor'] as const;
const amount = z.number().min(-1e15).max(1e15);
export const changeBody = z.strictObject({
  title: z.string().trim().min(1).max(300), source: z.enum(CHANGE_SOURCES), identifiedOn: date, description: z.string().trim().max(4000).nullable().optional(),
  probability: z.number().int().min(0).max(100).nullable().optional(), currency,
  /* left out by someone who may not see costs: the stored figures are kept */
  estRevenue: amount.optional(), estCost: amount.optional(), estDays: z.number().int().min(-3650).max(3650),
  activities: z.array(uuid).max(50), costSplit: z.array(z.strictObject({ accountId: uuid, amount })).max(30).optional(),
});
export type ChangeBody = z.infer<typeof changeBody>;
export const createChangeBody = changeBody.extend({ kind: z.enum(['trend', 'cr']) });
export type CreateChangeBody = z.infer<typeof createChangeBody>;
export const changeTransitionBody = z.strictObject({
  to: z.enum(['draft', 'submitted', 'approved', 'rejected', 'withdrawn']), date, reference: z.string().trim().max(120).optional(),
  /* the client's approval: what the variation order grants */
  approved: z.strictObject({ revenue: amount, cost: amount, days: z.number().int().min(-3650).max(3650) }).optional(),
});
export type ChangeTransitionBody = z.infer<typeof changeTransitionBody>;
export const applyChangeBody = z.strictObject({
  budget: z.boolean(), accountId: uuid.nullable().optional(),
  schedule: z.strictObject({ mode: z.enum(['new', 'extend']) }).nullable(),
});
export type ApplyChangeBody = z.infer<typeof applyChangeBody>;

/* Weekly work plans (PC-9, Last Planner) */
export const RNC_REASONS = ['predecessor', 'materials', 'labor', 'equipment', 'design', 'client', 'weather', 'permit', 'subcontractor', 'other'] as const;
export const weeklyPlanBody = z.strictObject({ items: z.array(z.strictObject({ activityId: uuid, targetPct: z.number().min(0).max(100).nullable().optional(), note: z.string().trim().max(300).nullable().optional() })).max(300) });
export type WeeklyPlanBody = z.infer<typeof weeklyPlanBody>;
export const closePlanBody = z.strictObject({ results: z.array(z.strictObject({ activityId: uuid, done: z.boolean(), reason: z.enum(RNC_REASONS).nullable().optional(), note: z.string().trim().max(300).nullable().optional() })).max(300) })
  .refine((b) => b.results.every((r) => r.done || r.reason), { message: 'A reason for every commitment not done', path: ['results'] });
export type ClosePlanBody = z.infer<typeof closePlanBody>;
