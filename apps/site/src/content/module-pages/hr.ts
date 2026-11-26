import type { ModulePage } from '../types';

/* PAX HR (hr). Scope and owned data: ARCHITECTURE_BLUEPRINT §3-3; connections: §5 events and catalog EDGES.
   Status: Planned, so every capability is phrased as design. Company-wide; projects only as optional allocation. */
const page: ModulePage = {
  slug: 'hr',
  hero: {
    title: {
      en: 'Payroll you can trace, from attendance to payslip',
      fa: 'حقوقی قابل ردیابی، از حضور تا فیش',
      fr: 'Une paie traçable, de la présence au bulletin',
    },
    lead: {
      en: 'Employee records, employment contracts, attendance, leave, loans and payroll for every team and location. Designed for the whole company, with no project required.',
      fa: 'پرونده‌ی کارکنان، قرارداد کار، حضور، مرخصی، وام و حقوق برای همه‌ی تیم‌ها و مکان‌ها؛ طراحی‌شده برای کل شرکت، بدون نیاز به پروژه.',
      fr: 'Dossiers salariés, contrats de travail, présences, congés, prêts et paie pour toutes les équipes et tous les établissements. Conçu pour toute l’entreprise, sans projet requis.',
    },
  },
  who: {
    en: 'HR managers and officers, payroll specialists, line managers, and employees for their own records.',
    fa: 'مدیران و کارشناسان منابع انسانی، کارشناسان حقوق و دستمزد، مدیران واحدها و خود کارکنان برای سوابق شخصی.',
    fr: 'Responsables et chargés RH, gestionnaires de paie, managers, et salariés pour leurs propres données.',
  },
  standalone: {
    en: 'Used alone, PAX HR is designed for attendance entered by hand or imported and payroll finalised in the module; without PAX Finance, payroll results can be exported for your accounting.',
    fa: 'PAX HR به‌تنهایی برای حضوری طراحی شده است که دستی ثبت یا از فایل وارد می‌شود و حقوقی که در خود ماژول نهایی می‌شود؛ بدون PAX Finance، نتیجه‌ی حقوق برای حسابداری شما قابل خروجی‌گرفتن است.',
    fr: 'Utilisé seul, PAX HR est conçu pour des présences saisies ou importées et une paie clôturée dans le module ; sans PAX Finance, les résultats de paie peuvent être exportés vers votre comptabilité.',
  },
  values: [
    {
      title: { en: 'One file per person', fa: 'یک پرونده برای هر نفر', fr: 'Un dossier par personne' },
      text: {
        en: 'Basic personal data from PAX Core, extended with employment, contracts and pay history in a single employee file.',
        fa: 'اطلاعات پایه از PAX Core، همراه با سوابق استخدام، قرارداد و حقوق در یک پرونده‌ی واحد.',
        fr: 'Les données de base de PAX Core, complétées par l’emploi, les contrats et l’historique de paie dans un dossier unique.',
      },
    },
    {
      title: { en: 'Payroll from approved time', fa: 'حقوق از کارکرد تأییدشده', fr: 'La paie à partir du temps validé' },
      text: {
        en: 'Monthly payroll designed to be calculated from approved attendance and leave, not from spreadsheets.',
        fa: 'حقوق ماهانه طوری طراحی شده که از حضور و مرخصی تأییدشده محاسبه شود، نه از صفحه‌گسترده.',
        fr: 'Une paie mensuelle conçue pour être calculée à partir des présences et congés validés, et non de tableurs.',
      },
    },
    {
      title: { en: 'Pay data kept private', fa: 'اطلاعات حقوق، محرمانه', fr: 'Des données de paie protégées' },
      text: {
        en: 'Salaries, loans and payslips are designed as sensitive data, visible only with an explicit permission.',
        fa: 'حقوق، وام و فیش به‌عنوان داده‌ی حساس طراحی شده‌اند و فقط با مجوز صریح دیده می‌شوند.',
        fr: 'Salaires, prêts et bulletins sont conçus comme données sensibles, visibles uniquement avec une autorisation explicite.',
      },
    },
  ],
  challenges: [
    {
      pain: {
        en: 'Monthly attendance comes from several inconsistent sources.',
        fa: 'کارکرد ماهانه از چند منبع ناهماهنگ جمع می‌شود.',
        fr: 'Les présences mensuelles viennent de sources incohérentes.',
      },
      answer: {
        en: 'One attendance record per person and period, entered or imported, then approved.',
        fa: 'یک رکورد حضور برای هر نفر و هر دوره که ثبت یا از فایل وارد و سپس تأیید می‌شود.',
        fr: 'Un relevé de présence par personne et par période, saisi ou importé, puis validé.',
      },
    },
    {
      pain: {
        en: 'Payroll is calculated in spreadsheets.',
        fa: 'حقوق در صفحه‌گسترده محاسبه می‌شود.',
        fr: 'La paie est calculée dans des tableurs.',
      },
      answer: {
        en: 'Payroll runs designed to calculate pay, deductions and loan repayments from approved data, with a review before finalising.',
        fa: 'اجرای حقوقی که دستمزد، کسور و قسط وام را از داده‌ی تأییدشده محاسبه می‌کند و پیش از نهایی‌شدن بازبینی می‌شود.',
        fr: 'Des calculs de paie conçus pour établir salaires, retenues et remboursements de prêts à partir de données validées, avec une revue avant clôture.',
      },
    },
    {
      pain: {
        en: 'Leave requests get lost in e-mail.',
        fa: 'درخواست مرخصی در ایمیل گم می‌شود.',
        fr: 'Les demandes de congé se perdent dans les e-mails.',
      },
      answer: {
        en: 'Leave requests through the shared approval workflow, with delegation when a manager is away and balances updated on approval.',
        fa: 'درخواست مرخصی در گردش تأیید مشترک، با جانشینی هنگام غیبت مدیر و به‌روزشدن مانده پس از تأیید.',
        fr: 'Des demandes de congé via le circuit de validation commun, avec suppléance en cas d’absence et soldes mis à jour à la validation.',
      },
    },
    {
      pain: {
        en: 'Payroll is typed again into accounting.',
        fa: 'حقوق دوباره در حسابداری ثبت می‌شود.',
        fr: 'La paie est ressaisie en comptabilité.',
      },
      answer: {
        en: 'Finalised payroll designed to create the payroll accrual voucher in PAX Finance, when it is used.',
        fa: 'حقوق نهایی‌شده، اگر PAX Finance استفاده شود، سند تعهدی حقوق را خودکار خواهد ساخت.',
        fr: 'La paie clôturée est conçue pour générer l’écriture de charges de personnel dans PAX Finance, s’il est utilisé.',
      },
    },
  ],
  features: [
    {
      title: { en: 'Employee records', fa: 'پرونده‌ی استخدامی', fr: 'Dossiers salariés' },
      text: {
        en: 'Employment details, documents and history for each person, built on the people list in PAX Core.',
        fa: 'اطلاعات استخدام، مدارک و سوابق هر نفر، بر پایه‌ی فهرست افراد در PAX Core.',
        fr: 'Données d’emploi, documents et historique de chaque personne, à partir de la liste des personnes de PAX Core.',
      },
    },
    {
      title: { en: 'Employment contracts', fa: 'قرارداد کار', fr: 'Contrats de travail' },
      text: {
        en: 'Contract terms, dates and renewals for each employee.',
        fa: 'شرایط، تاریخ‌ها و تمدید قرارداد هر کارمند.',
        fr: 'Conditions, dates et renouvellements du contrat de chaque salarié.',
      },
    },
    {
      title: { en: 'Attendance and time', fa: 'حضور و کارکرد', fr: 'Présences et temps' },
      text: {
        en: 'Attendance and monthly time records per person, entered or imported, then approved.',
        fa: 'حضور و کارکرد ماهانه‌ی هر نفر، ثبت‌شده یا واردشده از فایل و سپس تأییدشده.',
        fr: 'Présences et temps mensuels par personne, saisis ou importés, puis validés.',
      },
    },
    {
      title: { en: 'Leave', fa: 'مرخصی', fr: 'Congés' },
      text: {
        en: 'Leave types, requests, approvals and balances.',
        fa: 'انواع مرخصی، درخواست، تأیید و مانده.',
        fr: 'Types de congés, demandes, validations et soldes.',
      },
    },
    {
      title: { en: 'Payroll', fa: 'حقوق و دستمزد', fr: 'Paie' },
      text: {
        en: 'Monthly payroll with earnings, deductions and a review before finalising.',
        fa: 'حقوق ماهانه با اقلام پرداختی، کسور و بازبینی پیش از نهایی‌شدن.',
        fr: 'Paie mensuelle avec éléments de rémunération, retenues et revue avant clôture.',
      },
    },
    {
      title: { en: 'Loans and advances', fa: 'وام و مساعده', fr: 'Prêts et avances' },
      text: {
        en: 'Employee loans, with instalments deducted through payroll.',
        fa: 'وام کارکنان، با کسر اقساط از حقوق.',
        fr: 'Prêts aux salariés, remboursés par retenue sur la paie.',
      },
    },
    {
      title: { en: 'Payslips', fa: 'فیش حقوقی', fr: 'Bulletins de paie' },
      text: {
        en: 'A payslip for each period, which employees can view for their own record.',
        fa: 'فیش حقوق هر دوره، قابل مشاهده برای خود کارمند.',
        fr: 'Un bulletin par période, que chaque salarié peut consulter pour lui-même.',
      },
    },
    {
      title: { en: 'Units and locations', fa: 'واحدها و مکان‌ها', fr: 'Unités et établissements' },
      text: {
        en: 'People assigned to units and locations, with optional allocation to projects.',
        fa: 'تخصیص افراد به واحد و مکان، و در صورت نیاز به پروژه.',
        fr: 'Rattachement des personnes aux unités et établissements, et en option à des projets.',
      },
    },
  ],
  workflows: [
    {
      title: { en: 'Leave request', fa: 'درخواست مرخصی', fr: 'Demande de congé' },
      steps: [
        { en: 'Requested', fa: 'ثبت درخواست', fr: 'Demande' },
        { en: 'Manager or delegate approves', fa: 'تأیید مدیر یا جانشین', fr: 'Validation du manager ou de son suppléant' },
        { en: 'HR check', fa: 'بررسی منابع انسانی', fr: 'Contrôle RH' },
        { en: 'Balance updated', fa: 'به‌روزرسانی مانده', fr: 'Solde mis à jour' },
      ],
    },
    {
      title: { en: 'Monthly payroll', fa: 'حقوق ماهانه', fr: 'Paie mensuelle' },
      steps: [
        { en: 'Attendance approved', fa: 'تأیید کارکرد', fr: 'Présences validées' },
        { en: 'Payroll calculated', fa: 'محاسبه‌ی حقوق', fr: 'Paie calculée' },
        { en: 'Reviewed', fa: 'بازبینی', fr: 'Revue' },
        { en: 'Finalised', fa: 'نهایی‌شدن', fr: 'Clôture' },
        { en: 'Payslips issued', fa: 'صدور فیش', fr: 'Bulletins émis' },
        { en: 'Voucher in Finance (optional)', fa: 'سند تعهدی در مالی (اختیاری)', fr: 'Écriture en Finance (en option)' },
      ],
    },
  ],
  reports: [
    { en: 'Headcount by unit and location', fa: 'تعداد کارکنان به تفکیک واحد و مکان', fr: 'Effectifs par unité et établissement' },
    { en: 'Attendance and absence', fa: 'حضور و غیبت', fr: 'Présences et absences' },
    { en: 'Leave balances', fa: 'مانده‌ی مرخصی', fr: 'Soldes de congés' },
    { en: 'Payroll summary', fa: 'خلاصه‌ی حقوق', fr: 'Récapitulatif de paie' },
    { en: 'Outstanding loans', fa: 'مانده‌ی وام‌ها', fr: 'Encours de prêts' },
    { en: 'Contracts nearing expiry', fa: 'قراردادهای رو به پایان', fr: 'Contrats arrivant à échéance' },
  ],
  uses: [
    {
      industry: { en: 'Professional services', fa: 'خدمات حرفه‌ای', fr: 'Services professionnels' },
      text: {
        en: 'Records, leave and payroll for consultants and staff, with payroll entries sent to PAX Finance.',
        fa: 'پرونده، مرخصی و حقوق مشاوران و کارکنان، با ارسال سند حقوق به PAX Finance.',
        fr: 'Dossiers, congés et paie des consultants et collaborateurs, avec écritures de paie envoyées à PAX Finance.',
      },
      with: ['finance', 'company-management'],
    },
    {
      industry: { en: 'Manufacturing and industrial', fa: 'تولید و صنعت', fr: 'Industrie et production' },
      text: {
        en: 'Attendance for teams across several locations, feeding one monthly payroll.',
        fa: 'حضور تیم‌ها در چند مکان، پایه‌ی یک حقوق ماهانه‌ی واحد.',
        fr: 'Présences des équipes sur plusieurs établissements, pour une paie mensuelle unique.',
      },
      with: ['finance'],
    },
    {
      industry: { en: 'Construction, EPC and infrastructure', fa: 'ساخت، EPC و زیرساخت', fr: 'Construction, EPC et infrastructures' },
      text: {
        en: 'Attendance can come from approved PAX Site daily reports, while pay details stay private to HR.',
        fa: 'حضور نیرو می‌تواند از گزارش روزانه‌ی تأییدشده‌ی PAX Site بیاید و اطلاعات حقوق نزد منابع انسانی محرمانه بماند.',
        fr: 'Les présences peuvent provenir des rapports journaliers validés de PAX Site, tandis que la paie reste confidentielle au sein des RH.',
      },
      with: ['site', 'finance'],
    },
  ],
  security: [
    {
      title: { en: 'Pay as sensitive data', fa: 'حقوق، داده‌ی حساس', fr: 'La paie, donnée sensible' },
      text: {
        en: 'Designed so that salaries, benefits, loans and other people’s payslips stay masked without a dedicated permission.',
        fa: 'طراحی‌شده تا حقوق، مزایا، وام و فیش دیگران بدون مجوز ویژه پوشیده بماند.',
        fr: 'Conçu pour que salaires, avantages, prêts et bulletins d’autrui restent masqués sans autorisation dédiée.',
      },
    },
    {
      title: { en: 'Personal identifiers', fa: 'شناسه‌های شخصی', fr: 'Identifiants personnels' },
      text: {
        en: 'Identity numbers, personal contacts and bank accounts are designed as separate sensitive classes, each with its own view permission.',
        fa: 'شماره‌های هویتی، اطلاعات تماس شخصی و حساب بانکی به‌عنوان دسته‌های حساس جدا طراحی شده‌اند، هرکدام با مجوز مشاهده‌ی خود.',
        fr: 'Numéros d’identité, coordonnées personnelles et comptes bancaires sont conçus comme classes sensibles distinctes, chacune avec son droit de consultation.',
      },
    },
    {
      title: { en: 'Access to own records', fa: 'دسترسی به سوابق خود', fr: 'Accès à ses propres données' },
      text: {
        en: 'Designed so that each employee sees only their own payslips, leave and details.',
        fa: 'طراحی‌شده تا هر کارمند فقط فیش، مرخصی و اطلاعات خودش را ببیند.',
        fr: 'Conçu pour que chaque salarié ne voie que ses bulletins, ses congés et ses informations.',
      },
    },
    {
      title: { en: 'Calculation and finalisation apart', fa: 'جدایی محاسبه و نهایی‌کردن', fr: 'Calcul et clôture séparés' },
      text: {
        en: 'An optional rule designed so that the person who calculates payroll cannot also finalise it.',
        fa: 'قاعده‌ای اختیاری که طراحی شده تا محاسبه‌کننده‌ی حقوق نتواند خودش آن را نهایی کند.',
        fr: 'Une règle facultative conçue pour que la personne qui calcule la paie ne puisse pas aussi la clôturer.',
      },
    },
  ],
  faq: [
    {
      q: { en: 'Does PAX HR need projects?', fa: 'آیا PAX HR به پروژه نیاز دارد؟', fr: 'PAX HR nécessite-t-il des projets ?' },
      a: {
        en: 'No. It is designed for the whole company, by unit and location; allocating people to projects is optional.',
        fa: 'خیر. برای کل شرکت، به تفکیک واحد و مکان طراحی شده است؛ تخصیص افراد به پروژه اختیاری است.',
        fr: 'Non. Il est conçu pour toute l’entreprise, par unité et établissement ; l’affectation à des projets est facultative.',
      },
    },
    {
      q: { en: 'Can we run payroll without PAX Finance?', fa: 'آیا بدون PAX Finance می‌توان حقوق را اجرا کرد؟', fr: 'Peut-on faire la paie sans PAX Finance ?' },
      a: {
        en: 'Yes. Payroll is designed to be finalised in PAX HR; results can be exported, or sent to PAX Finance as a voucher if you add it later.',
        fa: 'بله. حقوق در PAX HR نهایی می‌شود؛ نتیجه را می‌توان خروجی گرفت یا اگر بعداً PAX Finance را افزودید، به‌صورت سند به آن فرستاد.',
        fr: 'Oui. La paie est conçue pour être clôturée dans PAX HR ; les résultats peuvent être exportés, ou envoyés à PAX Finance sous forme d’écriture si vous l’ajoutez plus tard.',
      },
    },
    {
      q: { en: 'When can we start using PAX HR?', fa: 'از چه زمانی می‌توان از PAX HR استفاده کرد؟', fr: 'Quand pourra-t-on utiliser PAX HR ?' },
      a: {
        en: 'PAX HR is planned: designed and on the roadmap, not yet built. Join the early-access list to hear when it opens, or request a walkthrough of the design.',
        fa: 'PAX HR برنامه‌ریزی‌شده است: طراحی شده و در نقشه‌ی راه است، ولی هنوز ساخته نشده. در فهرست دسترسی زودهنگام ثبت‌نام کنید تا از آغاز آن باخبر شوید، یا معرفی طراحی را درخواست کنید.',
        fr: 'PAX HR est planifié : conçu et inscrit à la feuille de route, mais pas encore construit. Rejoignez l’accès anticipé pour être informé de son ouverture, ou demandez une présentation de la conception.',
      },
    },
  ],
};

export default page;
