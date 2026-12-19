/* A small stand-in API for looking at the web app's screens without a server (development only). Fake data only: no
   real person, company or record. Start: node tools/dev/web-mock.mjs (port 3998), then the web app with
   PAX_API_DEV=http://127.0.0.1:3998 npm run dev -w @pax/web. Routes not listed answer an empty list or 204. */
import http from 'node:http';
import { dom, scenarioRoutes } from './mock-incident-scenario.mjs';
import { ncrRoutes } from './mock-ncr-scenario.mjs';
import { blobOf, compareRoutes, distributionRoutes, engineeringRoutes, handoverRoutes, queryRoutes, tagRoutes, vendorRoutes } from './mock-engineering-scenario.mjs';
import { progressRoutes } from './mock-progress-scenario.mjs';
import { corBinary, corPerms, corRoutes } from './mock-correspondence-scenario.mjs';
import { inventoryRoutes } from './mock-inventory-scenario.mjs';
import { procurementRoutes } from './mock-procurement-scenario.mjs';
import { equipmentRoutes } from './mock-equipment-scenario.mjs';
import { workFrontsRoutes } from './mock-workfronts-scenario.mjs';
import { payrollPerms, payrollRoutes } from './mock-payroll-scenario.mjs';
import { personnelPerms, personnelRoutes } from './mock-personnel-scenario.mjs';
import { irTaxRoutes } from './mock-irtax-scenario.mjs';
import { claimRoutes } from './mock-claims-scenario.mjs';
import { clientReportRoutes } from './mock-client-reports-scenario.mjs';
const RECALLS = [
  { versionNo: 1, reason: 'Guardrail height check was wrong', at: '2026-12-03 04:00:00', current: false, all: Array.from({ length: 20 }, (_, k) => ({ label: `QC-CHK-${String(k + 1).padStart(3, '0')}`, link: `/quality/checklist/c${k + 1}` })) },
  { versionNo: 2, reason: 'Toe-board check missing', at: '2026-12-04 04:00:00', current: true, all: Array.from({ length: 5 }, (_, k) => ({ label: `QC-CHK-${String(k + 21).padStart(3, '0')}`, link: `/quality/checklist/c${k + 21}` })) },
];

const U1 = '0193aaaa-0000-7000-8000-0000000000a1'; const U2 = '0193aaaa-0000-7000-8000-0000000000a2';
const P1 = '0193aaaa-0000-7000-8000-000000000101';
const names = { [U1]: 'مدیر نمونه', [U2]: 'سارا احمدی' };
const perms = ['site.workfront.view', 'site.workfront.plan', 'site.workfront.risk-approve', 'equipment.machine.view', 'equipment.machine.manage', 'equipment.usage.record', 'equipment.maintenance.manage', 'equipment.rate.manage', 'equipment.safety.permit', 'procurement.requisition.create', 'procurement.requisition.approve', 'procurement.order.view', 'procurement.order.manage', 'procurement.order.approve', 'inventory.stock.view', 'inventory.stock.receive', 'inventory.stock.issue', 'inventory.stock.count', 'inventory.stock.adjust', 'inventory.settings.manage', 'hr.attendance.view', 'hr.attendance.manage', 'hr.clock.import', 'staff.employee.view', 'staff.employee.manage', 'staff.leave.view', 'company-core.legal-entity.view', 'company-core.legal-entity.manage', 'company-core.org-unit.view', 'library.template.view', 'library.template.manage', 'finance.ledger.view', 'finance.voucher.write', 'finance.payment.request', 'finance.payment.approve', 'finance.voucher.post', 'finance.chart.manage', 'finance.period.manage', 'quality.record.view', 'quality.record.request', 'quality.record.manage', 'company-core.project.view', 'company-core.member.view', 'company-core.profile.view', 'company-core.management-profile.view', 'company-core.management-profile.manage', 'company-core.operational-unit.view',
  'hse-quality.report.create', 'hse-quality.record.view', 'hse-quality.record.manage', 'site.report.view', 'forms.entry.create', 'project-controls.schedule.view',
  'engineering.document.view', 'engineering.document.manage', 'engineering.document.approve', 'engineering.transmittal.send', 'engineering.external.review',
  'contracts.contract.view', 'contracts.contract.manage', 'contracts.certificate.prepare', 'contracts.certificate.approve', 'contracts.revision.approve', 'contracts.rates.view', ...corPerms, ...payrollPerms, ...personnelPerms];
const project = { id: P1, code: 'A', name: 'برج مسکونی الف', legalEntityId: 'le1', orgUnitId: null, operationalUnitId: null, status: 'active', contractScope: ['G', 'E', 'P', 'C'] };

const Lz = (fa, en, fr) => ({ fa, en, fr });
const LEAVE_FORM = {
  key: 'leave', code: 'LV', group: 'internal', owner: 'hr', scope: 'either', name: Lz('درخواست مرخصی', 'Leave request', 'Demande de congé'), approval: true, client: null, incoming: false, personnel: true,
  requester: Lz('درخواست‌کننده', 'Requester', 'Demandeur'),
  stages: [{ key: 'supervisor', label: Lz('سرپرست مستقیم', 'Supervisor', 'Responsable direct') }, { key: 'hr', label: Lz('امور اداری', 'HR and administration', 'Ressources humaines') }, { key: 'pm', label: Lz('مدیر پروژه', 'Project manager', 'Chef de projet') }],
  extraSignatures: [], titleFields: ['p'],
  definition: { schemaVersion: 1, fields: [
    { key: 'p', type: 'person', label: Lz('نام و نام خانوادگی', 'Full name', 'Nom et prénom'), required: true },
    { key: 'type', type: 'select', label: Lz('نوع مرخصی', 'Leave type', 'Type de congé'), required: true, options: [{ value: 'annual', label: Lz('استحقاقی', 'Annual', 'Congé payé') }] },
    { key: 'from', type: 'date', label: Lz('از تاریخ', 'From', 'Du') }, { key: 'to', type: 'date', label: Lz('تا تاریخ', 'To', 'Au') },
    { key: 'why', type: 'textarea', label: Lz('توضیح', 'Reason', 'Motif') },
  ] },
};
const LEAVE = {
  id: 's-leave', form: 'leave', code: 'LV', number: 'LV-1405-0007', revision: 0, title: 'درخواست مرخصی — سارا احمدی', status: 'approved', projectId: null, operationalUnitId: null,
  createdBy: U2, createdAt: '2026-11-20T08:00:00Z', submittedAt: '2026-11-20T08:05:00Z', decidedAt: '2026-11-21T10:00:00Z', stage: null, stageDue: null,
  client: { status: null, sentOn: null, dueOn: null, overdue: false, result: null, sentRef: null, answer: null, answeredOn: null, answerRef: null },
  archive: { no: null, date: null }, amount: null, currency: null, version: 4,
  data: { p: U2, type: 'annual', from: '2026-12-01', to: '2026-12-05', why: 'سفر خانوادگی' }, schema: LEAVE_FORM.definition, returnReason: null, voidReason: null,
  previousId: null, supersededBy: null, files: [], signed: [], actions: [], formInfo: { custom: false, name: LEAVE_FORM.name, approval: true, requester: LEAVE_FORM.requester },
  request: { id: 'r-leave', status: 'approved', round: 1, currentStage: null, due: null,
    route: [
      { key: 'supervisor', name: 'Supervisor', kind: 'approve', skipped: null, groups: [{ label: 'supervisor', members: [U1], fallback: false }] },
      { key: 'hr', name: 'HR', kind: 'approve', skipped: null, groups: [{ label: 'fallback', members: [U1], fallback: true }] },
      { key: 'pm', name: 'Project manager', kind: 'approve', skipped: 'condition', groups: [] },
    ],
    history: [
      { seq: 1, round: 1, stage: null, action: 'submit', actor: U2, onBehalfOf: null, comment: null, reason: null, at: '2026-11-20T08:05:00Z' },
      { seq: 2, round: 1, stage: 'supervisor', action: 'approve', actor: U1, onBehalfOf: null, comment: null, reason: null, at: '2026-11-20T12:00:00Z' },
      { seq: 3, round: 1, stage: 'hr', action: 'approve', actor: U1, onBehalfOf: null, comment: null, reason: null, at: '2026-11-21T10:00:00Z' },
    ] },
  names, can: { edit: false, submit: false, withdraw: false, void: false, remove: false, send: false, answer: false, revise: false, archive: false },
};

/* a long purchase request (90 items) for the multi-page print test (AUD-002 P2) */
const PR_FORM = {
  key: 'purchase-request', code: 'PR', group: 'internal', owner: 'procurement', scope: 'either', name: Lz('درخواست خرید کالا', 'Purchase request', "Demande d'achat"), approval: true, client: null, incoming: false, personnel: false,
  requester: Lz('درخواست‌کننده', 'Requester', 'Demandeur'),
  stages: [{ key: 'supervisor', label: Lz('سرپرست واحد', 'Unit supervisor', "Responsable d'unité") }, { key: 'pm', label: Lz('مدیر پروژه', 'Project manager', 'Chef de projet') }],
  extraSignatures: [], titleFields: ['u'],
  definition: { schemaVersion: 1, fields: [
    { key: 'u', type: 'text', label: Lz('واحد درخواست‌کننده', 'Requesting unit', 'Service demandeur'), required: true },
    { key: 'it', type: 'table', label: Lz('اقلام درخواستی', 'Items', 'Articles'), required: true, columns: [
      { key: 'item', type: 'text', label: Lz('شرح کالا', 'Item', 'Article'), required: true },
      { key: 'qty', type: 'number', label: Lz('مقدار', 'Quantity', 'Quantité'), required: true },
      { key: 'unit', type: 'text', label: Lz('واحد', 'Unit', 'Unité') },
    ] },
    { key: 'why', type: 'textarea', label: Lz('علت درخواست', 'Reason', 'Motif') },
  ] },
};
const LONG_PR = {
  ...LEAVE, id: 's-long', form: 'purchase-request', code: 'PR', number: 'A-PR-1405-0042', title: 'درخواست خرید — مصالح سقف مخزن', projectId: P1,
  data: { u: 'کارگاه شمال', why: 'تأمین مصالح سقف مخزن برای سه ماه آینده', it: Array.from({ length: 90 }, (_, i) => ({ item: `قلم شماره‌ی ${i + 1} — میلگرد آجدار`, qty: 10 + i, unit: 'تن' })) },
  schema: PR_FORM.definition, formInfo: { custom: false, name: PR_FORM.name, approval: true, requester: PR_FORM.requester },
  request: { ...LEAVE.request, route: [
    { key: 'supervisor', name: 'Unit supervisor', kind: 'approve', skipped: null, groups: [{ label: 'supervisor', members: [U1], fallback: false }] },
    { key: 'pm', name: 'Project manager', kind: 'approve', skipped: null, groups: [{ label: 'pm', members: [U1], fallback: false }] },
  ], history: [
    { seq: 1, round: 1, stage: null, action: 'submit', actor: U2, onBehalfOf: null, comment: null, reason: null, at: '2026-11-20T08:05:00Z' },
    { seq: 2, round: 1, stage: 'supervisor', action: 'approve', actor: U1, onBehalfOf: null, comment: null, reason: null, at: '2026-11-20T12:00:00Z' },
    { seq: 3, round: 1, stage: 'pm', action: 'approve', actor: U1, onBehalfOf: null, comment: null, reason: null, at: '2026-11-21T10:00:00Z' },
  ] },
};

const HINC = [
  { id: 'i3', number: 'A-INC-003', kind: 'near-miss', occurredOn: '2026-11-21', occurredTime: '14:10', title: 'سقوط تخته از طبقه‌ی پنجم کنار مسیر تردد', location: 'ضلع شرقی', potential: 'critical', injuryClass: null, category: 6, daysAway: 0, daysRestricted: 0, status: 'review', reportedBy: U2, openActions: 1, overdueActions: 0, actualSeverity: 0, potentialSeverity: 4, highPotential: true, verified: true, eventTypes: ['near-miss', 'dropped-object'] },
  { id: 'i2', number: 'A-INC-002', kind: 'injury', occurredOn: '2026-11-09', occurredTime: '10:00', title: 'بریدگی انگشت هنگام برش', location: 'کارگاه نجاری', potential: 'medium', injuryClass: 'first-aid', category: 4, daysAway: 0, daysRestricted: 0, status: 'closed', reportedBy: U1, openActions: 0, overdueActions: 0, actualSeverity: 1, potentialSeverity: 2, verified: true, eventTypes: ['injury'] },
  { id: 'i1', number: 'A-INC-001', kind: 'injury', occurredOn: '2026-10-24', occurredTime: '08:00', title: 'گیر کردن دست هنگام باز کردن فلنج خط نفتا', location: 'واحد ۲۰۰', potential: 'critical', injuryClass: 'lost-time', category: 2, daysAway: 6, daysRestricted: 4, status: 'investigating', reportedBy: U1, openActions: 2, overdueActions: 1, actualSeverity: 3, potentialSeverity: 4, highPotential: true, verified: true, regulatoryOverdue: true, eventTypes: ['injury', 'loss-of-containment'] },
  { id: 'i4', number: 'A-INC-004', kind: 'injury', occurredOn: '2026-11-26', occurredTime: '07:40', title: 'لغزیدن روی پله‌ی خیس', location: 'ورودی کارگاه', potential: 'medium', injuryClass: null, category: 4, daysAway: 0, daysRestricted: 0, status: 'reported', reportedBy: U2, openActions: 0, overdueActions: 0, actualSeverity: 0, potentialSeverity: 2, verified: false, eventTypes: ['injury'] },
];
const HACT = [
  { id: 'h1', reference: 'A-CAPA-0001', sourceType: 'incident', sourceId: 'i1', sourceNumber: 'A-INC-001', title: 'نصب محافظ مناسب', kind: 'corrective', actionType: 'corrective', priority: 'critical', controlLevel: 'engineering', causeId: 'c3', owner: U2, dueOn: '2026-11-10', originalDue: '2026-11-01', extensionPending: true, status: 'open', history: [], verifiedBy: null, overdue: true },
  { id: 'h2', sourceType: 'incident', sourceId: 'i1', sourceNumber: 'A-INC-001', title: 'آموزش کار ایمن با فلنج', kind: 'preventive', owner: U2, dueOn: '2026-12-05', status: 'done', history: [{ at: '2026-11-20T10:00:00Z', by: U2, step: 'done', note: 'دو جلسه برگزار شد' }], verifiedBy: null, overdue: false },
];
/* the investigation workspace of A-INC-001 */
const WS = {
  scope: 'نشت نفتا و آسیب دست هنگام باز کردن فلنج خط ۲۰۰-P-14', objectives: 'یافتن علت ریشه‌ای و جلوگیری از تکرار', termsOfReference: 'تیم تا ۱۰ آذر علت‌ها را با شواهد روشن کند و توصیه بدهد.', plan: null,
  team: [U1, U2], methods: ['5-why', 'fishbone', 'bow-tie', 'fault-tree', '8d'],
  timeline: [{ id: 't1', at: '2026-10-24T07:30', text: 'صدور مجوز کار سرد', kind: 'fact', source: 'مجوز PTW-118' }, { id: 't2', at: '2026-10-24T07:55', text: 'خط تخلیه نشده بود', kind: 'hypothesis', source: 'شاهد' }, { id: 't3', at: '2026-10-24T08:00', text: 'نشت و گیر کردن دست', kind: 'fact', source: 'گزارش' }],
  evidence: [{ id: 'e1', kind: 'record', description: 'مجوز کار PTW-118', location: 'دفتر ایمنی', collectedBy: 'سارا احمدی', collectedAt: '2026-10-24', fileIds: [], custody: [{ at: '2026-10-24T09:00:00Z', by: 'سارا احمدی', action: 'برداشته و بایگانی شد' }] }, { id: 'e2', kind: 'physical', description: 'واشر فلنج آسیب‌دیده', location: 'انبار شواهد', collectedBy: null, collectedAt: null, fileIds: [], custody: [] }],
  interviews: [{ id: 'iv1', person: 'سرپرست شیفت', role: 'سرپرست', date: '2026-10-25', interviewer: 'سارا احمدی', summary: 'تخلیه‌ی خط در چک‌لیست نبود.', fileIds: [], confidential: false, hidden: false }, { id: 'iv2', person: '', role: null, date: '2026-10-25', interviewer: null, summary: '', fileIds: [], confidential: true, hidden: true }],
  causes: [
    { id: 'c1', level: 'direct', category: 'equipment', text: 'خط هنگام باز کردن فلنج تحت فشار بود', status: 'validated', parentId: null, evidenceIds: ['e1'], validatedBy: U1, validatedAt: '2026-10-28T10:00:00Z' },
    { id: 'c2', level: 'contributing', category: 'procedure', text: 'چک‌لیست ایزوله‌سازی تخلیه‌ی خط را نداشت', status: 'validated', parentId: 'c1', evidenceIds: ['e1'], validatedBy: U1, validatedAt: '2026-10-28T10:00:00Z' },
    { id: 'c3', level: 'root', category: 'management', text: 'بازنگری روش ایزوله‌سازی پس از تغییر فرایند انجام نشد', status: 'hypothesis', parentId: 'c2', evidenceIds: [], validatedBy: null, validatedAt: null },
    { id: 'c4', level: 'contributing', category: 'people', text: 'آموزش کار با فلنج برای پیمانکار تازه', status: 'hypothesis', parentId: 'c1', evidenceIds: [], validatedBy: null, validatedAt: null },
    { id: 'c5', level: 'contributing', category: 'environment', text: 'نور کم در محل', status: 'rejected', parentId: null, evidenceIds: [], validatedBy: U1, validatedAt: '2026-10-28T10:00:00Z' },
  ],
  barriers: [{ id: 'b1', name: 'ایزوله‌سازی و تخلیه‌ی خط', side: 'prevention', state: 'failed', causeId: 'c2', note: null }, { id: 'b2', name: 'تأیید صفر بودن فشار', side: 'prevention', state: 'missing', causeId: 'c1', note: null }, { id: 'b3', name: 'دستکش و شیلد صورت', side: 'mitigation', state: 'effective', causeId: null, note: null }],
  findings: [{ id: 'f1', text: 'فشار باقیمانده پیش از کار سنجیده نشد', status: 'fact', evidenceIds: ['e1'] }],
  recommendations: [{ id: 'r1', text: 'افزودن تأیید صفر بودن فشار به مجوز کار', causeId: 'c2', actionId: 'h1' }, { id: 'r2', text: 'بازنگری روش ایزوله‌سازی پس از هر تغییر فرایند', causeId: 'c3', actionId: null }],
  topEvent: 'نشت نفتا از فلنج', threats: ['فشار باقیمانده در خط', 'واشر فرسوده'], consequences: ['آسیب دست', 'آتش‌سوزی'],
  report: { summary: 'خط پیش از باز کردن تخلیه نشده بود.', conclusions: null, status: 'draft' },
  faultTree: [{ id: 'T', kind: 'top', gate: 'and', text: 'نشت نفتا از فلنج', parentId: null }, { id: 'G', kind: 'intermediate', gate: 'or', text: 'خط تحت فشار', parentId: 'T' }, { id: 'B1', kind: 'basic', text: 'شیر ایزوله نشتی داشت', parentId: 'G' }, { id: 'B2', kind: 'basic', text: 'خط تخلیه نشده بود', parentId: 'G' }, { id: 'B3', kind: 'basic', text: 'فلنج باز شد', parentId: 'T' }],
  cutSets: [['B1', 'B3'], ['B2', 'B3']], integrity: {}, members: [{ userId: U1, role: 'leader', raci: 'A' }, { userId: U2, role: 'operations', raci: 'R', conflict: 'سرپرست همان شیفت' }],
  version: 3, files: [], formal: true, blocks: ['root-cause', 'report'], can: { edit: true, validate: true, submit: true, withdraw: false }, names,
};
const ACTION = (id) => ({ ...(HACT.find((a) => a.id === id) ?? HACT[0]), riskObjective: 'هیچ بازکردن فلنجی بدون تأیید فشار صفر', responsibleOrg: 'واحد تعمیرات', estimatedCost: 1200, actualCost: null, currency: 'EUR',
  effectivenessCriteria: 'سه ماه بدون نشت هنگام باز کردن فلنج', effectivenessDue: '2027-02-01', evidenceNote: null, doneAt: null, verifiedAt: null, files: [], can: { manage: true, owner: false },
  extensions: [{ id: 'x1', from: '2026-11-01', to: '2026-11-10', reason: 'قطعه از فروشنده نرسید', by: U2, at: '2026-10-30T09:00:00Z', status: 'approved', decidedBy: U1, decidedAt: '2026-10-30T12:00:00Z', note: null }, { id: 'x2', from: '2026-11-10', to: '2026-11-30', reason: 'توقف واحد عقب افتاد', by: U2, at: '2026-11-09T09:00:00Z', status: 'pending' }], names });
/* a procedure run (ADR-047) for A-INC-001: 30 h after the occurrence, the preliminary investigation is late and extended */
const H = 3_600_000; const NOW = Date.now(); const OCC = NOW - 30 * H;
const T = (en, fa, fr) => ({ en, fa, fr });
const at = (h) => new Date(OCC + h * H).toISOString();
const dl = (id, node, label, kind, trigger, origH, dueH, extra = {}) => ({ id, nodeId: node, label, kind, source: kind === 'statutory' ? 'Code du travail — rule to verify (synthetic)' : 'procedure hse-quality.incident.enterprise v1', trigger, triggerAt: at(0), originalDue: at(origH), due: at(dueH), status: 'open', metAt: null, breachedAt: null, extended: origH !== dueH, clock: null, evidence: null, extensions: [], ...extra });
const NODES = [
  ['start', 'start', T('Incident reported', 'گزارش حادثه', 'Incident signalé'), 'done'], ['flash', 'task', T('Flash report', 'گزارش فوری', 'Rapport flash'), 'done'], ['assess', 'task', T('Initial assessment', 'ارزیابی اولیه', 'Évaluation initiale'), 'done'],
  ['split', 'parallel', T('In parallel', 'هم‌زمان', 'En parallèle'), 'done'], ['contain', 'verification', T('Containment verified', 'تأیید کنترل‌های فوری', 'Mesures conservatoires vérifiées'), 'done'],
  ['prelim', 'investigation', T('Preliminary investigation', 'بررسی مقدماتی', 'Analyse préliminaire'), 'active'], ['regulatory', 'data', T('Reporting obligations assessed', 'ارزیابی الزام‌های اعلان', 'Obligations de déclaration évaluées'), 'active'],
  ['join', 'join', T('Together', 'هم‌گرایی', 'Ensemble'), 'waiting'], ['formal', 'investigation', T('Formal investigation: mandate and team', 'بررسی رسمی: شرح وظایف و تیم', 'Analyse formelle'), 'waiting'],
  ['rca', 'investigation', T('Root cause analysis', 'تحلیل علت ریشه‌ای', 'Analyse des causes racines'), 'waiting'], ['capa', 'approval', T('Action plan approved', 'تأیید برنامه‌ی اقدام', "Plan d'actions approuvé"), 'waiting'],
  ['review', 'approval', T('Management review', 'بازبینی مدیریت', 'Revue de direction'), 'waiting'], ['effect', 'verification', T('Effectiveness verified', 'تأیید اثربخشی', 'Efficacité vérifiée'), 'waiting'],
  ['closure', 'closure', T('Closure', 'بستن پرونده', 'Clôture'), 'waiting'], ['end', 'end', T('Closed', 'بسته', 'Clos'), 'waiting'],
];
const D_FLASH = dl('d1', 'flash', 'Flash report', 'internal', 'occurrence', 1, 1, { status: 'met', metAt: at(0.6) });
const D_ASSESS = dl('d2', 'assess', 'Initial assessment', 'internal', 'occurrence', 4, 4, { status: 'met', metAt: at(5.2), breachedAt: at(4) });
const D_CONT = dl('d3', 'contain', 'Containment verified', 'internal', 'occurrence', 8, 8, { status: 'met', metAt: at(7) });
const D_PRE = dl('d4', 'prelim', 'Preliminary investigation', 'internal', 'occurrence', 24, 48, { breachedAt: at(24), extensions: [{ id: 'x1', from: at(24), to: at(48), reason: 'منتظر گزارش بازرسی جرثقیل', by: U2, at: at(23), status: 'approved', decidedBy: U1, decidedAt: at(25), note: null }] });
const D_REG = dl('d5', 'regulatory', 'Reporting obligations assessed', 'internal', 'occurrence', 24, 24, { breachedAt: at(24) });
const D_LAW = dl('d6', null, 'Declaration of the work accident', 'statutory', 'employer-awareness', 48, 48);
const TIMELINE = {
  runId: 'r1', procedure: { key: 'hse-quality.incident.enterprise', name: T('Incident management (enterprise)', 'مدیریت حادثه (سازمانی)', 'Gestion des incidents (entreprise)'), version: 1 }, status: 'active', timeZone: 'Asia/Tehran', startedAt: at(0.5), closedAt: null, now: new Date(NOW).toISOString(),
  nodes: NODES.map(([id, kind, name, status]) => ({ id, kind, human: !['start', 'parallel', 'join', 'end'].includes(kind), name, status, round: status === 'waiting' ? 0 : 1, activatedAt: status === 'waiting' ? null : at(id === 'flash' ? 0.5 : id === 'assess' ? 0.6 : 5.2), doneAt: status === 'done' ? at(id === 'flash' ? 0.6 : id === 'assess' ? 5.2 : 7) : null, doneBy: status === 'done' ? U2 : null, outcome: status === 'done' ? 'done' : null,
    people: status === 'waiting' ? [] : [U2], deliverables: id === 'prelim' ? ['Preliminary findings'] : [], control: null, deadlines: [D_FLASH, D_ASSESS, D_CONT, D_PRE, D_REG].filter((d) => d.nodeId === id) })),
  edges: [['start', 'flash'], ['flash', 'assess'], ['assess', 'split'], ['split', 'contain'], ['split', 'prelim'], ['split', 'regulatory'], ['contain', 'join'], ['prelim', 'join'], ['regulatory', 'join'], ['join', 'formal'], ['formal', 'rca'], ['rca', 'capa'], ['capa', 'review'], ['review', 'effect'], ['effect', 'closure'], ['closure', 'end']].map(([from, to]) => ({ from, to })),
  deadlines: [D_FLASH, D_ASSESS, D_CONT, D_PRE, D_REG, D_LAW],
  events: [['started', null, 0.5, null], ['stage-activated', 'flash', 0.5, null], ['stage-done', 'flash', 0.6, U2], ['stage-activated', 'assess', 0.6, null], ['breach', 'assess', 4, null], ['stage-done', 'assess', 5.2, U1], ['stage-activated', 'prelim', 5.2, null], ['deadline-added', null, 6, U1], ['stage-done', 'contain', 7, U2], ['reminder', 'prelim', 17.2, null], ['extension-requested', 'prelim', 23, U2], ['breach', 'prelim', 24, null], ['breach', 'regulatory', 24, null], ['extension-approved', 'prelim', 25, U1], ['escalation', 'regulatory', 30, null]]
    .map(([kind, nodeId, h, actor], i) => ({ seq: i + 1, at: at(h), kind, nodeId, actor, data: kind === 'extension-requested' ? { reason: 'منتظر گزارش بازرسی جرثقیل' } : null })),
  names,
};
const MYTASKS = { now: new Date(NOW).toISOString(), items: [
  { stageId: 's4', runId: 'r1', node: 'regulatory', kind: 'data', name: T('Reporting obligations assessed', 'ارزیابی الزام‌های اعلان', 'Obligations de déclaration évaluées'), round: 1, activatedAt: at(5.2), timeZone: 'Asia/Tehran', subject: { module: 'hse-quality', type: 'incident', id: 'i1', title: 'A-INC-001 — گیر کردن دست هنگام باز کردن فلنج خط نفتا', link: '/hse/inc/i1' }, due: at(24), originalDue: at(24), breached: true, clock: null },
  { stageId: 's3', runId: 'r1', node: 'prelim', kind: 'investigation', name: T('Preliminary investigation', 'بررسی مقدماتی', 'Analyse préliminaire'), round: 1, activatedAt: at(5.2), timeZone: 'Asia/Tehran', subject: { module: 'hse-quality', type: 'incident', id: 'i1', title: 'A-INC-001 — گیر کردن دست هنگام باز کردن فلنج خط نفتا', link: '/hse/inc/i1' }, due: at(48), originalDue: at(24), breached: true, clock: null },
] };
const caseOf = (i) => ({
  ...i, projectId: P1, unitId: null, discoveredAt: i.id === 'i1' ? at(0.2) : null, employerAwareAt: i.id === 'i1' ? at(0.4) : null, emergency: i.id === 'i1' ? 'first-aid' : null, toVerify: i.id === 'i1' ? ['location'] : [], description: 'هنگام باز کردن فلنج خط نفتا، دست کارگر بین فلنج و آچار گیر کرد و مقداری نفتا نشت کرد.', immediateAction: 'خط ایزوله شد، کمک‌های اولیه و انتقال به درمانگاه.', privacy: true,
  severity: { actual: { people: i.actualSeverity, environment: 1, asset: 1, operations: 2 }, potential: { people: i.potentialSeverity, environment: 2, asset: 2, operations: 3 } }, sifPotential: i.potentialSeverity >= 4,
  assessedBy: i.verified ? U1 : null, assessedAt: i.verified ? '2026-10-24T10:00:00Z' : null, investigationRequired: true, investigationOwner: i.status === 'reported' ? null : U2, investigationDue: '2026-11-10', investigationOverdue: false,
  investigation: i.status === 'reported' ? null : { method: '5-why', whys: ['محافظ برداشته شده بود', 'محافظ با کار تداخل داشت', 'محافظ مناسب سفارش داده نشده بود'], rootCauses: ['equipment', 'management'], findings: 'نبود محافظ مناسب', team: [U1, U2], by: U1, at: '2026-10-25T09:00:00Z' },
  reviewedBy: null, reviewedAt: null, processSafety: i.id === 'i1' ? { lopc: true, consequences: ['workforce-days-away-or-death'], tier3: null, material: 'نفتا', confirmedTier: 1, suggestedTier: 1 } : null,
  regulatory: i.id === 'i1' ? { reportable: 'yes', jurisdiction: 'IR', authority: 'اداره‌ی کار', deadline: '2026-10-26', notifiedOn: null, clientRequired: true } : null, reopened: 0, reportedAt: `${i.occurredOn}T08:12:00Z`, closedAt: null, voidReason: null, version: 7,
  persons: i.kind === 'injury' ? [{ id: 'p1', seq: 0, person: 'کارگر الف', employer: 'subcontractor', employerName: 'پیمانکار البرز', jobTitle: 'لوله‌کش', injuryClass: i.injuryClass, permanent: false, bodyPart: 'دست چپ', nature: 'له‌شدگی', daysAway: i.daysAway, daysRestricted: i.daysRestricted, returnToWork: 'restricted' }] : [],
  cases: { cases: i.kind === 'injury' ? 1 : 0, recordable: i.injuryClass && i.injuryClass !== 'first-aid' ? 1 : 0, lti: i.injuryClass === 'lost-time' ? 1 : 0, thirdParty: 0 }, personsCount: i.kind === 'injury' ? 1 : 0,
  actions: HACT.filter((a) => a.sourceId === i.id), photos: [],
  history: [{ kind: 'status', from: null, to: 'reported', note: null, by: U1, at: '2026-10-24T08:12:00Z' }, { kind: 'status', from: 'reported', to: 'assessed', note: null, by: U1, at: '2026-10-24T10:00:00Z' }, { kind: 'status', from: 'assessed', to: 'investigating', note: null, by: U1, at: '2026-10-24T10:05:00Z' }],
  steps: i.status === 'reported' ? [{ step: 'assess', blockedBy: 'classification' }] : i.status === 'investigating' ? [{ step: 'complete-investigation', blockedBy: null }] : i.status === 'review' ? [{ step: 'approve-review', blockedBy: null }, { step: 'return-review', blockedBy: null }] : i.status === 'closed' ? [{ step: 'reopen', blockedBy: null }, { step: 'archive', blockedBy: null }] : [],
  facts: { investigationRequired: true, reviewRequired: !!i.highPotential, reviewWhy: i.highPotential ? 'high-potential' : null, highPotential: !!i.highPotential, classified: i.status !== 'reported' },
  pseSuggestionFromPersons: ['workforce-days-away-or-death'], can: { edit: true, manage: true, medical: true, view: true }, controls: { profile: 'professional', 'hse.independent-verification': true }, names,
  next: { ...dom.nextAction({ status: i.status, investigationRequired: true, hasRootCause: i.status !== 'investigating', openActions: 0, reviewRequired: !!i.highPotential, classified: i.status !== 'reported',
    reviewed: false, investigationStarted: i.status !== 'reported', severityReviewed: !!i.verified, persons: i.kind === 'injury' ? 1 : 0, unclassified: 0, natureConflicts: 0, toVerify: i.id === 'i1' ? 1 : 0, formal: false,
    investigationMissing: i.status === 'investigating' ? ['root-cause'] : [], stagesOpen: { rca: i.id === 'i1' && i.status === 'investigating' ? ['regulatory', 'prelim'] : null, closure: null },
    actions: { inWork: HACT.filter((a) => a.sourceId === i.id && a.status === 'open').length, toVerify: HACT.filter((a) => a.sourceId === i.id && a.status === 'done').length, toReview: 0, total: HACT.filter((a) => a.sourceId === i.id).length } }), owners: [U2], actionDue: '2026-11-10' },
});
const dashboard = (u) => {
  const q = new URL(`http://x${u}`).searchParams; const from = q.get('from'); const to = Date.parse('2026-11-27T12:00:00Z');
  const start = Math.max(Date.parse(`${from === '2000-01-01' ? '2026-06-01' : from}T12:00:00Z`), Date.parse('2026-06-01T12:00:00Z'));
  const days = []; for (let t = start; t <= to; t += 864e5) { const d = new Date(t); if (d.getUTCDay() !== 5) days.push({ date: d.toISOString().slice(0, 10), hours: 380 + (d.getUTCDate() * 7) % 90 }); }
  const mh = days.reduce((x, d) => x + d.hours, 0); const inc = HINC.filter((i) => i.occurredOn >= from);
  return { from, to: '2026-11-27', site: true, days, incidents: inc.map((i) => ({ ...i, persons: [] })), observations: [],
    stats: { manHours: mh, incidents: inc.length, nearMisses: 1, seriousNearMisses: 1, firstAid: 1, recordable: 1, lti: 1, fatalities: 0, daysAway: 6, daysRestricted: 4, trir: +(2e5 / mh).toFixed(2), ltifr: +(1e6 / mh).toFixed(2), dart: +(2e5 / mh).toFixed(2), severity: +(6 * 2e5 / mh).toFixed(2),
      daysWithoutLti: 34, lastLti: '2026-10-24', byCategory: { 1: 0, 2: 1, 3: 0, 4: 2, 5: 0, 6: 1 }, cases: 2, thirdParty: 0, illnesses: 0, highPotential: 2, pse: { tier1: 1, tier2: 0, tier3: 0, rate1: 0.4, rate2: 0 },
      observations: 3, unsafe: 2, closedUnsafe: 1, closeRate: 50, positive: 1, openActions: 2, overdueActions: 1,
      lead: { toolbox: 61, toolboxPeople: 1320, inspections: 44, trainingHours: 210, perThousandHours: { inspections: 0.9, trainingHours: 4.3 }, leadingToLagging: 21.5 } } };
};

const LESSON = { id: 'l1', reference: 'SA-0001', kind: 'alert', urgency: 'important', state: 'published', title: 'نشت فلنج هنگام تعویض پیچ زیر فشار',
  whatHappened: 'هنگام تعویض پیچ‌های یک فلنج زیر فشار، فلنج نشت کرد و یک اپراتور در معرض بخار هیدروکربن قرار گرفت.', why: 'خط پیش از کار ایزوله و تخلیه نشده بود؛ مجوز کار به روش «تعویض گرم پیچ» اشاره نداشت.',
  learnings: ['پیش از تعویض گرم پیچ، خط را ایزوله و تخلیه کنید', 'تعویض گرم پیچ فقط با مجوز ویژه و ارزیابی ریسک'], recommendations: ['همه‌ی مجوزهای تعویض گرم پیچ این هفته بازبینی شود', 'آموزش کوتاه برای تیم‌های تعمیرات'], tags: ['تعویض گرم پیچ', 'فلنج'],
  origin: { projectId: P1 }, sourceIncidentId: 'i1', audience: { scope: 'places', places: [{ projectId: P1 }, { unitId: 'u1' }] }, requiresAck: true, ackDays: 2, ackDue: '2026-11-30',
  author: U2, publishedBy: U1, publishedAt: '2026-11-28T08:00:00Z', withdrawnBy: null, withdrawnAt: null, withdrawReason: null,
  history: [{ at: '2026-11-27T15:00:00Z', by: U2, step: 'create', note: null }, { at: '2026-11-27T16:00:00Z', by: U2, step: 'submit', note: null }, { at: '2026-11-28T08:00:00Z', by: U1, step: 'publish', note: null }], version: 4, createdAt: '2026-11-27T15:00:00Z',
  ack: { total: 26, acknowledged: 17, pending: 9, late: 0, rate: 65, overdue: false }, recipients: [{ userId: U2, acknowledgedAt: '2026-11-28T09:12:00Z', note: null }, { userId: U1, acknowledgedAt: null, note: null }],
  incident: { number: 'A-INC-001', title: '' }, places: { [P1]: 'A برج مسکونی الف', u1: 'FA1 کارخانه‌ی قطعات' }, hints: [], mine: { sent: true, acknowledgedAt: null, note: null },
  can: { edit: false, steps: ['withdraw'], selfApproval: false, acknowledge: true, remind: true }, names };
const VT = (fa) => ({ en: fa, fa, fr: fa });
const VITEMS = [
  { group: 'regulatory', id: 'fr-css-r441-3', version: '2026-11-28', title: VT('اظهار حادثه‌ی کار به CPAM'), reference: 'CSS R441-3', url: 'https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000038423383', shipped: 'official-source-read', status: 'validated', latest: { reviewerName: 'Me Claire Martin', reviewedOn: '2026-11-28' }, reviews: 1 },
  { group: 'regulatory', id: 'us-osha-1904.39-fatality', version: '2026-11-28', title: VT('گزارش فوت ناشی از کار'), reference: '29 CFR 1904.39', url: null, shipped: 'official-source-read', status: 'not-reviewed', latest: null, reviews: 0 },
  { group: 'kpi', id: 'trir', version: 'v1', title: VT('نرخ موارد قابل ثبت (TRIR)'), reference: 'OSHA 29 CFR 1904.7', url: null, shipped: 'reviewed', status: 'validated-with-remarks', latest: { reviewerName: 'دکتر رحیمی', reviewedOn: '2026-11-20' }, reviews: 1 },
  { group: 'kpi', id: 'severity', version: 'v1', title: VT('نرخ شدت'), reference: 'OSHA', url: null, shipped: 'draft', status: 'out-of-date', latest: { reviewerName: 'دکتر رحیمی', reviewedOn: '2026-10-01' }, reviews: 1 },
  { group: 'classification', id: 'osha-1904.7', version: '2026-11-26', title: VT('طبقه‌بندی آسیب‌ها'), reference: '29 CFR 1904.7', url: null, shipped: 'draft', status: 'not-reviewed', latest: null, reviews: 0 },
  { group: 'procedure', id: 'hse-quality.incident.professional', version: '2026-11-28', title: VT('رویه‌ی حادثه (حرفه‌ای)'), reference: 'ISO 45001 10.2', url: null, shipped: 'draft', status: 'not-reviewed', latest: null, reviews: 0 },
  { group: 'scenario', id: 'Q', version: '2026-11-28', title: VT('هشدار ایمنی خوانده و تأیید می‌شود'), reference: 'HSE_VALIDATION_SCENARIOS', url: null, shipped: 'tested', status: 'not-reviewed', latest: null, reviews: 0 },
];
const QREG = { me: U1, names, can: { view: true, request: true, manage: true, independent: true },
  works: [{ key: 'l:F1', workItemId: null, label: 'فونداسیون F1', number: null, dossier: { points: 3, passed: 1, failed: 1, requested: 0, holdsOpen: 1, ncrOpen: 1, punchOpen: { A: 1, B: 0, C: 0 }, ready: false, missing: ['points', 'ncr', 'punch-a'] } },
    { key: 'l:C2', workItemId: null, label: 'ستون‌های تراز +۳٫۵', number: null, dossier: { points: 2, passed: 2, failed: 0, requested: 0, holdsOpen: 0, ncrOpen: 0, punchOpen: { A: 0, B: 0, C: 0 }, ready: true, missing: [] } },
    /* Q-x: a work measured by place (solar tables), with a hold-point part */
    { key: 'i:0190a000-0000-7000-8000-00000000qa01', workItemId: '0190a000-0000-7000-8000-00000000qa01', label: 'میز خورشیدی بلوک B3', number: 'PV-01', dossier: { points: 3, passed: 1, failed: 0, requested: 0, holdsOpen: 1, ncrOpen: 0, punchOpen: { A: 0, B: 0, C: 0 }, ready: false, missing: ['points'] } }],
  points: [{ id: 'q1', seq: 1, type: 'R', title: 'گواهی مصالح', workKey: 'l:F1', active: true }, { id: 'q2', seq: 2, type: 'H', title: 'آرماتوربندی', workKey: 'l:F1', active: true }],
  inspections: [{ id: 'ir1', number: 'A-IR-0001', workKey: 'l:F1', workItemId: null, workLabel: 'فونداسیون F1', pointIds: ['q1', 'q2'], location: 'محور A تا C', plannedAt: null, state: 'inspected', result: 'rejected', round: 1, previousId: null, holdOverride: null, requestedBy: U2, requestedAt: '2026-11-25T08:00:00Z', inspectorName: 'مهندس ناظر', inspectorOrg: 'کارفرما', inspectedAt: '2026-11-25T11:00:00Z', comments: 'پوشش بتن در محور B کمتر از ۴۰ میلی‌متر' },
    { id: 'ir2', number: 'A-IR-0002', workKey: 'l:C2', workItemId: null, workLabel: 'ستون‌ها', pointIds: ['q1'], location: null, plannedAt: null, state: 'requested', result: null, round: 1, previousId: null, holdOverride: null, requestedBy: U2, requestedAt: '2026-11-27T08:00:00Z', inspectorName: null, inspectorOrg: null, inspectedAt: null, comments: null }],
  ncrs: [{ id: 'n1', number: 'A-NCR-0001', workKey: 'l:F1', title: 'کمبود پوشش بتن آرماتور در محور B', severity: 'major', source: 'inspection', state: 'proposed', raisedBy: U1, raisedAt: '2026-11-25T11:05:00Z', disposition: 'repair' }],
  punch: [{ id: 'pl1', number: 'A-PL-0001', workKey: 'l:F1', area: 'درز J3', category: 'A', description: 'واتراستاپ درز J3 نصب نشده', owner: U2, ownerName: null, dueOn: '2026-11-30', state: 'open', overdue: false, createdAt: '2026-11-26T08:00:00Z' }],
  indicators: { firstTimePass: 50, inspections: 2, awaiting: 1, ncrOpen: 1, ncrBySeverity: { minor: 0, major: 1, critical: 0 }, ncrMedianDaysOpen: 3, ncrMedianDaysToClose: null, punchOpen: { A: 1, B: 0, C: 0 }, punchOldestDays: 2 } };
const NCR1 = { ...QREG.ncrs[0], description: 'در بازرسی آرماتوربندی فونداسیون F1، پوشش بتن در محور B حدود ۳۵ میلی‌متر اندازه‌گیری شد.', requirement: 'نقشه S-201، یادداشت ۴: پوشش ۵۰ میلی‌متر', containment: 'بتن‌ریزی متوقف و محدوده علامت‌گذاری شد', dispositionNote: 'افزودن اسپیسر و اصلاح موضعی', clientApproval: null, cause: null, cost: null, currency: null, approvedBy: null, verifiedBy: null, closedAt: null, voidReason: null, inspectionId: 'ir1', projectId: P1, unitId: null, workLabel: 'فونداسیون F1',
  place: { code: 'A', name: 'برج مسکونی الف' }, work: null, history: [{ at: '2026-11-25T11:05:00Z', by: U1, step: 'raise', note: null }, { at: '2026-11-25T14:00:00Z', by: U2, step: 'propose', note: null }], version: 2, actions: [], files: [],
  can: { manage: true, request: true, steps: ['approve', 'reject-proposal', 'void'], edit: true, selfApproval: true, addAction: true }, blockers: { openActions: 0, cause: false }, names };
const FBOOK = { standard: 'ir', calendar: 'persian', currency: 'IRR', decimals: 0, resultAccount: '311301' };
/* the modules the company has; a test may add some (project controls) or drop some (module independence, ADR-089) */
const BASE_MODULES = ['company-core', 'workflow', 'site', 'hse-quality', 'quality', 'finance', 'hr', 'engineering', 'inventory', 'procurement', 'equipment'];
let extraModules = [];
let droppedModules = [];
const modulesOn = () => [...BASE_MODULES, ...extraModules].filter((m) => !droppedModules.includes(m));
/* F-10b: every asset carries its cost with improvements, units, exit and idleness */
const withLife = (d) => ({ ...d, items: d.items.map((i) => ({ costNow: i.cost, unitsTotal: null, exitReason: null, idle: false, improvements: 0, ...i })) });
const P = (end, amount, booked, extra = {}) => ({ start: end, end, amount, factor: '1', units: null, booked, method: 'straight', accumulated: '0', ...extra });
const CARDS = {
  /* the welding machine: improved by 300,000 (+6 months) from 1406/04, idle once (30%), straight */
  fa1: { id: 'fa1', depreciable: true, state: 'active', exitReason: null, exitNote: null, received: null, standard: 'ir', can: { write: true },
    now: { cost: '1500000', method: 'straight', lifeLeft: '14', rate: null, unitsLeft: null, idle: false }, stop: 'end', stopAt: null,
    events: [{ id: 'e1', kind: 'improvement', date: '2027-05-10', effectiveFrom: '2027-06-22', amount: '300000', creditAccount: '211001', lifeAdd: 6, voucherId: 'v2', method: null, lifeMonths: null, rate: null, units: null, idleTo: null, note: 'new motor' },
      { id: 'e2', kind: 'idle', date: '2026-01-01', effectiveFrom: '2026-01-01', amount: null, creditAccount: null, lifeAdd: null, voucherId: null, method: null, lifeMonths: null, rate: null, units: null, idleTo: '2027-05-21', note: 'expert report 77' }],
    units: [], unbookedPeriods: ['2027-07-22', '2027-08-22'],
    periods: [P('2027-04-20', '30000', true, { factor: '0.3', accumulated: '30000' }), P('2027-05-21', '100000', true, { accumulated: '130000' }), P('2027-06-21', '170000', true, { accumulated: '300000' }), P('2027-07-22', '85714', false, { accumulated: '385714' })] },
  /* the crusher: units of production, waiting for the units of 1406/03 */
  fa5: { id: 'fa5', depreciable: true, state: 'active', exitReason: null, exitNote: null, received: null, standard: 'ir', can: { write: true },
    now: { cost: '2000000', method: 'units', lifeLeft: null, rate: null, unitsLeft: '9000', idle: false }, stop: 'units-missing', stopAt: '2027-06-21',
    events: [], units: [{ periodEnd: '2027-04-20', units: '600' }, { periodEnd: '2027-05-21', units: '400' }], unbookedPeriods: ['2027-05-21', '2027-06-21', '2027-07-22'],
    periods: [P('2027-04-20', '120000', true, { method: 'units', units: '600', accumulated: '120000' }), P('2027-05-21', '80000', false, { method: 'units', units: '400', accumulated: '200000' })] },
};
/* F-9f: seven settlements of POS1, the newest first; the third was reversed */
const POS_SETS = Array.from({ length: 7 }, (_, i) => ({ id: `ps${i + 1}`, date: `2026-11-${String(20 - i).padStart(2, '0')}`, receipts: 4, gross: '8000000', fee: '40000', net: '7960000', reference: `SH-${88 - i}`, voucher: { id: 'v2', state: 'draft' },
  state: i === 2 ? 'reversed' : 'active', cutoff: null, reversedOn: i === 2 ? '2026-11-25' : null, reason: i === 2 ? 'double settled' : null, reversal: i === 2 ? { id: 'v2', state: 'draft' } : null }));
/* F-11a (ADR-090): a contract with the client in scenario A of the research (10,000; certificate 1 approved at 1,500;
   certificate 2 a draft at 4,000) and a subcontract whose prices the reader does not see */
const CON_A = 'c0000000-0000-7000-8000-0000000000a1';
const CON_RES1 = { lines: [{ code: 'A', done: '150', amount: '1500', previous: '0', current: '1500', over: false }], gross: { cumulative: '1500', previous: '0', current: '1500' },
  deductions: [['RET', 'retention', '150'], ['INS', 'insurance', '75'], ['ADV', 'advance', '300'], ['WHT', 'wht', '45'], ['VAT', 'vat', '150']].map(([code, kind, a]) => ({ code, kind, cumulative: a, previous: '0', current: a })), net: '1080' };
const CON_LINKS0 = () => [{ itemCode: 'A', workItemId: 'wk-conc', componentIds: null, placeIds: null, factor: '25', shares: null }];
let conLinks = CON_LINKS0(); let conLastLinks = null; let conDir = 'client'; let conClient = null; let conDisputes = []; let conMethod = 'billing'; let conPositions = []; let conLastPosition = null; let conLoss = null;
/* R-3, C-07: advance installments (null: none; set by /__e2e/con-adv) */
let conAdv = null; let conAdvSeen = { added: null, issued: null, removed: null };
/* C-09: clearances and the final installment (cert-1 final when set) */
let conClr = { list: [], final: false, overdue: false }; let conClrSeen = { recorded: null, decided: null, certPut: null };
const conCleared = () => conClr.list.some((x) => x.state === 'approved') || (conClr.covering ?? []).some((x) => x.state === 'approved');
/* C-08: deposit releases */
let conRel = []; let conRelSeen = { asked: null, decided: null };
const conReleased = (k) => String(conRel.filter((x) => x.kind === k && x.state === 'approved').reduce((t, x) => t + Number(x.amount), 0));
const conContract = () => ({ id: CON_A, code: 'C-A', title: 'قرارداد اصلی ساختمان', direction: conDir, kind: 'unit-price', state: 'signed', legalEntityId: 'le1', projectId: P1, partyCode: 'EMP-1', partyName: 'کارفرمای نمونه', currency: 'IRR',
  initialAmount: '10000', startsOn: '2026-05-01', endsOn: null, signedOn: '2026-05-01', allowancePct: '0', version: 4, pricesHidden: false, decimals: 0, booksConnected: true, ceiling: '10000', certifiedToDate: '1500', remaining: '8500',
  deductionsToDate: CON_RES1.deductions.map((d) => ({ code: d.code, kind: d.kind, amount: d.cumulative })),
  items: [{ id: 'i1', code: 'A', description: 'بتن‌ریزی', unit: 'm3', quantity: '1000', unitPrice: '10', lumpSum: false, payRule: 'measured', fromRevision: false, doneToDate: '150', amountToDate: '1500' }],
  rules: [{ code: 'RET', kind: 'retention', ratePct: '10', cap: null }, { code: 'INS', kind: 'insurance', ratePct: '5', cap: null }, { code: 'ADV', kind: 'advance', ratePct: '20', cap: '2000' }, { code: 'WHT', kind: 'wht', ratePct: '3', cap: null }, { code: 'VAT', kind: 'vat', ratePct: '10', cap: null }],
  revisions: [], disputes: conDisputes, revenueMethod: conMethod, positions: conPositions, expectedLoss: conLoss, clearances: conClr.list, clearancesCovering: conClr.covering ?? [], cleared: conCleared(), clearanceOverdue: conClr.overdue && !conCleared(), advances: conAdv?.list ?? [], advancePaid: conAdv?.paid ?? null, advanceGuarantee: conAdv?.advice ?? null, deposits: { held: { retention: '150', insurance: '75' }, released: { retention: conReleased('retention'), insurance: conReleased('insurance') } }, releases: conRel,
  certificates: [
    { id: 'cert-1', number: 1, periodEnd: '2026-06-30', state: 'approved', claimRef: null, clientLines: conClient?.lines ?? null, clientRef: conClient?.ref ?? null, siteSnapshot: { asOf: '2026-06-30', at: '2026-07-02T08:00:00Z', hash: 'a'.repeat(64), lines: [{ code: 'A', rule: 'measured', quantity: '150', waitingAcceptance: 0, issues: [] }] }, lines: [{ code: 'A', done: '150' }], grossToDate: '1500', net: '1080', voucherId: 'v-con-1', invoice: { id: 'inv-con-1', label: 'S-7', open: '1080' }, finalInstallment: conClr.final, held: conDir === 'subcontract' && conClr.final && !conCleared(), clientInvoice: conClient ? { id: 'inv-con-k', label: 'SC-2', open: '0' } : null, version: 3, preparedByMe: false, decisionNote: null },
    { id: 'cert-2', number: 2, periodEnd: '2026-07-31', state: 'draft', claimRef: null, lines: [{ code: 'A', done: '400' }], grossToDate: null, net: null, voucherId: null, version: 1, preparedByMe: true, decisionNote: null },
  ],
  can: { manage: !!conAdv?.manage, revise: true, approveRevision: true, prepare: true, approve: true, rules: false } });

/* site S-3a: a unit, two works (one tied to activity A-120), and a draft report whose last two days gave 12 m² of formwork */
const SITE_U = 'su000000-0000-7000-8000-0000000000u1';
let siteCrews = null;
let siteDayState = 'open';
let siteDiary = [];
let siteManage = false;
const siteOverview = () => ({ project: { id: P1, code: 'A', name: project.name }, units: [{ id: SITE_U, key: 'C.MAIN', name: 'اجرای سازه', phase: 'C', discipline: null, active: true, sections: ['work', 'attendance', 'equipment', 'notes'], reporters: [U1], approvers: [U2] }],
  items: [{ id: 'wi-1', number: 'W-01', title: 'قالب‌بندی ستون', unit: 'm²', quantity: 500, activityId: 'act-120', weight: 1, unitId: SITE_U, active: true }, { id: 'wi-2', number: 'W-02', title: 'بتن‌ریزی دال', unit: 'm³', quantity: 300, activityId: null, weight: 1, unitId: SITE_U, active: true },
    { id: 'wi-3', number: 'EI-01', title: 'نصب ترانسمیتر', unit: 'ea', quantity: 30, activityId: null, weight: 1, unitId: SITE_U, active: true },
    { id: 'wi-4', number: 'PV-01', title: 'میز پنل خورشیدی', unit: 'table', quantity: 4, activityId: null, weight: 1, unitId: SITE_U, active: true }],
  materials: [], remaining: { 'wi-1': 340, 'wi-2': 300 }, mine: { report: [SITE_U], approve: [] }, can: { manage: siteManage, view: true, create: true }, schedule: true, lock: null, names: { [U1]: names[U1], [U2]: names[U2] } });
const siteReport = () => ({ id: 'dr-1', projectId: P1, unitId: SITE_U, unitKey: 'C.MAIN', unitName: 'اجرای سازه', date: '2026-06-10', seq: 1, number: null, status: 'draft', revision: 0, author: U1, people: 0, manHours: 0, stoppageHours: 0, submittedAt: null, approvedAt: null, returnReason: null, version: 3,
  phase: 'C', content: { work: [], completed: [], attendance: [], office: [], equipment: [{ name: 'Excavator', count: 1 }], deliveries: [], conditions: {}, stoppages: [], notes: {}, photos: [] }, photos: [], lock: null, cancelReason: null,
  remaining: { 'wi-1': 340, 'wi-2': 300 }, approvedBefore: { 'wi-1': 150 }, names: { [U1]: names[U1], [U2]: names[U2] }, recentQuantities: { 'wi-1': [12, 12] }, request: null,
  can: { edit: true, submit: true, withdraw: false, remove: true, cancel: false, unapprove: false, redate: true } });

/* S-3d-1: transmitters by tag (PT-101..PT-130), PV tables by place (row A, tables T-1..T-3; row B, T-4) */
const siteMeasure = () => ({
  locations: [{ id: 'loc-ra', parentId: null, code: 'R-A', name: 'ردیف A', kind: 'row', seq: 1, active: true }, ...[1, 2, 3].map((n) => ({ id: `loc-t${n}`, parentId: 'loc-ra', code: `T-${n}`, name: `میز ${n}`, kind: 'table', seq: n, active: true })),
    { id: 'loc-rb', parentId: null, code: 'R-B', name: 'ردیف B', kind: 'row', seq: 2, active: true }, { id: 'loc-t4', parentId: 'loc-rb', code: 'T-4', name: 'میز 4', kind: 'table', seq: 4, active: true }],
  items: [{ id: 'wi-1', trackedBy: 'quantity', components: [] }, { id: 'wi-2', trackedBy: 'quantity', components: [] },
    { id: 'wi-3', trackedBy: 'tag', components: [{ id: 'cp-m', code: 'MNT', name: 'نصب', holdPoint: false, active: true }, { id: 'cp-t', code: 'TRM', name: 'سربندی', holdPoint: true, active: true }] },
    { id: 'wi-4', trackedBy: 'location', components: [{ id: 'cp-p', code: 'PRL', name: 'پرلین', holdPoint: false, active: true }, { id: 'cp-n', code: 'PNL', name: 'پنل', holdPoint: false, active: true }] }],
  tags: Array.from({ length: 30 }, (_, i) => ({ id: `tg-${i}`, tag: `PT-${101 + i}`, workItemId: 'wi-3', locationId: null })),
  /* WF-1: released work packages offered to the report (one suspended, to warn) */
  packages: [{ code: 'WF-0007', title: 'نصب ردیف ۱', suspended: false, workItemId: 'wi-3', componentId: 'cp-m', places: [0, 1, 2, 3, 4, 5].map((i) => ({ id: `tg-${i}`, code: `PT-${101 + i}` })) },
    { code: 'WF-0008', title: 'پرلین ردیف B', suspended: true, workItemId: 'wi-4', componentId: 'cp-p', places: [{ id: 'loc-t4', code: 'T-4' }] }],
});
let siteLastPut = null;
/* Q-x: the acceptance of the solar tables (20 tables T-01..T-20): posts on 16, rails on 12, purlins (hold point) on 10,
   purlins accepted on T-01..T-08 (so T-09 and T-10 wait); a request marks its cells asked */
let qxLastPost = null; let qxLastNcr = null; const qxAsked = new Set(); const qxHeld = new Set();
const QX_PLACES = Array.from({ length: 20 }, (_, i) => ({ id: `0190a000-0000-7000-8000-0000000qp${String(i + 1).padStart(3, '0')}`, code: `T-${String(i + 1).padStart(2, '0')}`, kind: 'location' }));
const QX_COMPS = [{ id: 'qc-post', code: 'PST', name: 'ستون', holdPoint: false }, { id: 'qc-rail', code: 'RL', name: 'ریل', holdPoint: false }, { id: 'qc-purl', code: 'PRL', name: 'پرلین', holdPoint: true }];
function qxGrid() {
  const done = { 'qc-post': 16, 'qc-rail': 12, 'qc-purl': 10 };
  const cells = {}; const counts = { done: 0, accepted: 0, requested: 0, rejected: 0, waiting: 0, ncr: 0 }; const waiting = {};
  for (const c of QX_COMPS) QX_PLACES.forEach((p, i) => {
    const k = `${c.id}|${p.id}`; const isDone = i < done[c.id];
    const st = qxHeld.has(k) ? 'ncr' : qxAsked.has(k) ? 'requested' : c.id === 'qc-purl' && i < 8 ? 'accepted' : isDone ? 'done' : 'none';
    cells[k] = st; if (isDone) counts.done++; if (st !== 'none' && st !== 'done') counts[st]++;
    if (c.holdPoint && isDone && st === 'done') { counts.waiting++; (waiting[c.id] ??= []).push(p.id); }
  });
  return { trackedBy: 'location', components: QX_COMPS, places: QX_PLACES, cells, counts, waiting };
}
let siteM = siteMeasure();

/* workflow route settings: two request types with an empty route each (PRC-07 hint on purchase orders) */
const wfDef = (rt) => { const d = { stages: [], thresholds: {}, options: { merge: false, same: false, allowSelfWhenNoOther: false } }; return { requestType: rt, name: rt, origin: 'shipped', version: 1, money: true, definition: d, shipped: d, history: [] }; };
const routes = [
  ['GET', /^\/workflow\/definitions$/, () => [200, { items: ['procurement.purchase-order', 'finance.payment-request'].map((rt) => ({ requestType: rt, name: rt, origin: 'shipped', version: 1 })) }]],
  ['GET', /^\/workflow\/definitions\/[a-z.-]+$/, (u) => [200, wfDef(u.split('/').pop())]],
  ...corRoutes,
  ['GET', /^\/site\/projects\/[^/]+\/measurement$/, () => [200, siteM]],
  ['PUT', /^\/site\/projects\/[^/]+\/locations$/, (_u, raw) => { siteM = { ...siteM, locations: JSON.parse(raw || '{}').locations }; return [204, null]; }],
  ['PUT', /^\/site\/projects\/[^/]+\/items\/([^/]+)\/components$/, (u, raw) => { const id = u.match(/items\/([^/]+)\/components/)[1]; const b = JSON.parse(raw || '{}');
    siteM = { ...siteM, items: siteM.items.map((i) => (i.id === id ? { id, trackedBy: b.trackedBy, components: b.components } : i)) }; return [204, null]; }],
  ['POST', /^\/site\/projects\/[^/]+\/tags$/, (_u, raw) => { const b = JSON.parse(raw || '{}'); const have = new Set(siteM.tags.map((x) => x.tag)); const fresh = [...new Set(b.tags)].filter((x) => !have.has(x));
    siteM = { ...siteM, tags: [...siteM.tags, ...fresh.map((tag, i) => ({ id: `tn-${siteM.tags.length + i}`, tag, workItemId: b.workItemId, locationId: null }))] }; return [200, { added: fresh.length, existing: b.tags.length - fresh.length }]; }],
  ['POST', /^\/__e2e\/site-manage$/, () => { siteManage = true; return [204, null]; }],
  ['GET', /^\/site\/projects\/[^/]+\/activities$/, () => [200, { items: [
    { id: 'act-130', code: 'A-130', name: 'دال طبقه‌ی ۲', start: '2026-06-10', finish: '2026-06-20', progress: 0, ready: false, blockedBy: ['A-120'] },
    { id: 'act-120', code: 'A-120', name: 'ستون‌های طبقه‌ی ۲', start: '2026-06-08', finish: '2026-06-12', progress: 40, ready: true, blockedBy: [] },
    { id: 'act-100', code: 'A-100', name: 'پی', start: '2026-05-01', finish: '2026-05-20', progress: 100, ready: true, blockedBy: [] },
  ] }]],
  ['GET', /^\/site\/projects\/[^/]+\/days\/\d{4}-\d{2}-\d{2}$/, () => [200, { date: '2026-06-10', day: { mode: 'day', state: siteDayState, approvedBy: siteDayState === 'approved' ? U2 : null, approvedAt: siteDayState === 'approved' ? '2026-06-11T07:00:00Z' : null, note: null, version: 1, pending: 0, approvedContributions: 1, can: { approve: siteDayState === 'open', unapprove: siteDayState === 'approved' }, why: null },
    units: [{ ...siteOverview().units[0], reports: [{ ...siteReport(), status: 'approved', number: 'A-DR-C-MAIN-0001' }] }, { ...siteOverview().units[0], id: 'su-2', key: 'C.EX', name: 'واحد دوم', reports: [] }],
    totals: { units: 2, approved: 1, waiting: 0, missing: 1, people: 8, manHours: 64, stoppageHours: 0, equipment: 1, incidents: 0, nearMiss: 0, weather: 'clear' }, names: { [U1]: names[U1], [U2]: names[U2] } }]],
  ['POST', /^\/site\/projects\/[^/]+\/days\/\d{4}-\d{2}-\d{2}\/remind$/, () => [200, { units: 1, people: 1 }]],
  ['GET', /^\/site\/projects\/[^/]+\/days\/\d{4}-\d{2}-\d{2}\/diary$/, () => [200, { open: siteDayState !== 'approved', can: { write: siteDayState !== 'approved' }, items: siteDiary }]],
  ['POST', /^\/site\/projects\/[^/]+\/days\/\d{4}-\d{2}-\d{2}\/diary$/, (_u, raw) => { const b = JSON.parse(raw || '{}'); siteDiary.push({ id: `de-${siteDiary.length + 1}`, at: b.at, kind: b.kind, text: b.text, party: b.party ?? null, reference: null, author: names[U1], mine: true, recordedAt: b.at }); return [201, { id: `de-${siteDiary.length}` }]; }],
  ['POST', /^\/site\/projects\/[^/]+\/days\/\d{4}-\d{2}-\d{2}\/approve$/, () => { siteDayState = 'approved'; return [200, { state: 'approved', missing: 1 }]; }],
  ['GET', /^\/site\/projects\/[^/]+$/, () => [200, siteOverview()]],
  ['GET', /^\/site\/reports\/dr-1$/, () => [200, siteReport()]],
  /* F-020: the day of report dr-1 as the other modules saw it (quality, letters, purchasing, a signed subcontract) */
  ['GET', /^\/site\/reports\/dr-1\/day$/, () => [200, { date: '2026-06-10', phase: 'C',
    quality: [{ kind: 'inspection', ref: 'A-IR-0012', title: 'قالب ستون C3', state: 'accepted', link: null }, { kind: 'ncr', ref: 'A-NCR-0004', title: 'کاور ناکافی میلگرد', state: 'open', link: '/quality/ncr/n4' }],
    letters: [{ id: 'l-7', direction: 'in', number: 'IN-1405-031', subject: 'تأیید نقشه‌های ستون', party: 'کارفرمای نمونه', replyDue: null }],
    procurement: { orders: [], receipts: [{ ref: 'GRN-0009', title: 'فولاد البرز' }] }, staged: [],
    subcontracts: [{ id: 'sc-1', code: 'SC-1', title: 'قرارداد آرماتوربندی', party: 'پیمانکار آرماتور', items: [{ code: 'B2', description: 'آرماتوربندی ستون', unit: 'kg', quantity: '100', doneBefore: '40' }] }] }]],
  ['PUT', /^\/site\/reports\/dr-1$/, (_u, raw) => { siteLastPut = JSON.parse(raw || '{}'); return [200, { version: 4 }]; }],
  ['GET', /^\/__mock\/site-last-put$/, () => [200, siteLastPut ?? {}]],
  ['GET', /^\/company-core\/me\/settings\/site\.crews\./, () => [200, { value: siteCrews, version: 1 }]],
  ['PUT', /^\/company-core\/me\/settings\/site\.crews\./, (_u, raw) => { siteCrews = JSON.parse(raw || '{}').value ?? null; return [204, null]; }],
  ['POST', /^\/__e2e\/site-reset$/, () => { siteCrews = null; siteDayState = 'open'; siteDiary = []; siteLastPut = null; siteManage = false; siteM = siteMeasure(); return [204, null]; }],

  ['GET', /^\/contracts\/places$/, () => [200, { entities: [{ id: 'le1', name: 'پارس سازه', currency: 'IRR', country: 'IR', companyWide: true }], projects: [{ id: P1, code: 'A', name: project.name, legalEntityId: 'le1' }] }]],
  ['GET', /^\/contracts(\?.*)?$/, () => [200, { items: [{ id: CON_A, code: 'C-A', title: 'قرارداد اصلی ساختمان', direction: 'client', kind: 'unit-price', state: 'signed', partyCode: 'EMP-1', partyName: 'کارفرمای نمونه', currency: 'IRR', legalEntityId: 'le1', projectId: P1, ceiling: '10000', certifiedToDate: '1500', openCertificate: true }] }]],
  ['GET', /^\/contracts\/certificates\/cert-1\/preview$/, () => [200, { result: CON_RES1, issue: null }]],
  ['GET', /^\/contracts\/c0000000-0000-7000-8000-0000000000a1$/, () => [200, conContract()]],
  /* F-11b-0: line A (concrete, measured) linked to the foundations poured place by place (20 bases, a hold point on the pour,
     25 m³ each); the site column of a certificate: 15 bases accepted → 375 m³, 2 poured but waiting for acceptance */
  ['GET', /^\/contracts\/c0000000-0000-7000-8000-0000000000a1\/links$/, () => [200, { works: [{ id: 'wk-conc', number: 'C-01', title: 'بتن فونداسیون‌ها', places: 20, parts: [{ id: 'pp1', code: 'POUR', name: 'بتن‌ریزی', holdPoint: true }] }], links: conLinks, can: { manage: true } }]],
  ['PUT', /^\/contracts\/c0000000-0000-7000-8000-0000000000a1\/links$/, (_u, raw) => { conLastLinks = JSON.parse(raw || '{}'); conLinks = conLastLinks.links ?? conLinks; return [204, null]; }],
  ['GET', /^\/__mock\/con-last-links$/, () => [200, conLastLinks ?? {}]],
  /* F-11b §4.4: the revenue method and the period's position */
  ['PUT', /^\/contracts\/c0000000-0000-7000-8000-0000000000a1\/revenue-method$/, (_u, raw) => { conMethod = JSON.parse(raw || '{}').method; return [200, { ok: true }]; }],
  ['POST', /^\/contracts\/c0000000-0000-7000-8000-0000000000a1\/positions$/, (_u, raw) => { conLastPosition = JSON.parse(raw || '{}'); conPositions = [...conPositions, { periodEnd: conLastPosition.periodEnd, asset: '0', liability: '400', voucherId: 'v-pos' }]; return [200, { asset: '0', liability: '400', change: '-400', voucherId: 'v-pos', booksConnected: true }]; }],
  ['GET', /^\/__mock\/con-last-position$/, () => [200, conLastPosition ?? {}]],
  ['POST', /^\/__e2e\/con-reset$/, () => { conLastLinks = null; conLinks = CON_LINKS0(); conDir = 'client'; conClient = null; conDisputes = []; conMethod = 'billing'; conPositions = []; conLastPosition = null; conLoss = null; conAdv = null; conAdvSeen = { added: null, issued: null, removed: null }; conRel = []; conRelSeen = { asked: null, decided: null }; conClr = { list: [], final: false, overdue: false }; conClrSeen = { recorded: null, decided: null, certPut: null }; return [204, null]; }],
  ['POST', /^\/__e2e\/con-clr$/, (_u, raw) => { conClr = { list: [], final: false, overdue: false, ...JSON.parse(raw || '{}') }; return [204, null]; }],
  ['GET', /^\/__mock\/con-clr$/, () => [200, conClrSeen]],
  ['GET', /^\/contracts\/c0000000-0000-7000-8000-0000000000a1\/clearance-scope$/, () => [200, { items: conClr.others ?? [] }]],
  ['POST', /^\/contracts\/c0000000-0000-7000-8000-0000000000a1\/clearances$/, (_u, raw) => { const b = JSON.parse(raw || '{}'); conClrSeen.recorded = b; const n = conClr.list.length + 1; conClr = { ...conClr, list: [...conClr.list, { id: `clr-${n}`, number: n, date: b.date, letterRef: b.letterRef, branch: b.branch ?? null, note: null, state: 'recorded', decisionNote: null, recordedByMe: true, alsoCovers: (b.alsoCovers ?? []).map((id) => (conClr.others ?? []).find((o) => o.id === id)?.code ?? id) }] }; return [201, { id: `clr-${n}`, number: n }]; }],
  ['POST', /^\/contracts\/clearances\/[^/]+\/decision$/, (u, raw) => { const id = u.split('/')[3]; const b = JSON.parse(raw || '{}'); conClrSeen.decided = { id, ...b }; conClr = { ...conClr, list: conClr.list.map((x) => (x.id === id ? { ...x, state: b.approve ? 'approved' : 'rejected', decisionNote: b.note ?? null } : x)) }; return [204, null]; }],
  ['POST', /^\/__e2e\/con-rel$/, (_u, raw) => { conRel = JSON.parse(raw || '[]'); return [204, null]; }],
  ['GET', /^\/__mock\/con-rel$/, () => [200, conRelSeen]],
  ['POST', /^\/contracts\/c0000000-0000-7000-8000-0000000000a1\/releases$/, (_u, raw) => { const b = JSON.parse(raw || '{}'); conRelSeen.asked = b; const n = conRel.length + 1; conRel = [...conRel, { id: `rel-${n}`, number: n, kind: b.kind, method: b.method ?? "release", amount: b.amount, date: b.date, condition: b.condition, evidence: b.evidence, state: 'requested', note: null, invoice: null, requestedByMe: true }]; return [201, { id: `rel-${n}`, number: n }]; }],
  ['POST', /^\/contracts\/releases\/[^/]+\/decision$/, (u, raw) => { const id = u.split('/')[3]; const b = JSON.parse(raw || '{}'); conRelSeen.decided = { id, ...b }; conRel = conRel.map((x) => (x.id === id ? { ...x, state: b.approve ? 'approved' : 'rejected', note: b.note ?? null, invoice: b.approve && (x.method ?? "release") === "release" ? { id: "inv-rel", label: "S-10", open: x.amount } : null } : x)); const inv = conRel.find((x) => x.id === id)?.invoice; return [200, { voucherId: b.approve ? "v-rel" : null, invoice: inv ? { id: inv.id, label: inv.label } : null }]; }],
  ['GET', /^\/contracts\/c0000000-0000-7000-8000-0000000000a1\/advance-guarantees$/, () => [200, { items: conAdv?.candidates ?? [] }]],
  ['PUT', /^\/contracts\/advances\/[^/]+\/guarantee$/, (u, raw) => { const id = u.split('/')[3]; const b = JSON.parse(raw || '{}'); conAdvSeen.guarantee = { id, ...b }; if (conAdv) conAdv.list = conAdv.list.map((x) => (x.id === id ? { ...x, guarantee: (conAdv.candidates ?? []).find((g) => g.id === b.guaranteeId) ?? null } : x)); return [204, null]; }],
  ['POST', /^\/__e2e\/con-adv$/, (_u, raw) => { conAdv = JSON.parse(raw || '{}'); return [204, null]; }],
  ['GET', /^\/__mock\/con-adv$/, () => [200, conAdvSeen]],
  ['POST', /^\/contracts\/c0000000-0000-7000-8000-0000000000a1\/advances$/, (_u, raw) => { const b = JSON.parse(raw || '{}'); conAdvSeen.added = b; const n = (conAdv?.list?.length ?? 0) + 1; conAdv = { ...(conAdv ?? {}), list: [...(conAdv?.list ?? []), { id: `adv-${n}`, number: n, amount: b.amount, dueDate: b.dueDate, condition: b.condition ?? null, state: 'planned', invoice: null, plannedByMe: true }] }; return [201, { id: `adv-${n}`, number: n }]; }],
  ['POST', /^\/contracts\/advances\/[^/]+\/invoice$/, (u) => { const id = u.split('/')[3]; conAdvSeen.issued = id; conAdv = { ...conAdv, list: conAdv.list.map((a) => (a.id === id ? { ...a, state: 'invoiced', invoice: { id: 'inv-adv', label: 'S-9', open: a.amount } } : a)) }; return [200, { voucherId: 'v-adv', invoice: { id: 'inv-adv', label: 'S-9' } }]; }],
  ['DELETE', /^\/contracts\/advances\/[^/]+$/, (u) => { const id = u.split('/')[3]; conAdvSeen.removed = id; conAdv = { ...conAdv, list: conAdv.list.filter((a) => a.id !== id) }; return [204, null]; }],
  ['POST', /^\/__e2e\/con-loss$/, (_u, raw) => { conLoss = raw ? JSON.parse(raw) : null; return [204, null]; }],
  ['POST', /^\/contracts\/certificates\/cert-1\/client-decision$/, (_u, raw) => { conClient = JSON.parse(raw || '{}'); conDisputes = (conClient.lines ?? []).filter((l) => Number(l.certified) < 150).map((l) => ({ id: 'dsp-1', certificateId: 'cert-1', itemCode: l.code, claimed: '150', certified: l.certified, amount: String((150 - Number(l.certified)) * 10), reason: l.reason, state: 'open', resolution: null })); return [200, { voucherId: 'v-con-k', correction: String(-(150 - Number(conClient.lines[0].certified)) * 10), booksConnected: true }]; }],
  ['GET', /^\/__mock\/con-client$/, () => [200, conClient ?? {}]],
  ['POST', /^\/contracts\/disputes\/dsp-1\/settle$/, (_u, raw) => { const b = JSON.parse(raw || '{}'); conDisputes = conDisputes.map((d) => ({ ...d, state: b.state, resolution: b.resolution })); return [204, null]; }],
  ['POST', /^\/__e2e\/con-direction$/, (_u, raw) => { conDir = JSON.parse(raw || '{}').direction ?? 'client'; return [204, null]; }],
  /* F-11b §4.3: the four numbers; line A certified ahead of the work (4,000 against 3,600 done), line B not linked */
  ['GET', /^\/contracts\/c0000000-0000-7000-8000-0000000000a1\/reconcile/, () => [200, { asOf: '2026-07-31', complete: false,
    lines: [{ code: 'A', linked: true, physical: '3600', billable: '3750', claimed: '4000', certified: '4000', unbilledWork: '0', clientCut: '0', overBilled: '400', contractAsset: '0', contractLiability: '400' }, { code: 'B', linked: false, physical: null, billable: null, claimed: '500', certified: '450', clientCut: '50' }],
    total: { physical: '3600', billable: '3750', claimed: '4000', certified: '4000', unbilledWork: '0', clientCut: '0', overBilled: '400', contractAsset: '0', contractLiability: '400' },
    unlinked: { claimed: '500', certified: '450', clientCut: '50' }, pending: { number: 6, amount: '1200' }, retention: '150', assetWithRetention: '150' }]],
  ['GET', /^\/contracts\/c0000000-0000-7000-8000-0000000000a1\/site/, () => [200, { asOf: '2026-07-31', lines: [{ code: 'A', rule: 'measured', quantity: '375', waitingAcceptance: 2, issues: [] }] }]],
  ['PUT', /^\/contracts\/certificates\/[^/]+$/, (_u, raw) => { conClrSeen.certPut = JSON.parse(raw || '{}'); return [204, null]; }],
  ['POST', /^\/contracts\/certificates\/[^/]+\/(submit|decision)$/, () => [200, { voucherId: null, booksConnected: true }]],
  ['POST', /^\/contracts$/, () => [201, { id: CON_A }]],

  ['GET', /^\/identity\/sessions\/current$/, () => [200, { user: { id: U1, email: 'admin@example.invalid', displayName: 'مدیر نمونه', locale: 'fa', emailVerified: true, mfaEnabled: true }, aal: 2, mfaPending: false, tenantId: 't1', lastAuthAt: new Date().toISOString(), csrfToken: 'x' }]],
  ['GET', /^\/identity\/companies$/, () => [200, { items: [{ tenantId: 't1', name: 'PAX Demo — پارس سازه (نمونه)' }], current: 't1' }]],
  /* ADR-059: monthly time */
  ['GET', /^\/hr\/months\?/, () => { const z = { worked: 0, hours: 0, restDayHours: 0, absent: 0, sick: 0, leave: 0, mission: 0, off: 0, unrecorded: 0, conflicts: 0 };
    return [200, { month: '2027-03', locked: false, canLock: true, items: [
      { ref: 'u2', name: 'Sara Karimi', summary: { ...z, worked: 20, hours: 160, leave: 1, off: 9, conflicts: 1 }, approved: null, changedSinceApproval: false, canApprove: true, certified: null, canCertify: false },
      { ref: 'emp:00000000-0000-7000-8000-0000000000e1', name: 'Reza Ahmadi (site worker)', summary: { ...z, worked: 18, hours: 150, restDayHours: 6, absent: 1, off: 9, unrecorded: 3 }, approved: null, changedSinceApproval: false, canApprove: true, certified: null, canCertify: false },
      { ref: 'u3', name: 'Ali Rahimi', summary: { ...z, worked: 21, hours: 168, off: 9 }, approved: { by: 'u2', at: '2027-04-01 09:00:00.000', summary: { ...z, worked: 21, hours: 168, off: 9 } }, changedSinceApproval: false, canApprove: true, certified: null, canCertify: true },
    ] }]; }],
  /* ADR-060: time-clock file import (the result depends on the file: a line "BAD" is rejected, badge 999 is unknown) */
  ['POST', /^\/hr\/clock\/(preview|imports)$/, (u, raw) => { const b = JSON.parse(raw || '{}'); const lines = String(b.text ?? '').split(/\r?\n/).filter(Boolean).slice(b.mapping?.header ? 1 : 0);
    const bad = lines.map((l, i) => ({ l, line: i + (b.mapping?.header ? 2 : 1) })).filter((x) => x.l.includes('BAD'));
    const unknown = [...new Set(lines.map((l) => l.split(b.mapping?.delimiter ?? ',')[0]).filter((x) => x === '999'))];
    return [u.endsWith('preview') ? 200 : 201, { ...(u.endsWith('imports') ? { id: 'imp2' } : {}),
      summary: { lines: lines.length, punches: lines.length - bad.length, newPunches: lines.length - bad.length, duplicates: 0, rejected: bad.length, unknownBadges: unknown, intervals: 2, incomplete: 1, people: 1, days: 2, afterLock: 0, from: '2027-03-20', to: '2027-03-21' },
      days: [{ ref: 'u2', name: 'Sara Karimi', date: '2027-03-20', hours: 8.5, incomplete: false }, { ref: 'u2', name: 'Sara Karimi', date: '2027-03-21', hours: 0, incomplete: true }],
      loose: [{ badge: '101', workDate: '2027-03-21', local: '2027-03-21T08:00:00', reason: 'in-without-out', name: 'Sara Karimi' }],
      rejects: bad.map((x) => ({ line: x.line, raw: x.l, reason: 'date' })), afterLock: [] }]; }],
  ['GET', /^\/hr\/clock\/imports$/, () => [200, { items: [{ id: 'imp1', fileName: 'february.csv', at: '2027-03-01 09:00:00.000', by: 'u1', summary: { lines: 120, punches: 118, newPunches: 118, duplicates: 0, rejected: 2, unknownBadges: [], intervals: 59, incomplete: 0, people: 3, days: 59, afterLock: 0, from: '2027-02-01', to: '2027-02-28' }, mapping: { delimiter: ';', header: true, badgeColumn: 1, dateColumn: 2, timeColumn: 3, directionColumn: 4, dateFormat: 'DD/MM/YYYY', inCode: 'E', outCode: 'S', timeZone: 'Asia/Tehran' } }] }]],
  ['GET', /^\/hr\/clock\/imports\/[^/]+\/rejects$/, () => [200, { items: [{ line: 14, raw: '101;31/02/2027;08:00;E', reason: 'date' }, { line: 77, raw: '102;12/02/2027;8h;E', reason: 'time' }] }]],
  ['GET', /^\/hr\/clock\/badges$/, () => [200, { items: [{ badge: '101', ref: 'u2', name: 'Sara Karimi', punches: 80 }, { badge: '999', ref: null, name: null, punches: 4 }], people: [{ ref: 'u2', name: 'Sara Karimi' }, { ref: 'emp:00000000-0000-7000-8000-0000000000e1', name: 'Reza Ahmadi (site worker)' }] }]],
  /* ADR-061: attendance exceptions (settled=1 adds a settled day) */
  ['GET', /^\/hr\/exceptions\?/, (u) => { const src = (o = {}) => ({ groupEntry: null, reports: { count: 0, hours: 0 }, device: null, leave: false, mission: false, ...o });
    const items = [
      { ref: 'u2', name: 'Sara Karimi', date: '2027-03-05', reasons: ['present-on-leave', 'hours-differ'], status: 'present', hours: 6, resolved: false, stale: false, sources: src({ groupEntry: { kind: 'present', hours: 8 }, reports: { count: 1, hours: 6 }, leave: true }), explanation: { text: 'Called in for the pour', by: 'u2', at: '2027-03-06 08:00:00.000' }, decision: null, canExplain: false, canDecide: true },
      { ref: 'emp:00000000-0000-7000-8000-0000000000e1', name: 'Reza Ahmadi (site worker)', date: '2027-03-09', reasons: ['changed-after-decision', 'clock-incomplete'], status: 'present', hours: null, resolved: false, stale: true, sources: src({ device: { hours: null, incomplete: true } }), explanation: null, decision: { status: 'present', hours: 8, reason: 'Reader down', by: 'u1', at: '2027-03-10 09:00:00.000' }, canExplain: true, canDecide: true },
    ];
    if (u.includes('settled=1')) items.push({ ref: 'u2', name: 'Sara Karimi', date: '2027-03-12', reasons: [], status: 'absent', hours: null, resolved: true, stale: false, sources: src({ groupEntry: { kind: 'absent', hours: null }, reports: { count: 1, hours: 8 } }), explanation: null, decision: { status: 'absent', hours: null, reason: 'Report named the wrong person', by: 'u1', at: '2027-03-13 09:00:00.000' }, canExplain: false, canDecide: true });
    return [200, { month: '2027-03', locked: false, items }]; }],
  ['GET', /^\/hr\/months\/exports\?/, () => [200, { items: [{ no: 2, at: '2027-04-06 10:00:00.000', by: 'u1', people: 3 }, { no: 1, at: '2027-04-02 10:00:00.000', by: 'u1', people: 3 }] }]],
  /* ADR-063: shifts, assignments, allocation */
  ['GET', /^\/hr\/shifts$/, () => [200, { canManage: true, items: [{ id: '00000000-0000-7000-8000-0000000000s1', code: 'D', name: 'Day', start: '08:00', end: '16:30', breakMinutes: 30, active: true, version: 1 }, { id: '00000000-0000-7000-8000-0000000000s2', code: 'N', name: 'Night', start: '22:00', end: '06:00', breakMinutes: 0, active: true, version: 1 }] }]],
  ['GET', /^\/hr\/assignments\?/, () => [200, { projects: [{ id: '00000000-0000-7000-8000-0000000000p1', code: 'EPC-01' }], people: [
    { ref: 'u2', name: 'Sara Karimi', current: { ref: 'u2', from: '2027-03-01', shiftId: '00000000-0000-7000-8000-0000000000s1', shiftCode: 'D', projectId: '00000000-0000-7000-8000-0000000000p1', projectCode: 'EPC-01', costCenter: null }, history: [{}, {}] },
    { ref: 'emp:00000000-0000-7000-8000-0000000000e1', name: 'Reza Ahmadi (site worker)', current: null, history: [] }] }]],
  ['GET', /^\/hr\/allocation\?/, () => [200, { month: '2027-03', items: [{ ref: 'u2', name: 'Sara Karimi', planned: 176, actual: 182, lines: [{ key: 'project:00000000-0000-7000-8000-0000000000p1', label: 'EPC-01', hours: 150 }, { key: 'cc:WS', label: 'WS', hours: 32 }] }, { ref: 'emp:00000000-0000-7000-8000-0000000000e1', name: 'Reza Ahmadi (site worker)', planned: 0, actual: 40, lines: [{ key: 'unassigned', label: 'unassigned', hours: 40 }] }] }]],
  /* ADR-058: daily attendance */
  ['GET', /^\/hr\/attendance\/month/, () => { const dates = Array.from({ length: 31 }, (_, i) => `2027-03-${String(i + 1).padStart(2, '0')}`); const d = (s, extra = {}) => ({ status: s, hours: s === 'present' ? 8 : null, conflict: null, restDay: false, sources: [], ...extra });
    const sara = Object.fromEntries(dates.map((x, i) => [x, i === 4 ? d('present', { conflict: 'absent-but-reported' }) : i % 7 === 5 ? d('off') : i === 9 ? d('leave') : d('present')]));
    const reza = Object.fromEntries(dates.map((x, i) => [x, i % 7 === 5 ? d('off') : i === 2 ? d('absent') : d('unrecorded')]));
    return [200, { month: '2027-03', dates, canAll: true, hasTeam: true, people: [{ ref: 'u2', name: 'Sara Karimi', days: sara, conflicts: 1 }, { ref: 'emp:00000000-0000-7000-8000-0000000000e1', name: 'Reza Ahmadi (site worker)', days: reza, conflicts: 0 }] }]; }],
  ['GET', /^\/hr\/attendance\/sheet/, () => [200, { date: '2027-03-05', items: [{ ref: 'u2', name: 'Sara Karimi', kind: 'present', hours: 8, fromReport: true }, { ref: 'emp:00000000-0000-7000-8000-0000000000e1', name: 'Reza Ahmadi (site worker)', kind: 'present', hours: 8, fromReport: false }] }]],
  /* ADR-057 H-1: leave balances and rules */
  ['GET', /^\/staff\/leave\/balance(\?|$)/, () => [200, { person: 'u1', items: [{ type: 'annual', annualDays: 26, earned: 13, ledger: -4, balance: 9, draft: true, enforce: 'warn' }] }]],
  ['GET', /^\/staff\/leave\/balances$/, () => [200, { canManage: true, items: [
    { ref: 'u2', name: 'Sara Karimi', lines: [{ type: 'annual', annualDays: 26, earned: 13, ledger: -4, balance: 9, draft: true, enforce: 'warn' }] },
    { ref: 'emp:00000000-0000-7000-8000-0000000000e1', name: 'Reza Ahmadi (site worker)', lines: [{ type: 'annual', annualDays: 26, earned: 2.17, ledger: -5, balance: -2.83, draft: true, enforce: 'warn' }] },
  ] }]],
  ['GET', /^\/staff\/leave\/policies$/, () => [200, { canManage: true, items: [{ type: 'annual', annualDays: 26, accrual: 'monthly', countHolidays: false, enforce: 'warn', startDate: '2026-12-01', draft: true, source: 'pack:IR', version: 1 }] }]],
  /* ADR-057: employee records */
  ['GET', /^\/staff\/employees\/picker$/, () => [200, { items: [{ ref: 'emp:00000000-0000-7000-8000-0000000000e1', name: 'Reza Ahmadi (site worker)' }] }]],
  ['GET', /^\/staff\/employees$/, () => [200, { canManage: true, items: [
    { id: 'e1', ref: 'u2', userId: 'u2', fullName: 'Sara Karimi', staffCode: 'P-104', hireDate: '2024-03-01', endDate: null, position: 'Planner', managerUserId: 'u1', status: 'active', version: 2 },
    { id: '00000000-0000-7000-8000-0000000000e1', ref: 'emp:00000000-0000-7000-8000-0000000000e1', userId: null, fullName: 'Reza Ahmadi (site worker)', staffCode: 'W-017', hireDate: '2025-01-06', endDate: null, position: 'Welder', managerUserId: 'u2', status: 'active', version: 1 },
  ] }]],
  /* ADR-056: the leave register */
  ['GET', /^\/staff\/leave(\?|$)/, () => [200, { canAll: true, hasTeam: true, names: { u2: 'Sara Karimi' }, items: [
    { id: 'lv1', person: { userId: 'u2', name: null }, type: 'annual', from: '2027-03-01', to: '2027-03-03', days: 3, submission: { id: 'f-lv1', number: 'LV-0007' }, status: 'approved', approvedAt: '2027-02-20 09:00:00' },
    { id: 'lv2', person: { userId: null, name: 'Reza Ahmadi (site worker)' }, type: 'sick', from: '2027-02-10', to: null, days: 1, submission: { id: 'f-lv2', number: 'LV-0005' }, status: 'cancelled', approvedAt: '2027-02-09 09:00:00' },
  ] }]],
  ['GET', /^\/company-core\/me\/access$/, () => [200, { tenantId: 't1', membershipId: 'm1', permissions: perms, accessMode: 'full', modules: modulesOn() }]],
  ['GET', /^\/company-core\/projects$/, () => [200, { items: [project] }]],
  ['GET', /^\/company-core\/projects\/[^/]+$/, () => [200, project]],
  ['GET', /^\/company-core\/people$/, () => [200, { items: [{ userId: U1, displayName: names[U1] }, { userId: U2, displayName: names[U2] }] }]],
  ['GET', /^\/notification\/items/, () => [200, { items: [], unread: 0 }]],
  ['GET', /^\/company-core\/me\/settings/, () => [200, { value: null }]],
  ['GET', /^\/hse\/projects\/[^/]+\/incidents/, () => [200, { items: HINC, can: { create: true, view: true, manage: true }, names }]],
  ['GET', /^\/hse\/projects\/[^/]+\/dashboard/, (u) => [200, dashboard(u)]],
  ['GET', /^\/hse\/projects\/[^/]+\/exposure$/, () => [200, { items: [], can: { manage: true }, site: true }]],
  ['GET', /^\/hse\/projects\/[^/]+\/actions/, () => [200, { items: HACT, can: { manage: true }, controls: { 'hse.independent-verification': true }, me: U1, names }]],
  ['GET', /^\/hse\/incidents\/[^/]+\/investigation$/, () => [200, WS]],
  ['GET', /^\/hse\/incidents\/i1\/procedure$/, () => [200, { timeline: TIMELINE, can: { stages: ['prelim', 'regulatory'], deadlines: { d4: { ask: true, decide: true }, d5: { ask: true, decide: true } } } }]],
  ['GET', /^\/hse\/incidents\/[^/]+\/procedure$/, () => [200, { timeline: null, can: { stages: [], deadlines: {} } }]],
  ['GET', /^\/workflow\/my-tasks$/, () => [200, MYTASKS]],
  ['GET', /^\/hse\/overview/, () => [200, { from: '2026-08-28', to: '2026-11-27', places: [
    { kind: 'project', id: P1, code: 'A', name: 'برج مسکونی الف', hours: 61200, counts: { recordable: 2, lti: 1, dartCases: 1, daysAway: 6, pse1: 1, pse2: 0, hipo: 2, hours: 61200 }, incidents: 4, highPotential: 2, rates: { trir: 6.54, ltifr: 16.34, dart: 3.27 }, openActions: 2, overdueActions: 1, incidentCount: 4 },
    { kind: 'unit', id: 'u1', code: 'FA1', name: 'کارخانه‌ی قطعات', hours: null, counts: { recordable: 1, lti: 0, dartCases: 0, daysAway: 0, pse1: 0, pse2: 0, hipo: 0, hours: null }, incidents: 2, highPotential: 0, rates: { trir: null, ltifr: null, dart: null }, openActions: 1, overdueActions: 0, incidentCount: 2 }],
    consolidated: { counts: { recordable: 3, lti: 1, dartCases: 1, daysAway: 6, pse1: 1, pse2: 0, hipo: 2, hours: 61200 }, sitesWithoutHours: 1, complete: false, rates: { trir: 6.54, ltifr: 16.34, dart: 3.27, severity: 19.6, pse1: 3.27, pse2: 0 } },
    process: { reportingMedianHours: 2.5, reportedWithin24h: 83, closingMedianDays: 21, reopened: 1, investigationsOverdue: 1, open: 3 },
    compliance: { total: 14, onTime: 10, late: 2, overdue: 2, breachedOriginal: 4, byStage: [{ node: 'flash', kind: 'internal', total: 6, onTime: 5, late: 1, overdue: 0 }, { node: 'prelim', kind: 'internal', total: 3, onTime: 1, late: 1, overdue: 1 }, { node: null, kind: 'statutory', total: 2, onTime: 1, late: 0, overdue: 1 }] },
    kpis: [{ id: 'trir', kind: 'lagging', name: { en: 'Total recordable incident rate (TRIR)', fa: 'نرخ موارد قابل ثبت (TRIR)', fr: 'TRIR' }, numerator: { en: 'Recordable cases', fa: 'موارد قابل ثبت (فراتر از کمک اولیه، هر نفر یک مورد)', fr: 'Cas' }, denominator: { en: 'Hours', fa: 'نفرساعت', fr: 'Heures' }, base: 200000, scope: { en: 'Workforce', fa: 'کارکنان و پیمانکاران؛ شخص ثالث جدا', fr: 'Salariés' }, source: 'OSHA 29 CFR 1904.7', version: 1, review: 'reviewed' }] }]],
  ['GET', /^\/hse\/incidents\/[^/]+\/obligations$/, () => [200, { country: 'FR', can: { manage: true }, names, items: [
    { id: 'fr-css-r441-3', jurisdiction: 'FR', authority: { en: 'CPAM', fa: 'صندوق بیمه‌ی درمان (CPAM)', fr: 'CPAM' }, title: { en: 'Declare the work accident', fa: 'اظهار حادثه‌ی کار', fr: 'Déclarer l\'accident du travail' }, reference: 'Code de la sécurité sociale, art. R441-3', url: 'https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000038423383', readOn: '2026-11-28', review: 'official-source-read', amount: 48, unit: 'working-hours', how: { en: '', fa: 'برخط در net-entreprises.fr', fr: '' }, note: { en: '', fa: 'ایراد مستدل تا ده روز کامل', fr: '' }, suggestion: 'yes', decision: null }] }]],
  ['GET', /^\/finance\/entities$/, () => [200, { items: [{ id: 'le1', name: 'پارس سازه', country: 'IR', currency: 'IRR', book: FBOOK, can: { write: true, post: true, chart: true, period: true, treasury: true, treasuryManage: true } }, { id: 'le2', name: 'Atlas Industries SAS', country: 'FR', currency: 'EUR', book: { standard: 'fr', calendar: 'gregorian', currency: 'EUR', decimals: 2, resultAccount: '120000' }, can: { write: true, post: true, chart: true, period: true, treasury: true, treasuryManage: true } }, { id: 'le3', name: 'Mismatched Co (IR entity, French books)', country: 'IR', currency: 'EUR', book: { standard: 'fr', calendar: 'gregorian', currency: 'EUR', decimals: 2, resultAccount: '120000' }, can: { write: true, post: true, chart: true, period: true, treasury: true, treasuryManage: true } }] }]],
  ['GET', /^\/finance\/entities\/le[12]\/ledger\?/, () => [200, { book: FBOOK, account: '111001', opening: '0', closing: '5000000000', rows: [{ voucherId: 'v1', number: 1, date: '2026-04-05', account: '111001', description: 'Capital', details: ['B01', null, null, null], debit: '5000000000', credit: '0', balance: '5000000000', currency: null, fxAmount: null, followNo: 'CHQ-4471', followDate: '2026-05-01' }] }]],
  /* ADR-078: the home of finance */
  ['GET', /^\/finance\/entities\/le[123]\/overview$/, (u) => [200, { at: '2027-05-10', book: { currency: u.includes('le2') ? 'EUR' : 'IRR', decimals: u.includes('le2') ? 2 : 0 },
    figures: { cash: '18500000', banks: 2, receivable: '7200000', receivableOverdue: '1200000', payable: '3100000', payableOverdue: '0', result: '-250000', yearStart: '2027-03-21' },
    work: [{ key: 'vouchers-to-check', count: 3, view: 'vouchers', query: { state: 'draft' } }, { key: 'vouchers-to-post', count: 0, view: 'vouchers', query: { state: 'checked' } }, { key: 'payments-to-approve', count: 2, view: 'payments' }, { key: 'periods-to-close', count: 1, view: 'periods' }],
    /* ADR-081: this period's vouchers day by day (31 days, today the 20th) and the last things done in the books */
    progress: (() => { const days = Array.from({ length: 31 }, (_, i) => new Date(Date.UTC(2027, 3, 21 + i)).toISOString().slice(0, 10)); const k = (i) => (i > 19 ? null : i);
      return { from: days[0], to: days[30], days, today: 19, all: days.map((_, i) => (k(i) === null ? null : 40 + i * 4)), checked: days.map((_, i) => (k(i) === null ? null : 20 + i * 3)), posted: days.map((_, i) => (k(i) === null ? null : 10 + i * 3)), postedThatDay: days.map((_, i) => (k(i) === null ? null : i % 4 === 0 ? 5 : 0)) }; })(),
    activity: [{ id: 'v2', number: 124, draftNo: 130, description: 'Site wages', step: 'post', by: 'u1', at: '2027-05-10T09:12:00Z' }, { id: 'v2', number: null, draftNo: 2, description: 'فاکتور میلگرد', step: 'check', by: 'u2', at: '2027-05-10T08:40:00Z' }],
    names: { u1: 'Sara Accountant', u2: 'Reza Checker' } }]],
  /* ADR-070: project costs into the books */
  ['GET', /^\/finance\/entities\/le1\/project-costs(\?|$)/, () => [200, { enabled: true, currency: 'IRR', can: { write: true, rules: true },
    projects: [{ id: 'p1', code: 'SP', name: 'Site project' }],
    rules: [{ id: 'r1', key: '*|*', projectId: null, projectCode: null, costCode: null, debitAccount: '511110', advanceAccount: '111502', creditAccount: '211101', projectDetail: true }],
    counts: { ready: 1, booked: 1, changed: 1, currency: 1, removed: 1 },
    items: [
      { id: 'k1', projectId: 'p1', projectCode: 'SP', projectName: 'Site project', date: '2026-05-10', amount: '4000000', currency: 'IRR', costCode: null, description: 'Cement delivery', vendor: 'Pars cement', reference: 'B-12', advance: false, state: 'ready', booked: null, vouchers: [] },
      { id: 'k2', projectId: 'p1', projectCode: 'SP', projectName: 'Site project', date: '2026-05-12', amount: '9000000', currency: 'IRR', costCode: 'SUB', description: 'Earthworks subcontract', vendor: null, reference: null, advance: false, state: 'booked', booked: '9000000', vouchers: ['v2'] },
      { id: 'k3', projectId: 'p1', projectCode: 'SP', projectName: 'Site project', date: '2026-05-13', amount: '5500000', currency: 'IRR', costCode: null, description: 'Steel rebar', vendor: null, reference: null, advance: false, state: 'changed', booked: '4000000', vouchers: ['v2'] },
      { id: 'k4', projectId: 'p1', projectCode: 'SP', projectName: 'Site project', date: '2026-05-14', amount: '500', currency: 'EUR', costCode: null, description: 'Imported valve', vendor: null, reference: null, advance: false, state: 'currency', booked: null, vouchers: [] },
    ],
    removed: [{ id: 'k9', projectId: 'p1', booked: '700000', vouchers: ['v2'] }] }]],
  /* ADR-069: amortization */
  ['GET', /^\/finance\/entities\/le1\/amortizations$/, () => [200, { can: { write: true }, items: [{ id: 'a1', kind: 'expense', description: 'Annual site insurance', total: '12000000', periods: 12, startDate: '2026-04-10', balanceAccount: '111504', resultAccount: '611109', details: [], active: true, bookedPeriods: 2, booked: '2000000', remaining: '10000000', lines: [{ idx: 1, periodEnd: '2026-05-21', amount: '1000000', voucherId: 'v2' }, { idx: 2, periodEnd: '2026-06-21', amount: '1000000', voucherId: 'v2' }] }] }]],
  /* ADR-068: payment requests and batches */
  ['GET', /^\/finance\/entities\/le1\/payment-requests/, () => [200, { me: 'u1', can: { request: true, approve: true, batch: true }, banks: [{ id: '00000000-0000-7000-8000-0000000000b1', code: 'B01', name: 'ملت مرکزی', balance: '9000000', reserved: '1100000', available: '7900000' }], items: [
    /* F-9k: a request paid in part, and one held */
    { id: '00000000-0000-7000-8000-0000000000r5', number: 5, partyCode: 'S-001', partyName: 'فولاد البرز', iban: 'IR060120000000000000000001', bankChangePending: false, amount: '6000000', paidAmount: '2500000', remaining: '3500000', reserved: '0', held: false, dueDate: '2026-06-30', reason: 'Scaffolding', invoiceIds: [], state: 'approved', requestedBy: 'u2', decidedBy: 'u3', rejectReason: null, batchId: null, version: 4 },
    { id: '00000000-0000-7000-8000-0000000000r4', number: 4, partyCode: 'S-001', partyName: 'فولاد البرز', iban: 'IR060120000000000000000001', bankChangePending: false, amount: '300000', paidAmount: '0', remaining: '300000', reserved: '0', held: true, holdReason: 'Missing delivery note', dueDate: '2026-06-30', reason: 'Bolts', invoiceIds: [], state: 'approved', requestedBy: 'u2', decidedBy: 'u3', rejectReason: null, batchId: null, version: 3 },
    { id: '00000000-0000-7000-8000-0000000000r3', number: 3, partyCode: 'S-001', partyName: 'فولاد البرز', iban: 'IR060120000000000000000001', bankChangePending: false, amount: '1100000', dueDate: '2026-05-30', reason: 'Rebar invoice SUP-118', invoiceIds: [], state: 'submitted', requestedBy: 'u2', decidedBy: null, rejectReason: null, batchId: null, version: 1 },
    { id: '00000000-0000-7000-8000-0000000000r2', number: 2, partyCode: 'S-001', partyName: 'فولاد البرز', iban: 'IR060120000000000000000001', bankChangePending: false, amount: '500000', paidAmount: '0', remaining: '500000', held: false, dueDate: '2026-05-30', reason: 'Transport', invoiceIds: [], state: 'approved', requestedBy: 'u2', decidedBy: 'u3', rejectReason: null, batchId: null, version: 2 },
    { id: '00000000-0000-7000-8000-0000000000r1', number: 1, partyCode: 'S-002', partyName: 'Paint Co', iban: 'IR820540102680020817909002', bankChangePending: true, amount: '70000', paidAmount: '0', remaining: '70000', held: false, dueDate: '2026-05-30', reason: 'Paint', invoiceIds: [], state: 'approved', requestedBy: 'u2', decidedBy: 'u3', rejectReason: null, batchId: null, version: 2 }] }]],
  ['GET', /^\/finance\/entities\/le1\/payment-batches$/, () => [200, { can: { batch: true, override: true }, items: [{ id: '00000000-0000-7000-8000-0000000000b9', number: 1, state: 'exported', bank: { code: 'B01', name: 'ملت مرکزی' }, exportedAt: '2026-05-30 09:00:00.000', paidOn: null, total: '1100000', count: 1, version: 2 }] }]],
  /* ADR-067: petty cash */
  ['GET', /^\/finance\/petty\/funds$/, () => [200, { me: 'u1', items: [{ id: '00000000-0000-7000-8000-0000000000f1', legalEntityId: 'le1', entity: 'پارس سازه', code: 'T01', name: 'تنخواه کارگاه', custodian: 'u2', mine: false, ceiling: '2000000', balance: '350000', needsTopUp: true, active: true, can: { claim: false, review: true } }] }]],
  ['GET', /^\/finance\/petty\/funds\/[^/]+\/claims$/, () => [200, { fund: { id: 'f1', code: 'T01', name: 'تنخواه کارگاه', available: '250000' }, can: { claim: true, review: true }, items: [
    { id: '00000000-0000-7000-8000-0000000000c2', number: 2, state: 'submitted', total: '100000', accepted: null, note: null, voucherId: null, version: 2, lines: [{ date: '2026-05-29', description: 'Fuel', amount: '60000', account: '511108', details: [null], receipt: 'F-77' }, { date: '2026-05-29', description: 'Snacks', amount: '40000', account: '511108', details: [null], receipt: null }] },
    { id: '00000000-0000-7000-8000-0000000000c1', number: 1, state: 'approved', total: '1950000', accepted: '1650000', note: null, voucherId: 'v2', version: 4, lines: [{ date: '2026-05-28', description: 'Cement bags', amount: '1200000', account: '511108', decision: 'accepted' }, { date: '2026-05-28', description: 'Lunch', amount: '300000', account: '511108', decision: 'rejected', reason: 'Personal expense' }, { date: '2026-05-28', description: 'Nails', amount: '450000', account: '511101', decision: 'accepted' }] }] }]],
  /* ADR-066: parties, invoices, aging */
  ['GET', /^\/finance\/entities\/le1\/tax-codes$/, () => [200, { can: { manage: true }, items: [
    { code: 'INS', name: 'کسر بیمه', kind: 'deduction', rate: '5', salesAccount: '111207', purchaseAccount: '211109', base: 'net', active: true, draft: true, version: 1 },
    { code: 'RET', name: 'سپرده‌ی حسن انجام کار', kind: 'deduction', rate: '10', salesAccount: '111206', purchaseAccount: '211106', base: 'net', active: true, draft: true, version: 1 },
    { code: 'VAT', name: 'مالیات و عوارض ارزش افزوده', kind: 'tax', rate: '10', salesAccount: '211105', purchaseAccount: '111305', base: 'net', active: true, draft: true, version: 1 }] }]],
  ['GET', /^\/finance\/entities\/le1\/parties$/, () => [200, { can: { write: true, approve: true }, me: 'u1', items: [
    { code: 'C-010', name: 'Client Co', role: 'customer', nationalId: '10101010101', economicCode: null, siret: null, vatNo: null, iban: 'IR820540102680020817909002', pendingIban: 'IR060120000000000000000001', pendingBy: 'u2', paymentDays: 30, active: true, version: 2 },
    { code: 'S-001', name: 'فولاد البرز', role: 'supplier', nationalId: null, economicCode: null, siret: null, vatNo: null, iban: null, pendingIban: null, pendingBy: null, paymentDays: 45, active: true, version: 1 }] }]],
  ['GET', /^\/finance\/entities\/le1\/invoices/, (u) => [200, { can: { write: true, issue: true }, items: u.includes('kind=purchase') ? [{ id: '00000000-0000-7000-8000-0000000000i9', kind: 'purchase', credit: false, creditOf: null, number: 4, state: 'issued', partyCode: 'SUB-1', partyName: 'Subcontractor', date: '2026-10-31', dueDate: '2026-11-30', reference: 'S-CLR/3', description: null, payable: '100', open: '100', totals: { net: '100', taxes: [], gross: '100', deductions: [], payable: '100' }, version: 1, voucher: { id: 'v-clr', state: 'draft' }, source: 'contracts:certificate', held: 'clearance' }] : [
    { id: '00000000-0000-7000-8000-0000000000i1', kind: 'sales', credit: false, creditOf: null, number: 1, state: 'issued', partyCode: 'C-010', partyName: 'Client Co', date: '2026-05-20', dueDate: '2026-06-19', reference: 'IPC-3', description: null, payable: '29350000', open: '26350000', totals: { net: '31000000', taxes: [], gross: '34000000', deductions: [], payable: '29350000' }, version: 2, voucher: { id: 'v2', state: 'draft' } },
    { id: '00000000-0000-7000-8000-0000000000i2', kind: 'sales', credit: false, creditOf: null, number: null, state: 'draft', partyCode: 'C-010', partyName: 'Client Co', date: '2026-06-01', dueDate: '2026-07-01', reference: 'IPC-4', description: null, payable: '1000', open: null, totals: { net: '1000', taxes: [], gross: '1000', deductions: [], payable: '1000' }, version: 1, voucher: null },
    { id: '00000000-0000-7000-8000-0000000000i3', kind: 'sales', credit: false, creditOf: null, number: 7, state: 'issued', partyCode: 'EMP-1', partyName: 'Client', date: '2026-06-30', dueDate: '2026-07-30', reference: 'C-A/1', description: 'C-A · صورت‌وضعیت 1', payable: '1080', open: '1080', totals: { net: '1500', taxes: [], gross: '1650', deductions: [], payable: '1080' }, version: 1, voucher: { id: 'v-con-1', state: 'draft' }, source: 'contracts:certificate' }] }]],
  /* F-9j: an invoice opened for its cash discount */
  ['GET', /^\/finance\/invoices\/[^/]+$/, () => [200, { id: '00000000-0000-7000-8000-0000000000i1', kind: 'sales', credit: false, number: 1, state: 'issued', partyCode: 'C-010', partyAccount: '111201', date: '2026-05-20', dueDate: '2026-06-19', reference: 'IPC-3', description: null, lines: [], deductions: [], totals: { net: '31000000', taxes: [], gross: '34000000', deductions: [], payable: '29350000' }, version: 2, voucherId: 'v2', can: { edit: false, issue: true, credit: true },
    open: '26350000', discountAccount: '621104', discounts: [{ id: 'd1', date: '2026-05-25', amount: '3000000', account: '621104', voucherId: 'v2', note: null }] }]],
  ['GET', /^\/finance\/entities\/le1\/aging/, () => [200, { kind: 'sales', at: '2026-08-01', total: '21600000', totals: { current: '0', '1-30': '0', '31-60': '26350000', '61-90': '-4750000', '90+': '0' }, parties: [{ party: 'C-010', name: 'Client Co', total: '21600000', buckets: { current: '0', '1-30': '0', '31-60': '26350000', '61-90': '-4750000', '90+': '0' } }] }]],
  /* ADR-065: bank reconciliation */
  ['GET', /^\/finance\/entities\/le1\/banks\/[^/]+\/reconciliation/, (u) => { const sb = /statementBalance=(-?[\d.]+)/.exec(u)?.[1] ?? null;
    return [200, { bank: { id: '00000000-0000-7000-8000-0000000000b1', code: 'B01', name: 'ملت مرکزی' }, at: '2026-05-31', decimals: 0, bookBalance: '11100000', implied: '11450000', statementBalance: sb, difference: sb === null ? null : String(Number(sb) - 11450000), matched: 3, can: { write: true },
      openBook: [{ id: '00000000-0000-7000-8000-0000000000k1', date: '2026-05-25', amount: '-400000', description: 'Cheque 100245', reference: '100245', number: 14, voucherId: 'v2', matchedTo: null },
        /* F-9i: two receipts the bank credited as one deposit */
        { id: '00000000-0000-7000-8000-0000000000k3', date: '2026-05-29', amount: '500000', description: 'Receipt C-010', reference: null, number: 21, voucherId: 'v2', matchedTo: null }, { id: '00000000-0000-7000-8000-0000000000k4', date: '2026-05-29', amount: '250000', description: 'Receipt C-011', reference: null, number: 22, voucherId: 'v2', matchedTo: null }],
      openStatement: [{ id: '00000000-0000-7000-8000-0000000000s9', date: '2026-05-31', amount: '-50000', description: 'Bank fee', reference: null, matchedTo: null, method: null }, { id: '00000000-0000-7000-8000-0000000000s7', date: '2026-05-30', amount: '750000', description: 'Deposit', reference: null, matchedTo: null, method: null }, { id: '00000000-0000-7000-8000-0000000000s6', date: '2026-05-31', amount: '-12000', description: 'SMS charge', reference: null, matchedTo: null, method: null, bookedVoucherId: 'v2' }, { id: '00000000-0000-7000-8000-0000000000s8', date: '2026-05-28', amount: '-400000', description: 'Cheque paid', reference: '100245', matchedTo: null, method: null }],
      matchedLines: [{ id: '00000000-0000-7000-8000-0000000000s1', date: '2026-05-05', amount: '3000000', description: 'Transfer', reference: 'INV-9', matchedTo: '00000000-0000-7000-8000-0000000000k2', method: 'auto', book: { id: '00000000-0000-7000-8000-0000000000k2', date: '2026-05-05', amount: '3000000', description: null, reference: 'INV-9', number: 9, voucherId: 'v2', matchedTo: 'x' } }],
      imports: [],
      groups: [{ id: 'grp1', statement: [{ id: 's0', date: '2026-05-10', amount: '1200000', description: 'Deposit', reference: null, matchedTo: 'group:grp1', method: null }], book: [{ id: 'k8', date: '2026-05-10', amount: '700000', description: null, reference: null, number: 11, voucherId: 'v2', matchedTo: 'group:grp1' }, { id: 'k9', date: '2026-05-10', amount: '500000', description: null, reference: null, number: 12, voucherId: 'v2', matchedTo: 'group:grp1' }] }],
      statementGroups: { inTransit: { items: [{ id: 'k3', date: '2026-05-29', amount: '500000' }, { id: 'k4', date: '2026-05-29', amount: '250000' }], total: '750000' }, outstanding: { items: [{ id: 'k1', date: '2026-05-25', amount: '-400000' }], total: '-400000' }, bankIn: { items: [{ id: 's7', date: '2026-05-30', amount: '750000' }], total: '750000' }, bankOut: { items: [{ id: 's9', date: '2026-05-31', amount: '-50000' }, { id: 's8', date: '2026-05-28', amount: '-400000' }, { id: 's6', date: '2026-05-31', amount: '-12000' }], total: '-462000' } } }]; }],
  ['POST', /^\/finance\/entities\/le1\/banks\/[^/]+\/statement\/preview$/, () => [200, { summary: { lines: 4, newLines: 4, duplicates: 0, rejected: 1, from: '2026-05-05', to: '2026-05-31', matched: 0 }, sample: [], rejects: [{ line: 6, raw: '2026-05-32,1,bad', reason: 'date' }] }]],
  ['POST', /^\/finance\/entities\/le1\/banks\/[^/]+\/statement$/, () => [201, { id: 'st1', summary: { lines: 4, newLines: 4, duplicates: 0, rejected: 1, from: '2026-05-05', to: '2026-05-31', matched: 3 } }]],
  /* ADR-064: treasury and cheques */
  ['GET', /^\/finance\/entities\/le1\/treasury$/, () => [200, { book: { currency: 'IRR', decimals: 0, standard: 'ir' }, settings: { receivable: '111202', inCollection: '111204', payable: '211002' }, can: { write: true, manage: true }, accounts: [
    { id: '00000000-0000-7000-8000-0000000000b1', code: 'B01', name: 'ملت مرکزی', kind: 'bank', ledgerAccount: '111001', bankName: 'ملت', accountNo: '123456', iban: 'IR820540102680020817909002', currency: 'IRR', active: true, balance: '11100000' },
    { id: '00000000-0000-7000-8000-0000000000c1', code: 'C01', name: 'صندوق کارگاه', kind: 'cash', ledgerAccount: '111003', bankName: null, accountNo: null, iban: null, currency: 'IRR', active: true, balance: '300000' }] }]],
  ['GET', /^\/finance\/entities\/le1\/treasury\/txns/, () => [200, { items: [{ id: 't1', kind: 'receipt', date: '2026-05-05', amount: '3000000', method: 'transfer', reference: 'INV-9', description: null, treasury: { code: 'B01', name: 'ملت مرکزی' }, toTreasury: null, counterAccount: '111201', counterDetails: ['C-010'], voucher: { id: 'v2', state: 'draft', number: null, draftNo: 7 } }, { id: 't2', kind: 'receipt', date: '2026-11-30', amount: '1000000', method: 'card', reference: 'TR-501', description: null, treasury: { code: 'B01', name: 'ملت مرکزی' }, toTreasury: null, counterAccount: '111201', counterDetails: ['C-010'], pos: { code: 'POS1', settled: false }, voucher: { id: 'v2', state: 'draft', number: null, draftNo: 8 } }] }]],
  ['GET', /^\/finance\/entities\/le1\/cheques/, (u) => [200, { can: { write: true }, items: u.includes('direction=issued') ? [{ id: '00000000-0000-7000-8000-0000000000q7', direction: 'issued', number: '001003', bankName: 'ملت', dueDate: '2026-06-20', amount: '400000', partyAccount: '211001', partyDetails: ['S-001'], state: 'issued', steps: ['clear', 'cancel', 'replace', 'return'], description: null, version: 1, history: [], treasuryId: '00000000-0000-7000-8000-0000000000b1', partyName: 'پیمانکار البرز', sayadId: '1234123412341234' }] : [
    { id: '00000000-0000-7000-8000-0000000000q1', direction: 'received', number: 'CH-77', bankName: 'صادرات', dueDate: '2026-05-20', amount: '9000000', partyAccount: '111201', partyDetails: ['C-010'], state: 'in-collection', steps: ['clear', 'bounce'], description: null, version: 3, history: [{ step: 'receive', from: null, to: 'in-hand', date: '2026-05-08', voucherId: 'v2', note: null }, { step: 'deposit', from: 'in-hand', to: 'in-collection', date: '2026-05-09', voucherId: 'v2', note: null }] },
    { id: '00000000-0000-7000-8000-0000000000q2', direction: 'received', number: 'CH-80', bankName: 'ملی', dueDate: '2026-06-01', amount: '2500000', partyAccount: '111201', partyDetails: ['C-011'], state: 'in-hand', steps: ['deposit', 'clear', 'return', 'endorse', 'replace'], description: null, version: 1, history: [], sayadId: '1234567890123456', series: 'A12' },
    /* F-9a: a cheque replaced by another */
    { id: '00000000-0000-7000-8000-0000000000q3', direction: 'received', number: 'CH-81', bankName: 'ملت', dueDate: '2026-05-10', amount: '4000000', partyAccount: '111201', partyDetails: ['C-012'], state: 'replaced', steps: [], description: null, version: 2, history: [], replacedById: '00000000-0000-7000-8000-0000000000q4' },
    { id: '00000000-0000-7000-8000-0000000000q4', direction: 'received', number: 'CH-95', bankName: 'ملت', dueDate: '2026-07-10', amount: '4200000', partyAccount: '111201', partyDetails: ['C-012'], state: 'in-hand', steps: ['deposit', 'clear', 'return', 'endorse', 'replace'], description: null, version: 1, history: [], replacesId: '00000000-0000-7000-8000-0000000000q3' },
    /* F-9g: endorsed to a supplier, a Sayad cheque and a legacy one */
    { id: '00000000-0000-7000-8000-0000000000q5', direction: 'received', number: 'CH-90', bankName: 'ملت', dueDate: '2026-08-01', amount: '7000000', partyAccount: '111201', partyDetails: ['C-010'], state: 'endorsed', steps: ['unendorse'], description: null, version: 2, history: [{ step: 'endorse', from: 'in-hand', to: 'endorsed', date: '2026-06-10', voucherId: 'v2', note: 'to S-001' }], sayadId: '6543210987654321' },
    { id: '00000000-0000-7000-8000-0000000000q6', direction: 'received', number: 'CH-60', bankName: 'ملی', dueDate: '2026-08-05', amount: '1000000', partyAccount: '111201', partyDetails: ['C-011'], state: 'endorsed', steps: ['unendorse'], description: null, version: 2, history: [] }] }]],
  /* F-9c: one card terminal with two unsettled card receipts and one earlier settlement; netting of a party that both buys and sells */
  ['GET', /^\/finance\/entities\/le1\/pos-terminals$/, () => [200, { can: { write: true, manage: true }, defaults: { clearing: '111006', fee: '621002' }, items: [{ id: '00000000-0000-7000-8000-0000000000p1', code: 'POS1', name: 'فروشگاه مرکزی', terminalNo: '71002345', acquirer: 'به‌پرداخت', treasuryId: '00000000-0000-7000-8000-0000000000b1', bank: { code: 'B01', name: 'ملت مرکزی' }, clearingAccount: '111006', feeAccount: '621002', feeRate: '0.5', feeCap: '200000', active: true, version: 1,
    open: [{ id: '00000000-0000-7000-8000-0000000000r1', date: '2026-11-30', amount: '1000000', reference: 'TR-501', party: 'C-010', description: null }, { id: '00000000-0000-7000-8000-0000000000r2', date: '2026-12-01', amount: '2000000', reference: 'TR-502', party: null, description: null }], openTotal: '3500000', openCount: 3, settlementCount: 7,
    settlements: POS_SETS.slice(0, 5) },
    /* F-9f: amounts beyond floating point, summed exactly */
    { id: '00000000-0000-7000-8000-0000000000p2', code: 'POS2', name: 'Big ticket', terminalNo: null, acquirer: null, treasuryId: '00000000-0000-7000-8000-0000000000b1', bank: { code: 'B01', name: 'ملت مرکزی' }, clearingAccount: '111006', feeAccount: '621002', feeRate: null, feeCap: null, active: true, version: 1,
      open: [{ id: '00000000-0000-7000-8000-0000000000r8', date: '2026-11-30', amount: '9007199254740993', reference: 'BIG-1', party: null, description: null }, { id: '00000000-0000-7000-8000-0000000000r9', date: '2026-11-30', amount: '2', reference: 'BIG-2', party: null, description: null }], openTotal: '9007199254740995', openCount: 2, settlementCount: 0, settlements: [] }] }]],
  ['GET', /^\/finance\/pos-terminals\/[^/]+\/settlements/, () => [200, { total: 7, offset: 0, items: POS_SETS }]],
  ['GET', /^\/finance\/entities\/le1\/netting\?party=C-010/, () => [200, { party: { code: 'C-010', name: 'Client Co' }, receivable: '111201', payable: '211001', receivableOpen: '9000000', payableOpen: '5000000', nettable: '5000000',
    sales: [{ id: '00000000-0000-7000-8000-0000000000s1', number: 31, date: '2026-09-01', dueDate: '2026-10-01', payable: '6000000', open: '4000000' }, { id: '00000000-0000-7000-8000-0000000000s2', number: 35, date: '2026-10-01', dueDate: '2026-11-01', payable: '5000000', open: '5000000' }],
    purchases: [{ id: '00000000-0000-7000-8000-0000000000u1', number: 12, date: '2026-10-10', dueDate: '2026-11-10', payable: '5000000', open: '5000000' }],
    history: [{ id: 'n0', date: '2026-08-01', amount: '1000000', receivable: '111201', payable: '211001', invoices: 2, note: null, voucher: { id: 'v2', state: 'posted' } }], can: { write: true } }]],
  /* F-9d: one bank loan, 12 monthly instalments of the bank formula, two paid, the third overdue; one staff loan */
  ['GET', /^\/finance\/entities\/le1\/loans/, () => { const inst = [['2026-09-20', '76680', '15000'], ['2026-10-20', '77830', '13850'], ['2026-11-20', '78997', '12683'], ['2026-12-20', '80182', '11498'], ['2027-01-20', '81385', '10295']];
    const rows = inst.map(([dueOn, principal, interest], k) => ({ seq: k + 1, dueOn, principal, interest, total: String(Number(principal) + Number(interest)), state: k < 2 ? 'paid' : 'open', paidOn: k < 2 ? dueOn : null, paidInterest: k < 2 ? interest : null, penalty: k === 1 ? '2000' : null, voucherId: k < 2 ? 'v2' : null }));
    return [200, { can: { write: true }, today: '2026-12-06', totals: { borrowed: '845493', lent: '30000000' }, items: [
      { id: '00000000-0000-7000-8000-0000000000l1', direction: 'borrowed', kind: 'bank', number: 'L-77', lender: 'بانک ملت', partyCode: null, treasuryId: '00000000-0000-7000-8000-0000000000b1', bank: { code: 'B01', name: 'ملت مرکزی' }, principal: '1000000', ratePct: '18', method: 'annuity', count: 12, everyMonths: 1, startOn: '2026-08-20', firstDue: '2026-09-20',
        state: 'active', voucherId: 'v2', description: null, version: 3, left: '845490', next: rows[2], overdue: 1, dueSoon: 1, currentPortion: '845490', instalments: rows },
      { id: '00000000-0000-7000-8000-0000000000l2', direction: 'lent', kind: 'employee', number: 'SL-3', lender: null, partyCode: 'E-104', treasuryId: '00000000-0000-7000-8000-0000000000b1', bank: { code: 'B01', name: 'ملت مرکزی' }, principal: '30000000', ratePct: '0', method: 'equal-principal', count: 10, everyMonths: 1, startOn: '2026-11-01', firstDue: '2026-12-25',
        state: 'active', voucherId: 'v2', description: null, version: 1, left: '30000000', next: { seq: 1, dueOn: '2026-12-25', principal: '3000000', interest: '0', total: '3000000', state: 'open', paidOn: null, paidInterest: null, penalty: null, voucherId: null }, overdue: 0, dueSoon: 0, currentPortion: '30000000', instalments: [] }] }]; }],
  /* F-9e: cash today and the money still to come in and go out (one cheque past due), a guarantee expiring */
  ['GET', /^\/finance\/entities\/le1\/cash-forecast/, () => [200, { today: '2026-12-06', to: '2027-01-04', calendar: 'persian', currency: 'IRR', decimals: 0, opening: '2000000',
    accounts: [{ code: 'B01', name: 'ملت مرکزی', kind: 'bank', currency: 'IRR', balance: '1800000' }, { code: 'C01', name: 'صندوق کارگاه', kind: 'cash', currency: 'IRR', balance: '200000' }],
    events: [
      { date: '2026-11-30', kind: 'cheque-in', amount: '500000', ref: 'CH-80', party: 'C-011', bank: null, view: 'cheques', id: 'q2' },
      { date: '2026-12-07', kind: 'cheque-out', amount: '-3000000', ref: '1003', party: 'S-001', bank: 'B01', view: 'cheques', id: 'q9' },
      { date: '2026-12-08', kind: 'invoice-in', amount: '1000000', ref: 'S-31', party: 'C-010', bank: null, view: 'invoices', id: 'i1' },
      { date: '2026-12-15', kind: 'instalment-out', amount: '-400000', ref: 'L-77 #3', party: 'بانک ملت', bank: 'B01', view: 'loans', id: 'li3' },
      { date: '2026-12-20', kind: 'cheque-in', amount: '2500000', ref: 'CH-95', party: 'C-012', bank: null, view: 'cheques', id: 'q4' }],
    notes: [{ date: '2026-12-20', kind: 'guarantee', direction: 'given', ref: 'BG-4471', amount: '600000000', view: 'guarantees', id: 'g1' }] }]],
  /* F-9b: guarantees given (a performance bank guarantee about to expire, reduced once) and received */
  ['GET', /^\/finance\/entities\/le1\/guarantees/, (u) => [200, { can: { write: true }, expiring: u.includes('direction=received') ? 0 : 1, items: u.includes('direction=received')
    ? [{ id: '00000000-0000-7000-8000-0000000000g2', direction: 'received', kind: 'cheque', purpose: 'retention', number: 'GC-12', issuer: 'پیمانکار البرز', partyAccount: '211001', partyDetails: ['S-001'], amount: '50000000', current: '50000000', collateral: '0', issuedOn: '2026-05-01', expiresOn: null, state: 'active', expiring: false, expired: false, description: null, version: 1, history: [] }]
    : [{ id: '00000000-0000-7000-8000-0000000000g1', direction: 'given', kind: 'bank-guarantee', purpose: 'performance', number: 'BG-4471', issuer: 'ملت', partyAccount: '111201', partyDetails: ['C-010'], amount: '800000000', current: '600000000', collateral: '80000000', demanded: '100000000', issuedOn: '2026-04-01', expiresOn: '2026-12-20', state: 'active', expiring: true, expired: false, description: null, version: 2,
      history: [{ step: 'issue', date: '2026-04-01', amount: '800000000', expiresOn: '2026-12-20', voucherId: 'v2', note: null }, { step: 'reduce', date: '2026-09-01', amount: '200000000', expiresOn: null, voucherId: 'v2', note: 'پیشرفت ۲۵٪' }] }] }]],
  /* F-9h: one step for many cheques (one of them cannot take it); a series */
  ['POST', /^\/finance\/entities\/le1\/cheques\/batch-step$/, (u, raw) => { const b = JSON.parse(raw || '{}'); const items = b.items ?? []; return [200, { done: items.slice(0, -1).map((x) => ({ id: x.id, voucherId: 'v2' })), failed: items.slice(-1).map((x) => ({ id: x.id, reason: 'invalid-state' })) }]; }],
  ['POST', /^\/finance\/entities\/le1\/cheques\/series$/, () => [201, { created: [] }]],
  ['GET', /^\/finance\/entities\/le1\/cheque-books$/, () => [200, { can: { manage: true, write: true }, items: [{ id: '00000000-0000-7000-8000-0000000000k1', treasuryId: '00000000-0000-7000-8000-0000000000b1', bank: 'B01 · ملت مرکزی', series: 'B', firstNo: '1001', leaves: 25, sayad: true, receivedOn: '2026-04-01', state: 'active', used: 2, spoiled: 1, free: 22, nextFree: '1004' }] }]],
  ['GET', /^\/finance\/entities\/le1\/accounts$/, () => [200, { book: FBOOK, can: { chart: true }, items: [['11', 'دارایی‌های جاری', 1], ['1110', 'موجودی نقد و بانک', 2], ['111001', 'موجودی نزد بانک‌ها - ریالی', 3], ['21', 'بدهی‌های جاری', 1], ['2110', 'حساب‌ها و اسناد پرداختنی تجاری', 2], ['211001', 'حساب‌های پرداختنی تجاری', 3], ['51', 'بهای تمام‌شده', 1], ['5111', 'هزینه‌های مستقیم پیمان', 2], ['511101', 'دستمزد مستقیم', 3]].map(([code, name, level]) => ({ code, name, level, postable: level === 3, nature: 'debit', kind: 'balance', active: true, details: code === '211001' ? ['required', 'optional', 'optional', 'optional'] : ['optional', 'optional', 'optional', 'optional'], currency: null, used: level === 3 })) }]],
  ['GET', /^\/finance\/entities\/le1\/details$/, () => [200, { items: [{ code: 'S-001', name: 'فولاد البرز', type: 'party', nationalId: null, active: true }, { code: 'P-A', name: 'برج مسکونی الف', type: 'project', nationalId: null, active: true }], can: { chart: true } }]],
  /* GL-20: the first year, no opening voucher yet */
  ['GET', /^\/finance\/entities\/le1\/opening$/, () => [200, { year: { id: 'y1', year: 1405, startsOn: '2026-03-21' }, voucher: null, can: { write: true }, blocked: null }]],
  ['PUT', /^\/finance\/entities\/le1\/opening$/, () => [200, { id: 'v2' }]],
  /* GL-16: one recurring template due, one plain template */
  ['GET', /^\/finance\/entities\/le1\/templates$/, () => [200, { due: 1, can: { write: true }, items: [{ id: '0190a000-0000-7000-8000-0000000000a1', name: 'اجاره‌ی دفتر', description: 'اجاره‌ی ماهانه‌ی دفتر مرکزی', reference: null, lines: [{ account: '511101', details: [null, null, null, null], debit: '90000000', credit: '0', description: 'اجاره' }, { account: '111001', details: [null, null, null, null], debit: '0', credit: '90000000', description: null }], recurrence: { everyMonths: 1, day: 1 }, nextOn: '2026-11-22', due: true, active: true, lastVoucherId: null }, { id: '0190a000-0000-7000-8000-0000000000a2', name: 'خرید سیمان', description: null, reference: null, lines: [], recurrence: null, nextOn: null, due: false, active: true, lastVoucherId: null }] }]],
  ['GET', /^\/finance\/templates\/0190a000-0000-7000-8000-0000000000a1$/, () => [200, { ...{ id: '0190a000-0000-7000-8000-0000000000a1', name: 'اجاره‌ی دفتر', description: 'اجاره‌ی ماهانه‌ی دفتر مرکزی', reference: null, lines: [{ account: '511101', details: [null, null, null, null], debit: '90000000', credit: '0', description: 'اجاره' }, { account: '111001', details: [null, null, null, null], debit: '0', credit: '90000000', description: null }], recurrence: { everyMonths: 1, day: 1 }, nextOn: '2026-11-22', due: true, active: true, lastVoucherId: null }, entity: 'le1' }]],
  ['POST', /^\/finance\/entities\/le1\/templates$/, () => [201, { id: '0190a000-0000-7000-8000-0000000000a3' }]],
  /* GL-07: two checked vouchers wait; posting them leaves one (the poster's own) with its reason */
  ['GET', /^\/finance\/entities\/le1\/vouchers\?state=checked&to=/, () => [200, { can: { write: true, post: true }, names, items: [{ id: 'v2', number: null, draftNo: 2, date: '2026-04-10', description: 'فاکتور میلگرد', reference: 'INV-118', state: 'checked', kind: 'manual', total: '1200000000', author: U2, reversed: false }, { id: 'v5', number: null, draftNo: 5, date: '2026-04-12', description: 'خرید مصالح', reference: null, state: 'checked', kind: 'manual', total: '300000', author: U1, reversed: false }] }]],
  ['POST', /^\/finance\/entities\/le1\/vouchers\/post-batch$/, () => [200, { posted: [{ id: 'v2', number: 7 }], skipped: [{ id: 'v5', draftNo: 5, reason: 'permission-denied' }] }]],
  ['GET', /^\/finance\/entities\/le1\/vouchers/, () => [200, { can: { write: true, post: true }, names, items: [{ id: 'v1', number: 1, draftNo: 1, date: '2026-04-05', description: 'افزایش سرمایه', reference: null, state: 'posted', kind: 'manual', total: '5000000000', author: U2, reversed: false }, { id: 'v2', number: null, draftNo: 2, date: '2026-04-10', description: 'فاکتور میلگرد', reference: 'INV-118', state: 'checked', kind: 'manual', total: '1200000000', author: U2, reversed: false }] }]],
  ['GET', /^\/finance\/vouchers\/v2$/, () => [200, { id: 'v2', entity: { id: 'le1', name: 'پارس سازه' }, book: FBOOK, number: null, draftNo: 2, date: '2026-04-10', description: 'فاکتور میلگرد', reference: 'INV-118', state: 'checked', kind: 'manual', reversesId: null, reversedById: null, author: U2, checkedBy: U2, postedBy: null, postedAt: null, periodOpen: true, version: 3, unknownDetails: [],
    lines: [{ account: '511101', accountName: 'دستمزد مستقیم', details: [null, 'P-A', null, null], debit: '1200000000', credit: '0', description: 'میلگرد فونداسیون' }, { account: '211001', accountName: 'حساب‌های پرداختنی تجاری', details: ['S-001', 'P-A', null, null], debit: '0', credit: '1200000000', followNo: 'INV-118', followDate: '2026-04-10' }],
    check: { balanced: true, difference: '0', lines: [] }, history: [{ at: '2026-04-10T08:00:00Z', by: U2, step: 'draft', note: null }, { at: '2026-04-10T09:00:00Z', by: U2, step: 'check', note: null }], can: { edit: false, steps: ['uncheck', 'post'], selfPosting: false, attach: true, detach: true }, names, source: { module: 'finance', type: 'invoice' },
    files: [{ id: '0190a000-0000-7000-8000-0000000000f1', name: 'فاکتور-۱۱۸.pdf', mime: 'application/pdf', kind: 'pdf', size: 48213 }] }]],
  /* GL-12: a posted voucher keeps its evidence */
  ['GET', /^\/finance\/vouchers\/v1$/, () => [200, { id: 'v1', entity: { id: 'le1', name: 'پارس سازه' }, book: FBOOK, number: 1, draftNo: 1, date: '2026-04-05', description: 'افزایش سرمایه', reference: null, state: 'posted', kind: 'manual', reversesId: null, reversedById: null, author: U2, checkedBy: U2, postedBy: U1, postedAt: '2026-04-05T10:00:00Z', periodOpen: true, version: 4, unknownDetails: [],
    lines: [{ account: '111001', accountName: 'موجودی نزد بانک‌ها - ریالی', details: [null, null, null, null], debit: '5000000000', credit: '0', description: 'واریز سهامداران' }, { account: '311001', accountName: 'سرمایه', details: [null, null, null, null], debit: '0', credit: '5000000000' }],
    check: { balanced: true, difference: '0', lines: [] }, history: [], can: { edit: false, steps: ['reverse'], selfPosting: false, attach: true, detach: false }, names,
    files: [{ id: '0190a000-0000-7000-8000-0000000000f2', name: 'صورتجلسه.pdf', mime: 'application/pdf', kind: 'pdf', size: 20480 }] }]],
  ['GET', /^\/finance\/entities\/le[12]\/descriptions$/, () => [200, { voucher: ['خرید مصالح', 'افزایش سرمایه'], line: ['میلگرد فونداسیون', 'سیمان تیپ ۲'] }]],
  ['POST', /^\/documents\/uploads$/, () => [201, { id: '0190a000-0000-7000-8000-0000000000f9', name: 'رسید.pdf', mime: 'application/pdf', kind: 'pdf', size: 1024, warning: null }]],
  ['GET', /^\/finance\/entities\/le1\/trial/, () => [200, { rows: [
    { code: '11', name: 'دارایی‌های جاری', level: 1, openingDebit: '2000000000', openingCredit: '0', debit: '5000000000', credit: '0', closingDebit: '7000000000', closingCredit: '0' },
    { code: '1110', name: 'موجودی نقد و بانک', level: 2, openingDebit: '2000000000', openingCredit: '0', debit: '5000000000', credit: '0', closingDebit: '7000000000', closingCredit: '0' },
    { code: '111001', name: 'موجودی نزد بانک‌ها - ریالی', level: 3, openingDebit: '2000000000', openingCredit: '0', debit: '5000000000', credit: '0', closingDebit: '7000000000', closingCredit: '0' },
    { code: '31', name: 'حقوق مالکانه', level: 1, openingDebit: '0', openingCredit: '2000000000', debit: '0', credit: '5000000000', closingDebit: '0', closingCredit: '7000000000' },
    { code: '3110', name: 'سرمایه', level: 2, openingDebit: '0', openingCredit: '2000000000', debit: '0', credit: '5000000000', closingDebit: '0', closingCredit: '7000000000' },
    { code: '311001', name: 'سرمایه', level: 3, openingDebit: '0', openingCredit: '2000000000', debit: '0', credit: '5000000000', closingDebit: '0', closingCredit: '7000000000' }] }]],
  ['GET', /^\/quality\/(projects|units)\/[^/]+\/records$/, () => [200, { checklists: [{ id: 'c1', number: 'A-CL-0001', title: 'کنترل پیش از بتن‌ریزی', templateVersion: 1, state: 'submitted', result: 'fail', score: 66.7, createdBy: U2, createdAt: '2026-11-27T08:00:00Z', workLabel: 'فونداسیون F1' }],
    receiving: [{ id: 'm1', number: 'A-MIR-0001', supplier: 'فولاد البرز', material: 'میلگرد A3 قطر ۱۶', poRef: 'PO-118', quantity: 12, unit: 't', certificateRequired: true, certificateRef: 'MTC-4471', result: 'rejected', ncrId: 'n1', createdAt: '2026-11-26T08:00:00Z' }, { id: 'm2', number: 'A-MIR-0002', supplier: 'سیمان تهران', material: 'سیمان تیپ ۲', poRef: null, quantity: 40, unit: 't', certificateRequired: true, certificateRef: null, result: null, ncrId: null, createdAt: '2026-11-27T08:00:00Z' }],
    templates: [{ id: 't1', name: 'کنترل پیش از بتن‌ریزی', version: 2 }], suppliers: [{ supplier: 'فولاد البرز', lots: 1, accepted: 0, rejected: 1, ncrs: 1, acceptance: 0 }], copq: { IRR: 450000000 }, can: { request: true, manage: true }, names }]],
  ['GET', /^\/quality\/(projects|units)\/[^/]+\/audits$/, () => [200, { items: [{ id: 'a1', number: 'A-QA-0001', title: 'ممیزی کنترل کیفیت کارگاه', standard: 'ISO 9001:2015', plannedOn: '2026-12-05', auditor: U1, auditorName: null, auditee: U2, auditeeName: null, state: 'reported', findings: { major: 0, minor: 1, other: 1 } }], can: { manage: true }, names }]],
  ['GET', /^\/quality\/checklists\/[^/]+$/, () => [200, { id: 'c1', number: null, title: 'کنترل پیش از بتن‌ریزی', templateId: 't1', templateVersion: 1, workItemId: null, workLabel: 'فونداسیون F1', location: 'محور A تا C', state: 'draft', result: null, score: null, version: 1, projectId: P1, unitId: null, createdBy: U1, submittedBy: null, submittedAt: null, voidReason: null, names, can: { edit: true, void: false },
    answers: { a: { value: 'fail' } }, sections: [{ title: 'قالب‌بندی', items: [{ id: 'a', text: 'قالب تمیز و روغن‌کاری شده', type: 'pass-fail', required: true, failNote: true }, { id: 'b', text: 'قطعات مدفون نصب شده‌اند؟', type: 'yes-no', required: true, failOn: 'no' }, { id: 'c', text: 'کدام قطعات کم است', type: 'text', required: true, showIf: { itemId: 'b', equals: 'no' } }] }, { title: 'آرماتور', items: [{ id: 'd', text: 'پوشش بتن', type: 'number', required: true, min: 45, max: 60, unit: 'mm', failPhoto: true }] }] }]],
  ['GET', /^\/quality\/(projects|units)\/[^/]+\/acceptance/, () => [200, qxGrid()]],
  ['POST', /^\/quality\/(projects|units)\/[^/]+\/inspections$/, (_u, raw) => { qxLastPost = JSON.parse(raw || '{}'); for (const x of qxLastPost.locationIds ?? []) qxAsked.add(`${qxLastPost.componentId ?? '-'}|${x}`); return [201, { id: 'ir-new', number: 'A-IR-0099' }]; }],
  ['GET', /^\/__mock\/q-last-post$/, () => [200, qxLastPost ?? {}]],
  ['POST', /^\/quality\/(projects|units)\/[^/]+\/ncrs$/, (_u, raw) => { qxLastNcr = JSON.parse(raw || '{}'); for (const x of qxLastNcr.locationIds ?? []) qxHeld.add(`${qxLastNcr.componentId ?? '-'}|${x}`); return [201, { id: 'n-new' }]; }],
  ['GET', /^\/__mock\/q-last-ncr$/, () => [200, qxLastNcr ?? {}]],
  ['POST', /^\/__e2e\/q-reset$/, () => { qxLastPost = null; qxLastNcr = null; qxAsked.clear(); qxHeld.clear(); return [204, null]; }],
  ['GET', /^\/quality\/(projects|units)\/[^/]+\/plan/, () => [200, { points: [
    { id: 'q1', seq: 1, type: 'R', title: 'گواهی مصالح و آزمایش بتن', active: true, reference: 'مشخصات فنی بند ۳-۲', criteria: null, responsible: 'QC پیمانکار', record: null, workKey: 'l:F1', status: 'passed' },
    { id: 'q2', seq: 2, type: 'H', title: 'آرماتوربندی پیش از بتن‌ریزی', active: true, reference: 'نقشه S-201', criteria: 'پوشش بتن ۵۰ میلی‌متر', responsible: 'کارفرما', record: null, workKey: 'l:F1', status: 'failed' },
    { id: 'q3', seq: 3, type: 'W', title: 'بتن‌ریزی', active: true, reference: null, criteria: 'اسلامپ ۸ تا ۱۲', responsible: 'کارفرما', record: null, workKey: 'l:F1', status: 'pending' }], inspections: [], can: { request: true, manage: true } }]],
  ['GET', /^\/quality\/(projects|units)\/[^/]+$/, () => [200, QREG]],
  ['GET', /^\/quality\/ncrs\/[^/]+$/, () => [200, NCR1]],
  /* printed documents (AUD-002): the letterhead, and a company-wide leave request whose route skipped the project manager
     (no project) and whose HR stage went to the fallback (no HR officer), so the print shows only the stages taken */
  ['GET', /^\/company-core\/letterhead$/, () => [200, { company: { name: 'PAX Demo', legalName: 'شرکت نمونه سازه (سهامی خاص)' }, entities: [{ id: 'le1', name: 'شرکت نمونه سازه (سهامی خاص)', nameLatin: 'Nemouneh Sazeh Co. (sample)', registrationNo: 'DEMO-12345', country: 'IR' }] }]],
  ['GET', /^\/company-core\/legal-entities$/, () => [200, { items: [{ id: 'le1', name: 'شرکت نمونه سازه (سهامی خاص)', nameLatin: 'Nemouneh Sazeh Co. (sample)', registrationNo: 'DEMO-12345', country: 'IR', currency: 'IRR', status: 'active' }] }]],
  ['GET', /^\/forms\/catalogue$/, () => [200, { items: [LEAVE_FORM, PR_FORM] }]],
  ['GET', /^\/forms\/submissions\/s-long$/, () => [200, LONG_PR]],
  ['GET', /^\/forms\/submissions\/s-leave$/, () => [200, LEAVE]],
  /* shapes the real API returns, so the auditor's crawl reports only real problems */
  ['GET', /^\/company-core\/management-profiles$/, () => [200, { settings: [], modules: ['hse-quality', 'quality', 'finance', 'site', 'project-controls', 'forms'], can: { manage: true } }]],
  ['GET', /^\/finance\/entities\/le1\/years$/, () => [200, { items: [{ id: 'y1', year: 1405, startsOn: '2026-03-21', endsOn: '2027-03-20', state: 'open', lastNumber: 1, periods: [{ id: 'pp1', no: 1, from: '2026-03-21', to: '2026-04-20', state: 'open' }] }, { id: 'y0', year: 1404, startsOn: '2025-03-21', endsOn: '2026-03-20', state: 'closed', lastNumber: 40, periods: [{ id: 'pp0', no: 12, from: '2026-02-20', to: '2026-03-20', state: 'closed' }] }], can: { period: true } }]],
  /* ADR-077: the draft of the Iranian performance declaration */
  ['GET', /^\/finance\/entities\/le1\/tax-returns\/y[01]$/, (u) => { const L = (key, label, kind, values, o = {}) => ({ key, label, kind, unit: 'amount', total: kind === 'formula', values, computed: values, accounts: [], adjusted: false, prefixes: kind === 'sum' ? ['4110'] : null, mapped: false, ...o });
    return [200, { form: 'ir-110-1404', year: 1405, state: u.endsWith('y0') ? 'final' : 'draft', version: 3, book: { currency: 'IRR', decimals: 0 }, booksResult: '1500000',
      banks: [{ code: 'B01', name: 'Main account', bank: 'Bank Melli', iban: 'IR000000000000000000000001', opening: '10000000', debit: '6500000', credit: '5000000', closing: '11500000' }],
      t10: [{ project: 'PRJ-A', name: 'Project A', income: '4000000', advances: '1000000' }],
      warnings: [{ code: 'uncovered', detail: 't14:699999' }],
      adjustments: [{ key: 't14.tax.movement', value: '375000', reason: 'Tax at 25% per our expert', by: 'u2', at: '2027-04-02 10:00:00.000' }],
      tables: [{ key: 't14', title: 'جدول ۱۴ - صورت سود و زیان', measures: ['movement'], uncovered: [{ account: '699999', name: null }], lines: [
        L('revenue', 'درآمدهای عملیاتی', 'sum', { movement: '4000000' }, { accounts: ['411001'] }), L('sga', 'هزینه‌های فروش، اداری و عمومی', 'heading', {}),
        L('wages', 'هزینه حقوق، دستمزد و مزایا', 'sum', { movement: '2500000' }, { accounts: ['611101'], prefixes: ['6110', '6111'] }),
        L('tax', 'هزینه مالیات', 'manual', { movement: '375000' }, { adjusted: true, computed: { movement: '0' } }), L('after-tax', 'سود (زیان) بعد از کسر مالیات', 'formula', { movement: '1125000' }) ] },
        { key: 'b', title: 'بخش ب - محاسبه مالیات (پیش‌نویس)', measures: ['movement'], uncovered: [], lines: [
          L('pre-tax', 'سود/ (زیان) ویژه', 'ref', { movement: '1500000' }), L('taxable', 'درآمد مشمول مالیات', 'formula', { movement: '1500000' }),
          L('rate', 'نرخ مالیات', 'manual', { movement: '25' }, { unit: 'percent', prefixes: null }), L('tax', 'مالیات', 'percent', { movement: '375000' }) ] }],
      can: { write: !u.endsWith('y0'), finalize: !u.endsWith('y0'), reopen: u.endsWith('y0'), mapping: !u.endsWith('y0') } }]; }],
  /* ADR-076: budgets */
  ['GET', /^\/finance\/entities\/le1\/budgets$/, () => [200, { years: [{ id: 'y1', year: 1405, state: 'open' }], can: { write: true, approve: true }, me: 'u1', items: [
    { id: 'b2', name: 'Operating', versionNo: 2, state: 'draft', reason: 'Second machine bought', author: 'u2', version: 4, year: 1405, yearId: 'y1' },
    { id: 'b1', name: 'Operating', versionNo: 1, state: 'approved', reason: null, author: 'u2', version: 6, year: 1405, yearId: 'y1' } ] }]],
  ['GET', /^\/finance\/budgets\/b[12]$/, (u) => [200, { id: u.endsWith('b2') ? 'b2' : 'b1', name: 'Operating', versionNo: u.endsWith('b2') ? 2 : 1, state: u.endsWith('b2') ? 'draft' : 'approved', version: u.endsWith('b2') ? 4 : 6, author: 'u2', decimals: 0, lines: [
    { account: '611303', name: 'Depreciation of machines', project: 'PRJ-A', amounts: Array(12).fill('200000'), annual: '2400000' }, { account: '411001', name: 'Sales', project: null, amounts: Array(12).fill('2000000'), annual: '24000000' } ] }]],
  ['GET', /^\/finance\/budgets\/b[12]\/compare\?/, () => [200, { rows: [
    { account: '611303', name: 'Depreciation of machines', project: 'PRJ-A', side: 'expense', annual: '2400000', budget: '600000', actual: '200000', difference: '-400000', used: 33.3, unfavourable: false },
    { account: '411001', name: 'Sales', project: null, side: 'income', annual: '24000000', budget: '6000000', actual: '5000000', difference: '-1000000', used: 83.3, unfavourable: true } ],
    outside: [{ account: '621101', name: 'Exchange gains and losses', project: null, actual: '-2000000' }] }]],
  /* ADR-075: profit and loss per project */
  ['GET', /^\/finance\/entities\/le1\/project-pnl\?/, () => [200, { from: '2026-03-21', to: '2027-03-20', book: { currency: 'IRR', decimals: 0 }, total: { income: '5800000', expense: '4800000', result: '1000000' }, rows: [
    { project: 'PRJ-A', name: 'Project A', income: '5000000', expense: '3300000', result: '1700000', margin: 34, accounts: [{ account: '411001', name: 'Sales', income: '5000000', expense: '0' }, { account: '511101', name: 'Site wages', income: '0', expense: '2800000' }, { account: '511103', name: 'Subcontractors', income: '0', expense: '500000' }] },
    { project: 'PRJ-B', name: 'Project B', income: '0', expense: '1200000', result: '-1200000', margin: null, accounts: [{ account: '511101', name: 'Site wages', income: '0', expense: '1200000' }] },
    { project: null, name: null, income: '800000', expense: '300000', result: '500000', margin: 62.5, accounts: [{ account: '411001', name: 'Sales', income: '800000', expense: '0' }, { account: '611101', name: 'Travel', income: '0', expense: '300000' }] } ] }]],
  /* ADR-073: fixed assets */
  ['GET', /^\/finance\/entities\/le1\/assets$/, () => [200, withLife({ book: { standard: 'ir', decimals: 0 }, defaults: { gain: '621102', loss: '621102' }, can: { write: true },
    /* F-10a: two classes (vehicles; land, not depreciated); an opening laptop held by Reza, moved once; land */
    classes: [{ id: '00000000-0000-7000-8000-0000000000c1', code: 'VEH', name: 'Vehicles', assetAccount: '121005', accumulatedAccount: '121104', expenseAccount: '611304', depreciable: true, method: 'straight', lifeMonths: 72, rate: null, tagPrefix: 'VEH', nextTag: 'VEH-0003', active: true, version: 1 },
      { id: '00000000-0000-7000-8000-0000000000c2', code: 'LAND', name: 'Land', assetAccount: '121001', accumulatedAccount: null, expenseAccount: null, depreciable: false, method: null, lifeMonths: null, rate: null, tagPrefix: 'LD', nextTag: 'LD-0002', active: true, version: 1 }],
    items: [
    { id: 'fa3', idle: true, code: 'IT-9', name: 'Laptop', category: 'Computers', assetAccount: '121006', accumulatedAccount: '121105', expenseAccount: '611305', details: ['CC-HQ'], cost: '600000', residual: '0', method: 'straight', lifeMonths: 36, rate: null, inService: '2025-03-21', startRule: 'same', version: 2, state: 'active', disposedOn: null, disposalVoucherId: null, accumulated: '200000', bookValue: '400000', periods: 0, lastPeriod: null, lines: [],
      classId: null, tag: 'IT-0009', depreciable: true, custodian: 'Reza A.', location: 'Head office', openingAccumulated: '200000', openingMonths: 12, depreciateFrom: '2026-03-21', moves: [{ date: '2026-06-01', fromCustodian: 'Sara K.', toCustodian: 'Reza A.', fromLocation: 'Head office', toLocation: 'Head office', fromDetails: ['CC-HQ'], toDetails: ['CC-HQ'], note: null }] },
    { id: 'fa4', code: 'L-1', name: 'Site plot', category: 'Land', assetAccount: '121001', accumulatedAccount: '', expenseAccount: '', details: [], cost: '9000000', residual: '0', method: 'none', lifeMonths: null, rate: null, inService: '2020-01-01', startRule: 'same', version: 1, state: 'active', disposedOn: null, disposalVoucherId: null, accumulated: '0', bookValue: '9000000', periods: 0, lastPeriod: null, lines: [],
      classId: '00000000-0000-7000-8000-0000000000c2', tag: 'LD-0001', depreciable: false, custodian: null, location: 'Tabriz', openingAccumulated: '0', openingMonths: 0, depreciateFrom: null, moves: [] },
    { id: 'fa1', costNow: '1500000', improvements: 1, code: 'M-01', name: 'Welding machine', category: null, assetAccount: '121004', accumulatedAccount: '121103', expenseAccount: '611303', details: ['PRJ-A'], cost: '1200000', residual: '0', method: 'straight', lifeMonths: 12, rate: null, inService: '2027-03-25', startRule: 'same', version: 3, state: 'active', disposedOn: null, disposalVoucherId: null, accumulated: '300000', bookValue: '1200000', periods: 3, lastPeriod: '2027-06-21', lines: [{ periodEnd: '2027-04-20', amount: '100000', voucherId: 'v2' }], classId: null, tag: null, depreciable: true, custodian: 'Reza A.', location: 'Site 4', openingAccumulated: '0', openingMonths: 0, depreciateFrom: null, moves: [] },
    { id: 'fa2', code: 'V-07', name: 'Pickup truck', category: null, assetAccount: '121005', accumulatedAccount: '121104', expenseAccount: '611304', details: [], cost: '800000', residual: '80000', method: 'declining', lifeMonths: null, rate: '25', inService: '2025-01-10', startRule: 'next', version: 9, state: 'disposed', disposedOn: '2027-02-01', disposalVoucherId: 'v2', accumulated: '520000', bookValue: '280000', periods: 24, lastPeriod: '2027-01-20', lines: [], classId: null, tag: null, depreciable: true, custodian: null, location: null, openingAccumulated: '0', openingMonths: 0, depreciateFrom: null, moves: [] },
    { id: 'fa6', code: 'GN-1', name: 'Generator', category: null, assetAccount: '121004', accumulatedAccount: '121103', expenseAccount: '611303', details: [], cost: '400000', residual: '0', method: 'straight', lifeMonths: 40, rate: null, inService: '2026-03-21', startRule: 'same', version: 6, state: 'disposed', exitReason: 'theft', disposedOn: '2027-05-01', disposalVoucherId: 'v2', accumulated: '130000', bookValue: '270000', periods: 13, lastPeriod: '2027-04-20', lines: [], classId: null, tag: null, depreciable: true, custodian: null, location: null, openingAccumulated: '0', openingMonths: 0, depreciateFrom: null, moves: [] },
    { id: 'fa5', code: 'CR-2', name: 'Stone crusher', category: null, assetAccount: '121004', accumulatedAccount: '121103', expenseAccount: '611303', details: [], cost: '2000000', residual: '0', method: 'units', unitsTotal: '10000', lifeMonths: null, rate: null, inService: '2027-03-21', startRule: 'same', version: 4, state: 'active', disposedOn: null, disposalVoucherId: null, accumulated: '120000', bookValue: '1880000', periods: 1, lastPeriod: '2027-04-20', lines: [], classId: null, tag: null, depreciable: true, custodian: null, location: 'Quarry', openingAccumulated: '0', openingMonths: 0, depreciateFrom: null, moves: [] } ] })]],
  ['GET', /^\/finance\/assets\/(\w+)\/card$/, (u) => { const id = u.split('/')[3]; return [200, CARDS[id] ?? { id, depreciable: id !== 'fa4', state: id === 'fa2' ? 'disposed' : 'active', exitReason: id === 'fa2' ? 'sale' : null, exitNote: null, received: null, standard: 'ir', can: { write: id !== 'fa2' },
    now: { cost: '600000', method: 'straight', lifeLeft: '24', rate: null, unitsLeft: null, idle: id === 'fa3' }, stop: 'end', stopAt: null, events: id === 'fa3' ? [{ id: 'e9', kind: 'idle', date: '2026-02-01', effectiveFrom: '2026-02-01', amount: null, creditAccount: null, lifeAdd: null, voucherId: null, method: null, lifeMonths: null, rate: null, units: null, idleTo: null, note: 'expert report 81' }] : [], units: [], unbookedPeriods: [], periods: [] }]; }],
  ['GET', /^\/finance\/entities\/le1\/assets\/rollforward/, () => [200, { from: '2027-03-21', to: '2027-07-22',
    rows: [{ cls: 'MAC · Machinery', costOpen: '0', additions: '3500000', costOut: '0', costClose: '3500000', accOpen: '0', charge: '420000', accOut: '0', accClose: '420000', netOpen: '0', netClose: '3080000' },
      { cls: 'VEH · Vehicles', costOpen: '800000', additions: '0', costOut: '800000', costClose: '0', accOpen: '480000', charge: '40000', accOut: '520000', accClose: '0', netOpen: '320000', netClose: '0' }],
    total: { cls: '', costOpen: '800000', additions: '3500000', costOut: '800000', costClose: '3500000', accOpen: '480000', charge: '460000', accOut: '520000', accClose: '420000', netOpen: '320000', netClose: '3080000' } }]],
  /* ADR-072: exchange rates and revaluation */
  ['GET', /^\/finance\/entities\/le1\/fx$/, () => [200, { book: { currency: 'IRR', standard: 'ir', decimals: 0 }, defaults: { gain: '621101', loss: '621101' }, currencies: ['EUR', 'USD'], can: { rates: true, run: true },
    items: [{ id: 'r1', currency: 'USD', date: '2027-04-30', rate: '120000', source: 'central bank' }], runs: [{ id: 'x1', date: '2027-03-31', rates: { USD: '100000@2027-03-31' }, lines: 3, voucherId: 'v2', state: 'posted', total: '500000' }] }]],
  ['GET', /^\/finance\/entities\/le1\/fx\/preview\?date=2027-04-29/, () => [200, { date: '2027-04-29', rates: {}, missing: ['USD'], pending: null, items: [{ account: '111002', details: [null, null, null, null], currency: 'USD', fx: '150', book: '15000000', rate: null, target: null, adjustment: null }] }]],
  ['GET', /^\/finance\/entities\/le1\/fx\/preview/, () => [200, { date: '2027-04-30', rates: { USD: { rate: '120000', date: '2027-04-30' } }, missing: [], pending: null,
    items: [{ account: '111002', details: [null, null, null, null], currency: 'USD', fx: '150', book: '15000000', rate: '120000', target: '18000000', adjustment: '3000000' }, { account: '211003', details: ['S-1', null, null, null], currency: 'USD', fx: '-50', book: '-5000000', rate: '120000', target: '-6000000', adjustment: '-1000000' }] }]],
  /* ADR-071: closing the year */
  ['GET', /^\/finance\/entities\/le1\/years\/y1\/closing$/, () => [200, { year: 1405, state: 'open', startsOn: '2026-03-21', endsOn: '2027-03-20', openPeriods: 1, waiting: 2, prepared: false, vouchers: [], plan: { result: '1500000', resultLines: 4, closingLines: 5, balanced: true }, can: { manage: true } }]],
  ['GET', /^\/finance\/entities\/le1\/years\/y0\/closing$/, () => [200, { year: 1404, state: 'closed', startsOn: '2025-03-21', endsOn: '2026-03-20', openPeriods: 0, waiting: 0, prepared: true, vouchers: [{ id: 'v2', kind: 'closing', part: 'result', state: 'posted', date: '2026-03-20', number: 39, total: '1' }], plan: { result: '0', resultLines: 0, closingLines: 0, balanced: true }, can: { manage: true } }]],
  ['GET', /^\/quality\/audits$/, () => [200, { items: [], can: { manage: true }, names }]],
  /* the library (ADR-054): one item offered, one adopted with a newer PAX version */
  ['GET', /^\/library\/catalog$/, () => [200, { categories: [{ key: 'checklist', module: 'quality', status: 'available', entitled: true }, { key: 'form', module: 'forms', status: 'available', entitled: true }, { key: 'procedure', module: 'workflow', status: 'available', entitled: true }, { key: 'report-template', module: 'reporting', status: 'planned', entitled: true }, { key: 'solution-pack', module: 'library', status: 'planned', entitled: true }],
    items: [
      { key: 'checklist.concrete-pour-readiness', category: 'checklist', module: 'quality', title: { en: 'Concrete pour readiness', fr: 'Autorisation de bétonnage', fa: 'آمادگی بتن‌ریزی' }, summary: { en: 'Checks before a pour.', fr: 'Avant bétonnage.', fa: 'بررسی پیش از بتن‌ریزی.' }, tags: ['concrete'], industries: ['construction'], countries: ['INTL'], versionNo: 1, changeNote: null, validity: 'draft', validityBy: 'base', validityJurisdiction: null, references: [], jurisdictions: ['INTL'], adopted: null },
      { key: 'checklist.weld-visual-inspection', category: 'checklist', module: 'quality', title: { en: 'Visual inspection of welds', fr: 'Contrôle visuel des soudures', fa: 'بازرسی چشمی جوش' }, summary: null, tags: ['welding'], industries: ['oil-gas'], countries: ['INTL'], versionNo: 2, changeNote: null, validity: 'specialist-confirmed', validityBy: 'international', validityJurisdiction: 'INTL', references: [{ standard: 'ISO 17637', edition: null, clause: null }], jurisdictions: ['INTL'], adopted: { versionNo: 1, state: 'update-available' } },
      { key: 'form.leave', category: 'form', module: 'forms', title: { en: 'Leave request', fr: 'Demande de congé', fa: 'درخواست مرخصی' }, summary: { en: 'Internal form of the company.', fr: 'Formulaire interne.', fa: 'فرم داخلی شرکت.' }, tags: ['internal', 'hr'], industries: [], countries: ['INTL'], versionNo: 1, changeNote: null, validity: 'draft', validityBy: 'base', validityJurisdiction: null, references: [], jurisdictions: ['INTL'], adopted: { versionNo: 1, state: 'current' } },
    ], can: { manage: true } }]],
  ['GET', /^\/library\/items\/form\.leave(\?|$)/, () => [200, { item: { key: 'form.leave', title: { en: 'Leave request', fr: 'Demande de congé', fa: 'درخواست مرخصی' }, summary: null, category: 'form' }, version: { versionNo: 1, changeNote: null, payload: { templateKey: 'leave', definition: LEAVE_FORM.definition } }, reviews: [], validity: 'draft' }]],
  ['GET', /^\/library\/items\/[^/]+$/, () => [200, { item: { key: 'checklist.concrete-pour-readiness', title: { en: 'Concrete pour readiness', fr: 'Autorisation de bétonnage', fa: 'آمادگی بتن‌ریزی' }, summary: null, category: 'checklist' }, version: { versionNo: 1, changeNote: null, payload: { sections: [{ title: 'Formwork', items: [{ id: 'a', text: 'Formwork clean', type: 'pass-fail' }] }] } }, reviews: [], validity: 'draft' }]],
  ['GET', /^\/library\/mine$/, () => [200, { items: [{ key: 'checklist.weld-visual-inspection', category: 'checklist', module: 'quality', title: { en: 'Visual inspection of welds', fr: 'Contrôle visuel des soudures', fa: 'بازرسی چشمی جوش' }, origin: 'pax', originVersionNo: 1, versionNo: 1, customized: true, engineKey: 't1', update: { state: 'update-available-customized', latest: 2 } },
    { key: 'procedure.hse-quality.incident.essentials', category: 'procedure', module: 'workflow', title: { en: 'Incident management (essentials)', fr: 'Gestion des incidents (essentiel)', fa: 'مدیریت حادثه (پایه)' }, origin: 'pax', originVersionNo: 1, versionNo: 1, customized: false, engineKey: 'hse-quality.incident.essentials', update: { state: 'update-available', latest: 2 } },
    { key: 'checklist.scaffold-inspection', category: 'checklist', module: 'quality', title: { en: 'Scaffold inspection before use', fr: 'Inspection d’échafaudage', fa: 'بازرسی داربست' }, origin: 'pax', originVersionNo: 2, versionNo: 2, customized: false, engineKey: 't2', update: { state: 'current', latest: null }, recall: { reason: 'Toe-board check missing', at: '2026-12-04 04:00:00' },
      /* AUD-001 acceptance: 25 records across two recalled versions, grouped, each with its reason, a short preview */
      recalls: RECALLS.map((g) => ({ ...g, total: g.all.length, items: g.all.slice(0, 5), offset: 0, all: undefined })) }] }]],
  ['GET', /^\/library\/mine\/checklist\.scaffold-inspection\/recalls/, (u) => { const q = new URL(u, 'http://x').searchParams; const off = Number(q.get('offset') ?? 0); const lim = Number(q.get('limit') ?? 50);
    return [200, { key: 'checklist.scaffold-inspection', groups: RECALLS.filter((g) => !q.get('version') || g.versionNo === Number(q.get('version'))).map((g) => ({ ...g, total: g.all.length, items: g.all.slice(off, off + lim), offset: off, all: undefined })) }]; }],
  ['POST', /^\/library\/items\/[^/]+\/adopt$/, () => [201, { key: 'checklist.concrete-pour-readiness', engineKey: 't1', created: true }]],
  ['GET', /^\/library\/mine\/procedure\.[^/]+\/preview/, () => [200, { key: 'procedure.hse-quality.incident.essentials', from: 1, to: 2, customized: false, diff: { added: [{ id: 'legal', label: { en: 'Legal review', fr: 'Revue juridique', fa: 'بازبینی حقوقی' } }], removed: [], changed: [] }, missingRoles: ['legal-counsel'], can: { take: false } }]],
  ['GET', /^\/library\/mine\/[^/]+\/preview/, () => [200, { key: 'checklist.weld-visual-inspection', from: 1, to: 2, customized: false, diff: { added: [{ id: 'wd-porosity', label: 'Surface porosity within the acceptance level' }], removed: [], changed: [{ id: 'wd-undercut', label: 'Undercut within the acceptance level' }] }, missingRoles: [], can: { take: true } }]],
  ['POST', /^\/library\/mine\/[^/]+\/update$/, () => [200, { versionNo: 2 }]],
  ['GET', /^\/quality\/templates$/, () => [200, { items: [{ id: 't1', name: 'کنترل پیش از بتن‌ریزی', description: 'نمونه‌ی ساختگی', tags: ['بتن'], status: 'active', version: 2, updatedAt: '2026-11-20T08:00:00Z' }], can: { manage: true } }]],
  ['GET', /^\/finance\/entities\/le1\/statements/, () => [200, { book: FBOOK, at: '2026-11-27', yearStart: '2026-03-21', assets: '1500000000', liabilitiesAndEquity: '1500000000', income: '800000000', expense: '650000000', result: '150000000', priorResult: '0', balanced: true, classes: [{ class: '1', name: 'دارایی‌ها', balance: '1500000000' }, { class: '2', name: 'بدهی‌ها', balance: '-900000000' }] }]],
  ['POST', /^\/finance\/entities\/le1\/vouchers$/, () => [200, { id: 'v2' }]],
  ['GET', /^\/site\/projects\/[^/]+$/, () => [200, { project: { id: P1, code: 'A', name: 'برج مسکونی الف' }, units: [], items: [], materials: [], remaining: {}, mine: { report: [], approve: [] }, can: { manage: true, view: true, create: true }, schedule: false, lock: null, names }]],
  ['GET', /^\/quality\/audits\/[^/]+$/, () => [200, { id: 'a1', number: 'A-QA-0001', title: 'ممیزی کنترل کیفیت کارگاه', standard: 'ISO 9001:2015', plannedOn: '2026-12-05', auditor: U1, auditorName: null, auditee: U2, auditeeName: null, state: 'in-progress',
    scope: 'بازرسی و آزمون آرماتوربندی', criteria: 'ISO 9001:2015 بند 8.6', area: 'کارگاه', summary: null, conclusion: null, version: 3, projectId: P1, unitId: null, place: { code: 'A', name: 'برج مسکونی الف' },
    findings: [{ id: 'f1', seq: 1, grade: 'minor', clause: '8.6', statement: 'برگه‌ی بازرسی دو آرماتور امضا نشده بود', evidence: 'برگه‌ی IR-014', needsAction: true, actions: [], openActions: 0 }],
    history: [{ at: '2026-11-27T08:00:00Z', by: U1, step: 'start', note: null }], can: { manage: true, steps: ['report', 'cancel'], findings: true }, blockers: { missingActions: 1, openActions: 0 }, names }]],
  ['GET', /^\/hse\/lessons\/pending$/, () => [200, { items: [{ id: 'l1', reference: 'SA-0001', kind: 'alert', urgency: 'important', title: 'نشت فلنج هنگام تعویض پیچ زیر فشار', ackDue: '2026-11-30', publishedAt: '2026-11-28T08:00:00Z' }] }]],
  ['GET', /^\/hse\/lessons\/l1$/, () => [200, LESSON]],
  ['GET', /^\/hse\/lessons\/l2$/, () => [200, { ...LESSON, id: 'l2', reference: null, kind: 'lesson', urgency: 'routine', state: 'review', publishedAt: null, publishedBy: null, ackDue: null, ack: null, recipients: [], hints: ['phone'], mine: { sent: false, acknowledgedAt: null, note: null }, can: { edit: true, steps: ['publish', 'return'], selfApproval: false, acknowledge: false, remind: false } }]],
  ['GET', /^\/hse\/lessons/, () => [200, { can: { create: true }, names, items: [{ ...LESSON, mine: { sent: true, acknowledgedAt: null } }, { ...LESSON, id: 'l2', reference: null, kind: 'lesson', urgency: 'routine', state: 'review', title: 'برگه‌ی مجوز کار گرم پیش از شروع امضا شود', learnings: ['مجوز کار گرم پیش از شروع کار در محل امضا شود'], publishedAt: null, mine: { sent: false, acknowledgedAt: null } }] }]],
  ['GET', /^\/hse\/validation\/[^/]+\/[^/]+$/, () => [200, { item: VITEMS[0], status: 'validated', specialist: { en: 'A lawyer', fa: 'وکیل یا متخصص حقوق کار همان کشور', fr: 'Un avocat' }, can: { record: true }, names, reviews: [{ id: 'v1', version: '2026-11-28', reviewerName: 'Me Claire Martin', qualification: 'Avocate, droit de la sécurité sociale', organisation: 'Cabinet Martin', jurisdiction: 'FR', verdict: 'confirmed', remarks: null, reviewedOn: '2026-11-28', recordedBy: U1, recordedAt: '2026-11-28T09:00:00Z', current: true, files: [] }] }]],
  ['GET', /^\/hse\/validation$/, () => [200, { items: VITEMS, can: { record: true }, summary: Object.fromEntries(['regulatory', 'kpi', 'classification', 'procedure', 'scenario'].map((g) => [g, { total: VITEMS.filter((i) => i.group === g).length, validated: VITEMS.filter((i) => i.group === g && i.status === 'validated').length, remarks: VITEMS.filter((i) => i.group === g && i.status === 'validated-with-remarks').length, rejected: 0, outOfDate: 0 }])),
    specialists: { regulatory: { en: '', fa: 'وکیل یا متخصص حقوق کار همان کشور', fr: '' }, kpi: { en: '', fa: 'متخصص شاخص‌های عملکرد ایمنی (IOGP، ثبت OSHA)', fr: '' }, classification: { en: '', fa: 'متخصص ایمنی آشنا با OSHA 1904 و ISO 45001', fr: '' }, procedure: { en: '', fa: 'مدیر ایمنی شرکت، همراه ممیز ارشد ISO 45001', fr: '' }, scenario: { en: '', fa: 'مدیر ایمنی شرکت (پذیرش روی سرور آزمایشی)', fr: '' } } }]],
  ['GET', /^\/company-core\/calendars$/, () => [200, { company: { timeZone: 'Asia/Tehran', workDays: [6, 0, 1, 2, 3], hours: [{ start: '08:00', end: '12:00' }, { start: '13:00', end: '17:00' }], holidays: ['2026-12-21', '2027-02-10', '2027-03-20', '2027-03-21'], extraWorkdays: [], source: 'company' }, units: [{ unitId: 'u1', timeZone: 'Europe/Paris', workDays: [1, 2, 3, 4, 5], hours: [{ start: '08:30', end: '17:30' }], holidays: ['2026-12-25'], extraWorkdays: [] }], can: { manage: true } }]],
  /* ADR-085: the site page, reached from the quality home's places and work */
  ['GET', /^\/company-core\/operational-units\/u1$/, () => [200, { id: 'u1', code: 'FA1', name: 'کارخانه‌ی قطعات', type: 'factory', legalEntityId: 'le1', orgUnitId: null, parentId: null, lifecycleStage: 'operation', status: 'active', country: 'FR', timezone: 'Europe/Paris', address: null, description: null, version: 1, children: [], portfolios: [], projects: [], canManage: true }]],
  ['GET', /^\/company-core\/operational-units$/, () => [200, { items: [{ id: 'u1', code: 'FA1', name: 'کارخانه‌ی قطعات', type: 'factory', legalEntityId: 'le1', orgUnitId: null, parentId: null, lifecycleStage: 'operation', status: 'active', country: 'FR', timezone: 'Europe/Paris', address: null, description: null, version: 1 }], canCreate: true }]],
  ['GET', /^\/hse\/actions\/[^/]+$/, (u) => [200, ACTION(u.split('/').pop())]],
  ['GET', /^\/hse\/incidents\/[^/]+$/, (u) => [200, caseOf(HINC.find((x) => u.endsWith(`/${x.id}`)) ?? HINC[2])]],
  ['GET', /./, () => [200, { items: [] }]],
  ['POST', /./, () => [200, { ok: true }]], ['PUT', /./, () => [204, null]], ['DELETE', /./, () => [204, null]],
];
routes.unshift(
  /* a company without project controls: engineering offers no activity to link (module independence, ADR-089) */
  ['GET', /^\/engineering\/projects\/[^/]+\/activities$/, (u, raw) => (droppedModules.includes('project-controls') ? [200, { items: [], schedule: false }] : engineeringRoutes.find(([m, re]) => m === 'GET' && re.test(u))[2](u, raw))],
  ...scenarioRoutes, ...ncrRoutes, ...vendorRoutes, ...queryRoutes, ...compareRoutes, ...handoverRoutes, ...distributionRoutes, ...tagRoutes, ...engineeringRoutes, ...progressRoutes(modulesOn), ...inventoryRoutes(), ...procurementRoutes(), ...equipmentRoutes(), ...workFrontsRoutes(), ...irTaxRoutes(), ...payrollRoutes(), ...claimRoutes(), ...clientReportRoutes(), ...personnelRoutes(),
  ['POST', /^\/__e2e\/modules$/, (_u, raw) => { const b = JSON.parse(raw || '{}'); extraModules = b.add ?? []; droppedModules = b.drop ?? []; return [204, null]; }]);
http.createServer((req, res) => {
  let raw = ''; req.on('data', (c) => { raw += c; }); req.on('end', () => {
    const path = req.url.replace(/^\/v1/, '');
    const fm = req.method === 'GET' && path.match(/^\/engineering\/(?:review\/transmittals\/[^/]+\/)?revisions\/[^/]+\/files\/([^/?]+)/);
    if (fm && blobOf(fm[1])) { const b = blobOf(fm[1]); res.writeHead(200, { 'content-type': b.startsWith('%PDF') ? 'application/pdf' : 'image/svg+xml' }); res.end(b); return; }
    const cb = corBinary(req.method, path.split('?')[0]);
    if (cb) { res.writeHead(200, { 'content-type': 'application/pdf' }); res.end(cb); return; }
    const r = routes.find(([m, re]) => m === req.method && re.test(path));
    const [status, body] = r ? r[2](path, raw) : [204, null];
    res.writeHead(status, { 'content-type': 'application/json' });
    res.end(body === null ? '' : JSON.stringify(body));
  });
}).listen(Number(process.env.MOCK_PORT ?? 3998), '127.0.0.1');
