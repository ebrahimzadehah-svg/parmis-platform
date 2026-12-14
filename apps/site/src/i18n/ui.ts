/* Website UI strings in the three site languages (docs/website/LOCALIZATION_GUIDE.md). Page bodies live in
   src/content (catalog.ts, site-pages.ts, module-pages/). French is a full translation; no fallback. */
import { LANGS, type Lang, type T } from '../content/types';

export { LANGS };
export type { Lang };
export const DIR: Record<Lang, 'rtl' | 'ltr'> = { fa: 'rtl', en: 'ltr', fr: 'ltr' };
/** native names; shown with lang= on every page */
export const LANG_NAME: Record<Lang, string> = { fa: 'فارسی', en: 'English', fr: 'Français' };
export const LANG_CODE: Record<Lang, string> = { fa: 'FA', en: 'EN', fr: 'FR' };
export const OG_LOCALE: Record<Lang, string> = { fa: 'fa_IR', en: 'en_GB', fr: 'fr_FR' };

/** '/fa/modules/site/' — always with a trailing slash (astro.config trailingSlash: 'always'). */
export const path = (lang: Lang, rest = '') => `/${lang}/${rest ? `${rest.replace(/^\/|\/$/g, '')}/` : ''}`;
export const pick = (v: T, lang: Lang) => v[lang];
/** digits in the reader's script */
export const n = (v: number, lang: Lang) => new Intl.NumberFormat(lang === 'fa' ? 'fa-IR' : lang === 'fr' ? 'fr-FR' : 'en-GB').format(v);

const en = {
  skip: 'Skip to main content', homeLabel: 'Home', breadcrumb: 'Breadcrumb',
  nav: {
    main: 'Main navigation', product: 'Product', platform: 'Platform', solutions: 'Solutions', industries: 'Industries', pricing: 'Pricing',
    resources: 'Resources', modules: 'Modules', allModules: 'View all modules', earlyAccess: 'Early access', demo: 'Request a Demo', signIn: 'Sign in',
    menu: 'Menu', close: 'Close menu', language: 'Language', startNote: 'Start with one module. Add more at any time.',
    statusNote: 'Modules with working screens are in development; the others are planned.', roadmap: 'Roadmap & status', integrations: 'Integrations',
    help: 'Help centre', docs: 'Documentation', security: 'Security', about: 'About', contact: 'Contact',
  },
  cta: { explore: 'Explore the Platform', demo: 'Request a Demo', early: 'Join Early Access', learn: 'Learn more' },
  preview: { label: 'Concept preview', caption: 'Concept preview with synthetic data. PAX is in development; this is not the running product.' },
  status: { legend: 'Status labels', designed: 'Designed — in development' },
  footer: {
    tagline: 'Unified Enterprise Management Platform', acronym: 'Platform for Administration & eXecution', product: 'Product', company: 'Company',
    resources: 'Resources', legal: 'Legal', note: 'PAX is in development. No module is available yet; each page shows its status. Product images are concept previews with synthetic data. Designed for GDPR; no certification is claimed.',
    rights: 'All rights reserved.', staging: 'Staging version — not indexed by search engines.',
  },
  forms: {
    disabled: 'This form is not active yet. Nothing is sent or stored. It will open when PAX starts early access.',
    name: 'Full name', email: 'Work email', company: 'Company', size: 'Company size', role: 'Role', interest: 'Modules of interest', message: 'Message',
    sizes: ['1–50', '51–250', '251–1,000', '1,000+'], submitDemo: 'Request a Demo', submitEarly: 'Join Early Access', submitContact: 'Send message',
    titleDemo: 'Request a Demo', titleEarly: 'Join Early Access', titleContact: 'Contact us',
  },
  home: {
    title: 'PAX — Unified Enterprise Management Platform',
    description: 'PAX connects finance, people, procurement, safety and projects in one modular enterprise platform. Start with one module and add more as you grow.',
    hero: {
      eyebrow: 'From Strategy to Execution.', status: 'In development · Early-access list',
      title: 'Your Business, Working as One.',
      lead: 'Connect people, projects, finance and operations in one intelligent, modular enterprise platform. Start with what you need and scale as your business grows.',
      facts: ['PAX Core included', 'Works with or without projects', 'Multilingual by design'],
    },
    film: {
      label: 'PAX product film', play: 'Play', pause: 'Pause', replay: 'Replay', sound: 'Sound', soundOn: 'Sound on', soundOff: 'Sound off', playFilm: 'Play the film', enter: 'Enter the site', timeline: 'Film timeline', of: 'of', volume: 'Volume', fullscreen: 'Full screen', exitFullscreen: 'Exit full screen', loading: 'Loading the film…', error: 'The film could not be loaded.', retry: 'Try again',
      caption: 'Product film · 68 s · real PAX screens with synthetic demonstration data · original music',
      summary: 'A teal beam draws the PAX logo: Complex projects. One platform. Engineering: a document register, two revisions of a drawing compared, a client markup and a transmittal approved with code 1. Procurement: a requisition is typed, the purchase order passes its approval route and is locked, goods are received. Project controls: a Gantt chart with the critical path; a progress update from site is approved and the schedule and S-curve move. A daily report is submitted from a phone. Finance: the crane hours flow into the monthly internal hire, posted as a voucher, and the project P&L updates. PAX Core appears at the centre with every module around it and the data flowing between them. Closing line: Complex Projects. One Platform. Built for the way enterprises work.',
    },
    intro: {
      kicker: 'One platform', title: 'One Foundation for Your Entire Business.',
      lead: 'PAX is a modular enterprise platform. PAX Core holds your company structure; each module adds a business capability; modules are designed to hand data to each other instead of passing spreadsheets.',
      story: [
        { step: 'Strategy', text: 'Objectives and policies', mod: 'company-management' },
        { step: 'Plan', text: 'Budgets, schedules and purchase plans', mod: 'project-controls' },
        { step: 'Execute', text: 'Requests, reports, people and assets', mod: 'procurement' },
        { step: 'Report', text: 'Ledger and management dashboards', mod: 'finance' },
      ],
    },
    challenges: {
      kicker: 'Why PAX', title: 'Built for how companies actually run.', lead: 'Most companies run on disconnected tools. PAX is designed to close the gaps between them, one module at a time.',
      colA: 'The challenge', colB: 'How PAX is designed to handle it',
      rows: [
        { pain: 'The same data is typed again in every department.', title: 'Enter Once. Use Everywhere.', text: 'Designed so every record has one owner module and the others reference it: an approved report, payroll run or invoice reaches the modules that need it.' },
        { pain: 'Approvals wait in inboxes and chat threads.', title: 'Approvals Without Bottlenecks.', text: 'One workflow engine, designed for every module: routing, delegation, deadlines, escalation and approval-authority limits.' },
        { pain: 'Big-bang software projects that make you buy everything.', title: 'Start Small. Scale as You Grow.', text: 'Start with one module on PAX Core. Add more when you are ready; data is designed to connect as each module is switched on.' },
        { pain: 'Business software that assumes everything is a project.', title: 'One Foundation for Your Entire Business.', text: 'Factories, power plants, warehouses, branches and projects each have their place, grouped in portfolios when you need them; no project and no head office required.' },
        { pain: 'Everyone sees everything, or nothing.', title: 'The Right Access for Every Role.', text: 'Roles designed with a scope per grant (company, legal entity, site or plant, project or own records) and separation of duties.' },
        { pain: 'Sensitive data mixed with other customers’ data.', title: 'Your Data. Always Yours.', text: 'Designed so each company works in its own isolated workspace. PAX staff get no default access: support access is requested, time-limited and recorded.' },
        { pain: 'Teams that work in more than one language and calendar.', title: 'Multilingual by Design', text: 'Persian, English and French as equals, right-to-left and left-to-right, Solar Hijri and Gregorian dates; built to add more languages.' },
      ],
    },
    tour: { kicker: 'Product', title: 'One consistent workspace for every module.', lead: 'The same navigation, tables, approvals and records everywhere, whether you use one module or twenty.' },
    eco: {
      kicker: 'Module ecosystem', title: 'Connected by Design.',
      lead: 'PAX Core sits at the centre. Each module works on its own and connects to the others when you add them. Hover, focus or select a module to see what it connects to.',
      explore: 'Explore connections', build: 'Build your setup', modeLabel: 'Ecosystem mode',
      coreText: 'Company profile and legal entities, units and locations, people, business partners, an optional project register, roles and permissions. Included with every module.',
      coreTag: 'Included · not sold separately', connects: 'Connects with', status: 'Status', scope: 'Scope', open: 'Open module page',
      legendEvent: 'Event flow (designed)', legendLink: 'Optional connection', legendCore: 'Built on PAX Core', legend: 'Legend',
      setup: 'Your setup', setupHint: 'Select modules to add them. Connections switch on when both sides are active.', presets: 'Try', active: 'active connections',
      none: 'Add a second module to see data flow between them.', reset: 'Reset', live: '{m} modules plus PAX Core · {c} active connections',
      principles: [
        { title: 'Start with one', text: 'Any module runs on PAX Core alone.' },
        { title: 'Add more', text: 'Switch modules on as you grow.' },
        { title: 'Upgrade any time', text: 'Designed so your data stays where it is.' },
        { title: 'No project required', text: '18 of 20 modules are designed to work company-wide.' },
      ],
    },
    flows: { kicker: 'Cross-module integration', title: 'Data moves when work moves.', lead: 'Three of the flows designed in the PAX architecture. Each step is an automatic hand-off between modules, not an export or a re-typed spreadsheet.', tabLabel: 'Integration flows', lane: 'Flow' },
    platform: { kicker: 'Platform', title: 'The capabilities every module shares.', lead: 'Workflow, permissions, audit and languages are part of the platform, so they behave the same in every module.' },
    industries: { kicker: 'Industries', title: 'For project-based and non-project companies alike.', lead: 'Engineering, construction, manufacturing, energy, services and more. Typical starting points, not requirements:', start: 'Typical start', projectBased: 'Project-based', nonProject: 'No projects needed' },
    status: { kicker: 'Honest status', title: 'Where PAX is today.', lead: 'PAX is being built step by step: the platform foundation and PAX Projects first. A module is marked Available only when customers can use it.', link: 'Roadmap & status' },
    cta: { title: 'See PAX before it launches.', lead: 'Request a guided walkthrough of the design, or join the early-access list to follow each module as it becomes available.' },
  },
  modules: {
    title: 'Modules', description: 'Twenty PAX modules on one foundation: finance, sales, inventory, manufacturing, power, projects, HSEQ and more. Start with one, grow later. Statuses shown.',
    lead: 'Twenty business modules on one shared foundation, PAX Core. Each module works on its own; together they share data through designed connections.',
  },
  module: {
    why: 'Why', challenges: 'The challenge → how it is designed', features: 'Capabilities', interface: 'Interface', workflows: 'Workflows', reports: 'Reports',
    integrations: 'Integrations', integrationsLead: 'Every connection is optional. Without the other module, enter or import the data directly.',
    automatic: 'Automatic hand-off', optional: 'Optional connection', uses: 'Use cases by industry', withModules: 'Typical companions',
    security: 'Security & permissions', securityLead: 'Designed controls on the PAX permission model, shown as design, not as certified features.',
    faq: 'Questions', related: 'Related modules', who: 'For', standalone: 'On its own', scope: 'Scope', status: 'Status',
    ctaTitle: 'See {m} before it launches.', ctaLead: 'Request a walkthrough of the design, or join the early-access list to hear when it becomes available.',
  },
  notFound: {
    title: 'Page not found', lead: 'This page does not exist or has moved. These pages may help:', code: 'Error 404',
  },
  chooseLanguage: 'Choose your language',
};
export type Strings = typeof en;

const fr: Strings = {
  skip: 'Aller au contenu principal', homeLabel: 'Accueil', breadcrumb: 'Fil d’Ariane',
  nav: {
    main: 'Navigation principale', product: 'Produit', platform: 'Plateforme', solutions: 'Solutions', industries: 'Secteurs', pricing: 'Tarifs',
    resources: 'Ressources', modules: 'Modules', allModules: 'Voir tous les modules', earlyAccess: 'Accès anticipé', demo: 'Demander une démo', signIn: 'Se connecter',
    menu: 'Menu', close: 'Fermer le menu', language: 'Langue', startNote: 'Commencez par un module. Ajoutez-en à tout moment.',
    statusNote: 'Les modules dont les écrans fonctionnent sont en développement ; les autres sont planifiés.', roadmap: 'Feuille de route et statut', integrations: 'Intégrations',
    help: 'Centre d’aide', docs: 'Documentation', security: 'Sécurité', about: 'À propos', contact: 'Contact',
  },
  cta: { explore: 'Découvrir la plateforme', demo: 'Demander une démo', early: 'Rejoindre l’accès anticipé', learn: 'En savoir plus' },
  preview: { label: 'Aperçu conceptuel', caption: 'Aperçu conceptuel avec des données fictives. PAX est en développement ; ce n’est pas le produit en fonctionnement.' },
  status: { legend: 'Libellés de statut', designed: 'Conçu — en développement' },
  footer: {
    tagline: 'Plateforme unifiée de gestion d’entreprise', acronym: 'Platform for Administration & eXecution', product: 'Produit', company: 'Entreprise',
    resources: 'Ressources', legal: 'Informations légales', note: 'PAX est en développement. Aucun module n’est encore disponible ; chaque page indique son statut. Les images produit sont des aperçus conceptuels avec des données fictives. Conçu dans le respect du RGPD ; aucune certification n’est revendiquée.',
    rights: 'Tous droits réservés.', staging: 'Version de préproduction — non indexée par les moteurs de recherche.',
  },
  forms: {
    disabled: 'Ce formulaire n’est pas encore actif. Rien n’est envoyé ni enregistré. Il ouvrira au lancement de l’accès anticipé.',
    name: 'Nom complet', email: 'E-mail professionnel', company: 'Entreprise', size: 'Taille de l’entreprise', role: 'Fonction', interest: 'Modules qui vous intéressent', message: 'Message',
    sizes: ['1 à 50', '51 à 250', '251 à 1 000', 'Plus de 1 000'], submitDemo: 'Demander une démo', submitEarly: 'Rejoindre l’accès anticipé', submitContact: 'Envoyer le message',
    titleDemo: 'Demander une démo', titleEarly: 'Rejoindre l’accès anticipé', titleContact: 'Nous contacter',
  },
  home: {
    title: 'PAX — Plateforme unifiée de gestion d’entreprise',
    description: 'PAX relie finance, RH, achats, sécurité et projets dans une plateforme d’entreprise modulaire. Commencez par un module, ajoutez-en au fil de votre croissance.',
    hero: {
      eyebrow: 'De la stratégie à l’exécution.', status: 'En développement · Liste d’accès anticipé',
      title: 'Votre entreprise, unie et connectée.',
      lead: 'Reliez équipes, projets, finance et opérations dans une plateforme d’entreprise intelligente et modulaire. Commencez par l’essentiel, puis évoluez au rythme de votre croissance.',
      facts: ['PAX Core inclus', 'Avec ou sans projets', 'Multilingue dès la conception'],
    },
    film: {
      label: 'Film produit PAX', play: 'Lecture', pause: 'Pause', replay: 'Revoir', sound: 'Son', soundOn: 'Son activé', soundOff: 'Son coupé', playFilm: 'Lire le film', enter: 'Entrer sur le site', timeline: 'Progression du film', of: 'sur', volume: 'Volume', fullscreen: 'Plein écran', exitFullscreen: 'Quitter le plein écran', loading: 'Chargement du film…', error: 'Le film n’a pas pu être chargé.', retry: 'Réessayer',
      caption: 'Film produit · 68 s · écrans réels de PAX, données de démonstration fictives · musique originale · en anglais',
      summary: 'Un faisceau turquoise dessine le logo PAX : projets complexes, une seule plateforme. Ingénierie : registre des documents, comparaison de deux révisions d’un plan, annotation du client, transmission approuvée en code 1. Achats : demande d’achat saisie, commande validée par son circuit d’approbation puis verrouillée, réception des marchandises. Pilotage de projet : diagramme de Gantt avec chemin critique ; un avancement venu du chantier est approuvé et le planning et la courbe en S évoluent. Un rapport journalier est envoyé depuis un téléphone. Finance : les heures de grue alimentent la location interne mensuelle, comptabilisée en pièce, et le résultat du projet se met à jour. PAX Core apparaît au centre, entouré de tous les modules et des données qui circulent entre eux.',
    },
    intro: {
      kicker: 'Une plateforme', title: 'Un socle unique pour toute votre entreprise.',
      lead: 'PAX est une plateforme d’entreprise modulaire. PAX Core porte la structure de votre entreprise ; chaque module ajoute une capacité métier ; les modules sont conçus pour se transmettre les données au lieu de s’échanger des tableurs.',
      story: [
        { step: 'Stratégie', text: 'Objectifs et politiques', mod: 'company-management' },
        { step: 'Planification', text: 'Budgets, plannings et plans d’achat', mod: 'project-controls' },
        { step: 'Exécution', text: 'Demandes, rapports, équipes et actifs', mod: 'procurement' },
        { step: 'Reporting', text: 'Comptabilité et tableaux de bord de direction', mod: 'finance' },
      ],
    },
    challenges: {
      kicker: 'Pourquoi PAX', title: 'Pensé pour le fonctionnement réel des entreprises.', lead: 'La plupart des entreprises travaillent avec des outils déconnectés. PAX est conçu pour combler ces écarts, un module à la fois.',
      colA: 'Le problème', colB: 'Comment PAX est conçu pour y répondre',
      rows: [
        { pain: 'Les mêmes données sont ressaisies dans chaque service.', title: 'Saisir une fois. Utiliser partout.', text: 'Conçu pour que chaque donnée ait un module propriétaire et que les autres y fassent référence : un rapport, une paie ou une facture validés parviennent aux modules qui en ont besoin.' },
        { pain: 'Les validations attendent dans les boîtes mail et les messageries.', title: 'Des validations sans goulets d’étranglement.', text: 'Un moteur de workflow unique, conçu pour tous les modules : circuit, délégation, délais, escalade et plafonds de validation.' },
        { pain: 'Des projets logiciels « big bang » qui imposent de tout acheter.', title: 'Commencez petit. Grandissez à votre rythme.', text: 'Commencez par un module sur PAX Core. Ajoutez-en quand vous êtes prêt ; les données sont conçues pour se connecter à chaque activation.' },
        { pain: 'Des logiciels qui supposent que tout est un projet.', title: 'Un socle unique pour toute votre entreprise.', text: 'Usines, centrales, entrepôts, agences et projets ont chacun leur place, regroupés en portefeuilles si besoin ; ni projet ni siège obligatoires.' },
        { pain: 'Tout le monde voit tout, ou rien.', title: 'Le bon accès pour chaque rôle.', text: 'Des rôles conçus avec un périmètre par autorisation (entreprise, entité juridique, site ou centrale, projet ou ses propres données) et la séparation des tâches.' },
        { pain: 'Des données sensibles mélangées à celles d’autres clients.', title: 'Vos données. Toujours à vous.', text: 'Conçu pour que chaque entreprise travaille dans son propre espace isolé. Les équipes PAX n’ont aucun accès par défaut : l’accès support est demandé, limité dans le temps et tracé.' },
        { pain: 'Des équipes qui travaillent en plusieurs langues et calendriers.', title: 'Multilingue dès la conception', text: 'Persan, anglais et français à égalité, de droite à gauche comme de gauche à droite, calendriers hégirien solaire et grégorien ; prêt pour d’autres langues.' },
      ],
    },
    tour: { kicker: 'Produit', title: 'Un espace de travail cohérent pour chaque module.', lead: 'La même navigation, les mêmes tableaux, validations et fiches partout, que vous utilisiez un module ou vingt.' },
    eco: {
      kicker: 'Écosystème de modules', title: 'Connecté par conception.',
      lead: 'PAX Core est au centre. Chaque module fonctionne seul et se connecte aux autres lorsque vous les ajoutez. Survolez, sélectionnez ou atteignez un module au clavier pour voir ses connexions.',
      explore: 'Explorer les connexions', build: 'Composer votre offre', modeLabel: 'Mode de l’écosystème',
      coreText: 'Profil de l’entreprise et entités juridiques, unités et sites, personnes, partenaires commerciaux, registre de projets facultatif, rôles et autorisations. Inclus avec chaque module.',
      coreTag: 'Inclus · non vendu séparément', connects: 'Se connecte à', status: 'Statut', scope: 'Périmètre', open: 'Voir la page du module',
      legendEvent: 'Flux d’événements (conçu)', legendLink: 'Connexion facultative', legendCore: 'Bâti sur PAX Core', legend: 'Légende',
      setup: 'Votre composition', setupHint: 'Sélectionnez des modules pour les ajouter. Une connexion s’active quand les deux modules sont actifs.', presets: 'Essayez', active: 'connexions actives',
      none: 'Ajoutez un second module pour voir circuler les données.', reset: 'Réinitialiser', live: '{m} modules plus PAX Core · {c} connexions actives',
      principles: [
        { title: 'Commencer par un', text: 'Chaque module fonctionne avec PAX Core seul.' },
        { title: 'En ajouter', text: 'Activez des modules au fil de votre croissance.' },
        { title: 'Évoluer à tout moment', text: 'Conçu pour que vos données restent en place.' },
        { title: 'Aucun projet requis', text: '18 modules sur 20 sont conçus pour l’échelle de l’entreprise.' },
      ],
    },
    flows: { kicker: 'Intégration entre modules', title: 'Les données avancent avec le travail.', lead: 'Trois des flux conçus dans l’architecture de PAX. Chaque étape est un transfert automatique entre modules, pas un export ni un tableur ressaisi.', tabLabel: 'Flux d’intégration', lane: 'Flux' },
    platform: { kicker: 'Plateforme', title: 'Les capacités partagées par tous les modules.', lead: 'Workflow, autorisations, audit et langues font partie de la plateforme : ils se comportent de la même manière dans chaque module.' },
    industries: { kicker: 'Secteurs', title: 'Pour les entreprises qui gèrent des projets, et pour les autres.', lead: 'Ingénierie, construction, industrie, énergie, services et plus encore. Des points de départ typiques, pas des obligations :', start: 'Départ typique', projectBased: 'Par projets', nonProject: 'Sans projet' },
    status: { kicker: 'Statut réel', title: 'Où en est PAX aujourd’hui.', lead: 'PAX se construit étape par étape : d’abord le socle de la plateforme et PAX Projects. Un module n’est indiqué « Disponible » que lorsque les clients peuvent l’utiliser.', link: 'Feuille de route et statut' },
    cta: { title: 'Découvrez PAX avant son lancement.', lead: 'Demandez une présentation guidée de la conception, ou rejoignez la liste d’accès anticipé pour suivre l’arrivée de chaque module.' },
  },
  modules: {
    title: 'Modules', description: 'Vingt modules PAX sur un socle commun : finance, ventes, stocks, production, énergie, projets, QHSE et plus. Commencez par un. Statuts indiqués.',
    lead: 'Vingt modules métier sur un socle partagé, PAX Core. Chaque module fonctionne seul ; ensemble, ils partagent leurs données grâce à des connexions conçues à cet effet.',
  },
  module: {
    why: 'Pourquoi', challenges: 'Le problème → la réponse conçue', features: 'Fonctionnalités', interface: 'Interface', workflows: 'Workflows', reports: 'Rapports',
    integrations: 'Intégrations', integrationsLead: 'Chaque connexion est facultative. Sans l’autre module, saisissez ou importez directement les données.',
    automatic: 'Transfert automatique', optional: 'Connexion facultative', uses: 'Cas d’usage par secteur', withModules: 'Souvent associé à',
    security: 'Sécurité et autorisations', securityLead: 'Des contrôles conçus sur le modèle d’autorisations de PAX, présentés comme conception et non comme fonctionnalités certifiées.',
    faq: 'Questions', related: 'Modules associés', who: 'Pour', standalone: 'Utilisé seul', scope: 'Périmètre', status: 'Statut',
    ctaTitle: 'Découvrez {m} avant son lancement.', ctaLead: 'Demandez une présentation de la conception, ou rejoignez la liste d’accès anticipé pour être informé de sa disponibilité.',
  },
  notFound: { title: 'Page introuvable', lead: 'Cette page n’existe pas ou a été déplacée. Ces pages peuvent vous aider :', code: 'Erreur 404' },
  chooseLanguage: 'Choisissez votre langue',
};

const fa: Strings = {
  skip: 'رفتن به محتوای اصلی', homeLabel: 'خانه', breadcrumb: 'مسیر صفحه',
  nav: {
    main: 'ناوبری اصلی', product: 'محصول', platform: 'پلتفرم', solutions: 'راه‌حل‌ها', industries: 'صنایع', pricing: 'طرح‌ها',
    resources: 'منابع', modules: 'ماژول‌ها', allModules: 'همه‌ی ماژول‌ها', earlyAccess: 'دسترسی زودهنگام', demo: 'درخواست دمو', signIn: 'ورود',
    menu: 'منو', close: 'بستن منو', language: 'زبان', startNote: 'با یک ماژول شروع کنید و هر وقت خواستید ماژول اضافه کنید.',
    statusNote: 'ماژول‌هایی که صفحه‌هایشان کار می‌کند در حال توسعه‌اند؛ بقیه برنامه‌ریزی شده‌اند.', roadmap: 'نقشه‌ی راه و وضعیت', integrations: 'یکپارچگی',
    help: 'مرکز راهنما', docs: 'مستندات', security: 'امنیت', about: 'درباره‌ی ما', contact: 'تماس',
  },
  cta: { explore: 'آشنایی با پلتفرم', demo: 'درخواست دمو', early: 'عضویت در دسترسی زودهنگام', learn: 'بیشتر بدانید' },
  preview: { label: 'پیش‌نمایش مفهومی', caption: 'پیش‌نمایش مفهومی با داده‌ی ساختگی. PAX در حال توسعه است و این تصویر محصول در حال اجرا نیست.' },
  status: { legend: 'برچسب‌های وضعیت', designed: 'طراحی‌شده — در حال توسعه' },
  footer: {
    tagline: 'پلتفرم یکپارچه‌ی مدیریت سازمانی', acronym: 'Platform for Administration & eXecution', product: 'محصول', company: 'شرکت',
    resources: 'منابع', legal: 'حقوقی', note: 'PAX در حال توسعه است. هنوز هیچ ماژولی در دسترس نیست و وضعیت هر صفحه کنار آن آمده است. تصویرهای محصول پیش‌نمایش مفهومی با داده‌ی ساختگی‌اند. طراحی‌شده با در نظر گرفتن GDPR؛ هیچ گواهی‌ای ادعا نمی‌شود.',
    rights: 'همه‌ی حقوق محفوظ است.', staging: 'نسخه‌ی آزمایشی؛ در موتورهای جست‌وجو فهرست نمی‌شود.',
  },
  forms: {
    disabled: 'این فرم هنوز فعال نیست و چیزی ارسال یا ذخیره نمی‌شود. با آغاز دسترسی زودهنگام فعال خواهد شد.',
    name: 'نام و نام خانوادگی', email: 'ایمیل کاری', company: 'شرکت', size: 'اندازه‌ی شرکت', role: 'سمت', interest: 'ماژول‌های مورد نظر', message: 'پیام',
    sizes: ['۱ تا ۵۰', '۵۱ تا ۲۵۰', '۲۵۱ تا ۱٬۰۰۰', 'بیش از ۱٬۰۰۰'], submitDemo: 'درخواست دمو', submitEarly: 'عضویت در دسترسی زودهنگام', submitContact: 'ارسال پیام',
    titleDemo: 'درخواست دمو', titleEarly: 'عضویت در دسترسی زودهنگام', titleContact: 'تماس با ما',
  },
  home: {
    title: 'PAX — پلتفرم یکپارچه‌ی مدیریت سازمانی',
    description: 'PAX مالی، منابع انسانی، خرید، ایمنی و پروژه‌ها را در یک پلتفرم سازمانی ماژولار به هم وصل می‌کند. با یک ماژول شروع کنید و با رشد کسب‌وکار ماژول اضافه کنید.',
    hero: {
      eyebrow: 'از راهبرد تا اجرا.', status: 'در حال توسعه · فهرست دسترسی زودهنگام',
      title: 'کسب‌وکاری که یکپارچه کار می‌کند.',
      lead: 'افراد، پروژه‌ها، امور مالی و عملیات را در یک پلتفرم سازمانی هوشمند و ماژولار به هم وصل کنید. با همان چیزی که لازم دارید شروع کنید و همراه با رشد کسب‌وکارتان گسترش دهید.',
      facts: ['PAX Core همراه هر اشتراک', 'با پروژه یا بدون پروژه', 'چندزبانه از پایه'],
    },
    film: {
      label: 'فیلم معرفی PAX', play: 'پخش', pause: 'توقف', replay: 'پخش دوباره', sound: 'صدا', soundOn: 'صدا روشن', soundOff: 'صدا خاموش', playFilm: 'پخش فیلم', enter: 'ورود به سایت', timeline: 'نوار زمان فیلم', of: 'از', volume: 'بلندی صدا', fullscreen: 'تمام‌صفحه', exitFullscreen: 'خروج از تمام‌صفحه', loading: 'در حال بارگذاری فیلم…', error: 'فیلم بارگذاری نشد.', retry: 'تلاش دوباره',
      caption: 'فیلم معرفی محصول · ۶۸ ثانیه · صفحه‌های واقعی PAX با داده‌ی نمایشی ساختگی · موسیقی اختصاصی · به زبان انگلیسی',
      summary: 'پرتوی سبزآبی لوگوی PAX را می‌کشد: پروژه‌های پیچیده، یک پلتفرم. مهندسی: فهرست مدارک، مقایسه‌ی دو بازنگری یک نقشه، یادداشت کارفرما و ترانسمیتال تأییدشده با کد ۱. خرید: درخواست خرید وارد می‌شود، سفارش از مسیر تأیید می‌گذرد و قفل می‌شود، کالا رسید می‌شود. کنترل پروژه: نمودار گانت با مسیر بحرانی؛ پیشرفت گزارش‌شده از کارگاه تأیید می‌شود و برنامه و منحنی S به‌روز می‌شوند. گزارش روزانه از گوشی ارسال می‌شود. مالی: ساعت کار جرثقیل به اجاره‌ی داخلی ماهانه می‌رود، سند ثبت می‌شود و سود و زیان پروژه به‌روز می‌شود. هسته‌ی PAX در مرکز و همه‌ی ماژول‌ها دور آن، با جریان داده میان آن‌ها.',
    },
    intro: {
      kicker: 'یک پلتفرم', title: 'یک پایه برای همه‌ی کسب‌وکار شما.',
      lead: 'PAX یک پلتفرم سازمانی ماژولار است. PAX Core ساختار شرکت را نگه می‌دارد، هر ماژول یک توانایی کسب‌وکار اضافه می‌کند و ماژول‌ها طوری طراحی شده‌اند که به‌جای ردوبدل صفحه‌گسترده، داده را به هم تحویل دهند.',
      story: [
        { step: 'راهبرد', text: 'اهداف و سیاست‌ها', mod: 'company-management' },
        { step: 'برنامه', text: 'بودجه، برنامه‌ی زمانی و برنامه‌ی خرید', mod: 'project-controls' },
        { step: 'اجرا', text: 'درخواست، گزارش، افراد و دارایی‌ها', mod: 'procurement' },
        { step: 'گزارش', text: 'دفاتر مالی و داشبوردهای مدیریتی', mod: 'finance' },
      ],
    },
    challenges: {
      kicker: 'چرا PAX', title: 'ساخته‌شده برای شیوه‌ی واقعی کار شرکت‌ها.', lead: 'بیشتر شرکت‌ها با ابزارهای جدا از هم کار می‌کنند. PAX طوری طراحی شده که فاصله‌ی میان آن‌ها را، ماژول به ماژول، پر کند.',
      colA: 'چالش', colB: 'پاسخ PAX در طراحی',
      rows: [
        { pain: 'یک داده در هر واحد دوباره تایپ می‌شود.', title: 'یک بار ثبت، همه‌جا استفاده.', text: 'طراحی‌شده تا هر رکورد یک ماژول مالک داشته باشد و بقیه به آن ارجاع دهند: گزارش، حقوق یا فاکتور تأییدشده به ماژول‌هایی که لازم دارند می‌رسد.' },
        { pain: 'تأییدها در ایمیل و پیام‌رسان معطل می‌مانند.', title: 'تأیید بدون گره.', text: 'یک موتور گردش کار، طراحی‌شده برای همه‌ی ماژول‌ها: مسیر تأیید، جانشینی، مهلت، ارجاع به سطح بالاتر و سقف اختیار.' },
        { pain: 'پروژه‌های نرم‌افزاری بزرگ که مجبورتان می‌کنند همه چیز را بخرید.', title: 'کوچک شروع کنید، با رشد گسترش دهید.', text: 'با یک ماژول روی PAX Core شروع کنید. هر وقت آماده بودید ماژول اضافه کنید؛ داده طوری طراحی شده که با فعال شدن هر ماژول وصل شود.' },
        { pain: 'نرم‌افزاری که فرض می‌کند همه چیز پروژه است.', title: 'یک پایه برای همه‌ی کسب‌وکار شما.', text: 'کارخانه، نیروگاه، انبار، شعبه و پروژه هر کدام جای خود را دارند و در صورت نیاز در پورتفولیو گروه می‌شوند؛ نه پروژه اجباری است نه دفتر مرکزی.' },
        { pain: 'همه همه چیز را می‌بینند، یا هیچ چیز.', title: 'دسترسی درست برای هر نقش.', text: 'نقش‌هایی طراحی‌شده با محدوده‌ی هر مجوز (شرکت، شخص حقوقی، سایت یا نیروگاه، پروژه یا رکوردهای خود فرد) و تفکیک وظایف.' },
        { pain: 'داده‌ی حساس کنار داده‌ی مشتریان دیگر.', title: 'داده‌ی شما، همیشه مال شما.', text: 'طراحی‌شده تا هر شرکت فضای کاری جداگانه‌ی خود را داشته باشد. کارکنان PAX دسترسی پیش‌فرض ندارند: دسترسی پشتیبانی درخواستی، زمان‌دار و ثبت‌شده است.' },
        { pain: 'تیم‌هایی که با چند زبان و چند تقویم کار می‌کنند.', title: 'چندزبانه از پایه', text: 'فارسی، انگلیسی و فرانسوی هم‌ارز، راست‌به‌چپ و چپ‌به‌راست، تاریخ شمسی و میلادی؛ آماده‌ی افزودن زبان‌های دیگر.' },
      ],
    },
    tour: { kicker: 'محصول', title: 'یک فضای کار یکسان برای همه‌ی ماژول‌ها.', lead: 'همان ناوبری، جدول‌ها، تأییدها و رکوردها در همه‌جا؛ چه یک ماژول داشته باشید چه بیست.' },
    eco: {
      kicker: 'اکوسیستم ماژول‌ها', title: 'متصل از پایه.',
      lead: 'PAX Core در مرکز است. هر ماژول به‌تنهایی کار می‌کند و وقتی ماژول دیگری اضافه کنید به آن وصل می‌شود. روی یک ماژول بروید، آن را با صفحه‌کلید انتخاب کنید یا بزنید تا ارتباط‌هایش را ببینید.',
      explore: 'مرور ارتباط‌ها', build: 'ساختن ترکیب شما', modeLabel: 'حالت اکوسیستم',
      coreText: 'پروفایل شرکت و اشخاص حقوقی، واحدها و مکان‌ها، افراد، طرف‌های تجاری، فهرست اختیاری پروژه‌ها، نقش‌ها و مجوزها. همراه هر ماژول.',
      coreTag: 'همراه هر اشتراک · جدا فروخته نمی‌شود', connects: 'ارتباط با', status: 'وضعیت', scope: 'محدوده', open: 'صفحه‌ی ماژول',
      legendEvent: 'جریان رویداد (طراحی‌شده)', legendLink: 'ارتباط اختیاری', legendCore: 'روی PAX Core', legend: 'راهنما',
      setup: 'ترکیب شما', setupHint: 'ماژول‌ها را انتخاب کنید تا اضافه شوند. ارتباط وقتی روشن می‌شود که هر دو طرف فعال باشند.', presets: 'امتحان کنید', active: 'ارتباط فعال',
      none: 'ماژول دوم را اضافه کنید تا جریان داده میان آن‌ها را ببینید.', reset: 'از نو', live: '{m} ماژول به‌اضافه‌ی PAX Core · {c} ارتباط فعال',
      principles: [
        { title: 'با یکی شروع کنید', text: 'هر ماژول فقط با PAX Core کار می‌کند.' },
        { title: 'ماژول اضافه کنید', text: 'با رشد شرکت ماژول‌ها را فعال کنید.' },
        { title: 'هر وقت ارتقا دهید', text: 'طراحی‌شده تا داده‌ها سر جایشان بمانند.' },
        { title: 'بدون نیاز به پروژه', text: '۱۸ ماژول از ۲۰ ماژول برای کار در سطح شرکت طراحی شده‌اند.' },
      ],
    },
    flows: { kicker: 'یکپارچگی میان ماژول‌ها', title: 'وقتی کار جلو می‌رود، داده هم جلو می‌رود.', lead: 'سه جریان از جریان‌های طراحی‌شده در معماری PAX. هر گام یک تحویل خودکار میان ماژول‌هاست، نه خروجی فایل یا تایپ دوباره.', tabLabel: 'جریان‌های یکپارچگی', lane: 'جریان' },
    platform: { kicker: 'پلتفرم', title: 'توانایی‌هایی که همه‌ی ماژول‌ها دارند.', lead: 'گردش کار، مجوزها، ممیزی و زبان‌ها بخشی از پلتفرم‌اند؛ پس در همه‌ی ماژول‌ها یکسان رفتار می‌کنند.' },
    industries: { kicker: 'صنایع', title: 'هم برای شرکت‌های پروژه‌محور، هم بقیه.', lead: 'مهندسی، ساخت، تولید، انرژی، خدمات و بیشتر. نقطه‌ی شروع معمول، نه الزام:', start: 'شروع معمول', projectBased: 'پروژه‌محور', nonProject: 'بدون نیاز به پروژه' },
    status: { kicker: 'وضعیت واقعی', title: 'PAX امروز کجاست.', lead: 'PAX گام به گام ساخته می‌شود: اول پایه‌ی پلتفرم و PAX Projects. هر ماژول فقط وقتی «در دسترس» می‌شود که مشتری بتواند از آن استفاده کند.', link: 'نقشه‌ی راه و وضعیت' },
    cta: { title: 'PAX را پیش از عرضه ببینید.', lead: 'معرفی راهنمایی‌شده‌ی طراحی را درخواست کنید یا عضو فهرست دسترسی زودهنگام شوید تا عرضه‌ی هر ماژول را دنبال کنید.' },
  },
  modules: {
    title: 'ماژول‌ها', description: 'بیست ماژول PAX روی یک پایه‌ی مشترک: مالی، فروش، انبار، تولید، برق، پروژه، HSE و کیفیت و بیشتر. با یکی شروع کنید و بعد اضافه کنید. وضعیت هر ماژول مشخص است.',
    lead: 'بیست ماژول کسب‌وکار روی یک پایه‌ی مشترک، PAX Core. هر ماژول به‌تنهایی کار می‌کند و در کنار هم از راه ارتباط‌های طراحی‌شده داده را به اشتراک می‌گذارند.',
  },
  module: {
    why: 'چرا', challenges: 'چالش ← پاسخ طراحی‌شده', features: 'قابلیت‌ها', interface: 'رابط کاربری', workflows: 'گردش‌های کار', reports: 'گزارش‌ها',
    integrations: 'یکپارچگی', integrationsLead: 'هر ارتباط اختیاری است. بدون ماژول دیگر، داده را مستقیم ثبت یا وارد کنید.',
    automatic: 'تحویل خودکار', optional: 'ارتباط اختیاری', uses: 'کاربرد در صنایع', withModules: 'معمولاً همراه با',
    security: 'امنیت و مجوزها', securityLead: 'کنترل‌های طراحی‌شده روی مدل مجوز PAX؛ به‌عنوان طراحی، نه قابلیت گواهی‌شده.',
    faq: 'پرسش‌ها', related: 'ماژول‌های مرتبط', who: 'برای', standalone: 'به‌تنهایی', scope: 'محدوده', status: 'وضعیت',
    ctaTitle: '{m} را پیش از عرضه ببینید.', ctaLead: 'معرفی طراحی را درخواست کنید یا عضو فهرست دسترسی زودهنگام شوید تا از عرضه‌ی آن باخبر شوید.',
  },
  notFound: { title: 'صفحه پیدا نشد', lead: 'این صفحه وجود ندارد یا جابه‌جا شده است. این صفحه‌ها شاید کمک کنند:', code: 'خطای ۴۰۴' },
  chooseLanguage: 'زبان را انتخاب کنید',
};

export const UI: Record<Lang, Strings> = { fa, en, fr };
