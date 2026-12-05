/* Technical queries (RFI / TQ), E-2b (ADR-089; docs/modules/ENGINEERING_DESIGN.md section 10). Pure rules: who holds the
   ball, the due date, the steps, the figures of the register. Practice benchmarked: Procore (ball in court, official
   response, cost and schedule impact as none / to be determined / yes with an amount, closed and reopened), Autodesk Build
   (status says whose turn it is: draft, open, answered, closed, void), the Saudi EXPRO construction technical query
   procedure (raised by any project member for design clarification or intent; a compensable answer leads to a change
   request), and the three directions of a TQ in EPC practice (outgoing to the client, incoming from a vendor or
   subcontractor, internal from site to engineering). */
import { dueDate } from './engineering';
import type { WorkCalendar } from './calendar';

export type QueryDirection = 'outgoing' | 'incoming' | 'internal';
export const QUERY_DIRECTIONS: readonly QueryDirection[] = ['outgoing', 'incoming', 'internal'];
export type QueryState = 'draft' | 'open' | 'answered' | 'closed' | 'void';
export type Impact = 'none' | 'tbd' | 'yes';
export type QueryStep = 'send' | 'answer' | 'close' | 'reopen' | 'void';

/* draft → open (sent or raised) → answered → closed; an answer that does not settle the question reopens it; a draft or
   an open query may be voided with its reason; nothing is deleted */
export function queryTarget(step: QueryStep, from: QueryState): QueryState | null {
  const t: Record<QueryStep, Partial<Record<QueryState, QueryState>>> = {
    send: { draft: 'open' },
    answer: { open: 'answered' },
    close: { answered: 'closed' },
    reopen: { answered: 'open', closed: 'open' },
    void: { draft: 'void', open: 'void' },
  };
  return t[step][from] ?? null;
}

/* Whose turn it is: while open, the side asked (the client for an outgoing query, us for an incoming or internal one);
   once answered, the side that asked, to close it or ask again. */
export function ballInCourt(direction: QueryDirection, state: QueryState): 'us' | 'them' | 'none' {
  if (state === 'open') return direction === 'outgoing' ? 'them' : 'us';
  if (state === 'answered') return direction === 'outgoing' ? 'us' : 'them';
  return 'none';
}

/* the answer is due on the date the asker needs it, else n days (calendar or working) after it was raised */
export function queryDue(raisedOn: string, requiredBy: string | null, days: number, cal: WorkCalendar | null): string {
  return requiredBy ?? dueDate(raisedOn, days, cal);
}

export type QueryIssue = 'subject' | 'question' | 'party' | 'required-by' | 'schedule-days' | 'package';
/* a query needs its subject and question, the other party for one going out or coming in (a vendor's from its package),
   a required-by date not before it is raised, and a number of days when it says the schedule is affected */
export function queryIssues(q: { direction: QueryDirection; subject: string; question: string; party: string | null; packageId: string | null; senderIsVendor?: boolean; requiredBy: string | null; raisedOn: string; scheduleImpact: Impact; scheduleDays: number | null }): QueryIssue[] {
  const out: QueryIssue[] = [];
  if (!q.subject.trim()) out.push('subject');
  if (!q.question.trim()) out.push('question');
  if (q.direction !== 'internal' && !q.party?.trim()) out.push('party');
  if (q.direction === 'incoming' && q.senderIsVendor && !q.packageId) out.push('package');
  if (q.requiredBy && q.requiredBy < q.raisedOn) out.push('required-by');
  if (q.scheduleImpact === 'yes' && !(q.scheduleDays !== null && Number.isInteger(q.scheduleDays) && q.scheduleDays > 0)) out.push('schedule-days');
  return out;
}

/* A closed query with a cost or schedule impact may propose a change to project controls (a trend). The source of the
   change follows who asked: the client's answer to our query, a vendor's or subcontractor's query, our own design. */
export function changeSource(direction: QueryDirection): 'employer' | 'contractor' | 'design' {
  return direction === 'outgoing' ? 'employer' : direction === 'incoming' ? 'contractor' : 'design';
}
export const proposesChange = (q: { costImpact: Impact; scheduleImpact: Impact }) => q.costImpact === 'yes' || q.scheduleImpact === 'yes';

/* ---------------------------------------------------------------- the register's figures */
export interface QueryFacts { direction: QueryDirection; state: QueryState; raisedOn: string | null; dueOn: string | null; answeredOn: string | null }
export const queryOverdue = (q: QueryFacts, today: string) => q.state === 'open' && !!q.dueOn && q.dueOn < today;
export function queryStats(qs: readonly QueryFacts[], today: string): { open: number; onUs: number; onThem: number; overdue: number; answerDays: number | null } {
  const days = qs.filter((q) => q.raisedOn && q.answeredOn).map((q) => Math.max(0, Math.round((Date.parse(`${q.answeredOn}T00:00:00Z`) - Date.parse(`${q.raisedOn}T00:00:00Z`)) / 86_400_000)));
  return {
    open: qs.filter((q) => q.state === 'open' || q.state === 'answered').length,
    onUs: qs.filter((q) => ballInCourt(q.direction, q.state) === 'us').length,
    onThem: qs.filter((q) => ballInCourt(q.direction, q.state) === 'them').length,
    overdue: qs.filter((q) => queryOverdue(q, today)).length,
    /* the mean days from raising to the answer, over the queries answered */
    answerDays: days.length ? Math.round((days.reduce((a, b) => a + b, 0) / days.length) * 10) / 10 : null,
  };
}
