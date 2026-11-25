/* Subcontractor statement: measured rows, deductions engine, advance recovery,
   cumulative figures, indicators, ledger and final settlement — run in the
   browser console of the synthetic legacy build (?as=owner) with a project
   open. Fictional subcontractor; project lists are swapped in memory and
   restored; nothing is saved. */
(() => {
  const P = S.P, keep = { subs: P.subs, sst: P.sst, costs: P.costs, prq: P.prq, on: P.hqOnAcc };
  const sub = { id: 'gmS1', n: 'GM Fictional Sub', no: 'GM-001', act: true, amt: 1000000000,
    retP: 10, advPct: 20, advRp: 25, vatP: 10, insP: 5,
    ln: [{ id: 'L1', ti: 'Fence', ty: 'u', u: 'm', q: 1000, t: [] },
         { id: 'L2', ti: 'Survey', ty: 'ls', u: 'ls', q: 1, t: [] }],
    ded: [{ id: 't1', n: 'Statutory 2%', g: 'leg', m: 'p', v: 2, b: 'g', cap: '' },
          { id: 'c1', n: 'Camp fee', g: 'con', m: 'a', v: 1500000, b: 'g', cap: 2000000 },
          { id: 'n1', n: 'Levy on net 1%', g: 'con', m: 'p', v: 1, b: 'n', cap: '' }] };
  const o = { id: 'gmO1', no: 'SC-901', sub: 'gmS1', from: '2026-01-01', to: '2026-01-31',
    md: '', retP: 10, advP: 25, rows: [], claim: 330000000,
    lr: [{ ln: 'L1', q: 250.5, rate: 1234567 }, { ln: 'L2', q: 12.5, rate: 80000000 }],
    dl: [{ id: 'd1', t: 'food', n: '', amt: 3333333.4 }, { id: 'd2', t: 'late', n: '', amt: 1000000.4 }],
    ded: 4333333.8, xl: [{ id: 'x1', n: 'Bonus', g: 'add', amt: 2000000 }] };
  const adv = { id: 'gmA1', src: 'scadv', sb: 'gmS1', date: '2026-01-05',
    amount: 100000000, cur: ccur(), orig: 100000000 };
  try {
    P.subs = [sub]; P.sst = [o]; P.costs = [adv]; P.prq = [];
    P.hqOnAcc = [{ id: 'gmN1', sb: 'gmS1', date: '2026-02-01', amt: 7000000 }];
    const rows = scSstRows(o).map(y => ({ ln: y.x.id, q: y.q, prev: y.prev, ok: y.ok, amt: y.amt, okAmt: y.okAmt, flag: y.flag }));
    const c = rsSstCalc(o), E = scxEngine(o);
    const A = { rows, calc: { amt: c.amt, okAmt: c.okAmt, ret: c.ret, adv: c.adv, ded0: c.ded0, net: c.net },
      engine: JSON.parse(JSON.stringify(E)), cost: scxCostAmt(E) };
    o.st = 'apr'; o.f2 = 1; o.cov = JSON.parse(JSON.stringify(E)); delete o.cov.live;
    o.ap = { sig: hrpSig(o), lsig: scLsig(o), adv: E.adv, hq: { by: 'gm', at: 0 } };
    const B = { cum: scxCum('gmS1'), setl: scxSetlCalc('gmS1', 500000), phase: scxPhase(o),
      ledger: scxLedger('gmS1').map(x => [x.d, x.cr || 0, x.dr || 0, x.bal]) };
    B.kpi = (k => { const K = scxKpi('gmS1'); return Object.fromEntries(k.map(x => [x, K[x]])); })(
      ['amt','claims','appr','pct','rem','inv','payable','paid','unpaid','advPaid','advRem','held','rel','legPen']);
    return JSON.stringify({ A, B }, null, 1);
  } finally { P.subs = keep.subs; P.sst = keep.sst; P.costs = keep.costs; P.prq = keep.prq;
    if (keep.on === undefined) delete P.hqOnAcc; else P.hqOnAcc = keep.on; }
})()
