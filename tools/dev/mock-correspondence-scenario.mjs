/* Correspondence (COR-1, ADR-091) for the mock API: fake letters only. An outgoing letter sent and partly answered and
   overdue, an incoming letter referred to the signed-in person, a draft of theirs, a letter waiting for their
   signature, and a secret letter seen only as a header. PDFs are made with pdf-lib (Latin text: the mock only checks
   that the viewer draws pages). */
import { PDFDocument, StandardFonts } from 'pdf-lib';

const U1 = '0193aaaa-0000-7000-8000-0000000000a1'; const U2 = '0193aaaa-0000-7000-8000-0000000000a2';
const P1 = '0193aaaa-0000-7000-8000-000000000101';
export const COR = {
  out: 'c0000000-0000-7000-8000-00000000c001', inc: 'c0000000-0000-7000-8000-00000000c002', draft: 'c0000000-0000-7000-8000-00000000c003',
  sign: 'c0000000-0000-7000-8000-00000000c004', secret: 'c0000000-0000-7000-8000-00000000c005',
};
async function pdf(lines, pages = 1) {
  const d = await PDFDocument.create(); const f = await d.embedFont(StandardFonts.Helvetica);
  for (let p = 0; p < pages; p++) { const pg = d.addPage([595, 842]); lines.forEach((l, i) => pg.drawText(l, { x: 60, y: 760 - i * 22, size: 13, font: f })); }
  return Buffer.from(await d.save());
}
const PDFS = { letter: await pdf(['PAX mock letter', 'No. A-OUT-1405-0001', 'Signed PDF']), draft: await pdf(['DRAFT', 'PAX mock draft letter']), scan: await pdf(['Incoming scan (mock)'], 2), preview: await pdf(['DRAFT', 'Preview of the letter']) };

const reply = (court, status, overdue, daysLeft) => ({ court, status, overdue, daysLeft });
const base = (o) => ({ legalEntityId: 'le1', projectId: P1, kind: 'letter', classification: 'normal', urgency: 'normal', replyRequired: false, dueOn: null, reply: reply(null, 'none', false, null), from: [], to: [], cc: [], lang: 'fa', version: 3, createdAt: '2026-12-01T08:00:00Z', updatedAt: '2026-12-01T08:00:00Z', sight: 'full', receivedOn: null, senderRef: null, ...o });
const R = (o = {}) => ({ edit: false, submit: false, discard: false, review: false, sign: false, dispatch: false, refer: true, close: false, void: false, reply: false, ...o });
const S = {
  [COR.out]: base({ id: COR.out, direction: 'out', state: 'sent', number: 'A-OUT-1405-0001', numberOn: '2026-12-01', subject: 'اعلام تأخیر در تحویل مصالح', replyRequired: true, dueOn: '2026-12-08', reply: reply('them', 'partial', true, -4),
    to: [{ name: 'مهندس رضایی', title: 'جناب آقای', organization: 'کارفرمای نمونه', email: 'client@example.invalid', answerRequired: true, answered: true }, { name: 'مشاور نمونه', organization: 'مهندسین مشاور', email: 'consult@example.invalid', answerRequired: true, answered: false }],
    cc: [{ name: 'دفتر فنی کارگاه' }], boxes: ['awaiting-them', 'overdue'], pdfSha256: 'a'.repeat(64), signer: { id: U1, name: 'مدیر نمونه' },
    files: [{ id: 'f-att', name: 'برنامه‌ی تحویل.pdf', mime: 'application/pdf', kind: 'pdf', size: 120000, role: 'attachment' }, { id: 'f-out', name: 'A-OUT-1405-0001.pdf', mime: 'application/pdf', kind: 'pdf', size: 31000, role: 'output' }],
    dispatches: [{ id: 'd1', method: 'email', sentOn: '2026-12-01', recipients: 'client@example.invalid', tracking: null, deliveredOn: null, messageId: '<m1@pax>', delivered: true, pdfSha256: 'a'.repeat(64), note: null }],
    steps: [{ step: 1, role: 'sign', userId: U1, name: 'مدیر نمونه', state: 'done', note: null, decidedAt: '2026-12-01T09:00:00Z' }], links: [], backlinks: [{ kind: 'reply-to', letterId: COR.inc, number: 'A-IN-1405-0001', subject: 'پاسخ کارفرما', direction: 'in', state: 'registered', date: '2026-12-05' }],
    rights: R({ dispatch: true, close: true, void: true }) }),
  [COR.inc]: base({ id: COR.inc, direction: 'in', kind: 'reply', state: 'registered', number: 'A-IN-1405-0001', numberOn: '2026-12-05', receivedOn: '2026-12-05', subject: 'پاسخ کارفرما', senderRef: '1234/K', senderDate: '2026-12-04', replyRequired: true, dueOn: '2026-12-14',
    reply: reply('us', 'waiting', false, 2), from: [{ name: 'مهندس رضایی', organization: 'کارفرمای نمونه' }], boxes: ['action', 'awaiting-us'], referralDue: '2026-12-13',
    referrals: [{ id: 'ref-1', from: { id: U2, name: 'سارا احمدی' }, to: { id: U1, name: 'مدیر نمونه' }, instruction: 'reply', note: 'پاسخ تهیه شود', dueOn: '2026-12-13', state: 'open', doneNote: null, doneAt: null, createdAt: '2026-12-05T10:00:00Z', overdue: false }],
    links: [{ kind: 'reply-to', letterId: COR.out, number: 'A-OUT-1405-0001', subject: 'اعلام تأخیر در تحویل مصالح', direction: 'out', date: '2026-12-01' }], backlinks: [],
    files: [{ id: 'f-scan', name: 'scan.pdf', mime: 'application/pdf', kind: 'pdf', size: 210000, role: 'signed_copy' }], steps: [], dispatches: [], rights: R({ reply: true, close: true, void: true }) }),
  [COR.draft]: base({ id: COR.draft, direction: 'out', state: 'draft', number: null, numberOn: null, subject: 'درخواست صورت‌جلسه‌ی تحویل', to: [{ name: 'کارفرمای نمونه', answerRequired: true, answered: false }], boxes: ['drafts'],
    body: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'با سلام و احترام،' }] }, { type: 'paragraph', content: [{ type: 'text', text: 'خواهشمند است دستور فرمایید.' }] }] },
    layout: null, closing: 'با احترام', binding: false, author: { id: U1, name: 'مدیر نمونه' }, signer: { id: U1, name: 'مدیر نمونه' }, steps: [{ step: 1, role: 'sign', userId: U1, name: 'مدیر نمونه', state: 'pending', note: null, decidedAt: null }], files: [], links: [], backlinks: [], referrals: [], dispatches: [], access: [],
    rights: R({ edit: true, submit: true, discard: true }) }),
  [COR.sign]: base({ id: COR.sign, direction: 'out', state: 'awaiting-signature', number: null, numberOn: null, subject: 'اعلام آمادگی تحویل موقت', to: [{ name: 'کارفرمای نمونه', answerRequired: true, answered: false }], boxes: ['sign'],
    steps: [{ step: 1, role: 'review', userId: U2, name: 'سارا احمدی', state: 'done', note: null, decidedAt: '2026-12-10T09:00:00Z' }, { step: 2, role: 'sign', userId: U1, name: 'مدیر نمونه', state: 'pending', note: null, decidedAt: null }],
    signer: { id: U1, name: 'مدیر نمونه' }, files: [], links: [], backlinks: [], referrals: [], dispatches: [], rights: R({ sign: true }) }),
  [COR.secret]: base({ id: COR.secret, direction: 'out', state: 'issued', number: 'A-OUT-1405-0002', numberOn: '2026-12-09', subject: null, classification: 'secret', sight: 'header', to: [{ name: 'هیئت‌مدیره', answerRequired: false, answered: false }], boxes: [], rights: R({ refer: false, register: true }) }),
};
const counts = () => { const c = { action: 0, sign: 0, drafts: 0, dispatch: 0, 'awaiting-us': 0, 'awaiting-them': 0, overdue: 0 }; for (const l of Object.values(S)) for (const b of l.boxes ?? []) c[b]++; return c; };
const SETTINGS = {
  legalEntityId: 'le1', country: 'IR', canManage: true, letterhead: { mode: 'generated', firstPageOnly: true, address: null }, letterheadFiles: [],
  layout: { font: 'vazirmatn', size: 12, lineHeight: 1.8, paraSpace: 0.4, margin: { top: 45, bottom: 25, side: 20 }, meta: { side: 'left', x: 20, y: 18 }, signature: { side: 'left', width: 62, height: 24 }, stamp: { layer: 'front', size: 32, dx: 14, dy: 4 } },
  mailFromName: 'دبیرخانه‌ی پارس سازه', mailReplyTo: 'secretariat@example.invalid', replyDays: 7, workingDays: true,
  stamps: [{ id: 'st1', name: 'مهر شرکت', active: true, fileId: null }],
  signatories: [{ id: 'sg1', userId: U1, legalEntityId: 'le1', name: 'مدیر نمونه', title: 'مدیرعامل', mayBind: true, validFrom: null, validTo: null, stampId: 'st1', active: true, fileId: null, validNow: true },
    { id: 'sg2', userId: U2, legalEntityId: 'le1', name: 'سارا احمدی', title: 'مدیر پروژه', mayBind: false, validFrom: null, validTo: '2026-11-30', stampId: null, active: true, fileId: null, validNow: false }],
  series: [{ direction: 'out', place: 'company', projectId: null, pattern: '{DIR}-{YYYY}-{SEQ:4}', reset: 'year', calendar: 'persian', custom: false }, { direction: 'in', place: 'company', projectId: null, pattern: '{DIR}-{YYYY}-{SEQ:4}', reset: 'year', calendar: 'persian', custom: false }, { direction: 'internal', place: 'company', projectId: null, pattern: '{DIR}-{YYYY}-{SEQ:4}', reset: 'year', calendar: 'persian', custom: false }],
};
export const corPerms = ['correspondence.letter.view', 'correspondence.letter.write', 'correspondence.letter.register', 'correspondence.letter.sign', 'correspondence.letter.confidential', 'correspondence.settings.manage'];

/* the PDFs and files, as bytes */
export function corBinary(method, path) {
  if (method === 'POST' && /^\/correspondence\/letters\/preview$/.test(path)) return PDFS.preview;
  const m = method === 'GET' && path.match(/^\/correspondence\/letters\/([^/?]+)\/(pdf|files\/[^/?]+)/);
  if (!m) return null;
  const l = S[m[1]];
  if (!l) return null;
  if (l.direction === 'in') return PDFS.scan;
  return l.state === 'draft' || l.state === 'awaiting-signature' ? PDFS.draft : PDFS.letter;
}

export const corRoutes = [
  ['GET', /^\/correspondence\/places$/, () => [200, { entities: [{ id: 'le1', name: 'پارس سازه', country: 'IR', companyWide: true }], projects: [{ id: P1, code: 'A', name: 'برج مسکونی الف', legalEntityId: 'le1' }] }]],
  ['GET', /^\/correspondence\/letters(\?.*)?$/, (u) => {
    const q = new URLSearchParams(u.split('?')[1] ?? '');
    const box = q.get('box'); const dir = q.get('direction'); const needle = (q.get('q') ?? '').toLowerCase();
    const items = Object.values(S).filter((l) => (!box || box === 'all' || (l.boxes ?? []).includes(box)) && (!dir || l.direction === dir) && (!needle || `${l.number ?? ''} ${l.subject ?? ''}`.toLowerCase().includes(needle)));
    return [200, { items, counts: counts() }];
  }],
  ['GET', /^\/correspondence\/letters\/[^/]+$/, (u) => { const l = S[u.split('/').pop()]; return l ? [200, l] : [404, { type: 'not-found', title: 'Not found' }]; }],
  ['POST', /^\/correspondence\/letters$/, () => [201, { id: COR.draft }]],
  ['PUT', /^\/correspondence\/letters\/[^/]+$/, () => [204, null]],
  ['POST', /^\/correspondence\/letters\/[^/]+\/sign$/, () => [200, { number: 'A-OUT-1405-0003', sha256: 'b'.repeat(64) }]],
  ['POST', /^\/correspondence\/letters\/[^/]+\/dispatch$/, (_u, raw) => [200, { delivered: JSON.parse(raw || '{}').method === 'email' ? true : null, messageId: null }]],
  ['POST', /^\/correspondence\/letters\/[^/]+\/(submit|review|close|void|discard|referrals)$/, () => [204, null]],
  ['POST', /^\/correspondence\/referrals\/[^/]+\/done$/, () => [204, null]],
  ['POST', /^\/correspondence\/incoming$/, () => [201, { id: COR.inc, number: 'A-IN-1405-0002' }]],
  ['POST', /^\/correspondence\/scans$/, () => [201, { id: '0193aaaa-0000-7000-8000-00000000f5c1', name: 'scan.pdf', mime: 'application/pdf', kind: 'pdf', size: 180000 }]],
  ['GET', /^\/correspondence\/settings\/[^/]+$/, () => [200, SETTINGS]],
  ['PUT', /^\/correspondence\/(settings\/[^/]+|numbering)$/, () => [204, null]],
  ['POST', /^\/correspondence\/(stamps|signatories|contacts)$/, () => [201, { id: 'new-1' }]],
  ['PUT', /^\/correspondence\/(stamps|signatories|contacts)\/[^/]+$/, () => [200, { id: 'x' }]],
  ['GET', /^\/correspondence\/contacts(\?.*)?$/, () => [200, { items: [{ id: 'ct1', name: 'مهندس رضایی', title: 'جناب آقای', organization: 'کارفرمای نمونه', email: 'client@example.invalid' }] }]],
];
