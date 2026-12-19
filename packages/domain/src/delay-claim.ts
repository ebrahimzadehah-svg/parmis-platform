/* Delay and loss claims (F-015, F-052; legacy claim.js and dl2.js; docs/research/rnd/CLAIMS-F052.md): the pure rules of
   a contractor's claim for extension of time and for the cost of delay. A delay event comes from a confirmed site
   stoppage, a discrepancy sent to claim, a late activity or milestone of the schedule, a late answer of the client, or
   is typed by hand. Nothing here touches a database and nothing here recomputes another module's number: the schedule's
   own calculation says what is critical and how late an activity is, contracts says the contract amount and the
   certificates, finance says what was received and when, project controls says the site overhead and labour cost.

   Principles (common practice of delay analysis, written in our own words):
   - time: only an excusable event (not the contractor's own) on the critical path extends the time; days running at
     the same time as a delay of the contractor's own (concurrent) are taken off;
   - money: only a compensable event (the client's or its consultant's) is paid for, and only its net critical days;
   - notice: an event not notified in writing within the contract's period is shown as late, never hidden;
   - nothing is claimed twice: one source makes one event. */
import Decimal from 'decimal.js';

export type DelayCause = 'client' | 'consultant' | 'supplier' | 'permits' | 'force-majeure' | 'contractor' | 'other';
/* time-cost: excusable and compensable; time: excusable, not compensable; none: the contractor's own risk */
export type DelayEntitlement = 'time-cost' | 'time' | 'none';
export type DelayState = 'draft' | 'notified' | 'submitted' | 'accepted' | 'partial' | 'rejected';
export type CriticalStatus = 'critical' | 'float' | 'unknown';
export type DelaySource = 'stoppage' | 'discrepancy' | 'activity' | 'letter' | 'manual';
export const DELAY_CAUSES: DelayCause[] = ['client', 'consultant', 'supplier', 'permits', 'force-majeure', 'contractor', 'other'];
export const DELAY_STATES: DelayState[] = ['draft', 'notified', 'submitted', 'accepted', 'partial', 'rejected'];

export interface DelayEvent {
  id: string; code: string; from: string; to: string | null;
  /* days the event lasted (calendar), what is asked, what runs with the contractor's own delay, what the client gave */
  days: number; eotRequested: number | null; concurrentDays: number; eotApproved: number | null;
  cause: DelayCause; entitlement: DelayEntitlement; critical: CriticalStatus;
  notifiedOn: string | null; noticeRef: string | null; evidenceCount: number; archiveRef: string | null;
  inClaim: boolean; state: DelayState;
}

const DAY = 86_400_000;
const dn = (iso: string) => Math.floor(Date.parse(`${iso.slice(0, 10)}T12:00:00Z`) / DAY);
export const claimDaysBetween = (a: string, b: string) => dn(b) - dn(a);
export const claimAddDays = (iso: string, n: number) => new Date((dn(iso) + n) * DAY).toISOString().slice(0, 10);

/* the entitlement a cause gives when nobody says otherwise (editable on the event) */
export function defaultEntitlement(cause: DelayCause): DelayEntitlement {
  if (cause === 'client' || cause === 'consultant') return 'time-cost';
  if (cause === 'force-majeure' || cause === 'permits') return 'time';
  return cause === 'other' ? 'time' : 'none';
}

/* the calendar days of an event, both ends counted; an open event runs to the date of the analysis */
export function eventDays(from: string, to: string | null, asOf: string): number {
  const end = to ?? asOf;
  return end < from ? 0 : claimDaysBetween(from, end) + 1;
}

export const claimable = (e: Pick<DelayEvent, 'inClaim' | 'entitlement'>) => e.inClaim && e.entitlement !== 'none';
export const eotOf = (e: Pick<DelayEvent, 'eotRequested' | 'days'>) => Math.max(0, e.eotRequested ?? e.days);
/* net days asked: requested less concurrent, never below zero; nothing for an event outside the claim */
export const netOf = (e: DelayEvent) => (claimable(e) ? Math.max(0, eotOf(e) - Math.max(0, e.concurrentDays)) : 0);
/* the days a cost head uses for one event: what the client gave when it decided, otherwise the net asked */
const costDaysOf = (e: DelayEvent) => (e.state === 'rejected' ? 0 : e.eotApproved !== null && (e.state === 'accepted' || e.state === 'partial') ? Math.max(0, e.eotApproved) : netOf(e));

export const noticeDue = (e: Pick<DelayEvent, 'from' | 'to'>, noticeDays: number) => claimAddDays(e.to ?? e.from, noticeDays);
export const notified = (e: Pick<DelayEvent, 'notifiedOn' | 'noticeRef'>) => !!(e.notifiedOn || (e.noticeRef ?? '').trim());
export function noticeLate(e: DelayEvent, noticeDays: number, asOf: string): number {
  const due = noticeDue(e, noticeDays);
  if (notified(e)) return e.notifiedOn ? Math.max(0, claimDaysBetween(due, e.notifiedOn)) : 0;
  return Math.max(0, claimDaysBetween(due, asOf));
}
export const hasEvidence = (e: Pick<DelayEvent, 'evidenceCount' | 'archiveRef'>) => e.evidenceCount > 0 || !!(e.archiveRef ?? '').trim();

/* the critical-path status of an event from the schedule's own results of its activities: one critical activity makes
   it critical; all with float makes it "float"; none known is unknown (never assumed critical) */
export function criticalOf(results: { critical: boolean; totalFloat: number | null }[]): CriticalStatus {
  if (!results.length) return 'unknown';
  if (results.some((r) => r.critical)) return 'critical';
  return results.every((r) => r.totalFloat !== null && r.totalFloat > 0) ? 'float' : 'unknown';
}

export interface ClaimSummary {
  events: number; recordedDays: number; claimableEvents: number;
  requested: number; concurrent: number; netCritical: number; netAll: number; approved: number;
  /* what the claim asks: the client's figure once it decided every claimable critical event, otherwise the net critical */
  extension: number; compensableDays: number; nonExcusableDays: number;
  noEvidence: string[]; noNotice: string[]; lateNotice: string[]; dueSoon: string[]; unknownCritical: string[];
}

export function claimSummary(events: DelayEvent[], noticeDays: number, asOf: string): ClaimSummary {
  const cl = events.filter(claimable);
  const crit = cl.filter((e) => e.critical === 'critical');
  const sum = (a: DelayEvent[], f: (e: DelayEvent) => number) => a.reduce((n, e) => n + f(e), 0);
  const decided = crit.length > 0 && crit.every((e) => e.state === 'accepted' || e.state === 'partial' || e.state === 'rejected');
  const approved = sum(cl, (e) => (e.state === 'accepted' || e.state === 'partial') ? Math.max(0, e.eotApproved ?? 0) : 0);
  const netCritical = sum(crit, netOf);
  return {
    events: events.length, recordedDays: sum(events, (e) => e.days), claimableEvents: cl.length,
    requested: sum(cl, eotOf), concurrent: sum(cl, (e) => Math.max(0, e.concurrentDays)), netCritical, netAll: sum(cl, netOf), approved,
    extension: decided ? sum(crit, costDaysOf) : netCritical,
    compensableDays: sum(crit.filter((e) => e.entitlement === 'time-cost'), costDaysOf),
    nonExcusableDays: sum(events.filter((e) => e.entitlement === 'none'), (e) => e.days),
    noEvidence: cl.filter((e) => !hasEvidence(e)).map((e) => e.id),
    noNotice: cl.filter((e) => !notified(e)).map((e) => e.id),
    lateNotice: cl.filter((e) => noticeLate(e, noticeDays, asOf) > 0).map((e) => e.id),
    dueSoon: cl.filter((e) => !notified(e)).filter((e) => { const left = claimDaysBetween(asOf, noticeDue(e, noticeDays)); return left >= 0 && left <= 7; }).map((e) => e.id),
    unknownCritical: cl.filter((e) => e.critical === 'unknown').map((e) => e.id),
  };
}

/* a move of an event's state; null when allowed, otherwise the reason */
export function stateIssue(e: DelayEvent, next: DelayState): string | null {
  if (next === e.state) return null;
  if (next === 'notified' && !notified(e)) return 'notice-missing';
  if (next === 'submitted' && !claimable(e)) return 'not-claimable';
  if (next === 'submitted' && !notified(e)) return 'notice-missing';
  if (next === 'accepted' || next === 'partial') {
    if (e.eotApproved === null) return 'approved-days-missing';
    if (next === 'accepted' && e.eotApproved < netOf(e)) return 'accepted-below-net';
    if (next === 'partial' && e.eotApproved >= netOf(e)) return 'partial-not-below-net';
  }
  if ((next === 'accepted' || next === 'partial' || next === 'rejected') && e.state === 'draft') return 'not-notified';
  return null;
}

/* ---------------------------------------------------------------- late activities and milestones (dl2.js) */
export interface ActivityFact {
  id: string; code: string; name: string; milestone: boolean; responsible: string | null;
  status: string; baselineFinish: string | null; actualFinish: string | null; forecastFinish: string | null;
  critical: boolean; totalFloat: number | null;
}
export interface LateActivity { id: string; code: string; name: string; milestone: boolean; responsible: string | null; done: boolean; reference: string; finish: string | null; days: number; critical: boolean; events: string[]; missing: string[] }

/* every activity or milestone that finished after its baseline finish, or is not finished and its baseline finish has
   passed; days counted on the calendar from the baseline finish (the schedule's own baseline, never moved by actuals).
   Without a baseline nothing is said late here (the schedule page asks for one). */
export function lateActivities(facts: ActivityFact[], events: (DelayEvent & { activityIds: string[]; description?: string | null })[], asOf: string, noticeDays: number): LateActivity[] {
  const out: LateActivity[] = [];
  for (const a of facts) {
    if (!a.baselineFinish) continue;
    const done = a.status === 'done' && !!a.actualFinish;
    const days = done ? claimDaysBetween(a.baselineFinish, a.actualFinish!) : claimDaysBetween(a.baselineFinish, asOf);
    if (days <= 0) continue;
    const ev = events.filter((e) => e.activityIds.includes(a.id));
    const missing: string[] = [];
    if (!ev.length) missing.push('no-cause');
    else {
      if (!ev.some((e) => hasEvidence(e))) missing.push('no-evidence');
      if (ev.some((e) => e.entitlement !== 'none' && !notified(e))) missing.push('no-notice');
      if (ev.some((e) => e.entitlement !== 'none' && noticeLate(e, noticeDays, asOf) > 0)) missing.push('late-notice');
      const covered = ev.reduce((n, e) => n + e.days, 0);
      if (covered * 2 < days) missing.push('half-covered');
    }
    out.push({ id: a.id, code: a.code, name: a.name, milestone: a.milestone, responsible: a.responsible, done, reference: a.baselineFinish, finish: done ? a.actualFinish : null, days, critical: a.critical, events: ev.map((e) => e.id), missing });
  }
  return out.sort((x, y) => Number(y.milestone) - Number(x.milestone) || y.days - x.days || x.code.localeCompare(y.code));
}

/* a letter to the client that asked for an answer by a date: answered late, or not answered and the date passed */
export interface LetterFact { id: string; number: string | null; subject: string; sentOn: string | null; dueOn: string; answeredOn: string | null }
export interface LateAnswer { id: string; number: string | null; subject: string; dueOn: string; answeredOn: string | null; from: string; to: string | null; days: number }
export function lateAnswers(letters: LetterFact[], asOf: string): LateAnswer[] {
  const out: LateAnswer[] = [];
  for (const l of letters) {
    const end = l.answeredOn ?? asOf;
    const days = claimDaysBetween(l.dueOn, end);
    if (days <= 0) continue;
    out.push({ id: l.id, number: l.number, subject: l.subject, dueOn: l.dueOn, answeredOn: l.answeredOn, from: claimAddDays(l.dueOn, 1), to: l.answeredOn, days });
  }
  return out.sort((a, b) => b.days - a.days);
}

/* ---------------------------------------------------------------- cost heads */
export type HeadKind = 'site' | 'finance' | 'costs' | 'productivity' | 'head-office' | 'profit' | 'idle' | 'escalation' | 'acceleration' | 'other';
export const HEAD_KINDS: HeadKind[] = ['site', 'finance', 'costs', 'productivity', 'head-office', 'profit', 'idle', 'escalation', 'acceleration', 'other'];
export const AUTO_HEADS: HeadKind[] = ['site', 'finance', 'costs', 'productivity', 'head-office', 'profit'];
/* heads on in a new claim (the brief: site overhead, finance cost, productivity, head office, idle equipment, costs) */
export const DEFAULT_ON: HeadKind[] = ['site', 'finance', 'costs', 'productivity', 'head-office', 'idle'];
export interface ClaimHead { kind: HeadKind; on: boolean; mode: 'auto' | 'manual'; value: string | null; note: string | null }
export interface ClaimSettings { noticeDays: number; payDays: number; financeRatePct: string; headOfficePct: string; profitPct: string; productivityPct: string; siteOverheadMonthly: string | null; labourCost: string | null }
export const DEFAULT_SETTINGS: ClaimSettings = { noticeDays: 14, payDays: 30, financeRatePct: '0', headOfficePct: '0', profitPct: '0', productivityPct: '0', siteOverheadMonthly: null, labourCost: null };

export interface CertificateFact { ref: string; net: string; certifiedOn: string; receipts: { date: string; amount: string }[] }
export interface ClaimFacts {
  /* contracts: the ceiling of the client contract and its original duration in days */
  contractAmount: string; durationDays: number | null;
  /* project controls (only for a reader allowed its costs): overhead per day and labour cost of the plan */
  overheadPerDay: string | null; labourCost: string | null;
  certificates: CertificateFact[];
  /* the cost entries marked claimable (F-060); null while that flag does not exist */
  claimableCosts: { amount: string }[] | null;
}
export interface HeadResult { kind: HeadKind; on: boolean; mode: 'auto' | 'manual'; amount: string; missing: string | null; formula: Record<string, string | number> }
export interface FinanceRow { ref: string; net: string; due: string; received: string; open: string; lateDays: number; cost: string }

const MONTH = new Decimal('30.44');
const D = (v: string | number | null | undefined) => new Decimal(v === null || v === undefined || v === '' ? 0 : v);

/* interest on late payment of each certified net: received after its due date, or still open at the analysis date */
export function financeCost(certs: CertificateFact[], payDays: number, ratePct: string, asOf: string): { rows: FinanceRow[]; total: Decimal } {
  const daily = D(ratePct).div(100).div(365);
  const rows: FinanceRow[] = [];
  let total = new Decimal(0);
  for (const c of [...certs].sort((a, b) => a.certifiedOn.localeCompare(b.certifiedOn))) {
    const net = Decimal.max(0, D(c.net));
    if (net.isZero()) continue;
    const due = claimAddDays(c.certifiedOn, payDays);
    let paid = new Decimal(0); let cost = new Decimal(0); let worst = 0;
    for (const r of [...c.receipts].sort((a, b) => a.date.localeCompare(b.date))) {
      if (r.date > asOf) continue;
      const amt = Decimal.min(Decimal.max(0, D(r.amount)), net.minus(paid));
      if (amt.lte(0)) continue;
      const late = Math.max(0, claimDaysBetween(due, r.date));
      paid = paid.plus(amt); cost = cost.plus(amt.times(late).times(daily)); worst = Math.max(worst, late);
    }
    const open = Decimal.max(0, net.minus(paid));
    if (open.gt(0)) { const late = Math.max(0, claimDaysBetween(due, asOf)); cost = cost.plus(open.times(late).times(daily)); worst = Math.max(worst, late); }
    total = total.plus(cost);
    rows.push({ ref: c.ref, net: net.toString(), due, received: paid.toString(), open: open.toString(), lateDays: worst, cost: cost.toString() });
  }
  return { rows, total };
}

/* the amount of each head, rounded once to the currency's decimals; an automatic head whose input is missing says
   which (and counts as zero), it never guesses */
export function claimHeads(heads: ClaimHead[], s: ClaimSettings, f: ClaimFacts, days: number, asOf: string, decimals: number): { heads: HeadResult[]; gross: string } {
  const round = (x: Decimal) => x.toDecimalPlaces(decimals, Decimal.ROUND_HALF_UP);
  const out: HeadResult[] = [];
  const prorata = (base: Decimal, pct: string) => (f.durationDays && f.durationDays > 0 ? base.times(D(pct)).div(100).times(days).div(f.durationDays) : null);
  for (const h of heads) {
    let amount = new Decimal(0); let missing: string | null = null; const formula: Record<string, string | number> = { days };
    if (h.mode === 'manual' || !AUTO_HEADS.includes(h.kind)) {
      if (h.value === null || h.value === '') missing = 'value-missing'; else amount = D(h.value);
    } else {
      switch (h.kind) {
        case 'site': {
          const monthly = s.siteOverheadMonthly !== null && s.siteOverheadMonthly !== '' ? D(s.siteOverheadMonthly) : f.overheadPerDay !== null ? D(f.overheadPerDay).times(MONTH) : null;
          if (monthly === null) missing = 'no-overhead'; else { amount = monthly.times(days).div(MONTH); formula.monthly = round(monthly).toString(); }
          break;
        }
        case 'head-office': case 'profit': {
          const pct = h.kind === 'head-office' ? s.headOfficePct : s.profitPct;
          const v = prorata(D(f.contractAmount), pct);
          if (v === null) missing = 'no-duration'; else { amount = v; formula.amount = f.contractAmount; formula.pct = pct; formula.duration = f.durationDays!; }
          break;
        }
        case 'productivity': {
          const labour = s.labourCost !== null && s.labourCost !== '' ? s.labourCost : f.labourCost;
          if (labour === null) { missing = 'no-labour'; break; }
          const v = prorata(D(labour), s.productivityPct);
          if (v === null) missing = 'no-duration'; else { amount = v; formula.labour = labour; formula.pct = s.productivityPct; formula.duration = f.durationDays!; }
          break;
        }
        case 'finance': {
          const r = financeCost(f.certificates, s.payDays, s.financeRatePct, asOf);
          amount = r.total; formula.late = r.rows.filter((x) => x.lateDays > 0).length; formula.rate = s.financeRatePct;
          delete formula.days;
          break;
        }
        case 'costs': {
          if (f.claimableCosts === null) missing = 'claimable-pending';
          else { amount = f.claimableCosts.reduce((n, c) => n.plus(D(c.amount)), new Decimal(0)); formula.count = f.claimableCosts.length; }
          delete formula.days;
          break;
        }
      }
    }
    out.push({ kind: h.kind, on: h.on, mode: h.mode, amount: round(amount).toString(), missing, formula });
  }
  const gross = out.filter((h) => h.on).reduce((n, h) => n.plus(h.amount), new Decimal(0));
  return { heads: out, gross: round(gross).toString() };
}

export function defaultHeads(): ClaimHead[] {
  return HEAD_KINDS.map((k) => ({ kind: k, on: DEFAULT_ON.includes(k), mode: AUTO_HEADS.includes(k) ? 'auto' : 'manual', value: null, note: null }));
}

export function claimTotals(gross: string, deductions: { amount: string }[], decimals: number) {
  const ded = deductions.reduce((n, d) => n.plus(D(d.amount)), new Decimal(0)).toDecimalPlaces(decimals, Decimal.ROUND_HALF_UP);
  return { gross, deductions: ded.toString(), net: D(gross).minus(ded).toString() };
}
