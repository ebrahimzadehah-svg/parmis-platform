/* BOQ-mode statements and the employer review layer — run in the browser console
   of the synthetic legacy build (?as=owner). All data is fictional.
   A: pyCalcAll on a detached BOQ project (reported vs approved quantities, FX row).
   B: review formulas (pbAprCalc) and the dispute ledger (pbRec), pure.
   C: snapshot -> approve -> apply -> un-apply with S.P swapped and restored. */
(() => {
  const L = () => [{ id: 'l1', kind: 'ded', title: 'Retention', mode: 'pct', val: 5 }, { id: 'l2', kind: 'add', title: 'VAT', mode: 'pct', val: 10 }];
  const mk = () => ({ id: 'TESTBOQ', info: { name: 'BOQ test', start: '2026-01-01', currency: 'IRR' }, fin: { advancePct: 10, lines: [] }, tasks: [], pays: [], pbD: [],
    items: [{ code: 'A1', title: 'Earthworks', amount: 10000000 }, { code: 'A2', title: 'Imported equipment', amount: 50000000 }, { code: 'A3', title: 'Engineering', amount: 2000000 }],
    boq: [{ id: 'b1', code: '0101', ti: 'Excavation', u: 'm3', q: 1000, r: 6000, it: 'A1', w: [{ c: 'cw1', f: 1 }] },
      { id: 'b2', code: '0102', ti: 'Trench', u: 'm', q: 200, r: 20000, it: 'A1', w: [] },
      { id: 'b3', code: '0201', ti: 'Pump set', u: 'set', q: 10, r: 50, cur: 'USD', fx: 100000, it: 'A2', w: [] },
      { id: 'b4', code: '0999', ti: 'Not assigned', u: 'no', q: 5, r: 1000, it: '', w: [] }],
    stmts: [{ id: 's1', no: 1, date: '2026-01-31', from: '2026-01-01', to: '2026-01-31', status: 'submitted', pcts: { A3: 0.25 }, bq: { b1: 300, b2: 50.5, b3: 2 }, adj: [], lines: L() },
      { id: 's2', no: 2, date: '2026-02-28', from: '2026-02-01', to: '2026-02-28', status: 'submitted', pcts: { A3: 0.5 }, bq: { b1: 650.125, b2: 120, b3: 2 }, adj: [], lines: L() }] });
  const r2 = x => Math.round(x * 100) / 100, r6 = x => Math.round(x * 1e6) / 1e6, out = {};
  /* A — engine in BOQ mode, approved quantities set directly */
  const P = mk(); P.stmts[0].bqa = { b1: 280 }; P.stmts[1].bqa = { b3: 1.5 };
  const M = pyCalcAll(P);
  out.A = P.stmts.map(s => { const c = M.get(s.id); return { no: s.no, qm: c.qm, live: c.live,
    rows: c.rows.map(r => [r.code, r.pb, r6(r.prevPct), r6(r.curPct), r2(r.prevAmt), r2(r.curAmt), r2(r.period)]),
    bqRows: c.bqRows.map(x => [x.r.id, x.k, x.pq, x.qr, x.qa, x.q, r2(x.prevAmt), r2(x.cumAmt), r2(x.period)]),
    gross: r2(c.gross), grossRep: r2(c.grossRep), cum: r2(c.cum), base: r2(c.base), net: r2(c.net), storedPcts: s.pcts }; });
  out.A_k = P.boq.map(r => [r.id, bqK(r, P)]); out.A_items = [...bqItems(P).keys()];
  /* B — review formulas and dispute ledger, pure */
  const row = (k, sRate, sCum, prevQ, cumQ, rate, x) => Object.assign({ k, code: k, title: k, unit: '', cq: 0, sRate, sCum, sAmt: r2((sCum - prevQ) * sRate), prevQ, cumQ, rate, st: '', note: '' }, x);
  const sub = rows => ({ rows: rows.filter(r => !r.isNew).map(r => ({ k: r.k, amt: r.sAmt, curQ: r.sCum - r.prevQ })) });
  const Q = { id: 'TESTPB', pbD: [] }, D = [{ id: 'd1', kind: 'ret', mode: 'pct', val: 5 }, { id: 'd2', kind: 'vat', mode: 'pct', val: 10 }, { id: 'd3', kind: 'adv', mode: 'fix', val: 100000 }];
  const R1 = [row('bq:b1', 6000, 300, 0, 280, 6000), row('bq:b2', 20000, 50.5, 0, 50.5, 18000), row('it:A3', 20000, 25, 0, 25, 20000), row('new:x', 0, 0, 0, 1, 150000, { isNew: 1, st: 'new' })];
  const R2 = [row('bq:b1', 6000, 650.125, 280, 650.125, 6000), row('bq:b2', 20000, 120, 50.5, 110, 18000), row('it:A3', 20000, 50, 25, 50, 20000)];
  const t1 = { id: 't1', no: 1, sub: sub(R1), apr2: { rows: R1, ded: D, formNet: 3300000 } }, t2 = { id: 't2', no: 2, sub: sub(R2), apr2: { rows: R2, ded: D, formNet: '' } };
  const led = X => pbD(X).map(d => [d.no, d.k, d.type, d.amt, d.q, d.st, (d.res || []).map(x => [x.no, x.amt]), pbRem(d)]);
  const cx = s => { const X = pbAprCalc(s); return { rows: X.rows.map(r => [r.k, r.amt, r.st2]), gross: X.gross, vat: X.vat, dedT: X.dedT, net: X.net, mism: X.mism, sub: X.sub, diff: X.diff }; };
  out.B = { c1: cx(t1), c2: cx(t2) }; pbRec(Q, t1); out.B.ledger1 = led(Q); pbRec(Q, t2); out.B.ledger2 = led(Q);
  /* C — snapshot, apply and un-apply on the real functions (S.P swapped) */
  const keep = S.P, T = mk();
  try { S.P = T; const s1 = T.stmts[0], s2 = T.stmts[1];
    pbSnap(s1, 'L-1', '2026-02-05'); const A = pbAprInit(s1); A.date = '2026-02-20'; A.ref = 'R-1'; A.formNet = 13800000; A.ded = D.map(d => Object.assign({}, d));
    A.rows.find(r => r.k === 'bq:b1').cumQ = 280; A.rows.find(r => r.k === 'bq:b2').rate = 18000; A.rows.push(row('new:x', 0, 0, 0, 1, 150000, { isNew: 1, st: 'new' }));
    const c = pbApply(s1); pbSnap(s2, 'L-2', '2026-03-05');
    out.C = { subTotal1: s1.sub.total, subRows1: s1.sub.rows.map(r => [r.k, r.unit, r.cq, r.rate, r.prevQ, r.cumQ, r.amt]), status: s1.status, wf: s1.wf, bqa: s1.bqa, pcts: s1.pcts, pm: s1.pm,
      adj: s1.adj.map(a => [a.id, a.amount]), lines: s1.lines.map(l => [l.kind, l.mode, l.val]), chk: A.chk, base: r2(c.base), net: r2(c.net), ledger: led(T),
      subRows2: s2.sub.rows.map(r => [r.k, r.prevQ, r.cumQ, r.amt]), subTotal2: s2.sub.total };
    pbUnapply(s1); out.C.after = { status: s1.status, wf: s1.wf, bqa: s1.bqa, adj: s1.adj.length, ledger: led(T).length, saved: s1.apr2.saved };
  } finally { S.P = keep; }
  return JSON.stringify(out);
})()
