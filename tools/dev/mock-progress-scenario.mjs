/* Progress for approval (ADR-089; the owner, 1405/09/15), development only, synthetic data only: what site's daily
   reports and engineering's documents propose for the schedule, approved or rejected by project controls. A project may
   let a source apply at once. Reset: POST /__e2e/pgp/reset. The modules the company has are switched by the test
   (POST /__e2e/modules) so that a company without them is tried too. */
const P1 = '0193aaaa-0000-7000-8000-000000000101';
const U1 = '0193aaaa-0000-7000-8000-0000000000a1';
const U2 = '0193aaaa-0000-7000-8000-0000000000a2';
let S;
function fresh() {
  S = {
    acts: { a1: { code: 'E1', name: 'طراحی سازه', progress: 40 }, a2: { code: 'C1', name: 'فونداسیون', progress: 20 }, a3: { code: 'C2', name: 'اسکلت', progress: 50 } },
    policy: { site: 'approve', engineering: 'approve' },
    list: [
      { id: 'pp1', activityId: 'a1', source: 'engineering', sourceRef: null, asOf: '2026-11-28', percent: 60, previous: 40, actualStart: '2026-05-02', actualFinish: null, state: 'pending', reportedBy: U2,
        detail: [{ number: 'A-ST-DWG-001', title: 'نقشه‌ی فونداسیون', rev: 'A', progress: 0.8, weight: 3, cancelled: false }, { number: 'A-ST-CAL-002', title: 'محاسبات فونداسیون', rev: null, progress: 0, weight: 1, cancelled: false }] },
      { id: 'pp2', activityId: 'a2', source: 'site', sourceRef: '1405-0142', asOf: '2026-11-30', percent: 35, previous: 20, actualStart: '2026-11-01', actualFinish: null, state: 'pending', reportedBy: U2, detail: null },
      /* a report taken back: the proposal lowers the progress */
      { id: 'pp3', activityId: 'a3', source: 'site', sourceRef: '1405-0139', asOf: '2026-11-30', percent: 45, previous: 50, actualStart: '2026-10-15', actualFinish: null, state: 'pending', reportedBy: U2, detail: null },
    ],
  };
}
fresh();
/* PC-x: the works measured by place and their parts' credit (the server's numbers for §7.1: 100 tables, posts 80, rails 60,
   purlins done 50 / accepted 40; weights 50/30/20 give 66%) */
let CR;
const credFresh = () => { CR = { lastPut: null, w: { pst: 50, rl: 30, prl: 20 }, frozen: false, baseline: true }; };
credFresh();
const credView = () => {
  const total = CR.w.pst + CR.w.rl + CR.w.prl;
  const credit = Math.round(((CR.w.pst * 80 + CR.w.rl * 60 + CR.w.prl * 40) / (100 * total)) * 10000) / 100;
  return { sources: { site: true, quality: true }, frozen: CR.frozen ?? false, can: { manage: true, baseline: CR.baseline ?? true }, works: [{ id: 'wi-pv', number: 'PV-01', title: 'میز خورشیدی بلوک B3', activityId: 'a2', places: 100, credit,
    parts: [{ id: 'pst', code: 'PST', name: 'ستون', holdPoint: false, weight: CR.w.pst, done: 80, credited: 80 }, { id: 'rl', code: 'RL', name: 'ریل', holdPoint: false, weight: CR.w.rl, done: 60, credited: 60 }, { id: 'prl', code: 'PRL', name: 'پرلین', holdPoint: true, weight: CR.w.prl, done: 50, credited: 40 }] }] };
};
const view = (x) => ({ ...x, code: S.acts[x.activityId]?.code ?? null, name: S.acts[x.activityId]?.name ?? null, current: S.acts[x.activityId]?.progress ?? null, decidedBy: x.decidedBy ?? null, decidedAt: x.decidedAt ?? null, note: x.note ?? null });
const problem = (status, slug, title) => [status, { type: `https://pax/problems/${slug}`, title, status, slug }];

export function progressRoutes(modulesOn) {
  const on = () => ['site', 'engineering'].filter((m) => modulesOn().includes(m));
  return [
    ['POST', /^\/__e2e\/pgp\/reset$/, () => { fresh(); credFresh(); return [204, null]; }],
    ['GET', /^\/project-controls\/projects\/[^/]+\/credit$/, () => [200, credView()]],
    ['PUT', /^\/project-controls\/projects\/[^/]+\/credit\/wi-pv$/, (_u, raw) => { CR.lastPut = JSON.parse(raw || '{}'); Object.assign(CR.w, CR.lastPut.weights ?? {}); return [204, null]; }],
    ['GET', /^\/__mock\/credit-last-put$/, () => [200, CR.lastPut ?? {}]],
    ['POST', /^\/__e2e\/credit-frozen$/, (_u, raw) => { Object.assign(CR, JSON.parse(raw || '{}')); return [204, null]; }],
    ['GET', /^\/project-controls\/projects\/[^/]+\/schedule\/proposals$/, () => [200, {
      pending: S.list.filter((x) => x.state === 'pending' && on().includes(x.source)).map(view),
      decided: S.list.filter((x) => ['approved', 'rejected', 'auto'].includes(x.state)).map(view).reverse(),
      policy: S.policy, sources: on(), canDecide: true, hasSchedule: true, names: { [U1]: 'مدیر نمونه', [U2]: 'سارا احمدی' },
    }]],
    ['POST', /^\/project-controls\/projects\/[^/]+\/schedule\/proposals\/decide$/, (_u, raw) => {
      const body = JSON.parse(raw || '{}');
      const rows = S.list.filter((x) => body.ids.includes(x.id));
      if (rows.length !== body.ids.length) return problem(404, 'not-found', 'Not found');
      if (rows.some((x) => x.state !== 'pending')) return problem(409, 'proposal-decided', 'Decided meanwhile');
      if (body.decision === 'reject' && !body.note?.trim()) return problem(400, 'validation', 'Say why');
      for (const x of rows) {
        x.state = body.decision === 'approve' ? 'approved' : 'rejected'; x.decidedBy = U1; x.decidedAt = new Date().toISOString(); x.note = body.note ?? null;
        if (x.state === 'approved') S.acts[x.activityId].progress = x.percent;
      }
      return [200, body.decision === 'approve' ? { applied: rows.length, rejected: 0 } : { applied: 0, rejected: rows.length }];
    }],
    ['PUT', /^\/project-controls\/projects\/[^/]+\/schedule\/proposals\/policy$/, (_u, raw) => { Object.assign(S.policy, JSON.parse(raw || '{}')); return [204, null]; }],
  ];
}
export { P1 as PGP_PROJECT };
