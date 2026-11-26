import type { ModulePage } from '../types';

/* PAX HSEQ (hse-quality). Scope and owned data: ARCHITECTURE_BLUEPRINT §3-3. Company-wide or hybrid: works for a
   plant, an office, a fleet or a site; projects are an optional dimension. */
const page: ModulePage = {
  slug: 'hse-quality',
  hero: {
    title: {
      en: 'Safety and quality findings closed, not just logged',
      fa: 'یافته‌های ایمنی و کیفیت، تا بسته شدن پیگیری می‌شوند',
      fr: 'Des constats sécurité et qualité clos, pas seulement consignés',
    },
    lead: {
      en: 'PAX HSEQ is designed to bring incidents, inspections, non-conformities and inspection plans into daily work, in any plant, office, fleet or location, with every finding followed to closure.',
      fa: 'PAX HSEQ طراحی شده تا رویدادها، بازدیدها، عدم‌انطباق‌ها و طرح‌های بازرسی را در هر کارخانه، دفتر، ناوگان یا محل کار به بخشی از کار روزانه تبدیل کند و هر یافته را تا بسته شدن پیگیری کند.',
      fr: 'PAX HSEQ est conçu pour intégrer incidents, inspections, non-conformités et plans d’inspection au travail quotidien, dans toute usine, tout bureau, toute flotte ou tout site, chaque constat étant suivi jusqu’à sa clôture.',
    },
  },
  who: {
    en: 'HSE managers and officers, quality managers and inspectors, supervisors who report incidents, and managers who review safety and quality indicators.',
    fa: 'مدیران و کارشناسان HSE، مدیران و بازرسان کیفیت، سرپرستانی که رویداد گزارش می‌کنند و مدیرانی که شاخص‌های ایمنی و کیفیت را بررسی می‌کنند.',
    fr: 'Responsables et animateurs HSE, responsables et inspecteurs qualité, encadrants qui déclarent les incidents et dirigeants qui suivent les indicateurs sécurité et qualité.',
  },
  standalone: {
    en: 'Used alone, PAX HSEQ records incidents, inspections and non-conformities against any location, unit or asset, with no project or site module required.',
    fa: 'PAX HSEQ به‌تنهایی رویدادها، بازدیدها و عدم‌انطباق‌ها را برای هر مکان، واحد یا دارایی ثبت می‌کند و به ماژول پروژه یا کارگاه نیازی ندارد.',
    fr: 'Utilisé seul, PAX HSEQ enregistre incidents, inspections et non-conformités pour tout lieu, toute unité ou tout actif, sans module projet ni chantier.',
  },
  values: [
    {
      title: { en: 'Reported on the day', fa: 'گزارش در همان روز', fr: 'Déclaré le jour même' },
      text: {
        en: 'A short, structured form makes it easy to report an incident or a finding as soon as it happens.',
        fa: 'فرمی کوتاه و ساختاریافته گزارش رویداد یا یافته را درست در همان لحظه آسان می‌کند.',
        fr: 'Un formulaire court et structuré permet de déclarer un incident ou un constat dès qu’il survient.',
      },
    },
    {
      title: { en: 'Followed to closure', fa: 'پیگیری تا بسته شدن', fr: 'Suivi jusqu’à la clôture' },
      text: {
        en: 'Each non-conformity and punch item has an owner, a due date and a verified close-out.',
        fa: 'هر عدم‌انطباق و هر مورد نقص، مسئول، مهلت و تأیید بسته شدن دارد.',
        fr: 'Chaque non-conformité et chaque réserve a un responsable, une échéance et une levée vérifiée.',
      },
    },
    {
      title: { en: 'One view of safety and quality', fa: 'یک نگاه به ایمنی و کیفیت', fr: 'Une vue unique sécurité et qualité' },
      text: {
        en: 'Indicators are designed to be calculated from recorded events, by period, location and unit.',
        fa: 'شاخص‌ها طراحی شده‌اند تا از رویدادهای ثبت‌شده و به تفکیک دوره، مکان و واحد محاسبه شوند.',
        fr: 'Les indicateurs sont conçus pour être calculés à partir des événements enregistrés, par période, lieu et unité.',
      },
    },
  ],
  challenges: [
    {
      pain: {
        en: 'Incidents and near misses are reported late, or only when they are serious.',
        fa: 'رویدادها و شبه‌حوادث دیر گزارش می‌شوند، یا فقط وقتی جدی باشند.',
        fr: 'Incidents et presqu’accidents sont déclarés tard, ou seulement lorsqu’ils sont graves.',
      },
      answer: {
        en: 'PAX HSEQ is designed for quick reporting from any location, with an investigation and follow-up attached to each event.',
        fa: 'PAX HSEQ برای گزارش سریع از هر محل طراحی شده و هر رویداد بررسی و پیگیری خود را دارد.',
        fr: 'PAX HSEQ est conçu pour une déclaration rapide depuis tout lieu, avec une analyse et un suivi rattachés à chaque événement.',
      },
    },
    {
      pain: {
        en: 'Corrective actions on non-conformities are agreed and then forgotten.',
        fa: 'اقدام‌های اصلاحی برای عدم‌انطباق‌ها توافق و سپس فراموش می‌شوند.',
        fr: 'Les actions correctives sur les non-conformités sont décidées, puis oubliées.',
      },
      answer: {
        en: 'Each non-conformity report carries its cause, corrective action, owner and due date, and closes only after verification.',
        fa: 'هر گزارش عدم‌انطباق علت، اقدام اصلاحی، مسئول و مهلت دارد و فقط پس از راستی‌آزمایی بسته می‌شود.',
        fr: 'Chaque fiche de non-conformité porte sa cause, son action corrective, son responsable et son échéance, et ne se clôt qu’après vérification.',
      },
    },
    {
      pain: {
        en: 'Inspection checklists live on paper and cannot be compared over time.',
        fa: 'چک‌لیست‌های بازدید روی کاغذند و در طول زمان قابل مقایسه نیستند.',
        fr: 'Les listes de contrôle d’inspection restent sur papier et ne se comparent pas dans le temps.',
      },
      answer: {
        en: 'Inspections follow defined checklists, and their results are designed to build indicators by location and period.',
        fa: 'بازدیدها از چک‌لیست‌های تعریف‌شده پیروی می‌کنند و نتایجشان طراحی شده تا شاخص‌هایی به تفکیک مکان و دوره بسازد.',
        fr: 'Les inspections suivent des listes de contrôle définies, et leurs résultats sont conçus pour produire des indicateurs par lieu et par période.',
      },
    },
    {
      pain: {
        en: 'It is unclear which checks are required before work can be accepted.',
        fa: 'روشن نیست پیش از پذیرش کار چه بازرسی‌هایی لازم است.',
        fr: 'On ne sait pas clairement quels contrôles sont requis avant d’accepter un travail.',
      },
      answer: {
        en: 'An inspection and test plan lists the required checks, and inspection requests record each one as it is done.',
        fa: 'طرح بازرسی و آزمون بازرسی‌های لازم را فهرست می‌کند و درخواست‌های بازرسی هر کدام را هنگام انجام ثبت می‌کنند.',
        fr: 'Un plan d’inspection et d’essais liste les contrôles requis, et les demandes d’inspection consignent chacun au moment où il est réalisé.',
      },
    },
  ],
  features: [
    {
      title: { en: 'Incidents', fa: 'رویدادها', fr: 'Incidents' },
      text: {
        en: 'Incidents and near misses with location, people involved, investigation and follow-up actions.',
        fa: 'رویدادها و شبه‌حوادث با مکان، افراد درگیر، بررسی و اقدام‌های پیگیری.',
        fr: 'Incidents et presqu’accidents avec lieu, personnes concernées, analyse et actions de suivi.',
      },
    },
    {
      title: { en: 'Inspections', fa: 'بازدیدها', fr: 'Inspections' },
      text: {
        en: 'Planned and ad hoc inspections based on checklists, with findings and photos.',
        fa: 'بازدیدهای برنامه‌ریزی‌شده و موردی بر پایه‌ی چک‌لیست، با یافته‌ها و عکس‌ها.',
        fr: 'Inspections planifiées ou ponctuelles sur listes de contrôle, avec constats et photos.',
      },
    },
    {
      title: { en: 'Safety indicators', fa: 'شاخص‌های ایمنی', fr: 'Indicateurs sécurité' },
      text: {
        en: 'Incident and inspection indicators by period, location and unit.',
        fa: 'شاخص‌های رویداد و بازدید به تفکیک دوره، مکان و واحد.',
        fr: 'Indicateurs d’incidents et d’inspections par période, lieu et unité.',
      },
    },
    {
      title: { en: 'Non-conformity reports (NCR)', fa: 'گزارش عدم‌انطباق (NCR)', fr: 'Fiches de non-conformité (NCR)' },
      text: {
        en: 'Deviations from a requirement, with cause, corrective action and verified closure.',
        fa: 'انحراف از یک الزام، با علت، اقدام اصلاحی و بسته شدن پس از راستی‌آزمایی.',
        fr: 'Écarts par rapport à une exigence, avec cause, action corrective et clôture vérifiée.',
      },
    },
    {
      title: { en: 'Inspection and test plans (ITP)', fa: 'طرح بازرسی و آزمون (ITP)', fr: 'Plans d’inspection et d’essais (ITP)' },
      text: {
        en: 'The checks required for a product, a system or a piece of work, with hold and witness points.',
        fa: 'بازرسی‌های لازم برای یک محصول، یک سامانه یا یک کار، با نقاط توقف و نظارت.',
        fr: 'Les contrôles requis pour un produit, un système ou un ouvrage, avec points d’arrêt et points de témoin.',
      },
    },
    {
      title: { en: 'Inspection requests (IR)', fa: 'درخواست بازرسی (IR)', fr: 'Demandes d’inspection (IR)' },
      text: {
        en: 'Requests to inspect a step of the plan, with the result and the inspector recorded.',
        fa: 'درخواست بازرسی یک مرحله از طرح، با ثبت نتیجه و بازرس.',
        fr: 'Demandes d’inspection d’une étape du plan, avec résultat et inspecteur consignés.',
      },
    },
    {
      title: { en: 'Punch lists', fa: 'فهرست نواقص', fr: 'Listes de réserves' },
      text: {
        en: 'Remaining defects to correct before acceptance, each with an owner and a due date.',
        fa: 'نواقص باقی‌مانده که پیش از پذیرش باید رفع شوند، هر کدام با مسئول و مهلت.',
        fr: 'Défauts restant à corriger avant réception, chacun avec un responsable et une échéance.',
      },
    },
    {
      title: { en: 'Optional links to work', fa: 'پیوند اختیاری به کار', fr: 'Liens facultatifs aux travaux' },
      text: {
        en: 'Inspections and incidents can be linked to PAX Site work and to PAX Projects activities when those modules are used.',
        fa: 'بازدیدها و رویدادها، اگر آن ماژول‌ها به کار روند، می‌توانند به کار ثبت‌شده در PAX Site و فعالیت‌های PAX Projects پیوند بخورند.',
        fr: 'Inspections et incidents peuvent être liés aux travaux de PAX Site et aux activités de PAX Projects lorsque ces modules sont utilisés.',
      },
    },
  ],
  workflows: [
    {
      title: { en: 'From incident to closure', fa: 'از رویداد تا بسته شدن', fr: 'De l’incident à la clôture' },
      steps: [
        { en: 'Report the incident', fa: 'گزارش رویداد', fr: 'Déclarer l’incident' },
        { en: 'Investigate the causes', fa: 'بررسی علت‌ها', fr: 'Analyser les causes' },
        { en: 'Assign follow-up actions', fa: 'تعیین اقدام‌های پیگیری', fr: 'Attribuer les actions de suivi' },
        { en: 'Verify the actions are done', fa: 'راستی‌آزمایی انجام اقدام‌ها', fr: 'Vérifier leur réalisation' },
        { en: 'Close and update indicators', fa: 'بستن و به‌روزرسانی شاخص‌ها', fr: 'Clôturer et mettre à jour les indicateurs' },
      ],
    },
    {
      title: { en: 'Non-conformity handling', fa: 'رسیدگی به عدم‌انطباق', fr: 'Traitement d’une non-conformité' },
      steps: [
        { en: 'Raise the NCR', fa: 'صدور NCR', fr: 'Émettre la NCR' },
        { en: 'Agree cause and corrective action', fa: 'توافق بر علت و اقدام اصلاحی', fr: 'Convenir de la cause et de l’action corrective' },
        { en: 'Carry out the correction', fa: 'انجام اصلاح', fr: 'Réaliser la correction' },
        { en: 'Verify and close', fa: 'راستی‌آزمایی و بستن', fr: 'Vérifier et clôturer' },
      ],
    },
  ],
  reports: [
    { en: 'Incident register', fa: 'دفتر رویدادها', fr: 'Registre des incidents' },
    { en: 'Safety indicators by period', fa: 'شاخص‌های ایمنی به تفکیک دوره', fr: 'Indicateurs sécurité par période' },
    { en: 'Inspection results', fa: 'نتایج بازدیدها', fr: 'Résultats des inspections' },
    { en: 'Open NCRs and ageing', fa: 'عدم‌انطباق‌های باز و مدت باز بودن', fr: 'NCR ouvertes et ancienneté' },
    { en: 'ITP progress', fa: 'پیشرفت طرح بازرسی و آزمون', fr: 'Avancement des ITP' },
    { en: 'Open punch items', fa: 'نواقص باز', fr: 'Réserves non levées' },
  ],
  uses: [
    {
      industry: { en: 'Manufacturing and industrial plants', fa: 'تولید و کارخانه‌های صنعتی', fr: 'Industrie et usines' },
      text: {
        en: 'Workplace safety and product quality checks across production lines and shifts.',
        fa: 'ایمنی محیط کار و کنترل کیفیت محصول در خطوط تولید و شیفت‌ها.',
        fr: 'Sécurité au travail et contrôles qualité produit sur les lignes et les postes.',
      },
      with: ['site'],
    },
    {
      industry: { en: 'Energy, oil and gas', fa: 'انرژی، نفت و گاز', fr: 'Énergie, pétrole et gaz' },
      text: {
        en: 'Inspections and incident reporting at installations operated over many years.',
        fa: 'بازدید و گزارش رویداد در تأسیساتی که سال‌ها بهره‌برداری می‌شوند.',
        fr: 'Inspections et déclaration d’incidents sur des installations exploitées pendant des années.',
      },
      with: ['site'],
    },
    {
      industry: { en: 'EPC and construction', fa: 'EPC و ساخت', fr: 'EPC et construction' },
      text: {
        en: 'Inspection plans, inspection requests and punch lists tied to the work and schedule.',
        fa: 'طرح بازرسی، درخواست بازرسی و فهرست نواقص در پیوند با کار و برنامه‌ی زمانی.',
        fr: 'Plans d’inspection, demandes d’inspection et listes de réserves rattachés aux travaux et au planning.',
      },
      with: ['site', 'project-controls'],
    },
  ],
  security: [
    {
      title: { en: 'Health details protected', fa: 'حفاظت از اطلاعات سلامت', fr: 'Données de santé protégées' },
      text: {
        en: 'Injury and health details are treated as sensitive data, visible only to roles given explicit permission.',
        fa: 'جزئیات آسیب و سلامت افراد داده‌ی حساس است و فقط برای نقش‌هایی با مجوز صریح دیده می‌شود.',
        fr: 'Les détails de blessure et de santé sont des données sensibles, visibles par les seuls rôles explicitement autorisés.',
      },
    },
    {
      title: { en: 'Access by unit or location', fa: 'دسترسی به تفکیک واحد یا مکان', fr: 'Accès par unité ou par lieu' },
      text: {
        en: 'Roles are granted on the whole company, a legal entity, a unit or a project, so each team sees its own records.',
        fa: 'نقش‌ها روی کل شرکت، یک شخص حقوقی، یک واحد یا یک پروژه داده می‌شوند؛ هر تیم سوابق خودش را می‌بیند.',
        fr: 'Les rôles sont attribués sur l’entreprise, une entité juridique, une unité ou un projet : chaque équipe voit ses propres enregistrements.',
      },
    },
    {
      title: { en: 'Independent close-out', fa: 'بستن مستقل', fr: 'Clôture indépendante' },
      text: {
        en: 'Closing a non-conformity is designed as a separate permission from raising it, so closure can be verified by someone else.',
        fa: 'بستن عدم‌انطباق مجوزی جدا از صدور آن طراحی شده تا بسته شدن را فرد دیگری راستی‌آزمایی کند.',
        fr: 'La clôture d’une non-conformité est conçue comme un droit distinct de son émission, pour qu’une autre personne la vérifie.',
      },
    },
    {
      title: { en: 'Audit trail', fa: 'ردپای ممیزی', fr: 'Piste d’audit' },
      text: {
        en: 'Reports, investigations and closures are designed to be recorded with who acted and when.',
        fa: 'گزارش، بررسی و بستن طراحی شده‌اند تا با نام انجام‌دهنده و زمان ثبت شوند.',
        fr: 'Déclarations, analyses et clôtures sont conçues pour être tracées avec leur auteur et leur date.',
      },
    },
  ],
  faq: [
    {
      q: { en: 'Do we need projects or sites to use PAX HSEQ?', fa: 'آیا برای استفاده از PAX HSEQ به پروژه یا کارگاه نیاز داریم؟', fr: 'Faut-il des projets ou des chantiers pour utiliser PAX HSEQ ?' },
      a: {
        en: 'No. Records belong to a location, unit or asset; linking them to a project is optional.',
        fa: 'خیر. سوابق به یک مکان، واحد یا دارایی تعلق دارند؛ پیوند به پروژه اختیاری است.',
        fr: 'Non. Les enregistrements se rattachent à un lieu, une unité ou un actif ; le lien à un projet est facultatif.',
      },
    },
    {
      q: { en: 'What are NCR, ITP and IR?', fa: 'NCR، ITP و IR چیستند؟', fr: 'Que signifient NCR, ITP et IR ?' },
      a: {
        en: 'A non-conformity report (NCR) records a deviation; an inspection and test plan (ITP) lists required checks; an inspection request (IR) asks for one of those checks.',
        fa: 'گزارش عدم‌انطباق (NCR) یک انحراف را ثبت می‌کند؛ طرح بازرسی و آزمون (ITP) بازرسی‌های لازم را فهرست می‌کند؛ درخواست بازرسی (IR) انجام یکی از آن بازرسی‌ها را می‌خواهد.',
        fr: 'La fiche de non-conformité (NCR) consigne un écart ; le plan d’inspection et d’essais (ITP) liste les contrôles requis ; la demande d’inspection (IR) sollicite l’un de ces contrôles.',
      },
    },
    {
      q: { en: 'Who can see injury details?', fa: 'چه کسی جزئیات آسیب را می‌بیند؟', fr: 'Qui peut voir les détails d’une blessure ?' },
      a: {
        en: 'Only roles given explicit permission for that sensitive data; others see the event without personal health details.',
        fa: 'فقط نقش‌هایی که برای این داده‌ی حساس مجوز صریح دارند؛ دیگران رویداد را بدون جزئیات سلامت افراد می‌بینند.',
        fr: 'Seuls les rôles explicitement autorisés pour ces données sensibles ; les autres voient l’événement sans les détails de santé.',
      },
    },
  ],
};

export default page;
