/* F-015/F-052 delay and loss claim, development only, synthetic data only: the claim of contract C-A with the real
   domain rules (@pax/domain delay-claim.ts) over a faked storage. Sources: one confirmed stoppage, one discrepancy sent
   to claim, one late answer of the client, schedule facts with a late milestone and a late activity. Reset:
   POST /__e2e/claim/reset. Last bodies: GET /__mock/claim-last. */
import { dom } from './mock-incident-scenario.mjs';

const CA = 'c0000000-0000-7000-8000-0000000000a1';
const AS_OF = '2026-11-20';
const ACTS = [
  { id: 'a-found', code: '2.1', name: 'فونداسیون‌ها', milestone: false, responsible: 'contractor', status: 'done', baselineFinish: '2026-09-30', actualFinish: '2026-10-14', forecastFinish: '2026-10-14', critical: true, totalFloat: 0 },
  { id: 'a-steel', code: '2.2', name: 'نصب اسکلت فلزی', milestone: false, responsible: 'contractor', status: 'in-progress', baselineFinish: '2026-11-10', actualFinish: null, forecastFinish: '2026-12-05', critical: true, totalFloat: 0 },
  { id: 'a-ms', code: 'M3', name: 'تحویل نقشه‌های تأییدشده', milestone: true, responsible: 'employer', status: 'not-started', baselineFinish: '2026-11-01', actualFinish: null, forecastFinish: '2026-11-25', critical: false, totalFloat: 6 },
  { id: 'a-paint', code: '3.1', name: 'رنگ‌آمیزی', milestone: false, responsible: 'contractor', status: 'not-started', baselineFinish: '2026-12-20', actualFinish: null, forecastFinish: '2026-12-20', critical: false, totalFloat: 12 },
];
const SOURCES = {
  stoppage: [{ key: 'stp-1', ref: 'A-STP-004', title: 'تحویل‌نشدن زمین بخش شرقی', cause: 'client', from: '2026-10-01', to: '2026-10-10', activityIds: ['a-found'] }],
  discrepancy: [{ key: 'dr-9:ch-1', ref: 'A-DR-0091', title: 'کسر احجام خاک‌برداری', date: '2026-10-20' }],
  letter: [{ key: 'lt-5', ref: 'OUT-1405-055', title: 'درخواست تأیید نقشه‌های اجرایی', dueOn: '2026-10-25', answeredOn: '2026-11-04' }],
};
let S; let last;
const body = (raw) => { try { return JSON.parse(raw || '{}'); } catch { return {}; } };
const problem = (status, slug, title) => [status, { type: `https://pax/problems/${slug}`, title, status, slug, errors: [{ path: 'x', message: slug }] }];

function fresh() {
  S = { seq: 0, events: [], version: 0, settings: { ...dom.DEFAULT_SETTINGS, headOfficePct: '7', financeRatePct: '20' }, heads: dom.defaultHeads(), deductions: [], text: { number: null, date: null, intro: null, conclusion: null, submittedOn: null, submittedRef: null } };
  last = { create: null, update: null, state: null, save: null, submit: null, source: null };
}
fresh();

function evOf(x) {
  const days = dom.eventDays(x.from, x.to, AS_OF);
  const known = x.activityIds.map((id) => ACTS.find((a) => a.id === id)).filter(Boolean);
  const critical = known.length ? dom.criticalOf(known) : (x.criticalManual ?? 'unknown');
  return { ...x, days, critical, evidenceCount: x.evidence.length };
}
function view() {
  const events = S.events.map(evOf);
  const summary = dom.claimSummary(events, S.settings.noticeDays, AS_OF);
  const certs = [{ ref: 'C-A/1', net: '1080', certifiedOn: '2026-07-10', receipts: [{ date: '2026-09-20', amount: '1080' }] }];
  const heads = dom.claimHeads(S.heads, S.settings, { contractAmount: '10000', durationDays: 365, overheadPerDay: '20', labourCost: '3000', certificates: certs, claimableCosts: null }, summary.compensableDays, AS_OF, 0);
  const late = dom.lateActivities(ACTS, events, AS_OF, S.settings.noticeDays);
  const used = new Set(S.events.map((e) => e.sourceKey).filter(Boolean));
  const ans = dom.lateAnswers(SOURCES.letter.map((l) => ({ id: l.key, number: l.ref, subject: l.title, sentOn: null, dueOn: l.dueOn, answeredOn: l.answeredOn })), AS_OF);
  return {
    contract: { id: CA, code: 'C-A', title: 'قرارداد اصلی ساختمان', partyName: 'کارفرمای نمونه', currency: 'IRR', ceiling: '10000', startsOn: '2026-01-01', endsOn: '2026-12-31', durationDays: 365, decimals: 0, projectId: 'p1' },
    asOf: AS_OF, settings: S.settings, version: S.version, text: S.text,
    events: events.map((e) => ({ ...e, net: dom.netOf(e), noticeDue: dom.noticeDue(e, S.settings.noticeDays), noticeLate: dom.noticeLate(e, S.settings.noticeDays, AS_OF),
      activities: e.activityIds.map((id) => { const a = ACTS.find((y) => y.id === id); return { id, code: a?.code ?? '?', name: a?.name ?? '', critical: !!a?.critical }; }) })),
    summary, heads: heads.heads, totals: dom.claimTotals(heads.gross, S.deductions, 0), deductions: S.deductions,
    finance: dom.financeCost(certs, S.settings.payDays, S.settings.financeRatePct, AS_OF).rows,
    late: { finished: late.filter((x) => x.done && !x.milestone), open: late.filter((x) => !x.done && !x.milestone), milestones: late.filter((x) => x.milestone) },
    schedule: { dataDate: AS_OF, hasBaseline: true, activities: ACTS.map((a) => ({ id: a.id, code: a.code, name: a.name })), costsShown: true, costCurrencyOk: true },
    candidates: {
      stoppages: SOURCES.stoppage.filter((s) => !used.has(`stoppage:${s.key}`)).map((s) => ({ key: s.key, ref: s.ref, title: s.title, cause: s.cause, from: s.from, to: s.to, days: dom.eventDays(s.from, s.to, AS_OF) })),
      discrepancies: SOURCES.discrepancy.filter((d) => !used.has(`discrepancy:${d.key}`)),
      letters: ans.filter((l) => !used.has(`letter:${l.id}`)).map((l) => ({ key: l.id, ref: l.number, title: l.subject, dueOn: l.dueOn, answeredOn: l.answeredOn, days: l.days })),
      activities: late.filter((x) => !x.events.length && !used.has(`activity:${x.id}`)).map((x) => ({ key: x.id, ref: x.code, title: x.name, days: x.days, milestone: x.milestone })),
    },
    can: { manage: true },
  };
}
function insert(b, src) {
  S.seq += 1;
  const notified = !!(b.notifiedOn || (b.noticeRef ?? '').trim());
  const e = { id: `ev-${S.seq}`, code: `DL-${String(S.seq).padStart(2, '0')}`, title: b.title, description: b.description ?? null, source: src.source, sourceKey: src.key, sourceRef: src.ref, cause: b.cause, entitlement: b.entitlement ?? dom.defaultEntitlement(b.cause),
    activityIds: b.activityIds ?? [], criticalManual: b.criticalManual ?? null, from: b.from, to: b.to ?? null, eotRequested: b.eotRequested ?? null, concurrentDays: b.concurrentDays ?? 0, eotApproved: null,
    notifiedOn: b.notifiedOn ?? null, noticeRef: b.noticeRef ?? null, archiveRef: b.archiveRef ?? null, inClaim: b.inClaim ?? true, state: notified ? 'notified' : 'draft', version: 1, decidedOn: null, decisionRef: null, evidence: [] };
  S.events.push(e);
  return e;
}

export function claimRoutes() {
  return [
    ['POST', /^\/__e2e\/claim\/reset$/, () => { fresh(); return [204, null]; }],
    ['GET', /^\/__mock\/claim-last$/, () => [200, last]],
    ['GET', new RegExp(`^/contracts/${CA}/claim(\\?|$)`), () => [200, view()]],
    ['PUT', new RegExp(`^/contracts/${CA}/claim$`), (u, raw) => { const b = body(raw); last.save = b; if (b.expectedVersion !== S.version) return problem(409, 'version-conflict', 'Changed meanwhile'); S.settings = b.settings; S.heads = b.heads; S.deductions = b.deductions; S.text = { ...S.text, number: b.number ?? null, date: b.date ?? null, intro: b.intro ?? null, conclusion: b.conclusion ?? null }; S.version += 1; return [204, null]; }],
    ['POST', new RegExp(`^/contracts/${CA}/claim/submit$`), (u, raw) => {
      const b = body(raw); last.submit = b;
      const ready = S.events.filter((e) => e.state === 'notified' && e.inClaim && e.entitlement !== 'none');
      if (!ready.length) return problem(422, 'nothing-to-submit', 'No notified event');
      ready.forEach((e) => { e.state = 'submitted'; e.version += 1; }); S.text.submittedOn = b.submittedOn; S.text.submittedRef = b.ref; S.version += 1;
      return [200, { submitted: ready.length }];
    }],
    ['POST', new RegExp(`^/contracts/${CA}/claim/events/from-source$`), (u, raw) => {
      const b = body(raw); last.source = b;
      const key = `${b.source}:${b.key}`;
      if (S.events.some((e) => e.sourceKey === key)) return problem(409, 'already-used', 'Used');
      if (b.source === 'stoppage') { const s = SOURCES.stoppage.find((x) => x.key === b.key); return [201, insert({ title: s.title, cause: s.cause, from: s.from, to: s.to, activityIds: s.activityIds }, { source: 'stoppage', key, ref: s.ref })]; }
      if (b.source === 'discrepancy') { const d = SOURCES.discrepancy.find((x) => x.key === b.key); return [201, insert({ title: d.title, cause: 'client', from: d.date, to: d.date }, { source: 'discrepancy', key, ref: d.ref })]; }
      if (b.source === 'letter') { const l = SOURCES.letter.find((x) => x.key === b.key); return [201, insert({ title: l.title, cause: 'client', from: dom.claimAddDays(l.dueOn, 1), to: l.answeredOn }, { source: 'letter', key, ref: l.ref })]; }
      const a = ACTS.find((x) => x.id === b.key);
      return [201, insert({ title: a.name, cause: a.responsible === 'employer' ? 'client' : 'contractor', from: dom.claimAddDays(a.baselineFinish, 1), to: a.actualFinish, activityIds: [a.id] }, { source: 'activity', key, ref: a.code })];
    }],
    ['POST', new RegExp(`^/contracts/${CA}/claim/events$`), (u, raw) => { const b = body(raw); last.create = b; return [201, insert(b, { source: 'manual', key: null, ref: null })]; }],
    ['PUT', /^\/contracts\/claim\/events\/[^/]+$/, (u, raw) => {
      const b = body(raw); last.update = b; const e = S.events.find((x) => u.endsWith(`/${x.id}`)); if (!e) return problem(404, 'not-found', 'Not found');
      if (b.expectedVersion !== e.version) return problem(409, 'version-conflict', 'Changed meanwhile');
      const notified = !!(b.notifiedOn || (b.noticeRef ?? '').trim());
      Object.assign(e, { title: b.title, description: b.description ?? null, cause: b.cause, entitlement: b.entitlement ?? e.entitlement, activityIds: b.activityIds ?? [], criticalManual: b.criticalManual ?? null, from: b.from, to: b.to ?? null, eotRequested: b.eotRequested ?? null, concurrentDays: b.concurrentDays ?? 0,
        notifiedOn: b.notifiedOn ?? null, noticeRef: b.noticeRef ?? null, archiveRef: b.archiveRef ?? null, inClaim: b.inClaim ?? true, state: e.state === 'draft' && notified ? 'notified' : e.state === 'notified' && !notified ? 'draft' : e.state, version: e.version + 1 });
      return [204, null];
    }],
    ['POST', /^\/contracts\/claim\/events\/[^/]+\/state$/, (u, raw) => {
      const b = body(raw); last.state = b; const e = S.events.find((x) => u.includes(`/${x.id}/`)); if (!e) return problem(404, 'not-found', 'Not found');
      const issue = dom.stateIssue(evOf({ ...e, eotApproved: b.eotApproved ?? e.eotApproved }), b.state);
      if (issue) return problem(422, issue, 'Not now');
      const decided = ['accepted', 'partial', 'rejected'].includes(b.state);
      Object.assign(e, { state: b.state, eotApproved: b.state === 'rejected' ? 0 : decided ? b.eotApproved : e.eotApproved, decidedOn: decided ? b.decidedOn : null, decisionRef: decided ? b.decisionRef : null, version: e.version + 1 });
      return [204, null];
    }],
    ['DELETE', /^\/contracts\/claim\/events\/[^/]+$/, (u) => { const e = S.events.find((x) => u.endsWith(`/${x.id}`)); if (!e || e.state !== 'draft') return problem(409, 'invalid-state', 'Only a recorded event'); S.events = S.events.filter((x) => x !== e); return [204, null]; }],
  ];
}
