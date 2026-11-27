/* Forms API bodies (docs/modules/forms.md). The form data itself is checked against the pinned definition by the shared
   engine (@pax/domain forms.ts) in the server; here only its outer shape and size. */
import { z } from 'zod';

const uuid = z.string().regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i);
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const ref = z.string().trim().max(120).nullable().optional();

export const FORM_STATUSES = ['draft', 'in_approval', 'returned', 'approved', 'rejected', 'final', 'voided'] as const;
export const CLIENT_STATUSES = ['sent', 'closed', 'revise'] as const;

const data = z.record(z.string().max(40), z.unknown()).refine((v) => JSON.stringify(v).length <= 200_000, 'The form is too large');

export const createSubmissionBody = z.strictObject({
  form: z.string().regex(/^[a-z][a-z0-9-]{0,59}$/),
  projectId: uuid.nullable(),
  /* ADR-043: or an operational unit (plant, factory, warehouse…) */
  operationalUnitId: uuid.nullable().optional(),
  data,
  /* send for approval at once (otherwise a draft) */
  submit: z.boolean().optional(),
});
export const updateSubmissionBody = z.strictObject({ data, expectedVersion: z.number().int().min(1) });
export const submitSubmissionBody = z.strictObject({ expectedVersion: z.number().int().min(1) });
export const voidSubmissionBody = z.strictObject({ reason: z.string().trim().min(3).max(1000) });
export const clientSentBody = z.strictObject({ on: date, ref, dueOn: date.nullable().optional() });
export const clientAnswerBody = z.strictObject({ result: z.string().regex(/^[a-z0-9-]{1,20}$/), answer: z.string().trim().max(4000).nullable().optional(), on: date, ref });
export const submissionQuery = z.strictObject({
  projectId: uuid.optional(), operationalUnitId: uuid.optional(), form: z.string().max(60).optional(), status: z.enum(FORM_STATUSES).optional(),
  /* company: forms that belong to no project */
  company: z.enum(['1']).optional(),
});

export type CreateSubmissionBody = z.infer<typeof createSubmissionBody>;
export type UpdateSubmissionBody = z.infer<typeof updateSubmissionBody>;
export type SubmitSubmissionBody = z.infer<typeof submitSubmissionBody>;
export type VoidSubmissionBody = z.infer<typeof voidSubmissionBody>;
export type ClientSentBody = z.infer<typeof clientSentBody>;
export type ClientAnswerBody = z.infer<typeof clientAnswerBody>;
export type SubmissionQuery = z.infer<typeof submissionQuery>;
export type FormStatus = (typeof FORM_STATUSES)[number];
export type ClientStatus = (typeof CLIENT_STATUSES)[number];

/* ---------- F-2: the form builder and the action items ---------- */

const l3 = z.strictObject({ fa: z.string().trim().max(200), en: z.string().trim().max(200), fr: z.string().trim().max(200) });
const code = z.string().regex(/^[A-Z][A-Z0-9]{1,5}$/);
/* the fields themselves are checked by the shared engine (checkFormDefinition): here only shape and size */
const schema = z.strictObject({ schemaVersion: z.literal(1), fields: z.array(z.record(z.string(), z.unknown())).max(120) })
  .refine((v) => JSON.stringify(v).length <= 150_000, 'The form is too large');
const settings = z.strictObject({
  name: l3, code, group: z.enum(['internal', 'client']), scope: z.enum(['project', 'either']), approval: z.boolean(), personnel: z.boolean(),
  titleFields: z.array(z.string().max(40)).max(3), requester: l3, description: l3.nullable().optional(),
});
export const createDefinitionBody = z.strictObject({
  name: l3.refine((n) => !!(n.fa || n.en), 'A name is needed'), code, description: l3.nullable().optional(),
  from: z.strictObject({ template: z.string().max(60).optional(), form: z.string().max(60).optional() }).nullable().optional(),
});
export const saveDraftBody = z.strictObject({ schema, settings, expectedVersion: z.number().int().min(1) });
export const definitionVersionBody = z.strictObject({ expectedVersion: z.number().int().min(1) });
export const definitionStatusBody = z.strictObject({ status: z.enum(['active', 'archived']), expectedVersion: z.number().int().min(1) });

export const ACTION_STATUSES = ['open', 'done', 'cancelled'] as const;
export const actionQuery = z.strictObject({
  projectId: uuid.optional(), operationalUnitId: uuid.optional(), submissionId: uuid.optional(), status: z.enum(ACTION_STATUSES).optional(),
  /* only the items one owns */
  mine: z.enum(['1']).optional(),
});
export const updateActionBody = z.strictObject({
  status: z.enum(ACTION_STATUSES).optional(), note: z.string().trim().max(1000).nullable().optional(),
  due: date.nullable().optional(), owner: z.string().trim().min(1).max(200).nullable().optional(), expectedVersion: z.number().int().min(1),
});

export type CreateDefinitionBody = z.infer<typeof createDefinitionBody>;
export type SaveDraftBody = z.infer<typeof saveDraftBody>;
export type ActionQuery = z.infer<typeof actionQuery>;
export type UpdateActionBody = z.infer<typeof updateActionBody>;

/* F-3: the signed copy and the archive number (the scans are files uploaded to the documents service) */
export const archiveBody = z.strictObject({ no: z.string().trim().max(60).nullable().optional(), date: date.nullable().optional(), files: z.array(uuid).max(20) });
export type ArchiveBody = z.infer<typeof archiveBody>;
