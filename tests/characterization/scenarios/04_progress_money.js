/* Weights, progress roll-up, planned vs actual percent, status, contract-item
   progress, planned / earned money, S-curve, and the "current schedule"
   (re-scheduling with the status date and actual progress). Fictional project:
   3 contract items (one with an explicit budget), 15% target margin. */
function T(id, lvl, name, o) { return Object.assign({ id, lvl, name, ms: false, d: 5, pr: [], it: '', pct: 0, as: null, af: null }, o || {}); }
const pr = (id, t, lag) => ({ id, t: t || 'FS', lag: lag || 0 });
function project(over) {
  const tasks = [
    T('P', 1, 'Project'),
    T('ENG', 2, 'Engineering'), T('E1', 3, 'Basic design', { d: 10, it: 'R1', pct: 1, as: '2026-01-03', af: '2026-01-13' }), T('E2', 3, 'Detail design', { d: 20, it: 'R1', pr: [pr('E1')], pct: 0.6, as: '2026-01-14' }),
    T('PRC', 2, 'Procurement'), T('P1', 3, 'Order', { d: 5, it: 'R2', pr: [pr('E1')], pct: 1 }), T('P2', 3, 'Manufacture (double weight)', { d: 30, it: 'R2', wf: 2, pr: [pr('P1')], pct: 0.25, as: '2026-01-20' }),
    T('CON', 2, 'Construction'), T('C1', 3, 'Civil', { d: 15, it: 'R3', pr: [pr('E2')] }), T('C2', 3, 'Install', { d: 12, it: 'R3', pr: [pr('C1'), pr('P2')] }), T('C3', 3, 'Unlinked to any item', { d: 4, pr: [pr('C2')] }),
    T('M', 2, 'Handover', { ms: true, pr: [pr('C3')] })];
  return Object.assign({ info: { start: '2026-01-03', cal: 'all', holidays: [], cpmV: 2 }, fin: { margin: 15 },
    items: [{ code: 'R1', title: 'Engineering', amount: 1200 }, { code: 'R2', title: 'Procurement', amount: 9000, budget: 7000 }, { code: 'R3', title: 'Construction', amount: 3800 }],
    tasks, baseline: null, cals: [] }, over || {});
}
function view(R) {
  const r4 = x => x == null ? null : Math.round(x * 1e6) / 1e6;
  return { asOf: dn2iso(R.asOf), planEnd: dn2iso(R.end), forecastEnd: R.fcEnd == null ? null : dn2iso(R.fcEnd),
    nodes: R.T.map((t, i) => { const c = R.C[i]; return { id: t.id, sum: c.sum, es: dn2iso(c.es), ef: dn2iso(c.ef), bs: dn2iso(c.bs), bf: dn2iso(c.bf), w: r4(c.w), wc: r4(c.wc), wd: c.wd, eff: r4(c.eff), plan: r4(c.plan), slip: r4(c.slip), st: c.st,
      xs: c.xs == null ? null : dn2iso(c.xs), xf: c.xf == null ? null : dn2iso(c.xf), xtf: c.xtf == null ? null : c.xtf, xcrit: !!c.xcrit }; }),
    planned: (m => ({ rev: r4(m.rev), cost: r4(m.cost) }))(planMoney(R, R.asOf)), earned: (m => ({ rev: r4(m.rev), cost: r4(m.cost) }))(earnedMoney(R)),
    items: (m => { const o = {}; m.forEach((v, k) => { o[k] = { amount: v.amount, w: r4(v.w), act: r4(v.act), plan: r4(v.plan), actPct: r4(v.actPct), planPct: r4(v.planPct) }; }); return o; })(itemProgress(R)),
    itemBudget: (m => { const o = {}; m.forEach((v, k) => { o[k] = r4(v); }); return o; })(R.itemBud) };
}
function scenario() {
  const cases = {
    retained_logic: { P: project(), asOf: '2026-02-01' },
    progress_override: { P: project({ info: { start: '2026-01-03', cal: 'all', holidays: [], cpmV: 2, oos: 'po' } }), asOf: '2026-02-01' },
    before_start: { P: project(), asOf: '2025-12-31' },
    after_plan_end: { P: project(), asOf: '2026-06-01' },
  };
  /* remaining duration and resume date entered by the user */
  const p5 = project(); p5.tasks.find(t => t.id === 'E2').rem = 3; p5.tasks.find(t => t.id === 'P2').res = '2026-02-10'; cases.remaining_and_resume = { P: p5, asOf: '2026-02-01' };
  /* a stored baseline that differs from the current plan */
  const p6 = project(); p6.baseline = { t: { E1: [iso2dn('2026-01-03'), iso2dn('2026-01-10')], E2: [iso2dn('2026-01-11'), iso2dn('2026-01-25')], C1: [iso2dn('2026-01-26'), iso2dn('2026-02-05')] } }; cases.with_baseline = { P: p6, asOf: '2026-02-01' };
  /* no contract items at all: weights fall back to durations */
  const p7 = project({ items: [] }); cases.no_items = { P: p7, asOf: '2026-02-01' };
  const outputs = {}; Object.keys(cases).forEach(k => { outputs[k] = view(compute(cases[k].P, iso2dn(cases[k].asOf))); });
  const R = compute(project(), iso2dn('2026-02-01'));
  outputs.s_curve_8pts = sCurve(R, 8).map(p => ({ d: dn2iso(p.d), p: Math.round(p.p * 1e6) / 1e6, rev: Math.round(p.rev * 1e6) / 1e6, cost: Math.round(p.cost * 1e6) / 1e6 }));
  outputs.plan_at_dates = ['2026-01-03', '2026-01-20', '2026-02-10', '2026-03-10'].map(d => ({ d, project: Math.round(planAt(R, iso2dn(d), 0) * 1e6) / 1e6, engineering: Math.round(planAt(R, iso2dn(d), 1) * 1e6) / 1e6 }));
  return { inputs: cases, outputs };
}
