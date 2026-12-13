/* The three-way comparison of a certificate line, step F-11b (ADR-093; PROGRESS-TO-PAYMENT.md §2.2, §7.5): the contract's
   quantity (the ceiling), the site's quantity (B, what the line's rule bills from approved days and quality acceptance) and
   the counterparty's claim (C). The proposal is the least of them; the difference between the claim and the site is
   explained part by part, in the order of the parts (installed → welded → tested → accepted), never left as one number.
   Certifying more than the site needs a reason (and, as every certificate, someone other than its preparer approves it).
   Pure rules, no I/O. */
import Decimal from 'decimal.js';

export interface ClaimInput {
  contract: string;
  site: string;
  claimed: string;
  /* the places DONE per part, in the parts' order (accepted or not), and the places done but waiting for acceptance */
  parts?: readonly { code: string; places: number }[];
  waitingAcceptance?: number;
}
export type ClaimReason = { kind: 'part-missing'; part: string; count: number } | { kind: 'waiting-acceptance'; count: number } | { kind: 'over-contract'; count: string };
export interface ClaimResult { proposed: string; gap: string; reasons: ClaimReason[] }

export function compareClaim(i: ClaimInput): ClaimResult {
  const D = (x: string) => new Decimal(x || 0);
  const proposed = Decimal.min(D(i.claimed), D(i.site), D(i.contract));
  const gap = D(i.claimed).minus(proposed);
  const reasons: ClaimReason[] = [];
  if (D(i.claimed).gt(i.contract)) reasons.push({ kind: 'over-contract', count: D(i.claimed).minus(i.contract).toString() });
  if (gap.gt(0) && i.parts?.length) {
    /* each part's places short of the one before it (e.g. 120 installed, 100 welded: 20 not welded) */
    const claimedUnits = Math.min(Number(i.claimed), Number(i.contract));
    let prev = claimedUnits;
    for (const p of i.parts) {
      const short = Math.max(0, Math.min(prev, claimedUnits) - p.places);
      if (short > 0) reasons.push({ kind: 'part-missing', part: p.code, count: short });
      prev = Math.min(prev, p.places);
    }
    if ((i.waitingAcceptance ?? 0) > 0) reasons.push({ kind: 'waiting-acceptance', count: i.waitingAcceptance! });
  }
  return { proposed: proposed.toString(), gap: gap.toString(), reasons };
}

/** certifying beyond the site's quantity needs its reason */
export function certifyIssue(certified: string, site: string | null, reason: string | null | undefined): 'over-site' | null {
  if (site === null) return null;
  return new Decimal(certified || 0).gt(site) && !reason?.trim() ? 'over-site' : null;
}
