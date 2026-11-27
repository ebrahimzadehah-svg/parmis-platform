/* Site and daily report API bodies (docs/modules/site.md). The content of a report is checked again by the shared
   engine (@pax/domain site.ts) in the server; here its shape and sizes. */
import { z } from 'zod';

const uuid = z.string().regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i);
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const text = (n: number) => z.string().trim().max(n).nullable().optional();
const num = (min: number, max: number) => z.number().min(min).max(max).nullable().optional();
const person = z.string().trim().min(1).max(200);

export const SITE_SECTION_KEYS = ['work', 'completed', 'attendance', 'office', 'equipment', 'conditions', 'stoppages', 'notes', 'photos'] as const;
export const REPORT_STATUSES = ['draft', 'submitted', 'approved', 'returned', 'cancelled'] as const;

export const unitBody = z.strictObject({
  key: z.string().regex(/^[OGEPC]\.[A-Z0-9]{1,8}$/), name: z.string().trim().min(1).max(120), phase: z.enum(['O', 'G', 'E', 'P', 'C']),
  discipline: z.string().trim().max(60).nullable().optional(), sections: z.array(z.enum(SITE_SECTION_KEYS)).max(9).optional(), active: z.boolean().optional(),
});
export const unitMembersBody = z.strictObject({ members: z.array(z.strictObject({ userId: uuid, role: z.enum(['reporter', 'approver']) })).max(200) });
export const workItemsBody = z.strictObject({
  items: z.array(z.strictObject({
    id: uuid, number: z.string().trim().min(1).max(40), title: z.string().trim().min(1).max(300), unit: z.string().trim().min(1).max(20),
    quantity: z.number().positive().max(1e12).nullable(), activityId: uuid.nullable(), weight: z.number().min(0).max(1e6), unitId: uuid.nullable(), active: z.boolean(),
  })).max(5000),
});

export const reportContent = z.strictObject({
  work: z.array(z.strictObject({
    id: z.string().min(1).max(40), kind: z.enum(['crew', 'subcontract', 'staff']),
    workItemId: uuid.nullable().optional(), free: z.strictObject({ title: z.string().trim().max(300), unit: z.string().trim().max(20), activityId: uuid.nullable().optional() }).nullable().optional(),
    quantity: num(0, 1e12), done: z.boolean().optional(), hours: num(0, 24), location: text(200), note: text(1000),
    foreman: person.nullable().optional(), helpers: z.array(person).max(60).optional(), subcontractor: text(200), people: num(0, 5000),
  })).max(200),
  completed: z.array(uuid).max(500),
  attendance: z.array(z.strictObject({ person, role: text(120), hours: num(0, 24) })).max(500),
  office: z.array(z.strictObject({ person, status: z.enum(['P', 'A', 'L', 'M']), hours: num(0, 24), tasks: text(2000), issues: text(2000) })).max(300),
  equipment: z.array(z.strictObject({ name: z.string().trim().min(1).max(120), count: z.number().int().min(0).max(1000), hours: num(0, 24), idle: num(0, 24) })).max(200),
  conditions: z.strictObject({
    weather: z.enum(['clear', 'cloudy', 'rain', 'heavy-rain', 'snow', 'wind', 'dust', 'heat']).nullable().optional(), tMax: num(-60, 70), tMin: num(-60, 70),
    incidents: num(0, 1000), nearMiss: num(0, 1000), lti: num(0, 1000), toolbox: z.boolean().optional(), toolboxPeople: num(0, 5000),
    inspections: num(0, 1000), unsafeSeen: num(0, 1000), unsafeFixed: num(0, 1000), trainingHours: num(0, 10000), note: text(2000),
  }),
  stoppages: z.array(z.strictObject({ cause: z.enum(['client', 'consultant', 'supplier', 'permits', 'force-majeure', 'contractor', 'other']), hours: z.number().min(0).max(24), activityId: uuid.nullable().optional(), note: text(1000) })).max(50),
  notes: z.strictObject({ summary: text(5000), problems: text(5000), problemsOwner: text(200), tomorrow: text(5000) }),
  photos: z.array(uuid).max(12),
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
export type ReportQuery = z.infer<typeof reportQuery>;
export type ReportStatus = (typeof REPORT_STATUSES)[number];
