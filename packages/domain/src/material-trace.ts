/* AUD-RD #20 (MAT-1, docs/research/rnd/WORK-FRONTS-WF4.md §16): material traceability. A heat is the maker's own heat
   number together with the maker (never assumed unique on its own, never guessed from a grade); a piece without a known
   maker is quarantined. Certificates and heats are many-to-many. A piece's quality state (pending, released, hold,
   rejected) is kept apart from its physical state (in stock, empty, cut). A cut keeps every millimetre: the parent's
   length is exactly the children, the remnant, the kerf and the scrap, in whole millimetres, no silent tolerance. */

export type QualityState = 'pending' | 'released' | 'hold' | 'rejected';
export const QUALITY_STATES: readonly QualityState[] = ['pending', 'released', 'hold', 'rejected'];

/* a length kept in an item's unit as whole millimetres; null when the unit is not a length or the value is not whole mm */
const MM: Record<string, number> = { mm: 1, cm: 10, m: 1000 };
export function toMm(qty: number, unit: string): number | null {
  const f = MM[unit.trim().toLowerCase()];
  if (!f || !Number.isFinite(qty)) return null;
  const v = qty * f;
  const r = Math.round(v);
  return Math.abs(v - r) < 1e-6 ? r : null;
}
export const fromMm = (mm: number, unit: string): number => mm / (MM[unit.trim().toLowerCase()] ?? NaN);

export interface CutPlan { children: readonly number[]; remnant?: number | null; kerf?: number | null; scrap?: number | null }
export interface CutBalance { ok: boolean; issues: string[]; total: number; diff: number }
/* the ledger of a cut in whole mm: 12000 = 4500 + 3500 + 3990 (remnant) + 10 (kerf); 12001 is refused, never rounded */
export function cutLedger(parentMm: number, p: CutPlan): CutBalance {
  const issues: string[] = [];
  const whole = (v: number) => Number.isInteger(v);
  if (!whole(parentMm) || parentMm <= 0) issues.push('parent-length');
  if (!p.children.length) issues.push('no-children');
  p.children.forEach((c, i) => { if (!whole(c) || c <= 0) issues.push(`child-length:${i}`); });
  const rem = p.remnant ?? 0, kerf = p.kerf ?? 0, scrap = p.scrap ?? 0;
  if (!whole(rem) || rem < 0) issues.push('remnant-length');
  if (!whole(kerf) || kerf < 0) issues.push('kerf-length');
  if (!whole(scrap) || scrap < 0) issues.push('scrap-length');
  const total = p.children.reduce((t, c) => t + c, 0) + rem + kerf + scrap;
  const diff = total - parentMm;
  if (!issues.length && diff !== 0) issues.push(`ledger:${diff > 0 ? '+' : ''}${diff}`);
  return { ok: !issues.length, issues, total, diff };
}

/* a heat's identity: the maker and its heat number, compared without case or extra spaces; no maker, no identity */
const norm = (s: string | null | undefined) => (s ?? '').normalize('NFKC').trim().replace(/\s+/g, ' ').toUpperCase();
export function heatKey(maker: string | null | undefined, heat: string | null | undefined): { key: string | null; maker: string | null; heat: string | null; quarantine: boolean } {
  const m = norm(maker), h = norm(heat);
  if (!h) return { key: null, maker: m || null, heat: null, quarantine: true };
  return { key: `${m || '?'}|${h}`, maker: m || null, heat: h, quarantine: !m };
}

/* what stops a piece's release: an unknown heat or maker, no certificate of its heat still in force, an unverified mark */
export interface ReleaseFacts { heatKnown: boolean; makerKnown: boolean; activeCertificates: number; markVerified?: boolean | null; state: QualityState }
export function releaseBlockers(f: ReleaseFacts): string[] {
  const out: string[] = [];
  if (f.state === 'rejected') out.push('rejected');
  if (!f.heatKnown) out.push('heat-unknown');
  else if (!f.makerKnown) out.push('maker-unknown');
  if (f.heatKnown && f.activeCertificates <= 0) out.push('certificate-missing');
  if (f.markVerified === false) out.push('mark-unverified');
  return out;
}

/* the quality moves a person may make (rejected is final; a revoked certificate puts released pieces on hold itself) */
export function qualityMove(from: QualityState, to: QualityState): boolean {
  if (from === to || from === 'rejected') return false;
  return to === 'released' || to === 'hold' || to === 'rejected';
}

/* a child of a cut: the parent's heat and certificates go with it; its quality is the parent's, unless its mark was not
   transferred and verified, then it waits on hold (a lost mark is never put back from a guess) */
export function childQuality(parent: QualityState, markVerified: boolean): QualityState {
  if (parent === 'rejected') return 'rejected';
  if (!markVerified) return 'hold';
  return parent;
}

/* traceability coverage of installed joints: each end a piece that is released, of a known heat, with a certificate in
   force; covered / applicable (18 of 20 = 90 %); none applicable gives no figure */
export interface EndTrace { quality: QualityState; heatKnown: boolean; makerKnown: boolean; certified: boolean }
export interface JointTrace { id: string; ends: readonly (EndTrace | null)[] }
export type TraceGap = 'end-missing' | 'end-unreleased' | 'end-heat' | 'end-uncertified';
export function endGap(e: EndTrace | null): TraceGap | null {
  if (!e) return 'end-missing';
  if (!e.heatKnown || !e.makerKnown) return 'end-heat';
  if (!e.certified) return 'end-uncertified';
  if (e.quality !== 'released') return 'end-unreleased';
  return null;
}
export function traceCoverage(joints: readonly JointTrace[]): { applicable: number; covered: number; percent: number | null; gaps: { id: string; gaps: TraceGap[] }[] } {
  const gaps: { id: string; gaps: TraceGap[] }[] = [];
  let covered = 0;
  for (const j of joints) {
    const g = [...new Set((j.ends.length ? j.ends : [null]).map(endGap).filter((x): x is TraceGap => !!x))];
    if (g.length) gaps.push({ id: j.id, gaps: g }); else covered++;
  }
  const applicable = joints.length;
  return { applicable, covered, percent: applicable ? Math.round((covered / applicable) * 10000) / 100 : null, gaps };
}

/* the theoretical mass of a steel tube, for estimating only (never the weighed mass or the invoice quantity):
   area = pi/4 (D² - (D - 2t)²) mm², kg = area x length mm x density kg/m³ / 1e9; 114.3 x 6 x 12000 at 7850 = about 192.3 */
export function tubeMassKg(d: number, t: number, lengthMm: number, density: number): number | null {
  if (!(d > 0 && t > 0 && d > 2 * t && lengthMm > 0 && density > 0)) return null;
  const area = (Math.PI / 4) * (d * d - (d - 2 * t) * (d - 2 * t));
  return Math.round(((area * lengthMm * density) / 1e9) * 10) / 10;
}
