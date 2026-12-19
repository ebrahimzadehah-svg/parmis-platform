/* Iranian payroll (ADR-097), development only, synthetic people only, with the real engine (@pax/domain payroll-ir.ts)
   and the real rules pack the library imports (apps/api/src/library-content/legal-ir-payroll.json). The role is switched
   with POST /__e2e/pay/role {role: 'officer' | 'approver' | 'employee'}: the officer prepares as the signed-in user, the
   approver approves as another person, the employee holds no payroll right. Reset: POST /__e2e/pay/reset. */
import { readFileSync } from 'node:fs';
import { dom } from './mock-incident-scenario.mjs';

const PACK = JSON.parse(readFileSync(new URL('../../apps/api/src/library-content/legal-ir-payroll.json', import.meta.url), 'utf8'));
const LE = '0193aaaa-0000-7000-8000-0000000000f1';
const U1 = '0193aaaa-0000-7000-8000-0000000000a1'; const U2 = '0193aaaa-0000-7000-8000-0000000000a2';
const M = 'P1405-09';
let S; let seq;
const nid = (p) => `${p}-${(++seq).toString().padStart(4, '0')}`;
const body = (raw) => { try { return JSON.parse(raw || '{}'); } catch { return {}; } };
const problem = (status, slug, title, issues = []) => [status, { type: `https://pax/problems/${slug}`, title, status, slug, errors: issues.map((m) => ({ path: m, message: m })) }];
const terms = (o) => ({ dailyWage: '5541850', seniorityDaily: '0', housing: null, food: null, marriage: null, married: false, children: 0, hardWork: false, shift: 'none', taxReduction: 'none', items: [], ...o });
function fresh() {
  seq = 0;
  S = {
    role: 'officer', overrides: [], elements: [], extras: [], settings: { penaltyDeduct: false },
    employees: [
      { id: 'e-a', name: 'کارگر نمونه الف', hire: '2025-01-01', end: null, status: 'active', ref: 'emp:e-a' },
      { id: 'e-j', name: 'کارگر نمونه ج', hire: '2024-01-01', end: '2026-12-06', status: 'ended', ref: 'emp:e-j' },
      { id: 'e-t', name: 'تکنسین نمونه', hire: '2025-06-01', end: null, status: 'active', ref: 'emp:e-t' },
      { id: 'e-me', name: 'مدیر نمونه', hire: '2024-01-01', end: null, status: 'active', ref: U1 },
    ],
    decrees: [
      { id: 'd-a', employeeId: 'e-a', no: 1, validFrom: '2026-03-21', validTo: null, state: 'issued', contractType: 'permanent', terms: terms({ married: true, children: 2 }), insuranceNo: '11111111', nationalId: '0012345678', workshopCode: '1234567890', contractRef: null, preparedBy: U2, issuedBy: U1 },
      { id: 'd-j', employeeId: 'e-j', no: 1, validFrom: '2026-03-21', validTo: null, state: 'issued', contractType: 'fixed-term', terms: terms({ married: true, children: 2 }), insuranceNo: '22222222', nationalId: null, workshopCode: '1234567890', contractRef: 'C-1405-07', preparedBy: U2, issuedBy: U1 },
      { id: 'd-t', employeeId: 'e-t', no: 1, validFrom: '2026-09-23', validTo: null, state: 'draft', contractType: 'permanent', terms: terms({ dailyWage: '7000000', seniorityDaily: '166667' }), insuranceNo: '33333333', nationalId: null, workshopCode: '1234567890', contractRef: null, preparedBy: U1, issuedBy: null },
    ],
    /* the HR month certified for payroll: Azar 1405, 30 days */
    sheets: { 'e-a': { worked: 25, hours: 200, restDayHours: 0, absent: 0, sick: 0, leave: 0, mission: 0, off: 5, unrecorded: 0, conflicts: 0 }, 'e-j': { worked: 12, hours: 96, restDayHours: 0, absent: 0, sick: 0, leave: 0, mission: 0, off: 3, unrecorded: 0, conflicts: 0, notEmployed: 15 }, 'e-t': { worked: 25, hours: 200, restDayHours: 0, absent: 0, sick: 0, leave: 0, mission: 0, off: 5, unrecorded: 0, conflicts: 0 } },
    rotations: {}, locks: [M], runs: [], slips: [], checks: [], inputs: [], settlements: [], access: [],
  };
}
fresh();
const actor = () => (S.role === 'approver' ? U2 : U1);
const can = () => ({ view: S.role !== 'employee', prepare: S.role === 'officer', approve: S.role === 'approver', rules: S.role === 'officer' });
const book = () => dom.ruleBook(PACK, S.overrides);
const elements = () => [...PACK.elements, ...dom.PAYROLL_SYSTEM_ELEMENTS, ...S.elements];
const emp = (id) => S.employees.find((e) => e.id === id);
const sha = (v) => { let h = 0; const s = JSON.stringify(v); for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return (h >>> 0).toString(16).padStart(8, '0').repeat(8); };
const log = (action, runId = null, employeeId = null) => S.access.unshift({ viewer: actor(), action, runId, employeeId, at: new Date().toISOString() });

function gather(key, kind) {
  const p = dom.payPeriodOf(key);
  const yr = dom.persianYear(p.year);
  const out = [];
  for (const e of S.employees) {
    const ds = S.decrees.filter((d) => d.employeeId === e.id && d.state === 'issued' && d.validFrom <= (kind === 'eidi' ? yr.to : p.to)).map((d) => ({ ...d.terms, id: d.id, validFrom: d.validFrom, validTo: d.validTo, row: d }));
    if (!ds.length) continue;
    const last = ds[ds.length - 1];
    const employment = { from: e.hire, to: e.end };
    if (kind === 'eidi') {
      const segs = dom.decreeSegments(ds, yr.from, yr.to, employment);
      const worked = segs.reduce((a, g) => a + g.days, 0);
      if (!worked) continue;
      const base = String(Number(last.dailyWage) + Number(last.seniorityDaily));
      const x = dom.eidiIr(book(), p.to, { baseDaily: base, workedDays: worked, yearDays: yr.days });
      const el = elements().find((z) => z.code === 'eidi');
      out.push({ e, result: { lines: [{ code: 'eidi', kind: 'earning', label: el.label, amount: x.amount, insurable: false, taxable: true, role: el.role, segment: null, why: x.why }], totals: { gross: x.amount, net: x.amount, tax: '0', taxable: x.taxable, ssEmployee: '0', ssEmployer: '0', unemployment: '0', hardWork: '0', insuranceBase: '0', employerCost: x.amount, eidiAccrual: '0', severanceAccrual: '0', ssoDeduction: '0', deductions: '0', insurable: '0' }, days: { month: yr.days, wage: worked, segments: [] }, ytd: { taxable: x.taxable, tax: '0', months: 0 }, checks: [], rules: x.why.rules, alloc: [], insuranceNo: last.row.insuranceNo, workshopCode: last.row.workshopCode, nationalId: last.row.nationalId, dailyWage: last.dailyWage, name: e.name, employeeId: e.id } });
      continue;
    }
    const sum = S.sheets[e.id];
    if (!sum) { out.push({ e, result: null }); continue; }
    const mine = S.inputs.filter((i) => i.period === key && i.employeeId === e.id);
    const num = (c) => Number(mine.find((i) => i.code === c)?.amount ?? 0);
    const prevSlip = S.slips.filter((s) => s.employeeId === e.id && S.runs.find((r) => r.id === s.runId && r.kind === 'monthly' && r.period < key && ['approved', 'posted'].includes(r.state))).pop();
    const res = dom.payrollMonthIr(book(), {
      period: { key, from: p.from, to: p.to, days: p.days }, yearDays: yr.days, employment, decrees: ds,
      attendance: { worked: sum.worked, absent: sum.absent, sick: sum.sick, unrecorded: sum.unrecorded, restDayHours: sum.restDayHours },
      variable: { overtimeHours: num('overtime-hours'), nightHours: num('night-hours'), items: [...mine.filter((i) => !i.code.endsWith('-hours')).map((i) => ({ code: i.code, amount: i.amount })), ...S.extras.filter((x) => x.employeeId === e.id && (x.code !== 'penalty' || S.settings.penaltyDeduct))] },
      ytd: { taxable: '0', tax: '0', months: 0 }, previousNet: prevSlip?.result.totals.net ?? null, insuranceNo: last.row.insuranceNo,
    }, elements());
    out.push({ e, result: { ...res, alloc: [], insuranceNo: last.row.insuranceNo, workshopCode: last.row.workshopCode, nationalId: last.row.nationalId, contractRef: last.row.contractRef, dailyWage: last.dailyWage, name: e.name, employeeId: e.id } });
  }
  return { out, hash: sha({ out: out.map((o) => o.result?.totals ?? null), inputs: S.inputs, decrees: S.decrees.map((d) => [d.id, d.state]), overrides: S.overrides }) };
}

const TOTAL_KEYS = ['gross', 'net', 'ssEmployee', 'ssEmployer', 'unemployment', 'hardWork', 'tax', 'employerCost', 'insuranceBase', 'eidiAccrual', 'severanceAccrual', 'taxable'];
function runView(r) {
  const c = can();
  return { id: r.id, legalEntityId: LE, period: r.period, kind: r.kind, state: r.state, calcNo: r.calcNo, rules: { key: 'legal.ir-payroll', version: 1, hash: 'a'.repeat(64) }, engine: dom.PAYROLL_ENGINE_VERSION, inputHash: r.inputHash,
    people: r.totals.people, blocking: r.totals.blocking, warnings: r.totals.warnings, totals: c.view ? Object.fromEntries(TOTAL_KEYS.map((k) => [k, r.totals[k]])) : null,
    preparedBy: r.preparedBy, preparedAt: r.preparedAt, submittedBy: r.submittedBy ?? null, approvedBy: r.approvedBy ?? null, approvedAt: r.approvedAt ?? null, postedAt: r.postedAt ?? null, voucherId: r.voucherId ?? null, returnReason: r.returnReason ?? null, draftReason: r.draftReason ?? null };
}
function facts(r) {
  const checks = S.checks.filter((c) => c.runId === r.id);
  return { state: r.state, actor: actor(), preparedBy: r.preparedBy, actorIsPaid: S.slips.some((s) => s.runId === r.id && emp(s.employeeId)?.ref === actor()), blocking: checks.filter((c) => c.severity === 'blocking').length, openWarnings: checks.filter((c) => c.severity === 'warning' && !c.acceptedBy).length, inputChanged: gather(r.period, r.kind).hash !== r.inputHash };
}
function calculate(b) {
  if (!can().prepare) return problem(403, 'permission-denied', 'Needs hr.payroll.prepare');
  if (b.kind === 'monthly' && !S.locks.includes(b.period)) return problem(409, 'month-not-locked', 'Lock the HR month first');
  let r = S.runs.find((x) => x.period === b.period && x.kind === b.kind);
  if (r && r.state !== 'calculated') return problem(409, 'invalid-state', 'Return it first');
  const g = gather(b.period, b.kind);
  if (!g.out.length) return problem(409, 'nobody-to-pay', 'No issued decree covers this period');
  const old = r ? S.checks.filter((c) => c.runId === r.id && c.acceptedBy) : [];
  if (!r) { r = { id: nid('run'), period: b.period, kind: b.kind, calcNo: 0 }; S.runs.push(r); }
  Object.assign(r, { state: 'calculated', calcNo: r.calcNo + 1, inputHash: g.hash, preparedBy: actor(), preparedAt: new Date().toISOString(), submittedBy: null, approvedBy: null });
  S.slips = S.slips.filter((s) => s.runId !== r.id); S.checks = S.checks.filter((c) => c.runId !== r.id);
  const draft = new Set();
  for (const o of g.out) {
    if (!o.result) { S.checks.push({ id: nid('chk'), runId: r.id, employeeId: o.e.id, code: 'not-certified', severity: 'blocking', params: {} }); continue; }
    S.slips.push({ id: nid('slip'), runId: r.id, employeeId: o.e.id, result: o.result });
    for (const c of o.result.checks) { if (c.code === 'draft-rule') c.params.rules.split(', ').forEach((k) => draft.add(k)); else S.checks.push({ id: nid('chk'), runId: r.id, employeeId: o.e.id, code: c.code, severity: c.severity, params: c.params }); }
  }
  if (draft.size) S.checks.push({ id: nid('chk'), runId: r.id, employeeId: null, code: 'draft-rule', severity: 'warning', params: { rules: [...draft].sort().join(', ') } });
  for (const c of S.checks.filter((x) => x.runId === r.id)) { const k = old.find((o) => o.code === c.code && o.employeeId === c.employeeId); if (k && c.severity === 'warning') Object.assign(c, { acceptedBy: k.acceptedBy, reason: k.reason }); }
  const slips = S.slips.filter((s) => s.runId === r.id);
  const checks = S.checks.filter((c) => c.runId === r.id);
  r.totals = { people: slips.length, ...Object.fromEntries(TOTAL_KEYS.map((k) => [k, String(slips.reduce((a, s) => a + Number(s.result.totals[k] ?? 0), 0))])), blocking: checks.filter((c) => c.severity === 'blocking').length, warnings: checks.filter((c) => c.severity === 'warning').length };
  return [200, { id: r.id }];
}
function detail(id) {
  const r = S.runs.find((x) => x.id === id);
  if (!r) return problem(404, 'not-found', 'Not found');
  const c = can();
  if (!c.view && !c.prepare && !c.approve) return problem(403, 'permission-denied', 'Needs a payroll right');
  log('run.view', r.id);
  const f = facts(r);
  const step = (s) => dom.checkRunStep(s, f);
  const prevRun = S.runs.filter((x) => x.kind === r.kind && x.period < r.period && ['approved', 'posted'].includes(x.state)).pop();
  return [200, {
    run: runView(r), can: c, inputChanged: r.state === 'calculated' || r.state === 'submitted' ? f.inputChanged : false,
    steps: { submit: c.prepare ? step('submit') : 'not-allowed', approve: c.approve ? step('approve') : 'not-allowed', return: (r.state === 'submitted' ? c.prepare || c.approve : c.approve) ? step('return') : 'not-allowed', post: c.approve ? step('post') : 'not-allowed' },
    slips: S.slips.filter((s) => s.runId === r.id).map((s) => ({ id: s.id, employeeId: s.employeeId, name: emp(s.employeeId).name, self: emp(s.employeeId).ref === actor(), days: s.result.days.wage,
      gross: c.view ? s.result.totals.gross : null, deductions: c.view ? String(Number(s.result.totals.gross) - Number(s.result.totals.net)) : null, net: c.view ? s.result.totals.net : null,
      previousNet: c.view && prevRun ? S.slips.find((x) => x.runId === prevRun.id && x.employeeId === s.employeeId)?.result.totals.net ?? null : null, checks: S.checks.filter((k) => k.runId === r.id && k.employeeId === s.employeeId).length })),
    checks: S.checks.filter((k) => k.runId === r.id).map((k) => ({ id: k.id, employeeId: k.employeeId, name: k.employeeId ? emp(k.employeeId).name : null, code: k.code, severity: k.severity, params: k.params, acceptedBy: k.acceptedBy ?? null, reason: k.reason ?? null })),
    inputs: S.inputs.filter((i) => i.period === r.period).map((i) => ({ employeeId: i.employeeId, name: emp(i.employeeId).name, code: i.code, amount: i.amount, reason: i.reason })),
  }];
}
function step(id, s, b) {
  const r = S.runs.find((x) => x.id === id);
  if (!r) return problem(404, 'not-found', 'Not found');
  const c = can();
  if (s === 'submit' && !c.prepare) return problem(403, 'permission-denied', 'Needs hr.payroll.prepare');
  if ((s === 'approve' || s === 'post') && !c.approve) return problem(403, 'permission-denied', 'Needs hr.payroll.approve');
  const issue = dom.checkRunStep(s, s === 'post' ? { ...facts(r), inputChanged: false } : facts(r));
  if (issue) return problem(issue === 'own-run' || issue === 'own-pay' ? 403 : 409, issue === 'state' ? 'invalid-state' : issue, issue);
  if (s === 'submit') Object.assign(r, { state: 'submitted', submittedBy: actor() });
  else if (s === 'approve') Object.assign(r, { state: 'approved', approvedBy: actor(), approvedAt: new Date().toISOString() });
  else if (s === 'post') Object.assign(r, { state: 'posted', postedAt: new Date().toISOString(), voucherId: nid('v') });
  else Object.assign(r, { state: 'calculated', submittedBy: null, approvedBy: null, returnReason: b.reason ?? '' });
  return [204, null];
}
function decreeView(d) {
  const c = can(); const e = emp(d.employeeId); const me = actor();
  return { id: d.id, employeeId: d.employeeId, personRef: e.ref, name: e.name, legalEntityId: LE, no: d.no, validFrom: d.validFrom, validTo: d.validTo, state: d.state, contractType: d.contractType, terms: c.view ? d.terms : null, insuranceNo: c.view ? d.insuranceNo : null, nationalId: c.view ? d.nationalId : null, workshopCode: d.workshopCode, contractRef: d.contractRef, note: null,
    preparedBy: d.preparedBy, issuedBy: d.issuedBy, issuedAt: null, canIssue: c.approve && d.state === 'draft' && d.preparedBy !== me && e.ref !== me, canCancel: (c.prepare || c.approve) && d.state === 'draft' };
}
function settlementCompute(b) {
  const e = emp(b.employeeId);
  const ds = S.decrees.filter((d) => d.employeeId === b.employeeId && d.state === 'issued' && d.validFrom <= b.endDate);
  const last = ds[ds.length - 1];
  if (!last) return null;
  const base = String(Number(last.terms.dailyWage) + Number(last.terms.seniorityDaily));
  const yk = dom.payPeriodOf(dom.periodKeyOf(b.endDate, 'persian')); const yr = dom.persianYear(yk.year);
  const from = e.hire > yr.from ? e.hire : yr.from;
  const worked = Math.round((Date.parse(`${b.endDate}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000) + 1;
  const eidiPaid = S.slips.some((s) => s.employeeId === e.id && S.runs.find((r) => r.id === s.runId && r.kind === 'eidi' && ['approved', 'posted'].includes(r.state)));
  const years = dom.serviceYears(e.hire, b.endDate);
  const result = dom.settlementIr(book(), b.endDate, { baseDaily: base, years, leaveDays: b.leaveDays, eidi: { workedDays: worked, yearDays: yr.days, paid: eidiPaid }, ytd: { taxable: '0', tax: '0', months: 0 }, taxReduction: last.terms.taxReduction, deductions: b.deductions.map((d) => ({ code: d.label, amount: d.amount })) });
  return { result, inputs: { baseDaily: base, years, hire: e.hire, workedDays: worked, yearDays: yr.days, eidiPaid, leaveDays: b.leaveDays, deductions: b.deductions, decreeNo: last.no, employeeEnded: e.status === 'ended' ? e.end : null } };
}
const settlementView = (x) => { const c = can(); const me = actor(); return { ...x, result: c.view ? x.result : null, canApprove: c.approve && x.state === 'draft' && x.preparedBy !== me, canPost: c.approve && x.state === 'approved', canCancel: (c.prepare || c.approve) && x.state === 'draft' }; };

export const payrollPerms = ['hr.payroll.view-salaries', 'hr.payroll.prepare', 'hr.payroll.approve', 'hr.payroll.rules'];
export function payrollRoutes() {
  const list = (u) => new URLSearchParams(u.split('?')[1] ?? '');
  return [
    ['POST', /^\/__e2e\/pay\/role$/, (_u, raw) => { S.role = body(raw).role ?? 'officer'; return [204, null]; }],
    ['POST', /^\/__e2e\/pay\/reset$/, () => { fresh(); return [204, null]; }],
    /* F-077: what the server gathers from loans and approved forms, given directly to the mock */
    ['POST', /^\/__e2e\/pay\/extras$/, (_u, raw) => { S.extras = body(raw).items ?? []; return [204, null]; }],
    ['POST', /^\/hr\/payroll\/settings$/, (_u, raw) => { S.settings = { penaltyDeduct: !!body(raw).penaltyDeduct }; return [204, null]; }],
    /* F-071: rotations (the attendance side is checked by the server selftest) */
    ['GET', /^\/hr\/rotations\?/, () => [200, { people: S.employees.filter((e) => e.status === 'active').map((e) => ({ ref: e.ref, name: e.name, current: S.rotations[e.ref] ?? null, history: S.rotations[e.ref] ? [S.rotations[e.ref]] : [] })) }]],
    ['PUT', /^\/hr\/rotations$/, (_u, raw) => { const b = body(raw); if (S.locks.some((k) => dom.payPeriodOf(k).to >= b.from)) return problem(409, 'month-locked', 'A month from this day on is locked'); S.rotations[b.ref] = b.workDays ? { from: b.from, to: null, workDays: b.workDays, restDays: b.restDays } : null; return [204, null]; }],
    ['GET', /^\/hr\/months\/calendar$/, () => [200, { calendar: 'persian', current: M }]],
    ['GET', /^\/hr\/payroll\/entities$/, () => [200, { items: S.role === 'employee' ? [] : [{ id: LE, name: 'شرکت نمونه ایران', country: 'IR', can: can() }], rules: { versionNo: 1, validity: 'source-read' }, hasOther: false }]],
    ['GET', /^\/hr\/payroll\/rules$/, () => [200, { key: 'legal.ir-payroll', versionNo: 1, validity: 'source-read', hash: 'a'.repeat(64), rules: PACK.rules, elements: elements(), overrides: S.overrides, canRules: can().rules, settings: S.settings }]],
    ['POST', /^\/hr\/payroll\/rules\/override$/, (_u, raw) => { const b = body(raw); S.overrides = [...S.overrides.filter((o) => !(o.key === b.key && o.validFrom === b.validFrom)), b]; return [204, null]; }],
    ['POST', /^\/hr\/payroll\/elements$/, (_u, raw) => { const b = body(raw); S.elements = [...S.elements.filter((e) => e.code !== b.code), { code: b.code, label: b.label, kind: b.kind, insurable: b.insurable, taxable: b.taxable, role: b.role }]; return [204, null]; }],
    ['GET', /^\/hr\/payroll\/decrees(\?|$)/, () => { if (S.role === 'employee') return problem(403, 'permission-denied', 'Needs a payroll right'); return [200, { items: S.decrees.map(decreeView).sort((a, b) => a.name.localeCompare(b.name) || b.no - a.no), can: can(), employees: S.employees.map((e) => ({ id: e.id, name: e.name, status: e.status })) }]; }],
    ['POST', /^\/hr\/payroll\/decrees\/check$/, (_u, raw) => { const b = body(raw); try { return [200, { issues: dom.checkDecree(book(), { ...b, validTo: b.validTo ?? null }), minimum: book().value('ir.min-daily-wage', b.validFrom).v.toFixed(0) }]; } catch { return [200, { issues: ['dates'], minimum: null }]; } }],
    ['POST', /^\/hr\/payroll\/decrees\/solve$/, (_u, raw) => {
      const b = body(raw);
      if (!can().prepare) return problem(403, 'permission-denied', 'Needs hr.payroll.prepare');
      const base = { dailyWage: b.dailyWage ?? null, seniorityDaily: b.seniorityDaily, housing: b.housing, food: b.food, marriage: b.marriage, married: b.married, children: b.children, hardWork: b.hardWork, shift: b.shift, taxReduction: b.taxReduction, items: b.items ?? [] };
      return [200, dom.solveDecreeFromNet(book(), elements(), { agreedNet: b.agreedNet, validFrom: b.validFrom, residual: b.residual, itemCode: b.itemCode ?? null, base })];
    }],
    ['POST', /^\/hr\/payroll\/decrees$/, (_u, raw) => {
      const b = body(raw);
      if (!can().prepare) return problem(403, 'permission-denied', 'Needs hr.payroll.prepare');
      const issues = dom.checkDecree(book(), { ...b, validTo: b.validTo ?? null });
      if (issues.length) return problem(400, 'decree-floor', 'Below the legal floor', issues);
      const no = S.decrees.filter((d) => d.employeeId === b.employeeId).length + 1;
      const d = { id: nid('dec'), employeeId: b.employeeId, no, validFrom: b.validFrom, validTo: b.validTo ?? null, state: 'draft', contractType: b.contractType, terms: terms({ dailyWage: b.dailyWage, seniorityDaily: b.seniorityDaily, housing: b.housing, food: b.food, marriage: b.marriage, married: b.married, children: b.children, hardWork: b.hardWork, shift: b.shift, taxReduction: b.taxReduction, items: b.items ?? [], agreedNet: b.agreedNet ?? null, residual: b.residual ?? null }), insuranceNo: b.insuranceNo, nationalId: b.nationalId, workshopCode: b.workshopCode, contractRef: b.contractRef, preparedBy: actor(), issuedBy: null };
      S.decrees.push(d); return [200, { id: d.id, no }];
    }],
    ['POST', /^\/hr\/payroll\/decrees\/[^/]+\/issue$/, (u) => {
      const d = S.decrees.find((x) => x.id === u.split('/')[4]);
      if (!can().approve) return problem(403, 'permission-denied', 'Needs hr.payroll.approve');
      if (d.preparedBy === actor()) return problem(403, 'permission-denied', 'Whoever wrote a decree does not issue it');
      d.state = 'issued'; d.issuedBy = actor(); return [204, null];
    }],
    ['POST', /^\/hr\/payroll\/decrees\/[^/]+\/cancel$/, (u) => { const d = S.decrees.find((x) => x.id === u.split('/')[4]); d.state = 'cancelled'; return [204, null]; }],
    ['GET', /^\/hr\/payroll\/runs\?/, () => {
      const c = can();
      if (!c.view && !c.prepare && !c.approve) return problem(403, 'permission-denied', 'Needs a payroll right');
      return [200, { can: c, items: [...S.runs].sort((a, b) => b.period.localeCompare(a.period)).map(runView), months: S.locks.map((m) => ({ month: m, locked: true })), connectors: dom.PAYROLL_CONNECTORS }];
    }],
    ['POST', /^\/hr\/payroll\/runs\/calculate$/, (_u, raw) => calculate(body(raw))],
    ['POST', /^\/hr\/payroll\/inputs$/, (_u, raw) => { const b = body(raw); S.inputs = [...S.inputs.filter((i) => !(i.period === b.period && i.employeeId === b.employeeId && i.code === b.code)), ...(Number(b.amount) > 0 ? [b] : [])]; return [204, null]; }],
    ['POST', /^\/hr\/payroll\/checks\/[^/]+\/accept$/, (u, raw) => { const k = S.checks.find((x) => x.id === u.split('/')[4]); if (k.severity !== 'warning') return problem(409, 'blocking', 'A blocking check is settled at its source'); Object.assign(k, { acceptedBy: actor(), reason: body(raw).reason }); if (k.code === 'draft-rule') S.runs.find((r) => r.id === k.runId).draftReason = body(raw).reason; return [204, null]; }],
    ['GET', /^\/hr\/payroll\/runs\/[^/]+\/(sso-list|tax-list)/, (u) => { const r = S.runs.find((x) => x.id === u.split('/')[4]); if (!['approved', 'posted'].includes(r?.state)) return problem(409, 'not-approved', 'Made from an approved run'); log(`list.${u.includes('sso') ? 'sso' : 'tax'}`, r.id); return [200, 'DSW_ID,DSW_ID1\n1234567890,11111111\n']; }],
    ['GET', /^\/hr\/payroll\/runs\/[^/?]+$/, (u) => detail(u.split('/')[4])],
    ['POST', /^\/hr\/payroll\/runs\/[^/]+\/(submit|approve|return|post)$/, (u, raw) => step(u.split('/')[4], u.split('/')[5], body(raw))],
    ['GET', /^\/hr\/payroll\/slips\/mine$/, () => [200, { items: S.slips.filter((s) => emp(s.employeeId).ref === actor() && ['approved', 'posted'].includes(S.runs.find((r) => r.id === s.runId).state)).map((s) => { const r = S.runs.find((x) => x.id === s.runId); return { id: s.id, period: r.period, kind: r.kind, net: s.result.totals.net, legalEntityId: LE }; }) }]],
    ['GET', /^\/hr\/payroll\/slips\/[^/]+$/, (u) => {
      const s = S.slips.find((x) => x.id === u.split('/')[4]); if (!s) return problem(404, 'not-found', 'Not found');
      const r = S.runs.find((x) => x.id === s.runId); const own = emp(s.employeeId).ref === actor() && ['approved', 'posted'].includes(r.state);
      if (!own && !can().view) return problem(404, 'not-found', 'Not found');
      log(own ? 'slip.view-own' : 'slip.view', r.id, s.employeeId);
      return [200, { id: s.id, run: { ...runView(r), totals: Object.fromEntries(TOTAL_KEYS.map((k) => [k, r.totals[k]])) }, name: emp(s.employeeId).name, employeeId: s.employeeId, result: s.result, released: ['approved', 'posted'].includes(r.state) }];
    }],
    ['GET', /^\/hr\/payroll\/access-log$/, () => [200, { items: S.access.slice(0, 200) }]],
    ['GET', /^\/hr\/payroll\/settlements\?/, () => [200, { can: can(), items: S.settlements.map(settlementView) }]],
    ['POST', /^\/hr\/payroll\/settlements\/preview$/, (_u, raw) => { const x = settlementCompute(body(raw)); return x ? [200, x] : problem(409, 'no-decree', 'No issued decree on that day'); }],
    ['POST', /^\/hr\/payroll\/settlements$/, (_u, raw) => {
      const b = body(raw); const x = settlementCompute(b); if (!x) return problem(409, 'no-decree', 'No issued decree');
      const st = { id: nid('set'), employeeId: b.employeeId, name: emp(b.employeeId).name, legalEntityId: LE, endDate: b.endDate, reason: b.reason, state: 'draft', inputs: x.inputs, result: x.result, preparedBy: actor(), approvedBy: null, voucherId: null };
      S.settlements.push(st); return [200, { id: st.id }];
    }],
    ['POST', /^\/hr\/payroll\/settlements\/[^/]+\/(approve|post|cancel)$/, (u) => {
      const st = S.settlements.find((x) => x.id === u.split('/')[4]); const a = u.split('/')[5];
      if (a === 'approve') { if (!can().approve || st.preparedBy === actor()) return problem(403, 'permission-denied', 'A second person approves'); st.state = 'approved'; st.approvedBy = actor(); }
      else if (a === 'post') { st.state = 'posted'; st.voucherId = nid('v'); } else st.state = 'cancelled';
      return [204, null];
    }],
  ];
}
