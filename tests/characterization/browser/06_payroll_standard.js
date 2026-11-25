/* Payroll, standard method — run in the browser console of the synthetic
   legacy build (?as=owner) with any project open. hrCalc is a 13-layer chain
   (see CALCULATION_REGISTER C-80..), so it can only be recorded in the running
   app. Fictional employee: monthly wage 750,000,000 IRR, married, 2 children,
   2 years' seniority, office scheme, "company list" method on, month 1405/07,
   default 1405 legal table. Company, project-wage and month documents are
   swapped for fictional objects and restored afterwards; nothing is saved. */
(() => {
  const mk = 1405 * 12 + 6;
  const keep = { hrc: S.hrc, hrw: S.hrw, hrm: S.hrm };
  const KEYS = ['paid', 'base', 'ksAmt', 'housing', 'food', 'marA', 'child', 'otp', 'gross', 'insB', 'insE', 'insR', 'taxB', 'tax', 'loan', 'pen', 'penX', 'adv', 'net', 'accr', 'cost', 'pym'];
  const pick = o => { const r = {}; KEYS.forEach(k => { if (o && o[k] !== undefined) r[k] = typeof o[k] === 'number' ? Math.round(o[k] * 100) / 100 : o[k]; }); return r; };
  try {
    S.hrc = { st: 'ready', d: { pay: { xl: true, br: JSON.parse(JSON.stringify(BRK_TAX1405)) }, law: { vs: [{ id: 'gm', mk: 1405 * 12, v: {} }] }, pset: {} } };
    S.hrw = { pid: S.P.id, st: 'ready', d: { cur: 'IRR', w: { gm1: 750000000 }, px: { gm1: { sy: 2100000 } }, ps: { gm1: 'off' }, lb: { gm1: 1 }, loans: [{ p: 'gm1', start: mk, n: 10, amt: 50000000 }] } };
    S.hrm = { mk, st: 'ready', d: { mk, fin: false, rows: {} } };
    const p = { id: 'gm1', n: 'Test Person A', wt: 'm', mar: true, kids: 2 };
    const x = { p, days: 24, ot: 10, night: 0, hol: 0, mis: 0, lvp: 1, lvu: 1, abs: 0, unk: 0, rw: 0, hrs: 0, ks: 2, pen: 500000, bonus: 5000000, add: 0, adv: 10000000, ded: 0, o: {} };
    return JSON.stringify({ payroll: pick(hrCalc(x, mk)), hrTax: Math.round(hrTax({ br: BRK_TAX1405 }, 841631639.0909) * 100) / 100,
      ndSolve: __ins.ndSolve(300000000, { EsI: 100000000, fk: 1, e: 0.07, cap: Infinity, noIns: false }, 30), taxTable: BRK_TAX1405 });
  } finally { S.hrc = keep.hrc; S.hrw = keep.hrw; S.hrm = keep.hrm; }
})()
