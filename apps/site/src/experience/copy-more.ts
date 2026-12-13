/* Copy of chapters 04 and 06–14 (fa/en/fr). Only implemented capabilities; Ask PAX is presented as not yet available. */
import type { Lang } from '../i18n/ui';

const en = {
  nav: ['The film', 'Connected', 'Project control', 'Design to delivery', 'Field to boardroom', 'HSE & quality', 'Finance', 'People', 'Library', 'Ask PAX', 'Modules', 'Industries', 'Trust', 'Finale'],
  delivery: {
    kicker: '04 · Engineering, procurement and delivery', title: ['From design', 'to delivery.'],
    lead: 'A drawing approved by the client, the material it needs ordered through its approval route, received on site — each step a record in PAX.',
    steps: [
      ['Document register', 'NGP-T2-30-PI-DWG-0412 · Rev C', 'Revision compared with Rev B'],
      ['Transmittal TR-T2-0214', 'Client code 1 · Approved', 'Answered in the reviewer portal'],
      ['Purchase requisition', 'Gate valve 8" × 48 · €412,800', 'Approved by someone other than the requester'],
      ['PO-2026-0418', 'Route by amount · 4 stages', 'Locked once approved'],
      ['Goods receipt', '48 / 48 received', 'Stock card at moving-average cost'],
    ],
  },
  hse: {
    kicker: '06 · Health, safety and quality', title: ['Protect people.', 'Ensure quality.'],
    lead: 'Every event follows its procedure: an incident to its investigation and corrective actions, an inspection to its acceptance or to a nonconformity.',
    hse: ['Incident reported', 'Investigation', 'Corrective actions', 'Effectiveness verified'],
    qa: ['ITP hold point', 'Inspection request', 'Nonconformity', 'Accepted · progress credited'],
    hseLabel: 'Safety', qaLabel: 'Quality',
  },
  finance: {
    kicker: '07 · Financial intelligence', title: ['Every operation.', 'Every cost. Connected.'],
    lead: 'Approved work creates the entries: machine hours become the monthly internal hire, a progress certificate becomes a voucher — checked and posted by different people.',
    sources: ['Daily report · crane hours accepted', 'Monthly internal hire · €140,936', 'Progress certificate PC-07 · net €3.42M', 'Goods receipt GR-2026-1093'],
    ledger: 'General ledger', posted: 'Posted', checked: 'Checked', draft: 'Draft',
    pnl: 'Project P&L · NGP-T2', cats: ['Labour', 'Equipment', 'Materials', 'Subcontracts'], budget: 'Budget', actual: 'Actual',
  },
  people: {
    kicker: '08 · People and organisation', title: ['Empower', 'your workforce.'],
    lead: 'The organisation, its people and their time: daily attendance, leave and hours allocated to projects or cost centres, approved monthly and exported for payroll.',
    org: ['Demo Holding', 'Northgate Energy', 'Site NGP-T2', 'Head office'], teams: ['Construction', 'Engineering', 'HSE', 'Finance'],
    month: 'Attendance · December', approve: 'Approved for the month', export: 'Payroll input · CSV export',
  },
  library: {
    kicker: '09 · Library and workflow', title: ['Standardize.', 'Automate. Scale.'],
    lead: 'Forms, checklists and approval routes are kept once in the library, adapted by each company and used in real processes.',
    templates: ['Incident report', 'Inspection checklist', 'Material request', 'Leave request', 'Site diary entry', 'Toolbox talk record'],
    adapt: 'Adapted for Northgate Energy', fields: ['Area', 'Contractor', 'Photo required on failure'], route: ['Supervisor', 'HSE officer', 'Project manager'], used: 'In use on NGP-T2',
  },
  ask: {
    kicker: '10 · Ask PAX', title: ['Intelligence', 'across your enterprise.'],
    lead: 'Ask PAX is being designed to answer questions from your company’s own data, within each person’s permissions. It is switched off until it is ready — we show nothing it cannot do.',
    prompt: 'Which projects are at risk of exceeding their budget?', badge: 'Coming',
  },
  modules: {
    kicker: '11 · Modular platform', title: ['Start with what you need.', 'Scale without limits.'],
    lead: 'Choose modules and see how they connect to PAX Core and to each other. Statuses are shown as they are today.',
    counter: (m: number, c: number) => `${m} module${m === 1 ? '' : 's'} · ${c} connection${c === 1 ? '' : 's'}`, reset: 'Clear', core: 'PAX Core',
  },
  industries: {
    kicker: '12 · Industries', title: ['Built for', 'complex industries.'],
    list: ['Oil & gas', 'Petrochemicals', 'Refineries', 'Energy', 'Renewables', 'EPC contractors', 'Construction', 'Manufacturing', 'Industrial services'],
    note: 'Where many companies, sites and disciplines must work from one source of truth.',
  },
  trust: {
    kicker: '13 · Trust and enterprise readiness', title: ['Built to be', 'trusted.'],
    items: [
      ['Roles and permissions', 'Each action needs a permission; roles per company, site and project.'],
      ['Audit trail', 'Who did what and when is recorded for every change that matters.'],
      ['Separation of duties', 'Approvals by someone other than the author: vouchers, rates, certificates.'],
      ['Company data separation', 'Each company’s data is kept apart; isolation is tested on every release.'],
      ['Approval routes', 'Stages by role, person or amount, with deadlines and escalation.'],
      ['Three languages', 'Persian, English and French, with full right-to-left layouts.'],
    ],
    note: 'Designed for GDPR. In development: no certification is claimed.',
  },
  finale: { title: ['One platform.', 'Every possibility.'], explore: 'Explore PAX', demo: 'Request a demo', contact: 'Contact our team' },
};

type Copy = typeof en;

const fr: Copy = {
  nav: ['Le film', 'Connectée', 'Pilotage', 'De la conception à la livraison', 'Du terrain à la direction', 'HSE et qualité', 'Finance', 'Personnes', 'Bibliothèque', 'Ask PAX', 'Modules', 'Industries', 'Confiance', 'Final'],
  delivery: {
    kicker: '04 · Ingénierie, achats et réalisation', title: ['De la conception', 'à la livraison.'],
    lead: 'Un plan approuvé par le client, le matériel nécessaire commandé via son circuit d’approbation, réceptionné sur site — chaque étape est un enregistrement dans PAX.',
    steps: [
      ['Registre des documents', 'NGP-T2-30-PI-DWG-0412 · Rév C', 'Révision comparée à la Rév B'],
      ['Transmission TR-T2-0214', 'Code client 1 · Approuvé', 'Réponse dans le portail de revue'],
      ['Demande d’achat', 'Vanne 8" × 48 · 412 800 €', 'Approuvée par une autre personne que le demandeur'],
      ['PO-2026-0418', 'Circuit selon le montant · 4 étapes', 'Verrouillée une fois approuvée'],
      ['Réception', '48 / 48 reçues', 'Fiche de stock au coût moyen pondéré'],
    ],
  },
  hse: {
    kicker: '06 · Santé, sécurité et qualité', title: ['Protégez les personnes.', 'Garantissez la qualité.'],
    lead: 'Chaque événement suit sa procédure : un incident jusqu’à son enquête et ses actions correctives, une inspection jusqu’à son acceptation ou une non-conformité.',
    hse: ['Incident déclaré', 'Enquête', 'Actions correctives', 'Efficacité vérifiée'],
    qa: ['Point d’arrêt PCI', 'Demande d’inspection', 'Non-conformité', 'Accepté · avancement crédité'],
    hseLabel: 'Sécurité', qaLabel: 'Qualité',
  },
  finance: {
    kicker: '07 · Intelligence financière', title: ['Chaque opération.', 'Chaque coût. Connecté.'],
    lead: 'Le travail approuvé crée les écritures : les heures d’engins deviennent la location interne mensuelle, une situation de travaux devient une pièce — contrôlée et validée par des personnes différentes.',
    sources: ['Rapport journalier · heures de grue acceptées', 'Location interne mensuelle · 140 936 €', 'Situation de travaux PC-07 · net 3,42 M€', 'Réception GR-2026-1093'],
    ledger: 'Grand livre', posted: 'Validée', checked: 'Contrôlée', draft: 'Brouillon',
    pnl: 'Résultat projet · NGP-T2', cats: ['Main-d’œuvre', 'Engins', 'Matériaux', 'Sous-traitance'], budget: 'Budget', actual: 'Réel',
  },
  people: {
    kicker: '08 · Personnes et organisation', title: ['Donnez des moyens', 'à vos équipes.'],
    lead: 'L’organisation, les collaborateurs et leur temps : présence quotidienne, congés et heures affectées aux projets ou centres de coûts, approuvés chaque mois et exportés pour la paie.',
    org: ['Demo Holding', 'Northgate Energy', 'Site NGP-T2', 'Siège'], teams: ['Construction', 'Ingénierie', 'HSE', 'Finance'],
    month: 'Présence · décembre', approve: 'Approuvé pour le mois', export: 'Éléments de paie · export CSV',
  },
  library: {
    kicker: '09 · Bibliothèque et workflows', title: ['Standardisez.', 'Automatisez. Déployez.'],
    lead: 'Formulaires, check-lists et circuits d’approbation sont conservés une fois dans la bibliothèque, adaptés par chaque société et utilisés dans les processus réels.',
    templates: ['Déclaration d’incident', 'Check-list d’inspection', 'Demande de matériel', 'Demande de congé', 'Entrée du journal de chantier', 'Causerie sécurité'],
    adapt: 'Adapté pour Northgate Energy', fields: ['Zone', 'Entreprise', 'Photo obligatoire en cas d’échec'], route: ['Chef d’équipe', 'Responsable HSE', 'Chef de projet'], used: 'Utilisé sur NGP-T2',
  },
  ask: {
    kicker: '10 · Ask PAX', title: ['L’intelligence', 'dans toute l’entreprise.'],
    lead: 'Ask PAX est conçu pour répondre à partir des données de votre propre entreprise, dans les droits de chacun. Il reste désactivé tant qu’il n’est pas prêt — nous ne montrons rien qu’il ne sache faire.',
    prompt: 'Quels projets risquent de dépasser leur budget ?', badge: 'Bientôt',
  },
  modules: {
    kicker: '11 · Plateforme modulaire', title: ['Commencez par l’essentiel.', 'Évoluez sans limites.'],
    lead: 'Choisissez des modules et voyez comment ils se connectent à PAX Core et entre eux. Les statuts sont ceux d’aujourd’hui.',
    counter: (m: number, c: number) => `${m} module${m > 1 ? 's' : ''} · ${c} connexion${c > 1 ? 's' : ''}`, reset: 'Effacer', core: 'PAX Core',
  },
  industries: {
    kicker: '12 · Industries', title: ['Conçue pour', 'les industries complexes.'],
    list: ['Pétrole et gaz', 'Pétrochimie', 'Raffineries', 'Énergie', 'Renouvelables', 'Entreprises EPC', 'Construction', 'Industrie manufacturière', 'Services industriels'],
    note: 'Là où de nombreuses sociétés, sites et disciplines doivent travailler sur une source unique.',
  },
  trust: {
    kicker: '13 · Confiance et maturité', title: ['Conçue pour', 'inspirer confiance.'],
    items: [
      ['Rôles et droits', 'Chaque action exige un droit ; rôles par société, site et projet.'],
      ['Piste d’audit', 'Qui a fait quoi et quand est enregistré pour chaque modification importante.'],
      ['Séparation des tâches', 'Approbation par une autre personne que l’auteur : pièces, taux, situations.'],
      ['Séparation des données', 'Les données de chaque société sont isolées ; l’isolation est testée à chaque version.'],
      ['Circuits d’approbation', 'Étapes par rôle, personne ou montant, avec délais et escalade.'],
      ['Trois langues', 'Persan, anglais et français, avec mise en page de droite à gauche complète.'],
    ],
    note: 'Conçue pour le RGPD. En développement : aucune certification n’est revendiquée.',
  },
  finale: { title: ['Une plateforme.', 'Toutes les possibilités.'], explore: 'Découvrir PAX', demo: 'Demander une démo', contact: 'Contacter l’équipe' },
};

const fa: Copy = {
  nav: ['فیلم', 'یکپارچه', 'کنترل پروژه', 'از طراحی تا تحویل', 'از کارگاه تا مدیریت', 'ایمنی و کیفیت', 'مالی', 'نیروی انسانی', 'کتابخانه', 'Ask PAX', 'ماژول‌ها', 'صنایع', 'اعتماد', 'پایان'],
  delivery: {
    kicker: '۰۴ · مهندسی، خرید و اجرا', title: ['از طراحی', 'تا تحویل.'],
    lead: 'نقشه‌ای که کارفرما تأیید کرده، مصالحی که لازم دارد از مسیر تأیید سفارش داده می‌شود و در کارگاه رسید می‌شود — هر گام یک سند در PAX.',
    steps: [
      ['فهرست مدارک', 'NGP-T2-30-PI-DWG-0412 · بازنگری C', 'مقایسه با بازنگری B'],
      ['ترانسمیتال TR-T2-0214', 'کد کارفرما ۱ · تأیید', 'پاسخ در درگاه بازبین'],
      ['درخواست خرید', 'شیر ۸ اینچ × ۴۸ · ۴۱۲٬۸۰۰ یورو', 'تأیید به‌دست کسی جز درخواست‌کننده'],
      ['PO-2026-0418', 'مسیر بر پایه‌ی مبلغ · ۴ مرحله', 'پس از تأیید قفل می‌شود'],
      ['رسید کالا', '۴۸ از ۴۸ رسید شد', 'کارت انبار با میانگین موزون'],
    ],
  },
  hse: {
    kicker: '۰۶ · ایمنی، بهداشت و کیفیت', title: ['از مردم محافظت کنید.', 'کیفیت را تضمین کنید.'],
    lead: 'هر رویداد روال خودش را می‌رود: حادثه تا بررسی و اقدام اصلاحی، بازرسی تا پذیرش یا عدم‌انطباق.',
    hse: ['گزارش حادثه', 'بررسی', 'اقدام‌های اصلاحی', 'اثربخشی تأیید شد'],
    qa: ['نقطه‌ی توقف ITP', 'درخواست بازرسی', 'عدم‌انطباق', 'پذیرفته شد · پیشرفت ثبت شد'],
    hseLabel: 'ایمنی', qaLabel: 'کیفیت',
  },
  finance: {
    kicker: '۰۷ · هوشمندی مالی', title: ['هر عملیات.', 'هر هزینه. به هم پیوسته.'],
    lead: 'کار تأییدشده سند می‌سازد: ساعت کار ماشین‌آلات اجاره‌ی داخلی ماهانه می‌شود، صورت‌وضعیت سند حسابداری می‌شود — با بررسی و ثبت به‌دست افراد متفاوت.',
    sources: ['گزارش روزانه · ساعت جرثقیل پذیرفته شد', 'اجاره‌ی داخلی ماهانه · ۱۴۰٬۹۳۶ یورو', 'صورت‌وضعیت PC-07 · خالص ۳٫۴۲ میلیون یورو', 'رسید کالا GR-2026-1093'],
    ledger: 'دفتر کل', posted: 'ثبت قطعی', checked: 'بررسی‌شده', draft: 'پیش‌نویس',
    pnl: 'سود و زیان پروژه · NGP-T2', cats: ['نیروی کار', 'ماشین‌آلات', 'مصالح', 'پیمانکاران'], budget: 'بودجه', actual: 'واقعی',
  },
  people: {
    kicker: '۰۸ · نیروی انسانی و سازمان', title: ['به نیروی کارتان', 'توان بدهید.'],
    lead: 'سازمان، کارکنان و زمانشان: حضور روزانه، مرخصی و ساعت‌های تخصیص‌یافته به پروژه یا مرکز هزینه، با تأیید ماهانه و خروجی برای حقوق.',
    org: ['Demo Holding', 'Northgate Energy', 'کارگاه NGP-T2', 'دفتر مرکزی'], teams: ['اجرا', 'مهندسی', 'ایمنی', 'مالی'],
    month: 'حضور و غیاب · آذر', approve: 'تأیید ماهانه انجام شد', export: 'ورودی حقوق · خروجی CSV',
  },
  library: {
    kicker: '۰۹ · کتابخانه و گردش کار', title: ['استاندارد کنید.', 'خودکار کنید. گسترش دهید.'],
    lead: 'فرم‌ها، چک‌لیست‌ها و مسیرهای تأیید یک بار در کتابخانه نگه‌داری می‌شوند، هر شرکت آن‌ها را تطبیق می‌دهد و در فرایندهای واقعی به کار می‌برد.',
    templates: ['گزارش حادثه', 'چک‌لیست بازرسی', 'درخواست مصالح', 'درخواست مرخصی', 'یادداشت روزنامه‌ی کارگاه', 'جلسه‌ی ایمنی پیش از کار'],
    adapt: 'تطبیق‌یافته برای Northgate Energy', fields: ['محدوده', 'پیمانکار', 'عکس در صورت رد الزامی'], route: ['سرپرست', 'مسئول ایمنی', 'مدیر پروژه'], used: 'در حال استفاده در NGP-T2',
  },
  ask: {
    kicker: '۱۰ · Ask PAX', title: ['هوشمندی', 'در سراسر سازمان.'],
    lead: 'Ask PAX طوری طراحی می‌شود که از داده‌ی خود شرکت و در حد دسترسی هر نفر پاسخ دهد. تا آماده نشود خاموش است — چیزی را که نمی‌تواند، نشان نمی‌دهیم.',
    prompt: 'کدام پروژه‌ها در خطر عبور از بودجه‌اند؟', badge: 'به‌زودی',
  },
  modules: {
    kicker: '۱۱ · پلتفرم ماژولار', title: ['با نیازتان شروع کنید.', 'بی‌محدودیت گسترش دهید.'],
    lead: 'ماژول‌ها را انتخاب کنید و ببینید چطور به هسته‌ی PAX و به یکدیگر وصل می‌شوند. وضعیت هر ماژول همان است که امروز هست.',
    counter: (m: number, c: number) => `${m.toLocaleString('fa-IR')} ماژول · ${c.toLocaleString('fa-IR')} اتصال`, reset: 'پاک کردن', core: 'PAX Core',
  },
  industries: {
    kicker: '۱۲ · صنایع', title: ['ساخته‌شده برای', 'صنایع پیچیده.'],
    list: ['نفت و گاز', 'پتروشیمی', 'پالایشگاه', 'انرژی', 'انرژی‌های تجدیدپذیر', 'پیمانکاران EPC', 'ساخت‌وساز', 'تولید', 'خدمات صنعتی'],
    note: 'جایی که شرکت‌ها، کارگاه‌ها و رشته‌های زیادی باید از یک منبع واحد کار کنند.',
  },
  trust: {
    kicker: '۱۳ · اعتماد و آمادگی سازمانی', title: ['ساخته‌شده', 'برای اعتماد.'],
    items: [
      ['نقش‌ها و دسترسی‌ها', 'هر کاری دسترسی می‌خواهد؛ نقش‌ها در سطح شرکت، کارگاه و پروژه.'],
      ['ردپای حسابرسی', 'چه کسی چه کاری را کی انجام داد، برای هر تغییر مهم ثبت می‌شود.'],
      ['تفکیک وظایف', 'تأیید به‌دست کسی جز نویسنده: سند، نرخ، صورت‌وضعیت.'],
      ['جداسازی داده‌ی شرکت‌ها', 'داده‌ی هر شرکت جداست؛ جداسازی در هر انتشار آزموده می‌شود.'],
      ['مسیرهای تأیید', 'مرحله‌ها بر پایه‌ی نقش، شخص یا مبلغ، با مهلت و ارجاع.'],
      ['سه زبان', 'فارسی، انگلیسی و فرانسوی، با چیدمان کامل راست‌به‌چپ.'],
    ],
    note: 'طراحی‌شده با رعایت GDPR. در حال توسعه: ادعای هیچ گواهی‌نامه‌ای نمی‌شود.',
  },
  finale: { title: ['یک پلتفرم.', 'همه‌ی امکان‌ها.'], explore: 'آشنایی با PAX', demo: 'درخواست دمو', contact: 'تماس با تیم ما' },
};

export const XPM: Record<Lang, Copy> = { en, fr, fa };
export const xpm = (lang: Lang) => XPM[lang];
