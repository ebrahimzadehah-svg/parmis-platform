/* The professional incident case (ADR-046 phase B; docs/architecture/INCIDENT_CLASSIFICATION_MODEL.md and
   INCIDENT_MANAGEMENT_ARCHITECTURE.md). Separate axes: what kind of event it was, what actually happened and what could
   have happened, in four dimensions (people, environment, assets, operations), each person affected with his own
   outcome, the process-safety tier suggested from the consequences and confirmed by a person, and a lifecycle whose
   steps depend on the case and on the company's controls. One engine for the server, which enforces it, and the
   browser, which shows the next steps. */
import type { InjuryClass, Potential } from './hse';
import { isLti, isRecordable } from './hse';

export const EVENT_TYPES = ['injury', 'illness', 'near-miss', 'environmental-release', 'loss-of-containment', 'fire', 'explosion', 'property-damage', 'electrical', 'vehicle', 'dropped-object', 'fall-from-height', 'security', 'other'] as const;
export type EventType = (typeof EVENT_TYPES)[number];

/* ---------- severity: 0 none … 5 catastrophic, per dimension ---------- */
export const DIMENSIONS = ['people', 'environment', 'asset', 'operations'] as const;
export type Dimension = (typeof DIMENSIONS)[number];
export type Severity = 0 | 1 | 2 | 3 | 4 | 5;
export type SeveritySet = Record<Dimension, Severity>;
export const NO_SEVERITY: SeveritySet = { people: 0, environment: 0, asset: 0, operations: 0 };
export const worst = (s: Partial<SeveritySet> | null | undefined): Severity => Math.max(0, ...DIMENSIONS.map((d) => s?.[d] ?? 0)) as Severity;
/* a high-potential event: what could have happened is major or worse; SIF potential: a death or a life-changing injury */
export const HIPO_FROM: Severity = 4;
export const isHighPotential = (potential: Partial<SeveritySet> | null | undefined) => worst(potential) >= HIPO_FROM;
export const isSifPotential = (potential: Partial<SeveritySet> | null | undefined) => (potential?.people ?? 0) >= HIPO_FROM;
/* the old four-word potential, kept for the lists and the statistics of H-1 */
export const potentialWord = (s: Severity): Potential => (s <= 1 ? 'low' : s === 2 ? 'medium' : s === 3 ? 'high' : 'critical');
export const severityOfWord = (p: Potential): Severity => (p === 'low' ? 1 : p === 'medium' ? 2 : p === 'high' ? 3 : 4);

/* ---------- people affected ---------- */
export type Employer = 'own' | 'subcontractor' | 'third-party';
export interface AffectedPerson {
  id: string; person: string; employer: Employer; employerName?: string | null; jobTitle?: string | null;
  injuryClass?: InjuryClass | null; illness?: boolean; permanent?: boolean; bodyPart?: string | null; nature?: string | null;
  daysAway?: number | null; daysRestricted?: number | null;
  returnToWork?: 'not-off' | 'off' | 'restricted' | 'returned' | null;
}
/* the people severity follows the worst outcome; two deaths or more is catastrophic */
export function peopleSeverity(persons: readonly AffectedPerson[]): Severity {
  const fatal = persons.filter((p) => p.injuryClass === 'fatality').length;
  if (fatal >= 2) return 5;
  if (fatal === 1 || persons.some((p) => p.permanent)) return 4;
  if (persons.some((p) => p.injuryClass === 'lost-time')) return 3;
  if (persons.some((p) => p.injuryClass === 'restricted' || p.injuryClass === 'medical')) return 2;
  if (persons.some((p) => p.injuryClass === 'first-aid')) return 1;
  return 0;
}
/* the workforce (own staff and contractors) is what the occupational rates count; third parties are counted apart */
export const workforce = (persons: readonly AffectedPerson[]) => persons.filter((p) => p.employer !== 'third-party');
export interface PersonCases { cases: number; recordable: number; lti: number; dart: number; fatalities: number; firstAid: number; daysAway: number; daysRestricted: number; thirdParty: number; illnesses: number }
/* one case per person, never per report or per incident (legacy H-D1) */
export function casesOf(persons: readonly AffectedPerson[]): PersonCases {
  const w = workforce(persons).filter((p) => p.injuryClass);
  return {
    cases: w.length, recordable: w.filter((p) => isRecordable(p.injuryClass)).length, lti: w.filter((p) => isLti(p.injuryClass)).length,
    dart: w.filter((p) => p.injuryClass === 'restricted' || p.injuryClass === 'lost-time').length, fatalities: w.filter((p) => p.injuryClass === 'fatality').length,
    firstAid: w.filter((p) => p.injuryClass === 'first-aid').length, daysAway: w.reduce((x, p) => x + Math.min(180, p.daysAway ?? 0), 0),
    daysRestricted: w.reduce((x, p) => x + Math.min(180, p.daysRestricted ?? 0), 0), thirdParty: persons.length - workforce(persons).length, illnesses: w.filter((p) => p.illness).length,
  };
}
export type PersonIssue = { path: string; code: 'required' | 'range' | 'days' };
export function checkPersons(persons: readonly AffectedPerson[], complete: boolean): PersonIssue[] {
  const out: PersonIssue[] = [];
  persons.forEach((p, i) => {
    if (!p.person?.trim()) out.push({ path: `persons.${i}.person`, code: 'required' });
    if (complete && !p.injuryClass) out.push({ path: `persons.${i}.injuryClass`, code: 'required' });
    const away = p.daysAway ?? 0; const restr = p.daysRestricted ?? 0;
    if (away < 0 || away > 180 || !Number.isInteger(away) || restr < 0 || restr > 180 || !Number.isInteger(restr)) out.push({ path: `persons.${i}.days`, code: 'range' });
    if (away > 0 && p.injuryClass !== 'lost-time') out.push({ path: `persons.${i}.daysAway`, code: 'days' });
    if (restr > 0 && (p.injuryClass === 'first-aid' || p.injuryClass === 'medical')) out.push({ path: `persons.${i}.daysRestricted`, code: 'days' });
  });
  return out;
}

/* the primary kind of H-1 (lists, categories), now derived from what happened */
export function primaryKind(persons: readonly AffectedPerson[], actual: Partial<SeveritySet> | null | undefined): 'injury' | 'environment' | 'property' | 'near-miss' {
  if (persons.some((p) => p.injuryClass)) return 'injury';
  if ((actual?.environment ?? 0) > 0) return 'environment';
  if ((actual?.asset ?? 0) > 0 || (actual?.operations ?? 0) > 0) return 'property';
  return 'near-miss';
}
/* the worst person's outcome, kept on the incident for the H-1 lists */
export function worstPerson(persons: readonly AffectedPerson[]): AffectedPerson | null {
  const rank = (c?: InjuryClass | null) => (c ? ['first-aid', 'medical', 'restricted', 'lost-time', 'fatality'].indexOf(c) : -1) + 1;
  return [...persons].sort((a, b) => (Number(!!b.permanent) - Number(!!a.permanent)) || rank(b.injuryClass) - rank(a.injuryClass))[0] ?? null;
}

/* ---------- process safety (API RP 754 / IOGP 456 structure; thresholds are the company's) ---------- */
export const PSE_CONSEQUENCES = ['workforce-days-away-or-death', 'workforce-recordable', 'third-party-hospital-or-death', 'community-evacuation', 'fire-cost-tier1', 'fire-cost-tier2', 'relief-tier1', 'relief-tier2', 'release-tier1', 'release-tier2'] as const;
export type PseConsequence = (typeof PSE_CONSEQUENCES)[number];
export const TIER3_KINDS = ['safe-operating-limit', 'safety-system-demand', 'containment-inspection', 'other-lopc'] as const;
export interface ProcessSafety { lopc: boolean; consequences: PseConsequence[]; tier3?: (typeof TIER3_KINDS)[number] | null; material?: string | null; confirmedTier?: 1 | 2 | 3 | 0 | null; confirmedBy?: string | null; confirmedAt?: string | null; note?: string | null }
/* a suggestion only: an unplanned or uncontrolled release from a process (LOPC) is Tier 1 or 2 by its worst
   consequence; whether a release passed a threshold quantity is decided by the company's engineer against the
   standard he holds; a challenge to the safety systems without such consequence is Tier 3. A person confirms. */
export function suggestTier(ps: ProcessSafety | null | undefined): 1 | 2 | 3 | 0 {
  if (!ps) return 0;
  const has = (c: PseConsequence) => ps.consequences.includes(c);
  if (ps.lopc && (has('workforce-days-away-or-death') || has('third-party-hospital-or-death') || has('community-evacuation') || has('fire-cost-tier1') || has('relief-tier1') || has('release-tier1'))) return 1;
  if (ps.lopc && (has('workforce-recordable') || has('fire-cost-tier2') || has('relief-tier2') || has('release-tier2'))) return 2;
  if (ps.tier3 || ps.lopc) return 3;
  return 0;
}
/* the occupational consequences of the people already recorded, offered as ticks */
export function pseFromPersons(persons: readonly AffectedPerson[]): PseConsequence[] {
  const out: PseConsequence[] = []; const w = workforce(persons);
  if (w.some((p) => p.injuryClass === 'lost-time' || p.injuryClass === 'fatality')) out.push('workforce-days-away-or-death');
  else if (w.some((p) => isRecordable(p.injuryClass))) out.push('workforce-recordable');
  if (persons.some((p) => p.employer === 'third-party' && (p.injuryClass === 'fatality' || p.injuryClass === 'lost-time' || p.injuryClass === 'medical' || p.injuryClass === 'restricted'))) out.push('third-party-hospital-or-death');
  return out;
}

/* ---------- regulatory and contractual reporting ---------- */
export interface Regulatory {
  reportable: 'yes' | 'no' | 'to-assess'; jurisdiction?: string | null; authority?: string | null; deadline?: string | null; notifiedOn?: string | null; reference?: string | null;
  clientRequired?: boolean; clientReference?: string | null; clientNotifiedOn?: string | null; insuranceReference?: string | null;
}
export const regulatoryOverdue = (r: Regulatory | null | undefined, today: string) => !!r && r.reportable === 'yes' && !!r.deadline && !r.notifiedOn && r.deadline < today;

/* ---------- lifecycle ---------- */
export const INCIDENT_STATUSES = ['draft', 'reported', 'assessed', 'investigating', 'review', 'actions', 'closed', 'archived', 'void'] as const;
export type IncidentStatus = (typeof INCIDENT_STATUSES)[number];
export const INCIDENT_STEPS = ['submit', 'assess', 'start-investigation', 'complete-investigation', 'approve-review', 'return-review', 'close', 'reopen', 'archive'] as const;
export type IncidentStep = (typeof INCIDENT_STEPS)[number];
export interface CaseFacts {
  status: IncidentStatus; investigationRequired: boolean; hasRootCause: boolean; openActions: number;
  /* management review: by the company's profile or because the event is high-potential or category 1 (mandatory) */
  reviewRequired: boolean;
  classified: boolean;
}
export type StepBlock = 'classification' | 'investigation' | 'root-cause' | 'actions';
/* the steps that make sense from here, and what still blocks each (the server checks the same) */
export function nextSteps(f: CaseFacts): { step: IncidentStep; blockedBy: StepBlock | null }[] {
  const s = f.status;
  const out: { step: IncidentStep; blockedBy: StepBlock | null }[] = [];
  if (s === 'draft') out.push({ step: 'submit', blockedBy: null });
  if (s === 'reported') out.push({ step: 'assess', blockedBy: f.classified ? null : 'classification' });
  if (s === 'assessed') {
    out.push({ step: 'start-investigation', blockedBy: null });
    if (!f.investigationRequired) out.push({ step: 'close', blockedBy: f.openActions ? 'actions' : null });
  }
  if (s === 'investigating') out.push({ step: 'complete-investigation', blockedBy: f.hasRootCause ? null : 'root-cause' });
  if (s === 'review') out.push({ step: 'approve-review', blockedBy: null }, { step: 'return-review', blockedBy: null });
  if (s === 'actions') out.push({ step: 'close', blockedBy: f.openActions ? 'actions' : null });
  if (s === 'closed') out.push({ step: 'reopen', blockedBy: null }, { step: 'archive', blockedBy: null });
  return out;
}
/* where a step leads */
export function stepTarget(step: IncidentStep, f: CaseFacts): IncidentStatus {
  switch (step) {
    case 'submit': return 'reported';
    case 'assess': return 'assessed';
    case 'start-investigation': return 'investigating';
    case 'complete-investigation': return f.reviewRequired ? 'review' : 'actions';
    case 'approve-review': return 'actions';
    case 'return-review': return 'investigating';
    case 'close': return 'closed';
    case 'reopen': return 'investigating';
    case 'archive': return 'archived';
  }
}
/* the investigation is required once the case calls for it, and stays required when the classification is lowered later */
export function requiresInvestigation(persons: readonly AffectedPerson[], potential: Partial<SeveritySet> | null | undefined, already: boolean): boolean {
  return already || persons.some((p) => p.permanent || (p.injuryClass && p.injuryClass !== 'first-aid')) || worst(potential) >= 3;
}
/* lowering what happened or what could have happened after the assessment needs a written reason */
export function isDowngrade(before: { actual: Partial<SeveritySet>; potential: Partial<SeveritySet> } | null, after: { actual: Partial<SeveritySet>; potential: Partial<SeveritySet> }): boolean {
  if (!before) return false;
  return DIMENSIONS.some((d) => (after.actual[d] ?? 0) < (before.actual[d] ?? 0) || (after.potential[d] ?? 0) < (before.potential[d] ?? 0));
}
