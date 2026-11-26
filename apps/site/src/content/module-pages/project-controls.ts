import type { ModulePage } from '../types';

/* PAX Projects (project-controls). Scope and owned data: ARCHITECTURE_BLUEPRINT §3-3. Status: in development. */
const page: ModulePage = {
  slug: 'project-controls',
  hero: {
    title: {
      en: 'Plan, measure and forecast from one schedule',
      fa: 'برنامه‌ریزی، سنجش و پیش‌بینی از یک برنامه‌ی واحد',
      fr: 'Planifier, mesurer et prévoir depuis un planning unique',
    },
    lead: {
      en: 'PAX Projects is designed to keep the schedule, physical progress, earned value, changes, risk and claims of each project in one record. Its critical-path scheduling engine is in development.',
      fa: 'PAX Projects طراحی شده تا برنامه‌ی زمانی، پیشرفت فیزیکی، ارزش کسب‌شده، تغییرات، ریسک و لایحه‌های هر پروژه را در یک مرجع نگه دارد. موتور زمان‌بندی مسیر بحرانی آن در حال توسعه است.',
      fr: 'PAX Projects est conçu pour réunir dans une seule source le planning, l’avancement physique, la valeur acquise, les modifications, les risques et les réclamations de chaque projet. Son moteur de planification par chemin critique est en développement.',
    },
  },
  who: {
    en: 'Project managers, planners and schedulers, project controls and cost engineers, PMO teams and executives who follow a portfolio of projects.',
    fa: 'مدیران پروژه، برنامه‌ریزان، کارشناسان کنترل پروژه و هزینه، دفتر مدیریت پروژه‌ها و مدیرانی که مجموعه‌ای از پروژه‌ها را دنبال می‌کنند.',
    fr: 'Chefs de projet, planificateurs, contrôleurs de projet et de coûts, PMO et dirigeants qui suivent un portefeuille de projets.',
  },
  standalone: {
    en: 'Used alone, PAX Projects is designed to take progress, actual costs and contract values by manual entry or import, so schedules and earned value work without any other module.',
    fa: 'PAX Projects به‌تنهایی هم کار می‌کند: پیشرفت، هزینه‌ی واقعی و مبالغ قرارداد با ورود دستی یا درون‌ریزی ثبت می‌شوند و برنامه‌ی زمانی و ارزش کسب‌شده بدون ماژول دیگری کار می‌کنند.',
    fr: 'Utilisé seul, PAX Projects est conçu pour recevoir l’avancement, les coûts réels et les montants contractuels par saisie manuelle ou import : planning et valeur acquise fonctionnent sans autre module.',
  },
  values: [
    {
      title: { en: 'One source of record', fa: 'یک مرجع واحد داده', fr: 'Une source unique' },
      text: {
        en: 'Schedule, progress, cost and claims share the same activities, so every report starts from the same figures.',
        fa: 'برنامه، پیشرفت، هزینه و لایحه روی همان فعالیت‌ها ثبت می‌شوند و همه‌ی گزارش‌ها از یک عدد آغاز می‌شوند.',
        fr: 'Planning, avancement, coûts et réclamations partagent les mêmes activités : chaque rapport part des mêmes chiffres.',
      },
    },
    {
      title: { en: 'Early warning on the finish date', fa: 'هشدار زودهنگام درباره‌ی تاریخ پایان', fr: 'Alerte précoce sur la date de fin' },
      text: {
        en: 'Critical path and baseline comparison are designed to show the effect of a delay as soon as it is recorded.',
        fa: 'مسیر بحرانی و مقایسه با برنامه‌ی مبنا طراحی شده‌اند تا اثر هر تأخیر را همان لحظه‌ی ثبت نشان دهند.',
        fr: 'Le chemin critique et la comparaison au planning de référence sont conçus pour montrer l’effet d’un retard dès sa saisie.',
      },
    },
    {
      title: { en: 'Evidence for every claim', fa: 'مستندات برای هر لایحه', fr: 'Des preuves pour chaque réclamation' },
      text: {
        en: 'Changes, delays and their causes stay linked to activities and dates, ready when a claim has to be argued.',
        fa: 'تغییرات، تأخیرات و علت آن‌ها به فعالیت و تاریخ پیوند می‌خورند تا هنگام تنظیم لایحه آماده باشند.',
        fr: 'Modifications, retards et causes restent liés aux activités et aux dates, prêts le jour où une réclamation doit être défendue.',
      },
    },
  ],
  challenges: [
    {
      pain: {
        en: 'The schedule lives in a separate file that is out of date by the time it is shared.',
        fa: 'برنامه‌ی زمانی در فایلی جداگانه است که تا زمان ارسال، کهنه شده است.',
        fr: 'Le planning vit dans un fichier séparé, déjà dépassé au moment où il est diffusé.',
      },
      answer: {
        en: 'PAX Projects is designed to hold the live schedule inside the platform, with one version that every authorised user reads.',
        fa: 'PAX Projects طراحی شده تا برنامه‌ی زنده را درون پلتفرم نگه دارد؛ یک نسخه که همه‌ی کاربران مجاز همان را می‌بینند.',
        fr: 'PAX Projects est conçu pour conserver le planning à jour dans la plateforme, en une seule version lue par tous les utilisateurs autorisés.',
      },
    },
    {
      pain: {
        en: 'Actual progress from the field reaches the schedule late, or not at all.',
        fa: 'پیشرفت واقعی از محل کار دیر به برنامه می‌رسد، یا اصلاً نمی‌رسد.',
        fr: 'L’avancement réel du terrain arrive tard dans le planning, voire jamais.',
      },
      answer: {
        en: 'Progress can come from approved PAX Site daily reports or be entered and imported directly; either way it is weighted against the same activities.',
        fa: 'پیشرفت می‌تواند از گزارش روزانه‌ی تأییدشده در PAX Site بیاید یا مستقیم وارد یا درون‌ریزی شود؛ در هر حال روی همان فعالیت‌ها وزن‌دهی می‌شود.',
        fr: 'L’avancement peut provenir des rapports journaliers validés dans PAX Site ou être saisi et importé directement ; dans les deux cas, il est pondéré sur les mêmes activités.',
      },
    },
    {
      pain: {
        en: 'Earned value is rebuilt by hand each month from several spreadsheets.',
        fa: 'ارزش کسب‌شده هر ماه به‌صورت دستی و از چند صفحه‌گسترده بازسازی می‌شود.',
        fr: 'La valeur acquise est reconstruite à la main chaque mois à partir de plusieurs tableurs.',
      },
      answer: {
        en: 'Planned value, earned value and actual cost are designed to be calculated from the baseline, measured progress and recorded costs.',
        fa: 'ارزش برنامه‌ریزی‌شده، ارزش کسب‌شده و هزینه‌ی واقعی طراحی شده‌اند تا از برنامه‌ی مبنا، پیشرفت اندازه‌گیری‌شده و هزینه‌های ثبت‌شده محاسبه شوند.',
        fr: 'Valeur planifiée, valeur acquise et coût réel sont conçus pour être calculés à partir du planning de référence, de l’avancement mesuré et des coûts enregistrés.',
      },
    },
    {
      pain: {
        en: 'Risks, delays and claims are tracked in separate lists that nobody connects to the schedule.',
        fa: 'ریسک‌ها، تأخیرات و لایحه‌ها در فهرست‌های جداگانه‌ای پیگیری می‌شوند که کسی آن‌ها را به برنامه وصل نمی‌کند.',
        fr: 'Risques, retards et réclamations sont suivis dans des listes séparées que personne ne relie au planning.',
      },
      answer: {
        en: 'Project risk, delays and claims are part of PAX Projects and refer to the activities and dates they affect.',
        fa: 'ریسک، تأخیر و لایحه‌ی پروژه بخشی از PAX Projects هستند و به فعالیت‌ها و تاریخ‌هایی که بر آن‌ها اثر می‌گذارند ارجاع می‌دهند.',
        fr: 'Risques, retards et réclamations font partie de PAX Projects et renvoient aux activités et aux dates concernées.',
      },
    },
  ],
  features: [
    {
      title: { en: 'Work breakdown and activities', fa: 'ساختار شکست کار و فعالیت‌ها', fr: 'Découpage du projet et activités' },
      text: {
        en: 'A work breakdown structure (WBS) with activities, durations, owners and weights for each project.',
        fa: 'ساختار شکست کار (WBS) با فعالیت‌ها، مدت، مسئول و وزن برای هر پروژه.',
        fr: 'Une structure de découpage du projet (WBS) avec activités, durées, responsables et pondérations.',
      },
    },
    {
      title: { en: 'Critical-path scheduling', fa: 'زمان‌بندی مسیر بحرانی', fr: 'Planification par chemin critique' },
      text: {
        en: 'Relationships, lags and work calendars feed a critical-path (CPM) engine, now in development, that calculates dates and float.',
        fa: 'روابط، تأخیرهای مجاز و تقویم‌های کاری به موتور مسیر بحرانی (CPM) می‌رسند که تاریخ‌ها و شناوری را محاسبه می‌کند؛ این موتور در حال توسعه است.',
        fr: 'Liens, décalages et calendriers alimentent un moteur de chemin critique (CPM), en développement, qui calcule dates et marges.',
      },
    },
    {
      title: { en: 'Baselines and variance', fa: 'برنامه‌ی مبنا و انحراف', fr: 'Références et écarts' },
      text: {
        en: 'Approved baselines are kept so the current schedule can be compared with what was agreed.',
        fa: 'برنامه‌های مبنای مصوب نگه داشته می‌شوند تا برنامه‌ی جاری با آنچه توافق شده مقایسه شود.',
        fr: 'Les plannings de référence approuvés sont conservés pour comparer le planning en cours à l’engagement initial.',
      },
    },
    {
      title: { en: 'Weighted physical progress', fa: 'پیشرفت فیزیکی وزنی', fr: 'Avancement physique pondéré' },
      text: {
        en: 'Progress rolls up from activities to the whole project through weights, which can follow contract values from PAX Contracts.',
        fa: 'پیشرفت با وزن‌دهی از فعالیت تا کل پروژه جمع می‌شود و وزن‌ها می‌توانند از مبالغ قرارداد در PAX Contracts بیایند.',
        fr: 'L’avancement se consolide des activités jusqu’au projet par pondération, qui peut suivre les montants de PAX Contracts.',
      },
    },
    {
      title: { en: 'Earned value (EVM)', fa: 'ارزش کسب‌شده (EVM)', fr: 'Valeur acquise (EVM)' },
      text: {
        en: 'Earned value management compares planned work, work done and actual cost, with actual cost taken from PAX Finance or entered.',
        fa: 'مدیریت ارزش کسب‌شده کار برنامه‌ریزی‌شده، کار انجام‌شده و هزینه‌ی واقعی را مقایسه می‌کند؛ هزینه‌ی واقعی از PAX Finance می‌آید یا وارد می‌شود.',
        fr: 'La gestion de la valeur acquise compare travail prévu, travail réalisé et coût réel, issu de PAX Finance ou saisi.',
      },
    },
    {
      title: { en: 'Cost breakdown and budget', fa: 'ساختار شکست هزینه و بودجه', fr: 'Structure des coûts et budget' },
      text: {
        en: 'A cost breakdown structure (CBS) holds budget and forecast at completion, visible only to authorised roles.',
        fa: 'ساختار شکست هزینه (CBS) بودجه و پیش‌بینی هزینه‌ی تمام‌شده را نگه می‌دارد و فقط برای نقش‌های مجاز دیده می‌شود.',
        fr: 'Une structure des coûts (CBS) porte le budget et la prévision à terminaison, visibles par les seuls rôles autorisés.',
      },
    },
    {
      title: { en: 'Changes, delays and claims', fa: 'تغییرات، تأخیرات و لایحه‌ها', fr: 'Modifications, retards et réclamations' },
      text: {
        en: 'Each change or delay records its cause, the activities affected and its time impact, as the basis for a claim.',
        fa: 'هر تغییر یا تأخیر علت، فعالیت‌های متأثر و اثر زمانی خود را ثبت می‌کند تا پایه‌ی لایحه باشد.',
        fr: 'Chaque modification ou retard enregistre sa cause, les activités touchées et son impact sur les délais, base de toute réclamation.',
      },
    },
    {
      title: { en: 'Project risk register', fa: 'ثبت ریسک‌های پروژه', fr: 'Registre des risques projet' },
      text: {
        en: 'Risks with probability, impact, owner and response, reviewed alongside the schedule.',
        fa: 'ریسک‌ها با احتمال، اثر، مسئول و پاسخ، در کنار برنامه‌ی زمانی بازبینی می‌شوند.',
        fr: 'Des risques avec probabilité, impact, responsable et réponse, revus en même temps que le planning.',
      },
    },
  ],
  workflows: [
    {
      title: { en: 'From plan to approved baseline', fa: 'از برنامه تا مبنای مصوب', fr: 'Du planning à la référence approuvée' },
      steps: [
        { en: 'Build the WBS and activities', fa: 'ساخت WBS و فعالیت‌ها', fr: 'Construire le WBS et les activités' },
        { en: 'Link activities and set calendars', fa: 'تعریف روابط و تقویم‌ها', fr: 'Lier les activités, fixer les calendriers' },
        { en: 'Calculate the critical path', fa: 'محاسبه‌ی مسیر بحرانی', fr: 'Calculer le chemin critique' },
        { en: 'Submit the schedule for approval', fa: 'ارسال برنامه برای تأیید', fr: 'Soumettre le planning à validation' },
        { en: 'Freeze it as the baseline', fa: 'ثبت آن به‌عنوان برنامه‌ی مبنا', fr: 'Le figer comme référence' },
      ],
    },
    {
      title: { en: 'Monthly progress and earned value', fa: 'پیشرفت ماهانه و ارزش کسب‌شده', fr: 'Avancement mensuel et valeur acquise' },
      steps: [
        { en: 'Collect progress from reports or entry', fa: 'گردآوری پیشرفت از گزارش یا ورود دستی', fr: 'Collecter l’avancement, rapports ou saisie' },
        { en: 'Review and approve the update', fa: 'بازبینی و تأیید به‌روزرسانی', fr: 'Revoir et valider la mise à jour' },
        { en: 'Recalculate dates and float', fa: 'محاسبه‌ی دوباره‌ی تاریخ‌ها و شناوری', fr: 'Recalculer dates et marges' },
        { en: 'Compare with the baseline and cost', fa: 'مقایسه با مبنا و هزینه', fr: 'Comparer à la référence et aux coûts' },
        { en: 'Publish the progress report', fa: 'انتشار گزارش پیشرفت', fr: 'Publier le rapport d’avancement' },
      ],
    },
  ],
  reports: [
    { en: 'Progress S-curve', fa: 'منحنی تجمعی پیشرفت', fr: 'Courbe en S d’avancement' },
    { en: 'Critical path and float', fa: 'مسیر بحرانی و شناوری', fr: 'Chemin critique et marges' },
    { en: 'Baseline variance', fa: 'انحراف از برنامه‌ی مبنا', fr: 'Écarts au planning de référence' },
    { en: 'Earned value indicators', fa: 'شاخص‌های ارزش کسب‌شده', fr: 'Indicateurs de valeur acquise' },
    { en: 'Delay and claim register', fa: 'دفتر تأخیرات و لایحه‌ها', fr: 'Registre des retards et réclamations' },
    { en: 'Project risk matrix', fa: 'ماتریس ریسک پروژه', fr: 'Matrice des risques projet' },
  ],
  uses: [
    {
      industry: { en: 'EPC and industrial projects', fa: 'پروژه‌های EPC و صنعتی', fr: 'Projets EPC et industriels' },
      text: {
        en: 'One schedule that combines engineering, procurement, construction and commissioning progress.',
        fa: 'یک برنامه که پیشرفت مهندسی، تأمین، اجرا و راه‌اندازی را کنار هم می‌آورد.',
        fr: 'Un planning unique qui réunit l’avancement de l’ingénierie, des achats, de la construction et de la mise en service.',
      },
      with: ['engineering', 'site', 'contracts'],
    },
    {
      industry: { en: 'Energy and renewables', fa: 'انرژی و انرژی‌های تجدیدپذیر', fr: 'Énergie et renouvelables' },
      text: {
        en: 'Multi-location programmes such as solar, wind or grid work, with progress per location and subcontractor.',
        fa: 'برنامه‌های چندمکانی مانند نیروگاه خورشیدی، بادی یا شبکه، با پیشرفت به تفکیک مکان و پیمانکار.',
        fr: 'Programmes multisites, solaire, éolien ou réseau, avec un avancement par site et par sous-traitant.',
      },
      with: ['site', 'subcontracts'],
    },
    {
      industry: { en: 'Consulting and engineering services', fa: 'خدمات مشاوره و مهندسی', fr: 'Conseil et ingénierie' },
      text: {
        en: 'Project management offices that report schedule and earned value to clients and executives.',
        fa: 'دفاتر مدیریت پروژه که برنامه و ارزش کسب‌شده را به کارفرما و مدیران گزارش می‌کنند.',
        fr: 'Des bureaux de gestion de projet qui rendent compte du planning et de la valeur acquise aux clients et à la direction.',
      },
      with: ['engineering', 'company-management'],
    },
  ],
  security: [
    {
      title: { en: 'Access per project', fa: 'دسترسی به تفکیک پروژه', fr: 'Accès par projet' },
      text: {
        en: 'Each role is granted on a project, a legal entity or the whole company, so a planner sees only the projects assigned to them.',
        fa: 'هر نقش روی یک پروژه، یک شخص حقوقی یا کل شرکت داده می‌شود؛ برنامه‌ریز فقط پروژه‌های خودش را می‌بیند.',
        fr: 'Chaque rôle est attribué sur un projet, une entité juridique ou toute l’entreprise : un planificateur ne voit que ses projets.',
      },
    },
    {
      title: { en: 'Protected budget and forecast', fa: 'حفاظت از بودجه و پیش‌بینی', fr: 'Budget et prévisions protégés' },
      text: {
        en: 'Budget, actual cost and forecast are sensitive data classes, hidden from anyone without explicit permission, in screens and exports alike.',
        fa: 'بودجه، هزینه‌ی واقعی و پیش‌بینی داده‌ی حساس‌اند و برای کسی که مجوز صریح ندارد، در صفحه و خروجی، پنهان می‌مانند.',
        fr: 'Budget, coûts réels et prévisions sont des données sensibles, masquées sans autorisation explicite, à l’écran comme dans les exports.',
      },
    },
    {
      title: { en: 'Approved baselines stay fixed', fa: 'مبنای مصوب ثابت می‌ماند', fr: 'Des références figées' },
      text: {
        en: 'Baselines and progress updates are designed to go through an approval route, and the person who submits cannot approve their own update.',
        fa: 'برنامه‌ی مبنا و به‌روزرسانی پیشرفت طراحی شده‌اند تا از مسیر تأیید بگذرند و ارسال‌کننده نتواند به‌روزرسانی خودش را تأیید کند.',
        fr: 'Références et mises à jour d’avancement sont conçues pour suivre un circuit de validation ; l’auteur ne peut pas valider sa propre mise à jour.',
      },
    },
    {
      title: { en: 'Audit trail', fa: 'ردپای ممیزی', fr: 'Piste d’audit' },
      text: {
        en: 'Changes to dates, progress and claims are designed to be recorded with who made them and when.',
        fa: 'تغییر تاریخ‌ها، پیشرفت و لایحه‌ها طراحی شده تا با نام انجام‌دهنده و زمان ثبت شود.',
        fr: 'Les modifications de dates, d’avancement et de réclamations sont conçues pour être tracées avec leur auteur et leur date.',
      },
    },
  ],
  faq: [
    {
      q: { en: 'Is risk management a separate module?', fa: 'آیا مدیریت ریسک ماژول جداگانه‌ای است؟', fr: 'La gestion des risques est-elle un module à part ?' },
      a: {
        en: 'No. Project risk, delays and claims are part of PAX Projects, next to the schedule they affect.',
        fa: 'خیر. ریسک، تأخیر و لایحه‌ی پروژه بخشی از PAX Projects هستند و کنار برنامه‌ای قرار دارند که بر آن اثر می‌گذارند.',
        fr: 'Non. Risques, retards et réclamations font partie de PAX Projects, à côté du planning qu’ils affectent.',
      },
    },
    {
      q: { en: 'Do I need PAX Site to record progress?', fa: 'آیا برای ثبت پیشرفت به PAX Site نیاز دارم؟', fr: 'Faut-il PAX Site pour saisir l’avancement ?' },
      a: {
        en: 'No. Progress can be entered or imported directly. PAX Site is an optional source that sends progress from approved daily reports.',
        fa: 'خیر. پیشرفت را می‌توان مستقیم وارد یا درون‌ریزی کرد. PAX Site منبعی اختیاری است که پیشرفت را از گزارش روزانه‌ی تأییدشده می‌فرستد.',
        fr: 'Non. L’avancement peut être saisi ou importé directement. PAX Site est une source facultative qui le transmet depuis les rapports journaliers validés.',
      },
    },
    {
      q: { en: 'Can I bring in an existing schedule?', fa: 'آیا می‌توانم برنامه‌ی زمانی موجودم را وارد کنم؟', fr: 'Puis-je reprendre un planning existant ?' },
      a: {
        en: 'Schedule import is part of the design. The supported file formats will be confirmed before release.',
        fa: 'درون‌ریزی برنامه‌ی زمانی بخشی از طراحی است. قالب‌های پشتیبانی‌شده پیش از عرضه اعلام می‌شوند.',
        fr: 'L’import de planning fait partie de la conception. Les formats pris en charge seront confirmés avant la mise à disposition.',
      },
    },
  ],
};

export default page;
