import { isWorkday } from './calendar';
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
/* ---------------------------------------------------------------- the client's codes (research 1405/09/15) */
/* The client's answer to a document is a code of the PROJECT's code set: owners use different sets, and the same sign
   means different things (Code 4 is "rejected" in most practice but "review not required" in the Saudi EXPRO manual;
   the legacy itself had three vocabularies). So a code never acts by its sign: each carries what it means, and every
   rule reads those meanings. One set per project, chosen from presets or written by the project. */
export type ClientCode = string;
export type CodeKind = 'approved' | 'approved-with-comments' | 'revise-resubmit' | 'rejected' | 'noted' | 'not-required';
export interface CodeDef {
  code: string; label: { fa: string; en: string; fr: string }; kind: CodeKind;
  /* may the work this document governs go ahead */
  proceed: boolean;
  /* must a new revision be sent back */
  resubmit: boolean;
  /* does it count as the client's approval (progress, usable for construction, completion) */
  approval: boolean;
}
const L = (fa: string, en: string, fr: string) => ({ fa, en, fr });
export const CODE_PRESETS: Readonly<Record<'pax' | 'abcde' | 'expro-internal' | 'ir-epc' | 'fr-visa', readonly CodeDef[]>> = {
  /* PAX's own: 1 approved, 2 approved with comments, 3 revise and resubmit, 4 rejected, I noted */
  pax: [
    { code: '1', label: L('تأیید', 'Approved', 'Approuvé'), kind: 'approved', proceed: true, resubmit: false, approval: true },
    { code: '2', label: L('تأیید با نظر', 'Approved with comments', 'Approuvé avec observations'), kind: 'approved-with-comments', proceed: true, resubmit: false, approval: true },
    { code: '3', label: L('اصلاح و ارسال دوباره', 'Revise and resubmit', 'À reprendre et resoumettre'), kind: 'revise-resubmit', proceed: false, resubmit: true, approval: false },
    { code: '4', label: L('رد', 'Rejected', 'Refusé'), kind: 'rejected', proceed: false, resubmit: true, approval: false },
    { code: 'I', label: L('دیده شد', 'Noted', 'Pris note'), kind: 'noted', proceed: true, resubmit: false, approval: false },
  ],
  /* A to E, as the formal review of the Saudi EXPRO project manual (owners' practice) */
  abcde: [
    { code: 'A', label: L('بررسی شد، ادامه دهید', 'Reviewed, proceed', 'Revu, poursuivre'), kind: 'approved', proceed: true, resubmit: false, approval: true },
    { code: 'B', label: L('با نظر؛ اصلاح و ارسال، ادامه دهید', 'Comments: revise and resubmit, proceed', 'Observations : reprendre, poursuivre'), kind: 'approved-with-comments', proceed: true, resubmit: true, approval: false },
    { code: 'C', label: L('اعتراض؛ ادامه ندهید', 'Objection: do not proceed', 'Objection : ne pas poursuivre'), kind: 'revise-resubmit', proceed: false, resubmit: true, approval: false },
    { code: 'D', label: L('رد؛ ادامه ندهید', 'Rejected: do not proceed', 'Refusé : ne pas poursuivre'), kind: 'rejected', proceed: false, resubmit: true, approval: false },
    { code: 'E', label: L('بررسی لازم نیست', 'Review not required', 'Revue non requise'), kind: 'not-required', proceed: true, resubmit: false, approval: true },
  ],
  /* 1 to 4 where Code 4 is "review not required" (EXPRO internal review) */
  'expro-internal': [
    { code: '1', label: L('کار ادامه یابد', 'Work may proceed', 'Les travaux peuvent commencer'), kind: 'approved', proceed: true, resubmit: false, approval: true },
    { code: '2', label: L('ادامه با اعمال نظرها', 'Proceed, incorporate comments', 'Poursuivre en intégrant les observations'), kind: 'approved-with-comments', proceed: true, resubmit: true, approval: false },
    { code: '3', label: L('ادامه ندهید؛ ارسال دوباره', 'May not proceed, resubmit', 'Ne pas poursuivre, resoumettre'), kind: 'revise-resubmit', proceed: false, resubmit: true, approval: false },
    { code: '4', label: L('بررسی لازم نیست', 'Review not required', 'Revue non requise'), kind: 'not-required', proceed: true, resubmit: false, approval: true },
  ],
  /* Iranian EPC practice (AP, AN, CM, RJ, NC; from practitioners: projects vary, edit as the contract says) */
  'ir-epc': [
    { code: 'AP', label: L('تأیید', 'Approved', 'Approuvé'), kind: 'approved', proceed: true, resubmit: false, approval: true },
    { code: 'AN', label: L('تأیید با یادداشت', 'Approved as noted', 'Approuvé avec annotations'), kind: 'approved-with-comments', proceed: true, resubmit: false, approval: true },
    { code: 'CM', label: L('دارای نظر؛ اصلاح و ارسال', 'Commented: revise and resubmit', 'Commenté : reprendre'), kind: 'revise-resubmit', proceed: false, resubmit: true, approval: false },
    { code: 'RJ', label: L('رد', 'Rejected', 'Refusé'), kind: 'rejected', proceed: false, resubmit: true, approval: false },
    { code: 'NC', label: L('بدون نظر (برای اطلاع)', 'No comment (information)', 'Sans observation (information)'), kind: 'noted', proceed: true, resubmit: false, approval: false },
  ],
  /* French practice of the visa of execution documents (professional usage, not the CCAG text) */
  'fr-visa': [
    { code: 'VSO', label: L('ویزا بدون نظر', 'Visa without observation', 'Visa sans observation'), kind: 'approved', proceed: true, resubmit: false, approval: true },
    { code: 'VAO', label: L('ویزا با نظر', 'Visa with observations', 'Visa avec observations'), kind: 'approved-with-comments', proceed: true, resubmit: false, approval: true },
    { code: 'REF', label: L('رد', 'Refused', 'Refusé'), kind: 'rejected', proceed: false, resubmit: true, approval: false },
  ],
};
export const DEFAULT_CODES = CODE_PRESETS.pax;
export const codeOf = (codes: readonly CodeDef[], code: ClientCode | null | undefined): CodeDef | null => (code ? codes.find((c) => c.code === code) ?? null : null);
/* A code set is sound when its codes are 1 to 4 letters or digits, all different, labelled, with one approval, one
   resubmission and nothing that both stops the work and counts as approval. */
export function codeSetIssues(codes: readonly CodeDef[]): ('empty' | 'code' | 'duplicate' | 'label' | 'no-approval' | 'no-resubmit' | 'contradiction')[] {
  const out = new Set<'empty' | 'code' | 'duplicate' | 'label' | 'no-approval' | 'no-resubmit' | 'contradiction'>();
  if (!codes.length) return ['empty'];
  for (const c of codes) {
    if (!/^[A-Z0-9]{1,4}$/.test(c.code)) out.add('code');
    if (!c.label.fa.trim() && !c.label.en.trim() && !c.label.fr.trim()) out.add('label');
    if (c.approval && !c.proceed) out.add('contradiction');
  }
  if (new Set(codes.map((c) => c.code)).size !== codes.length) out.add('duplicate');
  if (!codes.some((c) => c.approval)) out.add('no-approval');
  if (!codes.some((c) => c.resubmit)) out.add('no-resubmit');
  return [...out];
}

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
   where the client's approval is required, answered with a code that lets the work proceed. */
export type UseVerdict = { usable: true; revisionId: string; code: string } | { usable: false; reason: 'not-issued' | 'not-for-construction' | 'awaiting-client' | 'client-rejected' };
export function constructionUse(revs: readonly RevFacts[], clientApprovalRequired: boolean, codes: readonly CodeDef[] = DEFAULT_CODES): UseVerdict {
  const cur = currentRevision(revs);
  if (!cur) return { usable: false, reason: 'not-issued' };
  if (cur.purpose !== 'IFC' && cur.purpose !== 'ABD') return { usable: false, reason: 'not-for-construction' };
  if (clientApprovalRequired) {
    if (cur.clientCode === null) return { usable: false, reason: 'awaiting-client' };
    if (!codeOf(codes, cur.clientCode)?.proceed) return { usable: false, reason: 'client-rejected' };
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
export function reviewStatus(r: RevFacts & { awaitingClient: boolean; dueOn: string | null }, today: string, codes: readonly CodeDef[] = DEFAULT_CODES): ReviewStatus {
  if (r.state === 'draft') return 'draft';
  if (r.state === 'in-review') return 'internal-review';
  if (r.state === 'approved') return 'ready';
  if (r.state === 'cancelled') return 'cancelled';
  if (r.state === 'superseded') return 'superseded';
  if (r.clientCode) { const k = codeOf(codes, r.clientCode)?.kind ?? 'noted'; return k === 'not-required' ? 'approved' : k; }
  if (r.awaitingClient) return r.dueOn && r.dueOn < today ? 'client-overdue' : 'with-client';
  return 'issued';
}
/* the client's approval: a code that counts as approval in the project's set */
export const finalApproval = (code: ClientCode | null, codes: readonly CodeDef[] = DEFAULT_CODES) => !!codeOf(codes, code)?.approval;

/* ---------------------------------------------------------------- client answers */
/* what the client's code asks of the next revision */
export function clientCodeEffect(code: ClientCode, codes: readonly CodeDef[] = DEFAULT_CODES): 'none' | 'incorporate-comments' | 'resubmit' {
  const c = codeOf(codes, code);
  if (!c) return 'none';
  return c.resubmit ? 'resubmit' : c.kind === 'approved-with-comments' ? 'incorporate-comments' : 'none';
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
/* Progress of a document from its steps, by objective evidence only (PROGRESS_RULES_STANDARD.md section 3; owner's
   delegation to the professional standard, 1405/09/21). ONE source. No credit between steps; the credits are cumulative
   and the project's, by document type, frozen with the baseline.
   - The first credit is the internal check (IDC): a revision sent to review. Opening a draft earns nothing.
   - Approval is never 100% while an issue for construction remains (drawing: APP 85, IFC 100).
   - The client's code acts by what it means in the project's set: approved (or with comments) on an IFA earns APP (on
     an IFR only where the project's option says the contract has no IFA stage); revise and
     resubmit keeps the issue's credit of that revision but voids an IFC; rejected withdraws that revision's issue credit.
     A superseded revision keeps what it earned unless such a code voided it.
   - As built is a separate handover deliverable by default (its own rule: issue 70, approval 100); a project whose
     contract counts it in engineering takes the "as built in engineering" table (IFC 90, ABD 100).
   Presets also keep the earlier PAX table ("pax-2026", for projects whose baseline froze it) and the Saudi EXPRO
   drawing table. Issued for information earns only on the "information only" table. */
export type CreditStage = 'STARTED' | 'IDC' | 'IFR' | 'IFA' | 'APPROVED' | 'IFC' | 'ABD';
export type Credits = Readonly<Record<CreditStage, number>> & { readonly IFI?: number; /* the project's option for contracts with no IFA stage: a code 1 or 2 on an IFR counts as approval */ readonly approvalOnIfr?: boolean };
export const CREDIT_PRESETS = {
  /* drawings (and the default) */
  pax: { STARTED: 0, IDC: 0.2, IFR: 0.5, IFA: 0.7, APPROVED: 0.85, IFC: 1, ABD: 1 },
  /* specifications, datasheets, lists */
  'pax-spec': { STARTED: 0, IDC: 0.3, IFR: 0.6, IFA: 0.75, APPROVED: 0.9, IFC: 1, ABD: 1 },
  /* calculations and reports: no issue for construction */
  'pax-calc': { STARTED: 0, IDC: 0.4, IFR: 0.7, IFA: 0.8, APPROVED: 1, IFC: 1, ABD: 1 },
  /* information only: issued, done */
  'pax-info': { STARTED: 0, IDC: 0.5, IFR: 1, IFA: 1, APPROVED: 1, IFC: 1, ABD: 1, IFI: 1 },
  /* a contract that counts the as-built drawing in engineering */
  'pax-asbuilt': { STARTED: 0, IDC: 0.2, IFR: 0.5, IFA: 0.7, APPROVED: 0.85, IFC: 0.9, ABD: 1 },
  /* the earlier PAX table, kept for projects whose baseline froze it */
  'pax-2026': { STARTED: 0.1, IDC: 0.3, IFR: 0.6, IFA: 0.8, APPROVED: 1, IFC: 1, ABD: 1 },
  'expro-drawing': { STARTED: 0.05, IDC: 0.05, IFR: 0.2, IFA: 0.3, APPROVED: 0.6, IFC: 0.8, ABD: 1 },
} as const satisfies Record<string, Credits>;
export type CreditPreset = keyof typeof CREDIT_PRESETS;
export const DEFAULT_CREDITS: Credits = CREDIT_PRESETS.pax;
/* the credits of one document type: the project's for that type, else the project's default */
export interface CreditTable { default: Credits; byType?: Partial<Record<string, Credits>>; /* contracts with no IFA stage (IFR then IFC): a code 1 or 2 on an IFR counts as approval; frozen with the baseline */ approvalOnIfr?: boolean; /* the standard man-hours of each document type, the weight of a document without budget hours */ typeHours?: Partial<Record<string, number>> }
/* the standard's table: drawings by default, specifications and the like, calculations and reports */
export const DEFAULT_CREDIT_TABLE: CreditTable = {
  default: CREDIT_PRESETS.pax,
  byType: { specification: CREDIT_PRESETS['pax-spec'], datasheet: CREDIT_PRESETS['pax-spec'], list: CREDIT_PRESETS['pax-spec'], 'method-statement': CREDIT_PRESETS['pax-spec'], procedure: CREDIT_PRESETS['pax-spec'],
    calculation: CREDIT_PRESETS['pax-calc'], report: CREDIT_PRESETS['pax-calc'] },
};
export const creditsFor = (t: CreditTable | null | undefined, docType: string): Credits => {
  const c = (t ?? DEFAULT_CREDIT_TABLE).byType?.[docType] ?? (t ?? DEFAULT_CREDIT_TABLE).default;
  return t?.approvalOnIfr ? { ...c, approvalOnIfr: true } : c;
};
/* approval is earned by a code 1 or 2 (as the set means it) on an approval issue (IFA), or on an issue for construction
   or as built; on an IFR it means "comments received, proceed" and keeps IFR, unless the project's option says the
   contract has no IFA stage (AU recheck of PROGRESS_RULES_STANDARD section 3-3) */
const earnsApproval = (r: RevFacts, credits: Credits, codes: readonly CodeDef[]) =>
  finalApproval(r.clientCode, codes) && r.purpose !== 'IFI' && (r.purpose !== 'IFR' || !!credits.approvalOnIfr);
/* credits only grow along the steps and stay between 0 and 1 */
export function creditIssues(c: Credits): ('range' | 'order')[] {
  const v = [c.STARTED, c.IDC, c.IFR, c.IFA, c.IFC, c.ABD];
  const out: ('range' | 'order')[] = [];
  if ([...v, c.APPROVED, ...(c.IFI === undefined ? [] : [c.IFI])].some((x) => !(x >= 0 && x <= 1))) out.push('range');
  if (v.some((x, i) => i > 0 && x < v[i - 1]!) || c.APPROVED < c.IFA) out.push('order');
  return out;
}
/* what a revision's client code does to its credits */
const codeKind = (code: ClientCode | null, codes: readonly CodeDef[]): CodeKind | null => (code ? codes.find((c) => c.code === code)?.kind ?? null : null);
/* the credit one revision earns, by its evidence */
function revisionCredit(r: RevFacts, credits: Credits, codes: readonly CodeDef[]): number {
  if (r.state === 'draft') return credits.STARTED;
  if (r.state === 'in-review' || r.state === 'approved') return credits.IDC;
  if (r.state !== 'issued' && r.state !== 'superseded') return 0;
  const k = codeKind(r.clientCode, codes);
  /* rejected: the issue's credit is withdrawn; the internal check stays */
  if (k === 'rejected') return credits.IDC;
  let p = credits.IDC;
  if (r.purpose === 'IFI') p = Math.max(p, credits.IFI ?? 0);
  if (r.purpose === 'IFR') p = Math.max(p, credits.IFR);
  if (r.purpose === 'IFA') p = Math.max(p, credits.IFA);
  /* an issue for construction (or as built) the client sent back is no valid issue */
  const voided = k === 'revise-resubmit';
  if (r.purpose === 'IFC' && !voided) p = Math.max(p, credits.IFC);
  if (r.purpose === 'ABD' && !voided) p = Math.max(p, credits.ABD);
  if (earnsApproval(r, credits, codes)) p = Math.max(p, credits.APPROVED);
  return p;
}
export function documentProgress(revs: readonly RevFacts[], credits: Credits = DEFAULT_CREDITS, codes: readonly CodeDef[] = DEFAULT_CODES): number {
  return revs.reduce((p, r) => Math.max(p, revisionCredit(r, credits, codes)), 0);
}
/* the day a document's progress started (its first internal check): the first revision that left draft */
export function startedOn(revs: readonly { state: RevisionState; submittedOn: string | null }[]): string | null {
  return revs.filter((r) => r.state !== 'draft' && r.state !== 'cancelled' && r.submittedOn).map((r) => r.submittedOn!).sort()[0] ?? null;
}
/* the document weight: its budgeted man-hours, else the type's standard hours, else 1 with a visible warning */
export function documentWeight(d: { weight: number | null; docType: string }, typeHours: Partial<Record<string, number>> | null | undefined): { weight: number; source: 'budget' | 'type' | 'none' } {
  if (d.weight !== null && d.weight > 0) return { weight: d.weight, source: 'budget' };
  const h = typeHours?.[d.docType];
  if (h !== undefined && h > 0) return { weight: h, source: 'type' };
  return { weight: 1, source: 'none' };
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
/* the day a document reached 100%: the first valid step whose credit is full (its issue for construction or as built not
   sent back, an issue on the information-only table, or the client's approval where that is full); a code 3 or 4 on its
   only IFC takes the finish away */
export function completedOn(revs: readonly (RevFacts & { clientAnsweredOn?: string | null })[], credits: Credits = DEFAULT_CREDITS, codes: readonly CodeDef[] = DEFAULT_CODES): string | null {
  const full = (x: number) => x >= 1 - 1e-9;
  const days = revs.flatMap((r) => {
    if ((r.state !== 'issued' && r.state !== 'superseded') || !full(revisionCredit(r, credits, codes))) return [];
    const k = codeKind(r.clientCode, codes);
    const issueFull = r.issuedOn && k !== 'rejected' && ((r.purpose === 'IFC' && k !== 'revise-resubmit' && full(credits.IFC)) || (r.purpose === 'ABD' && k !== 'revise-resubmit' && full(credits.ABD)) || (r.purpose === 'IFI' && full(credits.IFI ?? 0)) || (r.purpose === 'IFR' && full(credits.IFR)) || (r.purpose === 'IFA' && full(credits.IFA)));
    return [...(issueFull ? [r.issuedOn!] : []), ...(full(credits.APPROVED) && earnsApproval(r, credits, codes) && r.clientAnsweredOn ? [r.clientAnsweredOn] : [])];
  }).sort();
  return days[0] ?? null;
}

/* ---------------------------------------------------------------- answer and resubmission dates (research 1405/09/15) */
/* The client's answer is due n days after the issue, and the contractor's resubmission n days after the answer: calendar
   days, or working days of the place's work calendar (weekends and holidays skipped; France's CCAG gives 15 days, EPC
   contracts often 10 working days, Iran's special conditions set their own). */
export function dueDate(from: string, days: number, cal: import('./calendar').WorkCalendar | null): string {
  const t = (d: string) => Date.parse(`${d}T00:00:00Z`);
  const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);
  if (!cal) return iso(t(from) + days * 86_400_000);
  let d = from; let left = days;
  for (let guard = 0; left > 0 && guard < 3660; guard++) { d = iso(t(d) + 86_400_000); if (isWorkday(d, cal)) left--; }
  return d;
}

/* ---------------------------------------------------------------- the check of a printed revision (E-2h) */
/* A printed drawing carries a QR code of its revision. Scanned on site it says, today: current and usable for
   construction; current but not for construction (and why); superseded by a later revision (which); not issued; or
   cancelled. Nobody builds from a drawing the register no longer stands behind. */
export type RevisionCheck =
  | { kind: 'current'; usable: true }
  | { kind: 'current'; usable: false; reason: Exclude<UseVerdict, { usable: true }>['reason'] }
  | { kind: 'superseded'; current: string | null }
  | { kind: 'not-issued' } | { kind: 'cancelled' };
export function revisionCheck(revisionId: string, revs: readonly RevFacts[], clientApprovalRequired: boolean, codes: readonly CodeDef[] = DEFAULT_CODES): RevisionCheck | null {
  const r = revs.find((x) => x.id === revisionId);
  if (!r) return null;
  if (r.state === 'cancelled') return { kind: 'cancelled' };
  if (r.state !== 'issued' && r.state !== 'superseded') return { kind: 'not-issued' };
  const cur = currentRevision(revs);
  if (!cur || cur.id !== r.id) return { kind: 'superseded', current: cur?.code ?? null };
  const u = constructionUse(revs, clientApprovalRequired, codes);
  /* the construction verdict is the current revision's, which this is */
  return u.usable ? { kind: 'current', usable: true } : { kind: 'current', usable: false, reason: u.reason };
}

/* ---------------------------------------------------------------- approval deemed when the client's delay passes (owner, 1405/09/15) */
/* Some contracts say a document the client has not answered within the review delay is deemed approved; many say it is
   not. It has contractual weight, so the owner decided: off by default, and a project whose contract says so switches it
   on with the code the contract deems given and the clause that says it. It is never automatic: document control records
   it for the lines whose delay has passed, and each such answer keeps the clause and who recorded it. */
export interface DeemedRule { code: ClientCode; clause: string }
export function deemedRuleIssues(rule: DeemedRule | null, codes: readonly CodeDef[]): ('code' | 'clause')[] {
  if (!rule) return [];
  const out: ('code' | 'clause')[] = [];
  if (!codeOf(codes, rule.code)?.approval) out.push('code');
  if (rule.clause.trim().length < 2) out.push('clause');
  return out;
}
/* why a line of a transmittal may not be deemed answered today (empty: it may) */
export type DeemedIssue = 'off' | 'kind' | 'purpose' | 'state' | 'answered' | 'not-due';
export function deemedIssues(x: { rule: DeemedRule | null; kind: 'issue' | 'return'; state: TransmittalState; purpose: IssuePurpose; dueOn: string | null; clientCode: ClientCode | null }, today: string): DeemedIssue[] {
  if (!x.rule) return ['off'];
  const out: DeemedIssue[] = [];
  if (x.kind !== 'issue') out.push('kind');
  if (x.purpose !== 'IFR' && x.purpose !== 'IFA') out.push('purpose');
  if (x.state !== 'sent' && x.state !== 'answered') out.push('state');
  if (x.clientCode) out.push('answered');
  /* the delay has passed: the due day itself still belongs to the client */
  if (!x.dueOn || !(x.dueOn < today)) out.push('not-due');
  return out;
}
/* the day the approval is deemed given: the day after the last day of the delay */
export const deemedOn = (dueOn: string) => new Date(Date.parse(`${dueOn}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);

/* ---------------------------------------------------------------- the register in Excel (research: Iran keeps its MDR in Excel) */
/* The columns of a register sheet, recognised by their header in Persian, English or French (any case, any spacing); a
   sheet written by PAX reads back as it was. */
export type MdrField = 'number' | 'clientNumber' | 'title' | 'discipline' | 'docType' | 'originator' | 'weight' | 'plannedOn' | 'activity';
const MDR_HEADERS: Record<MdrField, string[]> = {
  number: ['number', 'document number', 'doc no', 'doc. no.', 'شماره', 'شماره مدرک', 'شماره‌ی مدرک', 'numéro', 'numéro du document', 'n° document'],
  clientNumber: ['client number', "client's number", 'client no', 'شماره کارفرما', 'شماره‌ی کارفرما', 'numéro du client', 'n° client'],
  title: ['title', 'document title', 'عنوان', 'عنوان مدرک', 'titre'],
  discipline: ['discipline', 'disc', 'رشته', 'discipline'],
  docType: ['type', 'document type', 'doc type', 'نوع', 'نوع مدرک', 'type de document'],
  originator: ['prepared by', 'originator', 'تهیه‌کننده', 'تهیه کننده', 'établi par', 'emetteur', 'émetteur'],
  weight: ['weight', 'وزن', 'poids'],
  plannedOn: ['planned issue', 'planned first issue', 'planned date', 'تاریخ برنامه‌ای', 'صدور برنامه‌ای', 'تاریخ برنامه‌ای صدور اول', 'émission prévue', 'première émission prévue'],
  activity: ['activity', 'schedule activity', 'activity code', 'فعالیت', 'فعالیت برنامه', 'کد فعالیت', 'tâche', 'tâche du planning', 'activité'],
};
const norm = (s: string) => s.trim().toLowerCase().replace(/[‌\s._-]+/g, ' ').replace(/[ي]/g, 'ی').replace(/[ك]/g, 'ک').trim();
export function mdrMapping(headers: readonly string[]): (MdrField | null)[] {
  const seen = new Set<MdrField>();
  return headers.map((h) => {
    const n = norm(h);
    const f = (Object.keys(MDR_HEADERS) as MdrField[]).find((k) => !seen.has(k) && MDR_HEADERS[k].some((x) => norm(x) === n)) ?? null;
    if (f) seen.add(f);
    return f;
  });
}
/* the document types and originators also read in the three languages */
const TYPE_WORDS: Record<string, string[]> = {
  drawing: ['drawing', 'dwg', 'نقشه', 'plan'], specification: ['specification', 'spec', 'مشخصات فنی', 'spécification'], calculation: ['calculation', 'calc', 'دفترچه محاسبات', 'محاسبات', 'note de calcul'],
  datasheet: ['datasheet', 'data sheet', 'دیتاشیت', 'fiche technique'], report: ['report', 'گزارش', 'rapport'], 'vendor-document': ['vendor document', 'vendor', 'مدرک فروشنده', 'document fournisseur'],
  'method-statement': ['method statement', 'روش اجرا', 'mode opératoire'], procedure: ['procedure', 'دستورالعمل', 'procédure'], list: ['list', 'فهرست', 'liste'], model: ['model', 'مدل', 'maquette'], other: ['other', 'سایر', 'autre'],
};
const ORIG_WORDS: Record<string, string[]> = { own: ['own', 'our team', 'تیم خودمان', 'خودمان', 'notre équipe'], client: ['client', 'کارفرما'], vendor: ['vendor', 'فروشنده', 'fournisseur'], subcontractor: ['subcontractor', 'پیمانکار جزء', 'sous traitant', 'sous-traitant'] };
const wordOf = (table: Record<string, string[]>, v: string) => { const n = norm(v); return (Object.keys(table).find((k) => k === n || table[k]!.some((w) => norm(w) === n)) ?? null); };
export interface MdrRow { row: number; number: string; clientNumber: string | null; title: string; discipline: string; docType: string; originator: 'own' | 'client' | 'vendor' | 'subcontractor'; weight: number | null; plannedOn: string | null; activityCode: string | null }
export type MdrIssue = { row: number; field: MdrField | 'sheet'; code: 'no-number-column' | 'no-title-column' | 'required' | 'number' | 'discipline' | 'type' | 'originator' | 'weight' | 'date' | 'duplicate' };
/* Reads a sheet: the first row is the header; empty rows are skipped; digits may be Persian; dates are YYYY-MM-DD. Each
   problem names its row (as Excel numbers it) and field; a row with a problem is not imported. */
export function mdrFromRows(rows: readonly (readonly string[])[]): { docs: MdrRow[]; issues: MdrIssue[] } {
  const issues: MdrIssue[] = [];
  const header = rows[0] ?? [];
  const map = mdrMapping(header);
  if (!map.includes('number')) issues.push({ row: 1, field: 'sheet', code: 'no-number-column' });
  if (!map.includes('title')) issues.push({ row: 1, field: 'sheet', code: 'no-title-column' });
  if (issues.length) return { docs: [], issues };
  const latin = (s: string) => s.replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0)).replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660));
  const docs: MdrRow[] = []; const numbers = new Set<string>();
  rows.slice(1).forEach((cells, k) => {
    const row = k + 2;
    const get = (f: MdrField) => { const i = map.indexOf(f); return i < 0 ? '' : latin(String(cells[i] ?? '')).trim(); };
    if (!cells.some((c) => String(c ?? '').trim())) return;
    const bad = (field: MdrField, code: MdrIssue['code']) => { issues.push({ row, field, code }); return true; };
    const number = get('number').toUpperCase(); const title = get('title');
    let fail = false;
    if (!number) fail = bad('number', 'required') || fail;
    else if (!/^[A-Za-z0-9][A-Za-z0-9._/-]{0,79}$/.test(number)) fail = bad('number', 'number') || fail;
    else if (numbers.has(number)) fail = bad('number', 'duplicate') || fail;
    if (!title) fail = bad('title', 'required') || fail;
    const discipline = (get('discipline') || 'GN').toUpperCase();
    if (!/^[A-Z]{2,10}$/.test(discipline)) fail = bad('discipline', 'discipline') || fail;
    const docType = get('docType') ? wordOf(TYPE_WORDS, get('docType')) : 'drawing';
    if (!docType) fail = bad('docType', 'type') || fail;
    const originator = get('originator') ? wordOf(ORIG_WORDS, get('originator')) : 'own';
    if (!originator) fail = bad('originator', 'originator') || fail;
    const w = get('weight'); const weight = w ? Number(w.replace(',', '.')) : null;
    if (w && !(weight! > 0 && weight! <= 100000)) fail = bad('weight', 'weight') || fail;
    const plannedOn = get('plannedOn') || null;
    if (plannedOn && !/^\d{4}-\d{2}-\d{2}$/.test(plannedOn)) fail = bad('plannedOn', 'date') || fail;
    if (number) numbers.add(number);
    if (!fail) docs.push({ row, number, clientNumber: get('clientNumber') || null, title, discipline, docType: docType!, originator: originator as MdrRow['originator'], weight, plannedOn, activityCode: get('activity') || null });
  });
  return { docs, issues };
}
/* writes the register: the same columns, so the sheet can be edited and read back */
export function mdrToRows(docs: readonly { number: string; clientNumber: string | null; title: string; discipline: string; docType: string; originator: string; weight: number | null; plannedOn: string | null; activityCode: string | null; rev: string | null; status: string; progress: number }[],
  labels: Record<MdrField | 'rev' | 'status' | 'progress', string>): (string | number | null)[][] {
  const cols: (MdrField | 'rev' | 'status' | 'progress')[] = ['number', 'clientNumber', 'title', 'discipline', 'docType', 'originator', 'weight', 'plannedOn', 'activity', 'rev', 'status', 'progress'];
  return [cols.map((c) => labels[c]), ...docs.map((d) => [d.number, d.clientNumber, d.title, d.discipline, d.docType, d.originator, d.weight, d.plannedOn, d.activityCode, d.rev, d.status, Math.round(d.progress * 100)])];
}

/* ---------------------------------------------------------------- the client's answer once given (DEF-130, AU E2-01) */
/* An answer is given once. The same code again changes nothing; another code is a correction, which needs a reason and
   is kept in the history and signed again; a code the client's own reviewer signed in PAX is never corrected by anyone
   else; a deemed approval stands; a cancelled document takes no answer. */
export type AnswerChange = 'new' | 'same' | 'correct';
export type AnswerChangeIssue = 'deemed:answered' | 'answer:cancelled' | 'answer:client-signed' | 'answer:reason';
export function answerChange(x: { existing: ClientCode | null; next: ClientCode; deemed: boolean; documentCancelled: boolean; clientSigned: boolean; reason: string | null }): AnswerChange | AnswerChangeIssue {
  if (x.documentCancelled) return 'answer:cancelled';
  if (x.deemed) return 'deemed:answered';
  if (!x.existing) return 'new';
  if (x.existing === x.next) return 'same';
  if (x.clientSigned) return 'answer:client-signed';
  if ((x.reason?.trim().length ?? 0) < 10) return 'answer:reason';
  return 'correct';
}

/* ---------------------------------------------------------------- the dates of a sent transmittal (DEF-131, AU E2-02) */
/* It is sent on a real day, not later than today; its answer is due on or after it was sent; and where the project
   deems an approval given once the delay passes, the due day is never earlier than the contract's delay, so a backdated
   or shortened delay cannot open a deemed approval at once. */
/* Registered late (AU recheck of E2-02): a transmittal e-mailed earlier and registered later is legitimate, but where the
   delay opens a deemed approval, a send day more than LATE_SEND_DAYS before today needs a reason and the sending
   evidence (the e-mail or the receipt), kept in the history and the signature and flagged on the transmittal. */
export const LATE_SEND_DAYS = 3;
export const sentLate = (sentOn: string, today: string) => Date.parse(`${today}T00:00:00Z`) - Date.parse(`${sentOn}T00:00:00Z`) > LATE_SEND_DAYS * 86_400_000;
export type SendDateIssue = 'sent-future' | 'due-before-sent' | 'due-before-contract' | 'sent-late:reason' | 'sent-late:evidence';
export function sendDateIssues(x: { sentOn: string; dueOn: string | null; today: string; contractualDue: string | null; deemedOn: boolean; lateReason?: string | null; lateEvidence?: number }): SendDateIssue[] {
  const out: SendDateIssue[] = [];
  if (x.sentOn > x.today) out.push('sent-future');
  if (x.deemedOn && sentLate(x.sentOn, x.today)) {
    if ((x.lateReason?.trim().length ?? 0) < 10) out.push('sent-late:reason');
    if (!x.lateEvidence) out.push('sent-late:evidence');
  }
  if (x.dueOn && x.dueOn < x.sentOn) out.push('due-before-sent');
  else if (x.deemedOn && x.dueOn && x.contractualDue && x.dueOn < x.contractualDue) out.push('due-before-contract');
  return out;
}

/* ---------------------------------------------------------------- which revision supersedes which (DEF-132, AU E2-03) */
/* Of a document's revisions received from the other side, the one received later is the newer: by the day it was
   received, then by when it was registered. A revision never supersedes one received after it, whatever order they
   are accepted or returned in. */
export const receivedLater = (a: { receivedOn: string | null; createdAt: string }, b: { receivedOn: string | null; createdAt: string }) =>
  (a.receivedOn ?? '') !== (b.receivedOn ?? '') ? (a.receivedOn ?? '') > (b.receivedOn ?? '') : a.createdAt > b.createdAt;
