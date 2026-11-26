/* Product catalogue and module graph shared by every page (ADR-018; docs/website/DESIGN_DECISIONS.md).
   Modules and scopes = ARCHITECTURE_BLUEPRINT §3-3; connections = §3-3 optional dependencies ('link') and §5
   domain events ('event'); flows = §5 only. Statuses are honest: nothing is Available (audit P2/H8).
   Module brand names ("PAX Finance" …) are provisional until the owner confirms them (ADR-018 §4). */
import type { GroupId, Lang, Scope, Status, T } from './types';

export const STATUS_LABEL: Record<Status, T> = {
  available: { en: 'Available', fa: 'در دسترس', fr: 'Disponible' },
  'early-access': { en: 'Early access', fa: 'دسترسی زودهنگام', fr: 'Accès anticipé' },
  'in-development': { en: 'In development', fa: 'در حال توسعه', fr: 'En développement' },
  'coming-soon': { en: 'Coming soon', fa: 'به‌زودی', fr: 'Bientôt' },
  planned: { en: 'Planned', fa: 'برنامه‌ریزی‌شده', fr: 'Planifié' },
};
export const STATUS_HELP: Record<Status, T> = {
  available: { en: 'Customers can use it today.', fa: 'مشتری امروز می‌تواند از آن استفاده کند.', fr: 'Utilisable dès aujourd’hui par les clients.' },
  'early-access': { en: 'Open to selected early-access companies.', fa: 'برای شرکت‌های منتخب دسترسی زودهنگام باز است.', fr: 'Ouvert à des entreprises sélectionnées en accès anticipé.' },
  'in-development': { en: 'Being built now.', fa: 'هم‌اکنون در حال ساخت است.', fr: 'En cours de construction.' },
  'coming-soon': { en: 'Next in line after the current work.', fa: 'نوبت بعدی پس از کار جاری.', fr: 'Le prochain après les travaux en cours.' },
  planned: { en: 'Designed and on the roadmap; not started.', fa: 'طراحی‌شده و در نقشه‌ی راه؛ ساخت آغاز نشده.', fr: 'Conçu et prévu dans la feuille de route ; pas encore commencé.' },
};
export const STATUS_ORDER: Status[] = ['available', 'early-access', 'in-development', 'coming-soon', 'planned'];

export interface PaxModule {
  slug: string;
  /** product name, never translated */
  pax: string;
  short: T;
  descriptor: T;
  group: GroupId;
  scope: Scope;
  status: Status;
  claim: T;
}

export const PAX_MODULES: PaxModule[] = [
  {
    slug: 'finance', pax: 'PAX Finance', group: 'enterprise', scope: 'hybrid', status: 'planned',
    short: { en: 'Finance', fa: 'مالی', fr: 'Finance' },
    descriptor: { en: 'Finance & Accounting', fa: 'مالی و حسابداری', fr: 'Finance et comptabilité' },
    claim: { en: 'Ledger, invoices, payments, treasury and commitments in one module, with entries created from approved work in other modules.', fa: 'دفاتر، فاکتورها، پرداخت‌ها، خزانه و تعهدات در یک ماژول، با سندهایی که از کار تأییدشده در ماژول‌های دیگر ساخته می‌شوند.', fr: 'Grand livre, factures, paiements, trésorerie et engagements dans un seul module, avec des écritures issues du travail validé dans les autres modules.' },
  },
  {
    slug: 'hr', pax: 'PAX HR', group: 'enterprise', scope: 'company', status: 'planned',
    short: { en: 'HR', fa: 'منابع انسانی', fr: 'RH' },
    descriptor: { en: 'HR & Payroll', fa: 'منابع انسانی و حقوق', fr: 'RH et paie' },
    claim: { en: 'Employee records, attendance, leave and payroll for every team and location.', fa: 'پرونده‌ی کارکنان، حضور، مرخصی و حقوق برای همه‌ی تیم‌ها و مکان‌ها.', fr: 'Dossiers salariés, présences, congés et paie pour toutes les équipes et tous les sites.' },
  },
  {
    slug: 'company-management', pax: 'PAX Management', group: 'enterprise', scope: 'company', status: 'planned',
    short: { en: 'Management', fa: 'مدیریت', fr: 'Pilotage' },
    descriptor: { en: 'Company Management', fa: 'مدیریت شرکت', fr: 'Pilotage de l’entreprise' },
    claim: { en: 'Structure, policies, objectives and executive dashboards for the whole company.', fa: 'ساختار، سیاست‌ها، اهداف و داشبوردهای مدیریتی برای کل شرکت.', fr: 'Structure, politiques, objectifs et tableaux de bord de direction pour toute l’entreprise.' },
  },
  {
    slug: 'project-controls', pax: 'PAX Projects', group: 'delivery', scope: 'project', status: 'in-development',
    short: { en: 'Projects', fa: 'کنترل پروژه', fr: 'Projets' },
    descriptor: { en: 'Project Controls', fa: 'کنترل پروژه', fr: 'Contrôle de projet' },
    claim: { en: 'Schedules, progress, earned value, risk and claims from one source of record.', fa: 'برنامه‌ی زمانی، پیشرفت، ارزش کسب‌شده، ریسک و لایحه از یک مرجع واحد داده.', fr: 'Planning, avancement, valeur acquise, risques et réclamations à partir d’une source unique.' },
  },
  {
    slug: 'site', pax: 'PAX Site', group: 'delivery', scope: 'hybrid', status: 'planned',
    short: { en: 'Site', fa: 'کارگاه', fr: 'Chantier' },
    descriptor: { en: 'Site & Daily Reports', fa: 'کارگاه و گزارش روزانه', fr: 'Chantier et rapports journaliers' },
    claim: { en: 'Daily reports entered once, approved once and reused for progress, attendance and equipment hours.', fa: 'گزارش روزانه که یک بار ثبت و تأیید می‌شود و برای پیشرفت، حضور و کارکرد ماشین به کار می‌رود.', fr: 'Des rapports journaliers saisis et validés une fois, réutilisés pour l’avancement, les présences et les heures machines.' },
  },
  {
    slug: 'engineering', pax: 'PAX Engineering', group: 'delivery', scope: 'project', status: 'planned',
    short: { en: 'Engineering', fa: 'مهندسی', fr: 'Ingénierie' },
    descriptor: { en: 'Engineering & Document Control', fa: 'مهندسی و کنترل مدارک', fr: 'Ingénierie et contrôle documentaire' },
    claim: { en: 'Documents, revisions, transmittals and client comments, all traceable.', fa: 'مدارک، ویرایش‌ها، ترانسمیتال‌ها و نظرات کارفرما، همه قابل ردیابی.', fr: 'Documents, révisions, transmissions et commentaires client, entièrement traçables.' },
  },
  {
    slug: 'procurement', pax: 'PAX Procurement', group: 'operations', scope: 'hybrid', status: 'planned',
    short: { en: 'Procurement', fa: 'خرید', fr: 'Achats' },
    descriptor: { en: 'Procurement', fa: 'تأمین و خرید', fr: 'Achats et approvisionnement' },
    claim: { en: 'From purchase request to goods receipt, with commitments visible to finance.', fa: 'از درخواست خرید تا رسید کالا، با تعهدهایی که برای مالی دیده می‌شوند.', fr: 'De la demande d’achat à la réception, avec des engagements visibles par la finance.' },
  },
  {
    slug: 'contracts', pax: 'PAX Contracts', group: 'operations', scope: 'hybrid', status: 'planned',
    short: { en: 'Contracts', fa: 'قرارداد', fr: 'Contrats' },
    descriptor: { en: 'Contracts & Billing', fa: 'قرارداد و صورت‌وضعیت', fr: 'Contrats et facturation' },
    claim: { en: 'Customer contracts, price lists, progress billing and change orders without parallel spreadsheets.', fa: 'قرارداد مشتری، فهرست بها، صورت‌وضعیت و دستور تغییر بدون صفحه‌گسترده‌های موازی.', fr: 'Contrats clients, bordereaux de prix, situations de travaux et avenants, sans tableurs parallèles.' },
  },
  {
    slug: 'subcontracts', pax: 'PAX Subcontracts', group: 'operations', scope: 'hybrid', status: 'planned',
    short: { en: 'Subcontracts', fa: 'پیمانکاران', fr: 'Sous-traitance' },
    descriptor: { en: 'Subcontracts', fa: 'پیمانکاران جزء', fr: 'Sous-traitance' },
    claim: { en: 'Subcontractor work, deductions, advances and payments, transparent and auditable.', fa: 'کارکرد، کسورات، پیش‌پرداخت و پرداخت پیمانکاران، شفاف و قابل ممیزی.', fr: 'Travaux, retenues, avances et paiements des sous-traitants, transparents et auditables.' },
  },
  {
    slug: 'equipment', pax: 'PAX Equipment', group: 'operations', scope: 'hybrid', status: 'planned',
    short: { en: 'Equipment', fa: 'ماشین‌آلات', fr: 'Équipements' },
    descriptor: { en: 'Equipment & Assets', fa: 'ماشین‌آلات و تجهیزات', fr: 'Équipements et actifs' },
    claim: { en: 'Assets, allocations, internal rates and usage hours for every machine.', fa: 'دارایی، تخصیص، نرخ داخلی و ساعت کارکرد هر دستگاه.', fr: 'Actifs, affectations, taux internes et heures d’utilisation de chaque machine.' },
  },
  {
    slug: 'hse-quality', pax: 'PAX HSEQ', group: 'governance', scope: 'hybrid', status: 'planned',
    short: { en: 'HSEQ', fa: 'HSE و کیفیت', fr: 'QHSE' },
    descriptor: { en: 'HSE & Quality', fa: 'ایمنی، بهداشت و کیفیت', fr: 'Qualité, hygiène, sécurité, environnement' },
    claim: { en: 'Incidents, inspections, non-conformities and corrective follow-up as part of daily work.', fa: 'رویداد، بازدید، عدم‌انطباق و پیگیری اقدام اصلاحی به‌عنوان بخشی از کار روزانه.', fr: 'Incidents, inspections, non-conformités et suivi des actions correctives au quotidien.' },
  },
  {
    slug: 'correspondence', pax: 'PAX Correspondence', group: 'governance', scope: 'hybrid', status: 'planned',
    short: { en: 'Correspondence', fa: 'مکاتبات', fr: 'Courrier' },
    descriptor: { en: 'Correspondence & Records', fa: 'دبیرخانه و مکاتبات', fr: 'Courrier et registres' },
    claim: { en: 'Letters, registers and meeting minutes with numbering, attachments and actions.', fa: 'نامه، اندیکاتور و صورتجلسه با شماره، پیوست و اقدام.', fr: 'Courriers, registres et procès-verbaux avec numérotation, pièces jointes et actions.' },
  },
];
export const MODULE_SLUGS = PAX_MODULES.map((m) => m.slug);
export const mod = (slug: string) => {
  const m = PAX_MODULES.find((x) => x.slug === slug);
  if (!m) throw new Error(`unknown module ${slug}`);
  return m;
};

export const SCOPE_LABEL: Record<Scope, T> = {
  company: { en: 'Company-wide · no project needed', fa: 'سطح شرکت · بدون نیاز به پروژه', fr: 'Toute l’entreprise · aucun projet requis' },
  hybrid: { en: 'Company or project · no project needed', fa: 'شرکت یا پروژه · بدون نیاز به پروژه', fr: 'Entreprise ou projet · aucun projet requis' },
  project: { en: 'Project-based · needs at least one project', fa: 'پروژه‌محور · دست‌کم یک پروژه لازم است', fr: 'Par projet · au moins un projet requis' },
};

/** Navigation groups (DESIGN_DECISIONS D-04): Enterprise first, so companies without projects see Finance and HR
    before project tools; risk is a capability of PAX Projects, not a module. */
export const GROUPS: { id: GroupId; title: T; note: T }[] = [
  { id: 'enterprise', title: { en: 'Enterprise Management', fa: 'مدیریت سازمان', fr: 'Gestion d’entreprise' }, note: { en: 'Company-wide; no project needed', fa: 'سطح شرکت؛ بدون نیاز به پروژه', fr: 'Toute l’entreprise ; sans projet' } },
  { id: 'delivery', title: { en: 'Project & Engineering', fa: 'پروژه و مهندسی', fr: 'Projets et ingénierie' }, note: { en: 'Plan, build and document', fa: 'برنامه‌ریزی، اجرا و مدارک', fr: 'Planifier, réaliser, documenter' } },
  { id: 'operations', title: { en: 'Operations & Commercial', fa: 'عملیات و بازرگانی', fr: 'Opérations et commercial' }, note: { en: 'Buy, contract, bill and run assets', fa: 'خرید، قرارداد، صورت‌وضعیت و دارایی', fr: 'Acheter, contracter, facturer, gérer les actifs' } },
  { id: 'governance', title: { en: 'Governance, Safety & Risk', fa: 'حاکمیت، ایمنی و ریسک', fr: 'Gouvernance, sécurité et risques' }, note: { en: 'Safety, quality and official records', fa: 'ایمنی، کیفیت و سوابق رسمی', fr: 'Sécurité, qualité et registres officiels' } },
];
export const RISK_POINTER = {
  title: { en: 'Project risk, delays & claims', fa: 'ریسک، تأخیر و لایحه‌ی پروژه', fr: 'Risques, retards et réclamations' } as T,
  note: { en: 'Part of PAX Projects', fa: 'بخشی از PAX Projects', fr: 'Inclus dans PAX Projects' } as T,
};

/** Platform capabilities: shared by every module, not sold separately. */
export const PLATFORM: { id: string; icon: string; title: T; text: T; status: Status }[] = [
  { id: 'core', icon: 'core', status: 'in-development', title: { en: 'PAX Core', fa: 'PAX Core', fr: 'PAX Core' }, text: { en: 'Company Core: legal entities, units, people, partners, roles. Included with every plan.', fa: 'هسته‌ی شرکت: اشخاص حقوقی، واحدها، افراد، طرف‌های تجاری و نقش‌ها. همراه هر اشتراک.', fr: 'Socle entreprise : entités juridiques, unités, personnes, partenaires, rôles. Inclus dans chaque offre.' } },
  { id: 'workflow', icon: 'workflow', status: 'in-development', title: { en: 'Workflow & Approvals', fa: 'گردش کار و تأیید', fr: 'Workflows et validations' }, text: { en: 'One engine for routing, delegation, deadlines and approval limits.', fa: 'یک موتور برای مسیر تأیید، جانشینی، مهلت و سقف اختیار.', fr: 'Un moteur unique pour le circuit, la délégation, les délais et les plafonds de validation.' } },
  { id: 'security', icon: 'security', status: 'in-development', title: { en: 'Security & Access', fa: 'امنیت و دسترسی', fr: 'Sécurité et accès' }, text: { en: 'Designed with roles, scopes, separation of duties and an audit trail.', fa: 'طراحی‌شده با نقش، محدوده، تفکیک وظایف و ردپای ممیزی.', fr: 'Conçu avec rôles, périmètres, séparation des tâches et piste d’audit.' } },
  { id: 'multilingual', icon: 'languages', status: 'in-development', title: { en: 'Multilingual', fa: 'چندزبانه', fr: 'Multilingue' }, text: { en: 'Persian, English and French; right-to-left and left-to-right as equals; built to add more.', fa: 'فارسی، انگلیسی و فرانسوی؛ راست‌به‌چپ و چپ‌به‌راست هم‌ارز؛ آماده‌ی افزودن زبان‌های دیگر.', fr: 'Persan, anglais et français ; droite-à-gauche et gauche-à-droite à égalité ; prêt pour d’autres langues.' } },
];

export type EdgeKind = 'event' | 'link';
export interface Edge { a: string; b: string; kind: EdgeKind; text: T; event?: string }

export const EDGES: Edge[] = [
  { a: 'site', b: 'project-controls', kind: 'event', event: 'site.report.approved', text: { en: 'Approved daily reports update physical progress', fa: 'گزارش روزانه‌ی تأییدشده پیشرفت فیزیکی را به‌روز می‌کند', fr: 'Les rapports journaliers validés mettent à jour l’avancement physique' } },
  { a: 'site', b: 'hr', kind: 'event', event: 'site.report.approved', text: { en: 'Attendance comes from approved daily reports', fa: 'حضور نیرو از گزارش روزانه‌ی تأییدشده', fr: 'Les présences proviennent des rapports journaliers validés' } },
  { a: 'site', b: 'equipment', kind: 'event', event: 'site.report.approved', text: { en: 'Machine hours come from daily reports', fa: 'کارکرد ماشین‌آلات از گزارش روزانه', fr: 'Les heures machines proviennent des rapports journaliers' } },
  { a: 'site', b: 'contracts', kind: 'event', event: 'site.report.approved', text: { en: 'Quantities done feed the bill of quantities', fa: 'مقادیر انجام‌شده به فهرست بها می‌رسد', fr: 'Les quantités réalisées alimentent le bordereau de prix' } },
  { a: 'contracts', b: 'finance', kind: 'event', event: 'contracts.statement.approved', text: { en: 'Approved client statement → sales invoice and voucher', fa: 'صورت‌وضعیت تأییدشده ← فاکتور فروش و سند', fr: 'Situation client validée → facture de vente et écriture' } },
  { a: 'subcontracts', b: 'finance', kind: 'event', event: 'subcontracts.statement.approved', text: { en: 'Subcontract statement → accrual and payment request', fa: 'صورت‌وضعیت پیمانکار ← سند تعهدی و درخواست پرداخت', fr: 'Situation sous-traitant → charge à payer et demande de paiement' } },
  { a: 'procurement', b: 'finance', kind: 'event', event: 'procurement.po.approved', text: { en: 'Approved PO → commitment; goods received → stock or accrued cost; payment status flows back', fa: 'سفارش تأییدشده ← تعهد؛ رسید کالا ← موجودی یا هزینه‌ی تعهدی؛ وضعیت پرداخت برمی‌گردد', fr: 'Commande validée → engagement ; réception → stock ou charge à payer ; le statut de paiement revient' } },
  { a: 'procurement', b: 'site', kind: 'event', event: 'procurement.goods.received', text: { en: 'Goods received enter the site store', fa: 'کالای رسیده وارد انبار کارگاه می‌شود', fr: 'Les marchandises reçues entrent au magasin de chantier' } },
  { a: 'hr', b: 'finance', kind: 'event', event: 'hr.payroll.finalized', text: { en: 'Finalised payroll → payroll accrual voucher', fa: 'حقوق نهایی‌شده ← سند تعهدی حقوق', fr: 'Paie clôturée → écriture de charges de personnel' } },
  { a: 'project-controls', b: 'contracts', kind: 'link', text: { en: 'Contract values weight progress; progress feeds statements', fa: 'وزن ریالی برای پیشرفت؛ درصد پیشرفت برای صورت‌وضعیت', fr: 'Les montants du contrat pondèrent l’avancement ; l’avancement alimente les situations' } },
  { a: 'project-controls', b: 'finance', kind: 'link', text: { en: 'Actual cost for earned value', fa: 'هزینه‌ی واقعی برای ارزش کسب‌شده', fr: 'Coûts réels pour la valeur acquise' } },
  { a: 'engineering', b: 'project-controls', kind: 'link', text: { en: 'Engineering progress into the schedule', fa: 'پیشرفت مهندسی در برنامه‌ی پروژه', fr: 'Avancement de l’ingénierie dans le planning' } },
  { a: 'engineering', b: 'correspondence', kind: 'link', text: { en: 'Transmittals and letters cross-referenced', fa: 'ترانسمیتال و نامه با ارجاع متقابل', fr: 'Transmissions et courriers référencés entre eux' } },
  { a: 'hse-quality', b: 'site', kind: 'link', text: { en: 'Inspections and incidents linked to site work', fa: 'بازدید و رویداد مرتبط با کار کارگاه', fr: 'Inspections et incidents liés aux travaux' } },
  { a: 'hse-quality', b: 'project-controls', kind: 'link', text: { en: 'Quality and safety context on activities', fa: 'زمینه‌ی ایمنی و کیفیت روی فعالیت‌ها', fr: 'Contexte qualité et sécurité sur les activités' } },
  { a: 'subcontracts', b: 'site', kind: 'link', text: { en: 'Measured work from the site', fa: 'کارکرد اندازه‌گیری‌شده از کارگاه', fr: 'Travaux mesurés sur le chantier' } },
  { a: 'subcontracts', b: 'project-controls', kind: 'link', text: { en: 'Subcontract progress against the schedule', fa: 'پیشرفت پیمانکار در برابر برنامه', fr: 'Avancement des sous-traitants par rapport au planning' } },
  { a: 'equipment', b: 'finance', kind: 'link', text: { en: 'Equipment costs and internal rates', fa: 'هزینه و نرخ داخلی ماشین‌آلات', fr: 'Coûts et taux internes des équipements' } },
  { a: 'procurement', b: 'contracts', kind: 'link', text: { en: 'Procurement services billed under a contract', fa: 'حق‌الزحمه‌ی خرید در قرارداد', fr: 'Prestations d’achat facturées au titre d’un contrat' } },
  { a: 'correspondence', b: 'contracts', kind: 'link', text: { en: 'Letters referenced on contracts', fa: 'ارجاع نامه‌ها در قرارداد', fr: 'Courriers référencés dans les contrats' } },
  { a: 'company-management', b: 'finance', kind: 'link', text: { en: 'Read-only management dashboards (Reporting)', fa: 'داشبورد مدیریتی فقط‌خواندنی (گزارش‌گیری)', fr: 'Tableaux de bord de direction en lecture seule (Reporting)' } },
  { a: 'company-management', b: 'project-controls', kind: 'link', text: { en: 'Multi-project view for executives', fa: 'دید چندپروژه‌ای برای مدیران', fr: 'Vue multi-projets pour la direction' } },
  { a: 'company-management', b: 'hr', kind: 'link', text: { en: 'Headcount and people indicators', fa: 'شاخص‌های نیروی انسانی', fr: 'Effectifs et indicateurs RH' } },
];
export const neighbours = (slug: string) => EDGES.filter((e) => e.a === slug || e.b === slug).map((e) => (e.a === slug ? e.b : e.a));
export const edgesOf = (slug: string) => EDGES.filter((e) => e.a === slug || e.b === slug).sort((x, y) => (x.kind === y.kind ? 0 : x.kind === 'event' ? -1 : 1));

/** The domain events of ARCHITECTURE_BLUEPRINT §5 (publisher → consumers). */
export const BLUEPRINT_EVENTS = [
  'site.report.approved', 'contracts.statement.approved', 'subcontracts.statement.approved', 'procurement.po.approved',
  'procurement.goods.received', 'finance.payment.posted', 'hr.payroll.finalized', 'workflow.request.decided',
] as const;
export const EVENTS: { event: string; to: string[] }[] = [
  { event: 'site.report.approved', to: ['project-controls', 'hr', 'equipment', 'contracts'] },
  { event: 'contracts.statement.approved', to: ['finance'] },
  { event: 'subcontracts.statement.approved', to: ['finance'] },
  { event: 'procurement.po.approved', to: ['finance'] },
  { event: 'procurement.goods.received', to: ['finance', 'site'] },
  { event: 'finance.payment.posted', to: ['procurement', 'subcontracts', 'contracts'] },
  { event: 'hr.payroll.finalized', to: ['finance'] },
];

export interface FlowStep { module: string; label: T; event?: string }
export interface Flow { id: string; title: T; text: T; lanes: FlowStep[][] }
export const FLOWS: Flow[] = [
  {
    id: 'report-to-revenue',
    title: { en: 'Daily report to revenue', fa: 'از گزارش روزانه تا درآمد', fr: 'Du rapport journalier au chiffre d’affaires' },
    text: { en: 'One approved daily report updates progress, quantities and, through the client statement, the ledger.', fa: 'یک گزارش روزانه‌ی تأییدشده پیشرفت، مقادیر و از راه صورت‌وضعیت، دفاتر مالی را به‌روز می‌کند.', fr: 'Un rapport journalier validé met à jour l’avancement, les quantités et, via la situation client, la comptabilité.' },
    lanes: [[
      { module: 'site', label: { en: 'Daily report approved', fa: 'تأیید گزارش روزانه', fr: 'Rapport journalier validé' }, event: 'site.report.approved' },
      { module: 'contracts', label: { en: 'Quantities to the bill of quantities', fa: 'مقادیر به فهرست بها', fr: 'Quantités au bordereau' } },
      { module: 'project-controls', label: { en: 'Project progress updated', fa: 'به‌روزرسانی پیشرفت پروژه', fr: 'Avancement du projet mis à jour' } },
      { module: 'contracts', label: { en: 'Client statement approved', fa: 'تأیید صورت‌وضعیت کارفرما', fr: 'Situation client validée' }, event: 'contracts.statement.approved' },
      { module: 'finance', label: { en: 'Sales invoice and voucher', fa: 'فاکتور فروش و سند', fr: 'Facture de vente et écriture' } },
    ]],
  },
  {
    id: 'procure-to-pay',
    title: { en: 'Procure to pay', fa: 'از درخواست خرید تا پرداخت', fr: 'De l’achat au paiement' },
    text: { en: 'A purchase request becomes a commitment, a receipt, an invoice and a payment, with no re-typing.', fa: 'درخواست خرید بدون ثبت دوباره به تعهد، رسید، فاکتور و پرداخت تبدیل می‌شود.', fr: 'Une demande d’achat devient engagement, réception, facture et paiement, sans ressaisie.' },
    lanes: [[
      { module: 'procurement', label: { en: 'Purchase request', fa: 'درخواست خرید', fr: 'Demande d’achat' } },
      { module: 'workflow', label: { en: 'Approved', fa: 'تأیید', fr: 'Validée' }, event: 'workflow.request.decided' },
      { module: 'procurement', label: { en: 'Order → commitment', fa: 'سفارش ← تعهد', fr: 'Commande → engagement' }, event: 'procurement.po.approved' },
      { module: 'procurement', label: { en: 'Goods received', fa: 'رسید کالا', fr: 'Réception' }, event: 'procurement.goods.received' },
      { module: 'finance', label: { en: 'Supplier invoice', fa: 'فاکتور خرید', fr: 'Facture fournisseur' } },
      { module: 'finance', label: { en: 'Payment posted', fa: 'ثبت پرداخت', fr: 'Paiement comptabilisé' }, event: 'finance.payment.posted' },
      { module: 'reporting', label: { en: 'Financial reports', fa: 'گزارش‌های مالی', fr: 'États financiers' } },
    ]],
  },
  {
    id: 'people-partners',
    title: { en: 'Payroll and subcontracts to the ledger', fa: 'حقوق و پیمانکاران تا دفاتر', fr: 'Paie et sous-traitance vers la comptabilité' },
    text: { en: 'Finalised payroll and approved subcontract statements become accounting entries automatically.', fa: 'حقوق نهایی‌شده و صورت‌وضعیت تأییدشده‌ی پیمانکار خودکار سند حسابداری می‌شوند.', fr: 'La paie clôturée et les situations de sous-traitants validées deviennent automatiquement des écritures.' },
    lanes: [
      [
        { module: 'hr', label: { en: 'Payroll finalised', fa: 'نهایی‌شدن حقوق', fr: 'Paie clôturée' }, event: 'hr.payroll.finalized' },
        { module: 'finance', label: { en: 'Payroll accrual voucher', fa: 'سند تعهدی حقوق', fr: 'Écriture de paie' } },
      ],
      [
        { module: 'subcontracts', label: { en: 'Statement approved', fa: 'تأیید صورت‌وضعیت', fr: 'Situation validée' }, event: 'subcontracts.statement.approved' },
        { module: 'finance', label: { en: 'Accrual entry', fa: 'سند تعهدی', fr: 'Charge à payer' } },
        { module: 'finance', label: { en: 'Payment request', fa: 'درخواست پرداخت', fr: 'Demande de paiement' } },
      ],
    ],
  },
];

/** Participants of flows that are platform services, not modules. */
export const SERVICES: Record<string, { pax: string; short: T }> = {
  workflow: { pax: 'Workflow', short: { en: 'Workflow', fa: 'گردش کار', fr: 'Workflow' } },
  reporting: { pax: 'Reporting', short: { en: 'Reporting', fa: 'گزارش‌گیری', fr: 'Reporting' } },
  core: { pax: 'PAX Core', short: { en: 'Core', fa: 'هسته', fr: 'Socle' } },
};
export const participant = (slug: string, lang: Lang) =>
  SERVICES[slug] ? { pax: SERVICES[slug].pax, short: SERVICES[slug].short[lang], service: true } : { pax: mod(slug).pax, short: mod(slug).short[lang], service: false };

export const PRESETS: { id: string; label: T; modules: string[] }[] = [
  { id: 'one', label: { en: 'Start with Finance', fa: 'شروع با مالی', fr: 'Commencer par la Finance' }, modules: ['finance'] },
  { id: 'p2p', label: { en: '+ Procurement', fa: '+ خرید', fr: '+ Achats' }, modules: ['finance', 'procurement'] },
  { id: 'people', label: { en: '+ HR', fa: '+ منابع انسانی', fr: '+ RH' }, modules: ['finance', 'procurement', 'hr'] },
  { id: 'delivery', label: { en: 'Project delivery', fa: 'اجرای پروژه', fr: 'Réalisation de projets' }, modules: ['project-controls', 'site', 'contracts', 'finance'] },
  { id: 'all', label: { en: 'All modules', fa: 'همه‌ی ماژول‌ها', fr: 'Tous les modules' }, modules: PAX_MODULES.map((m) => m.slug) },
];

/** Target industries (owner's brief; audit I2). "start" = typical starting modules, a suggestion, not a requirement. */
export const INDUSTRIES: { id: string; title: T; text: T; start: string[]; projectBased: boolean }[] = [
  { id: 'engineering', projectBased: true, start: ['engineering', 'project-controls', 'correspondence'], title: { en: 'Engineering & consulting', fa: 'مهندسی و مشاوره', fr: 'Ingénierie et conseil' }, text: { en: 'Document control, project controls and client correspondence in one place.', fa: 'کنترل مدارک، کنترل پروژه و مکاتبات کارفرما در یک جا.', fr: 'Contrôle documentaire, pilotage de projet et correspondance client au même endroit.' } },
  { id: 'epc', projectBased: true, start: ['project-controls', 'procurement', 'engineering'], title: { en: 'EPC contractors', fa: 'پیمانکاران EPC', fr: 'Entreprises EPC' }, text: { en: 'Engineering, procurement and execution tracked against one schedule.', fa: 'مهندسی، تأمین و اجرا در برابر یک برنامه‌ی زمانی.', fr: 'Ingénierie, achats et réalisation suivis sur un même planning.' } },
  { id: 'construction', projectBased: true, start: ['site', 'contracts', 'subcontracts'], title: { en: 'Construction & infrastructure', fa: 'ساختمان و زیرساخت', fr: 'Construction et infrastructures' }, text: { en: 'Daily reports, client billing and subcontractors without parallel spreadsheets.', fa: 'گزارش روزانه، صورت‌وضعیت کارفرما و پیمانکاران بدون صفحه‌گسترده‌ی موازی.', fr: 'Rapports journaliers, facturation client et sous-traitants sans tableurs parallèles.' } },
  { id: 'manufacturing', projectBased: false, start: ['finance', 'procurement', 'hse-quality'], title: { en: 'Manufacturing & industrial', fa: 'تولید و صنعت', fr: 'Industrie et production' }, text: { en: 'Purchasing, safety and quality, people and finance; no projects required.', fa: 'خرید، ایمنی و کیفیت، نیروی انسانی و مالی؛ بدون نیاز به پروژه.', fr: 'Achats, sécurité et qualité, RH et finance ; aucun projet requis.' } },
  { id: 'energy', projectBased: false, start: ['hse-quality', 'equipment', 'project-controls'], title: { en: 'Energy, renewables, oil & gas', fa: 'انرژی، تجدیدپذیر، نفت و گاز', fr: 'Énergie, renouvelables, pétrole et gaz' }, text: { en: 'Safety, assets and capital projects side by side with operations.', fa: 'ایمنی، دارایی‌ها و پروژه‌های سرمایه‌ای در کنار عملیات.', fr: 'Sécurité, actifs et projets d’investissement aux côtés de l’exploitation.' } },
  { id: 'services', projectBased: false, start: ['finance', 'hr', 'correspondence'], title: { en: 'Professional services', fa: 'خدمات حرفه‌ای', fr: 'Services professionnels' }, text: { en: 'Finance, people and records for firms that bill clients, with or without projects.', fa: 'مالی، نیروی انسانی و سوابق برای شرکت‌هایی که به مشتری صورتحساب می‌دهند، با پروژه یا بدون آن.', fr: 'Finance, RH et registres pour les sociétés qui facturent des clients, avec ou sans projets.' } },
];
