/* Procurement and purchase-to-pay: offer scoring and lot selection, commitments,
   three-way match, payment lines and forecast, route conditions — browser console,
   synthetic legacy build (?as=owner), a project open. Lists on S.P and workflow
   state are swapped and restored; nothing is saved. */
/* Procurement and purchase-to-pay: offer scoring, lot basket, three-way match,
   remaining commitment, payment lines, pipeline forecast, route conditions.
   Fictional data; lists swapped in memory and restored; nothing is saved. */
(() => {
  const r2 = v => Math.round(v * 100) / 100;
  const FP = { info: { currency: 'IRR' }, qty: [], pit: [], prc: { cfg: { minQ: 3 }, r: {},
    vnd: [{ id: 'vA', n: 'GM A' }, { id: 'vB', n: 'GM B' }, { id: 'vC', n: 'GM C' }, { id: 'vD', n: 'GM D' }] } };
  const it = { id: 'gmI1', no: 'P-01', ti: 'GM cable' };
  const q = (id, v, p, o) => Object.assign({ id, v, tc: 'ok', cur: 'IRR', lp: p }, o);
  const r1 = { spec: { L: [{ id: 'L1', d: 'Cable', qty: 100, u: 'm' }] }, rfq: [], sub: {}, dec: {},
    ev: { w: { p: 60, d: 15, w: 10, v: 15 }, m: 3, vat: 10, vatC: true, retD: 90 },
    quo: [q('qA', 'vA', { L1: 1000 }, { vat: 'ex', dlv: 30, war: 12, vr: 4 }),
          q('qB', 'vB', { L1: 1045 }, { vat: 'in', dlv: 60, war: 24, vr: 5 }),
          q('qC', 'vC', { L1: 900 }, { adv: 100, dlv: 30, tr: 1300, war: 12, vr: 3 }),
          q('qD', 'vD', { L1: 800 }, { tc: 'no' })] };
  const ev1 = r => { const E = prcEval(FP, it, r); return { mode: E.mode, win: E.win && E.win.id, lot: E.lw.L1.w.id,
    excl: E.Q.filter(x => x.excl).map(x => x.id),
    q: E.E.map(x => [x.id, r2(x.eq), r2(x.f), r2(E.sc.get(x.id).t), E.rank.get(x.id)]) }; };
  const A = { w60: ev1(r1) }; r1.ev.w = { p: 100, d: 0, w: 0, v: 0 }; A.w100 = ev1(r1);
  const r2l = { spec: { L: [{ id: 'L1', d: 'a', qty: 10, u: 'm' }, { id: 'L2', d: 'b', qty: 10, u: 'm' }] },
    rfq: [], sub: {}, dec: {}, ev: {}, quo: [q('qX', 'vA', { L1: 100, L2: 200 }), q('qY', 'vB', { L1: 90, L2: 220 })] };
  const ev2 = () => { const E = prcEval(FP, it, r2l), p = E.pick; return { mode: E.mode, T: E.T, win: E.win.id,
    sc: [r2(E.sc.get('qX').t), r2(E.sc.get('qY').t)], pick: [p.k, p.n, r2(p.eq), r2(p.t), r2(p.adj), p.aw] }; };
  const B = { t2: ev2() }; r2l.ev.sth = 5; B.t5 = ev2();

  const P = S.P, K = ['po', 'grn', 'inv', 'prq', 'cmt', 'costs', 'cbs'], keep = {}, ps = prqState, wq = S.wf._q;
  K.forEach(k => { keep[k] = P[k]; });
  try {
    P.cbs = []; prqState = x => x.cx ? 'cx' : x.paid ? 'paid' : (x._st || 'draft');
    const o = { id: 'gmPO', no: 'PO-901', vid: 'gmV', cur: 'IRR', cmt: 'gmCM',
      items: [{ item: 'Cable', qty: 100, unit: 'm', up: 1000 }, { item: 'Lug', qty: 50, unit: 'pc', up: 200 }] };
    P.po = [o];
    P.grn = [{ id: 'gmG1', po: 'gmPO', lines: [{ i: 0, qty: 60, acc: 55, rej: 5 }, { i: 1, qty: 50, acc: 50, rej: 0 }] }];
    const iv = (id, cur, vid, lines, tax) => ({ id, po: 'gmPO', vid, vno: id, cur, tax, lines });
    P.inv = [iv('gmV1', 'IRR', 'gmV', [{ i: 0, qty: 55, up: 1000 }, { i: 1, qty: 50, up: 200 }], 6500),
             iv('gmV2', 'IRR', 'gmV', [{ i: 0, qty: 5, up: 1001 }], 0),
             iv('gmV3', 'USD', 'gmW', [{ i: 5, qty: 1, up: 1 }], 0)];
    const rq = (id, amt, x) => Object.assign({ id, inv: 'gmV1', po: 'gmPO', cmt: 'gmCM', vid: '', payee: 'GM', amt, cur: 'IRR', due: '' }, x);
    const q1 = rq('gmQ1', 30000, { paid: { date: '2020-01-10', ref: 'B1' } });
    const q2 = rq('gmQ2', 20000, { _st: 'apr', pays: [{ line: 'a', amt: 5000 }],
      sch: [{ i: 'a', amt: 12000, date: '2020-01-01', prio: 'u' }, { i: 'b', amt: 8000, date: '2099-01-01', prio: 'n', hold: { why: 'x' } }] });
    P.prq = [q1, q2, rq('gmQ3', 99999, { cx: {} }), rq('gmQ4', 4000, { _st: 'sub', inv: '', po: '', cmt: '' }), rq('gmQ6', 7000, { _st: 'rej' })];
    P.cmt = [{ id: 'gmCM', type: 'po', st: 'open', amount: 110000, po: 'gmPO', cbs: '' }];
    P.costs = [{ id: 'gmC1', date: '2020-01-10', amount: 30000, cmt: 'gmCM', prq: 'gmQ1', src: 'prq' },
               { id: 'gmC2', date: '2020-01-12', amount: 5000, prq: 'gmQ2', src: 'prq', cc: 'd' }];
    const st = invSt(P.inv[0]), cs = cplStat(P.cmt[0]), F = payForecast(30), v = WF_SUBJ.pay.val(q2);
    const C = { po: poAmt(o), grn: [grnQty(o, 0), grnQty(o, 1)], inv1: invAmt(P.inv[0]),
      match: P.inv.map(x => { const M = invMatch(x); return [M.ok, M.diffs.length]; }), cumQ: invQty(o, 0, 'gmV2'),
      st: { ok: st.ok, ex: st.ex, paid: st.paid, req: st.req }, left: invAmt(P.inv[0]) - st.req,
      cmt: { paid: cbsCalc().paidBy.get('gmCM'), tot: cs.tot, rem: cs.rem, free: cs.free } };
    const D = { q1: [payPaid(q1), payLeft(q1), payLineLeft(q1, pschOf(q1)[0])], q2: [payPaid(q2), payLeft(q2)],
      lines: pschOf(q2).map(L => [L.i, payLineLeft(q2, L), pschLineSt(q2, L)[0], pschPayable(q2, L)]),
      due: payDueLines().map(x => [x.q.id, x.i, x.amt, x.ok, x.late, !!x.hold]),
      fc: [F.sum, F.n, F.late, F.lateN, F.hold, F.holdN, F.noD], src: paySrcOf(q2),
      oblig: payObligTotal(q2), val: [v.amt, v.amTot, v.amLine, v.k] };
    const A1 = { th: { A: 100000 } }, c = { f: 'amt', op: 'ge', th: 'A' };
    const W = { ge: wfCondOk(c, { amt: 110000 }, A1), lt: wfCondOk(c, { amt: 20000 }, A1), unset: wfCondOk(c, { amt: 1 }, {}),
      nsc: wfCondOk({ f: 'nsc' }, { k: 'sc' }, {}), sc: wfCondOk({ f: 'sc' }, { k: '' }, {}), scA: wfCondOk({ f: 'scA' }, { k: '', amt: 1 }, A1) };
    return JSON.stringify({ A, B, C, D, W }, null, 1);
  } finally { prqState = ps; S.wf._q = wq; K.forEach(k => { if (keep[k] === undefined) delete P[k]; else P[k] = keep[k]; }); }
})()
