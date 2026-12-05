/* Engineering and document control (ADR-089, docs/modules/ENGINEERING_DESIGN.md): the rules of controlled documents, their
   revisions, internal review, transmittals and the client's answer. Pure: the server stores and checks rights.

   A document (drawing, specification, calculation…) has revisions. A revision is written, reviewed inside the company
   (the shared approval engine decides), then issued with a purpose (for information, review, approval, construction,
   as built) on a transmittal. The client answers each document of a transmittal with a code. Only the latest issued
   revision is current; an earlier one is superseded the moment a later one is issued, and a superseded drawing is
   never shown as the reference of site or quality work. */

export type DocType = 'drawing' | 'specification' | 'calculation' | 'datasheet' | 'report' | 'vendor-document' | 'method-statement' | 'procedure' | 'list' | 'model' | 'other';
export const DOC_TYPES: readonly DocType[] = ['drawing', 'specification', 'calculation', 'datasheet', 'report', 'vendor-document', 'method-statement', 'procedure', 'list', 'model', 'other'];
/* the disciplines the legacy register used (DR_DISC), as the default list a company may extend */
export const DEFAULT_DISCIPLINES = ['GN', 'CV', 'ST', 'AR', 'ME', 'EL', 'IC', 'HS', 'QC', 'CM'] as const;
/* the purpose a revision is issued for (ISO 19650 suitability codes play the same role; these are the industry's names) */
export type IssuePurpose = 'IFI' | 'IFR' | 'IFA' | 'IFC' | 'ABD';
export const ISSUE_PURPOSES: readonly IssuePurpose[] = ['IFI', 'IFR', 'IFA', 'IFC', 'ABD'];
export type RevisionState = 'draft' | 'in-review' | 'approved' | 'issued' | 'superseded' | 'cancelled';
/* The client's answer to a document on a transmittal. ONE vocabulary (the legacy had three: 1-4 on forms, A-D on
   comments, others for vendor documents, and its "4" meant both rejected and for information): 1 approved, 2 approved
   with comments, 3 revise and resubmit, 4 rejected, I noted (for information, no approval asked). */
export type ClientCode = '1' | '2' | '3' | '4' | 'I';
export const CLIENT_CODES: readonly ClientCode[] = ['1', '2', '3', '4', 'I'];

/* ---------------------------------------------------------------- revision codes */
/* The project chooses its revision format (the legacy's settings): 'alpha-then-numeric' (A, B, C… before the first issue
   for construction, then 0, 1, 2…; the default), 'n' (0, 1, 2…), 'n2' (00, 01, 02…) or 'a' (A… Z, AA…). A code is 1 to 3
   characters, letters or digits. */
export type RevFormat = 'alpha-then-numeric' | 'n' | 'n2' | 'a';
export const isRevCode = (c: string) => /^(?:[A-Z]{1,2}|\d{1,3})$/.test(c);
function nextLetters(c: string): string {
  if (c === 'Z') return 'AA';
  if (c.length === 2) return c[1] === 'Z' ? `${String.fromCharCode(c.charCodeAt(0) + 1)}A` : `${c[0]}${String.fromCharCode(c.charCodeAt(1) + 1)}`;
  return String.fromCharCode(c.charCodeAt(0) + 1);
}
/* the code a new revision gets (cancelled revisions keep their code: it is never reused) */
export function nextRevCode(previous: readonly { code: string; purpose: IssuePurpose | null; state: RevisionState }[], format: RevFormat = 'alpha-then-numeric'): string {
  const last = previous.at(-1)?.code ?? null;
  if (format === 'n') return last === null ? '0' : String(Number(last) + 1);
  if (format === 'n2') return last === null ? '00' : String(Number(last) + 1).padStart(2, '0');
  if (format === 'a') return last === null ? 'A' : nextLetters(last);
  const issued = previous.filter((r) => r.state === 'issued' || r.state === 'superseded');
  const forConstruction = issued.some((r) => r.purpose === 'IFC' || r.purpose === 'ABD');
  if (!last) return 'A';
  if (forConstruction) return /^\d+$/.test(last) ? String(Number(last) + 1) : '0';
  return /^[A-Z]+$/.test(last) ? nextLetters(last) : String(Number(last) + 1);
}
/* a revision code may not be reused in the same document */
export function revCodeIssue(code: string, previous: readonly { code: string }[]): 'format' | 'duplicate' | null {
  if (!isRevCode(code)) return 'format';
  return previous.some((r) => r.code === code) ? 'duplicate' : null;
}

/* ---------------------------------------------------------------- revision lifecycle */
export type RevisionStep = 'submit' | 'approve' | 'return' | 'issue' | 'cancel';
/* draft → in-review (the approval engine) → approved → issued; returned goes back to draft; a draft or one in review may
   be cancelled; issuing is done by a transmittal (or directly, for a document whose purpose needs no transmittal) */
export function revisionTarget(step: RevisionStep, from: RevisionState): RevisionState | null {
  const t: Record<RevisionStep, Partial<Record<RevisionState, RevisionState>>> = {
    submit: { draft: 'in-review' },
    approve: { 'in-review': 'approved' },
    return: { 'in-review': 'draft' },
    issue: { approved: 'issued' },
    cancel: { draft: 'cancelled', 'in-review': 'cancelled', approved: 'cancelled' },
  };
  return t[step][from] ?? null;
}
/* a revision is submitted for review only with its file and with every comment of the previous revision answered */
export function submitIssues(r: { files: number; openCommentsBefore: number }): ('no-file' | 'open-comments')[] {
  return [...(r.files ? [] : ['no-file' as const]), ...(r.openCommentsBefore ? ['open-comments' as const] : [])];
}

/* ---------------------------------------------------------------- current revision and use on site */
export interface RevFacts { id: string; code: string; purpose: IssuePurpose | null; state: RevisionState; issuedOn: string | null; clientCode: ClientCode | null }
/* the current revision: the latest issued one */
export function currentRevision<T extends RevFacts>(revs: readonly T[]): T | null {
  return [...revs].filter((r) => r.state === 'issued').sort((a, b) => (a.issuedOn ?? '').localeCompare(b.issuedOn ?? '')).at(-1) ?? null;
}
/* May site and quality work from this document? Only its current revision, issued for construction (or as built), and,
   where the client's approval is required, approved by the client (code 1 or 2). */
export type UseVerdict = { usable: true; revisionId: string; code: string } | { usable: false; reason: 'not-issued' | 'not-for-construction' | 'awaiting-client' | 'client-rejected' };
export function constructionUse(revs: readonly RevFacts[], clientApprovalRequired: boolean): UseVerdict {
  const cur = currentRevision(revs);
  if (!cur) return { usable: false, reason: 'not-issued' };
  if (cur.purpose !== 'IFC' && cur.purpose !== 'ABD') return { usable: false, reason: 'not-for-construction' };
  if (clientApprovalRequired) {
    if (cur.clientCode === null) return { usable: false, reason: 'awaiting-client' };
    if (cur.clientCode === '3' || cur.clientCode === '4') return { usable: false, reason: 'client-rejected' };
  }
  return { usable: true, revisionId: cur.id, code: cur.code };
}
/* a reference recorded on site or quality work against a revision that is no longer current */
export function referenceStale(referencedRevisionId: string | null, revs: readonly RevFacts[]): boolean {
  if (!referencedRevisionId) return false;
  const cur = currentRevision(revs);
  return !!cur && cur.id !== referencedRevisionId;
}

/* ---------------------------------------------------------------- the review status shown */
/* What a person sees for a revision, derived from the facts, never stored (the legacy's REV_ST, without its copies) */
export type ReviewStatus = 'draft' | 'internal-review' | 'ready' | 'with-client' | 'client-overdue' | 'approved' | 'approved-with-comments' | 'revise-resubmit' | 'rejected' | 'noted' | 'issued' | 'superseded' | 'cancelled';
export function reviewStatus(r: RevFacts & { awaitingClient: boolean; dueOn: string | null }, today: string): ReviewStatus {
  if (r.state === 'draft') return 'draft';
  if (r.state === 'in-review') return 'internal-review';
  if (r.state === 'approved') return 'ready';
  if (r.state === 'cancelled') return 'cancelled';
  if (r.state === 'superseded') return 'superseded';
  if (r.clientCode) return ({ '1': 'approved', '2': 'approved-with-comments', '3': 'revise-resubmit', '4': 'rejected', I: 'noted' } as const)[r.clientCode];
  if (r.awaitingClient) return r.dueOn && r.dueOn < today ? 'client-overdue' : 'with-client';
  return 'issued';
}
/* final approval: code 1, or code 2 where the project counts it as final (the legacy's awcFinal, on by default) */
export const finalApproval = (code: ClientCode | null, approvedWithCommentsIsFinal = true) => code === '1' || (code === '2' && approvedWithCommentsIsFinal);

/* ---------------------------------------------------------------- client answers */
/* what the client's code asks of the next revision */
export function clientCodeEffect(code: ClientCode): 'none' | 'incorporate-comments' | 'resubmit' {
  return code === '1' || code === 'I' ? 'none' : code === '2' ? 'incorporate-comments' : 'resubmit';
}

/* ---------------------------------------------------------------- transmittals */
export type TransmittalState = 'draft' | 'sent' | 'answered' | 'cancelled';
export interface TransmittalLine { documentId: string; revisionId: string; clientCode: ClientCode | null }
/* A transmittal is sent with at least one line, each a different document, each revision approved inside the company; a
   transmittal asking for an answer (review or approval) has a due date. */
export function transmittalIssues(t: { lines: readonly { documentId: string; revisionState: RevisionState }[]; purpose: IssuePurpose; dueOn: string | null; sentOn: string }): ('empty' | 'duplicate-document' | 'not-approved' | 'due-date')[] {
  const out: ('empty' | 'duplicate-document' | 'not-approved' | 'due-date')[] = [];
  if (!t.lines.length) out.push('empty');
  if (new Set(t.lines.map((l) => l.documentId)).size !== t.lines.length) out.push('duplicate-document');
  if (t.lines.some((l) => l.revisionState !== 'approved')) out.push('not-approved');
  if ((t.purpose === 'IFR' || t.purpose === 'IFA') && (!t.dueOn || t.dueOn < t.sentOn)) out.push('due-date');
  return out;
}
/* answered when every line has its code; overdue while some line has none after the due date */
export function transmittalStatus(t: { state: TransmittalState; dueOn: string | null; lines: readonly TransmittalLine[] }, today: string): { answered: number; total: number; overdue: boolean } {
  const answered = t.lines.filter((l) => l.clientCode !== null).length;
  return { answered, total: t.lines.length, overdue: t.state === 'sent' && !!t.dueOn && t.dueOn < today && answered < t.lines.length };
}

/* ---------------------------------------------------------------- the register's progress */
/* Progress of a document from the furthest step it reached, ONE source (the legacy kept a second, from daily reports, that
   disagreed with the review status). Default credits are the legacy's engineering stages (DR_EST): started 10%, internal
   review 30%, issued for review 60%, for approval 80%, approved by the client or issued for construction 100%; issued
   for information alone is not a production step. The register's progress is the weighted mean; no weight counts 1. */
export const DEFAULT_CREDITS: Readonly<Record<'STARTED' | 'IDC' | 'IFR' | 'IFA' | 'APPROVED' | 'IFC', number>> = { STARTED: 0.1, IDC: 0.3, IFR: 0.6, IFA: 0.8, APPROVED: 1, IFC: 1 };
export function documentProgress(revs: readonly RevFacts[], credits = DEFAULT_CREDITS): number {
  let p = 0;
  for (const r of revs) {
    if (r.state === 'draft') p = Math.max(p, credits.STARTED);
    if (r.state === 'in-review' || r.state === 'approved') p = Math.max(p, credits.IDC);
    if (r.state !== 'issued' && r.state !== 'superseded') continue;
    if (r.purpose === 'IFC' || r.purpose === 'ABD') p = Math.max(p, credits.IFC);
    if (r.clientCode === '1' || r.clientCode === '2') p = Math.max(p, credits.APPROVED);
    if (r.purpose === 'IFA') p = Math.max(p, credits.IFA);
    if (r.purpose === 'IFR') p = Math.max(p, credits.IFR);
  }
  return p;
}
export function registerProgress(docs: readonly { weight: number | null; progress: number }[]): number | null {
  if (!docs.length) return null;
  const w = docs.reduce((s, d) => s + (d.weight ?? 1), 0);
  return w > 0 ? docs.reduce((s, d) => s + (d.weight ?? 1) * d.progress, 0) / w : null;
}

/* ---------------------------------------------------------------- comments (the comment resolution sheet) */
export type CommentState = 'open' | 'answered' | 'closed';
/* the author answers (accepted, will be incorporated in the next revision, or not accepted with a reason); the reviewer
   closes it; a closed comment is never reopened, a new one is written */
export type CommentStep = 'answer' | 'close' | 'reopen';
export function commentTarget(step: CommentStep, from: CommentState): CommentState | null {
  return step === 'answer' && (from === 'open' || from === 'answered') ? 'answered' : step === 'close' && from === 'answered' ? 'closed' : step === 'reopen' && from === 'answered' ? 'open' : null;
}

/* ---------------------------------------------------------------- an engineering activity's progress (ADR-089) */
/* The documents linked to one activity of the schedule give it its progress: the weighted mean of their progress (no
   weight counts 1; cancelled documents are left out). It started the day its first document was started; it is
   finished only when every document reached 100%, on the day the last one did. No credit between control points: a
   document's progress only moves at its steps, so the activity's does too. */
export interface LinkedDoc { weight: number | null; progress: number; startedOn: string | null; completedOn: string | null; cancelled?: boolean }
export function activityFromDocuments(docs: readonly LinkedDoc[]): { percent: number; actualStart: string | null; actualFinish: string | null } | null {
  const live = docs.filter((d) => !d.cancelled);
  if (!live.length) return null;
  const p = registerProgress(live.map((d) => ({ weight: d.weight, progress: d.progress }))) ?? 0;
  const starts = live.map((d) => d.startedOn).filter((x): x is string => !!x).sort();
  const done = live.every((d) => d.progress >= 1 && d.completedOn);
  const finish = done ? live.map((d) => d.completedOn!).sort().at(-1)! : null;
  return { percent: Math.round(p * 10000) / 100, actualStart: starts[0] ?? null, actualFinish: finish };
}
/* the day a document reached 100%: its issue for construction (or as built), or the client's final approval, whichever
   came first */
export function completedOn(revs: readonly (RevFacts & { clientAnsweredOn?: string | null })[], approvedWithCommentsIsFinal = true): string | null {
  const days = revs.flatMap((r) => [
    ...((r.state === 'issued' || r.state === 'superseded') && (r.purpose === 'IFC' || r.purpose === 'ABD') && r.issuedOn ? [r.issuedOn] : []),
    ...(r.clientCode && finalApproval(r.clientCode, approvedWithCommentsIsFinal) && r.clientAnsweredOn ? [r.clientAnsweredOn] : []),
  ]).sort();
  return days[0] ?? null;
}
