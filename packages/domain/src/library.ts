/* The library's pure rules (ADR-054; docs/strategy/PAX_LIBRARY_ARCHITECTURE.md): who may move a global version on
   (written, reviewed by someone else, published by a third person), the validity a version is shown with today, the
   plan of an installation from its dependencies, and whether a company's adopted template has an update. No I/O. */
import { checkTemplate, type ChecklistTemplate } from './quality-audit';
import { checkFormDefinition, type FormDefinition } from './forms';
import { formTemplate } from './form-templates';
import { checkProcedure, type ProcedureGraph } from './procedure';
import { HSE_PROCEDURE_CONTROLS } from './hse-procedures';
import { checkLegalPack, type LegalRulesPack } from './payroll-ir';

/* ---------------------------------------------------------------- governance of global content (console) */
export type LibraryStep = 'submit' | 'accept-review' | 'return' | 'publish' | 'retire';
export type GovernanceState = 'draft' | 'in-review' | 'reviewed' | 'published' | 'superseded' | 'retired';
export type StaffRank = 'viewer' | 'operator' | 'owner';
export interface GovernanceFacts {
  state: GovernanceState; actor: string; actorRank: StaffRank;
  author: string; reviewer: string | null;
  /* the content passed its contract and its engine's own rules */
  contentOk: boolean;
}
export type GovernanceIssue = 'not-allowed' | 'state' | 'own-work' | 'invalid-content';
const RANK: Record<StaffRank, number> = { viewer: 1, operator: 2, owner: 3 };

export function checkLibraryStep(step: LibraryStep, f: GovernanceFacts): GovernanceIssue | null {
  switch (step) {
    case 'submit':
      if (f.actor !== f.author) return 'not-allowed';
      if (f.state !== 'draft') return 'state';
      return f.contentOk ? null : 'invalid-content';
    case 'accept-review':
    case 'return':
      if (RANK[f.actorRank] < RANK.operator) return 'not-allowed';
      if (f.state !== 'in-review' && !(step === 'return' && f.state === 'reviewed')) return 'state';
      /* the author does not review their own content */
      return f.actor === f.author ? 'own-work' : null;
    case 'publish':
      if (f.actorRank !== 'owner') return 'not-allowed';
      if (f.state !== 'reviewed') return 'state';
      /* a third person: neither the author nor the reviewer */
      if (f.actor === f.author || f.actor === f.reviewer) return 'own-work';
      return f.contentOk ? null : 'invalid-content';
    case 'retire':
      if (f.actorRank !== 'owner') return 'not-allowed';
      return f.state === 'published' ? null : 'state';
  }
}
export function libraryTarget(step: LibraryStep): GovernanceState {
  return step === 'submit' ? 'in-review' : step === 'accept-review' ? 'reviewed' : step === 'return' ? 'draft' : step === 'publish' ? 'published' : 'retired';
}

/* ---------------------------------------------------------------- validity shown today */
export type Validity = 'draft' | 'source-read' | 'tested' | 'specialist-confirmed' | 'confirmed-with-remarks' | 'rejected';
export type ShownValidity = Validity | 'review-due' | 'expired';
/* A confirmed or tested version past its review date asks for a review; past its validity date it has expired.
   Dates are ISO days compared as text (the company's day is given by the caller). */
export function shownValidity(v: Validity, reviewDueOn: string | null | undefined, validUntil: string | null | undefined, today: string): ShownValidity {
  if (v === 'rejected') return v;
  if (validUntil && today > validUntil) return 'expired';
  if (v !== 'draft' && reviewDueOn && today > reviewDueOn) return 'review-due';
  return v;
}
/* The validity specialist reviews give in one jurisdiction (AUD-LIB-009). Precedence:
   1. the reviews of that jurisdiction itself decide (the latest one);
   2. only where it has none, an international (INTL) review applies, and says it is international, not local. A company
      whose country is not known has no local review, so the international one applies there too, labelled as such;
   3. another country's review never applies, known country or not;
   4. on the same day, the review recorded later wins;
   5. no applicable review (no local and no international one): the version's own base validity (draft, source read,
      tested). Policy confirmed after the auditor's follow-up of 1405/09/12 (AUD-LIB-009).
   The base validity of a version is never overwritten by a review. */
export interface SpecialistReview { jurisdiction: string; verdict: 'confirmed' | 'confirmed-with-remarks' | 'rejected'; reviewedOn: string; recordedAt?: string; nextReviewOn?: string | null }
export interface ValidityIn { validity: Validity; by: 'base' | 'local' | 'international'; review: SpecialistReview | null }
export function validityIn(base: Validity, reviews: readonly SpecialistReview[], jurisdiction: string | null | undefined): ValidityIn {
  const order = (a: SpecialistReview, b: SpecialistReview) => a.reviewedOn.localeCompare(b.reviewedOn) || (a.recordedAt ?? '').localeCompare(b.recordedAt ?? '');
  const pick = (rs: SpecialistReview[]) => rs.sort(order).at(-1) ?? null;
  const asValidity = (r: SpecialistReview): Validity => (r.verdict === 'confirmed' ? 'specialist-confirmed' : r.verdict);
  const local = jurisdiction && jurisdiction !== 'INTL' ? pick(reviews.filter((r) => r.jurisdiction === jurisdiction)) : null;
  if (local) return { validity: asValidity(local), by: 'local', review: local };
  const intl = pick(reviews.filter((r) => r.jurisdiction === 'INTL'));
  if (intl) return { validity: asValidity(intl), by: 'international', review: intl };
  return { validity: base, by: 'base', review: null };
}

/* ---------------------------------------------------------------- dependencies and the plan of an installation */
export interface Dependencies { modules: string[]; items: { key: string; minVersion: number; maxVersion?: number | null }[] }
export interface InstallContext {
  entitledModules: ReadonlySet<string>;
  /* what the company already has, by key: its adopted version of the global item */
  adopted: ReadonlyMap<string, number>;
  /* the published versions of each global item */
  published: ReadonlyMap<string, readonly number[]>;
}
export interface InstallPlan {
  ok: boolean;
  missingModules: string[];
  /* a required item the company has in a version outside the range, or that has no published version in the range */
  missingItems: { key: string; minVersion: number; maxVersion: number | null; have: number | null }[];
  /* required items already in place */
  satisfied: string[];
}
export function installPlan(deps: Dependencies, c: InstallContext): InstallPlan {
  const missingModules = deps.modules.filter((m) => !c.entitledModules.has(m));
  const missingItems: InstallPlan['missingItems'] = []; const satisfied: string[] = [];
  for (const d of deps.items) {
    const max = d.maxVersion ?? null;
    const inRange = (v: number) => v >= d.minVersion && (max === null || v <= max);
    const have = c.adopted.get(d.key) ?? null;
    if (have !== null && inRange(have)) { satisfied.push(d.key); continue; }
    missingItems.push({ key: d.key, minVersion: d.minVersion, maxVersion: max, have });
  }
  return { ok: !missingModules.length && !missingItems.length, missingModules, missingItems, satisfied };
}

/* ---------------------------------------------------------------- a company's adopted template and PAX's newer version */
export type UpdateState = 'current' | 'update-available' | 'update-available-customized' | 'retired-upstream';
export function updateState(adoptedFrom: number, currentGlobal: number | null, customized: boolean, upstreamRetired: boolean): UpdateState {
  if (upstreamRetired) return 'retired-upstream';
  if (currentGlobal === null || currentGlobal <= adoptedFrom) return 'current';
  return customized ? 'update-available-customized' : 'update-available';
}

/* ---------------------------------------------------------------- stable serialisation (the content hash input) */
/* Object keys sorted at every depth, so the same content always gives the same text, whatever the key order */
export function canonicalJson(v: unknown): string {
  if (v === null || typeof v !== 'object') return JSON.stringify(v);
  if (Array.isArray(v)) return `[${v.map(canonicalJson).join(',')}]`;
  const o = v as Record<string, unknown>;
  return `{${Object.keys(o).filter((k) => o[k] !== undefined).sort().map((k) => `${JSON.stringify(k)}:${canonicalJson(o[k])}`).join(',')}}`;
}

/* ---------------------------------------------------------------- the engines' own rules on a payload (after its contract) */
export interface ContentIssue { path: string; code: string }
/* By payload contract: the same rules the running engine applies when its users save a template themselves */
export const LIBRARY_CONTENT_CHECKS: Readonly<Record<string, (payload: unknown) => ContentIssue[]>> = {
  'checklist@1': (p) => checkTemplate(p as ChecklistTemplate),
  /* ADR-097: the payroll engine's own rules on a legal pack: every rule it reads is there, two rows of one rule never
     overlap in time, an element is defined once */
  'legal-rules@1': (p) => checkLegalPack(p as LegalRulesPack),
  /* the form builder's own rules on the fields, and a ready-made form of this build to attach them to */
  'form@1': (p) => {
    const f = p as { templateKey: string; definition: FormDefinition };
    return [
      ...(formTemplate(f.templateKey) ? [] : [{ path: 'templateKey', code: 'unknown-form' }]),
      ...checkFormDefinition(f.definition).map((m) => ({ path: `definition.${m.split(':')[0]}`, code: (m.split(': ')[1] ?? m).trim() })),
    ];
  },
  /* the procedure engine's own rules on the graph, with the controls its procedure may never drop */
  'procedure@1': (p) => {
    const x = p as { procKey: string; graph: ProcedureGraph };
    const controls = LIBRARY_PROCEDURE_CONTROLS[x.procKey];
    if (!controls) return [{ path: 'procKey', code: 'unknown-procedure' }];
    /* reusable content names roles and fields of the run, never a person of one company (AUD-001 C-3 advisory) */
    const people = x.graph.nodes.flatMap((n, i) => (n.responsible ?? []).filter((r) => r.startsWith('user:')).map(() => ({ path: `graph.nodes.${i}.responsible`, code: 'company-person' })));
    return [...people, ...checkProcedure(x.graph, controls).map((i) => ({ path: `graph.${i.path}`, code: i.code }))];
  },
};

/* The ready-made procedures of the build a library procedure may stand for, with their mandatory controls (C-3) */
export const LIBRARY_PROCEDURE_CONTROLS: Readonly<Record<string, readonly string[]>> = Object.fromEntries(
  (['essentials', 'professional', 'enterprise'] as const).map((k) => [`hse-quality.incident.${k}`, HSE_PROCEDURE_CONTROLS]),
);

/* ---------------------------------------------------------------- C-3b: what taking a newer version would change */
/* The parts of a payload a person recognises (checklist items, form fields, procedure steps), by their stable id, so
   the Library Manager sees before taking a version what is added, removed or changed. */
export type PartLabel = string | Partial<Record<'fa' | 'en' | 'fr', string>>;
export interface LibraryPart { id: string; label: PartLabel; body: string }
export function libraryParts(payloadType: string, payload: unknown): LibraryPart[] {
  const p = payload as Record<string, any>;
  if (payloadType === 'checklist@1') return ((p?.sections ?? []) as { title: string; items: { id: string; text: string }[] }[]).flatMap((s) => s.items.map((i) => ({ id: i.id, label: i.text, body: canonicalJson({ ...i, section: s.title }) })));
  if (payloadType === 'form@1') return ((p?.definition?.fields ?? []) as { key: string; label?: PartLabel }[]).map((f) => ({ id: f.key, label: f.label ?? f.key, body: canonicalJson(f) }));
  if (payloadType === 'procedure@1') return ((p?.graph?.nodes ?? []) as { id: string; name?: PartLabel }[]).map((n) => ({ id: n.id, label: n.name ?? n.id, body: canonicalJson(n) }));
  return [];
}
export interface LibraryDiff { added: { id: string; label: PartLabel }[]; removed: { id: string; label: PartLabel }[]; changed: { id: string; label: PartLabel }[] }
export function libraryDiff(payloadType: string, before: unknown, after: unknown): LibraryDiff {
  const a = new Map(libraryParts(payloadType, before).map((x) => [x.id, x]));
  const b = libraryParts(payloadType, after);
  const bIds = new Set(b.map((x) => x.id));
  return {
    added: b.filter((x) => !a.has(x.id)).map(({ id, label }) => ({ id, label })),
    removed: [...a.values()].filter((x) => !bIds.has(x.id)).map(({ id, label }) => ({ id, label })),
    changed: b.filter((x) => a.has(x.id) && a.get(x.id)!.body !== x.body).map(({ id, label }) => ({ id, label })),
  };
}
/* The company roles a version needs to run (a procedure's steps name roles; checklists and forms carry none here) */
export function libraryRequiredRoles(payloadType: string, payload: unknown): string[] {
  if (payloadType !== 'procedure@1') return [];
  const nodes = ((payload as { graph?: { nodes?: { responsible?: string[] }[] } })?.graph?.nodes ?? []);
  return [...new Set(nodes.flatMap((n) => (n.responsible ?? []).filter((r) => r.startsWith('role:')).map((r) => r.slice(5))))].sort();
}
