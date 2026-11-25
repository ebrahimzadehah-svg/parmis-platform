/* Accounting: system vouchers rebuilt from fictional project data, period balances,
   balance sheet and management P&L — browser console, synthetic legacy build
   (?as=owner), a project open. Globals are swapped and restored; nothing is saved. */
/* Accounting ledger, posting rules and FX — browser console of the synthetic
   legacy build. Fictional head office + one fictional project are swapped in
   memory and restored; nothing is saved. */
(() => {
  const keep = { P: S.P, pr: S.idx.projects, nm: AK_AUTO_NAMES };
  const fxr = usd => ({ USD: usd, EUR: 700000, at: 9e15 });
  const O = { id: 'gmOff', updated: 1, info: { kind: 'office', name: 'GM HQ', currency: 'IRR' }, fin: { fxr: fxr(600000) },
    costs: [{ id: 'oc1', date: '2025-03-01', cat: 'اجاره', amount: 7000 }],
    grt: [{ id: 'g1', dir: 'out', kind: 'bg', pur: 'perf', amount: 50000, party: 'GM Client', pid: 'gmP1', issue: '2025-04-05', no: 'BG-1', st: 'back', back: '2025-06-15' }] };
  const P1 = { id: 'gmP1', updated: 1, info: { name: 'GM Project', employer: 'GM Client', currency: 'IRR', ccur: 'IRR', start: '2025-03-25', cal: 'all', holidays: [] },
    fin: { advancePct: 10, cats: [], fxr: fxr(650000) }, items: [{ code: 'R1', title: 'Works', amount: 1000000 }], tasks: [], boq: [], cmt: [], chg: [],
    costs: [{ id: 'c1', date: '2025-04-10', cat: 'مصالح', vendor: 'GM Vendor', amount: 3000 },
      { id: 'c2', date: '2025-04-12', cat: 'حقوقی', amount: 60000, cur: 'USD', orig: 0.1, rate: 600000 },
      { id: 'sst_o1', date: '2025-06-01', cat: 'پیمانکاران جزء', vendor: 'GM Sub', amount: 10000, src: 'sst', sst: 'o1', acr: 1, cc: 'd', at: 4 }],
    pays: [{ id: 'r1', date: '2025-04-20', kind: 'adv', amount: 100000 }, { id: 'r2', date: '2025-05-25', kind: 'stmt', stmt: 's1', amount: 30000 }],
    stmts: [{ id: 's1', no: 1, from: '2025-04-21', to: '2025-05-20', date: '2025-05-20', status: 'approved', pcts: { R1: 0.4 }, adj: [], lines: [
      { id: 'l1', kind: 'adv', title: 'استهلاک پیش‌پرداخت', mode: 'pct', val: 10 }, { id: 'l2', kind: 'ded', title: 'حسن انجام کار', mode: 'pct', val: 5 },
      { id: 'l3', kind: 'ded', title: 'سپرده‌ی بیمه', mode: 'pct', val: 2 }, { id: 'l4', kind: 'ded', title: 'Penalty', mode: 'fix', val: 1000 },
      { id: 'l5', kind: 'add', title: 'مالیات بر ارزش افزوده', mode: 'pct', val: 10 }] }],
    subs: [{ id: 'sb1', n: 'GM Sub', cur: 'IRR' }],
    sst: [{ id: 'o1', no: 'SC-1', sub: 'sb1', f2: 1, acr: { at: 4, amt: 10000, cur: 'IRR' }, sinv: { no: 'INV-9', date: '2025-06-02', at: 4 },
      cov: { gross: 10000, vat: 1000, pay: 9350, lines: [{ id: 'vat', g: 'add', amt: 1000 }, { id: 'ret', g: 'dep', amt: 1000 }, { id: 'd:t1', g: 'leg', amt: 650 }] } }],
    prq: [{ id: 'q1', no: 'PR-1', sst: 'o1', amt: 9350, cur: 'IRR', paid: { date: '2025-06-10', ref: 'B-77', at: 5 } }] };
  const r2 = x => Math.round(x * 100) / 100, ln = L => L.map(l => [l.a, l.dr, l.cr, l.d1 || '', l.d2 || '']);
  const F = o => Object.assign({ unit: 'IRR', a: '', d1: '', d2: '', d3: '', d4: '', cp: '', cd: '' }, o);
  const reset = () => { AK_LED = null; AK_BAL = null; AK_MAP = null; AK_NM = null; AK_CBSMK = ''; F5_ME = null; F5_MEK = ''; CTM_K = ''; SCX_LEDK = null; SCX_LED = null; };
  try {
    S.P = O; S.idx.projects = [{ id: 'gmOff', kind: 'office', name: 'GM HQ', updated: 1 }, { id: 'gmP1', name: 'GM Project', updated: 1 }];
    PC_PC.set('gmP1', { u: 1, P: P1 }); reset();
    const A = akOf();
    const cap = akBuildL(F({ t: 'inv', unit: 'IRT', amt: 50000, a: '311001', cp: '111001' }));
    const exp = akBuildL(F({ t: 'exp', amt: 5000, a: '611228', d1: 'n:GM Landlord', cp: '211001' }));
    const prl = akBuildL(F({ t: 'p_run', pr: { loc: 'o', base: 1000, ben: 200, ot: 100, night: 0, insE: 299, insW: 91, tax: 50, ded: 60 } }));
    const build = { unit: [akToBook(1000, 'IRT'), akToBook(1000, 'IRR'), akToBook(2, 'USD')],
      rcv: ln(akBuildL(F({ t: 'rcv', unit: 'IRT', amt: 1000, a: '111201', d1: 'n:GM Client', d2: 'p:gmP1', cp: '111001' }))),
      exp: ln(exp), payroll: ln(prl),
      gout: ln(akBuildL(F({ t: 'gout', amt: 700, a: '911102', d1: 'n:GM Client', d2: 'p:gmP1', cp: '911201' }))),
      usd: ln(akBuildL(F({ t: 'pay', unit: 'USD', amt: 2, a: '211001', d1: 'n:GM Landlord', cp: '111002' }))) };
    A.ev = [{ id: 'ev1', t: 'inv', date: '2025-02-10', at: 1, desc: 'Capital', L: cap }, { id: 'ev2', t: 'exp', date: '2025-04-15', at: 2, desc: 'Rent', L: exp },
      { id: 'ev3', t: 'p_run', date: '2025-04-30', at: 3, desc: 'Payroll', L: prl }]; A._cv = (A._cv || 0) + 1;
    const led = akLedger(true), E = led.E, tot = (e, k) => r2(e.L.reduce((a, l) => a + l[k], 0));
    const R = akPeriod({ from: '2025-04-01', to: '2025-12-31', op: true, bs: true, cl: false, no: '' }), m = new Map();
    R.lines.forEach(x => m.set(x.a, (m.get(x.a) || 0) + x.dr - x.cr));
    const net = {}; [...m.keys()].sort().forEach(a => { const v = r2(m.get(a)); if (v) net[a] = v; });
    const B = akBals(), b = p => r2(B.bal(p));
    let apSub = 0; E.forEach(e => e.L.forEach(l => { if (l.a === '211001' && l.d1 === 'n:GM Sub') apSub += l.dr - l.cr; }));
    return JSON.stringify({ build,
      ledger: E.map(e => [e.id, e.k, e.date, e.fy, e.no, tot(e, 'dr'), tot(e, 'cr')]),
      stmt: ln(led.byId.get('s:gmP1:s1').L), subAccrual: ln(led.byId.get('c:gmP1:sst_o1').L), apSub: r2(apSub),
      period: { n: R.n, open: R.vE[0].L.map(l => [l.a, r2(l.dr), r2(l.cr)]), close311401: R.vE[1].L.filter(l => l.a === '311401').map(l => [r2(l.dr), r2(l.cr)]), net },
      bals: { cash: b('1110'), ar: b('1112'), ap: b('2110'), oth: b('2111'), adv: b('2112'), TA: r2(b('11') + b('12')), TL: r2(-(b('21') + b('22'))), eq: -b('31'), pl: r2(-(b('4') + b('5') + b('6'))) },
      mpl: f5Mpl('2025-04-01', '2025-12-31').map(o => [o.pid, r2(o.rev), r2(o.cost), r2(o.opx), r2(o.net), r2(o.mnet)]) });
  } finally { S.P = keep.P; S.idx.projects = keep.pr; AK_AUTO_NAMES = keep.nm; PC_PC.delete('gmP1'); NM_PC.delete('gmP1'); reset(); }
})()
