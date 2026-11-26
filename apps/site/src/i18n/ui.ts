/* Website UI strings (navigation, footer, home, common labels). Page content lives in src/content.
   French: navigation and home are translated; other pages fall back to English with a notice (SITEMAP §1). */
export const LANGS = ['fa', 'en', 'fr'] as const;
export type Lang = (typeof LANGS)[number];
export const DIR: Record<Lang, 'rtl' | 'ltr'> = { fa: 'rtl', en: 'ltr', fr: 'ltr' };
export const LANG_NAME: Record<Lang, string> = { fa: 'فارسی', en: 'English', fr: 'Français' };

type Item = { title: string; text: string };

const fa = {
  product: 'محصول', platform: 'پلتفرم', modules: 'ماژول‌ها', allModules: 'همه‌ی ماژول‌ها', solutions: 'راه‌حل‌ها', industries: 'صنایع',
  integrations: 'یکپارچگی', pricing: 'قیمت', resources: 'منابع', help: 'مرکز راهنما', docs: 'مستندات', security: 'امنیت',
  company: 'شرکت', about: 'درباره‌ی ما', contact: 'تماس', privacy: 'حریم خصوصی', terms: 'شرایط استفاده',
  login: 'ورود', bookDemo: 'درخواست دمو', trial: 'آزمایش رایگان', demo: 'دمو', menu: 'منو', language: 'زبان', theme: 'حالت نمایش',
  inDevelopment: 'در حال توسعه', available: 'در دسترس', learnMore: 'بیشتر بدانید', home: 'خانه',
  groups: { delivery: 'برنامه‌ریزی و اجرا', commercial: 'قرارداد و مالی', organisation: 'سازمان و منابع' },
  rights: 'همه‌ی حقوق محفوظ است.', previewNote: 'تصویر محصول از نسخه‌ی دموی واقعی با داده‌ی ساختگی، پس از Phase 8',
  formNote: 'ارسال فرم پس از راه‌اندازی سرویس (Phase 3) فعال می‌شود.', translationPending: '',
  problems: 'مشکلاتی که حل می‌کند', capabilities: 'قابلیت‌های اصلی', connects: 'ارتباط با ماژول‌های دیگر', who: 'برای چه کسانی',
  statusNote: 'این ماژول در PAX در حال ساخت است؛ قابلیت‌ها از نرم‌افزار فعلی تحلیل شده‌اند و پس از گذر از آزمون برابری «در دسترس» می‌شوند.',
  skip: 'رفتن به محتوای اصلی', mainNav: 'ناوبری اصلی', footerNav: 'نقشه‌ی سایت', openMenu: 'باز کردن منو', closeMenu: 'بستن منو',
  themeToggle: 'تغییر حالت روشن و تیره', light: 'روشن', dark: 'تیره', breadcrumb: 'مسیر صفحه', staging: 'نسخه‌ی آزمایشی؛ در موتورهای جست‌وجو فهرست نمی‌شود.',
  chooseLanguage: 'زبان را انتخاب کنید', platformOverview: 'نمای کلی پلتفرم', moduleCount: (n: string) => `${n} ماژول`,
  hero: {
    eyebrow: 'نرم‌افزار مدیریت پروژه و سازمان برای شرکت‌های ساخت',
    lead: 'کنترل پروژه، کارگاه، قرارداد، مالی، منابع انسانی و بیشتر؛ ماژول‌هایی که جدا کار می‌کنند و با هم یک سازمان را اداره می‌کنند.',
    primary: 'درخواست دمو', secondary: 'مرور ماژول‌ها',
  },
  values: [
    { title: 'یک منبع حقیقت', text: 'هر داده یک بار ثبت می‌شود و هر ماژول همان را می‌بیند؛ بدون فایل‌های موازی.' },
    { title: 'ماژولار، نه یکپارچه‌ی اجباری', text: 'از یک ماژول شروع کنید؛ هر ماژول بدون پروژه یا دفتر مرکزی هم کار می‌کند.' },
    { title: 'تأیید قابل اعتماد', text: 'مسیر تأیید، سقف اختیار و تفکیک وظایف در سرور اجرا می‌شود، نه فقط در صفحه.' },
    { title: 'فارسی و چندزبانه', text: 'راست‌به‌چپ کامل، تقویم شمسی و ارقام فارسی؛ انگلیسی و فرانسوی.' },
  ] as Item[],
  modulesTitle: 'دوازده ماژول در سه گروه', modulesLead: 'همه‌ی ماژول‌ها در حال ساخت‌اند و پس از گذر از آزمون برابری با نرم‌افزار فعلی عرضه می‌شوند.',
  previewTitle: 'نگاهی به رابط کاربری', previewLead: 'رابط روشن، فشرده و جدول‌محور با فارسی کامل. این تصویر طراحی است، نه محصول در حال اجرا.',
  previewBadge: 'پیش‌نمایش طراحی', previewCaption: 'پیش‌نمایش طراحی با داده‌ی ساختگی؛ محصول هنوز عرضه نشده است.',
  pillarsTitle: 'پلتفرمی که زیر همه‌ی ماژول‌هاست',
  pillars: [
    { title: 'Company Core', text: 'ساختار شرکت، واحدها، پروژه‌ها، کارکنان پایه و طرف‌های تجاری؛ همراه هر اشتراک.' },
    { title: 'گردش کار و سقف اختیار', text: 'مسیر تأیید قابل تنظیم، جانشینی و مهلت؛ سقف اختیار جدا از مجوز.' },
    { title: 'کنترل دسترسی', text: 'نقش در محدوده‌ی شرکت، شخصیت حقوقی یا پروژه؛ داده‌ی حساس فقط با مجوز صریح.' },
    { title: 'جداسازی شرکت‌ها', text: 'داده‌ی هر شرکت در سه لایه‌ی مستقل جدا می‌ماند.' },
    { title: 'امنیت', text: 'ورود دومرحله‌ای، رمزنگاری داده‌ی حساس و ردپای کامل تغییرات.' },
  ] as Item[],
  ctaTitle: 'PAX را با داده‌ی شرکت خودتان ببینید', ctaText: 'یک جلسه‌ی دمو بگیرید یا برای آزمایش رایگان درخواست بدهید.',
  modulesPageLead: 'هر ماژول جدا خریداری و استفاده می‌شود و با بقیه یکپارچه است.',
  previewPlaceholder: 'جای تصویر محصول', moduleCta: 'این ماژول را در دمو ببینید', moduleCtaText: 'دمو با داده‌ی ساختگی، یا جلسه با تیم ما.',
  pricesAtLaunch: 'قیمت هنگام عرضه اعلام می‌شود', plansFor: 'مناسب برای', talkToUs: 'گفت‌وگو با ما',
  form: {
    name: 'نام و نام خانوادگی', company: 'نام شرکت', email: 'ایمیل کاری', phone: 'تلفن', role: 'سمت', size: 'تعداد کارکنان',
    message: 'پیام', interest: 'ماژول‌های مورد علاقه', submit: 'ارسال', required: 'فیلدهای ستاره‌دار الزامی‌اند.',
    sizes: ['۱ تا ۱۰', '۱۱ تا ۵۰', '۵۱ تا ۲۰۰', 'بیش از ۲۰۰'], choose: 'انتخاب کنید',
  },
  preview: {
    kpis: [['پروژه‌های فعال', '۵', '۱ پروژه متوقف'], ['پیشرفت سبد', '۴۹٫۷٪', 'برنامه ۵۳٫۲٪'], ['موجودی نقد', '۳۱۲٫۴ میلیارد', 'ریال'], ['تأییدهای در انتظار', '۱۴', '۶ مورد منتظر شما']],
    tableTitle: 'اسناد و پرداخت‌ها', cols: ['شماره', 'طرف حساب', 'مبلغ (ریال)', 'وضعیت'],
    rows: [['PV-1405-0231', 'قالب‌بندی نمونه', '۳۴٬۳۵۹٬۰۰۰٬۰۰۰', 'pending'], ['RV-1405-0118', 'سازمان راه نمونه', '۲۹٬۸۴۷٬۰۰۰٬۰۰۰', 'posted'], ['PI-1405-0304', 'مهندسین مشاور نمونه', '۱۴٬۵۰۹٬۰۰۰٬۰۰۰', 'approved'], ['PV-1405-0229', 'قالب‌بندی نمونه', '۱٬۶۴۸٬۰۰۰٬۰۰۰', 'draft']],
    status: { pending: 'در گردش تأیید', posted: 'ثبت قطعی', approved: 'تأییدشده', draft: 'پیش‌نویس' },
    projectTitle: 'برج اداری نمونه', progress: 'پیشرفت', company: 'شرکت نمونه‌ی الف', pct: '۶۲٫۴٪',
    nav: { search: 'جست‌وجو', tasks: 'کارهای من', approvals: 'کارتابل تأیید' },
  },
};
type Strings = typeof fa;

const en: Strings = {
  product: 'Product', platform: 'Platform', modules: 'Modules', allModules: 'All modules', solutions: 'Solutions', industries: 'Industries',
  integrations: 'Integrations', pricing: 'Pricing', resources: 'Resources', help: 'Help Center', docs: 'Documentation', security: 'Security',
  company: 'Company', about: 'About', contact: 'Contact', privacy: 'Privacy', terms: 'Terms',
  login: 'Log in', bookDemo: 'Book a demo', trial: 'Free trial', demo: 'Demo', menu: 'Menu', language: 'Language', theme: 'Theme',
  inDevelopment: 'In development', available: 'Available', learnMore: 'Learn more', home: 'Home',
  groups: { delivery: 'Planning & delivery', commercial: 'Contracts & finance', organisation: 'Organisation & resources' },
  rights: 'All rights reserved.', previewNote: 'Product preview from the real demo tenant with synthetic data, after Phase 8',
  formNote: 'Submissions open once the service is live (Phase 3).', translationPending: '',
  problems: 'Problems it solves', capabilities: 'Key capabilities', connects: 'Works with', who: 'Built for',
  statusNote: 'This module is being built in PAX; capabilities come from the analysed current software and become “Available” after its parity test.',
  skip: 'Skip to main content', mainNav: 'Main navigation', footerNav: 'Site map', openMenu: 'Open menu', closeMenu: 'Close menu',
  themeToggle: 'Switch light / dark', light: 'Light', dark: 'Dark', breadcrumb: 'Breadcrumb', staging: 'Staging version; not indexed by search engines.',
  chooseLanguage: 'Choose your language', platformOverview: 'Platform overview', moduleCount: (n: string) => `${n} modules`,
  hero: {
    eyebrow: 'Project and enterprise management for construction companies',
    lead: 'Project controls, site, contracts, finance, HR and more: modules that work on their own and together run the whole company.',
    primary: 'Book a demo', secondary: 'Explore modules',
  },
  values: [
    { title: 'One source of truth', text: 'Data is entered once and every module reads the same record; no parallel spreadsheets.' },
    { title: 'Modular, not monolithic', text: 'Start with one module; every module works without a project or a head office.' },
    { title: 'Approvals you can trust', text: 'Approval routes, authority limits and separation of duties are enforced on the server, not just on screen.' },
    { title: 'Bilingual by design', text: 'Full right-to-left Persian with the Solar Hijri calendar, plus English and French.' },
  ],
  modulesTitle: 'Twelve modules in three groups', modulesLead: 'Every module is being built and is released after passing its parity test against the current software.',
  previewTitle: 'A look at the interface', previewLead: 'A calm, dense, table-centric interface in both directions. This is a design preview, not the running product.',
  previewBadge: 'Design preview', previewCaption: 'Design preview with synthetic data; the product is not yet released.',
  pillarsTitle: 'The platform under every module',
  pillars: [
    { title: 'Company Core', text: 'Company structure, units, projects, basic people records and business partners; included with every subscription.' },
    { title: 'Workflow & approval authority', text: 'Configurable approval routes with delegation and deadlines; authority limits separate from permissions.' },
    { title: 'Access control', text: 'Roles scoped to company, legal entity or project; sensitive data only with explicit permission.' },
    { title: 'Tenant isolation', text: 'Each company’s data is separated in three independent layers.' },
    { title: 'Security', text: 'Multi-factor sign-in, field-level encryption of sensitive data and a full audit trail.' },
  ],
  ctaTitle: 'See PAX with your own company’s data', ctaText: 'Book a guided demo or request a free trial.',
  modulesPageLead: 'Every module is bought and used on its own and connects to the others.',
  previewPlaceholder: 'Product preview placeholder', moduleCta: 'See this module in a demo', moduleCtaText: 'A demo with synthetic data, or a session with our team.',
  pricesAtLaunch: 'Price announced at launch', plansFor: 'For', talkToUs: 'Talk to us',
  form: {
    name: 'Full name', company: 'Company name', email: 'Work e-mail', phone: 'Phone', role: 'Role', size: 'Company size',
    message: 'Message', interest: 'Modules of interest', submit: 'Send', required: 'Fields marked with an asterisk are required.',
    sizes: ['1–10', '11–50', '51–200', 'More than 200'], choose: 'Choose…',
  },
  preview: {
    kpis: [['Active projects', '5', '1 on hold'], ['Portfolio progress', '49.7%', 'plan 53.2%'], ['Cash position', '312.4bn', 'IRR'], ['Pending approvals', '14', '6 waiting for you']],
    tableTitle: 'Vouchers & payments', cols: ['Number', 'Counterparty', 'Amount (IRR)', 'Status'],
    rows: [['PV-1405-0231', 'Sample Formwork Co.', '34,359,000,000', 'pending'], ['RV-1405-0118', 'Sample Roads Authority', '29,847,000,000', 'posted'], ['PI-1405-0304', 'Sample Engineering Consultants', '14,509,000,000', 'approved'], ['PV-1405-0229', 'Sample Formwork Co.', '1,648,000,000', 'draft']],
    status: { pending: 'In approval', posted: 'Posted', approved: 'Approved', draft: 'Draft' },
    projectTitle: 'Sample Office Tower', progress: 'Progress', company: 'Sample Co. A', pct: '62.4%',
    nav: { search: 'Search', tasks: 'My tasks', approvals: 'Approvals' },
  },
};

const fr: Strings = {
  ...en,
  product: 'Produit', platform: 'Plateforme', modules: 'Modules', allModules: 'Tous les modules', solutions: 'Solutions', industries: 'Secteurs',
  integrations: 'Intégrations', pricing: 'Tarifs', resources: 'Ressources', help: 'Centre d’aide', docs: 'Documentation', security: 'Sécurité',
  company: 'Entreprise', about: 'À propos', contact: 'Contact', privacy: 'Confidentialité', terms: 'Conditions',
  login: 'Se connecter', bookDemo: 'Demander une démo', trial: 'Essai gratuit', demo: 'Démo', menu: 'Menu', language: 'Langue', theme: 'Thème',
  inDevelopment: 'En développement', available: 'Disponible', learnMore: 'En savoir plus', home: 'Accueil',
  groups: { delivery: 'Planification et exécution', commercial: 'Contrats et finance', organisation: 'Organisation et ressources' },
  rights: 'Tous droits réservés.', previewNote: 'Aperçu du produit issu du vrai tenant de démonstration, après la phase 8',
  formNote: 'Les envois seront ouverts dès la mise en service (phase 3).', translationPending: 'Traduction à venir — contenu affiché en anglais.',
  problems: 'Problèmes résolus', capabilities: 'Fonctionnalités clés', connects: 'Fonctionne avec', who: 'Conçu pour',
  statusNote: 'Ce module est en cours de construction dans PAX ; il deviendra « Disponible » après son test de parité.',
  skip: 'Aller au contenu principal', mainNav: 'Navigation principale', footerNav: 'Plan du site', openMenu: 'Ouvrir le menu', closeMenu: 'Fermer le menu',
  themeToggle: 'Basculer clair / sombre', light: 'Clair', dark: 'Sombre', breadcrumb: 'Fil d’Ariane', staging: 'Version de test ; non indexée par les moteurs de recherche.',
  chooseLanguage: 'Choisissez votre langue', platformOverview: 'Vue d’ensemble de la plateforme', moduleCount: (n: string) => `${n} modules`,
  hero: {
    eyebrow: 'Gestion de projets et d’entreprise pour les sociétés de construction',
    lead: 'Contrôle de projet, chantier, contrats, finance, RH et plus : des modules autonomes qui, ensemble, pilotent toute l’entreprise.',
    primary: 'Demander une démo', secondary: 'Découvrir les modules',
  },
  values: [
    { title: 'Une source unique de vérité', text: 'Chaque donnée est saisie une fois et tous les modules lisent le même enregistrement.' },
    { title: 'Modulaire, pas monolithique', text: 'Commencez par un module ; chaque module fonctionne sans projet ni siège.' },
    { title: 'Des validations fiables', text: 'Circuits de validation, plafonds d’autorité et séparation des tâches appliqués côté serveur.' },
    { title: 'Multilingue par conception', text: 'Persan de droite à gauche avec le calendrier solaire hégirien, anglais et français.' },
  ],
  modulesTitle: 'Douze modules en trois groupes', modulesLead: 'Chaque module est en construction et sera publié après son test de parité avec le logiciel actuel.',
  previewTitle: 'Un aperçu de l’interface', previewLead: 'Une interface sobre, dense et centrée sur les tableaux. Il s’agit d’un aperçu de conception, pas du produit en service.',
  previewBadge: 'Aperçu de conception', previewCaption: 'Aperçu de conception avec des données fictives ; le produit n’est pas encore publié.',
  pillarsTitle: 'La plateforme sous chaque module',
  pillars: [
    { title: 'Company Core', text: 'Structure de l’entreprise, unités, projets, personnes et partenaires ; inclus dans chaque abonnement.' },
    { title: 'Workflow et plafonds d’autorité', text: 'Circuits de validation configurables, délégation et délais ; plafonds distincts des permissions.' },
    { title: 'Contrôle d’accès', text: 'Rôles limités à l’entreprise, à l’entité juridique ou au projet ; données sensibles sur autorisation explicite.' },
    { title: 'Isolation des clients', text: 'Les données de chaque entreprise sont séparées sur trois couches indépendantes.' },
    { title: 'Sécurité', text: 'Authentification multifacteur, chiffrement des données sensibles et journal d’audit complet.' },
  ],
  ctaTitle: 'Découvrez PAX avec les données de votre entreprise', ctaText: 'Réservez une démo guidée ou demandez un essai gratuit.',
  modulesPageLead: 'Chaque module s’achète et s’utilise seul et se connecte aux autres.',
  pricesAtLaunch: 'Prix annoncé au lancement', plansFor: 'Pour', talkToUs: 'Nous contacter',
  preview: {
    kpis: [['Projets actifs', '5', '1 en pause'], ['Avancement du portefeuille', '49,7 %', 'prévu 53,2 %'], ['Trésorerie', '312,4 Md', 'IRR'], ['Validations en attente', '14', '6 vous attendent']],
    tableTitle: 'Pièces et paiements', cols: ['Numéro', 'Tiers', 'Montant (IRR)', 'Statut'],
    rows: [['PV-1405-0231', 'Sample Formwork Co.', '34 359 000 000', 'pending'], ['RV-1405-0118', 'Sample Roads Authority', '29 847 000 000', 'posted'], ['PI-1405-0304', 'Sample Engineering Consultants', '14 509 000 000', 'approved'], ['PV-1405-0229', 'Sample Formwork Co.', '1 648 000 000', 'draft']],
    status: { pending: 'En validation', posted: 'Comptabilisé', approved: 'Validé', draft: 'Brouillon' },
    projectTitle: 'Sample Office Tower', progress: 'Avancement', company: 'Sample Co. A', pct: '62,4 %',
    nav: { search: 'Rechercher', tasks: 'Mes tâches', approvals: 'Validations' },
  },
};

export const UI: Record<Lang, Strings> = { fa, en, fr };

/** Pick a localised value; French falls back to English. */
export function pick<T>(v: { fa: T; en: T; fr?: T }, lang: Lang): T {
  return lang === 'fr' ? (v.fr ?? v.en) : v[lang];
}

/** Path of a page in a language: path('fa', 'modules/site') → '/fa/modules/site/'. */
export function path(lang: Lang, rest = ''): string {
  return `/${lang}/${rest ? `${rest.replace(/^\/|\/$/g, '')}/` : ''}`;
}
