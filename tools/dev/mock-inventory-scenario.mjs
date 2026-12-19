/* Inventory P0 (docs/research/rnd/INVENTORY-PURCHASING.md), development only, synthetic data only: warehouses, items,
   stock documents posted into moves with the real domain rules (@pax/domain inventory.ts: moving average, no negative
   stock), the stock card and reversal. A second user without inventory.stock.adjust is tried with POST /__e2e/inv/role.
   Reset: POST /__e2e/inv/reset. */
import { dom } from './mock-incident-scenario.mjs';

const LE = '0193aaaa-0000-7000-8000-0000000000e1';
const P1 = '0193aaaa-0000-7000-8000-000000000101';
let S; let seq;
const nid = (p) => `${p}-${(++seq).toString().padStart(4, '0')}`;
const body = (raw) => { try { return JSON.parse(raw || '{}'); } catch { return {}; } };
const problem = (status, slug, title, issues = []) => [status, { type: `https://pax/problems/${slug}`, title, status, slug, errors: issues.map((m) => ({ path: 'inventory', message: m })) }];
const today = () => new Date(Date.now() + 14 * 3600_000).toISOString().slice(0, 10);
function fresh() {
  seq = 0;
  S = {
    role: 'manager',
    items: [{ id: 'i-cem', code: 'CEM', name: 'سیمان تیپ ۲', unit: 'کیسه', group: 'مصالح', stocked: true, taxCode: null, reorder: null, status: 'active', version: 1 },
      { id: 'i-reb', code: 'REB12', name: 'میلگرد ۱۲', unit: 'تن', group: 'مصالح', stocked: true, taxCode: null, reorder: null, status: 'active', version: 1 },
      /* INV-x: a cable kept drum by drum */
      { id: 'i-cab', code: 'CAB4X16', name: 'کابل ۴×۱۶', unit: 'm', group: 'برق', stocked: true, taxCode: null, reorder: null, status: 'active', version: 1, unitTracked: true },
      /* AUD-RD #20: pipe kept by heat */
      { id: 'i-pipe', code: 'LP6', name: 'لوله ۶ اینچ', unit: 'm', group: 'لوله', stocked: true, taxCode: null, reorder: null, status: 'active', version: 1, unitTracked: true, heatTraced: true }],
    units: [], reservations: [], certs: [], cuts: new Map(),
    whs: [{ id: 'w1', legalEntityId: LE, projectId: null, code: 'WH1', name: 'انبار مرکزی', kind: 'central', keepers: [], status: 'active', version: 1 },
      { id: 'w2', legalEntityId: LE, projectId: P1, code: 'WH2', name: 'انبار کارگاه برج الف', kind: 'site', keepers: [], status: 'active', version: 1 }],
    docs: [], lines: [], moves: [], bal: new Map(), nums: {},
    /* an approved purchase order (procurement), 50 bags of cement at 20 */
    orders: [{ id: 'po1', number: 'PO-00001', supplierName: 'سیمان تهران', projectId: null, lines: [{ id: 'pol1', itemId: 'i-cem', description: 'سیمان تیپ ۲', unit: 'کیسه', unitPrice: 20, qty: 50, received: 0 }] }],
  };
}
fresh();
function impactOf(c) {
  const heats = c.heats.map((h) => ({ id: h.key, maker: h.maker, heatNo: h.heatNo, others: S.certs.filter((y) => y.id !== c.id && y.state === 'active' && y.heats.some((z) => z.key === h.key)).length }));
  const bare = new Set(heats.filter((h) => h.others === 0).map((h) => h.id));
  return { certificate: { id: c.id, number: c.number, revision: c.revision, state: c.state }, heats, units: S.units.filter((x) => x.heatKey && bare.has(x.heatKey)).map((x) => ({ id: x.id, serial: x.serial, itemId: x.itemId, item: S.items.find((i) => i.id === x.itemId).code, warehouseId: x.warehouseId, status: x.status, quality: x.quality, left: x.left, heatId: x.heatKey })) };
}
const can = () => ({ view: true, receive: true, issue: true, count: true, adjust: S.role === 'manager', settings: S.role === 'manager' });
const key = (w, i) => `${w}:${i}`;
const balOf = (w, i) => S.bal.get(key(w, i)) ?? { qty: 0, value: 0 };
const PREFIX = { receipt: 'GR', issue: 'GI', transfer: 'TR', 'return-in': 'RI', 'return-supplier': 'RS', scrap: 'SC' };
const docView = (d) => ({ ...d, lines: S.lines.filter((l) => l.documentId === d.id).map((l) => { const it = S.items.find((x) => x.id === l.itemId); return { ...l, code: it.code, name: it.name, unit: it.unit }; }) });
/* AUD-RD #20: heats by key, certificates in force, the quality history; the rules are the real ones (@pax/domain material-trace) */
const certsOf = (key) => S.certs.filter((c) => c.state === 'active' && c.heats.some((h) => h.key === key)).length;
const traceView = (x) => ({ quality: x.quality ?? 'released', heatId: x.heatKey ?? null, heat: x.heatKey ? { maker: x.heatMaker, heatNo: x.heatNo, certificates: certsOf(x.heatKey) } : null, parentId: x.parentId ?? null, mark: x.mark ?? null, markVerified: x.markVerified ?? null });
const qlog = (x, from, to, cause, reason = null) => { (x.qhist ??= []).push({ from, to, cause, reason, at: new Date().toISOString(), by: S.role }); };
const REVERSE = { receipt: 'adjust-out', issue: 'return-in', 'transfer-out': 'transfer-in', 'transfer-in': 'transfer-out', 'return-in': 'issue', 'return-supplier': 'adjust-in', scrap: 'adjust-in' };

function post(d) {
  const ls = S.lines.filter((l) => l.documentId === d.id);
  const next = new Map(S.bal); const moves = []; const short = [];
  const get = (w, i) => next.get(key(w, i)) ?? { qty: 0, value: 0 };
  for (const l of ls) {
    const b = get(d.warehouseId, l.itemId);
    if (d.kind === 'receipt' || d.kind === 'return-in') {
      const r = dom.stockIn(b, l.qty, l.unitCost ?? (b.qty > 0 ? b.value / b.qty : 0), 0);
      next.set(key(d.warehouseId, l.itemId), r.balance); moves.push({ w: d.warehouseId, l, kind: d.kind, value: r.value, balance: r.balance });
    } else if (d.kind === 'return-supplier') {
      const out = Math.abs(b.qty - l.qty) < 1e-9 ? b.value : Math.round(l.qty * l.unitCost);
      if (l.qty > b.qty || out > b.value) { short.push(`negative-stock:${l.itemId}`); continue; }
      const nb = { qty: b.qty - l.qty, value: b.qty - l.qty === 0 ? 0 : b.value - out };
      next.set(key(d.warehouseId, l.itemId), nb); moves.push({ w: d.warehouseId, l, kind: 'return-supplier', value: out, balance: nb });
    } else {
      const r = dom.stockOut(b, l.qty, 0);
      if (r.problem) { short.push(`negative-stock:${l.itemId}`); continue; }
      next.set(key(d.warehouseId, l.itemId), r.balance);
      moves.push({ w: d.warehouseId, l, kind: d.kind === 'transfer' ? 'transfer-out' : d.kind, value: r.value, balance: r.balance });
      if (d.kind === 'transfer') { const b2 = get(d.toWarehouseId, l.itemId); const nb = { qty: b2.qty + l.qty, value: b2.value + r.value }; next.set(key(d.toWarehouseId, l.itemId), nb); moves.push({ w: d.toWarehouseId, l, kind: 'transfer-in', value: r.value, balance: nb }); }
    }
  }
  if (short.length) return short;
  S.bal = next;
  for (const m of moves) { S.moves.push({ id: nid('m'), warehouseId: m.w, itemId: m.l.itemId, kind: m.kind, qty: m.l.qty, value: m.value, movedOn: d.docDate, documentId: d.id, balance: m.balance }); if (m.w === d.warehouseId) m.l.value = m.value; }
  const wh = S.whs.find((w) => w.id === d.warehouseId);
  S.nums[d.kind] = (S.nums[d.kind] ?? 0) + 1;
  Object.assign(d, { state: 'posted', number: `${wh.code}-${PREFIX[d.kind]}-${String(S.nums[d.kind]).padStart(5, '0')}`, voucherId: d.kind === 'transfer' ? null : `v-${d.id}` });
  d.version++;
  return null;
}

export function inventoryRoutes() {
  return [
    ['POST', /^\/__e2e\/inv\/reset$/, () => { fresh(); return [204, null]; }],
    /* INV-x: the units of a warehouse, one unit, reservations */
    ['GET', /^\/inventory\/units\?/, (u) => { const q = new URL(`http://x${u}`).searchParams; const res = (x) => S.reservations.filter((r) => r.unitId === x.id && r.state === 'active').reduce((t, r) => t + r.qty, 0);
      return [200, { items: S.units.filter((x) => x.warehouseId === q.get('warehouseId') && (!q.get('itemId') || x.itemId === q.get('itemId')) && x.status === 'active').map(({ moves, qhist, ...x }) => ({ ...x, ...traceView(x), reserved: res(x), free: x.left - res(x) })), can: { reserve: true } }]; }],
    ['GET', /^\/inventory\/units\/[^/]+$/, (u) => { const x = S.units.find((y) => y.id === u.split('/')[3]); if (!x) return problem(404, 'not-found', 'Not found'); const rs = S.reservations.filter((r) => r.unitId === x.id && r.state === 'active'); const reserved = rs.reduce((t, r) => t + r.qty, 0); const { moves, qhist, ...unit } = x; const it = S.items.find((i) => i.id === x.itemId); const w = S.whs.find((y) => y.id === x.warehouseId);
      const parent = x.parentId ? S.units.find((y) => y.id === x.parentId) : null;
      return [200, { unit: { ...unit, ...traceView(x), reserved, free: x.left - reserved }, item: it, warehouse: { id: w.id, code: w.code, name: w.name, legalEntityId: w.legalEntityId }, reservations: rs.map((r) => ({ id: r.id, qty: r.qty, owner: r.owner, note: null })), moves,
        parent: parent ? { id: parent.id, serial: parent.serial } : null, children: S.units.filter((y) => y.parentId === x.id).map((y) => ({ id: y.id, serial: y.serial, nominal: y.nominal, left: y.left, status: y.status, quality: y.quality, markVerified: y.markVerified ?? null })),
        quality: qhist ?? [], certificates: S.certs.filter((c) => c.heats.some((h) => h.key === x.heatKey)).map((c) => ({ id: c.id, issuer: c.issuer, number: c.number, revision: c.revision, type: c.type, state: c.state, revokedReason: c.revokedReason ?? null })),
        cut: x.cut ?? null, can: { reserve: true, cut: S.role !== 'qc', quality: S.role === 'qc' } }]; }],
    /* AUD-RD #20: a cut keeps every mm (the real ledger); the kerf and scrap become a loss piece and a drafted scrap document */
    ['POST', /^\/inventory\/units\/[^/]+\/cut$/, (u, raw) => { const x = S.units.find((y) => y.id === u.split('/')[3]); const b = body(raw); if (S.role === 'qc') return problem(403, 'permission-denied', 'Needs inventory.stock.issue');
      const k = JSON.stringify([x.id, b]); if (S.cuts.has(k)) return [201, { cutId: S.cuts.get(k), replay: true, children: [], scrapDocumentId: null }];
      if (x.status !== 'active') return problem(409, 'invalid-state', 'Only a unit in stock is cut'); if (x.quality === 'rejected') return problem(409, 'unit-quality', 'A rejected piece is not cut');
      const mm = dom.toMm(x.left, 'm'); const led = dom.cutLedger(mm, { children: b.children.map((c) => c.mm), remnant: b.remnant?.mm ?? 0, kerf: b.kerfMm, scrap: b.scrapMm });
      if (!led.ok) return problem(409, 'cut-ledger', 'The cut does not add up', led.issues);
      const cutId = nid('cut'); const pieces = [...b.children, ...(b.remnant ? [b.remnant] : [])]; const traced = !!x.heatKey;
      x.moves.push({ qty: -x.left, left: 0, on: b.cutOn, kind: 'cut', number: null, documentId: null }); x.left = 0; x.status = 'cut';
      const make = (serial, mmv, q, verified) => { const qty = mmv / 1000; const c = { id: `u-${serial.toLowerCase()}`, itemId: x.itemId, warehouseId: x.warehouseId, serial, nominal: qty, left: qty, marksStart: null, countsDown: false, maker: x.maker, batch: null, status: 'active', heatKey: x.heatKey, heatMaker: x.heatMaker, heatNo: x.heatNo, quality: q, parentId: x.id, mark: x.mark, markVerified: verified, createdBy: S.role, moves: [{ qty, left: qty, on: b.cutOn, kind: 'cut', number: null, documentId: null }] }; if (traced) qlog(c, null, q, 'cut'); S.units.push(c); return c; };
      const kids = pieces.map((c) => make(c.serial, c.mm, traced ? dom.childQuality(x.quality, c.markVerified) : 'released', traced ? c.markVerified : null));
      let scrapDocumentId = null; const loss = b.kerfMm + b.scrapMm;
      if (loss > 0) { const l = make(`${x.serial}/L-${cutId.slice(-4)}`, loss, 'rejected', null); const d = { id: nid('d'), legalEntityId: LE, warehouseId: x.warehouseId, toWarehouseId: null, kind: 'scrap', number: null, docDate: b.cutOn, projectId: null, partyName: null, reason: `Cut ${x.serial}`, state: 'draft', version: 1, orderId: null, voucherId: null, reversesId: null, reversedById: null };
        S.docs.push(d); S.lines.push({ id: nid('l'), documentId: d.id, itemId: x.itemId, qty: l.left, units: { out: [{ unitId: l.id, qty: l.left }] }, orderLineId: null, unitCost: null, value: null, note: null, sourceLineId: null, returnedQty: 0 }); scrapDocumentId = d.id; }
      x.cut = { parentMm: mm, kerfMm: b.kerfMm, scrapMm: b.scrapMm, cutOn: b.cutOn, note: null, remnantId: b.remnant ? `u-${b.remnant.serial.toLowerCase()}` : null };
      S.cuts.set(k, cutId); return [201, { cutId, replay: false, children: kids.map((c) => ({ id: c.id, serial: c.serial })), scrapDocumentId }]; }],
    ['POST', /^\/inventory\/units\/[^/]+\/quality$/, (u, raw) => { const x = S.units.find((y) => y.id === u.split('/')[3]); const b = body(raw); if (S.role !== 'qc') return problem(403, 'permission-denied', 'Needs quality.record.manage');
      if (!dom.qualityMove(x.quality, b.to)) return problem(409, 'quality-move', 'Not possible'); if (b.to !== 'released' && (b.reason ?? '').trim().length < 3) return problem(409, 'note-required', 'Reason');
      if (b.to === 'released') { const bl = dom.releaseBlockers({ heatKnown: !!x.heatKey, makerKnown: !!x.heatMaker, activeCertificates: x.heatKey ? certsOf(x.heatKey) : 0, markVerified: x.markVerified ?? null, state: x.quality }); if (bl.length) return problem(409, 'release-blocked', 'Not yet', bl); }
      const from = x.quality; x.quality = b.to; qlog(x, from, b.to, 'decision', b.reason ?? null); return [200, { from, to: b.to, serial: x.serial }]; }],
    ['POST', /^\/inventory\/units\/[^/]+\/mark-verified$/, (u) => { const x = S.units.find((y) => y.id === u.split('/')[3]); if (S.role !== 'qc') return problem(403, 'permission-denied', 'Needs quality.record.manage'); if (x.createdBy === S.role) return problem(403, 'own-piece', 'Own piece');
      x.markVerified = true; qlog(x, x.quality, x.quality, 'mark-verified'); return [204, null]; }],
    ['GET', /^\/inventory\/certificates\?/, () => [200, { items: S.certs.map((c) => ({ ...c, heats: c.heats.map((h) => ({ id: h.key, maker: h.maker, heatNo: h.heatNo, grade: h.grade ?? null })) })), can: { save: S.role !== 'qc', revoke: S.role === 'qc' } }]],
    ['POST', /^\/inventory\/certificates$/, (u, raw) => { const b = body(raw); if (S.role === 'qc') return problem(403, 'permission-denied', 'Needs inventory.stock.receive');
      let c = S.certs.find((y) => y.issuer === b.issuer && y.number === b.number && y.revision === (b.revision || '0')); let created = false;
      if (c && c.state !== 'active') return problem(409, 'certificate-revoked', 'Revoked');
      if (!c) { c = { id: nid('c'), issuer: b.issuer, number: b.number, revision: b.revision || '0', type: b.type ?? null, issuedOn: b.issuedOn ?? null, sha256: null, state: 'active', revokedReason: null, heats: [] }; S.certs.push(c); created = true; }
      let linked = 0; for (const h of b.heats) { const k2 = dom.heatKey(h.maker, h.heatNo); if (!k2.key || c.heats.some((y) => y.key === k2.key)) continue; c.heats.push({ key: k2.key, maker: k2.maker, heatNo: k2.heat, grade: h.grade ?? null }); linked++; }
      if (b.fileId) c.files = [{ id: b.fileId, name: 'رسید.pdf', size: 1024 }];
      return [201, { id: c.id, created, linked }]; }],
    ['GET', /^\/inventory\/certificates\/[^/]+\/impact$/, (u) => { const c = S.certs.find((y) => y.id === u.split('/')[3]); return [200, impactOf(c)]; }],
    ['POST', /^\/inventory\/certificates\/[^/]+\/revoke$/, (u, raw) => { const c = S.certs.find((y) => y.id === u.split('/')[3]); const b = body(raw); if (S.role !== 'qc') return problem(403, 'permission-denied', 'Needs quality.record.manage');
      if (c.state !== 'active') return problem(409, 'invalid-state', 'Already revoked'); const imp = impactOf(c); c.state = 'revoked'; c.revokedReason = b.reason;
      const held = []; for (const iu of imp.units) { const x = S.units.find((y) => y.id === iu.id); if (x.quality === 'released' && x.status !== 'cut') { x.quality = 'hold'; qlog(x, 'released', 'hold', 'certificate-revoked', b.reason); held.push(x.id); } }
      return [200, { ...imp, held }]; }],
    ['POST', /^\/inventory\/units\/[^/]+\/reservations$/, (u, raw) => { const x = S.units.find((y) => y.id === u.split('/')[3]); const b = body(raw); const reserved = S.reservations.filter((r) => r.unitId === x.id && r.state === 'active').reduce((t, r) => t + r.qty, 0);
      if (!dom.canReserve({ left: x.left, reserved }, b.qty)) return problem(409, 'unit-free', 'Not that much free on this unit'); const r = { id: nid('r'), unitId: x.id, qty: b.qty, owner: b.owner, state: 'active' }; S.reservations.push(r); return [201, { id: r.id }]; }],
    ['POST', /^\/inventory\/reservations\/[^/]+\/release$/, (u) => { const r = S.reservations.find((y) => y.id === u.split('/')[3]); if (!r || r.state !== 'active') return problem(409, 'invalid-state', 'Only an active reservation'); r.state = 'released'; return [204, null]; }],
    ['POST', /^\/__e2e\/inv\/role$/, (u, raw) => { S.role = body(raw).role; return [204, null]; }],
    ['GET', /^\/inventory\/places$/, () => [200, { entities: S.role === 'manager' ? [{ id: LE, name: 'شرکت نمونه', currency: 'IRR' }] : [], projects: S.role === 'manager' ? [{ id: P1, code: 'A', name: 'برج مسکونی الف', legalEntityId: LE }] : [], canItems: S.role === 'manager', targets: [{ id: P1, code: 'A', name: 'برج مسکونی الف', legalEntityId: LE }] }]],
    ['GET', /^\/inventory\/items/, (u) => { const q = new URL(`http://x${u}`).searchParams.get('search')?.trim(); return [200, { items: S.items.filter((x) => !q || x.code.includes(q.toUpperCase()) || x.name.includes(q)) }]; }],
    ['POST', /^\/inventory\/items$/, (u, raw) => {
      if (S.role !== 'manager') return problem(403, 'permission-denied', 'Needs inventory.settings.manage');
      const b = body(raw); const code = b.code.trim().toUpperCase();
      if (S.items.some((x) => x.code === code)) return problem(409, 'duplicate-code', 'An item with this code exists');
      const it = { id: nid('i'), code, name: b.name, unit: b.unit, group: b.group ?? null, stocked: b.stocked ?? true, taxCode: null, reorder: null, status: 'active', version: 1, unitTracked: !!b.unitTracked || !!b.heatTraced, heatTraced: !!b.heatTraced };
      S.items.push(it); return [201, { id: it.id }];
    }],
    ['PUT', /^\/inventory\/items\/[^/]+$/, (u, raw) => { const it = S.items.find((x) => x.id === u.split('/')[3]); const b = body(raw); if (b.expectedVersion !== it.version) return problem(409, 'version-conflict', 'Changed'); Object.assign(it, { code: b.code.toUpperCase(), name: b.name, unit: b.unit, group: b.group ?? null }); it.version++; return [200, { id: it.id }]; }],
    ['GET', /^\/inventory\/warehouses(\?.*)?$/, () => [200, { items: S.whs.map((w) => ({ ...w, can: can() })) }]],
    ['POST', /^\/inventory\/warehouses$/, (u, raw) => {
      if (S.role !== 'manager') return problem(403, 'permission-denied', 'Needs inventory.settings.manage');
      const b = body(raw); const w = { id: nid('w'), legalEntityId: b.legalEntityId, projectId: b.projectId ?? null, code: b.code.toUpperCase(), name: b.name, kind: b.kind, keepers: [], status: 'active', version: 1 };
      S.whs.push(w); return [201, { id: w.id }];
    }],
    ['GET', /^\/inventory\/warehouses\/[^/]+\/stock$/, (u) => {
      const w = S.whs.find((x) => x.id === u.split('/')[3]); if (!w) return problem(404, 'not-found', 'Not found');
      const items = S.items.map((it) => ({ it, b: balOf(w.id, it.id) })).filter((x) => x.b.qty || x.b.value).map(({ it, b }) => ({ itemId: it.id, code: it.code, name: it.name, unit: it.unit, qty: b.qty, value: b.value, average: b.qty > 0 ? b.value / b.qty : null }));
      return [200, { warehouse: { ...w, can: can() }, currency: 'IRR', items, total: items.reduce((s, x) => s + x.value, 0) }];
    }],
    ['GET', /^\/inventory\/warehouses\/[^/]+\/items\/[^/]+\/card$/, (u) => {
      const [, , , wid, , iid] = u.split('/'); const w = S.whs.find((x) => x.id === wid); const it = S.items.find((x) => x.id === iid);
      return [200, { warehouse: w, item: it, currency: 'IRR', moves: S.moves.filter((m) => m.warehouseId === wid && m.itemId === iid).map((m) => ({ ...m, number: S.docs.find((d) => d.id === m.documentId)?.number ?? null })) }];
    }],
    ['GET', /^\/inventory\/warehouses\/[^/]+\/open-orders$/, () => [200, { items: S.orders.map((o) => ({ ...o, lines: o.lines.map((l) => ({ ...l, left: l.qty - l.received })).filter((l) => l.left > 0) })).filter((o) => o.lines.length) }]],
    ['GET', /^\/inventory\/warehouses\/[^/]+\/documents$/, (u) => { const wid = u.split('/')[3]; return [200, { warehouse: { ...S.whs.find((x) => x.id === wid), can: can() }, items: S.docs.filter((d) => d.warehouseId === wid || d.toWarehouseId === wid).slice().reverse() }]; }],
    ['POST', /^\/inventory\/documents$/, (u, raw) => {
      const b = body(raw);
      if (b.kind === 'receipt' && !b.orderId && !b.reason?.trim()) return problem(400, 'validation', 'A receipt without an order says why');
      if ((b.kind === 'issue' || b.kind === 'return-in') && !b.projectId) return problem(400, 'validation', 'An issue goes to a project');
      /* INV-05, INV-06: a return names its source line */
      if ((b.kind === 'return-in' || b.kind === 'return-supplier') && b.lines.some((l) => !S.lines.find((x) => x.id === l.sourceLineId))) return problem(400, 'validation', 'A return names the line it returns');
      if (b.kind === 'scrap' && S.role !== 'manager') return problem(403, 'permission-denied', 'Needs inventory.stock.adjust');
      /* INV-x: an item kept by unit names its units (the real rule) */
      const uIssues = b.lines.flatMap((l, i) => (S.items.find((x) => x.id === l.itemId)?.unitTracked ? dom.checkUnitShape(dom.unitDirection(b.kind), l.qty, l.units ?? {}, new Set(S.units.filter((u) => u.itemId === l.itemId).map((u) => u.serial))).map((x) => `lines.${i}:${x.code}`) : []));
      if (uIssues.length) return [400, { type: 'https://pax/problems/validation', title: 'The units of a line need attention', status: 400, slug: 'validation', errors: uIssues.map((m) => ({ path: 'units', message: m })) }];
      const d = { id: nid('d'), legalEntityId: LE, warehouseId: b.warehouseId, toWarehouseId: b.toWarehouseId ?? null, kind: b.kind, number: null, docDate: b.docDate, projectId: b.projectId ?? null, activityId: null, partyCode: null, partyName: b.partyName ?? null,
        orderId: b.orderId ?? null, deliveryRef: null, reason: b.reason ?? null, note: null, state: 'draft', postedAt: null, reversesId: null, reversedById: null, voucherId: null, version: 1 };
      S.docs.push(d);
      for (const l of b.lines) S.lines.push({ id: nid('l'), documentId: d.id, itemId: l.itemId, qty: l.qty, units: l.units ?? null, orderLineId: l.orderLineId ?? null, unitCost: b.kind === 'receipt' ? (l.orderLineId ? S.orders.flatMap((o) => o.lines).find((x) => x.id === l.orderLineId).unitPrice : l.unitCost ?? null) : null, value: null, note: null, sourceLineId: l.sourceLineId ?? null, returnedQty: 0 });
      return [201, { id: d.id }];
    }],
    ['GET', /^\/inventory\/documents\/[^/]+$/, (u) => { const d = S.docs.find((x) => x.id === u.split('/')[3]); if (!d) return problem(404, 'not-found', 'Not found'); return [200, { document: docView(d), warehouse: { ...S.whs.find((w) => w.id === d.warehouseId), can: can() }, currency: 'IRR' }]; }],
    ['POST', /^\/inventory\/documents\/[^/]+\/post$/, (u, raw) => {
      const d = S.docs.find((x) => x.id === u.split('/')[3]); const b = body(raw);
      if (d.state !== 'draft') return problem(409, 'invalid-state', 'Already posted or cancelled');
      if (b.expectedVersion !== d.version) return problem(409, 'version-conflict', 'Changed meanwhile');
      /* INV-10: in the mock one person drafts and posts; the storekeeper may not post his own receipt without an order */
      /* against an order: never beyond what is left */
      for (const l of S.lines.filter((x) => x.documentId === d.id && x.orderLineId)) { const ol = S.orders.flatMap((o) => o.lines).find((x) => x.id === l.orderLineId); if (l.qty > ol.qty - ol.received) return problem(409, 'over-order', 'More than is left to receive on the order', [`over-order:${ol.id}`]); }
      if (d.kind === 'receipt' && !d.orderId && S.role !== 'manager') return problem(403, 'permission-denied', 'A receipt without an order is posted by someone other than who drafted it');
      for (const l of S.lines.filter((x) => x.documentId === d.id && x.sourceLineId)) { const src = S.lines.find((x) => x.id === l.sourceLineId); if (l.qty > src.qty - (src.returnedQty ?? 0)) return problem(409, 'over-return', 'More than is left to return on that line', [`over-return:${src.id}`]); l.unitCost = src.value / src.qty; }
      /* INV-x: units move with the document (length left only from moves) */
      const tl = S.lines.filter((x) => x.documentId === d.id && S.items.find((i) => i.id === x.itemId)?.unitTracked);
      if (d.kind !== 'receipt') {
        const st = new Map(S.units.map((u) => { const rs = S.reservations.filter((r) => r.unitId === u.id && r.state === 'active'); return [u.id, { itemId: u.itemId, warehouseId: u.warehouseId, left: u.left, reserved: rs.reduce((t, r) => t + r.qty, 0), reservations: rs }]; }));
        const ui = tl.flatMap((l) => dom.checkUnitTake(l.itemId, d.warehouseId, l.units?.out ?? [], st).map((x) => `${x.code}:${x.ref}`));
        if (ui.length) return problem(409, 'unit-stock', 'A unit does not have that length free', ui);
        if (d.kind === 'issue') { const q = tl.flatMap((l) => (l.units?.out ?? []).map((t) => S.units.find((x) => x.id === t.unitId)).filter((x) => x && (x.quality ?? 'released') !== 'released').map((x) => `unit-quality:${x.serial}:${x.quality}`)); if (q.length) return problem(409, 'unit-quality', 'Only a released piece is issued', q); }
      }
      const short = post(d);
      if (!short) for (const l of tl) {
        if (d.kind === 'receipt') for (const u of l.units?.in ?? []) { const id = `u-${u.serial.toLowerCase()}`; const traced = !!S.items.find((i) => i.id === l.itemId)?.heatTraced; const hk = traced ? dom.heatKey(u.maker, u.heat) : null;
          const x = { id, itemId: l.itemId, warehouseId: d.warehouseId, serial: u.serial, nominal: u.qty, left: u.qty, marksStart: u.marksStart ?? null, countsDown: !!u.countsDown, maker: u.maker ?? null, batch: null, status: 'active', quality: traced ? 'pending' : 'released', heatKey: hk?.key ?? null, heatMaker: hk?.maker ?? null, heatNo: hk?.heat ?? null, mark: traced ? (u.mark || u.heat || null) : null, markVerified: null, createdBy: S.role, moves: [{ qty: u.qty, left: u.qty, on: d.docDate, kind: 'receipt', number: d.number, documentId: d.id }] };
          if (traced) qlog(x, null, 'pending', 'receipt'); S.units.push(x); }
        else for (const t of l.units?.out ?? []) { const u = S.units.find((x) => x.id === t.unitId); u.left -= t.qty; u.status = u.left <= 0 ? 'empty' : 'active'; u.moves.push({ qty: -t.qty, left: u.left, on: d.docDate, kind: d.kind, number: d.number, documentId: d.id }); }
      }
      if (!short) for (const l of S.lines.filter((x) => x.documentId === d.id && x.orderLineId)) S.orders.flatMap((o) => o.lines).find((x) => x.id === l.orderLineId).received += l.qty;
      if (!short) for (const l of S.lines.filter((x) => x.documentId === d.id && x.sourceLineId)) { const src = S.lines.find((x) => x.id === l.sourceLineId); src.returnedQty = (src.returnedQty ?? 0) + l.qty; }
      if (short) return problem(409, 'negative-stock', 'Not enough stock for this document', short);
      return [200, { number: d.number, voucherId: d.voucherId }];
    }],
    ['POST', /^\/inventory\/documents\/[^/]+\/cancel$/, (u, raw) => { const d = S.docs.find((x) => x.id === u.split('/')[3]); if (d.state !== 'draft' || body(raw).expectedVersion !== d.version) return problem(409, 'version-conflict', 'Changed'); d.state = 'cancelled'; d.version++; return [204, null]; }],
    ['POST', /^\/inventory\/documents\/[^/]+\/reverse$/, (u, raw) => {
      if (S.role !== 'manager') return problem(403, 'permission-denied', 'Needs inventory.stock.adjust');
      const d = S.docs.find((x) => x.id === u.split('/')[3]); const b = body(raw);
      if (d.state !== 'posted' || d.reversedById || d.reversesId) return problem(409, 'invalid-state', 'Not reversible');
      const ms = S.moves.filter((m) => m.documentId === d.id);
      const next = new Map(S.bal); const out = [];
      for (const m of ms) {
        const cur = next.get(key(m.warehouseId, m.itemId)) ?? { qty: 0, value: 0 }; const sign = dom.moveSign(m.kind) * -1;
        const nb = { qty: cur.qty + sign * m.qty, value: cur.value + sign * m.value };
        if (nb.qty < 0) return problem(409, 'negative-stock', 'The stock has moved on', [`negative-stock:${m.itemId}`]);
        next.set(key(m.warehouseId, m.itemId), nb); out.push({ m, nb });
      }
      S.bal = next;
      const r = { ...d, id: nid('d'), docDate: today(), reason: b.reason, reversesId: d.id, reversedById: null, number: `${S.whs.find((w) => w.id === d.warehouseId).code}-RV-${String(seq).padStart(5, '0')}`, voucherId: d.voucherId ? `v-rv-${d.id}` : null, version: 1 };
      S.docs.push(r);
      for (const l of S.lines.filter((x) => x.documentId === d.id)) S.lines.push({ ...l, id: nid('l'), documentId: r.id });
      for (const { m, nb } of out) S.moves.push({ id: nid('m'), warehouseId: m.warehouseId, itemId: m.itemId, kind: REVERSE[m.kind] ?? 'adjust-in', qty: m.qty, value: m.value, movedOn: r.docDate, documentId: r.id, balance: nb });
      d.reversedById = r.id; d.version++;
      return [200, { id: r.id, number: r.number, voucherId: r.voucherId }];
    }],
  ];
}
