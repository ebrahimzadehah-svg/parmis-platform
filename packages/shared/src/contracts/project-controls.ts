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
const evidenceRef = z.string().trim().max(120).nullable();
const evidenceUrl = z.string().trim().max(500).regex(/^https:\/\/\S+$/, 'https:// link').nullable();
export const SCHEDULE_LIMITS = { activities: 2000, predecessors: 50, holidays: 400 } as const;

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
});
export type SaveScheduleBody = z.infer<typeof saveScheduleBody>;

/* Progress update without changing the plan (permission project-controls.progress.update) */
/* evidence (minutes, letter or archive number, and a link) is part of recording progress; left out = unchanged */
export const progressItem = z.strictObject({ id: uuid, progress: z.number().min(0).max(100), actualStart: date.nullable(), actualFinish: date.nullable(), evidenceRef: evidenceRef.optional(), evidenceUrl: evidenceUrl.optional() });
export const saveProgressBody = z.strictObject({
  version: z.number().int().min(1),
  dataDate: date,
  items: z.array(progressItem).max(SCHEDULE_LIMITS.activities),
});
export type SaveProgressBody = z.infer<typeof saveProgressBody>;

/* Baselines (PC-4) */
export const BASELINE_REASONS = ['initial', 'variation', 'extension-of-time', 'excusable-delay', 'resequencing', 'other'] as const;
export const createBaselineBody = z.strictObject({ reason: z.enum(BASELINE_REASONS), note: z.string().trim().max(1000).optional(), makeCurrent: z.boolean().optional(), submitted: z.boolean().optional() });
export type CreateBaselineBody = z.infer<typeof createBaselineBody>;
/* client response: 1 and 2 approve, 3 asks for a revision; "deemed" is acceptance by the contract's deadline */
export const baselineResponseBody = z.strictObject({ code: z.enum(['1', '2', '3', 'deemed']), reference: z.string().trim().max(120).optional(), date: date, note: z.string().trim().max(1000).optional() });
export type BaselineResponseBody = z.infer<typeof baselineResponseBody>;
