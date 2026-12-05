/* Vendor documents (VDRL) and incoming transmittals, E-2a (ADR-089; docs/modules/ENGINEERING_DESIGN.md section 9).
   Pure rules: what an incoming line needs before it is accepted, where an accepted line goes, the code that decides a
   vendor document, the vendor's resubmission due date and the lateness of a package. Practice benchmarked in
   docs/modules/engineering-research (InEight vendor data: holding area before the register, return with a code and a
   resubmission due date; EXPRO: vendor revisions as the vendor gives them, critical documents). */
import { codeOf, dueDate, type ClientCode, type CodeDef, type IssuePurpose } from './engineering';
import type { WorkCalendar } from './calendar';

/* who sent an incoming transmittal; a consultant acts for the client */
export type SenderKind = 'vendor' | 'subcontractor' | 'client' | 'consultant';
export const SENDER_KINDS: readonly SenderKind[] = ['vendor', 'subcontractor', 'client', 'consultant'];
export const originatorOf = (k: SenderKind): 'vendor' | 'subcontractor' | 'client' => (k === 'consultant' ? 'client' : k);

/* ---------------------------------------------------------------- intake (the holding area) */
export type IntakeIssue = 'format' | 'duplicate' | 'no-file' | 'number' | 'title' | 'twice';
/* a revision as the sender gives it: letters or digits, up to three (A, 2, 00A, 001; EXPRO vendors start at 001) */
export const isIncomingCode = (c: string) => /^[A-Z0-9]{1,3}$/.test(c);
/* An incoming line is accepted into the register only with a revision code in the project's form, not already used in the
   document, with its file; a document not in the register needs its number and title. The same document and code may
   not come twice on one transmittal. */
export function intakeIssues(l: { code: string; files: number; knownDocument: boolean; number?: string | null; title?: string | null; usedCodes: readonly string[] }, others: readonly { key: string; code: string }[] = [], key = ''): IntakeIssue[] {
  const out: IntakeIssue[] = [];
  const code = l.code.trim().toUpperCase();
  if (!isIncomingCode(code)) out.push('format');
  else if (l.usedCodes.includes(code)) out.push('duplicate');
  if (!l.files) out.push('no-file');
  if (!l.knownDocument) {
    if (!l.number?.trim()) out.push('number');
    if (!l.title?.trim()) out.push('title');
  }
  if (others.some((o) => o.key === key && o.code === code)) out.push('twice');
  return out;
}

/* Where an accepted line goes: a vendor's or subcontractor's document sent for review, approval or construction goes to
   our review; the client's or consultant's documents, and anything sent for information, are received as they are. */
export function afterIntake(sender: SenderKind, purpose: IssuePurpose): 'review' | 'received' {
  if (purpose === 'IFI') return 'received';
  return sender === 'vendor' || sender === 'subcontractor' ? 'review' : 'received';
}

/* ---------------------------------------------------------------- our answer to the vendor */
/* The code that decides a vendor document: the client's when the client answered it, else ours to the vendor. */
export const decisiveCode = (clientCode: ClientCode | null, ourCode: ClientCode | null): ClientCode | null => clientCode ?? ourCode;

/* the vendor's resubmission is due only when our code asks for a new revision */
export function resubmitDue(code: ClientCode, codes: readonly CodeDef[], returnedOn: string, days: number | null, cal: WorkCalendar | null): string | null {
  if (!codeOf(codes, code)?.resubmit || days === null || days <= 0) return null;
  return dueDate(returnedOn, days, cal);
}

/* ---------------------------------------------------------------- lateness of a package */
export interface VdrlLine {
  plannedOn: string | null; firstReceivedOn: string | null; cancelled: boolean;
  holding: boolean; inReview: boolean; resubmitDueOn: string | null; resubmitted: boolean;
}
/* days a document is late: received after its expected date, or still missing after it */
export function lateDays(l: Pick<VdrlLine, 'plannedOn' | 'firstReceivedOn' | 'cancelled'>, today: string): number {
  if (l.cancelled || !l.plannedOn) return 0;
  const end = l.firstReceivedOn ?? today;
  const d = Math.round((Date.parse(`${end}T00:00:00Z`) - Date.parse(`${l.plannedOn}T00:00:00Z`)) / 86_400_000);
  return d > 0 ? d : 0;
}
export interface PackageStatus { required: number; received: number; missingLate: number; receivedLate: number; holding: number; inReview: number; resubmitOverdue: number }
export function packageStatus(lines: readonly VdrlLine[], today: string): PackageStatus {
  const live = lines.filter((l) => !l.cancelled);
  return {
    required: live.length,
    received: live.filter((l) => l.firstReceivedOn).length,
    missingLate: live.filter((l) => !l.firstReceivedOn && lateDays(l, today) > 0).length,
    receivedLate: live.filter((l) => l.firstReceivedOn && lateDays(l, today) > 0).length,
    holding: live.filter((l) => l.holding).length,
    inReview: live.filter((l) => l.inReview).length,
    resubmitOverdue: live.filter((l) => !l.resubmitted && !!l.resubmitDueOn && l.resubmitDueOn < today).length,
  };
}
