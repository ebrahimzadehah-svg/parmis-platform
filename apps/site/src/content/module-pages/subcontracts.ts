import type { ModulePage } from '../types';

/* PAX Subcontracts (subcontracts). Scope and owned data: ARCHITECTURE_BLUEPRINT §3-3 (subcontract agreement, measured
   work, statements, deductions, advances and retention in a contract ledger); connections: §5 events and catalog
   EDGES. Status: Planned. Billing jargon is explained in plain words. */
const page: ModulePage = {
  slug: 'subcontracts',
  hero: {
    title: {
      en: 'Subcontractor payments, with every deduction explained',
      fa: 'پرداخت پیمانکاران، با توضیح هر کسر',
      fr: 'Paiements des sous-traitants, chaque déduction expliquée',
    },
    lead: {
      en: 'Subcontract agreements, measured work, statements, deductions, advances and retention in one contract ledger. Designed to send approved statements to PAX Finance as accruals and payment requests.',
      fa: 'قرارداد پیمانکار جزء، کارکرد، صورت‌وضعیت، کسورات، پیش‌پرداخت و سپرده در یک دفتر قراردادی؛ طراحی‌شده تا صورت‌وضعیت تأییدشده به‌صورت سند تعهدی و درخواست پرداخت به PAX Finance برود.',
      fr: 'Contrats de sous-traitance, travaux mesurés, situations, déductions, avances et retenues de garantie dans un registre par contrat. Conçu pour transmettre les situations validées à PAX Finance en charges à payer et demandes de paiement.',
    },
  },
  who: {
    en: 'Subcontract managers, commercial teams, reviewers of measured work and accounts payable teams.',
    fa: 'مدیران قرارداد پیمانکاران، تیم‌های بازرگانی، کارشناسان رسیدگی کارکرد و کارشناسان حساب‌های پرداختنی.',
    fr: 'Responsables de la sous-traitance, équipes commerciales, vérificateurs des travaux mesurés et comptabilité fournisseurs.',
  },
  standalone: {
    en: 'Used alone, PAX Subcontracts is designed for measured work entered by hand or imported, with approved statements exported for payment in your own accounting.',
    fa: 'PAX Subcontracts به‌تنهایی برای کارکردی طراحی شده است که دستی ثبت یا از فایل وارد می‌شود؛ صورت‌وضعیت تأییدشده برای پرداخت در حسابداری خود شما خروجی گرفته می‌شود.',
    fr: 'Utilisé seul, PAX Subcontracts est conçu pour des travaux mesurés saisis ou importés ; les situations validées sont exportées pour paiement dans votre propre comptabilité.',
  },
  values: [
    {
      title: { en: 'One ledger per agreement', fa: 'یک دفتر برای هر قرارداد', fr: 'Un registre par contrat' },
      text: {
        en: 'Value, statements, deductions, advances and retention for each agreement, in one running balance.',
        fa: 'مبلغ، صورت‌وضعیت‌ها، کسورات، پیش‌پرداخت و سپرده‌ی هر قرارداد در یک مانده‌ی جاری.',
        fr: 'Montant, situations, déductions, avances et retenues de chaque contrat, dans un solde toujours à jour.',
      },
    },
    {
      title: { en: 'Deductions calculated, not typed', fa: 'کسورات محاسبه‌شده، نه تایپ‌شده', fr: 'Des déductions calculées, pas ressaisies' },
      text: {
        en: 'Advance recovery, retention and other deductions designed to be calculated on each statement from the agreement’s terms.',
        fa: 'استهلاک پیش‌پرداخت، سپرده و سایر کسورات طوری طراحی شده‌اند که در هر صورت‌وضعیت از شرایط قرارداد محاسبه شوند.',
        fr: 'Remboursement d’avance, retenue de garantie et autres déductions conçus pour être calculés sur chaque situation selon les clauses du contrat.',
      },
    },
    {
      title: { en: 'No double payments', fa: 'بدون پرداخت تکراری', fr: 'Pas de double paiement' },
      text: {
        en: 'Each payment request is linked to one approved statement, with payment status returned from PAX Finance.',
        fa: 'هر درخواست پرداخت به یک صورت‌وضعیت تأییدشده وصل است و وضعیت پرداخت از PAX Finance برمی‌گردد.',
        fr: 'Chaque demande de paiement est liée à une situation validée, avec le statut de paiement renvoyé par PAX Finance.',
      },
    },
  ],
  challenges: [
    {
      pain: {
        en: 'Deductions and retention are calculated by hand.',
        fa: 'کسورات و سپرده دستی محاسبه می‌شوند.',
        fr: 'Déductions et retenues sont calculées à la main.',
      },
      answer: {
        en: 'Deduction rules set once per agreement and designed to apply to every statement.',
        fa: 'قواعد کسورات یک بار برای هر قرارداد تعریف و طوری طراحی شده‌اند که در هر صورت‌وضعیت اعمال شوند.',
        fr: 'Des règles de déduction définies une fois par contrat et conçues pour s’appliquer à chaque situation.',
      },
    },
    {
      pain: {
        en: 'Payments are duplicated or missed.',
        fa: 'پرداخت‌ها تکراری یا فراموش می‌شوند.',
        fr: 'Des paiements sont faits deux fois ou oubliés.',
      },
      answer: {
        en: 'Payment requests tied to approved statements, with a running balance of what is due, paid and retained.',
        fa: 'درخواست پرداخت وابسته به صورت‌وضعیت تأییدشده، با مانده‌ی جاری از مبالغ قابل پرداخت، پرداخت‌شده و نگه‌داشته‌شده.',
        fr: 'Des demandes de paiement liées aux situations validées, avec un solde à jour du dû, du payé et du retenu.',
      },
    },
    {
      pain: {
        en: 'Measured work does not match what was actually done.',
        fa: 'کارکرد ثبت‌شده با کار واقعی نمی‌خواند.',
        fr: 'Les travaux mesurés ne correspondent pas à la réalité.',
      },
      answer: {
        en: 'Measured work entered against agreement items, or received from PAX Site when it is used.',
        fa: 'کارکرد در برابر ردیف‌های قرارداد ثبت می‌شود یا، اگر PAX Site استفاده شود، از آن می‌رسد.',
        fr: 'Des travaux mesurés saisis sur les postes du contrat, ou reçus de PAX Site s’il est utilisé.',
      },
    },
    {
      pain: {
        en: 'Finance sees the cost only when the invoice arrives.',
        fa: 'مالی هزینه را فقط با رسیدن فاکتور می‌بیند.',
        fr: 'La finance ne voit la charge qu’à réception de la facture.',
      },
      answer: {
        en: 'Approved statements designed to create an accrual in PAX Finance straight away.',
        fa: 'صورت‌وضعیت تأییدشده طوری طراحی شده که بی‌درنگ در PAX Finance سند تعهدی بسازد.',
        fr: 'Des situations validées conçues pour créer aussitôt une charge à payer dans PAX Finance.',
      },
    },
  ],
  features: [
    {
      title: { en: 'Subcontract agreements', fa: 'قرارداد پیمانکار', fr: 'Contrats de sous-traitance' },
      text: {
        en: 'An agreement for each subcontractor, with scope, items, rates and payment terms.',
        fa: 'قرارداد هر پیمانکار با دامنه‌ی کار، ردیف‌ها، نرخ‌ها و شرایط پرداخت.',
        fr: 'Un contrat par sous-traitant, avec périmètre, postes, prix et conditions de paiement.',
      },
    },
    {
      title: { en: 'Measured work', fa: 'کارکرد', fr: 'Travaux mesurés' },
      text: {
        en: 'Work measured per period against agreement items.',
        fa: 'کارکرد هر دوره در برابر ردیف‌های قرارداد.',
        fr: 'Travaux mesurés par période sur les postes du contrat.',
      },
    },
    {
      title: { en: 'Statements', fa: 'صورت‌وضعیت پیمانکار', fr: 'Situations' },
      text: {
        en: 'Periodic subcontractor statements (claims for work done), reviewed and approved.',
        fa: 'صورت‌وضعیت دوره‌ای پیمانکار (مطالبه‌ی بهای کار انجام‌شده)، با رسیدگی و تأیید.',
        fr: 'Situations périodiques du sous-traitant (demande de paiement des travaux réalisés), revues et validées.',
      },
    },
    {
      title: { en: 'Deductions', fa: 'کسورات', fr: 'Déductions' },
      text: {
        en: 'Contractual and one-off deductions, each with its reason, applied per statement.',
        fa: 'کسورات قراردادی و موردی، هرکدام با دلیل، در هر صورت‌وضعیت.',
        fr: 'Déductions contractuelles et ponctuelles, chacune motivée, appliquées à chaque situation.',
      },
    },
    {
      title: { en: 'Advances', fa: 'پیش‌پرداخت', fr: 'Avances' },
      text: {
        en: 'Advance payments and their recovery across statements.',
        fa: 'پیش‌پرداخت و استهلاک آن در صورت‌وضعیت‌های بعدی.',
        fr: 'Avances versées et leur remboursement au fil des situations.',
      },
    },
    {
      title: { en: 'Retention', fa: 'سپرده‌ی حسن انجام کار', fr: 'Retenue de garantie' },
      text: {
        en: 'An amount held back on each statement as security, and its later release.',
        fa: 'مبلغی که از هر صورت‌وضعیت به‌عنوان تضمین کسر می‌شود و آزادسازی بعدی آن.',
        fr: 'Un montant retenu sur chaque situation en garantie, puis sa libération.',
      },
    },
    {
      title: { en: 'Contract ledger', fa: 'دفتر قراردادی', fr: 'Registre du contrat' },
      text: {
        en: 'A running balance per agreement: value, approved, paid, retained and remaining.',
        fa: 'مانده‌ی جاری هر قرارداد: مبلغ، تأییدشده، پرداخت‌شده، نگه‌داشته‌شده و باقی‌مانده.',
        fr: 'Un solde à jour par contrat : montant, validé, payé, retenu et reste à réaliser.',
      },
    },
  ],
  workflows: [
    {
      title: { en: 'Measured work to payment request', fa: 'از کارکرد تا درخواست پرداخت', fr: 'De la mesure à la demande de paiement' },
      steps: [
        { en: 'Work measured', fa: 'ثبت کارکرد', fr: 'Travaux mesurés' },
        { en: 'Statement submitted', fa: 'ارسال صورت‌وضعیت', fr: 'Situation soumise' },
        { en: 'Reviewed', fa: 'رسیدگی', fr: 'Revue' },
        { en: 'Approved within authority', fa: 'تأیید در حد اختیار', fr: 'Validation selon le seuil' },
        { en: 'Accrual and payment request in Finance (optional)', fa: 'سند تعهدی و درخواست پرداخت در مالی (اختیاری)', fr: 'Charge à payer et demande de paiement en Finance (en option)' },
      ],
    },
    {
      title: { en: 'Retention release', fa: 'آزادسازی سپرده', fr: 'Libération de la retenue' },
      steps: [
        { en: 'Release requested', fa: 'درخواست آزادسازی', fr: 'Libération demandée' },
        { en: 'Conditions checked', fa: 'بررسی شرایط', fr: 'Conditions vérifiées' },
        { en: 'Approved', fa: 'تأیید', fr: 'Validée' },
        { en: 'Payment request', fa: 'درخواست پرداخت', fr: 'Demande de paiement' },
        { en: 'Ledger updated', fa: 'به‌روزرسانی دفتر قراردادی', fr: 'Registre mis à jour' },
      ],
    },
  ],
  reports: [
    { en: 'Subcontract register', fa: 'فهرست قراردادهای پیمانکاران', fr: 'Registre des sous-traitances' },
    { en: 'Statements awaiting approval', fa: 'صورت‌وضعیت‌های در انتظار تأیید', fr: 'Situations en attente de validation' },
    { en: 'Deductions by subcontractor', fa: 'کسورات به تفکیک پیمانکار', fr: 'Déductions par sous-traitant' },
    { en: 'Outstanding advances', fa: 'مانده‌ی پیش‌پرداخت‌ها', fr: 'Avances non remboursées' },
    { en: 'Retention held and released', fa: 'سپرده‌های نگه‌داشته و آزادشده', fr: 'Retenues prélevées et libérées' },
    { en: 'Paid vs approved by agreement', fa: 'پرداخت‌شده در برابر تأییدشده برای هر قرارداد', fr: 'Payé et validé par contrat' },
  ],
  uses: [
    {
      industry: { en: 'Construction and infrastructure', fa: 'ساختمان و زیرساخت', fr: 'Construction et infrastructures' },
      text: {
        en: 'Measured work from PAX Site, statements approved by the commercial team and payment requests in PAX Finance.',
        fa: 'کارکرد از PAX Site، تأیید صورت‌وضعیت در تیم بازرگانی و درخواست پرداخت در PAX Finance.',
        fr: 'Travaux mesurés issus de PAX Site, situations validées par l’équipe commerciale et demandes de paiement dans PAX Finance.',
      },
      with: ['site', 'finance'],
    },
    {
      industry: { en: 'EPC and energy', fa: 'EPC و انرژی', fr: 'EPC et énergie' },
      text: {
        en: 'Subcontractor progress tracked against the project schedule, with deductions and retention per agreement.',
        fa: 'پیشرفت پیمانکاران در برابر برنامه‌ی پروژه، با کسورات و سپرده برای هر قرارداد.',
        fr: 'Avancement des sous-traitants suivi par rapport au planning, avec déductions et retenues par contrat.',
      },
      with: ['project-controls', 'finance'],
    },
    {
      industry: { en: 'Manufacturing and industrial', fa: 'تولید و صنعت', fr: 'Industrie et production' },
      text: {
        en: 'Maintenance and installation contractors paid for measured work, with no projects required.',
        fa: 'پیمانکاران نگهداری و نصب، با پرداخت بر پایه‌ی کارکرد و بدون نیاز به پروژه.',
        fr: 'Prestataires de maintenance et d’installation payés sur travaux mesurés, sans projet requis.',
      },
      with: ['finance'],
    },
  ],
  security: [
    {
      title: { en: 'Rates as sensitive data', fa: 'نرخ‌ها، داده‌ی حساس', fr: 'Des prix sensibles' },
      text: {
        en: 'Subcontract rates and amounts are designed to stay masked for users without a dedicated permission.',
        fa: 'نرخ و مبلغ ردیف‌های پیمانکار طوری طراحی شده‌اند که برای کاربران بدون مجوز ویژه پوشیده بمانند.',
        fr: 'Prix et montants des postes sont conçus pour rester masqués sans autorisation dédiée.',
      },
    },
    {
      title: { en: 'Own records only', fa: 'فقط سوابق خود', fr: 'Uniquement ses propres données' },
      text: {
        en: 'Subcontractor users, if invited, are designed to see only their own agreements, statements and payments, with access that expires.',
        fa: 'کاربر پیمانکار، اگر دعوت شود، فقط قرارداد، صورت‌وضعیت و پرداخت‌های خودش را خواهد دید و دسترسی‌اش تاریخ انقضا دارد.',
        fr: 'Un sous-traitant invité est conçu pour ne voir que ses contrats, situations et paiements, avec un accès à durée limitée.',
      },
    },
    {
      title: { en: 'Separation of duties', fa: 'تفکیک وظایف', fr: 'Séparation des tâches' },
      text: {
        en: 'Designed so that the person who requests a payment is never the one who makes it.',
        fa: 'طراحی‌شده تا درخواست‌کننده‌ی پرداخت هرگز خودش پرداخت‌کننده نباشد.',
        fr: 'Conçu pour que le demandeur d’un paiement ne soit jamais celui qui l’exécute.',
      },
    },
    {
      title: { en: 'Approval-authority limits', fa: 'سقف اختیار تأیید', fr: 'Seuils de validation' },
      text: {
        en: 'Statement approvals are designed to respect each approver’s limit by amount and currency.',
        fa: 'تأیید صورت‌وضعیت طوری طراحی شده که سقف اختیار هر تأییدکننده را بر اساس مبلغ و ارز رعایت کند.',
        fr: 'La validation des situations est conçue pour respecter le seuil de chaque valideur selon le montant et la devise.',
      },
    },
  ],
  faq: [
    {
      q: { en: 'Is PAX Subcontracts only for construction?', fa: 'آیا PAX Subcontracts فقط برای ساخت است؟', fr: 'PAX Subcontracts est-il réservé à la construction ?' },
      a: {
        en: 'No. It is designed for any company that pays outside contractors for measured work, such as installation, maintenance or engineering services.',
        fa: 'خیر. برای هر شرکتی طراحی شده است که بهای کار اندازه‌گیری‌شده را به پیمانکار بیرونی می‌پردازد، مانند نصب، نگهداری یا خدمات مهندسی.',
        fr: 'Non. Il est conçu pour toute entreprise qui paie des prestataires externes sur travaux mesurés : installation, maintenance ou ingénierie.',
      },
    },
    {
      q: { en: 'Can we use it without PAX Finance?', fa: 'آیا بدون PAX Finance قابل استفاده است؟', fr: 'Peut-on l’utiliser sans PAX Finance ?' },
      a: {
        en: 'Yes. Approved statements can be exported for payment in your accounting; with PAX Finance, they are designed to become accruals and payment requests.',
        fa: 'بله. صورت‌وضعیت تأییدشده برای پرداخت در حسابداری شما خروجی گرفته می‌شود؛ با PAX Finance، به سند تعهدی و درخواست پرداخت تبدیل خواهد شد.',
        fr: 'Oui. Les situations validées peuvent être exportées pour paiement dans votre comptabilité ; avec PAX Finance, elles sont conçues pour devenir charges à payer et demandes de paiement.',
      },
    },
    {
      q: { en: 'When can we start using PAX Subcontracts?', fa: 'از چه زمانی می‌توان از PAX Subcontracts استفاده کرد؟', fr: 'Quand pourra-t-on utiliser PAX Subcontracts ?' },
      a: {
        en: 'PAX Subcontracts is planned: designed and on the roadmap, not yet built. Join the early-access list to hear when it opens, or request a walkthrough of the design.',
        fa: 'PAX Subcontracts برنامه‌ریزی‌شده است: طراحی شده و در نقشه‌ی راه است، ولی هنوز ساخته نشده. در فهرست دسترسی زودهنگام ثبت‌نام کنید تا از آغاز آن باخبر شوید، یا معرفی طراحی را درخواست کنید.',
        fr: 'PAX Subcontracts est planifié : conçu et inscrit à la feuille de route, mais pas encore construit. Rejoignez l’accès anticipé pour être informé de son ouverture, ou demandez une présentation de la conception.',
      },
    },
  ],
};

export default page;
