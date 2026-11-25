/* Working calendars: the three modes (all days / Friday off / Thursday+Friday off),
   holidays, and the instant arithmetic used by the scheduler (calAdd, calSub,
   lagF, unlagF, calDiff). 2026-11-21 is a Saturday. */
function scenario() {
  const base = iso2dn('2026-11-21');
  const holidays = ['2026-11-24', '2026-12-01'];
  const modes = [{ cal: 'all' }, { cal: 'fri' }, { cal: 'thufri' }, { cal: 'thufri', holidays }, { cal: 'all', holidays }];
  const out = modes.map(info => {
    const c = makeCal(info), days = [];
    for (let d = base; d < base + 14; d++) days.push({ iso: dn2iso(d), wd: pwd(d), work: c.isWork(d), next: dn2iso(c.next(d)), prev: dn2iso(c.prev(d)) });
    const shift = []; for (const x of [0, 4, 5, 6]) for (const n of [-5, -1, 0, 1, 2, 5, 10]) shift.push({ from: dn2iso(base + x), n, to: dn2iso(c.shift(base + x, n)) });
    const arith = []; for (const x of [0, 4, 5, 6, 7]) for (const L of [-3, -1, 0, 1, 2, 5]) arith.push({ x: dn2iso(base + x), L, calAdd: calAdd(c, base + x, L) - base, calSub: calSub(c, base + x, L) - base, lagF: lagF(c, base + x, L) - base, unlagF: unlagF(c, base + x, L) - base });
    const diff = [[0, 0], [0, 1], [0, 7], [3, 10], [10, 3], [5, 6], [6, 5]].map(([a, b]) => ({ a, b, workDays: calDiff(c, base + a, base + b) }));
    return { info, plain: c.plain, days, shift, arith, diff };
  });
  return { inputs: { base: '2026-11-21', modes }, outputs: out };
}
