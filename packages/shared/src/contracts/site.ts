/* Site and daily report API bodies (docs/modules/site.md). The content of a report is checked again by the shared
   engine (@pax/domain site.ts) in the server; here its shape and sizes. */
import { z } from 'zod';

const uuid = z.string().regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i);
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const text = (n: number) => z.string().trim().max(n).nullable().optional();
const num = (min: number, max: number) => z.number().min(min).max(max).nullable().optional();
const person = z.string().trim().min(1).max(200);

export const SITE_SECTION_KEYS = ['work', 'completed', 'attendance', 'office', 'equipment', 'deliveries', 'conditions', 'stoppages', 'notes', 'photos', 'piecework', 'stages', 'quality', 'letters', 'procurement'] as const;
export const REPORT_STATUSES = ['draft', 'submitted', 'approved', 'returned', 'cancelled'] as const;

export const unitBody = z.strictObject({
  key: z.string().regex(/^[OGEPC]\.[A-Z0-9]{1,8}$/), name: z.string().trim().min(1).max(120), phase: z.enum(['O', 'G', 'E', 'P', 'C']),
  discipline: z.string().trim().max(60).nullable().optional(), sections: z.array(z.enum(SITE_SECTION_KEYS)).max(20).optional(), active: z.boolean().optional(),
});
export const unitMembersBody = z.strictObject({ members: z.array(z.strictObject({ userId: uuid, role: z.enum(['reporter', 'approver']) })).max(200) });
export const workItemsBody = z.strictObject({
  items: z.array(z.strictObject({
    id: uuid, number: z.string().trim().min(1).max(40), title: z.string().trim().min(1).max(300), unit: z.string().trim().min(1).max(20),
    quantity: z.number().positive().max(1e12).nullable(), activityId: uuid.nullable(), weight: z.number().min(0).max(1e6), unitId: uuid.nullable(), active: z.boolean(),
    /* S-2: the materials this work consumes, per unit of work */
    materials: z.array(z.strictObject({ materialId: uuid, factor: z.number().min(0).max(1e6) })).max(20).optional(),
  })).max(5000),
});

export const reportContent = z.strictObject({
  work: z.array(z.strictObject({
    id: z.string().min(1).max(40), kind: z.enum(['crew', 'subcontract', 'staff']),
    workItemId: uuid.nullable().optional(), free: z.strictObject({ title: z.string().trim().max(300), unit: z.string().trim().max(20), activityId: uuid.nullable().optional() }).nullable().optional(),
    quantity: num(0, 1e12), done: z.boolean().optional(), hours: num(0, 24), location: text(200), note: text(1000),
    foreman: person.nullable().optional(), helpers: z.array(person).max(60).optional(), subcontractor: text(200), people: num(0, 5000),
    /* F-020: a subcontractor's work against a line of its signed subcontract (contracts) */
    contractId: uuid.nullable().optional(), contractItem: z.string().trim().min(1).max(40).nullable().optional(),
    /* S-3d-1 (ADR-093): the measurement keys. Which part of the work (component), where (locations) and which items
       (tags). Quantities only: no weight and no percent here; those belong to project controls (strict object). */
    componentId: uuid.nullable().optional(), locationIds: z.array(uuid).max(500).optional(), tags: z.array(z.string().trim().min(1).max(80)).max(500).optional(),
    extra: z.record(z.string().max(40), z.union([z.string().max(200), z.number(), z.boolean(), z.null()])).optional(),
  })).max(200),
  completed: z.array(uuid).max(500),
  attendance: z.array(z.strictObject({ person, role: text(120), hours: num(0, 24) })).max(500),
  office: z.array(z.strictObject({ person, status: z.enum(['P', 'A', 'L', 'M']), hours: num(0, 24), tasks: text(2000), issues: text(2000) })).max(300),
  /* machineId (optional): a machine of the equipment register; its hours are then proposed to equipment on approval */
  equipment: z.array(z.strictObject({ name: z.string().trim().min(1).max(120), count: z.number().int().min(0).max(1000), hours: num(0, 24), idle: num(0, 24), machineId: z.string().uuid().nullable().optional() })).max(200),
  conditions: z.strictObject({
    weather: z.enum(['clear', 'cloudy', 'rain', 'heavy-rain', 'snow', 'wind', 'dust', 'heat']).nullable().optional(), tMax: num(-60, 70), tMin: num(-60, 70),
    incidents: num(0, 1000), nearMiss: num(0, 1000), lti: num(0, 1000), toolbox: z.boolean().optional(), toolboxPeople: num(0, 5000),
    inspections: num(0, 1000), unsafeSeen: num(0, 1000), unsafeFixed: num(0, 1000), trainingHours: num(0, 10000), note: text(2000),
  }),
  stoppages: z.array(z.strictObject({ cause: z.enum(['client', 'consultant', 'supplier', 'permits', 'force-majeure', 'contractor', 'other']), hours: z.number().min(0).max(24), activityId: uuid.nullable().optional(), note: text(1000), logId: uuid.nullable().optional() })).max(50),
  deliveries: z.array(z.strictObject({ id: z.string().min(1).max(40), materialId: uuid.nullable().optional(), name: text(200), unit: text(20), quantity: z.number().min(0).max(1e12), supplier: text(200), waybill: text(80), note: text(1000) })).max(200).optional(),
  /* F-020: piecework (legacy ktr): who took a job by the piece today (counted a full day) */
  piecework: z.array(z.strictObject({ id: z.string().min(1).max(40), person, work: z.string().trim().min(1).max(300), quantity: num(0, 1e12), unit: text(20), note: text(1000) })).max(200).optional(),
  /* F-020: procurement and permit stages completed today: a step of a staged schedule activity (legacy r.pk) */
  stages: z.array(z.strictObject({ id: z.string().min(1).max(40), activityId: uuid, step: z.string().trim().min(1).max(200), note: text(1000) })).max(200).optional(),
  notes: z.strictObject({ summary: text(5000), problems: text(5000), problemsOwner: text(200), tomorrow: text(5000) }),
  photos: z.array(uuid).max(12),
});
/* S-3d-1: locations, components and the tag register */
export const locationsBody = z.strictObject({
  locations: z.array(z.strictObject({
    id: uuid, parentId: uuid.nullable(), code: z.string().trim().min(1).max(60), name: z.string().trim().min(1).max(200),
    kind: z.enum(['zone', 'block', 'row', 'table', 'floor', 'room', 'chainage', 'other']), seq: z.number().int().min(0).max(1e6).optional(),
    chainFrom: z.number().min(0).max(1e9).nullable().optional(), chainTo: z.number().min(0).max(1e9).nullable().optional(), active: z.boolean(),
  })).max(20000),
});
export const componentsBody = z.strictObject({
  trackedBy: z.enum(['quantity', 'location', 'tag', 'tag+location']),
  extraFields: z.array(z.strictObject({ key: z.string().regex(/^[a-z][a-z0-9_]{0,39}$/), label: z.string().trim().min(1).max(80), type: z.enum(['text', 'number', 'yesno']) })).max(10).optional(),
  components: z.array(z.strictObject({ id: uuid, code: z.string().trim().min(1).max(40), name: z.string().trim().min(1).max(200), holdPoint: z.boolean(), seq: z.number().int().min(0).max(1000).optional(), active: z.boolean() })).max(30),
});
export const tagsBody = z.strictObject({
  workItemId: uuid,
  /* single tags, or a range "PT-101..PT-130" expanded on the server */
  tags: z.array(z.string().trim().min(1).max(80)).max(2000).optional(), range: z.string().trim().max(200).optional(),
  tagType: text(40), locationId: uuid.nullable().optional(), docRef: text(120),
});
export const createReportBody = z.strictObject({ unitId: uuid, date, copyPrevious: z.boolean().optional() });
export const updateReportBody = z.strictObject({ content: reportContent, expectedVersion: z.number().int().min(1) });
export const reportVersionBody = z.strictObject({ expectedVersion: z.number().int().min(1) });
export const redateReportBody = z.strictObject({ date, expectedVersion: z.number().int().min(1) });
export const cancelReportBody = z.strictObject({ reason: z.string().trim().min(3).max(1000), expectedVersion: z.number().int().min(1) });
export const reportQuery = z.strictObject({ from: date.optional(), to: date.optional(), unitId: uuid.optional(), status: z.enum(REPORT_STATUSES).optional(), mine: z.enum(['1']).optional() });

export type UnitBody = z.infer<typeof unitBody>;
export type WorkItemsBody = z.infer<typeof workItemsBody>;
export type ReportContentBody = z.infer<typeof reportContent>;
export type CreateReportBody = z.infer<typeof createReportBody>;
export type LocationsBody = z.infer<typeof locationsBody>;
export type ComponentsBody = z.infer<typeof componentsBody>;
export type TagsBody = z.infer<typeof tagsBody>;
export type ReportQuery = z.infer<typeof reportQuery>;
export type ReportStatus = (typeof REPORT_STATUSES)[number];

/* ---------- S-2 ---------- */
const causes = ['client', 'consultant', 'supplier', 'permits', 'force-majeure', 'contractor', 'other'] as const;
export const materialsBody = z.strictObject({
  materials: z.array(z.strictObject({ id: uuid, code: z.string().trim().min(1).max(40), name: z.string().trim().min(1).max(300), unit: z.string().trim().min(1).max(20), required: z.number().min(0).max(1e12).nullable(), group: text(120) })).max(3000),
});
export const addendumBody = z.strictObject({ note: z.string().trim().min(1).max(4000), photos: z.array(uuid).max(4) });
export const createStoppageBody = z.strictObject({ cause: z.enum(causes), title: z.string().trim().min(3).max(300), description: text(4000), startedOn: date, activityIds: z.array(uuid).max(50).optional(), responsible: text(200) });
export const resolveStoppageBody = z.strictObject({ endedOn: date, note: text(1000) });
export const CERT_STATUSES = ['sent', 'ok', 'okm', 'rej'] as const;
export const CHANGE_DECISIONS = ['pending', 'accepted', 'rejected', 'agreed'] as const;
export const FOLLOW_STATUSES = ['pending', 'disputed', 'following', 'resolved', 'claim', 'closed'] as const;
export const certificateBody = z.strictObject({
  status: z.enum(CERT_STATUSES), sentOn: date.nullable().optional(), answeredOn: date.nullable().optional(), ref: text(120), note: text(2000), scans: z.array(uuid).max(4),
  changes: z.array(z.strictObject({
    id: z.string().min(1).max(40), lineId: z.string().max(40).nullable().optional(), subject: z.string().trim().min(1).max(300),
    ours: z.number().min(0).max(1e12).nullable().optional(), theirs: z.number().min(0).max(1e12).nullable().optional(),
    decision: z.enum(CHANGE_DECISIONS), agreed: z.number().min(0).max(1e12).nullable().optional(), note: text(1000),
  })).max(100),
});
export const followBody = z.strictObject({ follow: z.enum(FOLLOW_STATUSES), owner: text(200), nextAction: date.nullable().optional(), logNote: text(1000) });
export type MaterialsBody = z.infer<typeof materialsBody>;
export type CreateStoppageBody = z.infer<typeof createStoppageBody>;
export type CertificateBody = z.infer<typeof certificateBody>;
export type FollowBody = z.infer<typeof followBody>;
