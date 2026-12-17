/* F-12 Iranian tax (ADR-098), development only, synthetic data only: the centre of e-invoice records (chain, export,
   receipts), the purchase inbox (scenario E), the VAT return (scenario D), the quarterly file (scenario C, AUD-008
   figures), the statutory books (scenario I) and the calendar, with the real domain rules (@pax/domain ir-tax.ts).
   Reset: POST /__e2e/tax/reset. Nothing here is the law: rates and deadlines are the library's sample rows. */
import { dom } from './mock-incident-scenario.mjs';

let S; let seq;
const body = (raw) => { try { return JSON.parse(raw || '{}'); } catch { return {}; } };
const problem = (status, slug, title, issues = []) => [status, { type: `https://pax/problems/${slug}`, title, status, slug, errors: issues.map((m) => ({ path: 'x', message: m })) }];
const today = () => dom.localDay('IR');
const addDays = (d, k) => new Date(Date.parse(`${d}T00:00:00Z`) + k * 86_400_000).toISOString().slice(0, 10);
const CAN = { view: true, prepare: true, decide: true, finalize: true };
const RULES = [
  { id: 'LR-TAX-01', key: 'ir.vat-rate', value: '10', unit: 'percent', from: '2025-03-21', to: null, source: 'قانون مالیات بر ارزش افزوده، ماده‌ی ۷ + بودجه', url: null, confidence: 'medium', status: 'source-read', note: null },
  { id: 'LR-TAX-09', key: 'ir.einvoice-send-days', value: '12', unit: 'days', from: '2024-11-05', to: null, source: 'اطلاعیه‌ی ۱۴۰۳/۰۸/۱۵', url: null, confidence: 'medium', status: 'source-read', note: null },
  { id: 'LR-TAX-12', key: 'ir.inbox-reply-days', value: '30', unit: 'days', from: '2024-11-05', to: null, source: 'متن رسمی پیدا نشد', url: null, confidence: 'low', status: 'draft', note: null },
  { id: 'LR-TAX-10', key: 'ir.vat-return-due-months', value: '1', unit: 'months', from: '2022-03-21', to: null, source: 'قانون ارزش افزوده، ماده‌ی ۱۹', url: null, confidence: 'medium', status: 'source-read', note: null },
  { id: 'LR-TAX-13', key: 'ir.ttms-due-days', value: '45', unit: 'days', from: '2016-03-20', to: null, source: 'ق.م.م. ماده‌ی ۱۶۹', url: null, confidence: 'medium', status: 'source-read', note: null },
  { id: 'LR-TAX-13-S2', key: 'ir.ttms-due', value: '2026-11-15', unit: 'date', from: '2026-03-21', to: null, period: '1405-Q2', source: 'بخشنامه‌ی ۲۰۰/۱۴۰۵/۵۵', url: null, confidence: 'medium', status: 'source-read', note: null },
  { id: 'LR-TAX-08', key: 'ir.legal-reserve-fraction', value: '0.05', unit: 'fraction', from: '1968-01-01', to: null, source: 'قانون تجارت ۱۴۰', url: null, confidence: 'high', status: 'source-read', note: null },
  { id: 'LR-TAX-08-C', key: 'ir.legal-reserve-cap', value: '0.1', unit: 'fraction', from: '1968-01-01', to: null, source: 'قانون تجارت ۱۴۰', url: null, confidence: 'high', status: 'source-read', note: null },
];
const ITEM = '2330000000017';
const buyer = (code, name, postalCode = '1234567890') => ({ code, name, type: 'natural', nationalId: '0012345679', economicCode: null, postalCode, branch: null });
function docOf(id, label, issueDate, net, vat, state, o = {}) {
  const lines = dom.edocLines([{ description: 'خدمات اجرایی', quantity: '1', unitPrice: String(Math.abs(net)), itemId: ITEM, taxes: vat ? ['VAT'] : [] }], [String(Math.abs(net))], vat ? { code: 'VAT', rate: '10', amount: String(Math.abs(vat)) } : null, 0, net < 0 ? -1 : 1);
  const content = { schema: 'ir-einvoice@1', type: 1, pattern: 'sales', subject: o.subject ?? 'original', issueDate, invoiceLabel: label, seller: { name: 'شرکت نمونه', legalId: '10101010103', economicCode: null, branch: null }, buyer: o.buyer ?? buyer('C1', 'کارفرمای نمونه'), lines, totals: dom.edocTotals(lines, 0), refTaxNumber: o.refTaxNumber ?? null };
  return { id, source: { module: 'finance', type: 'invoice', key: `inv-${id}` }, subject: content.subject, refId: o.refId ?? null, refTaxNumber: content.refTaxNumber, type: 1, pattern: 'sales', taxNumber: dom.taxNumber('A1B2C3', issueDate, ++seq), state, attempt: 1, issueDate, content, issues: o.issues ?? [], fingerprint: 'f', batchId: null, reference: state === 'accepted' ? `REF-${label}` : null, rejectReason: o.rejectReason ?? null, answeredAt: null, version: 1, events: [{ kind: 'created', at: `${issueDate}T08:00:00Z`, name: 'حسابدار نمونه', detail: {} }] };
}
function fresh() {
  seq = 0;
  const d1 = docOf('d1', 'S-101', addDays(today(), -10), 1000, 100, 'accepted');
  S = {
    settings: { enabled: true, companyType: 'private-joint-stock', defaultItemId: null, sellerLegalId: '10101010103', economicCode: null, memoryId: 'A1B2C3', version: 1 },
    docs: [d1,
      docOf('d2', 'SC-1', addDays(today(), -5), -200, -20, 'ready', { subject: 'correction', refId: 'd1', refTaxNumber: d1.taxNumber }),
      docOf('d3', 'S-102', addDays(today(), -8), 600, 60, 'rejected', { buyer: buyer('C4', 'مشتری کد پستی', '1234567899'), rejectReason: 'کد پستی خریدار در ثبت سامانه نیست (bpc)' }),
      docOf('d4', 'S-103', addDays(today(), -2), 400, 40, 'ready'),
      docOf('d5', 'S-104', addDays(today(), -1), 300, 30, 'ready', { issues: [{ path: 'lines.0.itemId', issue: 'item-id' }] })],
    batches: [],
    inbox: [
      { taxNumber: 'TND1000000000000000001', sellerId: '14101234563', sellerName: 'تأمین‌کننده‌ی یک', type: 1, date: addDays(today(), -6), net: '1500', vat: '150', invoice: { id: 'p1', label: 'P-1', net: '1500', vat: '150', party: 'V1' } },
      { taxNumber: 'TNE2000000000000000002', sellerId: '99999999999', sellerName: 'فروشنده‌ی ناشناس', type: 1, date: addDays(today(), -4), net: '200', vat: '20', invoice: null },
      { taxNumber: 'TNE3000000000000000003', sellerId: '10101010103', sellerName: 'تأمین‌کننده‌ی سه', type: 1, date: addDays(today(), -27), net: '110', vat: '11', invoice: { id: 'p3', label: 'P-3', net: '100', vat: '10', party: 'V3' } },
    ].map((x) => ({ ...x, decision: null, reason: null, decidedBy: null, version: 1 })),
    vat: { state: 'draft', version: 0, adjustments: {} },
    ttms: { state: 'draft', version: 0 },
    seals: {},
    exports: [],
  };
}
fresh();
const listView = (d) => { const due = d.state === 'ready' ? addDays(d.issueDate, 12) : null; return { ...d, invoiceId: d.source.key, from: null, due, dueState: dom.deadlineState(due, today()) }; };
const inboxView = (x) => { const m = dom.matchInbox([{ ...x }], x.invoice ? [{ id: x.invoice.id, label: x.invoice.label, sellerIds: [x.sellerId], reference: x.taxNumber, date: x.date, net: x.invoice.net, vat: x.invoice.vat }] : []).matches[0]; const replyDue = addDays(x.date, 30);
  return { ...x, net: x.net, vat: x.vat, replyDue, dueState: x.decision ? 'none' : dom.deadlineState(replyDue, today()), match: m.kind, suggestion: m.suggestion, history: [] }; };
function vatView() {
  const ib = (id) => S.inbox.find((x) => x.invoice?.id === id);
  /* scenario D: P-1's type-1 invoice is accepted in the inbox (its acceptance is the inbox test's), P-2 not sent by its supplier */
  const credit = (id) => { const x = ib(id); return dom.creditOf(id === 'p1' ? '150' : '50', x ? { decision: id === 'p1' ? 'accept' : x.decision, type: x.type } : null, false); };
  const purchases = [{ id: 'p1', label: 'P-1', party: 'V1', net: '1500', vat: '150', ...(({ state, reason }) => ({ credit: state, reason }))(credit('p1')) }, { id: 'p2', label: 'P-2', party: 'V2', net: '500', vat: '50', credit: 'pending', reason: 'not-in-inbox' }];
  const r = dom.vatReturn({ sales: [{ id: 's', label: 'S-D', net: '3000', vat: '300', registered: true }], purchases, carried: '20', ledger: { output: '300', input: '200' }, adjustments: Object.fromEntries(Object.entries(S.vat.adjustments).map(([k, a]) => [k, a.value])), decimals: 0 });
  return { ...r, state: S.vat.state, version: S.vat.version, carriedFrom: { period: '1405-Q2', final: true }, adjustments: Object.entries(S.vat.adjustments).map(([key, a]) => ({ key, ...a })), changedSince: false, deadline: { due: dom.quarterDeadlines(RULES, '1405-Q3')[0].due, rule: 'LR-TAX-10', extended: false }, today: today(), can: { adjust: S.vat.state === 'draft', finalize: S.vat.state === 'draft', reopen: S.vat.state === 'final' } };
}
function ttmsView(period) {
  const party = { code: 'C1', name: 'کارفرمای نمونه', nationalId: '0012345679', postalCode: '1234567890', type: 'natural' };
  const items = period === '1405-Q2' ? [
    { id: 'a', label: 'S-201', side: 'sales', date: '2026-07-01', net: '100', vat: '0', party, scope: 'system', edoc: 'accepted', inbox: null },
    { id: 'b', label: 'S-202', side: 'sales', date: '2026-07-02', net: '60', vat: '0', party, scope: 'system', edoc: 'rejected', inbox: null },
    { id: 'c', label: 'S-203', side: 'sales', date: '2026-07-03', net: '40', vat: '0', party, scope: 'outside', edoc: null, inbox: null },
  ] : [];
  const r = dom.ttmsClassify(items, 0);
  return { ...r, period, state: S.ttms.state, version: S.ttms.version, changedSince: false, deadline: { due: dom.quarterDeadlines(RULES, period)[1].due, rule: dom.quarterDeadlines(RULES, period)[1].rule, extended: dom.quarterDeadlines(RULES, period)[1].extended }, can: { adjust: true, finalize: S.ttms.state === 'draft' && r.blocking === 0, reopen: S.ttms.state === 'final' } };
}
const JROWS = Array.from({ length: 9 }, (_, i) => ({ date: addDays('2026-09-23', i), voucher: String(i + 1), account: i % 3 === 0 ? '111201' : i % 3 === 1 ? '411003' : '211105', name: i % 3 === 0 ? 'حساب‌های دریافتنی' : i % 3 === 1 ? 'فروش خدمات' : 'ارزش افزوده‌ی فروش', description: `سند ${i + 1}`, debit: i % 3 === 0 ? '1100' : '0', credit: i % 3 === 1 ? '1000' : i % 3 === 2 ? '100' : '0' }));

export function irTaxRoutes() {
  return [
    ['POST', /^\/__e2e\/tax\/reset$/, () => { fresh(); return [204, null]; }],
    ['GET', /^\/finance\/entities\/le1\/tax\/overview$/, () => {
      const c = { ready: 0, incomplete: 0, sent: 0, accepted: 0, rejected: 0, late: 0 };
      for (const d of S.docs) { if (d.state === 'ready') { if (d.issues.length) c.incomplete += 1; else c.ready += 1; } else if (c[d.state] !== undefined) c[d.state] += 1; }
      const q = dom.quarterOf(today());
      return [200, { today: today(), settings: S.settings, enabled: S.settings.enabled, library: { version: 1, validity: 'source-read', found: true }, counts: c, inbox: { open: S.inbox.filter((x) => !x.decision).length, near: S.inbox.filter((x) => !x.decision && ['near', 'overdue'].includes(dom.deadlineState(addDays(x.date, 30), today()))).length }, pendingCredit: '50',
        setup: [{ key: 'memory-id', done: true }, { key: 'seller-id', done: true }, { key: 'item-ids', done: true }, { key: 'postal-codes', done: true }, { key: 'adapter', done: true }], setupDone: 100,
        deadlines: [...dom.quarterDeadlines(RULES, dom.previousQuarter(q.key)), ...dom.quarterDeadlines(RULES, q.key)].map((d) => ({ ...d, state: dom.deadlineState(d.due, today()) })), adapters: [], can: CAN }];
    }],
    ['PUT', /^\/finance\/entities\/le1\/tax\/settings$/, (u, raw) => { const b = body(raw); if (b.memoryId && !dom.memoryIdValid(b.memoryId)) return problem(400, 'validation', 'memory'); S.settings = { ...S.settings, ...b, version: S.settings.version + 1 }; return [204, null]; }],
    ['GET', /^\/finance\/entities\/le1\/tax\/documents(\?|$)/, (u) => { const st = new URLSearchParams(u.split('?')[1] ?? '').get('state'); return [200, { today: today(), rule: { id: 'LR-TAX-09', days: '12', status: 'source-read' }, items: S.docs.filter((d) => !st || d.state === st).map(listView), batches: S.batches.map((b) => ({ id: b.id, state: b.state, count: b.docs.length, fingerprint: b.fingerprint, at: b.at, by: 'u1' })), can: CAN }]; }],
    ['GET', /^\/finance\/tax\/documents\/[^/]+$/, (u) => { const d = S.docs.find((x) => x.id === u.split('/')[4]); if (!d) return problem(404, 'not-found', 'Not found'); const root = d.refId ?? d.id;
      return [200, { doc: d, le: 'le1', chain: S.docs.filter((x) => x.id === root || x.refId === root), events: d.events, can: CAN }]; }],
    ['POST', /^\/finance\/tax\/documents\/[^/]+\/recheck$/, (u) => { const d = S.docs.find((x) => x.id === u.split('/')[4]); if (d.state === 'rejected') { d.state = 'ready'; d.attempt += 1; d.content.buyer.postalCode = '1234567890'; d.events.push({ kind: 'prepared-again', at: new Date().toISOString(), name: 'حسابدار نمونه', detail: {} }); } return [200, { state: d.state, issues: d.issues, attempt: d.attempt }]; }],
    ['POST', /^\/finance\/entities\/le1\/tax\/exports$/, (u, raw) => { const ids = body(raw).ids ?? []; const docs = S.docs.filter((d) => ids.includes(d.id));
      if (docs.some((d) => !dom.edocCan(d.state, 'export', d.issues.length > 0))) return problem(409, 'not-exportable', 'not exportable');
      const id = `00000000-0000-7000-8000-${String(S.batches.length + 1).padStart(12, '0')}`; const fingerprint = `fp${S.batches.length + 1}`.padEnd(64, '0');
      for (const d of docs) { d.state = 'sent'; d.batchId = id; d.events.push({ kind: 'exported', at: new Date().toISOString(), name: 'حسابدار نمونه', detail: {} }); }
      S.batches.unshift({ id, state: 'sent', docs: docs.map((d) => d.id), fingerprint, at: new Date().toISOString() });
      return [201, { batchId: id, fingerprint, mapping: dom.MOADIAN_MAPPING, rows: docs.flatMap((d) => dom.moadianRows(d, () => null)), documents: docs.map((d) => ({ id: d.id, taxNumber: d.taxNumber, content: d.content })) }]; }],
    ['GET', /^\/finance\/entities\/le1\/tax\/exports\/[^/]+$/, (u) => { const b = S.batches.find((x) => x.id === u.split('/').pop()); const docs = S.docs.filter((d) => b.docs.includes(d.id)); return [200, { batchId: b.id, state: b.state, fingerprint: b.fingerprint, at: b.at, mapping: dom.MOADIAN_MAPPING, rows: docs.flatMap((d) => dom.moadianRows(d, () => null)), documents: docs.map((d) => ({ id: d.id, taxNumber: d.taxNumber, content: d.content })) }]; }],
    ['POST', /^\/finance\/entities\/le1\/tax\/exports\/[^/]+\/cancel$/, (u) => { const b = S.batches.find((x) => x.id === u.split('/')[6]); b.state = 'cancelled'; for (const d of S.docs.filter((x) => b.docs.includes(x.id))) { d.state = 'ready'; d.batchId = null; } return [204, null]; }],
    ['POST', /^\/finance\/entities\/le1\/tax\/receipts$/, (u, raw) => { const rows = body(raw).rows ?? []; return [200, { results: rows.map((r, i) => {
      const d = S.docs.find((x) => x.taxNumber === r.taxNumber); if (!d) return { row: i, documentId: null, result: 'unknown' };
      const a = dom.applyReceipt({ state: d.state, reference: d.reference }, { status: r.status, reference: r.reference, reason: r.reason });
      if (a.change === 'applied') { d.state = a.next; d.reference = r.reference; d.rejectReason = r.status === 'rejected' ? r.reason : null; }
      d.events.push({ kind: `receipt-${a.change}`, at: new Date().toISOString(), name: 'حسابدار نمونه', detail: {} });
      return { row: i, documentId: d.id, result: a.change }; }) }]; }],
    ['GET', /^\/finance\/entities\/le1\/tax\/inbox$/, () => [200, { today: today(), items: S.inbox.map(inboxView), onlyInBooks: [{ id: 'p2', label: 'P-2', party: 'V2', partyName: 'تأمین‌کننده‌ی دو', date: addDays(today(), -5), vat: '50', credit: { state: 'pending', reason: 'not-in-inbox' } }], can: CAN }]],
    ['POST', /^\/finance\/entities\/le1\/tax\/inbox\/accept-exact$/, () => { let n = 0; for (const x of S.inbox) if (!x.decision && inboxView(x).match === 'exact') { x.decision = 'accept'; x.decidedBy = 'رئیس حسابداری'; x.version += 1; n += 1; } return [200, { accepted: n }]; }],
    ['POST', /^\/finance\/entities\/le1\/tax\/inbox\/rematch$/, () => [200, { paired: 0 }]],
    ['POST', /^\/finance\/entities\/le1\/tax\/inbox$/, (u, raw) => { const rows = body(raw).rows ?? []; let added = 0; for (const r of rows) if (!S.inbox.some((x) => x.taxNumber === r.taxNumber)) { S.inbox.push({ ...r, invoice: null, decision: null, reason: null, decidedBy: null, version: 1 }); added += 1; } return [200, { added, kept: rows.length - added }]; }],
    ['POST', /^\/finance\/entities\/le1\/tax\/inbox\/[^/]+\/decide$/, (u, raw) => { const b = body(raw); const x = S.inbox.find((i) => i.taxNumber === decodeURIComponent(u.split('/')[6]));
      if (b.decision === 'reject' && !(b.reason ?? '').trim()) return problem(400, 'validation', 'reason'); x.decision = b.decision; x.reason = b.reason; x.decidedBy = 'رئیس حسابداری'; x.version += 1; return [204, null]; }],
    ['POST', /^\/finance\/entities\/le1\/tax\/inbox\/[^/]+\/draft$/, (u) => { const x = S.inbox.find((i) => i.taxNumber === decodeURIComponent(u.split('/')[6])); x.invoice = { id: 'p9', label: 'P-draft', net: x.net, vat: x.vat, party: 'V2' }; return [201, { id: 'p9' }]; }],
    ['GET', /^\/finance\/entities\/le1\/tax\/filings\/vat\/[^/]+$/, () => [200, vatView()]],
    ['PUT', /^\/finance\/entities\/le1\/tax\/filings\/vat\/[^/]+\/adjustments$/, (u, raw) => { const b = body(raw); if ((b.reason ?? '').length < 5) return problem(400, 'validation', 'reason'); if (b.value === null) delete S.vat.adjustments[b.line]; else S.vat.adjustments[b.line] = { value: b.value, reason: b.reason, by: 'u-acc', at: new Date().toISOString() }; S.vat.version += 1; return [204, null]; }],
    ['GET', /^\/finance\/entities\/le1\/tax\/filings\/ttms\/[^/]+$/, (u) => [200, ttmsView(u.split('/').pop())]],
    ['POST', /^\/finance\/entities\/le1\/tax\/filings\/(vat|ttms)\/[^/]+\/finalize$/, (u) => { const f = u.split('/')[6]; S[f].state = 'final'; S[f].version += 1; return [204, null]; }],
    ['POST', /^\/finance\/entities\/le1\/tax\/filings\/(vat|ttms)\/[^/]+\/reopen$/, (u) => { const f = u.split('/')[6]; S[f].state = 'draft'; S[f].version += 1; return [204, null]; }],
    ['GET', /^\/finance\/entities\/le1\/tax\/quarters\/\d+$/, (u) => [200, { year: Number(u.split('/').pop()), quarters: ['Q1', 'Q2', 'Q3', 'Q4'].map((q, i) => ({ period: `1405-${q}`, state: 'draft', output: String([120, 80, 300, 0][i]), input: String([90, 100, 150, 0][i]), payable: '0' })) }]],
    ['GET', /^\/finance\/entities\/le1\/tax\/year-end\/[^/]+$/, () => { const r = dom.legalReserve({ netProfit: '1000', capital: '5000', reserveBefore: '450', companyType: S.settings.companyType, fraction: '0.05', capFraction: '0.1', decimals: 0 }); return [200, { year: 1405, end: '2027-03-20', netProfit: '1000', capital: '5000', reserveBefore: '450', companyType: S.settings.companyType, reserve: { ...r, sources: ['LR-TAX-08', 'LR-TAX-08-C'] }, tax: { declared: '250', booked: '0', provision: '250', source: 'LR-TAX-07' }, proposals: [], can: { propose: true } }]; }],
    ['POST', /^\/finance\/entities\/le1\/tax\/year-end\/[^/]+\/propose$/, () => [201, { voucherId: 'v-ye' }]],
    ['GET', /^\/finance\/entities\/le1\/tax\/books$/, () => [200, { years: [{ id: 'y1', year: 1405, startsOn: '2026-03-21', endsOn: '2027-03-20', seal: S.seals.y1 ?? null }], exports: S.exports, can: CAN }]],
    ['GET', /^\/finance\/entities\/le1\/tax\/journal/, (u) => { const per = Number(new URLSearchParams(u.split('?')[1]).get('perPage') ?? 30); const j = dom.journalPages(JROWS, per, 0, 1); return [200, { from: '2026-09-23', to: '2026-10-22', perPage: per, ...j, seal: S.seals.y1 ? { code: S.seals.y1.code, on: S.seals.y1.on } : null, entity: 'شرکت نمونه' }]; }],
    ['PUT', /^\/finance\/entities\/le1\/tax\/books\/[^/]+\/seal$/, (u, raw) => { const b = body(raw); S.seals.y1 = { code: b.code, on: b.sealedOn, note: b.note }; return [204, null]; }],
    ['POST', /^\/finance\/entities\/le1\/tax\/ebooks$/, (u, raw) => { const b = body(raw); const rows = dom.ebookRows(JROWS.map((r, i) => ({ ...r, line: i + 1, details: [] })), 0); const fingerprint = 'e'.repeat(64); S.exports.unshift({ id: `ex${S.exports.length + 1}`, from: b.from, to: b.to, layout: 'ir-ebooks-draft-1', fingerprint, rows: rows.length, at: new Date().toISOString(), stale: false });
      return [200, { from: b.from, to: b.to, layout: dom.EBOOKS_LAYOUT, columns: dom.EBOOKS_LAYOUT.columns, rows, fingerprint, sealMissing: !S.seals.y1 }]; }],
    ['GET', /^\/finance\/entities\/le1\/tax\/calendar$/, () => { const q = dom.quarterOf(today()); const items = [dom.previousQuarter(q.key), q.key].flatMap((p) => dom.quarterDeadlines(RULES, p).map((d) => ({ ...d, state: dom.deadlineState(d.due, today()), open: 1 })));
      items.push({ kind: 'inbox-reply', period: null, due: addDays(S.inbox[2].date, 30), state: dom.deadlineState(addDays(S.inbox[2].date, 30), today()), open: S.inbox.filter((x) => !x.decision).length, rule: 'LR-TAX-12', status: 'draft', extended: false });
      return [200, { today: today(), quarter: q, items: items.sort((a, b) => String(a.due).localeCompare(String(b.due))), library: { version: 1, found: true } }]; }],
    ['GET', /^\/finance\/entities\/le1\/tax\/rates$/, () => [200, { library: { version: 1, validity: 'source-read', rules: RULES }, company: [], can: { manage: true } }]],
  ];
}
