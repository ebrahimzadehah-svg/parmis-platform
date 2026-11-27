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

/* ---------- the professional incident case (ADR-046 phase B) ---------- */
export const HSE_EVENT_TYPES = ['injury', 'illness', 'near-miss', 'environmental-release', 'loss-of-containment', 'fire', 'explosion', 'property-damage', 'electrical', 'vehicle', 'dropped-object', 'fall-from-height', 'security', 'other'] as const;
export const HSE_EMPLOYERS = ['own', 'subcontractor', 'third-party'] as const;
const sev = z.number().int().min(0).max(5);
const reporterPerson = z.strictObject({ person: z.string().trim().min(1).max(200), employer: z.enum(HSE_EMPLOYERS), employerName: text(200) });

/* the quick report: what anyone can tell in a minute; the safety officer classifies it */
export const quickReportBody = z.strictObject({
  occurredOn: date, occurredTime: z.string().regex(/^\d{2}:\d{2}$/).nullable().optional(), title: z.string().trim().min(3).max(300), location: text(200), activityId: uuid.nullable().optional(),
  description: text(5000), immediateAction: text(3000), eventTypes: z.array(z.enum(HSE_EVENT_TYPES)).min(1).max(8),
  persons: z.array(reporterPerson).max(50), potential: z.enum(HSE_POTENTIALS), photos: z.array(uuid).max(8), privacy: z.boolean().optional(), draft: z.boolean().optional(),
});
export const incidentDetailsBody = z.strictObject({
  occurredOn: date, occurredTime: z.string().regex(/^\d{2}:\d{2}$/).nullable().optional(), title: z.string().trim().min(3).max(300), location: text(200), activityId: uuid.nullable().optional(),
  description: text(5000), immediateAction: text(3000), eventTypes: z.array(z.enum(HSE_EVENT_TYPES)).min(1).max(8), privacy: z.boolean(), photos: z.array(uuid).max(8), expectedVersion: z.number().int(),
});
export const personsBody = z.strictObject({
  persons: z.array(z.strictObject({
    id: z.string().max(40).optional(), person: z.string().trim().min(1).max(200), employer: z.enum(HSE_EMPLOYERS), employerName: text(200), jobTitle: text(120),
    injuryClass: z.enum(HSE_INJURY_CLASSES).nullable().optional(), illness: z.boolean().optional(), permanent: z.boolean().optional(), bodyPart: text(120), nature: text(200),
    daysAway: z.number().int().min(0).max(180).optional(), daysRestricted: z.number().int().min(0).max(180).optional(), returnToWork: z.enum(['not-off', 'off', 'restricted', 'returned']).nullable().optional(),
  })).max(50),
  justification: text(1000), expectedVersion: z.number().int(),
});
export const classificationBody = z.strictObject({
  actual: z.strictObject({ environment: sev, asset: sev, operations: sev }),
  potential: z.strictObject({ people: sev, environment: sev, asset: sev, operations: sev }),
  justification: text(1000), expectedVersion: z.number().int(),
});
export const processSafetyBody = z.strictObject({
  lopc: z.boolean(), consequences: z.array(z.enum(['workforce-days-away-or-death', 'workforce-recordable', 'third-party-hospital-or-death', 'community-evacuation', 'fire-cost-tier1', 'fire-cost-tier2', 'relief-tier1', 'relief-tier2', 'release-tier1', 'release-tier2'])).max(10),
  tier3: z.enum(['safe-operating-limit', 'safety-system-demand', 'containment-inspection', 'other-lopc']).nullable().optional(), material: text(200),
  confirmedTier: z.union([z.literal(0), z.literal(1), z.literal(2), z.literal(3)]).nullable().optional(), note: text(1000), expectedVersion: z.number().int(),
});
export const regulatoryBody = z.strictObject({
  reportable: z.enum(['yes', 'no', 'to-assess']), jurisdiction: text(80), authority: text(200), deadline: date.nullable().optional(), notifiedOn: date.nullable().optional(), reference: text(120),
  clientRequired: z.boolean().optional(), clientReference: text(120), clientNotifiedOn: date.nullable().optional(), insuranceReference: text(120), expectedVersion: z.number().int(),
});
export const incidentStepBody = z.strictObject({
  step: z.enum(['submit', 'assess', 'start-investigation', 'complete-investigation', 'approve-review', 'return-review', 'close', 'reopen', 'archive']),
  note: text(1000), owner: uuid.nullable().optional(), due: date.nullable().optional(), expectedVersion: z.number().int(),
});
export type QuickReportBody = z.infer<typeof quickReportBody>;
export type IncidentDetailsBody = z.infer<typeof incidentDetailsBody>;
export type PersonsBody = z.infer<typeof personsBody>;
export type ClassificationBody = z.infer<typeof classificationBody>;
export type ProcessSafetyBody = z.infer<typeof processSafetyBody>;
export type RegulatoryBody = z.infer<typeof regulatoryBody>;
export type IncidentStepBody = z.infer<typeof incidentStepBody>;
