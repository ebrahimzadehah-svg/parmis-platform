/* The library's pure rules (ADR-054; docs/strategy/PAX_LIBRARY_ARCHITECTURE.md): who may move a global version on
   (written, reviewed by someone else, published by a third person), the validity a version is shown with today, the
   plan of an installation from its dependencies, and whether a company's adopted template has an update. No I/O. */
import { checkTemplate, type ChecklistTemplate } from './quality-audit';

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
/* The validity a set of specialist reviews gives, for one jurisdiction: the latest review decides */
export function validityFromReviews(base: Validity, reviews: { jurisdiction: string; verdict: 'confirmed' | 'confirmed-with-remarks' | 'rejected'; reviewedOn: string }[], jurisdiction?: string): Validity {
  const rs = reviews.filter((r) => !jurisdiction || r.jurisdiction === jurisdiction || r.jurisdiction === 'INTL').sort((a, b) => a.reviewedOn.localeCompare(b.reviewedOn));
  const last = rs.at(-1);
  if (!last) return base;
  return last.verdict === 'confirmed' ? 'specialist-confirmed' : last.verdict;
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
};
