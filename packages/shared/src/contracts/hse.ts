/* Health and safety API bodies (docs/modules/hse-quality.md 3). The server checks an incident again with the shared
   engine (@pax/domain hse.ts); here its shape and sizes. */
import { z } from 'zod';

const uuid = z.string().regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i);
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const text = (n: number) => z.string().trim().max(n).nullable().optional();

export const HSE_INCIDENT_KINDS = ['injury', 'near-miss', 'environment', 'property'] as const;
export const HSE_INJURY_CLASSES = ['first-aid', 'medical', 'restricted', 'lost-time', 'fatality'] as const;
export const HSE_POTENTIALS = ['low', 'medium', 'high', 'critical'] as const;
export const HSE_ROOT_CAUSES = ['people', 'procedure', 'equipment', 'environment', 'management', 'design'] as const;
export const HSE_OBS_KINDS = ['unsafe-act', 'unsafe-condition', 'positive', 'environment'] as const;
export const HSE_OBS_CATEGORIES = ['ppe', 'housekeeping', 'height', 'lifting', 'electrical', 'excavation', 'fire', 'tools', 'traffic', 'scaffolding', 'chemicals', 'other'] as const;
export const HSE_RISKS = ['low', 'medium', 'high'] as const;

export const incidentBody = z.strictObject({
  kind: z.enum(HSE_INCIDENT_KINDS), occurredOn: date, occurredTime: z.string().regex(/^\d{2}:\d{2}$/).nullable().optional(),
  title: z.string().trim().min(3).max(300), location: text(200), activityId: uuid.nullable().optional(), description: text(5000), immediateAction: text(3000),
  potential: z.enum(HSE_POTENTIALS),
  injuryClass: z.enum(HSE_INJURY_CLASSES).nullable().optional(), daysAway: z.number().int().min(0).max(180).nullable().optional(), daysRestricted: z.number().int().min(0).max(180).nullable().optional(),
  /* the person: a member's id or a name */
  person: text(200), employer: z.enum(['own', 'subcontractor']).nullable().optional(), employerName: text(200), jobTitle: text(120), bodyPart: text(120), nature: text(200),
  privacy: z.boolean().optional(), permanent: z.boolean().optional(), photos: z.array(uuid).max(8),
  expectedVersion: z.number().int().optional(),
});
export const investigationBody = z.strictObject({
  method: z.enum(['5-why', 'fishbone', 'other']), whys: z.array(z.string().trim().max(500)).max(5), rootCauses: z.array(z.enum(HSE_ROOT_CAUSES)).max(6),
  findings: text(5000), team: z.array(uuid).max(20), expectedVersion: z.number().int(),
});
export const hseActionBody = z.strictObject({ title: z.string().trim().min(3).max(300), kind: z.enum(['corrective', 'preventive']), owner: uuid, dueOn: date });
export const hseActionStepBody = z.strictObject({ step: z.enum(['done', 'verify', 'reopen', 'cancel']), note: text(1000) });
export const observationBody = z.strictObject({
  kind: z.enum(HSE_OBS_KINDS), category: z.enum(HSE_OBS_CATEGORIES), observedOn: date, location: text(200), description: z.string().trim().min(3).max(3000),
  risk: z.enum(HSE_RISKS), stopWork: z.boolean().optional(), photos: z.array(uuid).max(6), assignee: uuid.nullable().optional(), dueOn: date.nullable().optional(),
});
export const observationCloseBody = z.strictObject({ note: z.string().trim().min(3).max(1000), photos: z.array(uuid).max(4) });
export const exposureBody = z.strictObject({ from: date, to: date, hours: z.number().min(0).max(1e9), people: z.number().int().min(0).max(1e6).nullable().optional(), note: text(500) });
export const hseReasonBody = z.strictObject({ reason: z.string().trim().min(3).max(1000) });

export type IncidentBody = z.infer<typeof incidentBody>;
export type InvestigationBody = z.infer<typeof investigationBody>;
export type HseActionBody = z.infer<typeof hseActionBody>;
export type HseActionStepBody = z.infer<typeof hseActionStepBody>;
export type ObservationBody = z.infer<typeof observationBody>;
export type ObservationCloseBody = z.infer<typeof observationCloseBody>;
export type ExposureBody = z.infer<typeof exposureBody>;
