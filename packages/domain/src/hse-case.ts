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
/* ---------- the nature of an injury and the least outcome it allows (ADR-051: a fracture is never first aid) ---------- */
export const INJURY_NATURES = ['fracture', 'amputation', 'loss-of-consciousness', 'dislocation', 'burn', 'laceration', 'puncture', 'sprain-strain', 'contusion', 'crush', 'foreign-body-eye', 'chemical-exposure', 'other'] as const;
export type InjuryNature = (typeof INJURY_NATURES)[number];
const CLASS_RANK: readonly InjuryClass[] = ['first-aid', 'medical', 'restricted', 'lost-time', 'fatality'];
/* OSHA 29 CFR 1904.7(b)(7): a fracture or cracked bone diagnosed by a professional is a significant injury, recordable
   even without treatment; 1904.7(b)(6): a loss of consciousness is recordable; an amputation is also permanent. None of
   them can be first aid. To be confirmed by the specialist (validation item classification/osha-1904.7). */
export const NATURE_MIN: Partial<Record<InjuryNature, InjuryClass>> = { fracture: 'medical', amputation: 'medical', 'loss-of-consciousness': 'medical' };
/* a coded nature, or one recognised in the words of an older free-text entry (fa, en, fr) */
export function injuryNatureOf(text: string | null | undefined): InjuryNature | null {
  const v = (text ?? '').trim();
  if (!v) return null;
  if ((INJURY_NATURES as readonly string[]).includes(v)) return v as InjuryNature;
  if (/fractur|broken bone|cracked bone|شکست|ترک.{0,3}استخوان|cassure/i.test(v)) return 'fracture';
  if (/amput|قطع.{0,3}(انگشت|عضو|دست|پا)/i.test(v)) return 'amputation';
  if (/unconscious|loss of consciousness|بیهوش|perte de connaissance|évanoui/i.test(v)) return 'loss-of-consciousness';
  return null;
}
export const minClassFor = (nature: string | null | undefined): InjuryClass | null => NATURE_MIN[injuryNatureOf(nature) ?? 'other'] ?? null;
/* the outcome recorded is lower than the nature of the injury allows */
export const belowNature = (p: Pick<AffectedPerson, 'injuryClass' | 'nature'>): boolean => {
  const min = minClassFor(p.nature);
  return !!min && !!p.injuryClass && CLASS_RANK.indexOf(p.injuryClass) < CLASS_RANK.indexOf(min);
};

export type PersonIssue = { path: string; code: 'required' | 'range' | 'days' | 'nature-class' };
export function checkPersons(persons: readonly AffectedPerson[], complete: boolean): PersonIssue[] {
  const out: PersonIssue[] = [];
  persons.forEach((p, i) => {
    if (!p.person?.trim()) out.push({ path: `persons.${i}.person`, code: 'required' });
    if (complete && !p.injuryClass) out.push({ path: `persons.${i}.injuryClass`, code: 'required' });
    const away = p.daysAway ?? 0; const restr = p.daysRestricted ?? 0;
    if (away < 0 || away > 180 || !Number.isInteger(away) || restr < 0 || restr > 180 || !Number.isInteger(restr)) out.push({ path: `persons.${i}.days`, code: 'range' });
    if (away > 0 && p.injuryClass !== 'lost-time') out.push({ path: `persons.${i}.daysAway`, code: 'days' });
    if (restr > 0 && (p.injuryClass === 'first-aid' || p.injuryClass === 'medical')) out.push({ path: `persons.${i}.daysRestricted`, code: 'days' });
    if (belowNature(p)) out.push({ path: `persons.${i}.injuryClass`, code: 'nature-class' });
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

/* ---------- the next required action (ADR-051): one answer to "what now, who, and what is still missing", read from
   the real state of the case (the same facts the server checks before each step), shown on a six-stage rail ---------- */
export const CASE_STAGES = ['report', 'assess', 'investigate', 'actions', 'verify', 'close'] as const;
export type CaseStage = (typeof CASE_STAGES)[number];
export type CaseStageState = 'done' | 'current' | 'todo' | 'skipped';
export type NextGoto = 'people' | 'classification' | 'investigation' | 'causes' | 'actions' | 'procedure' | 'details' | null;
export interface NextFacts extends CaseFacts {
  reviewed: boolean; investigationStarted: boolean; severityReviewed: boolean;
  persons: number; unclassified: number; natureConflicts: number; toVerify: number;
  formal: boolean; investigationMissing: readonly string[];
  /* stages of the procedure that must finish before the analysis (rca) or the closing; null: none, or no procedure */
  stagesOpen: { rca: readonly string[] | null; closure: readonly string[] | null };
  actions: { inWork: number; toVerify: number; toReview: number; total: number };
}
export interface CheckItem { key: string; done: boolean; blocking: boolean; goto: NextGoto; n?: number; list?: readonly string[] }
export type NextKey = 'submit' | 'assess' | 'start-investigation' | 'close-without-investigation' | 'complete-investigation' | 'approve-review' | 'finish-actions' | 'verify-actions' | 'close' | 'closed' | 'void';
export interface NextAction {
  stage: CaseStage; stages: { stage: CaseStage; state: CaseStageState }[];
  key: NextKey; step: IncidentStep | null; ready: boolean; goto: NextGoto; checklist: CheckItem[];
  who: 'reporter' | 'hse' | 'leader' | 'reviewer' | 'owners' | 'verifier' | null; others: IncidentStep[];
}
const INV_GOTO: Record<string, NextGoto> = { 'root-cause': 'causes', 'human-factors': 'causes', 'terms-of-reference': 'investigation', team: 'investigation', report: 'investigation' };
export function nextAction(f: NextFacts): NextAction {
  const items: CheckItem[] = [];
  const procedure = (key: 'rca' | 'closure') => { const l = f.stagesOpen[key]; if (l && l.length) items.push({ key: 'procedure-stages', done: false, blocking: true, goto: 'procedure', n: l.length, list: l }); };
  const actionItems = () => {
    if (f.actions.inWork) items.push({ key: 'actions-in-work', done: false, blocking: true, goto: 'actions', n: f.actions.inWork });
    if (f.actions.toVerify) items.push({ key: 'actions-to-verify', done: false, blocking: true, goto: 'actions', n: f.actions.toVerify });
    if (f.actions.toReview) items.push({ key: 'actions-to-review', done: false, blocking: true, goto: 'actions', n: f.actions.toReview });
  };
  let stage: CaseStage = 'report'; let key: NextKey = 'submit'; let step: IncidentStep | null = null; let who: NextAction['who'] = 'hse'; let others: IncidentStep[] = [];
  switch (f.status) {
    case 'draft': stage = 'report'; key = 'submit'; step = 'submit'; who = 'reporter'; break;
    case 'reported':
      stage = 'assess'; key = 'assess'; step = 'assess';
      if (f.persons) items.push({ key: 'people-outcome', done: f.unclassified === 0, blocking: true, goto: 'people', n: f.unclassified });
      if (f.natureConflicts) items.push({ key: 'nature-class', done: false, blocking: true, goto: 'people', n: f.natureConflicts });
      items.push({ key: 'severity', done: f.severityReviewed, blocking: false, goto: 'classification' });
      if (f.toVerify) items.push({ key: 'to-verify', done: false, blocking: false, goto: 'details', n: f.toVerify });
      break;
    case 'assessed':
      stage = 'investigate';
      if (f.investigationRequired) { key = 'start-investigation'; step = 'start-investigation'; items.push({ key: 'investigation-required', done: false, blocking: false, goto: null }); }
      else { key = 'close-without-investigation'; step = 'close'; others = ['start-investigation']; actionItems(); procedure('closure'); }
      break;
    case 'investigating': {
      stage = 'investigate'; key = 'complete-investigation'; step = 'complete-investigation'; who = 'leader';
      const miss = new Set(f.investigationMissing);
      items.push({ key: 'root-cause', done: !miss.has('root-cause'), blocking: true, goto: 'causes' });
      if (miss.has('human-factors')) items.push({ key: 'human-factors', done: false, blocking: true, goto: 'causes' });
      if (f.formal) for (const k of ['terms-of-reference', 'team', 'report']) items.push({ key: k, done: !miss.has(k), blocking: true, goto: INV_GOTO[k] ?? 'investigation' });
      procedure('rca');
      break;
    }
    case 'review': stage = 'investigate'; key = 'approve-review'; step = 'approve-review'; who = 'reviewer'; others = ['return-review']; break;
    case 'actions':
      step = 'close';
      if (f.actions.inWork) { stage = 'actions'; key = 'finish-actions'; who = 'owners'; }
      else if (f.actions.toVerify || f.actions.toReview) { stage = 'verify'; key = 'verify-actions'; who = 'verifier'; }
      else { stage = 'close'; key = 'close'; }
      actionItems();
      if (f.investigationRequired && f.actions.total === 0) items.push({ key: 'no-actions', done: false, blocking: false, goto: 'actions' });
      if (f.reviewRequired && f.investigationRequired && !f.reviewed) items.push({ key: 'review', done: false, blocking: true, goto: null });
      procedure('closure');
      break;
    case 'closed': case 'archived': stage = 'close'; key = 'closed'; who = null; others = f.status === 'closed' ? ['reopen', 'archive'] : []; break;
    case 'void': stage = 'report'; key = 'void'; who = null; break;
  }
  const at = CASE_STAGES.indexOf(stage);
  const finished = f.status === 'closed' || f.status === 'archived';
  const bypassed = (s: CaseStage) => !f.investigationStarted && (s === 'investigate' || ((s === 'actions' || s === 'verify') && f.actions.total === 0));
  const stages = CASE_STAGES.map((s, i) => ({ stage: s, state: (f.status === 'void' ? 'skipped' : finished ? (bypassed(s) ? 'skipped' : 'done') : i < at ? (bypassed(s) ? 'skipped' : 'done') : i === at ? 'current' : 'todo') as CaseStageState }));
  const missing = items.find((x) => x.blocking && !x.done);
  return { stage, stages, key, step, ready: !!step && !missing, goto: missing?.goto ?? items.find((x) => !x.done)?.goto ?? null, checklist: items, who, others };
}
