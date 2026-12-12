/* Correspondence and secretariat (COR-1, ADR-093; research docs/research/rnd/CORRESPONDENCE.md). Pure rules: the life of
   a letter, who may see it, the ball in court of a letter that needs an answer, and the numbering patterns of the
   secretariat. No I/O; the server and the browser use the same functions. */
import { dn2j, iso2dn, toFa } from './legacy/dates.js';

export type LetterDirection = 'out' | 'in' | 'internal';
export const LETTER_DIRECTIONS: readonly LetterDirection[] = ['out', 'in', 'internal'];
/* the kinds the research names (a company may hide some; more come with COR-2) */
export type LetterKind = 'letter' | 'request' | 'reply' | 'follow-up' | 'notice' | 'information' | 'transmittal-cover' | 'minutes';
export const LETTER_KINDS: readonly LetterKind[] = ['letter', 'request', 'reply', 'follow-up', 'notice', 'information', 'transmittal-cover', 'minutes'];
export type Classification = 'normal' | 'confidential' | 'secret';
export const CLASSIFICATIONS: readonly Classification[] = ['normal', 'confidential', 'secret'];
export type Urgency = 'normal' | 'urgent' | 'immediate';
export const URGENCIES: readonly Urgency[] = ['normal', 'urgent', 'immediate'];

/* outgoing and internal: draft → (review) → signature → issued → sent → closed; incoming: registered → closed.
   A letter is never deleted: a draft is discarded (it has no number), a numbered letter is voided with a reason and
   keeps its number for ever. */
export type LetterState = 'draft' | 'in-review' | 'awaiting-signature' | 'issued' | 'sent' | 'registered' | 'closed' | 'voided' | 'discarded';
export type LetterAction = 'edit' | 'submit' | 'review' | 'return' | 'sign' | 'dispatch' | 'close' | 'void' | 'discard' | 'reopen';

const MOVES: Readonly<Record<LetterState, readonly LetterAction[]>> = {
  draft: ['edit', 'submit', 'discard'],
  'in-review': ['review', 'return', 'edit'],
  'awaiting-signature': ['sign', 'return'],
  issued: ['dispatch', 'close', 'void'],
  sent: ['dispatch', 'close', 'void'],
  registered: ['edit', 'close', 'void'],
  closed: ['reopen', 'void'],
  voided: [],
  discarded: [],
};
export const canAct = (s: LetterState, a: LetterAction): boolean => MOVES[s].includes(a);
/* a letter has a number from its issue (outgoing, internal) or its registration (incoming) on */
export const isNumbered = (s: LetterState): boolean => ['issued', 'sent', 'registered', 'closed', 'voided'].includes(s);
/* the text is frozen once signed: what was signed is what is printed and sent */
export const isFrozen = (direction: LetterDirection, s: LetterState): boolean => direction !== 'in' && ['issued', 'sent', 'closed', 'voided'].includes(s);

/* ---------------------------------------------------------------- confidentiality */
export interface SeeFacts {
  classification: Classification;
  /* people named on the letter: author, reviewers, signer, internal recipients, referral givers and takers, the
     confidential list */
  named: readonly string[];
}
export interface Viewer { userId: string; view: boolean; register: boolean; confidential: boolean }
/* full: the text, the files and the history; header: number, date, direction and the parties (the secretariat keeps its
   register complete) but never the subject of a secret letter, its text or its files; none: not even in a list. */
export type Sight = 'full' | 'header' | 'none';
export function sightOf(l: SeeFacts, v: Viewer): Sight {
  if (l.named.includes(v.userId)) return 'full';
  if (l.classification === 'normal') return v.view || v.register || v.confidential ? 'full' : 'none';
  if (v.confidential) return 'full';
  if (v.register) return 'header';
  return 'none';
}
/* what a header view shows of the subject */
export const subjectFor = (subject: string, classification: Classification, sight: Sight): string | null =>
  sight === 'full' ? subject : sight === 'header' && classification === 'confidential' ? subject : null;

/* ---------------------------------------------------------------- answers and the ball in court */
export interface ReplyFacts {
  direction: LetterDirection;
  state: LetterState;
  replyRequired: boolean;
  dueOn: string | null;
  /* the main recipients (outgoing) that must answer, with whether their answer is in; for an incoming letter, whether
     our answer is issued */
  awaiting: readonly { answered: boolean }[];
  answered: boolean;
}
export type Court = 'us' | 'them' | null;
export interface ReplyStatus { court: Court; status: 'none' | 'waiting' | 'partial' | 'answered'; overdue: boolean; daysLeft: number | null }
const ms = (d: string) => Date.parse(`${d}T00:00:00Z`);
export function replyStatus(f: ReplyFacts, today: string): ReplyStatus {
  const live = !['draft', 'in-review', 'awaiting-signature', 'voided', 'discarded'].includes(f.state);
  if (!f.replyRequired || !live) return { court: null, status: 'none', overdue: false, daysLeft: null };
  let status: ReplyStatus['status'];
  if (f.direction === 'in') status = f.answered ? 'answered' : 'waiting';
  else {
    const n = f.awaiting.length; const done = f.awaiting.filter((x) => x.answered).length;
    status = n === 0 ? (f.answered ? 'answered' : 'waiting') : done === n ? 'answered' : done > 0 ? 'partial' : 'waiting';
  }
  if (status === 'answered' || f.state === 'closed') return { court: null, status: status === 'answered' ? 'answered' : status, overdue: false, daysLeft: null };
  const daysLeft = f.dueOn ? Math.round((ms(f.dueOn) - ms(today)) / 86_400_000) : null;
  return { court: f.direction === 'in' ? 'us' : 'them', status, overdue: daysLeft !== null && daysLeft < 0, daysLeft };
}

/* a referral is late after its due date while it is open */
export const referralOverdue = (r: { state: 'open' | 'done'; dueOn: string | null }, today: string): boolean => r.state === 'open' && !!r.dueOn && today > r.dueOn;

/* ---------------------------------------------------------------- numbering (ISO 15489 registration; Iranian indicator) */
/* One register of outgoing numbers per secretariat: forms sent to the client and letters share it (the forms series key
   stays, so existing numbers continue). Incoming and internal letters have their own registers. */
export const SERIES: Readonly<Record<LetterDirection, string>> = { out: 'forms.letter-out', in: 'cor.letter-in', internal: 'cor.memo' };
export const DIR_CODE: Readonly<Record<LetterDirection, string>> = { out: 'OUT', in: 'IN', internal: 'INT' };
export type NumberReset = 'never' | 'year' | 'month';
export interface SeriesDefault { pattern: string; reset: NumberReset }
/* the proposed standard: place, register, year, sequence (P1-OUT-1405-0042; OUT-1405-0007 at company level), from 1
   again each year of the entity's calendar; the year in the number keeps every number unique for ever */
export function defaultSeries(place: 'project' | 'company'): SeriesDefault {
  return place === 'project' ? { pattern: '{PRJ}-{DIR}-{YYYY}-{SEQ:4}', reset: 'year' } : { pattern: '{DIR}-{YYYY}-{SEQ:4}', reset: 'year' };
}
export const PATTERN_TOKENS = ['PRJ', 'DIR', 'YYYY', 'YY', 'MM', 'SEQ'] as const;
export type PatternIssue = 'no-seq' | 'unknown-token' | 'year-missing' | 'month-missing' | 'too-long' | 'bad-char';
/* a pattern that starts again every year must carry the year, and every month the year and the month, or two letters
   would get the same number */
export function patternIssues(pattern: string, reset: NumberReset): PatternIssue[] {
  const out: PatternIssue[] = [];
  const toks = [...pattern.matchAll(/\{([A-Z]+)(?::(\d+))?\}/g)].map((m) => m[1]!);
  if (!/\{SEQ(?::[1-9])?\}/.test(pattern)) out.push('no-seq');
  if (toks.some((t) => !(PATTERN_TOKENS as readonly string[]).includes(t))) out.push('unknown-token');
  const year = toks.includes('YYYY') || toks.includes('YY');
  if (reset !== 'never' && !year) out.push('year-missing');
  if (reset === 'month' && !toks.includes('MM')) out.push('month-missing');
  if (pattern.length > 60) out.push('too-long');
  if (/[{}]/.test(pattern.replace(/\{[A-Z]+(?::\d+)?\}/g, '')) || /[\u0000-\u001f"\\]/.test(pattern)) out.push('bad-char');
  return out;
}
/* a sample of a pattern, to show in the settings before saving */
export function patternSample(pattern: string, seq: number, year: number, month: number, vars: Record<string, string>): string {
  return pattern.replace(/\{([A-Z]+)(?::(\d+))?\}/g, (whole, name: string, width?: string) => {
    if (name === 'SEQ') return String(seq).padStart(Number(width ?? 1), '0');
    if (name === 'YYYY') return String(year);
    if (name === 'YY') return String(year).slice(-2);
    if (name === 'MM') return String(month).padStart(2, '0');
    return vars[name] ?? whole;
  });
}

/* ---------------------------------------------------------------- signatories */
export interface SignatoryFacts { userId: string; legalEntityId: string; active: boolean; validFrom: string | null; validTo: string | null; mayBind: boolean }
export type SignIssue = 'not-signatory' | 'expired' | 'not-yet' | 'binding';
/* may this person sign this letter of this legal entity today? A binding letter (a commitment) needs a signatory
   allowed to bind the company (Iran: the authorised signatories of the articles; ⚖️) */
export function signIssue(people: readonly SignatoryFacts[], userId: string, legalEntityId: string, today: string, binding: boolean): SignIssue | null {
  const mine = people.filter((p) => p.userId === userId && p.legalEntityId === legalEntityId && p.active);
  if (!mine.length) return 'not-signatory';
  const now = mine.filter((p) => (!p.validFrom || p.validFrom <= today) && (!p.validTo || today <= p.validTo));
  if (!now.length) return mine.some((p) => p.validFrom && p.validFrom > today) ? 'not-yet' : 'expired';
  if (binding && !now.some((p) => p.mayBind)) return 'binding';
  return null;
}

/* ---------------------------------------------------------------- dates on the letter */
/* the date as printed: Persian calendar with Persian digits for an Iranian letter, the ISO order otherwise */
export function letterDate(iso: string, calendar: 'persian' | 'gregorian', digits: 'fa' | 'latin'): string {
  if (calendar === 'gregorian') { const [y, m, d] = iso.split('-'); const s = `${d}/${m}/${y}`; return digits === 'fa' ? toFa(s) : s; }
  const dn = iso2dn(iso); if (dn === null) return iso;
  const [jy, jm, jd] = dn2j(dn) as [number, number, number];
  const s = `${jy}/${String(jm).padStart(2, '0')}/${String(jd).padStart(2, '0')}`;
  return digits === 'fa' ? toFa(s) : s;
}
