/* Corrective and preventive actions, shared by every module (ADR-047 phase 4; docs/architecture/CAPA_MANAGEMENT_FRAMEWORK.md).
   An action is done in steps a person takes: its owner implements it (with evidence when required), someone other than
   the owner verifies the implementation, and when the action has effectiveness criteria its effectiveness is reviewed
   later: effective, partially effective or not effective (it then reopens, as a new round). Completing is never the
   same as being effective. A temporary control stays in force until the permanent action that replaces it is effective.
   Simple follow-up items (the decisions of minutes of meeting) need no verification: their owner completes them. */
import type { Priority } from './hse-investigation';

export const CAPA_STATES = ['assigned', 'in-progress', 'implemented', 'verified', 'effective', 'partially-effective', 'ineffective', 'completed', 'superseded', 'cancelled'] as const;
export type CapaState = (typeof CAPA_STATES)[number];
/* what counts as finished: nothing more is expected of anyone */
export const CLOSED_STATES: readonly CapaState[] = ['effective', 'partially-effective', 'completed', 'superseded', 'cancelled'];
/* still owed by its owner */
export const OPEN_STATES: readonly CapaState[] = ['assigned', 'in-progress'];
export const isClosed = (s: CapaState) => CLOSED_STATES.includes(s);

export const CAPA_KINDS = ['immediate', 'containment', 'corrective', 'preventive', 'systemic', 'lessons'] as const;
export type CapaKind = (typeof CAPA_KINDS)[number];
export const RESIDUAL = ['low', 'medium', 'high', 'critical'] as const;
export type Residual = (typeof RESIDUAL)[number];

export type CapaStep = 'start' | 'implement' | 'complete' | 'verify' | 'review' | 'reopen' | 'cancel';
export interface CapaPolicy {
  /* the source decides: a safety action is verified; a decision of a meeting is just completed */
  verification: boolean;
  /* someone other than the owner verifies (hse.independent-verification) */
  independent: boolean;
  /* evidence before "implemented" (high and critical priority in Professional and above) */
  evidenceRequired: boolean;
}
export interface CapaFacts { state: CapaState; priority: Priority; hasCriteria: boolean; hasEvidence: boolean; owner: boolean; manage: boolean }
export type StepIssue = 'not-allowed' | 'state' | 'evidence' | 'self-verification' | 'outcome' | 'note';

/* who may take which step now, and where it leads; the source module adds who "manage" is */
export function checkActionStep(step: CapaStep, f: CapaFacts, p: CapaPolicy, outcome?: 'effective' | 'partially-effective' | 'ineffective'): StepIssue | null {
  switch (step) {
    case 'start': return !(f.owner || f.manage) ? 'not-allowed' : f.state !== 'assigned' ? 'state' : null;
    case 'implement':
      if (!p.verification) return 'state';
      if (!(f.owner || f.manage)) return 'not-allowed';
      if (!OPEN_STATES.includes(f.state)) return 'state';
      return p.evidenceRequired && (f.priority === 'high' || f.priority === 'critical') && !f.hasEvidence ? 'evidence' : null;
    case 'complete':
      if (p.verification) return 'state';
      return !(f.owner || f.manage) ? 'not-allowed' : !OPEN_STATES.includes(f.state) ? 'state' : null;
    case 'verify':
      if (!f.manage) return 'not-allowed';
      if (f.state !== 'implemented') return 'state';
      return p.independent && f.owner ? 'self-verification' : null;
    case 'review':
      if (!f.manage) return 'not-allowed';
      if (f.state !== 'verified') return 'state';
      return outcome ? null : 'outcome';
    case 'reopen': return !f.manage ? 'not-allowed' : ['implemented', 'verified', 'effective', 'partially-effective', 'completed', 'ineffective'].includes(f.state) ? null : 'state';
    case 'cancel': return !f.manage ? 'not-allowed' : ['assigned', 'in-progress', 'implemented'].includes(f.state) ? null : 'state';
  }
}
/* where a step leads: a verified action without effectiveness criteria is effective at once; a review that finds it
   not effective sends it back to its owner */
export function actionTarget(step: CapaStep, f: Pick<CapaFacts, 'hasCriteria'>, outcome?: 'effective' | 'partially-effective' | 'ineffective'): CapaState {
  switch (step) {
    case 'start': return 'in-progress';
    case 'implement': return 'implemented';
    case 'complete': return 'completed';
    case 'verify': return f.hasCriteria ? 'verified' : 'effective';
    case 'review': return outcome === 'ineffective' ? 'assigned' : outcome!;
    case 'reopen': return 'assigned';
    case 'cancel': return 'cancelled';
  }
}
/* the steps the reader may take now (for the buttons) */
export function actionSteps(f: CapaFacts, p: CapaPolicy): CapaStep[] {
  return (['start', 'implement', 'complete', 'verify', 'review', 'reopen', 'cancel'] as const).filter((s) => {
    const i = checkActionStep(s, f, p, 'effective');
    return i === null || i === 'evidence' || i === 'self-verification';
  });
}

/* the states the earlier HSE and forms actions are carried over with */
export const fromLegacy = (status: string, verification: boolean): CapaState =>
  status === 'open' ? 'assigned' : status === 'done' ? (verification ? 'implemented' : 'completed') : status === 'verified' ? 'effective' : 'cancelled';
/* the earlier four states, for the screens and statistics that still speak them */
export const legacyOf = (s: CapaState): 'open' | 'done' | 'verified' | 'cancelled' =>
  OPEN_STATES.includes(s) ? 'open' : s === 'implemented' || s === 'verified' ? 'done' : s === 'cancelled' ? 'cancelled' : 'verified';
