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
export const hseActionBody = z.strictObject({
  title: z.string().trim().min(3).max(300), kind: z.enum(['corrective', 'preventive']), owner: uuid, dueOn: date,
  /* phase C: optional on creation, defaults medium priority and the type from kind */
  actionType: z.enum(['immediate', 'containment', 'corrective', 'preventive', 'systemic', 'lessons']).optional(), priority: z.enum(['low', 'medium', 'high', 'critical']).optional(),
  /* a temporary control, kept until the permanent action that replaces it is effective */
  temporary: z.boolean().optional(), permanentActionId: uuid.nullable().optional(),
  controlLevel: z.enum(['elimination', 'substitution', 'engineering', 'administrative', 'ppe']).nullable().optional(), causeId: z.string().max(40).nullable().optional(),
  effectivenessCriteria: text(1000), recommendationId: z.string().max(40).nullable().optional(),
  /* ADR-047 phase 5b: an action that changes plant, a process, a procedure or the organisation goes through management of change */
  mocRequired: z.boolean().optional(), mocReason: z.enum(['equipment', 'process', 'procedure', 'organisation', 'material', 'software']).nullable().optional(), mocReference: text(120),
});
/* ADR-047: implemented (done), verified, then the effectiveness review when the action has criteria */
export const hseActionStepBody = z.strictObject({ step: z.enum(['start', 'done', 'verify', 'review', 'reopen', 'cancel']), note: text(1000),
  outcome: z.enum(['effective', 'partially-effective', 'ineffective']).optional(), residualRisk: z.enum(['low', 'medium', 'high', 'critical']).nullable().optional() });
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
  /* flash report (ADR-047): when it was found and when the employer knew (triggers of legal deadlines), the emergency response, facts still to verify */
  discoveredAt: z.string().datetime().nullable().optional(), employerAwareAt: z.string().datetime().nullable().optional(),
  emergency: z.enum(['none', 'first-aid', 'medical', 'ambulance', 'fire-brigade', 'evacuation', 'unknown']).nullable().optional(),
  toVerify: z.array(z.enum(['time', 'location', 'persons', 'consequences', 'potential', 'description'])).max(6).optional(),
});
export const incidentDetailsBody = z.strictObject({
  occurredOn: date, occurredTime: z.string().regex(/^\d{2}:\d{2}$/).nullable().optional(), title: z.string().trim().min(3).max(300), location: text(200), activityId: uuid.nullable().optional(),
  description: text(5000), immediateAction: text(3000), eventTypes: z.array(z.enum(HSE_EVENT_TYPES)).min(1).max(8), privacy: z.boolean(), photos: z.array(uuid).max(8), expectedVersion: z.number().int(),
  /* flash report (ADR-047): when it was found and when the employer knew (triggers of legal deadlines), the emergency response, facts still to verify */
  discoveredAt: z.string().datetime().nullable().optional(), employerAwareAt: z.string().datetime().nullable().optional(),
  emergency: z.enum(['none', 'first-aid', 'medical', 'ambulance', 'fire-brigade', 'evacuation', 'unknown']).nullable().optional(),
  toVerify: z.array(z.enum(['time', 'location', 'persons', 'consequences', 'potential', 'description'])).max(6).optional(),
});
/* a stage of the case's procedure finished by hand (containment verified, preliminary investigation, action plan…) */
/* ADR-051: the answers of a stage's work sheet (packages/domain hse-stage-sheets.ts checks them against the sheet) */
export const stageSheetData = z.record(z.string().max(60), z.union([z.string().max(4000), z.array(z.string().max(80)).max(40), z.boolean(), z.null()]));
export const procedureStageBody = z.strictObject({ note: text(1000), expectedVersion: z.number().int(), data: stageSheetData.optional() });
export const stageSheetBody = z.strictObject({ data: stageSheetData });
export const procedureExtensionBody = z.strictObject({ to: z.string().datetime(), reason: z.string().trim().min(5).max(1000) });
export const procedureDecisionBody = z.strictObject({ approve: z.boolean(), note: text(1000) });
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

/* ---------- investigation workspace and corrective actions (ADR-046 phase C) ---------- */
const sid = z.string().min(1).max(40);
const txt = (n: number) => z.string().trim().max(n);
export const workspaceBody = z.strictObject({
  scope: text(3000), objectives: text(3000), termsOfReference: text(5000), plan: text(3000),
  team: z.array(uuid).max(20), methods: z.array(z.enum(['5-why', 'fishbone', 'cause-tree', 'fault-tree', 'barrier', 'bow-tie', 'ecfa', 'human-factors', '8d', 'pdca', 'qrqc', 'other'])).max(12),
  timeline: z.array(z.strictObject({ id: sid, at: z.string().min(10).max(16), text: txt(1000).min(1), kind: z.enum(['fact', 'hypothesis', 'condition']), source: text(200), causal: z.boolean().optional() })).max(200),
  evidence: z.array(z.strictObject({
    id: sid, kind: z.enum(['photo', 'document', 'physical', 'record', 'data', 'statement']), description: txt(1000).min(1), location: text(200), collectedBy: text(200), collectedAt: z.string().max(16).nullable().optional(),
    fileIds: z.array(uuid).max(10), custody: z.array(z.strictObject({ at: z.string().max(24), by: txt(200), action: txt(300) })).max(30),
    confidentiality: z.enum(['internal', 'confidential']).optional(),
    annotations: z.array(z.strictObject({ id: sid, fileId: uuid.nullable().optional(), at: z.string().max(24), by: txt(200), text: txt(1000).min(1) })).max(50).optional(),
  })).max(150),
  interviews: z.array(z.strictObject({ id: sid, person: txt(200).min(1), role: text(120), date: date, interviewer: text(200), summary: txt(5000).min(1), fileIds: z.array(uuid).max(5), confidential: z.boolean() })).max(60),
  causes: z.array(z.strictObject({
    id: sid, level: z.enum(['direct', 'contributing', 'organizational', 'systemic', 'root']), category: z.enum(['people', 'procedure', 'equipment', 'environment', 'management', 'design']),
    text: txt(1000).min(1), status: z.enum(['hypothesis', 'validated', 'rejected']), parentId: sid.nullable().optional(), evidenceIds: z.array(sid).max(30),
    hof: z.array(z.enum(['workload', 'competence', 'training', 'communication', 'supervision', 'fatigue', 'work-environment', 'procedure-quality', 'equipment-design', 'organizational-decision', 'production-pressure', 'management-system'])).max(12).optional(),
  })).max(120),
  barriers: z.array(z.strictObject({ id: sid, name: txt(300).min(1), side: z.enum(['prevention', 'mitigation']), state: z.enum(['effective', 'degraded', 'bypassed', 'failed', 'missing', 'not-tested']), causeId: sid.nullable().optional(), note: text(1000), owner: text(200), safetyCritical: z.boolean().optional() })).max(60),
  faultTree: z.array(z.strictObject({ id: sid, kind: z.enum(['top', 'intermediate', 'basic', 'undeveloped']), gate: z.enum(['and', 'or']).nullable().optional(), text: txt(300).min(1), parentId: sid.nullable().optional(), evidenceIds: z.array(sid).max(20).optional(), causeId: sid.nullable().optional() })).max(80).optional(),
  eightD: z.strictObject({ d1: text(2000), d2: text(2000), d3: text(2000), d4: text(2000), d5: text(2000), d6: text(2000), d7: text(2000), d8: text(2000) }).optional(),
  members: z.array(z.strictObject({ userId: uuid, role: z.enum(['leader', 'hse', 'operations', 'engineering', 'maintenance', 'quality', 'process-safety', 'contractor', 'independent', 'external']), raci: z.enum(['R', 'A', 'C', 'I']), conflict: text(500) })).max(30).optional(),
  findings: z.array(z.strictObject({ id: sid, text: txt(2000).min(1), status: z.enum(['fact', 'hypothesis', 'approved']), evidenceIds: z.array(sid).max(30) })).max(100),
  recommendations: z.array(z.strictObject({ id: sid, text: txt(1000).min(1), causeId: sid.nullable().optional(), actionId: z.string().max(40).nullable().optional() })).max(100),
  topEvent: text(300), threats: z.array(txt(300)).max(20), consequences: z.array(txt(300)).max(20),
  summary: text(5000), conclusions: text(5000), preliminary: text(5000), expectedVersion: z.number().int(),
});
/* evidence put on legal hold (kept whatever happens to the record) or released */
export const evidenceHoldBody = z.strictObject({ fileIds: z.array(uuid).min(1).max(20), hold: z.boolean(), reason: z.string().trim().min(5).max(500) });
export const reportStepBody = z.strictObject({ step: z.enum(['submit', 'withdraw']), expectedVersion: z.number().int() });
export const actionDetailsBody = z.strictObject({
  title: z.string().trim().min(3).max(300), actionType: z.enum(['immediate', 'containment', 'corrective', 'preventive', 'systemic', 'lessons']), priority: z.enum(['low', 'medium', 'high', 'critical']),
  controlLevel: z.enum(['elimination', 'substitution', 'engineering', 'administrative', 'ppe']).nullable().optional(), causeId: z.string().max(40).nullable().optional(),
  riskObjective: text(1000), responsibleOrg: text(200), estimatedCost: z.number().min(0).max(1e12).nullable().optional(), actualCost: z.number().min(0).max(1e12).nullable().optional(), currency: z.string().regex(/^[A-Z]{3}$/).nullable().optional(),
  effectivenessCriteria: text(1000), effectivenessDue: date.nullable().optional(),
  /* ADR-047 phase 5b: an action that changes plant, a process, a procedure or the organisation goes through management of change */
  mocRequired: z.boolean().optional(), mocReason: z.enum(['equipment', 'process', 'procedure', 'organisation', 'material', 'software']).nullable().optional(), mocReference: text(120),
});
export const extensionBody = z.strictObject({ to: date, reason: z.string().trim().min(5).max(1000) });
export const extensionDecisionBody = z.strictObject({ approve: z.boolean(), note: text(1000) });
export const actionEvidenceBody = z.strictObject({ fileIds: z.array(uuid).max(10), note: text(1000) });
export type WorkspaceBody = z.infer<typeof workspaceBody>;
export type ActionDetailsBody = z.infer<typeof actionDetailsBody>;
export type ExtensionBody = z.infer<typeof extensionBody>;
/* reporting obligations (ADR-047 phase 5): a person decides whether a rule applies; the notification is made outside PAX */
export const obligationDecisionBody = z.strictObject({ ruleId: z.string().min(3).max(80), applies: z.boolean(), triggerAt: z.string().datetime().nullable().optional(), reason: text(500) });
export const obligationSubmitBody = z.strictObject({ at: z.string().datetime(), reference: text(200) });
export const periodQuery = z.strictObject({ from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) });

/* lessons learned and safety alerts (ADR-047 phase 5b; LESSONS_LEARNED_AND_SAFETY_ALERTS.md) */
const placeRef = z.strictObject({ projectId: uuid.optional(), unitId: uuid.optional() }).refine((p) => !!p.projectId !== !!p.unitId, 'a project or a site');
export const lessonBody = z.strictObject({
  kind: z.enum(['lesson', 'alert']), urgency: z.enum(['routine', 'important', 'critical']),
  title: z.string().trim().min(5).max(300), whatHappened: text(8000), why: text(8000),
  learnings: z.array(z.string().trim().min(3).max(1000)).max(15), recommendations: z.array(z.string().trim().min(3).max(1000)).max(15), tags: z.array(z.string().trim().min(1).max(60)).max(20),
  /* where it comes from: a place, else the company */
  origin: placeRef.nullable(), sourceIncidentId: uuid.nullable().optional(),
  audience: z.strictObject({ scope: z.enum(['company', 'places']), places: z.array(placeRef).max(100) }),
  requiresAck: z.boolean(), ackDays: z.number().int().min(1).max(90).nullable().optional(),
  expectedVersion: z.number().int().optional(),
});
export const lessonStepBody = z.strictObject({ step: z.enum(['submit', 'return', 'publish', 'withdraw']), note: text(1000), anonymised: z.boolean().optional(), expectedVersion: z.number().int() });
export const lessonAckBody = z.strictObject({ note: text(500) });
export const lessonQuery = z.strictObject({ state: z.enum(['draft', 'review', 'published', 'withdrawn', 'all']).optional(), kind: z.enum(['lesson', 'alert']).optional(), q: z.string().max(100).optional(), tag: z.string().max(60).optional(), incident: uuid.optional() });
export type LessonBody = z.infer<typeof lessonBody>;
export type LessonStepBody = z.infer<typeof lessonStepBody>;
/* a specialist's review of an item PAX ships (ADR-047 phase 6) */
export const validationReviewBody = z.strictObject({
  version: z.string().min(1).max(40), reviewerName: z.string().trim().min(3).max(200), reviewerUserId: uuid.nullable().optional(), qualification: z.string().trim().min(3).max(300), organisation: text(200),
  jurisdiction: z.string().max(10).nullable().optional(), verdict: z.enum(['confirmed', 'confirmed-with-remarks', 'rejected']), remarks: text(8000), reviewedOn: date, confirmed: z.boolean(), fileIds: z.array(uuid).max(10),
});
export type ValidationReviewBody = z.infer<typeof validationReviewBody>;
/* quality control, step Q-1 (QUALITY_DESIGN.md) */
const work = { workItemId: uuid.nullable().optional(), workLabel: z.string().trim().max(200).nullable().optional() };
export const itpBody = z.strictObject({ ...work, points: z.array(z.strictObject({
  id: uuid.optional(), type: z.enum(['H', 'W', 'R', 'I']), title: z.string().trim().min(2).max(300), reference: text(300), criteria: text(1000), responsible: text(200), record: text(200),
  /* ADR-089: the reference document in engineering (the drawing or specification checked against) */
  referenceDocumentId: uuid.nullable().optional(),
})).max(200) });
export const inspectionBody = z.strictObject({ ...work, pointIds: z.array(uuid).min(1).max(50), location: text(300), quantity: z.number().min(0).max(1e12).nullable().optional(), plannedAt: z.string().datetime().nullable().optional(), holdOverride: text(500), previousId: uuid.nullable().optional(),
  /* Q-x: the component and the places (locations, or tags with ranges such as SP-001..SP-020) of a work measured by place */
  componentId: uuid.nullable().optional(), locationIds: z.array(uuid).max(2000).nullable().optional(), tags: z.array(z.string().trim().min(1).max(160)).max(2000).nullable().optional(),
  /* audit QX-01: the reason to inspect again places already accepted (quality control only) */
  reinspect: text(500) });
export const inspectionResultBody = z.strictObject({ result: z.enum(['accepted', 'accepted-with-comments', 'rejected']), inspectorName: text(200), inspectorOrg: text(200), comments: text(3000), raiseNcr: z.boolean().optional() });
export const ncrBody = z.strictObject({ ...work,
  /* audit QX-01: the part and places of a work measured by place that the nonconformity holds */
  componentId: uuid.nullable().optional(), locationIds: z.array(uuid).max(2000).nullable().optional(), tags: z.array(z.string().trim().min(1).max(160)).max(2000).nullable().optional(), inspectionId: uuid.nullable().optional(), source: z.enum(['inspection', 'site', 'supplier', 'client', 'audit', 'internal']), severity: z.enum(['minor', 'major', 'critical']),
  title: z.string().trim().min(3).max(300), description: text(8000), requirement: text(1000), containment: text(2000), fileIds: z.array(uuid).max(10).optional() });
export const ncrDetailsBody = z.strictObject({ description: text(8000), requirement: text(1000), containment: text(2000), cause: text(8000), cost: z.number().min(0).max(1e12).nullable().optional(), currency: z.string().regex(/^[A-Z]{3}$/).nullable().optional(), expectedVersion: z.number().int() });
export const ncrStepBody = z.strictObject({ step: z.enum(['propose', 'approve', 'reject-proposal', 'implement', 'verify', 'close', 'reopen', 'void']), disposition: z.enum(['rework', 'repair', 'use-as-is', 'reject', 'regrade']).optional(), dispositionNote: text(2000), clientApproval: text(200), note: text(1000), expectedVersion: z.number().int() });
export const punchBody = z.strictObject({ ...work, area: text(200), category: z.enum(['A', 'B', 'C']), description: z.string().trim().min(3).max(2000), owner: uuid.nullable().optional(), ownerName: text(200), dueOn: date.nullable().optional() });
export const punchStepBody = z.strictObject({ step: z.enum(['ready', 'close', 'return', 'void']), note: text(1000) });
export type ItpBody = z.infer<typeof itpBody>;
export type InspectionBody = z.infer<typeof inspectionBody>;
export type InspectionResultBody = z.infer<typeof inspectionResultBody>;
export type NcrBody = z.infer<typeof ncrBody>;
export type NcrDetailsBody = z.infer<typeof ncrDetailsBody>;
export type NcrStepBody = z.infer<typeof ncrStepBody>;
export type PunchBody = z.infer<typeof punchBody>;

/* quality Q-2: checklists, audits, incoming materials (QUALITY_DESIGN.md) */
const checklistItem = z.strictObject({
  id: z.string().regex(/^[a-z0-9-]{1,40}$/), text: z.string().trim().min(2).max(500), type: z.enum(['pass-fail', 'yes-no', 'number', 'text']), required: z.boolean(),
  failNote: z.boolean().optional(), failPhoto: z.boolean().optional(), failOn: z.enum(['yes', 'no']).optional(), min: z.number().nullable().optional(), max: z.number().nullable().optional(), unit: text(20),
  showIf: z.strictObject({ itemId: z.string().max(40), equals: z.string().max(40) }).nullable().optional(),
});
/* the sections of a checklist template (also the library's checklist@1 payload) */
export const checklistSections = z.array(z.strictObject({ title: z.string().trim().min(1).max(200), items: z.array(checklistItem).max(100) })).min(1).max(30);
export const checklistTemplateBody = z.strictObject({ name: z.string().trim().min(3).max(200), description: text(1000), tags: z.array(z.string().trim().min(1).max(60)).max(20), sections: checklistSections });
const answer = z.strictObject({ value: z.string().max(500).nullable(), note: text(1000), fileIds: z.array(uuid).max(5).optional() });
export const checklistBody = z.strictObject({ ...work, templateId: uuid, location: text(300), answers: z.record(z.string().max(40), answer), submit: z.boolean(), raise: z.array(z.strictObject({ itemId: z.string().max(40), as: z.enum(['ncr', 'punch']) })).max(50).optional(), expectedVersion: z.number().int().optional() });
export const auditBody = z.strictObject({ title: z.string().trim().min(3).max(300), standard: text(120), scope: text(2000), criteria: text(2000), area: text(200), plannedOn: date,
  auditor: uuid.nullable().optional(), auditorName: text(200), auditee: uuid.nullable().optional(), auditeeName: text(200), expectedVersion: z.number().int().optional() });
export const auditStepBody = z.strictObject({ step: z.enum(['start', 'report', 'close', 'reopen', 'cancel']), summary: text(8000), conclusion: text(8000), note: text(1000), expectedVersion: z.number().int() });
export const findingBody = z.strictObject({ grade: z.enum(['major', 'minor', 'observation', 'opportunity']), clause: text(120), statement: z.string().trim().min(5).max(3000), evidence: text(3000) });
export const receivingBody = z.strictObject({ supplier: z.string().trim().min(2).max(200), material: z.string().trim().min(2).max(300), poRef: text(120), deliveryRef: text(120), quantity: z.number().min(0).max(1e12).nullable().optional(), unit: text(20), certificateRequired: z.boolean(), certificateRef: text(200) });
export const receivingResultBody = z.strictObject({ result: z.enum(['accepted', 'accepted-with-concession', 'quarantine', 'rejected']), certificateOk: z.boolean(), concession: text(300), comments: text(3000), severity: z.enum(['minor', 'major', 'critical']).optional() });
export type ChecklistTemplateBody = z.infer<typeof checklistTemplateBody>;
export type ChecklistBody = z.infer<typeof checklistBody>;
export type AuditBody = z.infer<typeof auditBody>;
export type AuditStepBody = z.infer<typeof auditStepBody>;
export type FindingBody = z.infer<typeof findingBody>;
export type ReceivingBody = z.infer<typeof receivingBody>;
export type ReceivingResultBody = z.infer<typeof receivingResultBody>;
