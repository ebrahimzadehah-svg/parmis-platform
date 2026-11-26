import type { ModulePage } from '../types';

/* PAX Management (company-management). Scope and owned data: ARCHITECTURE_BLUEPRINT §3-3 (hierarchy, governance,
   policies, objectives, executive dashboards; read-only from Reporting). Status: Planned. Company-wide; projects
   appear only as an optional multi-project view. */
const page: ModulePage = {
  slug: 'company-management',
  hero: {
    title: {
      en: 'The whole company in one management view',
      fa: 'کل شرکت در یک نمای مدیریتی',
      fr: 'Toute l’entreprise dans une seule vue de direction',
    },
    lead: {
      en: 'Organisation structure, governance, policies, objectives and executive dashboards for the whole company. Designed to read figures from other modules without changing them.',
      fa: 'ساختار سازمانی، حاکمیت، سیاست‌ها، اهداف و داشبوردهای مدیریتی برای کل شرکت؛ طراحی‌شده تا ارقام ماژول‌های دیگر را بخواند، بی‌آنکه آن‌ها را تغییر دهد.',
      fr: 'Structure, gouvernance, politiques, objectifs et tableaux de bord de direction pour toute l’entreprise. Conçu pour lire les chiffres des autres modules sans les modifier.',
    },
  },
  who: {
    en: 'Chief executives, boards, general managers, heads of department and strategy or management-control teams.',
    fa: 'مدیرعامل، هیئت‌مدیره، مدیران ارشد، مدیران واحدها و تیم‌های برنامه‌ریزی راهبردی و کنترل مدیریت.',
    fr: 'Direction générale, conseil d’administration, directeurs de département et équipes stratégie ou contrôle de gestion.',
  },
  standalone: {
    en: 'Used alone, PAX Management is designed for structure, policies and objectives, with indicators entered by hand or imported; dashboards add figures from each module you switch on.',
    fa: 'PAX Management به‌تنهایی برای ساختار، سیاست‌ها و اهداف طراحی شده است و شاخص‌ها دستی یا با ورود از فایل ثبت می‌شوند؛ با فعال‌شدن هر ماژول، داشبوردها ارقام آن را هم نشان می‌دهند.',
    fr: 'Utilisé seul, PAX Management est conçu pour la structure, les politiques et les objectifs, avec des indicateurs saisis ou importés ; les tableaux de bord intègrent les chiffres de chaque module activé.',
  },
  values: [
    {
      title: { en: 'One picture, read-only', fa: 'یک تصویر، فقط‌خواندنی', fr: 'Une seule image, en lecture seule' },
      text: {
        en: 'Dashboards designed to read from shared reporting, so management sees the same figures as each team, without re-keying.',
        fa: 'داشبوردهایی که از گزارش‌گیری مشترک می‌خوانند تا مدیران همان ارقامی را ببینند که هر تیم می‌بیند، بدون ثبت دوباره.',
        fr: 'Des tableaux de bord conçus pour lire le reporting commun : la direction voit les mêmes chiffres que les équipes, sans ressaisie.',
      },
    },
    {
      title: { en: 'A structure that matches reality', fa: 'ساختاری مطابق واقعیت', fr: 'Une structure fidèle à la réalité' },
      text: {
        en: 'Legal entities, units and reporting lines in a detailed hierarchy built on PAX Core.',
        fa: 'اشخاص حقوقی، واحدها و خطوط گزارش‌دهی در سلسله‌مراتبی دقیق بر پایه‌ی PAX Core.',
        fr: 'Entités juridiques, unités et lignes hiérarchiques dans une organisation détaillée, bâtie sur PAX Core.',
      },
    },
    {
      title: { en: 'Objectives with owners', fa: 'اهداف با مسئول مشخص', fr: 'Des objectifs avec responsables' },
      text: {
        en: 'Company objectives and policies, each with an owner and a review date.',
        fa: 'اهداف و سیاست‌های شرکت، هرکدام با مسئول و تاریخ بازنگری.',
        fr: 'Objectifs et politiques de l’entreprise, chacun avec un responsable et une date de revue.',
      },
    },
  ],
  challenges: [
    {
      pain: {
        en: 'Management reports are assembled by hand every month.',
        fa: 'گزارش مدیریتی هر ماه دستی سرهم می‌شود.',
        fr: 'Les rapports de direction sont compilés à la main chaque mois.',
      },
      answer: {
        en: 'Dashboards designed to update from the modules in use, with a link to the underlying report.',
        fa: 'داشبوردهایی که از ماژول‌های در حال استفاده به‌روز می‌شوند، با پیوند به گزارش مبنا.',
        fr: 'Des tableaux de bord conçus pour se mettre à jour depuis les modules utilisés, avec un lien vers le rapport source.',
      },
    },
    {
      pain: {
        en: 'Each department reports different figures.',
        fa: 'هر واحد ارقام متفاوتی گزارش می‌دهد.',
        fr: 'Chaque service présente des chiffres différents.',
      },
      answer: {
        en: 'One reporting layer shared by every module, so each figure has a single definition.',
        fa: 'یک لایه‌ی گزارش‌گیری مشترک میان همه‌ی ماژول‌ها تا هر رقم فقط یک تعریف داشته باشد.',
        fr: 'Une couche de reporting commune à tous les modules, pour qu’un chiffre n’ait qu’une définition.',
      },
    },
    {
      pain: {
        en: 'Policies sit in shared folders that nobody checks.',
        fa: 'سیاست‌ها در پوشه‌هایی مانده‌اند که کسی به آن‌ها سر نمی‌زند.',
        fr: 'Les politiques dorment dans des dossiers partagés que personne ne consulte.',
      },
      answer: {
        en: 'Policies with owners, versions and review dates in one register.',
        fa: 'سیاست‌ها با مسئول، نسخه و تاریخ بازنگری در یک فهرست واحد.',
        fr: 'Des politiques avec responsable, version et date de revue dans un registre unique.',
      },
    },
    {
      pain: {
        en: 'The group structure is unclear across legal entities.',
        fa: 'ساختار گروه میان اشخاص حقوقی روشن نیست.',
        fr: 'La structure du groupe est floue d’une entité à l’autre.',
      },
      answer: {
        en: 'Legal entities and units from PAX Core arranged in one hierarchy, with access scoped by entity.',
        fa: 'اشخاص حقوقی و واحدها از PAX Core در یک سلسله‌مراتب، با دسترسی به تفکیک شخص حقوقی.',
        fr: 'Entités juridiques et unités de PAX Core organisées en une seule hiérarchie, avec un accès par entité.',
      },
    },
  ],
  features: [
    {
      title: { en: 'Organisation hierarchy', fa: 'سلسله‌مراتب سازمانی', fr: 'Organigramme' },
      text: {
        en: 'Legal entities, units and reporting lines, beyond the basic structure in PAX Core.',
        fa: 'اشخاص حقوقی، واحدها و خطوط گزارش‌دهی، فراتر از ساختار پایه‌ی PAX Core.',
        fr: 'Entités juridiques, unités et lignes hiérarchiques, au-delà de la structure de base de PAX Core.',
      },
    },
    {
      title: { en: 'Governance', fa: 'حاکمیت', fr: 'Gouvernance' },
      text: {
        en: 'Governance bodies and responsibilities, documented in one place.',
        fa: 'ارکان حاکمیتی و مسئولیت‌ها، مستند در یک جا.',
        fr: 'Instances de gouvernance et responsabilités, documentées au même endroit.',
      },
    },
    {
      title: { en: 'Policies', fa: 'سیاست‌ها', fr: 'Politiques' },
      text: {
        en: 'Company policies with owners, versions and review dates.',
        fa: 'سیاست‌های شرکت با مسئول، نسخه و تاریخ بازنگری.',
        fr: 'Politiques de l’entreprise avec responsable, version et date de revue.',
      },
    },
    {
      title: { en: 'Objectives', fa: 'اهداف', fr: 'Objectifs' },
      text: {
        en: 'Company and unit objectives with owners, targets and progress.',
        fa: 'اهداف شرکت و واحدها با مسئول، مقدار هدف و پیشرفت.',
        fr: 'Objectifs de l’entreprise et des unités avec responsable, cible et avancement.',
      },
    },
    {
      title: { en: 'Executive dashboards', fa: 'داشبوردهای مدیریتی', fr: 'Tableaux de bord de direction' },
      text: {
        en: 'Read-only views of finance, people and, optionally, projects, taken from shared reporting.',
        fa: 'نماهای فقط‌خواندنی از مالی، نیروی انسانی و در صورت نیاز پروژه‌ها، برگرفته از گزارش‌گیری مشترک.',
        fr: 'Vues en lecture seule de la finance, des RH et, en option, des projets, issues du reporting commun.',
      },
    },
    {
      title: { en: 'Manual indicators', fa: 'شاخص‌های دستی', fr: 'Indicateurs saisis' },
      text: {
        en: 'Indicators entered or imported when the source module is not used.',
        fa: 'ثبت شاخص‌ها یا ورود آن‌ها از فایل، وقتی ماژول منبع استفاده نمی‌شود.',
        fr: 'Indicateurs saisis ou importés lorsque le module source n’est pas utilisé.',
      },
    },
  ],
  workflows: [
    {
      title: { en: 'Policy approval', fa: 'تصویب سیاست', fr: 'Approbation d’une politique' },
      steps: [
        { en: 'Draft', fa: 'پیش‌نویس', fr: 'Brouillon' },
        { en: 'Reviewed by owner', fa: 'بررسی مسئول', fr: 'Revue par le responsable' },
        { en: 'Approved', fa: 'تصویب', fr: 'Approuvée' },
        { en: 'Published', fa: 'انتشار', fr: 'Publiée' },
        { en: 'Review reminder', fa: 'یادآوری بازنگری', fr: 'Rappel de revue' },
      ],
    },
    {
      title: { en: 'Objective follow-up', fa: 'پیگیری اهداف', fr: 'Suivi des objectifs' },
      steps: [
        { en: 'Objective set', fa: 'تعیین هدف', fr: 'Objectif défini' },
        { en: 'Owner assigned', fa: 'تعیین مسئول', fr: 'Responsable désigné' },
        { en: 'Progress updated', fa: 'به‌روزرسانی پیشرفت', fr: 'Avancement mis à jour' },
        { en: 'Periodic review', fa: 'بازبینی دوره‌ای', fr: 'Revue périodique' },
        { en: 'Closed', fa: 'بستن', fr: 'Clôture' },
      ],
    },
  ],
  reports: [
    { en: 'Company dashboard', fa: 'داشبورد شرکت', fr: 'Tableau de bord de l’entreprise' },
    { en: 'Financial summary by legal entity', fa: 'خلاصه‌ی مالی به تفکیک شخص حقوقی', fr: 'Synthèse financière par entité' },
    { en: 'Headcount and people indicators', fa: 'شاخص‌های نیروی انسانی', fr: 'Effectifs et indicateurs RH' },
    { en: 'Objectives progress', fa: 'پیشرفت اهداف', fr: 'Avancement des objectifs' },
    { en: 'Policy review calendar', fa: 'تقویم بازنگری سیاست‌ها', fr: 'Calendrier de revue des politiques' },
    { en: 'Multi-project overview (optional)', fa: 'نمای چندپروژه‌ای (اختیاری)', fr: 'Vue multi-projets (en option)' },
  ],
  uses: [
    {
      industry: { en: 'Manufacturing and industrial', fa: 'تولید و صنعت', fr: 'Industrie et production' },
      text: {
        en: 'Objectives and policies for plants and units, with finance and headcount figures on one dashboard.',
        fa: 'اهداف و سیاست‌ها برای کارخانه‌ها و واحدها، با ارقام مالی و نیروی انسانی در یک داشبورد.',
        fr: 'Objectifs et politiques des usines et des unités, avec chiffres financiers et effectifs sur un même tableau de bord.',
      },
      with: ['finance', 'hr'],
    },
    {
      industry: { en: 'Professional services', fa: 'خدمات حرفه‌ای', fr: 'Services professionnels' },
      text: {
        en: 'Firm-wide objectives and people indicators for partners and managers, with no projects required.',
        fa: 'اهداف کل شرکت و شاخص‌های نیروی انسانی برای شرکا و مدیران، بدون نیاز به پروژه.',
        fr: 'Objectifs et indicateurs RH à l’échelle du cabinet pour associés et dirigeants, sans projet requis.',
      },
      with: ['hr', 'finance'],
    },
    {
      industry: { en: 'Engineering, EPC and energy', fa: 'مهندسی، EPC و انرژی', fr: 'Ingénierie, EPC et énergie' },
      text: {
        en: 'A multi-project view for executives next to company finance, when PAX Projects is used.',
        fa: 'نمای چندپروژه‌ای برای مدیران در کنار مالی شرکت، وقتی PAX Projects استفاده می‌شود.',
        fr: 'Une vue multi-projets pour la direction, à côté de la finance de l’entreprise, lorsque PAX Projects est utilisé.',
      },
      with: ['project-controls', 'finance'],
    },
  ],
  security: [
    {
      title: { en: 'Read-only by design', fa: 'فقط‌خواندنی از پایه', fr: 'Lecture seule par conception' },
      text: {
        en: 'Dashboards are designed to read from reporting only; they cannot change records in other modules.',
        fa: 'داشبوردها طوری طراحی شده‌اند که فقط از گزارش‌گیری بخوانند و نتوانند سوابق ماژول‌های دیگر را تغییر دهند.',
        fr: 'Les tableaux de bord sont conçus pour lire le reporting uniquement, sans pouvoir modifier les données des autres modules.',
      },
    },
    {
      title: { en: 'Company-wide view as a scope', fa: 'دید کل شرکت به‌عنوان محدوده', fr: 'La vue globale comme périmètre' },
      text: {
        en: 'Seeing the whole company is designed as an access scope granted to named roles, not a default.',
        fa: 'دیدن کل شرکت به‌صورت محدوده‌ی دسترسی طراحی شده است که به نقش‌های مشخص داده می‌شود، نه حالت پیش‌فرض.',
        fr: 'Voir toute l’entreprise est conçu comme un périmètre d’accès attribué à des rôles précis, pas comme un réglage par défaut.',
      },
    },
    {
      title: { en: 'Sensitive figures stay masked', fa: 'ارقام حساس پوشیده می‌مانند', fr: 'Chiffres sensibles masqués' },
      text: {
        en: 'Dashboards are designed to respect sensitive data classes, so salaries or contract margins stay masked for those without permission.',
        fa: 'داشبوردها طوری طراحی شده‌اند که دسته‌های داده‌ی حساس را رعایت کنند؛ حقوق یا سود قراردادها برای افراد بدون مجوز پوشیده می‌ماند.',
        fr: 'Les tableaux de bord sont conçus pour respecter les classes de données sensibles : salaires ou marges restent masqués sans autorisation.',
      },
    },
    {
      title: { en: 'Audit trail', fa: 'ردپای ممیزی', fr: 'Piste d’audit' },
      text: {
        en: 'Changes to structure, policies and objectives are designed to be recorded with who, when and what changed.',
        fa: 'تغییر ساختار، سیاست‌ها و اهداف با ثبت اینکه چه کسی، چه زمانی و چه چیزی را تغییر داد، نگهداری خواهد شد.',
        fr: 'Les modifications de structure, de politiques et d’objectifs sont conçues pour être tracées : qui, quand et quoi.',
      },
    },
  ],
  faq: [
    {
      q: { en: 'Does PAX Management replace our finance or HR system?', fa: 'آیا PAX Management جای سامانه‌ی مالی یا منابع انسانی ما را می‌گیرد؟', fr: 'PAX Management remplace-t-il notre outil de finance ou de RH ?' },
      a: {
        en: 'No. It is designed to read their figures; transactions stay in PAX Finance and PAX HR, or arrive by import from other tools.',
        fa: 'خیر. برای خواندن ارقام آن‌ها طراحی شده است؛ تراکنش‌ها در PAX Finance و PAX HR می‌مانند یا با ورود از فایل از ابزارهای دیگر می‌آیند.',
        fr: 'Non. Il est conçu pour lire leurs chiffres ; les opérations restent dans PAX Finance et PAX HR, ou arrivent par import depuis d’autres outils.',
      },
    },
    {
      q: { en: 'Do we need projects to use PAX Management?', fa: 'آیا برای استفاده از PAX Management به پروژه نیاز داریم؟', fr: 'Faut-il des projets pour utiliser PAX Management ?' },
      a: {
        en: 'No. It is designed for company-wide management; a multi-project view is added only if you use PAX Projects.',
        fa: 'خیر. برای مدیریت در سطح شرکت طراحی شده است؛ نمای چندپروژه‌ای فقط با استفاده از PAX Projects افزوده می‌شود.',
        fr: 'Non. Il est conçu pour le pilotage de l’entreprise ; la vue multi-projets ne s’ajoute que si vous utilisez PAX Projects.',
      },
    },
    {
      q: { en: 'When can we start using PAX Management?', fa: 'از چه زمانی می‌توان از PAX Management استفاده کرد؟', fr: 'Quand pourra-t-on utiliser PAX Management ?' },
      a: {
        en: 'PAX Management is planned: designed and on the roadmap, not yet built. Join the early-access list to hear when it opens, or request a walkthrough of the design.',
        fa: 'PAX Management برنامه‌ریزی‌شده است: طراحی شده و در نقشه‌ی راه است، ولی هنوز ساخته نشده. در فهرست دسترسی زودهنگام ثبت‌نام کنید تا از آغاز آن باخبر شوید، یا معرفی طراحی را درخواست کنید.',
        fr: 'PAX Management est planifié : conçu et inscrit à la feuille de route, mais pas encore construit. Rejoignez l’accès anticipé pour être informé de son ouverture, ou demandez une présentation de la conception.',
      },
    },
  ],
};

export default page;
