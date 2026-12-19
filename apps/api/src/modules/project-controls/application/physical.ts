/* F-006: the weights of a schedule weighted "physical": the approved three-level weight set in force (else the latest
   draft, so a project sees its weights before approving them) applied to the activities with their baseline durations
   (planned durations without a baseline) and their budgets. Shared by the schedule and the weights page. */
import type { Kysely, Transaction } from 'kysely';
import { toBin } from '@pax/db';
import { DEFAULT_WEIGHT_SET, physicalWeights, type PhaseKey, type PhysicalWeights, type WeightActivity, type WeightSetDef } from '@pax/domain';

const json = <T>(v: unknown): T => (typeof v === 'string' ? JSON.parse(v) : v) as T;
type Db = Kysely<any> | Transaction<any>;
export interface WeightAct { id: string; parentId: string | null; name: string; phase: string | null; milestone: boolean; durationDays: number; responsible: string | null }

export async function weightSetInForce(db: Db, projectId: string): Promise<{ number: number; status: 'approved' | 'draft'; definition: WeightSetDef } | null> {
  const rows = await db.selectFrom('pc_weight_sets').select(['number', 'status', 'definition']).where('project_id', '=', toBin(projectId)).where('status', 'in', ['approved', 'draft']).orderBy('number', 'desc').execute();
  const r = rows.find((x) => x.status === 'approved') ?? rows[0];
  return r ? { number: Number(r.number), status: r.status, definition: { ...DEFAULT_WEIGHT_SET, ...json<WeightSetDef>(r.definition) } } : null;
}

export async function contractScopeOf(db: Db, projectId: string): Promise<PhaseKey[]> {
  const p = await db.selectFrom('core_projects').select('contract_scope').where('id', '=', toBin(projectId)).executeTakeFirst();
  /* stored as letters ('GEPC'), as company-core keeps it */
  return (['G', 'E', 'P', 'C'] as PhaseKey[]).filter((k) => String(p?.contract_scope ?? 'GEPC').includes(k));
}

/* baseline durations of the current baseline, by activity */
export async function baselineDurations(db: Db, projectId: string): Promise<Map<string, number>> {
  const s = await db.selectFrom('pc_schedules').select('id').where('project_id', '=', toBin(projectId)).executeTakeFirst();
  if (!s) return new Map();
  const b = await db.selectFrom('pc_baselines').select('snapshot').where('schedule_id', '=', s.id).where('is_current', '=', true).executeTakeFirst();
  return new Map(b ? json<{ id: string; duration?: number }[]>(b.snapshot).filter((x) => typeof x.duration === 'number').map((x) => [x.id, x.duration!]) : []);
}

export function weightActivities(acts: readonly WeightAct[], baseline: Map<string, number>, costs: Record<string, number> | null): WeightActivity[] {
  return acts.map((a) => ({ id: a.id, parentId: a.parentId, name: a.name, phase: (a.phase as PhaseKey | null) ?? null, milestone: a.milestone, durationDays: baseline.get(a.id) ?? a.durationDays, cost: costs?.[a.id] ?? null, responsible: (a.responsible as WeightActivity['responsible']) ?? null }));
}

export async function physicalFor(db: Db, projectId: string, acts: readonly WeightAct[], costs: Record<string, number> | null, def?: WeightSetDef): Promise<PhysicalWeights | null> {
  const set = def ?? (await weightSetInForce(db, projectId))?.definition ?? DEFAULT_WEIGHT_SET;
  return physicalWeights(weightActivities(acts, await baselineDurations(db, projectId), costs), set, await contractScopeOf(db, projectId));
}
