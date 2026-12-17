/* One conformity decision for the whole platform (AUD #14, #19, #23, #28, #32): a measured value against the project's
   approved limits, with its expanded uncertainty U where the approved rule carries one. Pure, Decimal, no I/O.
   - Lower limit L: pass when x − U ≥ L, fail when x + U < L, otherwise indeterminate.
   - Upper limit H: pass when x + U ≤ H, fail when x − U > H, otherwise indeterminate.
   - Both limits: fail if either fails, pass only if both pass, otherwise indeterminate.
   - A rule that requires U and gets none is 'not-evaluated'; a rule without U compares the value itself (U = 0).
   - A censored reading (an instrument's over- or under-range, '>' x or '<' x) is a bound, never the number: '>' x can
     prove a lower limit met (or an upper limit exceeded) but never an upper limit met; '<' x the reverse.
   - Limits and U come from the project's approved rule, never from the code; the measured result is reported apart from
     the decision, and indeterminate or not evaluated is never a pass. The rule's version goes on every stored result. */
import Decimal from 'decimal.js';

export const DECISION_RULE_VERSION = 1;
export type Decision = 'pass' | 'indeterminate' | 'fail' | 'not-evaluated';
export type DecisionIssue = 'no-limit' | 'number' | 'uncertainty' | 'limits';
export interface DecisionRule { lower?: string | null; upper?: string | null; uncertaintyRequired?: boolean }
export interface Reading { value: string; qualifier?: '>' | '<' | null; uncertainty?: string | null }

const num = (v: string | null | undefined): Decimal | null => {
  if (v === null || v === undefined || String(v).trim() === '') return null;
  try { const d = new Decimal(String(v).trim()); return d.isFinite() ? d : null; } catch { return null; }
};

export function decide(rule: DecisionRule, r: Reading): { decision: Decision; issue: DecisionIssue | null; version: number } {
  const out = (decision: Decision, issue: DecisionIssue | null = null) => ({ decision, issue, version: DECISION_RULE_VERSION });
  const hasL = !(rule.lower === null || rule.lower === undefined || String(rule.lower).trim() === '');
  const hasH = !(rule.upper === null || rule.upper === undefined || String(rule.upper).trim() === '');
  if (!hasL && !hasH) return out('not-evaluated', 'no-limit');
  const L = hasL ? num(rule.lower) : null; const H = hasH ? num(rule.upper) : null;
  if ((hasL && !L) || (hasH && !H)) return out('not-evaluated', 'limits');
  if (L && H && L.gt(H)) return out('not-evaluated', 'limits');
  const x = num(r.value);
  if (!x) return out('not-evaluated', 'number');
  const given = !(r.uncertainty === null || r.uncertainty === undefined || String(r.uncertainty).trim() === '');
  const U = given ? num(r.uncertainty) : new Decimal(0);
  if (given && (!U || U.isNegative())) return out('not-evaluated', 'uncertainty');
  if (!given && rule.uncertaintyRequired) return out('not-evaluated', 'uncertainty');
  const u = U!;
  const q = r.qualifier ?? null;
  const verdicts: Decision[] = [];
  if (L) {
    /* '<' x: the true value is at most x, so it can fail the lower limit but never prove it met; '>' x the reverse */
    if (q !== '>' && x.plus(u).lt(L)) verdicts.push('fail');
    else if (q !== '<' && x.minus(u).gte(L)) verdicts.push('pass');
    else verdicts.push('indeterminate');
  }
  if (H) {
    /* '>' x: the true value is at least x, so it can exceed the upper limit but never prove it met; '<' x the reverse */
    if (q !== '<' && x.minus(u).gt(H)) verdicts.push('fail');
    else if (q !== '>' && x.plus(u).lte(H)) verdicts.push('pass');
    else verdicts.push('indeterminate');
  }
  if (verdicts.includes('fail')) return out('fail');
  if (verdicts.every((v) => v === 'pass')) return out('pass');
  return out('indeterminate');
}

/* a symmetric tolerance on a signed error e (indication − reference): the same rule with limits −T and +T */
export function decideError(error: string, tolerance: string, uncertainty?: string | null, uncertaintyRequired = false) {
  const T = num(tolerance);
  if (!T || T.isNegative()) return { decision: 'not-evaluated' as Decision, issue: 'limits' as DecisionIssue, version: DECISION_RULE_VERSION };
  return decide({ lower: T.neg().toString(), upper: T.toString(), uncertaintyRequired }, { value: error, uncertainty });
}
