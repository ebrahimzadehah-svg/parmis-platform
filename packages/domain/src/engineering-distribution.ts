/* The distribution of issued documents, E-2f (ADR-089; docs/modules/ENGINEERING_DESIGN.md section 14). Pure rules.
   A project keeps a distribution matrix: which documents (by discipline and type), issued for which purpose, go to whom
   (a colleague in PAX or a party outside it), for action or for information, how many paper copies and whether
   electronic. When a revision is issued, each matching recipient gets a controlled copy and acknowledges it; when a later
   revision is issued, every copy of the earlier one is marked superseded and its holder told, so nobody builds from an old
   drawing. Practice: the distribution matrix of EPC document control procedures (owner manuals such as EXPRO's), and the
   controlled copy register of ISO 9001 clause 7.5.3 (distribution, access, retrieval, control of changes, obsolete
   documents kept from unintended use). */
import { ISSUE_PURPOSES, type IssuePurpose } from './engineering';

export type DistRole = 'action' | 'information';
export type DistMedium = 'electronic' | 'paper' | 'both';
export interface DistRecipient { userId: string | null; name: string | null }
export interface DistRule extends DistRecipient {
  /* null: any discipline or type; an empty purpose list: every purpose */
  discipline: string | null; docType: string | null; purposes: readonly IssuePurpose[];
  role: DistRole; medium: DistMedium; copies: number | null;
}

/* a rule names exactly one recipient (a colleague or an outside party), known purposes, and paper copies when paper goes */
export type DistRuleIssue = 'recipient' | 'purposes' | 'copies';
export function distRuleIssues(r: DistRule): DistRuleIssue[] {
  const out: DistRuleIssue[] = [];
  const user = !!r.userId; const name = !!r.name?.trim();
  if (user === name) out.push('recipient');
  if (r.purposes.some((p) => !ISSUE_PURPOSES.includes(p)) || new Set(r.purposes).size !== r.purposes.length) out.push('purposes');
  const paper = r.medium === 'paper' || r.medium === 'both';
  if (paper ? !(Number.isInteger(r.copies) && r.copies! >= 1 && r.copies! <= 50) : r.copies !== null) out.push('copies');
  return out;
}

/* the same recipient however the rule wrote them: a colleague by id, an outside party by name (case and spacing aside) */
export const recipientKey = (r: DistRecipient) => (r.userId ? `u:${r.userId}` : `n:${(r.name ?? '').trim().replace(/\s+/g, ' ').toLowerCase()}`);

export interface DistCopy extends DistRecipient { role: DistRole; medium: DistMedium; copies: number | null }
/* Who receives a document issued for a purpose: every matching rule, one copy per recipient. Where rules overlap the
   recipient gets the most: action over information, paper and electronic together, the larger number of copies. */
export function recipientsFor(doc: { discipline: string; docType: string }, purpose: IssuePurpose, rules: readonly DistRule[]): DistCopy[] {
  const by = new Map<string, DistCopy>();
  for (const r of rules) {
    if (r.discipline !== null && r.discipline !== doc.discipline) continue;
    if (r.docType !== null && r.docType !== doc.docType) continue;
    if (r.purposes.length && !r.purposes.includes(purpose)) continue;
    const k = recipientKey(r);
    const was = by.get(k);
    if (!was) { by.set(k, { userId: r.userId, name: r.userId ? null : r.name!.trim(), role: r.role, medium: r.medium, copies: r.copies }); continue; }
    const paper = was.medium !== 'electronic' || r.medium !== 'electronic';
    const electronic = was.medium !== 'paper' || r.medium !== 'paper';
    by.set(k, { ...was, role: was.role === 'action' || r.role === 'action' ? 'action' : 'information',
      medium: paper && electronic ? 'both' : paper ? 'paper' : 'electronic', copies: Math.max(was.copies ?? 0, r.copies ?? 0) || null });
  }
  return [...by.values()].sort((a, b) => (a.role === b.role ? recipientKey(a).localeCompare(recipientKey(b)) : a.role === 'action' ? -1 : 1));
}

/* a controlled copy: waiting for its receipt, acknowledged, or superseded by a later revision (whatever its receipt) */
export type CopyState = 'awaiting' | 'acknowledged' | 'superseded';
export const copyState = (c: { ackOn: string | null; supersededOn: string | null }): CopyState => (c.supersededOn ? 'superseded' : c.ackOn ? 'acknowledged' : 'awaiting');

/* a receipt is dated on or after the copy was sent, and never in the future */
export function ackIssues(c: { sentOn: string; ackOn: string | null; supersededOn: string | null }, on: string, today: string): ('acknowledged' | 'superseded' | 'date')[] {
  const out: ('acknowledged' | 'superseded' | 'date')[] = [];
  if (c.ackOn) out.push('acknowledged');
  if (c.supersededOn) out.push('superseded');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(on) || on < c.sentOn || on > today) out.push('date');
  return out;
}
