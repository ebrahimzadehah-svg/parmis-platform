/* Payment-statement engine (pyCalcAll) — run in the browser console of the
   synthetic legacy build (it depends on the full app). Fictional contract with
   all four payment bases that do not need daily reports: percent progress
   (lump sum), item closing (fixed amount and percent of a base), and time
   instalments; plus adjustments, percent and fixed lines, advance recovery up
   to its cap, VAT, and payments. The project object is NOT the open project,
   so nothing is saved and "live" recalculation is off. */
(() => {
  const P = {
    id: 'TESTSTMT', info: { name: 'Statement test', start: '2026-01-01', currency: 'IRR', cal: 'all', holidays: [] },
    fin: { margin: 15, advancePct: 10, lines: [{ id: 'ret', kind: 'ded', title: 'Retention', pct: 5 }, { id: 'vat', kind: 'add', title: 'VAT', pct: 10 }] },
    items: [
      { code: 'R1', title: 'Engineering', amount: 1000000 },
      { code: 'R2', title: 'Construction', amount: 2000000 },
      { code: 'R3', title: 'Procurement service (closed per item)', amount: 500000, pb: 'cl', cl: [
        { id: 'x1', t: 'Item 1 fixed', md: 'fix', amt: 120000, done: '2026-02-10' },
        { id: 'x2', t: 'Item 2 = 9% of 1,000,000', md: 'pct', base: 1000000, rate: 9, done: '2026-03-05' },
        { id: 'x3', t: 'Item 3 not closed yet', md: 'fix', amt: 70000, done: '' }] },
      { code: 'R4', title: 'Warranty (3 monthly instalments)', amount: 600000, pb: 'ins', ins: { n: 3, m: 1, d: '2026-01-21' } }],
    tasks: [], boq: [], pays: [
      { id: 'p1', stmt: 's1', amount: 300000, date: '2026-02-05', kind: 'stmt' }, { id: 'p2', stmt: 's2', amount: 100000, date: '2026-03-10', kind: 'stmt' }],
    stmts: [
      { id: 's1', no: 1, from: '2026-01-01', to: '2026-01-31', status: 'approved', pcts: { R1: 0.2, R2: 0.1 }, adj: [{ id: 'a1', title: 'Extra work', amount: 50000 }],
        lines: [{ id: 'l1', kind: 'adv', title: 'Advance recovery', mode: 'pct', val: 10 }, { id: 'l2', kind: 'ded', title: 'Retention', mode: 'pct', val: 5 }, { id: 'l3', kind: 'add', title: 'VAT', mode: 'pct', val: 10 }] },
      { id: 's2', no: 2, from: '2026-02-01', to: '2026-02-28', status: 'approved', pcts: { R1: 0.5, R2: 0.4 }, adj: [],
        lines: [{ id: 'l1', kind: 'adv', title: 'Advance recovery', mode: 'pct', val: 30 }, { id: 'l2', kind: 'ded', title: 'Retention', mode: 'pct', val: 5 }, { id: 'l3', kind: 'add', title: 'VAT', mode: 'pct', val: 10 }, { id: 'l4', kind: 'ded', title: 'Penalty (fixed)', mode: 'fix', val: 25000 }] },
      { id: 's3', no: 3, from: '2026-03-01', to: '2026-03-31', status: 'draft', pcts: { R1: 1, R2: 0.9 }, adj: [{ id: 'a2', title: 'Deduction for defect', amount: -20000 }],
        lines: [{ id: 'l1', kind: 'adv', title: 'Advance recovery', mode: 'pct', val: 30 }, { id: 'l2', kind: 'ded', title: 'Retention', mode: 'pct', val: 5 }, { id: 'l3', kind: 'add', title: 'VAT', mode: 'pct', val: 10 }] }]
  };
  const r2 = x => Math.round(x * 100) / 100, r6 = x => Math.round(x * 1e6) / 1e6;
  const M = pyCalcAll(P), out = {};
  P.stmts.forEach(s => { const c = M.get(s.id); out[s.id] = { no: s.no, to: s.to,
    rows: c.rows.map(r => [r.code, r.pb, r6(r.prevPct), r6(r.curPct), r2(r.prevAmt), r2(r.curAmt), r2(r.period)]),
    gross: r2(c.gross), cum: r2(c.cum), adj: r2(c.adjT), base: r2(c.base), lines: c.lines.map(l => [l.kind, l.mode, l.val, r2(l.amt)]),
    add: r2(c.add), ded: r2(c.ded), net: r2(c.net), paid: r2(c.paid), bal: r2(c.bal), advTotal: r2(c.advTotal),
    closedItems: c.clRows.map(x => [x.x.id, r2(x.prev), r2(x.cum), r2(x.period)]), instalments: c.insRows.map(x => [x.k, r2(x.period)]) }; });
  out.instalmentDueDates = pyInsDue(P, P.items[3]).map(q => [q.k, q.d]);
  return JSON.stringify({ rowColumns: ['code', 'basis', 'prevPct', 'curPct', 'prevAmt', 'curAmt', 'periodAmt'], lineColumns: ['kind', 'mode', 'value', 'amount'], outputs: out });
})()
