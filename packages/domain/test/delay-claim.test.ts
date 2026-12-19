import { describe, expect, it } from 'vitest';
import { claimHeads, claimSummary, claimTotals, criticalOf, defaultEntitlement, defaultHeads, eventDays, financeCost, lateActivities, lateAnswers, netOf, noticeLate, stateIssue, DEFAULT_SETTINGS, type ActivityFact, type DelayEvent } from '../src/delay-claim';

/* synthetic fixtures, invented for software testing (F-015/F-052) */
const ev = (o: Partial<DelayEvent>): DelayEvent => ({ id: 'e', code: 'DL-01', from: '2026-10-01', to: '2026-10-10', days: 10, eotRequested: null, concurrentDays: 0, eotApproved: null, cause: 'client', entitlement: 'time-cost', critical: 'critical', notifiedOn: null, noticeRef: null, evidenceCount: 0, archiveRef: null, inClaim: true, state: 'draft', ...o });

describe('delay events', () => {
  it('days count both ends; an open event runs to the analysis date', () => {
    expect(eventDays('2026-10-01', '2026-10-10', '2026-12-01')).toBe(10);
    expect(eventDays('2026-10-01', null, '2026-10-05')).toBe(5);
    expect(eventDays('2026-10-05', '2026-10-01', '2026-12-01')).toBe(0);
  });
  it('the cause gives the entitlement: client time and cost, force majeure time only, contractor none', () => {
    expect(defaultEntitlement('client')).toBe('time-cost');
    expect(defaultEntitlement('consultant')).toBe('time-cost');
    expect(defaultEntitlement('force-majeure')).toBe('time');
    expect(defaultEntitlement('permits')).toBe('time');
    expect(defaultEntitlement('contractor')).toBe('none');
    expect(defaultEntitlement('supplier')).toBe('none');
  });
  it('net = requested less concurrent, never negative; nothing for the contractor\'s own or an event left out', () => {
    expect(netOf(ev({ eotRequested: 12, concurrentDays: 3 }))).toBe(9);
    expect(netOf(ev({ concurrentDays: 15 }))).toBe(0);
    expect(netOf(ev({ entitlement: 'none' }))).toBe(0);
    expect(netOf(ev({ inClaim: false }))).toBe(0);
    expect(netOf(ev({}))).toBe(10);
  });
  it('notice: due 14 days after the end; late by the days past due, notified or not', () => {
    expect(noticeLate(ev({}), 14, '2026-10-24')).toBe(0);
    expect(noticeLate(ev({}), 14, '2026-10-27')).toBe(3);
    expect(noticeLate(ev({ notifiedOn: '2026-10-30', noticeRef: 'L-1' }), 14, '2026-12-01')).toBe(6);
    expect(noticeLate(ev({ notifiedOn: '2026-10-20', noticeRef: 'L-1' }), 14, '2026-12-01')).toBe(0);
  });
  it('critical status is the schedule\'s: one critical activity, all with float, otherwise unknown', () => {
    expect(criticalOf([{ critical: false, totalFloat: 4 }, { critical: true, totalFloat: 0 }])).toBe('critical');
    expect(criticalOf([{ critical: false, totalFloat: 4 }, { critical: false, totalFloat: 1 }])).toBe('float');
    expect(criticalOf([{ critical: false, totalFloat: null }])).toBe('unknown');
    expect(criticalOf([])).toBe('unknown');
  });
  it('summary: only critical claimable events extend the time; only compensable ones are paid; gaps named', () => {
    const list = [
      ev({ id: 'a', eotRequested: 20, concurrentDays: 5, notifiedOn: '2026-10-12', noticeRef: 'L1', evidenceCount: 1 }),
      ev({ id: 'b', cause: 'force-majeure', entitlement: 'time', days: 8, from: '2026-11-01', to: '2026-11-08', archiveRef: 'B-7' }),
      ev({ id: 'c', critical: 'float', days: 6 }),
      ev({ id: 'd', cause: 'contractor', entitlement: 'none', days: 4 }),
      ev({ id: 'e', critical: 'unknown', days: 3, inClaim: true }),
    ];
    const s = claimSummary(list, 14, '2026-11-20');
    expect(s.netCritical).toBe(15 + 8);
    expect(s.netAll).toBe(15 + 8 + 6 + 3);
    expect(s.compensableDays).toBe(15);
    expect(s.extension).toBe(23);
    expect(s.nonExcusableDays).toBe(4);
    expect(s.noEvidence).toEqual(['c', 'e']);
    expect(s.noNotice).toEqual(['b', 'c', 'e']);
    expect(s.lateNotice).toEqual(['c', 'e']);
    expect(s.dueSoon).toEqual(['b']);
    expect(s.unknownCritical).toEqual(['e']);
  });
  it('once the client decided every critical event, the extension and the paid days are its figures', () => {
    const list = [ev({ id: 'a', eotRequested: 20, state: 'partial', eotApproved: 12, notifiedOn: '2026-10-12' }), ev({ id: 'b', entitlement: 'time', state: 'rejected', notifiedOn: '2026-10-12' })];
    const s = claimSummary(list, 14, '2026-12-01');
    expect(s.extension).toBe(12);
    expect(s.compensableDays).toBe(12);
    expect(s.approved).toBe(12);
    expect(claimSummary([list[0]!, ev({ id: 'c' })], 14, '2026-12-01').extension).toBe(30);
  });
  it('states: notified needs the notice; accepted needs the client\'s days at least the net; partial below', () => {
    expect(stateIssue(ev({}), 'notified')).toBe('notice-missing');
    expect(stateIssue(ev({ noticeRef: 'L1' }), 'notified')).toBeNull();
    expect(stateIssue(ev({ entitlement: 'none', noticeRef: 'L1' }), 'submitted')).toBe('not-claimable');
    expect(stateIssue(ev({ noticeRef: 'L1', state: 'submitted' }), 'accepted')).toBe('approved-days-missing');
    expect(stateIssue(ev({ noticeRef: 'L1', state: 'submitted', eotApproved: 9 }), 'accepted')).toBe('accepted-below-net');
    expect(stateIssue(ev({ noticeRef: 'L1', state: 'submitted', eotApproved: 10 }), 'accepted')).toBeNull();
    expect(stateIssue(ev({ noticeRef: 'L1', state: 'submitted', eotApproved: 10 }), 'partial')).toBe('partial-not-below-net');
    expect(stateIssue(ev({ noticeRef: 'L1', state: 'submitted', eotApproved: 6 }), 'partial')).toBeNull();
    expect(stateIssue(ev({ noticeRef: 'L1' }), 'rejected')).toBe('not-notified');
  });
});

describe('late activities and answers', () => {
  const fact = (o: Partial<ActivityFact>): ActivityFact => ({ id: 'x', code: '1.1', name: 'Foundations', milestone: false, responsible: null, status: 'in-progress', baselineFinish: '2026-10-10', actualFinish: null, forecastFinish: null, critical: true, totalFloat: 0, ...o });
  it('finished late by the actual finish; late now to the analysis date; on time or no baseline left out', () => {
    const facts = [fact({ id: 'a', status: 'done', actualFinish: '2026-10-15' }), fact({ id: 'b' }), fact({ id: 'c', status: 'done', actualFinish: '2026-10-09' }), fact({ id: 'e', status: 'done', actualFinish: '2026-10-10' }), fact({ id: 'd', baselineFinish: null }), fact({ id: 'm', milestone: true, baselineFinish: '2026-11-01' })];
    const out = lateActivities(facts, [], '2026-11-05', 14);
    expect(out.map((x) => [x.id, x.done, x.days])).toEqual([['m', false, 4], ['b', false, 26], ['a', true, 5]]);
    expect(out[0]!.missing).toEqual(['no-cause']);
  });
  it('coverage: an event with evidence and a timely notice covering half the days leaves nothing missing', () => {
    const e = { ...ev({ id: 'e1', days: 3, evidenceCount: 1, notifiedOn: '2026-10-12', noticeRef: 'L' }), activityIds: ['a'] };
    const facts = [fact({ id: 'a', status: 'done', actualFinish: '2026-10-16' })];
    expect(lateActivities(facts, [e], '2026-11-05', 14)[0]!.missing).toEqual([]);
    expect(lateActivities(facts, [{ ...e, days: 2 }], '2026-11-05', 14)[0]!.missing).toEqual(['half-covered']);
    expect(lateActivities(facts, [{ ...e, evidenceCount: 0, notifiedOn: null, noticeRef: null }], '2026-11-05', 14)[0]!.missing).toEqual(['no-evidence', 'no-notice', 'late-notice']);
  });
  it('late answers: answered after the due date or still open past it; the delay starts the day after', () => {
    const out = lateAnswers([
      { id: 'l1', number: 'O-1', subject: 'Drawings', sentOn: '2026-10-01', dueOn: '2026-10-10', answeredOn: '2026-10-17' },
      { id: 'l2', number: 'O-2', subject: 'Site', sentOn: '2026-10-01', dueOn: '2026-10-10', answeredOn: '2026-10-09' },
      { id: 'l4', number: 'O-4', subject: 'On the day', sentOn: '2026-10-01', dueOn: '2026-10-10', answeredOn: '2026-10-10' },
      { id: 'l3', number: 'O-3', subject: 'Permit', sentOn: '2026-10-01', dueOn: '2026-11-01', answeredOn: null },
    ], '2026-11-11');
    expect(out.map((x) => [x.id, x.days, x.from, x.to])).toEqual([['l3', 10, '2026-11-02', null], ['l1', 7, '2026-10-11', '2026-10-17']]);
  });
});

describe('cost heads', () => {
  const facts = { contractAmount: '1000000000', durationDays: 365, overheadPerDay: '1000000', labourCost: '200000000', certificates: [], claimableCosts: [{ amount: '1500000' }, { amount: '2500000' }] };
  const s = { ...DEFAULT_SETTINGS, headOfficePct: '7', profitPct: '8', productivityPct: '20', financeRatePct: '23' };
  it('site overhead: per day × 30.44 a month, × days ÷ 30.44; a typed monthly figure wins', () => {
    const r = claimHeads(defaultHeads(), s, facts, 30, '2026-12-01', 0).heads.find((h) => h.kind === 'site')!;
    expect(r.amount).toBe('30000000');
    const r2 = claimHeads(defaultHeads(), { ...s, siteOverheadMonthly: '60880000' }, facts, 15, '2026-12-01', 0).heads.find((h) => h.kind === 'site')!;
    expect(r2.amount).toBe('30000000');
    expect(claimHeads(defaultHeads(), s, { ...facts, overheadPerDay: null }, 30, '2026-12-01', 0).heads.find((h) => h.kind === 'site')!.missing).toBe('no-overhead');
  });
  it('head office (Hudson), profit and productivity pro rata to the original duration', () => {
    const hs = claimHeads(defaultHeads(), s, facts, 73, '2026-12-01', 0).heads;
    expect(hs.find((h) => h.kind === 'head-office')!.amount).toBe('14000000');
    expect(hs.find((h) => h.kind === 'profit')!.amount).toBe('16000000');
    expect(hs.find((h) => h.kind === 'productivity')!.amount).toBe('8000000');
    expect(claimHeads(defaultHeads(), s, { ...facts, durationDays: null }, 73, '2026-12-01', 0).heads.find((h) => h.kind === 'head-office')!.missing).toBe('no-duration');
    expect(claimHeads(defaultHeads(), s, { ...facts, labourCost: null }, 73, '2026-12-01', 0).heads.find((h) => h.kind === 'productivity')!.missing).toBe('no-labour');
  });
  it('documented costs sum the claimable entries; before the flag exists the head waits, never zero by silence', () => {
    expect(claimHeads(defaultHeads(), s, facts, 1, '2026-12-01', 0).heads.find((h) => h.kind === 'costs')!.amount).toBe('4000000');
    expect(claimHeads(defaultHeads(), s, { ...facts, claimableCosts: null }, 1, '2026-12-01', 0).heads.find((h) => h.kind === 'costs')!.missing).toBe('claimable-pending');
  });
  it('a manual head without a value says so; gross counts only the heads that are on', () => {
    const r = claimHeads(defaultHeads(), s, facts, 30, '2026-12-01', 0);
    expect(r.heads.find((h) => h.kind === 'idle')!.missing).toBe('value-missing');
    const heads = defaultHeads().map((h) => h.kind === 'idle' ? { ...h, value: '5000000' } : h.kind === 'profit' ? { ...h, on: false } : h);
    const g = claimHeads(heads, s, facts, 73, '2026-12-01', 0);
    /* site 73 000 000 + finance 0 + costs 4 000 000 + productivity 8 000 000 + head office 14 000 000 + idle 5 000 000 */
    expect(g.gross).toBe('104000000');
    expect(claimTotals(g.gross, [{ amount: '4000000' }], 0)).toEqual({ gross: '104000000', deductions: '4000000', net: '100000000' });
  });
  it('finance cost: late receipts by their own days, the open balance to the analysis date, at the daily rate', () => {
    const r = financeCost([
      { ref: 'C1', net: '365000000', certifiedOn: '2026-09-01', receipts: [{ date: '2026-10-11', amount: '165000000' }, { date: '2026-12-31', amount: '100000000' }] },
      { ref: 'C2', net: '0', certifiedOn: '2026-10-01', receipts: [] },
    ], 30, '10', '2026-11-01');
    /* due 2026-10-01; 165 000 000 × 10 days and the 200 000 000 open × 31 days at 10 % / 365 */
    expect(r.rows).toHaveLength(1);
    expect(r.rows[0]).toMatchObject({ due: '2026-10-01', received: '165000000', open: '200000000', lateDays: 31 });
    expect(r.total.toDecimalPlaces(0).toString()).toBe(String(Math.round(165000000 * 10 * 0.1 / 365 + 200000000 * 31 * 0.1 / 365)));
    expect(financeCost([{ ref: 'C1', net: '100', certifiedOn: '2026-09-01', receipts: [{ date: '2026-09-15', amount: '100' }] }], 30, '10', '2026-12-01').total.toString()).toBe('0');
  });
});
