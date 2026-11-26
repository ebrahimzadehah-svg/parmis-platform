import type { ModulePage } from '../types';

/* PAX Finance (finance). Scope and owned data: ARCHITECTURE_BLUEPRINT §3-3; connections: §5 events and catalog EDGES.
   Status: Planned, so every capability is phrased as design. Company and legal-entity level; projects are optional. */
const page: ModulePage = {
  slug: 'finance',
  hero: {
    title: {
      en: 'Your ledger, connected to the work behind it',
      fa: 'دفتر کل، پیوسته با عملیات پشت هر سند',
      fr: 'Une comptabilité reliée aux opérations qui l’alimentent',
    },
    lead: {
      en: 'General ledger, invoices, payments, treasury and commitments in one module. Designed to receive entries from approved work in other modules, and to work on its own when you start with Finance alone.',
      fa: 'دفتر کل، فاکتورها، دریافت و پرداخت، خزانه‌داری و تعهدات در یک ماژول؛ طراحی‌شده تا سند را از کار تأییدشده در ماژول‌های دیگر بگیرد و وقتی فقط با مالی شروع می‌کنید، مستقل کار کند.',
      fr: 'Grand livre, factures, encaissements et décaissements, trésorerie et engagements dans un seul module. Conçu pour recevoir les écritures issues du travail validé dans les autres modules, et pour fonctionner seul si vous commencez par la Finance.',
    },
  },
  who: {
    en: 'Finance directors, financial controllers, accountants, treasurers and accounts payable and receivable teams.',
    fa: 'مدیران مالی، کارشناسان کنترل مالی، حسابداران، خزانه‌داران و کارشناسان حساب‌های دریافتنی و پرداختنی.',
    fr: 'Directeurs financiers, contrôleurs financiers, comptables, trésoriers et équipes comptabilité clients et fournisseurs.',
  },
  standalone: {
    en: 'Used alone with PAX Core, PAX Finance is designed for vouchers and invoices entered by hand or imported; entries from other modules arrive only once those modules are switched on.',
    fa: 'PAX Finance به‌تنهایی و فقط با PAX Core برای ثبت دستی یا ورود سند و فاکتور از فایل طراحی شده است؛ سندهای ماژول‌های دیگر فقط پس از فعال‌شدن آن ماژول‌ها می‌رسند.',
    fr: 'Utilisé seul avec PAX Core, PAX Finance est conçu pour des écritures et des factures saisies à la main ou importées ; les écritures des autres modules n’arrivent qu’une fois ces modules activés.',
  },
  values: [
    {
      title: { en: 'One ledger, many sources', fa: 'یک دفتر، چند منبع', fr: 'Un grand livre, plusieurs sources' },
      text: {
        en: 'Entries designed to come from finalised payroll, customer billing, purchase orders and subcontractor statements, each linked back to its source.',
        fa: 'سندهایی که قرار است از حقوق نهایی‌شده، صورتحساب مشتری، سفارش خرید و صورت‌وضعیت پیمانکار بیایند، هرکدام با پیوند به منبع خود.',
        fr: 'Des écritures prévues pour provenir de la paie clôturée, de la facturation client, des commandes et des situations de sous-traitants, chacune reliée à sa source.',
      },
    },
    {
      title: { en: 'Commitments before invoices', fa: 'تعهد، پیش از فاکتور', fr: 'L’engagement avant la facture' },
      text: {
        en: 'Approved purchase orders are designed to appear as commitments, so spend is visible before the supplier invoice arrives.',
        fa: 'سفارش‌های خرید تأییدشده به‌صورت تعهد دیده خواهند شد تا هزینه پیش از رسیدن فاکتور تأمین‌کننده روشن باشد.',
        fr: 'Les commandes validées apparaîtront comme engagements : la dépense est visible avant l’arrivée de la facture fournisseur.',
      },
    },
    {
      title: { en: 'Works on its own', fa: 'مستقل کار می‌کند', fr: 'Fonctionne seul' },
      text: {
        en: 'Start with PAX Finance and PAX Core alone. Add other modules later; their entries begin to arrive when they are switched on.',
        fa: 'فقط با PAX Finance و PAX Core شروع کنید و ماژول‌های دیگر را بعداً بیفزایید؛ سندهای آن‌ها از زمان فعال‌شدن می‌رسند.',
        fr: 'Commencez avec PAX Finance et PAX Core seuls. Ajoutez d’autres modules plus tard ; leurs écritures arrivent dès leur activation.',
      },
    },
  ],
  challenges: [
    {
      pain: {
        en: 'Invoices and payroll are typed again into accounting.',
        fa: 'فاکتور و حقوق دوباره در حسابداری تایپ می‌شوند.',
        fr: 'Factures et paie sont ressaisies en comptabilité.',
      },
      answer: {
        en: 'Entries designed to be created from approved events in active modules, with manual entry or import where a module is not used.',
        fa: 'سند خودکار از رویدادهای تأییدشده در ماژول‌های فعال، و ثبت دستی یا ورود از فایل وقتی ماژولی استفاده نمی‌شود.',
        fr: 'Des écritures conçues pour naître des événements validés des modules actifs, avec saisie manuelle ou import lorsqu’un module n’est pas utilisé.',
      },
    },
    {
      pain: {
        en: 'Spend becomes visible only when the invoice arrives.',
        fa: 'هزینه فقط وقتی فاکتور می‌رسد دیده می‌شود.',
        fr: 'La dépense n’apparaît qu’à réception de la facture.',
      },
      answer: {
        en: 'Commitments from approved purchase orders and accruals from approved subcontractor statements, so spend shows up early.',
        fa: 'تعهد از سفارش خرید تأییدشده و سند تعهدی از صورت‌وضعیت تأییدشده‌ی پیمانکار، تا هزینه زودتر دیده شود.',
        fr: 'Engagements issus des commandes validées et charges à payer issues des situations de sous-traitants validées, pour voir la dépense plus tôt.',
      },
    },
    {
      pain: {
        en: 'Payments are approved by e-mail, with no limits.',
        fa: 'پرداخت‌ها با ایمیل و بدون سقف تأیید می‌شوند.',
        fr: 'Les paiements sont validés par e-mail, sans plafond.',
      },
      answer: {
        en: 'One approval workflow with approval-authority limits, delegation and separation of duties.',
        fa: 'یک گردش تأیید با سقف اختیار، جانشینی و تفکیک وظایف.',
        fr: 'Un circuit de validation unique, avec seuils de délégation, suppléance et séparation des tâches.',
      },
    },
    {
      pain: {
        en: 'Legal entities and currencies live in separate spreadsheets.',
        fa: 'اشخاص حقوقی و ارزها در صفحه‌گسترده‌های جدا نگهداری می‌شوند.',
        fr: 'Entités juridiques et devises vivent dans des tableurs séparés.',
      },
      answer: {
        en: 'Legal entities from PAX Core and amounts in several currencies, with exchange rates, in one ledger.',
        fa: 'اشخاص حقوقی از PAX Core و مبالغ چندارزی با نرخ تبدیل، در یک دفتر.',
        fr: 'Entités juridiques issues de PAX Core et montants multidevises avec taux de change, dans un même grand livre.',
      },
    },
  ],
  features: [
    {
      title: { en: 'General ledger', fa: 'دفتر کل', fr: 'Grand livre' },
      text: {
        en: 'Chart of accounts, detail accounts and vouchers, approved before posting.',
        fa: 'سرفصل حساب‌ها، حساب‌های تفصیلی و سند حسابداری، با تأیید پیش از ثبت قطعی.',
        fr: 'Plan comptable, comptes auxiliaires et écritures, validées avant comptabilisation.',
      },
    },
    {
      title: { en: 'Sales and purchase invoices', fa: 'فاکتور فروش و خرید', fr: 'Factures de vente et d’achat' },
      text: {
        en: 'Customer and supplier invoices, each linked to its source document.',
        fa: 'فاکتورهای مشتری و تأمین‌کننده، هرکدام با پیوند به سند منبع.',
        fr: 'Factures clients et fournisseurs, chacune reliée à son document d’origine.',
      },
    },
    {
      title: { en: 'Receipts and payments', fa: 'دریافت و پرداخت', fr: 'Encaissements et décaissements' },
      text: {
        en: 'Payment requests, payments and receipts, with payment status returned to the source module when it is connected.',
        fa: 'درخواست پرداخت، پرداخت و دریافت؛ وضعیت پرداخت به ماژول منبع، اگر متصل باشد، برمی‌گردد.',
        fr: 'Demandes de paiement, paiements et encaissements ; le statut revient au module d’origine s’il est connecté.',
      },
    },
    {
      title: { en: 'Petty cash', fa: 'تنخواه‌گردان', fr: 'Caisses' },
      text: {
        en: 'Petty-cash funds, replenishment and settlement.',
        fa: 'تنخواه‌گردان‌ها، تأمین مجدد و تسویه.',
        fr: 'Fonds de caisse, réapprovisionnement et régularisation.',
      },
    },
    {
      title: { en: 'Treasury', fa: 'خزانه‌داری', fr: 'Trésorerie' },
      text: {
        en: 'Cash and bank positions, with amounts in several currencies.',
        fa: 'موجودی نقد و بانک، با مبالغ به چند ارز.',
        fr: 'Positions de caisse et de banque, en plusieurs devises.',
      },
    },
    {
      title: { en: 'Commitments', fa: 'تعهدات', fr: 'Engagements' },
      text: {
        en: 'Open commitments from approved orders, compared with actual spend.',
        fa: 'تعهدات باز از سفارش‌های تأییدشده، در برابر هزینه‌ی واقعی.',
        fr: 'Engagements ouverts issus des commandes validées, comparés au réalisé.',
      },
    },
    {
      title: { en: 'Guarantees', fa: 'ضمانت‌نامه‌ها', fr: 'Garanties' },
      text: {
        en: 'Bank guarantees given and received, with their amounts and expiry dates.',
        fa: 'ضمانت‌نامه‌های بانکی داده‌شده و دریافتی، با مبلغ و تاریخ انقضا.',
        fr: 'Garanties bancaires émises et reçues, avec leur montant et leur échéance.',
      },
    },
    {
      title: { en: 'Financial reports', fa: 'گزارش‌های مالی', fr: 'États financiers' },
      text: {
        en: 'Ledgers, balances, ageing and commitments by legal entity, cost centre or, optionally, project.',
        fa: 'دفاتر، تراز، تحلیل سنی و تعهدات به تفکیک شخص حقوقی، مرکز هزینه یا در صورت نیاز پروژه.',
        fr: 'Grands livres, balances, balance âgée et engagements par entité, centre de coûts ou, en option, par projet.',
      },
    },
  ],
  workflows: [
    {
      title: { en: 'Voucher approval', fa: 'تأیید سند حسابداری', fr: 'Validation d’une écriture' },
      steps: [
        { en: 'Draft', fa: 'پیش‌نویس', fr: 'Brouillon' },
        { en: 'Submitted', fa: 'ارسال برای تأیید', fr: 'Soumise' },
        { en: 'Reviewed', fa: 'بررسی', fr: 'Revue' },
        { en: 'Approved within limit', fa: 'تأیید در حد اختیار', fr: 'Validée dans la limite du seuil' },
        { en: 'Posted', fa: 'ثبت قطعی', fr: 'Comptabilisée' },
      ],
    },
    {
      title: { en: 'Payment request', fa: 'درخواست پرداخت', fr: 'Demande de paiement' },
      steps: [
        { en: 'Requested', fa: 'ثبت درخواست', fr: 'Demandée' },
        { en: 'Approved', fa: 'تأیید', fr: 'Validée' },
        { en: 'Paid', fa: 'پرداخت', fr: 'Payée' },
        { en: 'Status back to the source', fa: 'بازگشت وضعیت به منبع', fr: 'Statut renvoyé à la source' },
      ],
    },
  ],
  reports: [
    { en: 'Trial balance', fa: 'تراز آزمایشی', fr: 'Balance générale' },
    { en: 'General ledger and account statements', fa: 'دفتر کل و گردش حساب‌ها', fr: 'Grand livre et relevés de comptes' },
    { en: 'Receivables and payables ageing', fa: 'تحلیل سنی مطالبات و بدهی‌ها', fr: 'Balance âgée clients et fournisseurs' },
    { en: 'Cash and treasury position', fa: 'وضعیت نقدینگی و خزانه', fr: 'Position de trésorerie' },
    { en: 'Commitments vs actuals', fa: 'تعهدات در برابر واقعی', fr: 'Engagements et réalisé' },
    { en: 'Cost by cost centre (optionally by project)', fa: 'هزینه به تفکیک مرکز هزینه (و در صورت نیاز پروژه)', fr: 'Coûts par centre de coûts (et par projet en option)' },
  ],
  uses: [
    {
      industry: { en: 'Professional services and consulting', fa: 'خدمات حرفه‌ای و مشاوره', fr: 'Services professionnels et conseil' },
      text: {
        en: 'Client invoicing and receivables, with payroll entries from PAX HR; no projects needed.',
        fa: 'صدور فاکتور مشتری و پیگیری مطالبات، با سند حقوق از PAX HR؛ بدون نیاز به پروژه.',
        fr: 'Facturation clients et suivi des créances, avec les écritures de paie de PAX HR ; aucun projet requis.',
      },
      with: ['hr', 'company-management'],
    },
    {
      industry: { en: 'Manufacturing and industrial', fa: 'تولید و صنعت', fr: 'Industrie et production' },
      text: {
        en: 'Purchase commitments and payables from PAX Procurement, with stock or accrued cost on goods receipt.',
        fa: 'تعهدات خرید و بدهی به تأمین‌کننده از PAX Procurement، با ثبت موجودی یا هزینه‌ی تعهدی هنگام رسید کالا.',
        fr: 'Engagements d’achat et dettes fournisseurs issus de PAX Procurement, avec stock ou charge à payer à la réception.',
      },
      with: ['procurement', 'equipment'],
    },
    {
      industry: { en: 'Engineering, EPC and construction', fa: 'مهندسی، EPC و ساخت', fr: 'Ingénierie, EPC et construction' },
      text: {
        en: 'Approved customer statements become sales invoices; approved subcontractor statements become accruals and payment requests.',
        fa: 'صورت‌وضعیت تأییدشده‌ی کارفرما فاکتور فروش می‌شود و صورت‌وضعیت تأییدشده‌ی پیمانکار، سند تعهدی و درخواست پرداخت.',
        fr: 'Les situations clients validées deviennent des factures de vente ; celles des sous-traitants, des charges à payer et des demandes de paiement.',
      },
      with: ['contracts', 'subcontracts'],
    },
  ],
  security: [
    {
      title: { en: 'Separation of duties', fa: 'تفکیک وظایف', fr: 'Séparation des tâches' },
      text: {
        en: 'Designed so that the person who prepares a voucher or payment request cannot also post or pay it.',
        fa: 'طراحی‌شده تا تهیه‌کننده‌ی سند یا درخواست پرداخت نتواند خودش آن را ثبت قطعی یا پرداخت کند.',
        fr: 'Conçu pour que la personne qui prépare une écriture ou une demande de paiement ne puisse ni la comptabiliser ni la payer.',
      },
    },
    {
      title: { en: 'Approval-authority limits', fa: 'سقف اختیار تأیید', fr: 'Seuils de validation' },
      text: {
        en: 'Limits by role, amount and currency; above a limit, the next approver will be required.',
        fa: 'سقف بر اساس نقش، مبلغ و ارز؛ بالاتر از سقف، تأیید نفر بعدی لازم خواهد بود.',
        fr: 'Des seuils par rôle, montant et devise ; au-delà, la validation suivante sera requise.',
      },
    },
    {
      title: { en: 'Scope per grant', fa: 'محدوده برای هر نقش', fr: 'Périmètre par attribution' },
      text: {
        en: 'Each role is designed to be granted for the whole company, one legal entity, one project or own records only.',
        fa: 'هر نقش برای کل شرکت، یک شخص حقوقی، یک پروژه یا فقط سوابق خود فرد داده خواهد شد.',
        fr: 'Chaque rôle est conçu pour être attribué sur toute l’entreprise, une entité juridique, un projet ou ses seuls enregistrements.',
      },
    },
    {
      title: { en: 'Sensitive bank details', fa: 'اطلاعات بانکی حساس', fr: 'Coordonnées bancaires sensibles' },
      text: {
        en: 'Counterparty bank details are designed to stay masked without a specific permission; any change needs a second person’s approval and is kept in the audit trail.',
        fa: 'اطلاعات بانکی طرف حساب بدون مجوز ویژه پوشیده می‌ماند؛ هر تغییر به تأیید نفر دوم نیاز دارد و در ردپای ممیزی می‌ماند.',
        fr: 'Les coordonnées bancaires des tiers sont conçues pour rester masquées sans droit spécifique ; toute modification exige l’accord d’une seconde personne et reste dans la piste d’audit.',
      },
    },
  ],
  faq: [
    {
      q: { en: 'Can we use PAX Finance without the other modules?', fa: 'آیا می‌توان PAX Finance را بدون ماژول‌های دیگر به کار برد؟', fr: 'Peut-on utiliser PAX Finance sans les autres modules ?' },
      a: {
        en: 'Yes. It is designed to run with PAX Core alone: enter or import transactions directly, and connect other modules when you need them.',
        fa: 'بله. طراحی شده تا فقط با PAX Core کار کند: تراکنش‌ها را مستقیم ثبت یا از فایل وارد کنید و هر وقت لازم شد ماژول‌های دیگر را متصل کنید.',
        fr: 'Oui. Il est conçu pour fonctionner avec PAX Core seul : saisissez ou importez les opérations directement, puis connectez d’autres modules quand vous en avez besoin.',
      },
    },
    {
      q: { en: 'Do we need projects to use PAX Finance?', fa: 'آیا برای استفاده از PAX Finance به پروژه نیاز داریم؟', fr: 'Faut-il des projets pour utiliser PAX Finance ?' },
      a: {
        en: 'No. Finance is designed for company and legal-entity level; a project is only an optional dimension on entries and reports.',
        fa: 'خیر. مالی برای سطح شرکت و شخص حقوقی طراحی شده است؛ پروژه فقط یک بُعد اختیاری در سندها و گزارش‌هاست.',
        fr: 'Non. La Finance est conçue au niveau de l’entreprise et de l’entité juridique ; le projet n’est qu’un axe facultatif des écritures et des états.',
      },
    },
    {
      q: { en: 'When can we start using PAX Finance?', fa: 'از چه زمانی می‌توان از PAX Finance استفاده کرد؟', fr: 'Quand pourra-t-on utiliser PAX Finance ?' },
      a: {
        en: 'PAX Finance is planned: designed and on the roadmap, not yet built. Join the early-access list to hear when it opens, or request a walkthrough of the design.',
        fa: 'PAX Finance برنامه‌ریزی‌شده است: طراحی شده و در نقشه‌ی راه است، ولی هنوز ساخته نشده. در فهرست دسترسی زودهنگام ثبت‌نام کنید تا از آغاز آن باخبر شوید، یا معرفی طراحی را درخواست کنید.',
        fr: 'PAX Finance est planifié : conçu et inscrit à la feuille de route, mais pas encore construit. Rejoignez l’accès anticipé pour être informé de son ouverture, ou demandez une présentation de la conception.',
      },
    },
  ],
};

export default page;
