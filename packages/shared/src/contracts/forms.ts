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
