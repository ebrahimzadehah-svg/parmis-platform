/* Workflow engine: route resolution with amount thresholds and status derivation
   from a hand-built submission and actions (return, resubmit, delegation) —
   browser console, synthetic legacy build (?as=owner). Globals are swapped and
   restored; nothing is saved. */
(() => {
  const H = 3600e3, T0 = Date.UTC(2026, 0, 5, 8), T2 = T0 + 48 * H;
  const keep = { acl: S.acl, aIx: S.wf.aIx, dlg: S.wf.dlg, own: WF_OWN_ONLY };
  const acl = { ownerIds: ['gmOwn'], admins: ['gmAdm'], people: { gmCeo: { job: 'ceo' }, gmFin: { job: 'ceo' } },
    wfr: { gmP: { sup: ['gmSup'], pm: ['gmPm'] }, _c: { pc: ['gmPc'], fin: ['gmFin'], wh: ['gmObs'] } } };
  const def = { v: 7, th: { A: 1000, B: 5000 }, merge: true, same: true, steps: [
    { id: 's1', n: 'S1', ap: [{ r: 'sup' }], mode: 'one', days: 2, sr: 1 },
    { id: 's2', n: 'S2', ap: [{ r: 'pm' }], mode: 'one', days: 2 },
    { id: 's3', n: 'S3', ap: [{ r: 'pc' }, { r: 'fin' }], mode: 'all', days: 3, cond: { f: 'amt', op: 'ge', th: 'A' }, esc: 'pm' },
    { id: 's4', n: 'S4', ap: [{ r: 'ceo' }], mode: 'one', days: 3, cond: { f: 'amt', op: 'ge', th: 'B' } },
    { id: 'n1', n: 'N1', k: 'nt', ap: [{ r: 'wh' }] }] };
  const one = { v: 1, th: {}, steps: [{ id: 'a', n: 'A', ap: [{ r: 'pm' }], mode: 'one' }] };
  const V = (amt, money) => ({ type: 'gmT', money, amt, cur: 'IRR', pid: 'gmP' });
  const enc = R => [R.err ? 1 : 0].concat(R.steps.map(s => s.id + ':' + (s.k === 'nt' ? (s.nt ? 'N' : 'n') : s.skip ? (s.sr ? 'R' : '-') : s.mode) + ':' +
    s.g.map(x => x.u.join('+') + (x.fb ? '*' : '') + (x.self ? '!' : '')).join('|')));
  const act = (sid, rd, by, st, a, h, base) => ({ sid, sb: 'gmReq', rd, st, a, by, at: (base || T0) + h * H, note: 'gm' });
  const run = (sub, L) => {
    S.wf.aIx = new Map([[sub.id, L.slice().sort((p, q) => p.at - q.at)]]);
    const W = wfState(sub), o = [W.st];
    if (W.st === 'sub') o.push(W.step.id, (W.since - sub.at) / H, W.due ? (W.due - W.since) / DAY : null, W.ok.length); else if (W.step) o.push(W.step.id);
    if (W.st === 'ok') o.push((W.at - sub.at) / H);
    if (W.a) o.push(W.a.by);
    o.push((W.steps || []).map(x => x.st + (x.ok ? '(' + x.ok.map(k => k.a.by + (k.v.ob ? '>' + k.v.ob : '') + (k.mg ? '~' : '')).join(',') + ')' : '')).join(' '));
    return o;
  };
  try {
    S.acl = acl; S.wf.dlg = new Map([
      ['gmSup|g1', { id: 'g1', by: 'gmSup', to: 'gmDel', d1: '2026-01-05', d2: '2026-01-06', types: ['gmT'] }],
      ['gmPm|g2', { id: 'g2', by: 'gmPm', to: 'gmDel', d1: '2026-01-05', d2: '2026-01-31', types: ['pr'] }],
      ['gmCeo|g3', { id: 'g3', by: 'gmCeo', to: 'gmDel', d1: '2026-01-01', d2: '2026-12-31', types: '*', off: 1 }]]);
    /* ---- A: engine without the owner-only override ---- */
    WF_OWN_ONLY = false;
    const A = { R1: enc(wfResolveDef(def, V(500, true), 'gmReq')), R2: enc(wfResolveDef(def, V(1000, true), 'gmSup')),
      R3: enc(wfResolveDef(def, V(5000, true), 'gmPm')) };
    S.acl = { ownerIds: ['gmReq'], admins: [], people: {}, wfr: {} };
    A.R4a = enc(wfResolveDef(one, V(10, false), 'gmReq')); A.R4b = enc(wfResolveDef(one, V(10, true), 'gmReq'));
    S.acl = acl;
    const R = wfResolveDef(def, V(5000, true), 'gmReq');
    const s1 = { id: 'gm~r1', by: 'gmReq', type: 'gmT', rk: 'gm', round: 1, at: T0, merge: true, same: true, steps: R.steps };
    const s2 = Object.assign({}, s1, { id: 'gm~r2', round: 2, at: T2 });
    const a1 = act('gm~r1', 1, 'gmReq', 's1', 'ok', 1), a2 = act('gm~r1', 1, 'gmX', 's1', 'rej', 1), a3 = act('gm~r1', 1, 'gmDel', 's1', 'ok', 2);
    const B = { E0: run(s1, []), E1: run(s1, [a1, a2]), E2: run(s1, [a1, a2, a3]),
      E3: run(s1, [a1, a2, act('gm~r1', 1, 'gmDel', 's1', 'ok', 72)]),
      E4: run(s1, [a1, a2, a3, act('gm~r1', 1, 'gmPm', 's2', 'ret', 3)]),
      E5: run(s1, [a1, a2, a3, act('gm~r1', 1, 'gmPm', 's2', 'rej', 3)]),
      E6: run(s1, [a1, a2, a3, act('gm~r1', 1, 'gmReq', '', 'wd', 3)]),
      E6b: run(s1, [a1, a2, a3, act('gm~r1', 1, 'gmX', '', 'wd', 3)]) };
    const b0 = act('gm~r2', 1, 'gmSup', 's1', 'ok', 1, T2), b1 = act('gm~r2', 2, 'gmSup', 's1', 'ok', 1, T2), b2 = act('gm~r2', 2, 'gmPm', 's2', 'ok', 2, T2),
      b3 = act('gm~r2', 2, 'gmPc', 's3', 'ok', 3, T2), b4 = act('gm~r2', 2, 'gmFin', 's3', 'ok', 4, T2),
      b5 = act('gm~r2', 2, 'gmX', 's4', 'ovr', 5, T2), b6 = act('gm~r2', 2, 'gmAdm', 's4', 'ovr', 6, T2);
    const noSame = Object.assign({}, s2, { same: false }), noMerge = Object.assign({}, s2, { merge: false });
    const C = { F0: run(s2, [b0]), F1: run(s2, [b0, b1, b2, b3]), F2: run(s2, [b1, b2, b3, b4]), F3: run(noSame, [b1, b2, b3, b4]),
      F4: run(noMerge, [b1, b2, b3, b4]), F5a: run(noSame, [b1, b2, b3, b4, b5]), F5b: run(noSame, [b1, b2, b3, b4, b5, b6]) };
    const sm = { id: 'gm~m', by: 'gmReq', type: 'gmT', rk: 'gmm', round: 1, at: T0, merge: true, same: true,
      steps: [{ id: 'm1', n: 'M', mode: 'min', min: 2, g: [{ l: 'x', r: '', u: ['gmA', 'gmB', 'gmC'] }], skip: false, sr: 0, days: 0, esc: '' }] };
    const m1 = act('gm~m', 1, 'gmA', 'm1', 'ok', 1), m2 = act('gm~m', 1, 'gmA', 'm1', 'ok', 2), m3 = act('gm~m', 1, 'gmB', 'm1', 'ok', 3);
    const G = { G0: run(sm, [m1, m2]), G1: run(sm, [m1, m2, m3]) };
    /* ---- D: the same inputs with the shipped owner-only override ---- */
    WF_OWN_ONLY = true;
    const RO = wfResolveDef(def, V(500, true), 'gmOwn');
    const so = { id: 'gm~o', by: 'gmOwn', type: 'gmT', rk: 'gmo', round: 1, at: T0, merge: true, same: true, steps: RO.steps };
    const D = { R5: enc(wfResolveDef(def, V(5000, true), 'gmPm')), R6: enc(RO),
      H1: run(s1, [act('gm~r1', 1, 'gmOwn', 's1', 'ok', 1)]),
      H2: run(so, [Object.assign(act('gm~o', 1, 'gmOwn', 's1', 'ok', 1), { sb: 'gmOwn' })]) };
    return JSON.stringify({ A, B, C, G, D });
  } finally { S.acl = keep.acl; S.wf.aIx = keep.aIx; S.wf.dlg = keep.dlg; WF_OWN_ONLY = keep.own; }
})()
