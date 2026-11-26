import type { ModulePage } from '../types';

/* PAX Equipment (equipment). Scope and owned data: ARCHITECTURE_BLUEPRINT §3-3. Company-wide or hybrid:
   projects are an optional allocation target, never a requirement. */
const page: ModulePage = {
  slug: 'equipment',
  hero: {
    title: {
      en: 'Every machine located, allocated and costed',
      fa: 'جای هر دستگاه، تخصیص و هزینه‌اش روشن',
      fr: 'Chaque équipement localisé, affecté et chiffré',
    },
    lead: {
      en: 'PAX Equipment is designed to keep one register of the company’s machines, vehicles and tools, showing where each one is allocated, the internal rate it is charged at and the hours it works.',
      fa: 'PAX Equipment طراحی شده تا یک فهرست واحد از ماشین‌آلات، خودروها و ابزارهای شرکت نگه دارد و نشان دهد هر کدام به کجا تخصیص یافته، با چه نرخ داخلی محاسبه می‌شود و چند ساعت کار کرده است.',
      fr: 'PAX Equipment est conçu pour tenir un registre unique des machines, véhicules et outillages de l’entreprise : où chacun est affecté, à quel taux interne il est imputé et combien d’heures il travaille.',
    },
  },
  who: {
    en: 'Fleet and equipment managers, plant and maintenance managers, operations managers, cost controllers and finance teams.',
    fa: 'مدیران ناوگان و ماشین‌آلات، مدیران کارخانه و تعمیرات، مدیران عملیات، کارشناسان کنترل هزینه و تیم‌های مالی.',
    fr: 'Responsables de parc et d’équipements, responsables d’usine et de maintenance, responsables d’exploitation, contrôleurs de gestion et équipes financières.',
  },
  standalone: {
    en: 'Used alone, PAX Equipment keeps the asset register, allocations and rates; usage hours are entered by hand or imported instead of coming from daily reports.',
    fa: 'PAX Equipment به‌تنهایی فهرست دارایی‌ها، تخصیص‌ها و نرخ‌ها را نگه می‌دارد؛ ساعت کارکرد به‌جای گزارش روزانه، دستی وارد یا درون‌ریزی می‌شود.',
    fr: 'Utilisé seul, PAX Equipment tient le registre des actifs, les affectations et les taux ; les heures d’utilisation sont saisies ou importées au lieu de provenir des rapports journaliers.',
  },
  values: [
    {
      title: { en: 'One register for every asset', fa: 'یک فهرست برای همه‌ی دارایی‌ها', fr: 'Un registre pour tous les actifs' },
      text: {
        en: 'Every machine, vehicle and tool in one list, whatever the location, unit or legal entity.',
        fa: 'همه‌ی ماشین‌آلات، خودروها و ابزارها در یک فهرست، در هر مکان، واحد یا شخص حقوقی.',
        fr: 'Machines, véhicules et outillages réunis dans une seule liste, quels que soient le lieu, l’unité ou l’entité juridique.',
      },
    },
    {
      title: { en: 'Clear internal charging', fa: 'محاسبه‌ی داخلی شفاف', fr: 'Une imputation interne claire' },
      text: {
        en: 'Internal agreements and rates turn usage into a cost that each unit or project can see.',
        fa: 'قرارداد و نرخ داخلی، کارکرد را به هزینه‌ای تبدیل می‌کند که هر واحد یا پروژه آن را می‌بیند.',
        fr: 'Contrats et taux internes transforment l’utilisation en un coût visible par chaque unité ou projet.',
      },
    },
    {
      title: { en: 'Utilisation you can measure', fa: 'بهره‌وری قابل اندازه‌گیری', fr: 'Une utilisation mesurable' },
      text: {
        en: 'Allocation and recorded hours side by side show which machines work and which stand idle.',
        fa: 'تخصیص و ساعت ثبت‌شده در کنار هم نشان می‌دهند کدام دستگاه کار می‌کند و کدام بیکار است.',
        fr: 'Affectations et heures enregistrées côte à côte montrent quels engins travaillent et lesquels restent à l’arrêt.',
      },
    },
  ],
  challenges: [
    {
      pain: {
        en: 'Nobody is sure where a machine is or who is using it today.',
        fa: 'هیچ‌کس مطمئن نیست یک دستگاه امروز کجاست یا دست چه کسی است.',
        fr: 'Personne ne sait vraiment où se trouve un engin ni qui l’utilise aujourd’hui.',
      },
      answer: {
        en: 'PAX Equipment is designed to record each allocation with dates and destination, so the current location and history are always known.',
        fa: 'PAX Equipment طراحی شده تا هر تخصیص را با تاریخ و مقصد ثبت کند تا محل فعلی و سابقه‌ی هر دستگاه همیشه روشن باشد.',
        fr: 'PAX Equipment est conçu pour enregistrer chaque affectation avec dates et destination : l’emplacement actuel et l’historique sont toujours connus.',
      },
    },
    {
      pain: {
        en: 'Usage hours are noted on paper and rarely add up.',
        fa: 'ساعت کارکرد روی کاغذ نوشته می‌شود و به‌ندرت با هم جور درمی‌آید.',
        fr: 'Les heures d’utilisation sont notées sur papier et ne concordent presque jamais.',
      },
      answer: {
        en: 'Hours are recorded per machine and period, entered directly or taken from approved PAX Site daily reports.',
        fa: 'ساعت برای هر دستگاه و دوره ثبت می‌شود؛ مستقیم وارد می‌شود یا از گزارش روزانه‌ی تأییدشده در PAX Site می‌آید.',
        fr: 'Les heures sont enregistrées par engin et par période, saisies directement ou reprises des rapports journaliers validés de PAX Site.',
      },
    },
    {
      pain: {
        en: 'Internal equipment costs are agreed informally and disputed later.',
        fa: 'هزینه‌ی داخلی تجهیزات غیررسمی توافق می‌شود و بعداً محل اختلاف است.',
        fr: 'Les coûts internes d’équipement sont convenus de manière informelle puis contestés.',
      },
      answer: {
        en: 'Internal agreements set the rate and terms for each allocation before the work starts.',
        fa: 'قرارداد داخلی پیش از شروع کار، نرخ و شرایط هر تخصیص را مشخص می‌کند.',
        fr: 'Des contrats internes fixent le taux et les conditions de chaque affectation avant le début des travaux.',
      },
    },
    {
      pain: {
        en: 'Finance sees equipment costs only at month end, if at all.',
        fa: 'مالی هزینه‌ی تجهیزات را فقط آخر ماه می‌بیند، اگر اصلاً ببیند.',
        fr: 'La finance ne voit les coûts d’équipement qu’en fin de mois, au mieux.',
      },
      answer: {
        en: 'Equipment costs and internal rates are designed to be shared with PAX Finance as an optional connection.',
        fa: 'هزینه و نرخ داخلی تجهیزات طراحی شده‌اند تا با یک اتصال اختیاری در اختیار PAX Finance قرار گیرند.',
        fr: 'Coûts et taux internes des équipements sont conçus pour être partagés avec PAX Finance par une connexion facultative.',
      },
    },
  ],
  features: [
    {
      title: { en: 'Asset register', fa: 'فهرست دارایی‌ها', fr: 'Registre des actifs' },
      text: {
        en: 'Machines, vehicles and tools with identification, category, owner entity and status.',
        fa: 'ماشین‌آلات، خودروها و ابزارها با مشخصات شناسایی، دسته، شخص حقوقی مالک و وضعیت.',
        fr: 'Machines, véhicules et outillages avec identification, catégorie, entité propriétaire et statut.',
      },
    },
    {
      title: { en: 'Allocations', fa: 'تخصیص‌ها', fr: 'Affectations' },
      text: {
        en: 'Assignment of each asset to a location, a unit or, optionally, a project, with start and end dates.',
        fa: 'تخصیص هر دارایی به یک مکان، یک واحد یا در صورت نیاز یک پروژه، با تاریخ شروع و پایان.',
        fr: 'Affectation de chaque actif à un lieu, une unité ou, si besoin, un projet, avec dates de début et de fin.',
      },
    },
    {
      title: { en: 'Internal agreements', fa: 'قراردادهای داخلی', fr: 'Contrats internes' },
      text: {
        en: 'Terms agreed between the equipment owner and the unit that uses it.',
        fa: 'شرایط توافق‌شده میان مالک تجهیزات و واحدی که از آن استفاده می‌کند.',
        fr: 'Conditions convenues entre le propriétaire de l’équipement et l’unité qui l’utilise.',
      },
    },
    {
      title: { en: 'Internal rates', fa: 'نرخ‌های داخلی', fr: 'Taux internes' },
      text: {
        en: 'Hourly or periodic rates per asset or category, with effective dates.',
        fa: 'نرخ ساعتی یا دوره‌ای برای هر دارایی یا دسته، با تاریخ اعتبار.',
        fr: 'Taux horaires ou périodiques par actif ou par catégorie, avec dates d’effet.',
      },
    },
    {
      title: { en: 'Usage hours', fa: 'ساعت کارکرد', fr: 'Heures d’utilisation' },
      text: {
        en: 'Hours per machine and period, entered, imported or received from PAX Site daily reports.',
        fa: 'ساعت هر دستگاه در هر دوره، با ورود دستی، درون‌ریزی یا دریافت از گزارش روزانه‌ی PAX Site.',
        fr: 'Heures par engin et par période, saisies, importées ou reçues des rapports journaliers de PAX Site.',
      },
    },
    {
      title: { en: 'Internal charges', fa: 'هزینه‌ی داخلی', fr: 'Refacturation interne' },
      text: {
        en: 'Hours multiplied by agreed rates give the cost charged to each unit or project.',
        fa: 'حاصل‌ضرب ساعت در نرخ توافق‌شده، هزینه‌ی هر واحد یا پروژه را می‌دهد.',
        fr: 'Les heures multipliées par les taux convenus donnent le coût imputé à chaque unité ou projet.',
      },
    },
    {
      title: { en: 'Costs to finance', fa: 'هزینه برای مالی', fr: 'Coûts vers la finance' },
      text: {
        en: 'Equipment costs and internal rates shared with PAX Finance when both modules are used.',
        fa: 'هزینه و نرخ داخلی تجهیزات، وقتی هر دو ماژول به کار می‌روند، با PAX Finance به اشتراک گذاشته می‌شود.',
        fr: 'Coûts et taux internes partagés avec PAX Finance lorsque les deux modules sont utilisés.',
      },
    },
  ],
  workflows: [
    {
      title: { en: 'Allocate a machine', fa: 'تخصیص یک دستگاه', fr: 'Affecter un engin' },
      steps: [
        { en: 'A unit requests equipment', fa: 'یک واحد تجهیزات درخواست می‌کند', fr: 'Une unité demande un équipement' },
        { en: 'Check availability in the register', fa: 'بررسی آزاد بودن دستگاه در فهرست', fr: 'Vérifier la disponibilité au registre' },
        { en: 'Agree the internal rate', fa: 'توافق بر نرخ داخلی', fr: 'Convenir du taux interne' },
        { en: 'Approve and record the allocation', fa: 'تأیید و ثبت تخصیص', fr: 'Valider et enregistrer l’affectation' },
      ],
    },
    {
      title: { en: 'Monthly hours and charges', fa: 'ساعت و هزینه‌ی ماهانه', fr: 'Heures et imputations mensuelles' },
      steps: [
        { en: 'Collect hours for the period', fa: 'گردآوری ساعت‌های دوره', fr: 'Collecter les heures de la période' },
        { en: 'Review against allocations', fa: 'مقایسه با تخصیص‌ها', fr: 'Rapprocher des affectations' },
        { en: 'Calculate internal charges', fa: 'محاسبه‌ی هزینه‌ی داخلی', fr: 'Calculer les imputations internes' },
        { en: 'Share costs with finance', fa: 'ارسال هزینه‌ها برای مالی', fr: 'Transmettre les coûts à la finance' },
      ],
    },
  ],
  reports: [
    { en: 'Asset register', fa: 'فهرست دارایی‌ها', fr: 'Registre des actifs' },
    { en: 'Allocations by location and unit', fa: 'تخصیص به تفکیک مکان و واحد', fr: 'Affectations par lieu et unité' },
    { en: 'Hours by machine', fa: 'ساعت کارکرد هر دستگاه', fr: 'Heures par engin' },
    { en: 'Utilisation rate', fa: 'نرخ بهره‌برداری', fr: 'Taux d’utilisation' },
    { en: 'Internal charges by unit', fa: 'هزینه‌ی داخلی به تفکیک واحد', fr: 'Imputations internes par unité' },
    { en: 'Rate list', fa: 'فهرست نرخ‌ها', fr: 'Grille des taux' },
  ],
  uses: [
    {
      industry: { en: 'Construction and infrastructure', fa: 'ساخت و زیرساخت', fr: 'Construction et infrastructures' },
      text: {
        en: 'Heavy equipment moved between locations, with hours taken from daily reports.',
        fa: 'ماشین‌آلات سنگین که میان مکان‌ها جابه‌جا می‌شوند، با ساعت کارکرد از گزارش روزانه.',
        fr: 'Des engins lourds déplacés d’un lieu à l’autre, avec des heures reprises des rapports journaliers.',
      },
      with: ['site', 'finance'],
    },
    {
      industry: { en: 'Manufacturing and industrial plants', fa: 'تولید و کارخانه‌های صنعتی', fr: 'Industrie et usines' },
      text: {
        en: 'Production and handling equipment shared between departments and charged internally.',
        fa: 'تجهیزات تولید و جابه‌جایی که میان واحدها مشترک‌اند و به‌صورت داخلی محاسبه می‌شوند.',
        fr: 'Équipements de production et de manutention partagés entre services et refacturés en interne.',
      },
      with: ['finance'],
    },
    {
      industry: { en: 'Energy and services', fa: 'انرژی و خدمات', fr: 'Énergie et services' },
      text: {
        en: 'Vehicle fleets and field equipment for operations and maintenance teams.',
        fa: 'ناوگان خودرو و تجهیزات میدانی برای تیم‌های بهره‌برداری و تعمیرات.',
        fr: 'Flottes de véhicules et équipements de terrain pour les équipes d’exploitation et de maintenance.',
      },
      with: ['site', 'finance'],
    },
  ],
  security: [
    {
      title: { en: 'Access by entity or unit', fa: 'دسترسی به تفکیک شخص حقوقی یا واحد', fr: 'Accès par entité ou unité' },
      text: {
        en: 'Roles are granted on the whole company, a legal entity or a unit, so each manager sees the equipment they are responsible for.',
        fa: 'نقش‌ها روی کل شرکت، یک شخص حقوقی یا یک واحد داده می‌شوند؛ هر مدیر تجهیزات تحت مسئولیت خود را می‌بیند.',
        fr: 'Les rôles sont attribués sur toute l’entreprise, une entité juridique ou une unité : chaque responsable voit ses équipements.',
      },
    },
    {
      title: { en: 'Rate changes under control', fa: 'تغییر نرخ تحت کنترل', fr: 'Des taux sous contrôle' },
      text: {
        en: 'Internal rates and agreements are designed to change only through an approval, with effective dates kept.',
        fa: 'نرخ و قرارداد داخلی طراحی شده‌اند تا فقط با تأیید تغییر کنند و تاریخ اعتبارشان حفظ شود.',
        fr: 'Taux et contrats internes sont conçus pour ne changer qu’après validation, avec conservation des dates d’effet.',
      },
    },
    {
      title: { en: 'Separate permissions', fa: 'مجوزهای جدا', fr: 'Des droits distincts' },
      text: {
        en: 'Viewing, recording hours and approving allocations are separate permissions that can go to different people.',
        fa: 'مشاهده، ثبت ساعت و تأیید تخصیص مجوزهای جدایی‌اند که می‌توانند به افراد مختلف داده شوند.',
        fr: 'Consulter, saisir des heures et valider des affectations sont des droits distincts, attribuables à des personnes différentes.',
      },
    },
    {
      title: { en: 'Audit trail', fa: 'ردپای ممیزی', fr: 'Piste d’audit' },
      text: {
        en: 'Allocations, hours and rate changes are designed to be recorded with who acted and when.',
        fa: 'تخصیص، ساعت و تغییر نرخ طراحی شده‌اند تا با نام انجام‌دهنده و زمان ثبت شوند.',
        fr: 'Affectations, heures et changements de taux sont conçus pour être tracés avec leur auteur et leur date.',
      },
    },
  ],
  faq: [
    {
      q: { en: 'Do we need projects to use PAX Equipment?', fa: 'آیا برای استفاده از PAX Equipment به پروژه نیاز داریم؟', fr: 'Faut-il des projets pour utiliser PAX Equipment ?' },
      a: {
        en: 'No. Equipment can be allocated to locations and units; a project is just one optional destination.',
        fa: 'خیر. تجهیزات را می‌توان به مکان‌ها و واحدها تخصیص داد؛ پروژه فقط یکی از مقصدهای اختیاری است.',
        fr: 'Non. Les équipements s’affectent à des lieux et des unités ; le projet n’est qu’une destination facultative.',
      },
    },
    {
      q: { en: 'Where do usage hours come from?', fa: 'ساعت کارکرد از کجا می‌آید؟', fr: 'D’où viennent les heures d’utilisation ?' },
      a: {
        en: 'They can be entered or imported, or taken from approved PAX Site daily reports when that module is used.',
        fa: 'می‌توان آن را وارد یا درون‌ریزی کرد، یا اگر PAX Site به کار رود، از گزارش روزانه‌ی تأییدشده گرفت.',
        fr: 'Elles peuvent être saisies ou importées, ou reprises des rapports journaliers validés de PAX Site si ce module est utilisé.',
      },
    },
    {
      q: { en: 'Can one machine serve several units?', fa: 'آیا یک دستگاه می‌تواند به چند واحد خدمت دهد؟', fr: 'Un engin peut-il servir plusieurs unités ?' },
      a: {
        en: 'Yes, one after another: each allocation has its own dates and rate, so the history shows who used it and at what cost.',
        fa: 'بله، به‌نوبت: هر تخصیص تاریخ و نرخ خود را دارد و سابقه نشان می‌دهد چه کسی و با چه هزینه‌ای از آن استفاده کرده است.',
        fr: 'Oui, successivement : chaque affectation a ses dates et son taux, et l’historique montre qui l’a utilisé et à quel coût.',
      },
    },
  ],
};

export default page;
