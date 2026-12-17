/* The PAX library (ADR-054; docs/strategy/PAX_LIBRARY_ARCHITECTURE.md): the category registry and the contracts of its
   content. A category names the module that runs its templates and the versioned contract of their content; adding a
   category is a row here, a contract and a library target in the running module (no new table). */
import { z } from 'zod';
import { checklistSections } from './contracts/hse';
import type { ModuleId } from './catalogue';

export type LibraryCategoryStatus = 'available' | 'planned';
export interface LibraryCategoryDef { key: string; module: ModuleId; payload: string | null; status: LibraryCategoryStatus }

/* Honest status: a planned category is shown as coming, never adopted */
export const LIBRARY_CATEGORIES = [
  { key: 'checklist', module: 'quality', payload: 'checklist@1', status: 'available' },
  { key: 'form', module: 'forms', payload: 'form@1', status: 'available' },
  { key: 'procedure', module: 'workflow', payload: 'procedure@1', status: 'available' },
  { key: 'report-template', module: 'reporting', payload: null, status: 'planned' },
  { key: 'dashboard-template', module: 'reporting', payload: null, status: 'planned' },
  { key: 'kpi-template', module: 'hse-quality', payload: null, status: 'planned' },
  { key: 'schedule-template', module: 'project-controls', payload: null, status: 'planned' },
  { key: 'wbs-template', module: 'project-controls', payload: null, status: 'planned' },
  { key: 'risk-template', module: 'risk', payload: null, status: 'planned' },
  { key: 'calculation-model', module: 'library', payload: null, status: 'planned' },
  { key: 'knowledge', module: 'library', payload: null, status: 'planned' },
  { key: 'solution-pack', module: 'library', payload: null, status: 'planned' },
  /* E-2l: a published reference dataset (e.g. the CFIHOS reference data library) that modules read directly: nothing is
     adopted or copied into a company; its rows are kept with the version (plat_ref_rows) */
  { key: 'reference-data', module: 'engineering', payload: 'refdata@1', status: 'available' },
  /* ADR-097: a country's legal numbers (payroll: minimum wage, allowances, insurance rates and ceiling, tax brackets), each
     dated, with its official source, confidence and status; read directly by the module that runs it, never copied.
     ADR-098 (F-12): the Iranian tax pack legal.ir.tax is a second item of the same category (domain 'tax'), read by finance */
  { key: 'legal-rules', module: 'hr', payload: 'legal-rules@1', status: 'available' },
] as const satisfies readonly LibraryCategoryDef[];
export type LibraryCategory = (typeof LIBRARY_CATEGORIES)[number]['key'];
export const LIBRARY_CATEGORY_KEYS = LIBRARY_CATEGORIES.map((c) => c.key) as unknown as readonly [LibraryCategory, ...LibraryCategory[]];
export const libraryCategory = (key: string): LibraryCategoryDef | undefined => LIBRARY_CATEGORIES.find((c) => c.key === key);

/* Validity, apart from publication: publishing is not a specialist's confirmation nor legal compliance */
export const LIBRARY_VALIDITY = ['draft', 'source-read', 'tested', 'specialist-confirmed', 'confirmed-with-remarks', 'rejected'] as const;
export type LibraryValidity = (typeof LIBRARY_VALIDITY)[number];
/* Global versions: written, reviewed by someone else, published by a third person (ADR-054, owner 1405/09/11) */
export const LIBRARY_PUBLICATION = ['draft', 'in-review', 'reviewed', 'published', 'superseded', 'retired'] as const;
export type LibraryPublication = (typeof LIBRARY_PUBLICATION)[number];

/* ---------------------------------------------------------------- content contracts (data only, never code) */
export const LIBRARY_PAYLOADS = {
  'checklist@1': z.strictObject({ sections: checklistSections }),
  /* ADR-054 C-2: the fields of a ready-made PAX form. Its route, requester and print come with the form in the running
     build (forms module); the library carries the part a company fills in and may later take a newer version of. */
  'form@1': z.strictObject({
    templateKey: z.string().regex(/^[a-z][a-z0-9-]{1,39}$/),
    definition: z.strictObject({ schemaVersion: z.literal(1), fields: z.array(z.record(z.string(), z.unknown())).min(1).max(120) }),
  }),
  /* ADR-054 C-3: the graph of a ready-made PAX procedure (stages, deadlines, escalation, controls). Its subject and its
     controls that may never be dropped come with the procedure in the running build (workflow registry) */
  'procedure@1': z.strictObject({
    procKey: z.string().regex(/^[a-z][a-z0-9-]*(\.[a-z0-9-]+){2}$/).max(80),
    graph: z.strictObject({ nodes: z.array(z.record(z.string(), z.unknown())).min(2).max(80), edges: z.array(z.record(z.string(), z.unknown())).min(1).max(200) }),
  }),
  /* E-2l: the manifest of a reference dataset; its rows are imported with the version from the publisher's own file */
  'refdata@1': z.strictObject({
    dataset: z.string().regex(/^[a-z][a-z0-9-]{1,39}$/),
    edition: z.string().trim().min(1).max(40),
    publisher: z.string().trim().min(2).max(200),
    sourceUrl: z.string().url().max(300),
    sourceFile: z.string().trim().max(200),
    sourceSha256: z.string().regex(/^[0-9a-f]{64}$/),
    /* who allowed PAX to offer it, as recorded by PAX staff */
    permission: z.string().trim().min(2).max(500),
    tables: z.array(z.strictObject({ key: z.string().regex(/^[a-z][a-z0-9-]{1,39}$/), rows: z.number().int().min(0), sha256: z.string().regex(/^[0-9a-f]{64}$/) })).min(1).max(40),
  }),
  /* ADR-097: a legal rules pack. A new year or a new directive is a new row from its date in a new version, never an edit
     of the old row; a row whose official text was not found is a draft (LEGAL-REGISTER-1405) */
  'legal-rules@1': z.strictObject({
    country: z.string().regex(/^[A-Z]{2}$/),
    domain: z.enum(['payroll', 'tax']),
    rules: z.array(z.strictObject({
      key: z.string().regex(/^[a-z]{2}\.[a-z0-9-]{2,60}$/),
      /* ADR-098: a suffix names the rows of one register entry (LR-TAX-13-S2: its extension for a period) */
      lr: z.string().regex(/^LR-[A-Z]{2,4}-\d{2}(-[A-Z0-9]{1,3})?$/).nullable(),
      /* a decimal, a fraction, or (ADR-098: a deadline) an ISO date */
      value: z.string().regex(/^(-?\d+(\.\d+)?(\/\d+)?|\d{4}-\d{2}-\d{2})$/).optional(),
      brackets: z.array(z.strictObject({ from: z.string().regex(/^\d+(\.\d+)?$/), rate: z.string().regex(/^\d+(\.\d+)?(\/\d+)?$/) })).min(1).max(20).optional(),
      unit: z.string().trim().min(1).max(120),
      validFrom: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      validTo: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
      /* ADR-098: a row of one tax period only (a circular extending a quarter's deadline), apart from the dated rows */
      period: z.string().regex(/^\d{4}-Q[1-4]$/).nullable().optional(),
      status: z.enum(['source-read', 'draft']),
      confidence: z.enum(['high', 'medium', 'low']),
      source: z.strictObject({ document: z.string().trim().min(5).max(300), via: z.string().trim().min(2).max(300), url: z.string().url().max(300).nullable().optional() }),
      overridable: z.boolean(),
      label: z.strictObject({ fa: z.string().trim().min(1).max(200), en: z.string().trim().min(1).max(200), fr: z.string().trim().min(1).max(200) }),
      note: z.strictObject({ fa: z.string().trim().max(500), en: z.string().trim().max(500), fr: z.string().trim().max(500) }).nullable().optional(),
    }).refine((r) => (r.value === undefined) !== (r.brackets === undefined), 'a value or brackets')).min(1).max(300),
    elements: z.array(z.strictObject({
      code: z.string().regex(/^[a-z][a-z0-9-]{1,39}$/),
      label: z.strictObject({ fa: z.string().trim().min(1).max(120), en: z.string().trim().min(1).max(120), fr: z.string().trim().min(1).max(120) }),
      kind: z.enum(['earning', 'deduction', 'employer', 'accrual']),
      insurable: z.boolean(), taxable: z.boolean(),
      role: z.string().regex(/^payroll-[a-z-]{2,40}$/),
      lr: z.string().regex(/^LR-[A-Z]{2,4}-\d{2}$/).nullable().optional(),
    /* ADR-098: a tax pack has no pay elements; the payroll pack's own check still requires its statutory ones */
    })).max(100),
  }),
} as const;
export type LibraryPayloadType = keyof typeof LIBRARY_PAYLOADS;
/* Ceiling of a payload once serialised (a template is data, not a document store) */
export const LIBRARY_PAYLOAD_MAX_BYTES = 200_000;

const l3 = (n: number) => z.strictObject({ fa: z.string().trim().max(n), en: z.string().trim().max(n), fr: z.string().trim().max(n) })
  .refine((v) => v.fa.length + v.en.length + v.fr.length > 0, 'one language at least');
const dateStr = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const key = z.string().regex(/^[a-z][a-z0-9-]*(\.[a-z0-9-]+)+$/).max(80);

export const libraryReference = z.strictObject({ standard: z.string().trim().min(2).max(120), edition: z.string().trim().max(40).nullable().optional(), clause: z.string().trim().max(60).nullable().optional() });
export const libraryDependencies = z.strictObject({
  modules: z.array(z.string().max(40)).max(10),
  items: z.array(z.strictObject({ key, minVersion: z.number().int().min(1), maxVersion: z.number().int().min(1).nullable().optional() })).max(20),
});
/* Provenance and validity metadata of a version (references only: never the text of a standard) */
export const libraryMeta = z.strictObject({
  references: z.array(libraryReference).max(20),
  jurisdictions: z.array(z.string().regex(/^([A-Z]{2}|INTL)$/)).max(20),
  industries: z.array(z.string().regex(/^[a-z][a-z0-9-]*$/).max(40)).max(20),
  languages: z.array(z.enum(['fa', 'en', 'fr'])).min(1).max(3),
  dependencies: libraryDependencies,
  reviewDueOn: dateStr.nullable().optional(),
  validUntil: dateStr.nullable().optional(),
});
export type LibraryMeta = z.infer<typeof libraryMeta>;

/* ---------------------------------------------------------------- console (global content, PAX staff) */
export const libraryGlobalItemBody = z.strictObject({
  key, category: z.enum(LIBRARY_CATEGORY_KEYS), title: l3(200), summary: l3(1000).nullable().optional(),
  tags: z.array(z.string().trim().min(1).max(60)).max(20), industries: z.array(z.string().regex(/^[a-z][a-z0-9-]*$/).max(40)).max(20),
  countries: z.array(z.string().regex(/^([A-Z]{2}|INTL)$/)).max(20),
});
export const libraryDraftBody = z.strictObject({ changeKind: z.enum(['major', 'minor']), changeNote: l3(1000), payload: z.unknown(), meta: libraryMeta });
export const libraryStepBody = z.strictObject({ step: z.enum(['submit', 'accept-review', 'return', 'publish', 'retire']), note: z.string().trim().max(1000).nullable().optional() });
export const librarySpecialistReviewBody = z.strictObject({
  versionNo: z.number().int().min(1), reviewerName: z.string().trim().min(3).max(200), qualification: z.string().trim().min(3).max(300), organisation: z.string().trim().max(200).nullable().optional(),
  jurisdiction: z.string().regex(/^([A-Z]{2}|INTL)$/), verdict: z.enum(['confirmed', 'confirmed-with-remarks', 'rejected']), remarks: z.string().trim().max(8000).nullable().optional(),
  reviewedOn: dateStr, nextReviewOn: dateStr.nullable().optional(),
});
export type LibraryGlobalItemBody = z.infer<typeof libraryGlobalItemBody>;
export type LibraryDraftBody = z.infer<typeof libraryDraftBody>;
export type LibraryStepBody = z.infer<typeof libraryStepBody>;
export type LibrarySpecialistReviewBody = z.infer<typeof librarySpecialistReviewBody>;

/* ---------------------------------------------------------------- company */
export const libraryAdoptBody = z.strictObject({ versionNo: z.number().int().min(1), reason: z.string().trim().max(500).nullable().optional() });
export const libraryUpdateBody = z.strictObject({ decision: z.enum(['take-new', 'keep-mine']), versionNo: z.number().int().min(1) });
export type LibraryAdoptBody = z.infer<typeof libraryAdoptBody>;
export type LibraryUpdateBody = z.infer<typeof libraryUpdateBody>;
