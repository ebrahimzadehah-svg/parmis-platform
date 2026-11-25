/* Planned schedule (no progress): forward pass, backward pass, total and free
   float, critical path, longest path, WBS numbering, summary roll-up,
   relationship types with lags, constraints, milestones, ALAP, project deadline,
   per-activity calendars and cycle detection. All projects are fictional. */
function T(id, lvl, name, o) { return Object.assign({ id, lvl, name, ms: false, d: 5, pr: [], it: '', pct: 0, as: null, af: null }, o || {}); }
function P(info, tasks, extra) { return Object.assign({ info: Object.assign({ start: '2026-01-03', cal: 'all', holidays: [], cpmV: 2 }, info), fin: { margin: 15 }, items: [], tasks, baseline: null, cals: [] }, extra || {}); }
function view(R) {
  return { projEnd: dn2iso(R.projEnd), finish: dn2iso(R.finish), errors: R.errors,
    tasks: R.T.map((t, i) => { const c = R.C[i]; return { id: t.id, wbs: c.wbs, sum: c.sum, es: dn2iso(c.es), ef: dn2iso(c.ef), dur: c.dur,
      ls: c.ls == null ? null : dn2iso(c.ls), lf: c.lf == null ? null : dn2iso(c.lf), tf: c.tf, ff: c.ff == null ? null : c.ff, crit: !!c.crit, near: !!c.near, lp: !!c.lp, mk: c.mk || '', cyc: c.cyc }; }) };
}
const pr = (id, t, lag) => ({ id, t: t || 'FS', lag: lag || 0 });
function scenario() {
  const projects = {};
  /* A. plain network, calendar days: two parallel chains joining at a finish milestone */
  projects.A_basic = P({}, [
    T('S', 1, 'Project'), T('M0', 2, 'Start', { ms: true }),
    T('A', 2, 'Design', { d: 10, pr: [pr('M0')] }), T('B', 2, 'Procure', { d: 20, pr: [pr('A')] }), T('C', 2, 'Site prep', { d: 7, pr: [pr('M0')] }),
    T('D', 2, 'Install', { d: 12, pr: [pr('B'), pr('C')] }), T('E', 2, 'Docs', { d: 3, pr: [pr('A')] }), T('M1', 2, 'Handover', { ms: true, pr: [pr('D'), pr('E')] })]);
  /* B. every relationship type with positive and negative lags, Thu+Fri weekend, one holiday */
  projects.B_relations = P({ cal: 'thufri', holidays: ['2026-01-13'] }, [
    T('S', 1, 'Project'),
    T('A', 2, 'A', { d: 5 }), T('B', 2, 'B FS+2', { d: 4, pr: [pr('A', 'FS', 2)] }), T('C', 2, 'C SS+3', { d: 6, pr: [pr('A', 'SS', 3)] }),
    T('D', 2, 'D FF+1', { d: 3, pr: [pr('B', 'FF', 1)] }), T('E', 2, 'E SF+4', { d: 2, pr: [pr('C', 'SF', 4)] }), T('F', 2, 'F FS-2', { d: 5, pr: [pr('B', 'FS', -2)] }),
    T('G', 2, 'G FSM+1', { d: 2, pr: [pr('A', 'FSM', 1)] }), T('H', 2, 'H two preds', { d: 3, pr: [pr('D'), pr('F', 'SS', 1)] }), T('Z', 2, 'End', { ms: true, pr: [pr('E'), pr('G'), pr('H')] })]);
  /* C. constraints, ALAP, start/finish milestones, deadline (mfb) */
  projects.C_constraints = P({ cal: 'fri', mfb: '2026-03-15' }, [
    T('S', 1, 'Project'),
    T('A', 2, 'A', { d: 5 }), T('B', 2, 'B SNET', { d: 4, pr: [pr('A')], ct: 'SNET', cs: '2026-01-20' }), T('C', 2, 'C FNLT', { d: 6, pr: [pr('A')], ct: 'FNLT', cs: '2026-01-25' }),
    T('D', 2, 'D MS', { d: 3, pr: [pr('B')], ct: 'MS', cs: '2026-02-01' }), T('E', 2, 'E MF', { d: 4, pr: [pr('A')], ct: 'MF', cs: '2026-02-10' }), T('F', 2, 'F ALAP', { d: 2, pr: [pr('A')], ct: 'ALAP' }),
    T('G', 2, 'G legacy cs only', { d: 3, cs: '2026-01-12' }), T('MS1', 2, 'Start milestone', { ms: true, mk: 's', pr: [pr('A', 'SS')] }), T('MF1', 2, 'Finish milestone', { ms: true, mk: 'f', pr: [pr('D'), pr('E'), pr('F'), pr('C'), pr('G')] })]);
  /* D. three WBS levels, summary predecessor, per-activity calendar, activity-level duration 0 and missing */
  projects.D_hierarchy = P({ cal: 'thufri' }, [
    T('P', 1, 'Project'), T('E', 2, 'Engineering'), T('E1', 3, 'Basic', { d: 8 }), T('E2', 3, 'Detail', { d: 12, pr: [pr('E1')] }),
    T('C', 2, 'Construction'), T('C1', 3, 'Civil', { d: 15, pr: [pr('E')] }), T('C2', 3, 'Mechanical (7-day calendar)', { d: 10, pr: [pr('C1', 'SS', 5)], cal: 'c7' }),
    T('C3', 3, 'Zero duration', { d: 0, pr: [pr('C2')] }), T('C4', 3, 'Unknown predecessor', { d: 2, pr: [pr('NOPE')] }), T('X', 2, 'Close-out', { d: 3, pr: [pr('C', 'FS', 1)] })],
    { cals: [{ id: 'c7', mode: 'all', hol: [] }] });
  /* E. dependency cycle */
  projects.E_cycle = P({}, [T('S', 1, 'Project'), T('A', 2, 'A', { d: 3, pr: [pr('C')] }), T('B', 2, 'B', { d: 3, pr: [pr('A')] }), T('C', 2, 'C', { d: 3, pr: [pr('B')] }), T('D', 2, 'D', { d: 2 })]);
  const outputs = {}; Object.keys(projects).forEach(k => { outputs[k] = view(compute(projects[k], iso2dn(projects[k].info.start))); });
  /* what-if: add days to one activity without changing the plan */
  const R = compute(projects.A_basic, iso2dn('2026-01-03')); const imp = cpmImpact(R, [['C', 20], ['E', 5]], 'plan');
  outputs.A_impact = { fin0: dn2iso(imp.fin0), fin1: dn2iso(imp.fin1), deltaDays: imp.d };
  const imp2 = cpmImpact(R, [['C', 30]], 'plan');
  outputs.A_impact_beyond_float = { fin0: dn2iso(imp2.fin0), fin1: dn2iso(imp2.fin1), deltaDays: imp2.d };
  return { inputs: projects, outputs };
}
