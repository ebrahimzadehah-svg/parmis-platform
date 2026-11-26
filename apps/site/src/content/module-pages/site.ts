import type { ModulePage } from '../types';

/* PAX Site (site). Scope and owned data: ARCHITECTURE_BLUEPRINT §3-3; publishes site.report.approved (§5). */
const page: ModulePage = {
  slug: 'site',
  hero: {
    title: {
      en: 'Field work reported once, reused everywhere',
      fa: 'گزارش روزانه‌ای که یک بار ثبت و همه‌جا استفاده می‌شود',
      fr: 'Le travail terrain saisi une fois, réutilisé partout',
    },
    lead: {
      en: 'PAX Site is designed for the daily report of any site, plant or field location: work done, crews, quantities, stoppages and the local store, approved once and reused for progress, attendance and machine hours.',
      fa: 'PAX Site برای گزارش روزانه‌ی هر کارگاه، کارخانه یا محل عملیات طراحی شده است: کار انجام‌شده، اکیپ‌ها، مقادیر، توقفات و انبار محل، که یک بار تأیید و برای پیشرفت، حضور نیرو و کارکرد ماشین‌آلات دوباره به کار می‌رود.',
      fr: 'PAX Site est conçu pour le rapport journalier de tout chantier, usine ou site d’intervention : travaux réalisés, équipes, quantités, arrêts et magasin local, validés une fois puis réutilisés pour l’avancement, les présences et les heures machines.',
    },
  },
  who: {
    en: 'Site and field supervisors, shift leaders, site engineers, storekeepers, operations managers and the people who approve daily reports.',
    fa: 'سرپرستان کارگاه و عملیات میدانی، سرشیفت‌ها، مهندسان اجرا، انبارداران، مدیران عملیات و تأییدکنندگان گزارش روزانه.',
    fr: 'Chefs de chantier et responsables terrain, chefs de poste, ingénieurs travaux, magasiniers, responsables d’exploitation et valideurs des rapports journaliers.',
  },
  standalone: {
    en: 'Used alone, PAX Site keeps approved daily reports as the official record of each location; progress, attendance and machine hours can be read or exported from them without any other module.',
    fa: 'PAX Site به‌تنهایی گزارش روزانه‌ی تأییدشده را سابقه‌ی رسمی هر محل نگه می‌دارد؛ پیشرفت، حضور و کارکرد ماشین‌آلات بدون ماژول دیگری از آن خوانده یا خروجی گرفته می‌شود.',
    fr: 'Utilisé seul, PAX Site conserve les rapports journaliers validés comme registre officiel de chaque site ; avancement, présences et heures machines s’y consultent ou s’exportent sans autre module.',
  },
  values: [
    {
      title: { en: 'Entered once', fa: 'یک بار ثبت', fr: 'Saisi une seule fois' },
      text: {
        en: 'Quantities, crews and equipment are recorded in the daily report and are designed to reach other modules without re-typing.',
        fa: 'مقادیر، اکیپ‌ها و ماشین‌آلات در گزارش روزانه ثبت می‌شوند و طراحی شده‌اند تا بدون ثبت دوباره به ماژول‌های دیگر برسند.',
        fr: 'Quantités, équipes et engins sont saisis dans le rapport journalier et conçus pour rejoindre les autres modules sans ressaisie.',
      },
    },
    {
      title: { en: 'Approved and traceable', fa: 'تأییدشده و قابل ردیابی', fr: 'Validé et traçable' },
      text: {
        en: 'Every report follows an approval route, so the figures that leave the field have a named author and approver.',
        fa: 'هر گزارش از مسیر تأیید می‌گذرد؛ عددی که از محل کار خارج می‌شود نویسنده و تأییدکننده‌ی مشخص دارد.',
        fr: 'Chaque rapport suit un circuit de validation : les chiffres issus du terrain ont un auteur et un valideur identifiés.',
      },
    },
    {
      title: { en: 'Any kind of location', fa: 'هر نوع محل کار', fr: 'Tout type de site' },
      text: {
        en: 'A construction site, a plant, a field installation or a maintenance location; a project is optional.',
        fa: 'کارگاه ساختمانی، کارخانه، تأسیسات میدانی یا محل تعمیرات؛ داشتن پروژه اختیاری است.',
        fr: 'Un chantier, une usine, une installation sur le terrain ou un site de maintenance ; le projet est facultatif.',
      },
    },
  ],
  challenges: [
    {
      pain: {
        en: 'Daily reports arrive on paper or in chat, with no approval and no history.',
        fa: 'گزارش روزانه روی کاغذ یا در پیام‌رسان می‌آید، بدون تأیید و بدون سابقه.',
        fr: 'Les rapports journaliers arrivent sur papier ou par messagerie, sans validation ni historique.',
      },
      answer: {
        en: 'PAX Site is designed around a structured daily report with a defined approval route and a full history per location.',
        fa: 'PAX Site بر پایه‌ی گزارش روزانه‌ی ساختاریافته با مسیر تأیید مشخص و سابقه‌ی کامل برای هر محل طراحی شده است.',
        fr: 'PAX Site est conçu autour d’un rapport journalier structuré, avec un circuit de validation défini et un historique complet par site.',
      },
    },
    {
      pain: {
        en: 'The same quantities are re-entered for progress, billing and subcontractor measurement.',
        fa: 'همان مقادیر برای پیشرفت، صورت‌وضعیت و کارکرد پیمانکار چند بار ثبت می‌شوند.',
        fr: 'Les mêmes quantités sont ressaisies pour l’avancement, la facturation et le métré des sous-traitants.',
      },
      answer: {
        en: 'Once a report is approved, its quantities are designed to feed PAX Projects and PAX Contracts, and measured work can be read by PAX Subcontracts.',
        fa: 'پس از تأیید گزارش، مقادیر آن طراحی شده‌اند تا به PAX Projects و PAX Contracts برسند و PAX Subcontracts کارکرد اندازه‌گیری‌شده را بخواند.',
        fr: 'Une fois le rapport validé, ses quantités sont conçues pour alimenter PAX Projects et PAX Contracts, et PAX Subcontracts peut lire les travaux mesurés.',
      },
    },
    {
      pain: {
        en: 'Attendance and equipment hours never match what the report says.',
        fa: 'حضور نیرو و کارکرد ماشین‌آلات هیچ‌وقت با گزارش یکی نیست.',
        fr: 'Les présences et les heures machines ne correspondent jamais au rapport.',
      },
      answer: {
        en: 'Crews and machines are recorded in the report itself, and approved figures can flow to PAX HR and PAX Equipment.',
        fa: 'اکیپ‌ها و ماشین‌آلات در خود گزارش ثبت می‌شوند و عدد تأییدشده می‌تواند به PAX HR و PAX Equipment برسد.',
        fr: 'Équipes et engins sont saisis dans le rapport lui-même, et les chiffres validés peuvent rejoindre PAX HR et PAX Equipment.',
      },
    },
    {
      pain: {
        en: 'Stoppages are remembered vaguely when a delay has to be explained.',
        fa: 'وقتی باید تأخیری را توضیح داد، توقفات فقط به‌طور مبهم به یاد می‌آیند.',
        fr: 'Les arrêts ne laissent qu’un vague souvenir quand il faut justifier un retard.',
      },
      answer: {
        en: 'Each stoppage is recorded on the day with its duration and cause, building a dated record for later analysis.',
        fa: 'هر توقف همان روز با مدت و علت ثبت می‌شود و سابقه‌ای تاریخ‌دار برای تحلیل‌های بعدی می‌سازد.',
        fr: 'Chaque arrêt est noté le jour même avec sa durée et sa cause, ce qui constitue un historique daté pour les analyses ultérieures.',
      },
    },
  ],
  features: [
    {
      title: { en: 'Daily report with approval', fa: 'گزارش روزانه با تأیید', fr: 'Rapport journalier validé' },
      text: {
        en: 'One report per location and day or shift, routed for review and approval.',
        fa: 'یک گزارش برای هر محل و هر روز یا شیفت، با مسیر بازبینی و تأیید.',
        fr: 'Un rapport par site et par jour ou par poste, soumis à revue et validation.',
      },
    },
    {
      title: { en: 'Work done and quantities', fa: 'کار انجام‌شده و مقادیر', fr: 'Travaux réalisés et quantités' },
      text: {
        en: 'Tasks performed and quantities achieved, optionally mapped to PAX Projects activities.',
        fa: 'کارهای انجام‌شده و مقادیر به‌دست‌آمده، با امکان نگاشت به فعالیت‌های PAX Projects.',
        fr: 'Tâches effectuées et quantités réalisées, rattachables aux activités de PAX Projects.',
      },
    },
    {
      title: { en: 'Crews and equipment on site', fa: 'اکیپ‌ها و ماشین‌آلات حاضر', fr: 'Équipes et engins présents' },
      text: {
        en: 'Who worked, in which crew, and which machines ran, as the basis for attendance and machine hours.',
        fa: 'چه کسی در کدام اکیپ کار کرد و کدام دستگاه کار کرد؛ پایه‌ی حضور نیرو و کارکرد ماشین.',
        fr: 'Qui a travaillé, dans quelle équipe, et quels engins ont tourné : la base des présences et des heures machines.',
      },
    },
    {
      title: { en: 'Stoppages and causes', fa: 'توقفات و علت‌ها', fr: 'Arrêts et causes' },
      text: {
        en: 'Interruptions recorded with duration and cause, such as weather, missing material or waiting for instructions.',
        fa: 'وقفه‌ها با مدت و علت ثبت می‌شوند، مانند شرایط جوی، نبود مصالح یا انتظار برای دستور کار.',
        fr: 'Interruptions consignées avec durée et cause : météo, matériel manquant, attente d’instructions.',
      },
    },
    {
      title: { en: 'Local store', fa: 'انبار محل', fr: 'Magasin local' },
      text: {
        en: 'Receipts and issues of materials at the location, with goods received in PAX Procurement entering the store.',
        fa: 'ورود و خروج کالا در محل؛ کالای رسیده در PAX Procurement وارد همین انبار می‌شود.',
        fr: 'Entrées et sorties de matériel sur site ; les réceptions de PAX Procurement entrent dans ce magasin.',
      },
    },
    {
      title: { en: 'Welfare services', fa: 'خدمات رفاهی', fr: 'Services aux équipes' },
      text: {
        en: 'Accommodation, meals and transport provided to teams at the location.',
        fa: 'اسکان، غذا و رفت‌وآمد ارائه‌شده به نیروها در محل.',
        fr: 'Hébergement, repas et transport fournis aux équipes sur place.',
      },
    },
    {
      title: { en: 'Attachments and photos', fa: 'پیوست‌ها و عکس‌ها', fr: 'Pièces jointes et photos' },
      text: {
        en: 'Photos and files attached to the report as evidence of the day’s work.',
        fa: 'عکس و فایل پیوست گزارش، به‌عنوان مستند کار همان روز.',
        fr: 'Photos et fichiers joints au rapport comme preuves du travail de la journée.',
      },
    },
  ],
  workflows: [
    {
      title: { en: 'Daily report to approval', fa: 'از گزارش روزانه تا تأیید', fr: 'Du rapport journalier à la validation' },
      steps: [
        { en: 'Supervisor drafts the report', fa: 'سرپرست گزارش را تهیه می‌کند', fr: 'Le responsable rédige le rapport' },
        { en: 'Add work, crews and machines', fa: 'افزودن کار، اکیپ و ماشین‌آلات', fr: 'Ajouter travaux, équipes et engins' },
        { en: 'Record stoppages and attach photos', fa: 'ثبت توقفات و پیوست عکس', fr: 'Noter les arrêts, joindre les photos' },
        { en: 'Submit for review', fa: 'ارسال برای بازبینی', fr: 'Soumettre à la revue' },
        { en: 'Approver signs off', fa: 'تأیید نهایی تأییدکننده', fr: 'Validation par le valideur' },
      ],
    },
    {
      title: { en: 'Approved report to other modules', fa: 'از گزارش تأییدشده تا ماژول‌های دیگر', fr: 'Du rapport validé aux autres modules' },
      steps: [
        { en: 'Report is approved', fa: 'گزارش تأیید می‌شود', fr: 'Le rapport est validé' },
        { en: 'Progress updates PAX Projects', fa: 'پیشرفت در PAX Projects به‌روز می‌شود', fr: 'L’avancement met à jour PAX Projects' },
        { en: 'Attendance reaches PAX HR', fa: 'حضور نیرو به PAX HR می‌رسد', fr: 'Les présences rejoignent PAX HR' },
        { en: 'Machine hours reach PAX Equipment', fa: 'کارکرد ماشین به PAX Equipment می‌رسد', fr: 'Les heures machines rejoignent PAX Equipment' },
        { en: 'Quantities feed PAX Contracts', fa: 'مقادیر به PAX Contracts می‌رسد', fr: 'Les quantités alimentent PAX Contracts' },
      ],
    },
  ],
  reports: [
    { en: 'Daily report book', fa: 'دفتر گزارش‌های روزانه', fr: 'Recueil des rapports journaliers' },
    { en: 'Quantities by period', fa: 'مقادیر انجام‌شده به تفکیک دوره', fr: 'Quantités par période' },
    { en: 'Manpower and equipment on site', fa: 'نیروی انسانی و ماشین‌آلات حاضر', fr: 'Effectifs et engins présents' },
    { en: 'Stoppage analysis', fa: 'تحلیل توقفات', fr: 'Analyse des arrêts' },
    { en: 'Store stock and movements', fa: 'موجودی و گردش انبار', fr: 'Stock et mouvements du magasin' },
    { en: 'Pending approvals', fa: 'گزارش‌های در انتظار تأیید', fr: 'Validations en attente' },
  ],
  uses: [
    {
      industry: { en: 'Construction and infrastructure', fa: 'ساخت و زیرساخت', fr: 'Construction et infrastructures' },
      text: {
        en: 'Daily progress, crews and quantities that feed the schedule and client billing.',
        fa: 'پیشرفت روزانه، اکیپ‌ها و مقادیری که به برنامه‌ی زمانی و صورت‌وضعیت کارفرما می‌رسند.',
        fr: 'Avancement quotidien, équipes et quantités qui alimentent le planning et la facturation client.',
      },
      with: ['project-controls', 'contracts', 'subcontracts'],
    },
    {
      industry: { en: 'Energy and renewables', fa: 'انرژی و انرژی‌های تجدیدپذیر', fr: 'Énergie et renouvelables' },
      text: {
        en: 'Field reports from solar, wind or network installations, with equipment hours and safety context.',
        fa: 'گزارش میدانی از تأسیسات خورشیدی، بادی یا شبکه، همراه با کارکرد ماشین‌آلات و زمینه‌ی ایمنی.',
        fr: 'Rapports de terrain d’installations solaires, éoliennes ou de réseau, avec heures machines et contexte sécurité.',
      },
      with: ['equipment', 'hse-quality'],
    },
    {
      industry: { en: 'Industrial plants and field services', fa: 'کارخانه‌های صنعتی و خدمات میدانی', fr: 'Usines et services sur site' },
      text: {
        en: 'Shift reports for maintenance or operations teams, with attendance and a local store.',
        fa: 'گزارش شیفت برای تیم‌های تعمیرات یا بهره‌برداری، با حضور نیرو و انبار محل.',
        fr: 'Rapports de poste pour les équipes de maintenance ou d’exploitation, avec présences et magasin local.',
      },
      with: ['hr', 'procurement'],
    },
  ],
  security: [
    {
      title: { en: 'Access per location', fa: 'دسترسی به تفکیک محل', fr: 'Accès par site' },
      text: {
        en: 'Roles are granted on a unit, a project or the whole company, so a supervisor sees only the locations they are responsible for.',
        fa: 'نقش‌ها روی یک واحد، یک پروژه یا کل شرکت داده می‌شوند؛ سرپرست فقط محل‌های تحت مسئولیت خود را می‌بیند.',
        fr: 'Les rôles sont attribués sur une unité, un projet ou toute l’entreprise : un responsable ne voit que ses sites.',
      },
    },
    {
      title: { en: 'Author is not the approver', fa: 'نویسنده تأییدکننده نیست', fr: 'L’auteur n’est pas le valideur' },
      text: {
        en: 'The person who writes a daily report is designed to be unable to approve it, managers included.',
        fa: 'طراحی شده که نویسنده‌ی گزارش روزانه، حتی اگر مدیر باشد، نتواند آن را تأیید کند.',
        fr: 'La personne qui rédige un rapport journalier est conçue pour ne pas pouvoir le valider, responsables compris.',
      },
    },
    {
      title: { en: 'Approvals that stay valid', fa: 'تأییدی که معتبر می‌ماند', fr: 'Des validations durables' },
      text: {
        en: 'An approval is checked at the moment it is given; later changes to someone’s access do not rewrite past reports.',
        fa: 'اعتبار تأیید در لحظه‌ی انجام سنجیده می‌شود؛ تغییر بعدی دسترسی افراد، گزارش‌های گذشته را عوض نمی‌کند.',
        fr: 'Une validation est contrôlée au moment où elle est donnée ; un changement d’accès ultérieur ne réécrit pas les rapports passés.',
      },
    },
    {
      title: { en: 'Audit trail', fa: 'ردپای ممیزی', fr: 'Piste d’audit' },
      text: {
        en: 'Edits, submissions and approvals are designed to be recorded with who acted and when.',
        fa: 'ویرایش، ارسال و تأیید طراحی شده‌اند تا با نام انجام‌دهنده و زمان ثبت شوند.',
        fr: 'Modifications, soumissions et validations sont conçues pour être tracées avec leur auteur et leur date.',
      },
    },
  ],
  faq: [
    {
      q: { en: 'Is PAX Site only for construction sites?', fa: 'آیا PAX Site فقط برای کارگاه ساختمانی است؟', fr: 'PAX Site est-il réservé aux chantiers ?' },
      a: {
        en: 'No. A location can be a plant, a field installation, a maintenance base or a construction site.',
        fa: 'خیر. محل کار می‌تواند کارخانه، تأسیسات میدانی، پایگاه تعمیرات یا کارگاه ساختمانی باشد.',
        fr: 'Non. Un site peut être une usine, une installation sur le terrain, une base de maintenance ou un chantier.',
      },
    },
    {
      q: { en: 'Do I need a project to use it?', fa: 'آیا برای استفاده از آن به پروژه نیاز است؟', fr: 'Faut-il un projet pour l’utiliser ?' },
      a: {
        en: 'No. Reports belong to a location; linking them to a project and its activities is optional.',
        fa: 'خیر. گزارش‌ها متعلق به محل‌اند؛ پیوند آن‌ها به پروژه و فعالیت‌هایش اختیاری است.',
        fr: 'Non. Les rapports appartiennent à un site ; les rattacher à un projet et à ses activités est facultatif.',
      },
    },
    {
      q: { en: 'What happens without PAX HR or PAX Equipment?', fa: 'بدون PAX HR یا PAX Equipment چه می‌شود؟', fr: 'Que se passe-t-il sans PAX HR ni PAX Equipment ?' },
      a: {
        en: 'Attendance and machine hours stay in the approved report, where they can be consulted or exported.',
        fa: 'حضور نیرو و کارکرد ماشین‌آلات در گزارش تأییدشده می‌مانند و از همان‌جا قابل مشاهده و خروجی‌اند.',
        fr: 'Présences et heures machines restent dans le rapport validé, où elles peuvent être consultées ou exportées.',
      },
    },
  ],
};

export default page;
