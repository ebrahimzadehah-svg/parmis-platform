/* Monthly timesheet and attendance: day classification, monthly sheet rows,
   time-clock helpers — run in the browser console of the synthetic legacy
   build (?as=owner) with a project open. Fictional month Mehr 1404 and three
   fictional people; project, report, access and HR state are swapped and
   restored; nothing is saved. */
(() => {
  const mk = 1404 * 12 + 6, e0 = (window.__errs || []).length;
  const keep = { P: S.P, dr: S.dr, acl: S.acl, hrc: S.hrc, hrw: S.hrw, hrm: S.hrm, fa: fmApproved };
  const rep = (k, date, ph, o) => Object.assign({ pid: 'gmP', by: 'gmU', k, rev: 1, st: 'sent', u: 'C.GM', date, ph }, o);
  const reps = [
    rep('r1', '2025-09-23', 'C', { wk: [{ fm: 'gmA', hp: ['gmC'], h: 10 }] }),
    rep('r2', '2025-09-24', 'C', { ind: ['gmA'], ktr: [{ p: 'gmC', w: 'GM piecework' }] }),
    rep('r3', '2025-09-26', 'C', { wk: [{ fm: 'gmA', h: 6 }] }),
    rep('r4', '2025-10-01', 'C', { wk: [{ fm: 'gmC', h: 8 }] }),
    rep('r5', '2025-09-27', 'O', { ofc: [{ p: 'gmB', st: 'P', h: '' }] }),
    rep('r6', '2025-09-28', 'O', { ofc: [{ p: 'gmB', st: 'A' }] }),
    rep('r7', '2025-09-29', 'O', { ofc: [{ p: 'gmB', st: 'M' }] })];
  const FORMS = {
    lv: [{ f: { p: 'gmB', type: 'استحقاقی', from: '2025-09-30', to: '2025-10-02' } },
         { f: { p: 'gmA', type: 'بدون حقوق', from: '2025-10-04', to: '2025-10-04' } }],
    ms: [{ f: { p: 'gmC', place: 'GM', from: '2025-10-05', to: '2025-10-06' } }],
    ot: [{ f: { p: 'gmA', date: '2025-09-23', hrs: 2.5 } }],
    ks: [{ f: { p: 'gmB', date: '2025-09-27', hrs: 1.5 } }],
    trd: [{ f: { p: 'gmB', date: '2025-10-04', type: 'فراموشی ثبت ورود و خروج', t1: '8:00', t2: '14:00' } }] };
  const day = { on: true, sh: [{ a: '08:00', b: '16:00' }] };
  try {
    S.P = { id: 'gmP', info: { name: 'GM project', holidays: [] }, costs: [], hr: { stdh: 8, people: [
      { id: 'gmA', n: 'Test Worker A', wt: 'd', ro: 'hp' },
      { id: 'gmB', n: 'Test Engineer B', wt: 'm', ro: 'en', of: true },
      { id: 'gmC', n: 'Test Rotation C', wt: 'm', ro: 'fm', rot: { w: 10, r: 5, s: '2025-09-23' }, jst: { s: 'left', d: '2025-10-15' } }] } };
    S.acl = { admins: ['gmAp'], people: {}, names: {} };
    S.dr = Object.assign({}, keep.dr, { reps: new Map(reps.map(r => [r.by + '|' + r.k, r])), aprs: new Map(),
      aprIx: new Map(reps.map(r => [r.by + '|' + r.k, [{ by: 'gmAp', rev: 1, st: 'ok', at: 1 }]])) });
    S.hrc = { st: 'ready', d: { pay: {}, hol: [{ d: '2025-10-01', n: 'GM holiday' }], calD: 'gmCal',
      cals: [{ id: 'gmCal', n: 'GM calendar', wk: [day, day, day, day, day, day, { on: false, sh: [] }] }] } };
    S.hrw = { pid: 'gmP', st: 'ready', d: { cur: 'IRR', w: {}, ps: { gmA: 'day', gmB: 'off', gmC: 'rot' } } };
    S.hrm = { mk, st: 'ready', d: { mk, fin: false,
      rows: { gmA: { days: 20, night: 3, bonus: 1000000 }, gmC: { ot: 4 } },
      att: { gmA: { '2025-09-25': 'P' }, gmB: { '2025-10-05': 'A' } }, ath: { gmA: { '2025-09-25': 5 } } } };
    fmApproved = tp => FORMS[tp] || [];
    const ctx = hrAttCtx(mk), K = ['sch', 'days', 'hrs', 'ot', 'night', 'hol', 'mis', 'lvp', 'lvu', 'abs', 'unk', 'rw', 'ks', 'bonus', 'out', 'dIgn', 'tsNone'];
    const sheet = hrSheet(mk).map(x => { const r = { id: x.p.id, autoHol: (x.auto || {}).hol }; K.forEach(k => { if (x[k] !== undefined) r[k] = x[k]; }); return r; });
    const days = {}; S.P.hr.people.forEach(p => { days[p.id] = Array.from({ length: ctx.n }, (_, i) => hrDay(p, ctx.s0 + i, ctx).s || '-').join(''); });
    const cal = tsRows(mk, ctx).map(x => Object.assign({ id: x.p.id }, x.t));
    const R = clkBuild({ map: { code: 0, name: -1, date: -1, time: -1, dt: 1, in: -1, out: -1 }, hdr: -1, fmt: 'auto',
      rows: [['12', '1404/07/01 07:30'], ['12', '1404/07/01 17:15'], ['0012', '1404/07/02 08:00']] });
    return JSON.stringify({ s0: dn2iso(ctx.s0), n: ctx.n, std: drStdH(), month: hcMonth(hcOf('gmCal'), mk), days, sheet, cal,
      clk: { n: R.n, bad: R.bad, d: [...R.out.get('12').days].map(([d, x]) => [d - ctx.s0 + 1, clkEnc(x)]), v: clkVal('0730-1715') },
      tm: [tsTm('7.30'), tsTm('25:00')], errs: (window.__errs || []).length - e0 });
  } finally { S.P = keep.P; S.dr = keep.dr; S.acl = keep.acl; S.hrc = keep.hrc; S.hrw = keep.hrw; S.hrm = keep.hrm; fmApproved = keep.fa; }
})()
