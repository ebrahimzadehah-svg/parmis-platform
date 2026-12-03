/* The ready-made forms (legacy fm.js FM_T, 20 forms; docs/modules/forms.md). Each is a definition (forms.ts) plus how it
   travels: who approves it (the legacy signature chain mapped to company roles), whether it goes to the client and what
   kind of answer comes back, and the code used in its number. Improvements over the legacy forms (ADR-040):
   computed day and hour counts, money fields that route the approval, a person field that can name a member (the
   replacement in a shift swap approves it himself), a schedule activity picked from the real schedule, checklists
   seeded with their usual rows, and a revision cycle when the client asks for changes. */
import type { DefinitionVersion } from './workflow';
import type { FieldDef, FieldOption, FormDefinition, Localized } from './forms';

export type FormGroup = 'internal' | 'client';
/* what comes back from the client (legacy emp): codes 1 to 4, an inspection result, an answer, an NCR decision, a receipt */
export type ClientKind = 'codes' | 'inspection' | 'answer' | 'ncr' | 'acknowledge';
export interface FormStage { key: string; resolver: string; label: Localized }
export interface FormTemplate {
  key: string; code: string; group: FormGroup; name: Localized;
  /* the module that will own the business record once it exists (WORKFLOW_ENGINE 5-1) */
  owner: string;
  /* project: always about a project; either: a project or the company (HR forms) */
  scope: 'project' | 'either';
  /* the fields that make the register title, in order (the first with a value wins, the person field shows the name) */
  titleFields: string[];
  /* false: final when submitted (minutes of meeting) */
  approval: boolean;
  stages: FormStage[];
  client: { kind: ClientKind; dueDays: number } | null;
  /* received from the client (site instruction) */
  incoming?: boolean;
  /* signature boxes on the print besides the requester and the approvers (people outside the company) */
  extraSignatures?: Localized[];
  requester: Localized;
  definition: FormDefinition;
  /* ADR-056: a personal request (leave, trip order…): any active employee files it for themselves, company-wide, without
     a forms role; whoever holds the forms role files it for anyone (an administration officer for site workers) */
  selfService?: boolean;
}

const L = (fa: string, en: string, fr: string): Localized => ({ fa, en, fr });
const o = (value: string, fa: string, en: string, fr: string): FieldOption => ({ value, label: L(fa, en, fr) });
type Extra = Partial<Omit<FieldDef, 'key' | 'type' | 'label'>>;
const f = (key: string, type: FieldDef['type'], label: Localized, x: Extra = {}): FieldDef => ({ key, type, label, ...x });
const req: Extra = { required: true };

/* ---------- shared pieces ---------- */
const person = (label = L('نام و نام خانوادگی', 'Full name', 'Nom et prénom'), x: Extra = req) => f('p', 'person', label, x);
const why = (label = L('شرح', 'Description', 'Description'), x: Extra = {}) => f('why', 'textarea', label, x);
const cur = () => f('cur', 'currency', L('ارز', 'Currency', 'Devise'));
const money = (key: string, label: Localized, x: Extra = {}) => f(key, 'money', label, { min: 0, ...x });
const days = () => f('days', 'number', L('تعداد روز', 'Days', 'Jours'), { min: 0, computeDays: { from: 'from', to: 'to' } });
const fromTo = (a = L('از تاریخ', 'From', 'Du'), b = L('تا تاریخ', 'To', 'Au')) => [f('from', 'date', a, req), f('to', 'date', b, { notBefore: 'from' })];
const activity = (key = 'task', label = L('فعالیت مرتبط', 'Related activity', 'Activité liée')) => f(key, 'activity', label);
const STATUS_OPEN = [o('open', 'باز', 'Open', 'Ouvert'), o('done', 'انجام شد', 'Done', 'Fait'), o('cancelled', 'لغو', 'Cancelled', 'Annulé')];
const PURPOSE = [
  o('ifr', 'IFR — برای بررسی', 'IFR — for review', 'IFR — pour revue'), o('ifa', 'IFA — برای تأیید', 'IFA — for approval', 'IFA — pour approbation'),
  o('ifc', 'IFC — برای ساخت', 'IFC — for construction', 'IFC — bon pour exécution'), o('ifi', 'برای اطلاع', 'For information', 'Pour information'),
];
const ORG = [
  o('contractor', 'پیمانکار', 'Contractor', 'Entreprise'), o('client', 'کارفرما', 'Client', "Maître d'ouvrage"), o('consultant', 'مشاور / نظارت', 'Consultant / supervision', "Maître d'œuvre / contrôle"),
  o('utility', 'شرکت توزیع', 'Utility', 'Concessionnaire'), o('other', 'سایر', 'Other', 'Autre'),
];

/* ---------- approvers: the legacy signature roles as company roles ---------- */
const S = {
  sup: { key: 'supervisor', resolver: 'role:site-supervisor', label: L('سرپرست مستقیم', 'Supervisor', 'Responsable direct') },
  /* ADR-056: the line manager of the person the request is for; without one, the site supervisor role as before */
  mgr: { key: 'supervisor', resolver: 'manager-of:p?role:site-supervisor', label: L('مدیر مستقیم', 'Line manager', 'Responsable hiérarchique') },
  unit: { key: 'supervisor', resolver: 'role:site-supervisor', label: L('سرپرست واحد', 'Unit supervisor', "Responsable d'unité") },
  site: { key: 'supervisor', resolver: 'role:site-supervisor', label: L('سرپرست کارگاه', 'Site supervisor', 'Chef de chantier') },
  hr: { key: 'hr', resolver: 'role:hr-officer', label: L('امور اداری', 'HR and administration', 'Ressources humaines') },
  acc: { key: 'finance', resolver: 'role:finance-officer', label: L('حسابداری', 'Accounting', 'Comptabilité') },
  store: { key: 'store', resolver: 'role:storekeeper', label: L('انبار', 'Store', 'Magasin') },
  pm: { key: 'pm', resolver: 'role:project-manager', label: L('مدیر پروژه', 'Project manager', 'Chef de projet') },
  ceo: { key: 'ceo', resolver: 'role:executive', label: L('مدیرعامل', 'Managing director', 'Directeur général') },
  lead: { key: 'lead', resolver: 'role:engineering-lead', label: L('سرپرست دیسیپلین', 'Discipline lead', 'Responsable de discipline') },
  qc: { key: 'qc', resolver: 'role:qc-engineer', label: L('مسئول کنترل کیفیت', 'Quality control', 'Contrôle qualité') },
  rep: { key: 'replacement', resolver: 'field:p2', label: L('جایگزین', 'Replacement', 'Remplaçant') },
} satisfies Record<string, FormStage>;
const R = {
  req: L('درخواست‌کننده', 'Requested by', 'Demandeur'), agent: L('مأمور', 'Traveller', 'Missionnaire'), reporter: L('گزارش‌دهنده', 'Reported by', 'Signalé par'),
  holder: L('تنخواه‌دار', 'Petty cash holder', 'Détenteur de la caisse'), employee: L('کارمند', 'Employee', 'Salarié'), dcc: L('تهیه‌کننده (کنترل مدارک)', 'Prepared by (document control)', 'Préparé par (gestion documentaire)'),
  qcReq: L('مهندس QC پیمانکار', "Contractor's QC engineer", "Ingénieur qualité de l'entreprise"), prep: L('تهیه‌کننده', 'Prepared by', 'Préparé par'),
  secretary: L('دبیر جلسه', 'Minutes taken by', 'Secrétaire de séance'), rcv: L('دریافت‌کننده', 'Received by', 'Reçu par'), raise: L('صادرکننده', 'Raised by', 'Émis par'),
  con: L('نماینده‌ی پیمانکار', "Contractor's representative", "Représentant de l'entreprise"), pm: L('مدیر پروژه', 'Project manager', 'Chef de projet'),
};

export const FORM_TEMPLATES: readonly FormTemplate[] = [
  /* ---------- internal ---------- */
  {
    key: 'leave', code: 'LV', group: 'internal', owner: 'hr', scope: 'either', selfService: true, approval: true, client: null, titleFields: ['p'], requester: R.req,
    name: L('درخواست مرخصی', 'Leave request', 'Demande de congé'), stages: [S.mgr, S.hr, S.pm],
    definition: { schemaVersion: 1, fields: [
      person(),
      f('type', 'select', L('نوع مرخصی', 'Leave type', 'Type de congé'), { ...req, options: [o('annual', 'استحقاقی', 'Annual', 'Congé payé'), o('sick', 'استعلاجی', 'Sick', 'Maladie'), o('unpaid', 'بدون حقوق', 'Unpaid', 'Sans solde'), o('emergency', 'اضطراری', 'Emergency', 'Urgence')] }),
      ...fromTo(), days(),
      f('sub', 'person', L('جانشین در مدت مرخصی', 'Stand-in during leave', 'Remplaçant pendant le congé')),
      f('tel', 'text', L('تلفن تماس در مدت مرخصی', 'Phone during leave', 'Téléphone pendant le congé'), { maxLength: 40 }),
      why(),
    ] },
  },
  {
    key: 'mission', code: 'MS', group: 'internal', owner: 'hr', scope: 'either', selfService: true, approval: true, client: null, titleFields: ['p', 'place'], requester: R.agent,
    name: L('حکم مأموریت', 'Business trip order', 'Ordre de mission'), stages: [S.mgr, S.pm],
    definition: { schemaVersion: 1, fields: [
      person(), f('place', 'text', L('محل مأموریت', 'Destination', 'Destination'), req), ...fromTo(), days(),
      f('veh', 'select', L('وسیله‌ی ایاب‌وذهاب', 'Transport', 'Transport'), { options: [o('company', 'خودروی شرکت', 'Company car', 'Véhicule de société'), o('own', 'خودروی شخصی', 'Own car', 'Véhicule personnel'), o('public', 'وسیله‌ی عمومی', 'Public transport', 'Transport public'), o('air', 'هواپیما', 'Flight', 'Avion')] }),
      money('adv', L('پیش‌پرداخت هزینه', 'Advance', 'Avance'), { amount: true }), cur(),
      why(L('شرح مأموریت', 'Purpose of the trip', 'Objet de la mission')),
    ] },
  },
  {
    key: 'mission-report', code: 'MR', group: 'internal', owner: 'hr', scope: 'either', selfService: true, approval: true, client: null, titleFields: ['p', 'place'], requester: R.agent,
    name: L('گزارش مأموریت و صورت هزینه', 'Trip report and expenses', 'Rapport de mission et frais'), stages: [S.mgr, S.acc, S.pm],
    definition: { schemaVersion: 1, fields: [
      f('mo', 'text', L('شماره‌ی حکم مأموریت مرتبط', 'Related trip order number', "Numéro de l'ordre de mission"), { maxLength: 60 }),
      person(L('نام مأمور', 'Traveller', 'Missionnaire')), f('place', 'text', L('محل مأموریت', 'Destination', 'Destination'), req),
      ...fromTo(L('تاریخ رفت', 'Departure', 'Départ'), L('تاریخ برگشت', 'Return', 'Retour')), days(),
      money('adv', L('پیش‌پرداخت دریافتی', 'Advance received', 'Avance reçue')), cur(),
      f('ex', 'table', L('صورت هزینه‌ها', 'Expenses', 'Frais'), { sumOf: ['amt'], amount: true, columns: [
        f('date', 'date', L('تاریخ', 'Date', 'Date')),
        f('type', 'select', L('نوع هزینه', 'Expense type', 'Type de frais'), { options: [o('travel', 'ایاب‌وذهاب', 'Travel', 'Déplacement'), o('lodging', 'اقامت', 'Lodging', 'Hébergement'), o('meals', 'غذا', 'Meals', 'Repas'), o('local', 'کرایه‌ی محلی', 'Local transport', 'Transport local'), o('other', 'سایر', 'Other', 'Autre')] }),
        f('desc', 'text', L('شرح', 'Description', 'Description')), money('amt', L('مبلغ', 'Amount', 'Montant'), req),
        f('rcp', 'text', L('شماره‌ی رسید تحویل سند به مالی', 'Receipt handed to finance', 'Reçu remis à la comptabilité'), { maxLength: 60 }),
      ] }),
      f('res', 'textarea', L('شرح اقدامات و نتایج مأموریت', 'What was done and the results', 'Actions menées et résultats')),
      f('fol', 'textarea', L('موارد نیازمند پیگیری', 'Follow-up needed', 'Suites à donner')),
      f('files', 'files', L('فایل‌های پیوست', 'Attached files', 'Fichiers joints'), { max: 20 }),
    ] },
  },
  {
    key: 'overtime', code: 'OT', group: 'internal', owner: 'hr', scope: 'either', selfService: true, approval: true, client: null, titleFields: ['p', 'date'], requester: R.req,
    name: L('مجوز اضافه‌کار', 'Overtime authorisation', 'Autorisation d’heures supplémentaires'), stages: [S.mgr, S.pm],
    definition: { schemaVersion: 1, fields: [
      person(), f('date', 'date', L('تاریخ', 'Date', 'Date'), req),
      f('t1', 'time', L('از ساعت', 'From', 'De')), f('t2', 'time', L('تا ساعت', 'To', 'À')),
      f('hrs', 'number', L('جمع ساعت', 'Hours', 'Heures'), { ...req, min: 0, max: 24, computeHours: { from: 't1', to: 't2' } }),
      activity(), why(L('شرح کار و ضرورت', 'Work and why it is needed', 'Travail et justification')),
    ] },
  },
  {
    key: 'advance', code: 'AD', group: 'internal', owner: 'hr', scope: 'either', selfService: true, approval: true, client: null, titleFields: ['p'], requester: R.req,
    name: L('درخواست مساعده', 'Salary advance request', "Demande d'acompte sur salaire"), stages: [S.hr, S.acc, S.pm],
    definition: { schemaVersion: 1, fields: [
      person(), money('amt', L('مبلغ درخواستی', 'Amount requested', 'Montant demandé'), { ...req, amount: true }), cur(),
      f('how', 'select', L('نحوه‌ی کسر', 'Repayment', 'Remboursement'), { options: [o('one', 'یکجا از حقوق ماه جاری', "In full from this month's salary", 'En une fois sur le salaire du mois'), o('two', 'دو قسط', 'Two instalments', 'Deux échéances'), o('three', 'سه قسط', 'Three instalments', 'Trois échéances')] }),
      why(L('علت', 'Reason', 'Motif')),
    ] },
  },
  {
    key: 'penalty', code: 'PN', group: 'internal', owner: 'hr', scope: 'either', approval: true, client: null, titleFields: ['p'], requester: R.reporter,
    name: L('جریمه و کسر از حقوق', 'Penalty and salary deduction', 'Sanction et retenue sur salaire'), stages: [S.sup, S.hr, S.pm],
    definition: { schemaVersion: 1, fields: [
      person(),
      f('type', 'select', L('نوع', 'Type', 'Type'), { ...req, options: [o('late', 'تأخیر و تعجیل', 'Late arrival or early leave', 'Retard ou départ anticipé'), o('absence', 'غیبت غیرموجه', 'Unjustified absence', 'Absence injustifiée'), o('hse', 'تخلف ایمنی (HSE)', 'Safety breach (HSE)', 'Manquement à la sécurité (HSE)'), o('damage', 'خسارت به اموال و تجهیزات', 'Damage to property or equipment', 'Dommage aux biens ou au matériel'), o('shortage', 'کسری ابزار یا انبار', 'Missing tools or stock', "Manque d'outillage ou de stock"), o('discipline', 'تخلف انضباطی', 'Disciplinary breach', 'Faute disciplinaire'), o('other', 'سایر', 'Other', 'Autre')] }),
      f('date', 'date', L('تاریخ وقوع', 'Date of the event', 'Date des faits')),
      money('amt', L('مبلغ', 'Amount', 'Montant'), { ...req, amount: true }), cur(),
      f('ref', 'text', L('مستند (شماره‌ی گزارش، صورتجلسه، اخطار)', 'Reference (report, minutes, warning)', 'Référence (rapport, procès-verbal, avertissement)')),
      why(),
    ] },
  },
  {
    key: 'petty-cash', code: 'PC', group: 'internal', owner: 'finance', scope: 'either', approval: true, client: null, titleFields: ['holder', 'period'], requester: R.holder,
    name: L('صورت هزینه‌ی تنخواه', 'Petty cash statement', 'État de caisse'), stages: [S.acc, S.pm],
    definition: { schemaVersion: 1, fields: [
      f('holder', 'person', L('تنخواه‌دار', 'Petty cash holder', 'Détenteur de la caisse'), req), f('period', 'text', L('دوره', 'Period', 'Période')), cur(),
      f('it', 'table', L('ریز هزینه‌ها', 'Expenses', 'Dépenses'), { ...req, minRows: 1, sumOf: ['amt'], amount: true, columns: [
        f('date', 'date', L('تاریخ', 'Date', 'Date')), f('desc', 'text', L('شرح هزینه', 'Description', 'Description'), req),
        f('vnd', 'text', L('فروشنده / گیرنده', 'Supplier / payee', 'Fournisseur / bénéficiaire')), f('inv', 'text', L('شماره‌ی فاکتور', 'Invoice number', 'Numéro de facture'), { maxLength: 60 }),
        f('cat', 'text', L('دسته‌ی هزینه', 'Category', 'Catégorie'), { maxLength: 80 }), money('amt', L('مبلغ', 'Amount', 'Montant'), req),
      ] }),
      f('note', 'textarea', L('توضیح', 'Notes', 'Remarques')),
      f('files', 'files', L('فایل‌های پیوست', 'Attached files', 'Fichiers joints'), { max: 20 }),
    ] },
  },
  {
    key: 'purchase-request', code: 'PR', group: 'internal', owner: 'procurement', scope: 'either', approval: true, client: null, titleFields: ['u', 'why'], requester: R.req,
    name: L('درخواست خرید کالا', 'Purchase request', "Demande d'achat"), stages: [S.unit, S.pm],
    definition: { schemaVersion: 1, fields: [
      f('u', 'text', L('واحد درخواست‌کننده', 'Requesting unit', 'Service demandeur'), req), f('need', 'date', L('تاریخ نیاز در کارگاه', 'Needed on site by', 'Requis sur chantier le')),
      f('urg', 'select', L('فوریت', 'Urgency', 'Urgence'), { options: [o('normal', 'عادی', 'Normal', 'Normale'), o('urgent', 'فوری', 'Urgent', 'Urgente'), o('critical', 'بحرانی', 'Critical', 'Critique')] }),
      activity(),
      f('it', 'table', L('اقلام درخواستی', 'Items', 'Articles'), { ...req, minRows: 1, columns: [
        f('item', 'text', L('شرح کالا', 'Item', 'Article'), req), f('spec', 'text', L('مشخصات فنی', 'Specification', 'Spécification')),
        f('qty', 'number', L('مقدار', 'Quantity', 'Quantité'), { ...req, min: 0 }), f('unit', 'text', L('واحد', 'Unit', 'Unité'), { maxLength: 20 }), f('note', 'text', L('توضیح', 'Notes', 'Remarques')),
      ] }),
      why(L('علت درخواست', 'Reason', 'Motif')),
      f('files', 'files', L('فایل‌های پیوست', 'Attached files', 'Fichiers joints'), { max: 20 }),
    ] },
  },
  {
    key: 'shift-swap', code: 'SW', group: 'internal', owner: 'hr', scope: 'either', selfService: true, approval: true, client: null, titleFields: ['p'], requester: R.req,
    name: L('درخواست تعویض شیفت', 'Shift swap request', "Demande d'échange de poste"), stages: [S.rep, S.mgr, S.hr],
    definition: { schemaVersion: 1, fields: [
      person(L('درخواست‌کننده', 'Requested by', 'Demandeur')), f('p2', 'person', L('جایگزین', 'Replacement', 'Remplaçant'), req), ...fromTo(), why(L('علت', 'Reason', 'Motif')),
    ] },
  },
  {
    key: 'clearance', code: 'ST', group: 'internal', owner: 'hr', scope: 'either', selfService: true, approval: true, client: null, titleFields: ['p'], requester: R.employee,
    name: L('برگه‌ی تسویه‌حساب', 'Clearance form', 'Fiche de solde de tout compte'), stages: [S.store, S.acc, S.hr, S.pm],
    definition: { schemaVersion: 1, fields: [
      person(), f('last', 'date', L('آخرین روز کار', 'Last working day', 'Dernier jour travaillé'), req),
      f('why', 'select', L('علت', 'Reason', 'Motif'), { options: [o('end', 'پایان قرارداد', 'End of contract', 'Fin de contrat'), o('resign', 'استعفا', 'Resignation', 'Démission'), o('termination', 'خاتمه‌ی همکاری', 'Termination', 'Fin de collaboration'), o('transfer', 'انتقال به پروژه‌ی دیگر', 'Transfer to another project', 'Mutation sur un autre projet')] }),
      f('ck', 'table', L('فهرست تسویه', 'Clearance checklist', 'Liste de contrôle'), { seedColumn: 'item', seedRows: [
        L('تحویل ابزار و تجهیزات', 'Tools and equipment returned', 'Outillage et matériel rendus'), L('تحویل لباس کار و تجهیزات ایمنی', 'Work clothes and PPE returned', 'Vêtements de travail et EPI rendus'),
        L('تسویه با انبار', 'Store cleared', 'Magasin soldé'), L('تسویه‌ی تنخواه و مساعده', 'Petty cash and advances settled', 'Caisse et acomptes soldés'),
        L('تحویل کارت تردد و کلید', 'Access card and keys returned', "Badge et clés rendus"), L('تسویه‌ی خوابگاه', 'Accommodation cleared', 'Hébergement soldé'),
      ], columns: [
        f('item', 'text', L('مورد', 'Item', 'Élément'), req),
        f('st', 'select', L('وضعیت', 'Status', 'État'), { options: [o('cleared', 'تسویه شد', 'Cleared', 'Soldé'), o('na', 'ندارد', 'Not applicable', 'Sans objet'), o('pending', 'مانده', 'Outstanding', 'En attente')] }),
        f('note', 'text', L('توضیح', 'Notes', 'Remarques')),
      ] }),
      f('note', 'textarea', L('توضیح', 'Notes', 'Remarques')),
    ] },
  },

  /* ---------- with the client ---------- */
  {
    key: 'transmittal', code: 'TR', group: 'client', owner: 'documents', scope: 'project', approval: true, client: { kind: 'codes', dueDays: 7 }, titleFields: ['to', 'pur'], requester: R.dcc,
    name: L('ترانسمیتال ارسال مدارک', 'Document transmittal', 'Bordereau de transmission'), stages: [S.lead, S.pm],
    definition: { schemaVersion: 1, fields: [
      f('to', 'text', L('گیرنده', 'To', 'Destinataire'), req), f('pur', 'select', L('هدف ارسال', 'Purpose', 'Objet'), { ...req, options: PURPOSE }),
      f('via', 'select', L('روش ارسال', 'Sent by', "Mode d'envoi"), { options: [o('letter', 'نامه', 'Letter', 'Courrier'), o('email', 'ایمیل', 'Email', 'E-mail'), o('portal', 'سامانه‌ی کارفرما', "Client's portal", 'Plateforme du client'), o('hand', 'تحویل دستی', 'By hand', 'Remise en main propre')] }),
      f('docs', 'table', L('فهرست مدارک', 'Documents', 'Documents'), { ...req, minRows: 1, sumOf: ['pg', 'cp'], columns: [
        f('doc', 'text', L('شماره و عنوان مدرک', 'Document number and title', 'Numéro et titre du document'), req), f('rev', 'text', L('ویرایش', 'Revision', 'Indice'), { maxLength: 10 }),
        f('pg', 'number', L('تعداد برگ', 'Sheets', 'Feuilles'), { min: 0 }), f('cp', 'number', L('تعداد نسخه', 'Copies', 'Exemplaires'), { min: 0 }),
        f('pur', 'select', L('هدف', 'Purpose', 'Objet'), { options: PURPOSE }),
      ] }),
      f('note', 'textarea', L('توضیح', 'Notes', 'Remarques')),
      f('files', 'files', L('فایل‌های پیوست', 'Attached files', 'Fichiers joints'), { max: 20 }),
    ] },
  },
  {
    key: 'inspection-request', code: 'IR', group: 'client', owner: 'hse-quality', scope: 'project', approval: true, client: { kind: 'inspection', dueDays: 2 }, titleFields: ['loc'], requester: R.qcReq,
    name: L('درخواست بازدید و تحویل کار (IR)', 'Inspection request (IR)', "Demande de réception (IR)"), stages: [S.site],
    definition: { schemaVersion: 1, fields: [
      activity('cw', L('کار اجرایی', 'Work item', 'Ouvrage')), f('loc', 'text', L('محل (بلوک، ردیف، محور)', 'Location (block, row, grid)', 'Localisation (bloc, rangée, axe)'), req),
      f('qty', 'number', L('مقدار آماده‌ی تحویل', 'Quantity ready', 'Quantité prête'), { min: 0 }),
      f('date', 'date', L('تاریخ بازدید درخواستی', 'Inspection date requested', 'Date de visite souhaitée'), req), f('time', 'time', L('ساعت', 'Time', 'Heure')),
      f('ref', 'text', L('نقشه / مشخصات مرجع', 'Drawing / specification', 'Plan / spécification')), f('itp', 'text', L('شماره‌ی ITP / چک‌لیست', 'ITP / checklist number', 'Numéro de PPI / liste de contrôle'), { maxLength: 60 }),
      f('note', 'textarea', L('توضیح', 'Notes', 'Remarques')),
      f('files', 'files', L('فایل‌های پیوست', 'Attached files', 'Fichiers joints'), { max: 20 }),
    ] },
  },
  {
    key: 'rfi', code: 'RF', group: 'client', owner: 'engineering', scope: 'project', approval: true, client: { kind: 'answer', dueDays: 7 }, titleFields: ['subj'], requester: R.req,
    name: L('درخواست اطلاعات فنی (RFI)', 'Request for information (RFI)', "Demande d'information (RFI)"), stages: [S.pm],
    definition: { schemaVersion: 1, fields: [
      f('subj', 'text', L('موضوع', 'Subject', 'Objet'), req), activity(), f('ref', 'text', L('مدرک / نقشه‌ی مرجع', 'Reference document / drawing', 'Document / plan de référence')),
      f('need', 'date', L('پاسخ تا تاریخ', 'Answer needed by', 'Réponse souhaitée le')),
      f('impact', 'multiselect', L('اثر احتمالی', 'Possible impact', 'Impact possible'), { options: [o('time', 'زمان', 'Time', 'Délai'), o('cost', 'هزینه', 'Cost', 'Coût'), o('design', 'طراحی', 'Design', 'Conception')] }),
      f('q', 'textarea', L('شرح پرسش', 'Question', 'Question'), req), f('prop', 'textarea', L('پیشنهاد پیمانکار', "Contractor's proposal", "Proposition de l'entreprise")),
      f('files', 'files', L('فایل‌های پیوست', 'Attached files', 'Fichiers joints'), { max: 20 }),
    ] },
  },
  {
    key: 'material-approval', code: 'MA', group: 'client', owner: 'engineering', scope: 'project', approval: true, client: { kind: 'codes', dueDays: 7 }, titleFields: ['mat'], requester: R.prep,
    name: L('درخواست تأیید مصالح و سازنده', 'Material and manufacturer approval', 'Agrément de matériau et de fabricant'), stages: [S.lead, S.pm],
    definition: { schemaVersion: 1, fields: [
      f('pit', 'text', L('قلم خرید', 'Purchase item', "Article d'achat")), f('mat', 'text', L('شرح مصالح / تجهیز', 'Material / equipment', 'Matériau / équipement'), req),
      f('spec', 'text', L('مشخصات فنی مرجع', 'Reference specification', 'Spécification de référence')),
      f('vn', 'table', L('سازندگان پیشنهادی', 'Proposed manufacturers', 'Fabricants proposés'), { columns: [
        f('vnd', 'text', L('سازنده', 'Manufacturer', 'Fabricant'), req), f('cty', 'text', L('کشور', 'Country', 'Pays'), { maxLength: 60 }),
        f('mdl', 'text', L('مدل / برند', 'Model / brand', 'Modèle / marque')), f('note', 'text', L('توضیح', 'Notes', 'Remarques')),
      ] }),
      f('att', 'textarea', L('پیوست‌ها (کاتالوگ، گواهی، نمونه)', 'Enclosures (catalogue, certificate, sample)', 'Pièces jointes (catalogue, certificat, échantillon)')),
      f('files', 'files', L('فایل‌های پیوست', 'Attached files', 'Fichiers joints'), { max: 20 }),
    ] },
  },
  {
    key: 'method-statement', code: 'MT', group: 'client', owner: 'engineering', scope: 'project', approval: true, client: { kind: 'codes', dueDays: 7 }, titleFields: ['subj'], requester: R.prep,
    name: L('روش اجرا (Method Statement)', 'Method statement', "Mode opératoire"), stages: [{ ...S.qc, label: L('بررسی‌کننده (QC)', 'Checked by (QC)', 'Vérifié par (qualité)') }, { ...S.pm, label: L('تأییدکننده (مدیر پروژه)', 'Approved by (project manager)', 'Approuvé par (chef de projet)') }],
    definition: { schemaVersion: 1, fields: [
      f('subj', 'text', L('عنوان', 'Title', 'Titre'), req), activity(), f('rev', 'text', L('ویرایش', 'Revision', 'Indice'), { maxLength: 10 }),
      f('scope', 'textarea', L('محدوده و شرح کار', 'Scope of work', 'Périmètre des travaux')), f('res', 'textarea', L('نیرو، ماشین‌آلات و ابزار', 'Labour, plant and tools', "Main-d'œuvre, engins et outillage")),
      f('steps', 'textarea', L('مراحل اجرا', 'Sequence of work', 'Déroulement des travaux')), f('hse', 'textarea', L('ملاحظات ایمنی و محیط‌زیست', 'Safety and environment', 'Sécurité et environnement')),
      f('qc', 'textarea', L('کنترل کیفیت و معیار پذیرش', 'Quality control and acceptance criteria', "Contrôle qualité et critères d'acceptation")),
      f('files', 'files', L('فایل‌های پیوست', 'Attached files', 'Fichiers joints'), { max: 20 }),
    ] },
  },
  {
    key: 'minutes', code: 'MN', group: 'client', owner: 'correspondence', scope: 'project', approval: false, client: null, titleFields: ['subj'], requester: R.secretary, stages: [],
    name: L('صورتجلسه', 'Minutes of meeting', 'Procès-verbal de réunion'),
    definition: { schemaVersion: 1, fields: [
      f('subj', 'text', L('موضوع جلسه', 'Meeting subject', 'Objet de la réunion'), req), f('mno', 'text', L('شماره‌ی جلسه', 'Meeting number', 'Numéro de réunion'), { maxLength: 30 }),
      f('date', 'date', L('تاریخ', 'Date', 'Date'), req), f('time', 'time', L('ساعت', 'Time', 'Heure')), f('place', 'text', L('محل', 'Place', 'Lieu')),
      f('att', 'table', L('حاضران جلسه', 'Attendees', 'Participants'), { columns: [
        f('name', 'person', L('نام و نام خانوادگی', 'Name', 'Nom'), req), f('role', 'text', L('سمت', 'Position', 'Fonction')), f('org', 'select', L('سازمان', 'Organisation', 'Organisme'), { options: ORG }),
      ] }),
      f('agd', 'table', L('دستور جلسه', 'Agenda', 'Ordre du jour'), { columns: [f('item', 'text', L('موضوع', 'Item', 'Point'), req)] }),
      f('disc', 'textarea', L('خلاصه‌ی مذاکرات', 'Discussion', 'Échanges')),
      f('act', 'table', L('مصوبات و برنامه‌ی اقدام', 'Decisions and actions', 'Décisions et actions'), { columns: [
        f('what', 'text', L('شرح مصوبه / اقدام', 'Decision / action', 'Décision / action'), req), f('who', 'person', L('مسئول اقدام', 'Owner', 'Responsable')),
        f('due', 'date', L('مهلت', 'Due', 'Échéance')), f('st', 'select', L('وضعیت', 'Status', 'État'), { options: STATUS_OPEN }),
      ], actionPlan: { what: 'what', who: 'who', due: 'due', status: 'st' } }),
      f('files', 'files', L('فایل‌های پیوست', 'Attached files', 'Fichiers joints'), { max: 20 }),
    ] },
  },
  {
    key: 'site-instruction', code: 'SI', group: 'client', owner: 'contracts', scope: 'project', approval: true, client: null, incoming: true, titleFields: ['subj'], requester: R.rcv,
    name: L('دستور کار کارفرما (دریافتی)', "Client's site instruction (received)", 'Ordre de service du client (reçu)'), stages: [S.pm],
    definition: { schemaVersion: 1, fields: [
      f('subj', 'text', L('موضوع', 'Subject', 'Objet'), req), f('ref', 'text', L('شماره‌ی نامه‌ی کارفرما', "Client's letter number", 'Numéro du courrier du client'), { maxLength: 60 }),
      f('rdate', 'date', L('تاریخ دریافت', 'Received on', 'Reçu le'), req), activity('task', L('فعالیت متأثر', 'Affected activity', 'Activité concernée')),
      f('ins', 'textarea', L('متن دستور', 'Instruction', 'Instruction'), req), f('eff', 'textarea', L('اثر بر زمان و هزینه', 'Effect on time and cost', 'Effet sur délai et coût')),
      f('act', 'textarea', L('اقدام پیمانکار', "Contractor's action", "Action de l'entreprise")),
      f('files', 'files', L('فایل‌های پیوست', 'Attached files', 'Fichiers joints'), { max: 20 }),
    ] },
  },
  {
    key: 'ncr', code: 'NC', group: 'client', owner: 'hse-quality', scope: 'project', approval: true, client: { kind: 'ncr', dueDays: 7 }, titleFields: ['subj'], requester: R.raise,
    name: L('گزارش عدم انطباق (NCR)', 'Non-conformance report (NCR)', 'Rapport de non-conformité (NCR)'), stages: [S.qc, S.pm],
    definition: { schemaVersion: 1, fields: [
      f('subj', 'text', L('موضوع', 'Subject', 'Objet'), req),
      f('src', 'select', L('صادرکننده', 'Raised by', 'Émis par'), { options: [o('client', 'کارفرما / مشاور', 'Client / consultant', "Maître d'ouvrage / maître d'œuvre"), o('internal', 'کنترل کیفیت داخلی', 'Internal quality control', 'Contrôle qualité interne')] }),
      f('sev', 'select', L('شدت', 'Severity', 'Gravité'), { options: [o('minor', 'جزئی', 'Minor', 'Mineure'), o('major', 'عمده', 'Major', 'Majeure'), o('critical', 'بحرانی', 'Critical', 'Critique')] }),
      activity('cw', L('کار مرتبط', 'Work item', 'Ouvrage')), f('loc', 'text', L('محل', 'Location', 'Localisation')),
      f('desc', 'textarea', L('شرح عدم انطباق', 'Non-conformance', 'Non-conformité'), req), f('cause', 'textarea', L('علت ریشه‌ای', 'Root cause', 'Cause racine')),
      f('corr', 'textarea', L('اقدام اصلاحی', 'Corrective action', 'Action corrective')), f('prev', 'textarea', L('اقدام پیشگیرانه', 'Preventive action', 'Action préventive')),
      f('close', 'date', L('تاریخ برنامه‌ی رفع', 'Planned close-out date', 'Date de levée prévue')),
      f('files', 'files', L('فایل‌های پیوست', 'Attached files', 'Fichiers joints'), { max: 20 }),
    ] },
  },
  {
    key: 'punch-list', code: 'PL', group: 'client', owner: 'hse-quality', scope: 'project', approval: false, client: { kind: 'acknowledge', dueDays: 7 }, titleFields: ['area'], requester: R.con, stages: [],
    name: L('فهرست نواقص (Punch List)', 'Punch list', 'Liste des réserves'),
    extraSignatures: [L('نماینده‌ی مشاور', "Consultant's representative", "Représentant du maître d'œuvre"), L('نماینده‌ی کارفرما', "Client's representative", "Représentant du maître d'ouvrage")],
    definition: { schemaVersion: 1, fields: [
      f('area', 'text', L('محدوده‌ی بازدید', 'Area inspected', 'Zone visitée'), req), f('date', 'date', L('تاریخ بازدید', 'Inspection date', 'Date de visite')),
      f('it', 'table', L('نواقص', 'Items', 'Réserves'), { ...req, minRows: 1, columns: [
        f('item', 'text', L('شرح نقص', 'Defect', 'Réserve'), req), f('loc', 'text', L('محل', 'Location', 'Localisation')),
        f('cat', 'select', L('دسته', 'Category', 'Catégorie'), { options: [o('a', 'A — مانع بهره‌برداری', 'A — prevents operation', "A — empêche l'exploitation"), o('b', 'B — غیرمانع', 'B — does not prevent operation', "B — n'empêche pas l'exploitation")] }),
        f('who', 'person', L('مسئول رفع', 'Responsible', 'Responsable')), f('due', 'date', L('مهلت', 'Due', 'Échéance')),
        f('st', 'select', L('وضعیت', 'Status', 'État'), { options: [o('open', 'باز', 'Open', 'Ouverte'), o('done', 'رفع شد', 'Cleared', 'Levée')] }),
      ], actionPlan: { what: 'item', who: 'who', due: 'due', status: 'st' } }),
      f('files', 'files', L('فایل‌های پیوست', 'Attached files', 'Fichiers joints'), { max: 20 }),
    ] },
  },
  {
    key: 'provisional-acceptance', code: 'PA', group: 'client', owner: 'contracts', scope: 'project', approval: true, client: { kind: 'acknowledge', dueDays: 10 }, titleFields: ['date'], requester: R.pm,
    name: L('درخواست تحویل موقت', 'Request for provisional acceptance', 'Demande de réception provisoire'), stages: [S.ceo],
    definition: { schemaVersion: 1, fields: [
      f('date', 'date', L('تاریخ پیشنهادی بازدید', 'Proposed inspection date', 'Date de visite proposée'), req), f('note', 'textarea', L('شرح آمادگی', 'Readiness', 'État de préparation')),
      f('ck', 'table', L('وضعیت آمادگی', 'Readiness checklist', 'Liste de préparation'), { seedColumn: 'item', seedRows: [
        L('تکمیل مکانیکی', 'Mechanical completion', 'Achèvement mécanique'), L('آزمون‌های پیش‌راه‌اندازی', 'Pre-commissioning tests', 'Essais de pré-mise en service'),
        L('برق‌دار شدن و سنکرون', 'Energisation and synchronisation', 'Mise sous tension et synchronisation'), L('آزمون عملکرد', 'Performance test', 'Essai de performance'),
        L('مدارک چون‌ساخت', 'As-built documents', 'Dossier des ouvrages exécutés'), L('دستورالعمل‌های بهره‌برداری', 'Operating manuals', "Manuels d'exploitation"), L('آموزش بهره‌بردار', 'Operator training', "Formation de l'exploitant"),
      ], columns: [
        f('item', 'text', L('مورد', 'Item', 'Élément'), req), f('st', 'select', L('وضعیت', 'Status', 'État'), { options: [o('ready', 'آماده', 'Ready', 'Prêt'), o('incomplete', 'ناقص', 'Incomplete', 'Incomplet')] }),
        f('note', 'text', L('توضیح', 'Notes', 'Remarques')),
      ] }),
    ] },
  },
];

export const formTemplate = (key: string) => FORM_TEMPLATES.find((t) => t.key === key) ?? null;

/* the shipped approval route of a form: one stage per signature, two days each; a stage whose role the requester holds
   is skipped (legacy: the project manager does not approve his own leave twice). The project manager's stage applies
   only to a form about a project: a company request (leave, advance…) has no project manager, and nobody else signs in
   that role's place (owner's decision 1405/09/12, AUD-002) */
export const PROJECT_ONLY_RESOLVERS: ReadonlySet<string> = new Set(['role:project-manager']);
export function formRoute(t: FormTemplate): DefinitionVersion {
  return {
    thresholds: {}, options: { merge: true, same: true, allowSelfWhenNoOther: false },
    stages: t.stages.map((s) => ({
      key: s.key, name: s.label.en, kind: 'approve' as const, completion: 'one' as const, groups: [{ label: s.label.en, resolver: s.resolver }], slaDays: 2, skipIfRequesterInRole: s.resolver.startsWith('role:'),
      ...(t.scope === 'either' && PROJECT_ONLY_RESOLVERS.has(s.resolver) ? { condition: { not: { field: 'project_id', op: 'is_null' as const } } } : {}),
    })),
  };
}

/* the answers a client may give, by kind; the ones that send the document back for a new revision */
export const CLIENT_RESULTS: Record<ClientKind, { values: string[]; revise: string[] }> = {
  codes: { values: ['1', '2', '3', '4'], revise: ['3'] },
  inspection: { values: ['accepted', 'conditional', 'rejected'], revise: ['rejected'] },
  answer: { values: ['answered'], revise: [] },
  ncr: { values: ['accepted', 'not-accepted'], revise: ['not-accepted'] },
  acknowledge: { values: ['received'], revise: [] },
};

/* new form: seeded checklist rows */
export function initialValues(def: FormDefinition, lang: keyof Localized = 'fa'): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const x of def.fields) if (x.type === 'table' && x.seedRows?.length && x.seedColumn) out[x.key] = x.seedRows.map((r) => ({ [x.seedColumn!]: r[lang] }));
  return out;
}

/* ---------- forms a company builds itself (F-2; docs/modules/forms.md 4) ---------- */

/* what the builder sets besides the fields: published with each version, so a form is read as it was published */
export interface CustomFormSettings {
  name: Localized; code: string; group: FormGroup; scope: 'project' | 'either'; approval: boolean;
  /* seen only by HR and management besides the person and the approvers */
  personnel: boolean;
  titleFields: string[]; requester: Localized; description?: Localized | null;
}
export const CUSTOM_PREFIX = 'c-';
export const isCustomForm = (key: string) => key.startsWith(CUSTOM_PREFIX);
/* each company form has its own approval route, edited in the route editor like any other request type */
export const customRequestType = (key: string) => `forms.custom.${key}`;
export const formRequestType = (key: string) => (isCustomForm(key) ? customRequestType(key) : `forms.${key}`);

/* the route a new company form starts with: the project manager, two days; the company changes it in the route editor */
export const DEFAULT_CUSTOM_ROUTE: DefinitionVersion = {
  thresholds: {}, options: { merge: true, same: true, allowSelfWhenNoOther: false },
  stages: [{ key: 'approver', name: 'Project manager', kind: 'approve', completion: 'one', groups: [{ label: 'Project manager', resolver: 'role:project-manager' }], slaDays: 2, skipIfRequesterInRole: true }],
};

export function customForm(key: string, s: CustomFormSettings, definition: FormDefinition): FormTemplate {
  return { key, code: s.code, group: s.group, name: s.name, owner: 'custom', scope: s.scope, titleFields: s.titleFields, approval: s.approval, stages: [], client: null, requester: s.requester, definition };
}

/* the settings checks of the builder (the code must also be free in the company: checked by the server) */
export function checkFormSettings(s: CustomFormSettings, def: FormDefinition): string[] {
  const issues: string[] = [];
  if (!/^[A-Z][A-Z0-9]{1,5}$/.test(s.code ?? '')) issues.push('settings.code: format');
  if (FORM_TEMPLATES.some((t) => t.code === s.code)) issues.push('settings.code: taken');
  if (!s.name || !(s.name.fa?.trim() || s.name.en?.trim())) issues.push('settings.name: required');
  const top = new Set(def.fields.filter((f) => f.type !== 'section' && f.type !== 'table').map((f) => f.key));
  if (!Array.isArray(s.titleFields) || s.titleFields.length > 3 || s.titleFields.some((k) => !top.has(k))) issues.push('settings.titleFields: field');
  if (!['internal', 'client'].includes(s.group) || !['project', 'either'].includes(s.scope)) issues.push('settings: kind');
  return issues;
}
