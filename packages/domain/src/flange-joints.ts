/* AUD-RD #26 (docs/research/rnd/WORK-FRONTS-WF4.md §13): the evidence of a bolted flange joint's assembly. The joint keeps
   its identity across openings; each assembly is a cycle (temporary for the test, or final) under an approved bolting
   procedure revision whose quantity kind (torque, tension, elongation), unit, target and limits are the project's, with
   their source: the code holds no value and proposes no setting. Readings are kept per bolt position and pass; a
   correction is a new reading that supersedes, never an edit. A reading of another quantity kind is never compared.
   The verdict is about coverage and limits only: a torque record does not prove preload or tightness, and the release
   stays with a second person. Pure rules, no I/O. */

export const BOLT_QUANTITIES = ['torque', 'tension', 'elongation'] as const;
export type BoltQuantity = (typeof BOLT_QUANTITIES)[number];
export interface BoltRule { quantity: BoltQuantity; target: number; low: number; high: number }
export interface BoltReading { id: string; position: string; pass: number; quantity: BoltQuantity; value: number; correctionOf?: string | null }
export interface BoltEvidence {
  /* the positions read on the final pass, of all positions, in percent (2 decimals) */
  coverage: number;
  within: string[]; outside: string[]; missing: string[];
  /* per position on the final pass: the reading that counts and its signed deviation from the target */
  rows: { position: string; value: number | null; deviation: number | null; state: 'within' | 'outside' | 'missing' }[];
  /* readings of another quantity kind, or of a position the joint does not have (shown, not counted) */
  foreign: string[];
  complete: boolean;
}

const r2 = (x: number) => Math.round(x * 100) / 100;

/* the signed deviation from the target: a percentage of a positive target, the plain difference for a zero target */
export function boltDeviation(value: number, target: number): number {
  return target > 0 ? r2(100 * (value - target) / target) : r2(value - target);
}

/* the positions of a joint: 1..n, stable physical indices from the joint's orientation mark */
export const boltPositions = (n: number): string[] => Array.from({ length: Math.max(0, Math.floor(n)) }, (_, i) => String(i + 1));

export function boltEvidence(positions: readonly string[], readings: readonly BoltReading[], rule: BoltRule, finalPass: number): BoltEvidence {
  const known = new Set(positions);
  const superseded = new Set(readings.map((r) => r.correctionOf).filter((x): x is string => !!x));
  const foreign: string[] = [];
  const counts = new Map<string, BoltReading>();
  for (const r of readings) {
    if (r.quantity !== rule.quantity || !known.has(r.position)) { foreign.push(r.id); continue; }
    if (r.pass !== finalPass || superseded.has(r.id)) continue;
    counts.set(r.position, r); /* the later reading of a position in the list wins */
  }
  const rows = positions.map((p) => {
    const r = counts.get(p);
    if (!r) return { position: p, value: null, deviation: null, state: 'missing' as const };
    const ok = r.value >= rule.low && r.value <= rule.high;
    return { position: p, value: r.value, deviation: boltDeviation(r.value, rule.target), state: ok ? 'within' as const : 'outside' as const };
  });
  const by = (s: string) => rows.filter((x) => x.state === s).map((x) => x.position);
  const within = by('within'); const outside = by('outside'); const missing = by('missing');
  return { coverage: positions.length ? r2(100 * (positions.length - missing.length) / positions.length) : 0, within, outside, missing, rows, foreign, complete: positions.length > 0 && within.length === positions.length };
}

/* a test pack is released for service only when each of its joints is in its final configuration with that cycle
   accepted: the joints still temporary, or open, or not accepted, named */
export interface PackJoint { ref: string; config: 'temporary' | 'final' | null; accepted: boolean }
export function jointsOpen(joints: readonly PackJoint[]): string[] {
  return joints.filter((j) => j.config !== 'final' || !j.accepted).map((j) => j.ref);
}
