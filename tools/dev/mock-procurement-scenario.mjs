/* Procurement P0, development only, synthetic data only: requisitions (four-eyes) and purchase orders (approval route,
   locked once approved, revisions). The approval route is stood in by POST /__e2e/prc/route/:id {approve, by}; the
   real rules live on the server (selftest). The current user is "u-me"; POST /__e2e/prc/as {user} switches.
   Reset: POST /__e2e/prc/reset. */
const LE = '0193aaaa-0000-7000-8000-0000000000e1';
const P1 = '0193aaaa-0000-7000-8000-000000000101';
let S; let seq;
const nid = (p) => `${p}-${(++seq).toString().padStart(4, '0')}`;
const body = (raw) => { try { return JSON.parse(raw || '{}'); } catch { return {}; } };
const problem = (status, slug, title, issues = []) => [status, { type: `https://pax/problems/${slug}`, title, status, slug, errors: issues.map((m) => ({ path: 'procurement', message: m })) }];
function fresh() {
  seq = 0;
  S = { me: 'u-me', reqs: [], orders: [], nums: { r: 0, o: 1 } };
  /* one approved order, so a page tour reaches the order page (the inventory mock offers the same order to receive) */
  S.orders.push({ id: 'po1', legalEntityId: LE, projectId: null, number: 'PO-00001', revision: 0, state: 'approved', supplierCode: 'SUP-1', supplierName: 'سیمان تهران', currency: 'IRR', deliveryOn: '2026-12-20',
    terms: null, note: null, requestId: 'wf-0001', revisionReason: null, version: 3, hands: ['u-buyer'], revisions: [],
    lines: [{ id: 'pol1', itemId: 'i-cem', description: 'سیمان تیپ ۲', unit: 'کیسه', qty: 50, unitPrice: 20, receivedQty: 0, requisitionLineId: null }] });
}
fresh();
const reqView = (r) => ({ ...r, version: r.version });
const total = (lines) => lines.reduce((s, l) => s + l.qty * l.unitPrice, 0);
const orderView = (o) => ({ ...o, split: (() => { const xs = S.orders.filter((x) => x.id !== o.id && x.supplierCode === o.supplierCode && ['in-approval', 'approved'].includes(x.state)); return { count: xs.length, total: xs.reduce((s, x) => s + total(x.lines), 0), numbers: xs.map((x) => x.number).filter(Boolean) }; })(), total: total(o.lines), lines: o.lines.map((l) => ({ ...l, toReceive: l.qty - l.receivedQty, state: l.receivedQty <= 0 ? 'open' : l.receivedQty < l.qty ? 'partly-received' : 'received' })) });

export function procurementRoutes() {
  return [
    ['POST', /^\/__e2e\/prc\/reset$/, () => { fresh(); return [204, null]; }],
    ['POST', /^\/__e2e\/prc\/as$/, (u, raw) => { S.me = body(raw).user; return [204, null]; }],
    /* the approval route decides (stand-in for the workflow engine; never someone who prepared the order) */
    ['POST', /^\/__e2e\/prc\/route\/[^/]+$/, (u, raw) => {
      const o = S.orders.find((x) => x.id === u.split('/')[4]); const b = body(raw);
      if (o.state !== 'in-approval') return problem(409, 'invalid-state', 'Not in approval');
      if (o.hands.includes(b.by)) return problem(403, 'permission-denied', 'Who prepared it does not decide');
      o.state = b.approve ? 'approved' : 'returned'; o.version++; return [204, null];
    }],
    ['GET', /^\/procurement\/places$/, () => [200, { request: { entities: [{ id: LE, name: 'شرکت نمونه', currency: 'IRR' }], projects: [{ id: P1, code: 'A', name: 'برج مسکونی الف', legalEntityId: LE }] }, buy: { entities: [{ id: LE, name: 'شرکت نمونه', currency: 'IRR' }], projects: [{ id: P1, code: 'A', name: 'برج مسکونی الف', legalEntityId: LE }] } }]],
    ['GET', /^\/procurement\/requisitions$/, () => [200, { items: S.reqs.filter((r) => r.state !== 'draft' || r.requestedBy === S.me).slice().reverse().map(reqView) }]],
    ['POST', /^\/procurement\/requisitions$/, (u, raw) => {
      const b = body(raw);
      if (!b.lines?.length) return problem(400, 'validation', 'At least one line');
      const r = { id: nid('r'), legalEntityId: b.legalEntityId, projectId: b.projectId ?? null, number: null, state: 'draft', neededOn: b.neededOn ?? null, note: b.note ?? null, requestedBy: S.me, decidedBy: null, decisionNote: null, version: 1,
        lines: b.lines.map((l) => ({ id: nid('rl'), itemId: l.itemId ?? null, description: l.description, unit: l.unit, qty: l.qty, orderedQty: 0 })) };
      S.reqs.push(r); return [201, { id: r.id }];
    }],
    ['GET', /^\/procurement\/requisitions\/[^/]+$/, (u) => {
      const r = S.reqs.find((x) => x.id === u.split('/')[3]); if (!r) return problem(404, 'not-found', 'Not found');
      const mine = r.requestedBy === S.me;
      return [200, { requisition: reqView(r), can: { edit: mine && r.state === 'draft', decide: !mine && r.state === 'submitted', order: r.state === 'approved' } }];
    }],
    ['POST', /^\/procurement\/requisitions\/[^/]+\/submit$/, (u, raw) => { const r = S.reqs.find((x) => x.id === u.split('/')[3]); if (r.state !== 'draft' || body(raw).expectedVersion !== r.version) return problem(409, 'version-conflict', 'Changed'); r.state = 'submitted'; r.number = `PR-${String(++S.nums.r).padStart(5, '0')}`; r.version++; return [200, { number: r.number }]; }],
    ['POST', /^\/procurement\/requisitions\/[^/]+\/decide$/, (u, raw) => {
      const r = S.reqs.find((x) => x.id === u.split('/')[3]); const b = body(raw);
      if (r.requestedBy === S.me) return problem(403, 'permission-denied', 'Who asked does not approve the request');
      if (!b.approve && !b.note) return problem(400, 'validation', 'Say why it is rejected');
      r.state = b.approve ? 'approved' : 'rejected'; r.decisionNote = b.note ?? null; r.version++; return [204, null];
    }],
    ['GET', /^\/procurement\/orders$/, () => [200, { items: S.orders.slice().reverse().map(orderView) }]],
    ['POST', /^\/procurement\/orders$/, (u, raw) => {
      const b = body(raw);
      const o = { id: nid('o'), legalEntityId: b.legalEntityId, projectId: b.projectId ?? null, number: null, revision: 0, state: 'draft', supplierCode: b.supplierCode, supplierName: b.supplierName ?? null, currency: b.currency, deliveryOn: b.deliveryOn ?? null,
        terms: null, note: null, requestId: null, revisionReason: null, version: 1, hands: [S.me], revisions: [],
        lines: b.lines.map((l) => ({ id: nid('ol'), itemId: l.itemId ?? null, description: l.description, unit: l.unit, qty: l.qty, unitPrice: l.unitPrice, receivedQty: 0, requisitionLineId: l.requisitionLineId ?? null })) };
      for (const l of o.lines) if (l.requisitionLineId) { const rl = S.reqs.flatMap((r) => r.lines).find((x) => x.id === l.requisitionLineId); if (rl) rl.orderedQty += l.qty; }
      S.orders.push(o); return [201, { id: o.id }];
    }],
    ['GET', /^\/procurement\/orders\/[^/]+$/, (u) => {
      const o = S.orders.find((x) => x.id === u.split('/')[3]); if (!o) return problem(404, 'not-found', 'Not found');
      return [200, { order: orderView(o), can: { edit: ['draft', 'returned'].includes(o.state), submit: ['draft', 'returned'].includes(o.state), revise: o.state === 'approved', cancel: ['draft', 'returned'].includes(o.state) && o.revision === 0 } }];
    }],
    ['PUT', /^\/procurement\/orders\/[^/]+$/, (u, raw) => {
      const o = S.orders.find((x) => x.id === u.split('/')[3]); const b = body(raw);
      if (!['draft', 'returned'].includes(o.state) || b.expectedVersion !== o.version) return problem(409, 'version-conflict', 'Changed meanwhile, or locked once approved');
      for (const l of b.lines) { const cur = o.lines.find((x) => x.id === l.id); if (cur && l.qty < cur.receivedQty) return problem(400, 'validation', 'A line never goes below what was received'); }
      o.lines = b.lines.map((l) => { const cur = o.lines.find((x) => x.id === l.id); return { id: cur?.id ?? nid('ol'), itemId: l.itemId ?? null, description: l.description, unit: l.unit, qty: l.qty, unitPrice: l.unitPrice, receivedQty: cur?.receivedQty ?? 0, requisitionLineId: l.requisitionLineId ?? null }; });
      Object.assign(o, { supplierCode: b.supplierCode, supplierName: b.supplierName ?? null, deliveryOn: b.deliveryOn ?? null, state: 'draft' }); o.hands = [...new Set([...o.hands, S.me])]; o.version++; return [200, { id: o.id }];
    }],
    ['POST', /^\/procurement\/orders\/[^/]+\/submit$/, (u, raw) => {
      const o = S.orders.find((x) => x.id === u.split('/')[3]);
      if (!['draft', 'returned'].includes(o.state) || body(raw).expectedVersion !== o.version) return problem(409, 'version-conflict', 'Changed');
      o.number = o.number ?? `PO-${String(++S.nums.o).padStart(5, '0')}`; o.state = 'in-approval'; o.requestId = nid('wf'); o.hands = [...new Set([...o.hands, S.me])]; o.version++;
      return [200, { number: o.number, state: o.state }];
    }],
    ['POST', /^\/procurement\/orders\/[^/]+\/revise$/, (u, raw) => {
      const o = S.orders.find((x) => x.id === u.split('/')[3]); const b = body(raw);
      if (o.state !== 'approved' || b.expectedVersion !== o.version) return problem(409, 'version-conflict', 'Only an approved order is revised');
      o.revisions.push({ revision: o.revision, reason: b.reason, at: new Date().toISOString() }); o.revision++; o.state = 'draft'; o.requestId = null; o.revisionReason = b.reason; o.hands = [...new Set([...o.hands, S.me])]; o.version++; return [204, null];
    }],
    ['POST', /^\/procurement\/orders\/[^/]+\/cancel$/, (u, raw) => { const o = S.orders.find((x) => x.id === u.split('/')[3]); if (!['draft', 'returned'].includes(o.state) || o.revision !== 0 || body(raw).expectedVersion !== o.version) return problem(409, 'version-conflict', 'Only a draft never approved is cancelled'); o.state = 'cancelled'; o.version++; return [204, null]; }],
  ];
}
