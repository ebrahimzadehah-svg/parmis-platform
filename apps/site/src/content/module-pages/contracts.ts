import type { ModulePage } from '../types';

/* PAX Contracts (contracts). Scope and owned data: ARCHITECTURE_BLUEPRINT §3-3 (customer contract, items and price
   list, statements, customer review and disputes, work orders, handover, estimates, guarantees by reference);
   connections: §5 events and catalog EDGES. Status: Planned. Billing jargon is explained in plain words. */
const page: ModulePage = {
  slug: 'contracts',
  hero: {
    title: {
      en: 'Bill customers from the contract, not spreadsheets',
      fa: 'صورتحساب مشتری بر پایه‌ی قرارداد، نه صفحه‌گسترده',
      fr: 'Facturez vos clients depuis le contrat, pas un tableur',
    },
    lead: {
      en: 'Customer contracts, price lists, progress billing, change orders and handover in one module. Designed to turn approved statements into sales invoices when PAX Finance is used.',
      fa: 'قرارداد مشتری، فهرست بها، صورت‌وضعیت، دستور تغییر و تحویل در یک ماژول؛ طراحی‌شده تا صورت‌وضعیت تأییدشده، اگر PAX Finance استفاده شود، به فاکتور فروش تبدیل شود.',
      fr: 'Contrats clients, bordereaux de prix, situations de travaux, avenants et réception dans un seul module. Conçu pour transformer les situations validées en factures de vente lorsque PAX Finance est utilisé.',
    },
  },
  who: {
    en: 'Contract and commercial managers, estimators, billing teams and finance.',
    fa: 'مدیران قرارداد و بازرگانی، برآوردکنندگان، کارشناسان صورت‌وضعیت و تیم مالی.',
    fr: 'Responsables contrats et commerciaux, chargés d’études de prix, équipes de facturation et finance.',
  },
  standalone: {
    en: 'Used alone, PAX Contracts is designed for quantities and progress entered by hand or imported, with approved statements exported or recorded in your own accounting.',
    fa: 'PAX Contracts به‌تنهایی برای مقادیر و درصد پیشرفتی طراحی شده است که دستی ثبت یا از فایل وارد می‌شوند؛ صورت‌وضعیت تأییدشده خروجی گرفته یا در حسابداری خود شما ثبت می‌شود.',
    fr: 'Utilisé seul, PAX Contracts est conçu pour des quantités et un avancement saisis ou importés ; les situations validées sont exportées ou enregistrées dans votre propre comptabilité.',
  },
  values: [
    {
      title: { en: 'Billing from the contract', fa: 'صورتحساب از قرارداد', fr: 'Facturer depuis le contrat' },
      text: {
        en: 'Each statement is designed to be built from contract items and agreed prices, so totals match what was signed.',
        fa: 'هر صورت‌وضعیت طوری طراحی شده که از ردیف‌ها و بهای توافق‌شده‌ی قرارداد ساخته شود تا جمع آن با قرارداد امضاشده بخواند.',
        fr: 'Chaque situation est conçue à partir des postes et des prix du contrat, pour que les totaux correspondent à ce qui a été signé.',
      },
    },
    {
      title: { en: 'Changes on the record', fa: 'تغییرات، ثبت‌شده در سابقه', fr: 'Des modifications tracées' },
      text: {
        en: 'Change orders are designed to update the contract value together with their approval history.',
        fa: 'دستورهای تغییر طوری طراحی شده‌اند که مبلغ قرارداد را همراه با سابقه‌ی تأییدشان به‌روز کنند.',
        fr: 'Les avenants sont conçus pour mettre à jour le montant du contrat avec leur historique de validation.',
      },
    },
    {
      title: { en: 'From quote to handover', fa: 'از پیشنهاد قیمت تا تحویل', fr: 'Du devis à la réception' },
      text: {
        en: 'Estimate, quotation, contract, billing and handover kept in one record.',
        fa: 'برآورد، پیشنهاد قیمت، قرارداد، صورت‌وضعیت و تحویل در یک پرونده.',
        fr: 'Estimation, offre de prix, contrat, situations et réception dans un même dossier.',
      },
    },
  ],
  challenges: [
    {
      pain: {
        en: 'Progress billing (statements of work done in a period) is prepared in spreadsheets.',
        fa: 'صورت‌وضعیت (صورتحساب دوره‌ای بر پایه‌ی کار انجام‌شده) در صفحه‌گسترده تهیه می‌شود.',
        fr: 'Les situations de travaux (facturation à l’avancement) sont préparées dans des tableurs.',
      },
      answer: {
        en: 'Statements built from contract items, with quantities or progress entered, imported or received from connected modules.',
        fa: 'صورت‌وضعیت بر پایه‌ی ردیف‌های قرارداد، با مقادیر یا پیشرفتی که ثبت، از فایل وارد یا از ماژول‌های متصل دریافت می‌شود.',
        fr: 'Des situations établies à partir des postes du contrat, avec quantités ou avancement saisis, importés ou reçus des modules connectés.',
      },
    },
    {
      pain: {
        en: 'Customer adjustments and disputes are hard to follow.',
        fa: 'اصلاحات و اختلاف‌ها در رسیدگی کارفرما به‌سختی پیگیری می‌شوند.',
        fr: 'Les ajustements et litiges lors de la revue client sont difficiles à suivre.',
      },
      answer: {
        en: 'Customer review designed to record each adjusted line and each dispute with its reason, until agreement.',
        fa: 'رسیدگی کارفرما طوری طراحی شده که هر ردیف اصلاح‌شده و هر اختلاف را با دلیل آن تا رسیدن به توافق ثبت کند.',
        fr: 'Une revue client conçue pour tracer chaque ligne ajustée et chaque litige avec sa raison, jusqu’à l’accord.',
      },
    },
    {
      pain: {
        en: 'Approved statements are typed again as invoices.',
        fa: 'صورت‌وضعیت تأییدشده دوباره به‌صورت فاکتور تایپ می‌شود.',
        fr: 'Les situations validées sont ressaisies en factures.',
      },
      answer: {
        en: 'Approved statements designed to create the sales invoice and voucher in PAX Finance, when it is used.',
        fa: 'صورت‌وضعیت تأییدشده، اگر PAX Finance استفاده شود، فاکتور فروش و سند حسابداری را خواهد ساخت.',
        fr: 'Des situations validées conçues pour créer la facture de vente et l’écriture dans PAX Finance, s’il est utilisé.',
      },
    },
    {
      pain: {
        en: 'Change orders are scattered across e-mails and letters.',
        fa: 'دستورهای تغییر در ایمیل‌ها و نامه‌ها پراکنده‌اند.',
        fr: 'Les avenants sont dispersés entre e-mails et courriers.',
      },
      answer: {
        en: 'Change orders recorded against the contract, with letters referenced from PAX Correspondence when it is used.',
        fa: 'دستور تغییر ذیل قرارداد ثبت می‌شود و در صورت استفاده از PAX Correspondence، نامه‌ها به آن ارجاع داده می‌شوند.',
        fr: 'Des avenants enregistrés sur le contrat, avec les courriers référencés depuis PAX Correspondence s’il est utilisé.',
      },
    },
  ],
  features: [
    {
      title: { en: 'Estimates and quotations', fa: 'برآورد و پیشنهاد قیمت', fr: 'Estimations et offres' },
      text: {
        en: 'Cost estimates and price quotations before the contract is signed.',
        fa: 'برآورد هزینه و پیشنهاد قیمت پیش از امضای قرارداد.',
        fr: 'Estimations de coûts et offres de prix avant la signature du contrat.',
      },
    },
    {
      title: { en: 'Contracts and items', fa: 'قرارداد و ردیف‌ها', fr: 'Contrats et postes' },
      text: {
        en: 'Customer contracts with their items, quantities and agreed prices.',
        fa: 'قرارداد مشتری با ردیف‌ها، مقادیر و بهای توافق‌شده.',
        fr: 'Contrats clients avec leurs postes, quantités et prix convenus.',
      },
    },
    {
      title: { en: 'Price lists', fa: 'فهرست بها', fr: 'Bordereaux de prix' },
      text: {
        en: 'Price lists and bills of quantities, meaning itemised lists of work with unit prices.',
        fa: 'فهرست بها و جدول مقادیر، یعنی فهرست ریز کارها با بهای واحد.',
        fr: 'Bordereaux de prix et détails quantitatifs, c’est-à-dire la liste des prestations avec leurs prix unitaires.',
      },
    },
    {
      title: { en: 'Progress billing', fa: 'صورت‌وضعیت', fr: 'Situations de travaux' },
      text: {
        en: 'Periodic statements of work done, valued at contract prices.',
        fa: 'صورت‌وضعیت دوره‌ای کار انجام‌شده، به بهای قرارداد.',
        fr: 'Situations périodiques des travaux réalisés, valorisées aux prix du contrat.',
      },
    },
    {
      title: { en: 'Customer review and disputes', fa: 'رسیدگی و اختلاف', fr: 'Revue client et litiges' },
      text: {
        en: 'Customer adjustments per line, disputes and their resolution.',
        fa: 'اصلاحات کارفرما در هر ردیف، اختلاف‌ها و حل آن‌ها.',
        fr: 'Ajustements du client par ligne, litiges et leur résolution.',
      },
    },
    {
      title: { en: 'Work and change orders', fa: 'دستور کار و تغییر', fr: 'Ordres de service et avenants' },
      text: {
        en: 'Work orders and changes that adjust scope and contract value.',
        fa: 'دستور کار و تغییراتی که دامنه و مبلغ قرارداد را اصلاح می‌کنند.',
        fr: 'Ordres de service et avenants qui ajustent le périmètre et le montant du contrat.',
      },
    },
    {
      title: { en: 'Handover', fa: 'تحویل', fr: 'Réception' },
      text: {
        en: 'Provisional and final handover, with dates and conditions.',
        fa: 'تحویل موقت و قطعی، با تاریخ و شرایط.',
        fr: 'Réception provisoire et définitive, avec dates et conditions.',
      },
    },
    {
      title: { en: 'Guarantees', fa: 'تضامین', fr: 'Garanties' },
      text: {
        en: 'Guarantees required by the contract, referenced with their amounts and expiry.',
        fa: 'ضمانت‌نامه‌های مورد نیاز قرارداد، با مبلغ و تاریخ انقضا.',
        fr: 'Garanties exigées par le contrat, référencées avec leur montant et leur échéance.',
      },
    },
  ],
  workflows: [
    {
      title: { en: 'Statement approval', fa: 'تأیید صورت‌وضعیت', fr: 'Validation d’une situation' },
      steps: [
        { en: 'Quantities or progress entered', fa: 'ثبت مقادیر یا پیشرفت', fr: 'Quantités ou avancement saisis' },
        { en: 'Statement prepared', fa: 'تهیه‌ی صورت‌وضعیت', fr: 'Situation établie' },
        { en: 'Internal review', fa: 'بررسی داخلی', fr: 'Revue interne' },
        { en: 'Sent for customer review', fa: 'ارسال برای رسیدگی کارفرما', fr: 'Envoi pour revue client' },
        { en: 'Approved', fa: 'تأیید نهایی', fr: 'Validée' },
        { en: 'Sales invoice in Finance (optional)', fa: 'فاکتور فروش در مالی (اختیاری)', fr: 'Facture de vente en Finance (en option)' },
      ],
    },
    {
      title: { en: 'Change order', fa: 'دستور تغییر', fr: 'Avenant' },
      steps: [
        { en: 'Change requested', fa: 'درخواست تغییر', fr: 'Modification demandée' },
        { en: 'Priced', fa: 'قیمت‌گذاری', fr: 'Chiffrage' },
        { en: 'Approved within authority', fa: 'تأیید در حد اختیار', fr: 'Validation selon le seuil' },
        { en: 'Agreed with the customer', fa: 'توافق با کارفرما', fr: 'Accord du client' },
        { en: 'Contract value updated', fa: 'به‌روزرسانی مبلغ قرارداد', fr: 'Montant du contrat mis à jour' },
      ],
    },
  ],
  reports: [
    { en: 'Contract register and values', fa: 'فهرست قراردادها و مبالغ', fr: 'Registre des contrats et montants' },
    { en: 'Billed vs contract value', fa: 'صورتحساب‌شده در برابر مبلغ قرارداد', fr: 'Facturé et montant du contrat' },
    { en: 'Statements awaiting customer approval', fa: 'صورت‌وضعیت‌های در انتظار تأیید کارفرما', fr: 'Situations en attente du client' },
    { en: 'Disputed amounts', fa: 'مبالغ مورد اختلاف', fr: 'Montants en litige' },
    { en: 'Change orders by contract', fa: 'دستورهای تغییر به تفکیک قرارداد', fr: 'Avenants par contrat' },
    { en: 'Guarantees nearing expiry', fa: 'تضامین نزدیک به انقضا', fr: 'Garanties arrivant à échéance' },
  ],
  uses: [
    {
      industry: { en: 'Construction and infrastructure', fa: 'ساختمان و زیرساخت', fr: 'Construction et infrastructures' },
      text: {
        en: 'Quantities from approved daily reports feed the bill of quantities and the next statement.',
        fa: 'مقادیر گزارش روزانه‌ی تأییدشده به فهرست بها و صورت‌وضعیت بعدی می‌رسد.',
        fr: 'Les quantités des rapports journaliers validés alimentent le bordereau et la prochaine situation.',
      },
      with: ['site', 'finance'],
    },
    {
      industry: { en: 'EPC and energy', fa: 'EPC و انرژی', fr: 'EPC et énergie' },
      text: {
        en: 'Contract values weight project progress, and progress feeds each statement.',
        fa: 'مبالغ قرارداد به پیشرفت پروژه وزن می‌دهند و پیشرفت، پایه‌ی هر صورت‌وضعیت است.',
        fr: 'Les montants du contrat pondèrent l’avancement du projet, qui alimente chaque situation.',
      },
      with: ['project-controls', 'finance'],
    },
    {
      industry: { en: 'Engineering and consulting', fa: 'مهندسی و مشاوره', fr: 'Ingénierie et conseil' },
      text: {
        en: 'Service contracts billed by period, with invoices in PAX Finance and letters referenced from PAX Correspondence.',
        fa: 'قرارداد خدمات با صورتحساب دوره‌ای، فاکتور در PAX Finance و ارجاع نامه‌ها از PAX Correspondence.',
        fr: 'Contrats de services facturés par période, avec factures dans PAX Finance et courriers référencés depuis PAX Correspondence.',
      },
      with: ['finance', 'correspondence'],
    },
  ],
  security: [
    {
      title: { en: 'Contract financials as sensitive data', fa: 'مبالغ قرارداد، داده‌ی حساس', fr: 'Données financières sensibles' },
      text: {
        en: 'Contract amounts, customer statements and margins are designed to stay masked without a dedicated permission.',
        fa: 'مبلغ قرارداد، صورت‌وضعیت کارفرما و سود طوری طراحی شده‌اند که بدون مجوز ویژه پوشیده بمانند.',
        fr: 'Montants du contrat, situations client et marges sont conçus pour rester masqués sans autorisation dédiée.',
      },
    },
    {
      title: { en: 'Scope per grant', fa: 'محدوده برای هر نقش', fr: 'Périmètre par attribution' },
      text: {
        en: 'Access designed to be granted by company, legal entity, project or own records.',
        fa: 'دسترسی در سطح شرکت، شخص حقوقی، پروژه یا فقط سوابق خود فرد داده خواهد شد.',
        fr: 'Un accès conçu pour être attribué par entreprise, entité juridique, projet ou enregistrements propres.',
      },
    },
    {
      title: { en: 'Locked once approved', fa: 'قفل پس از تأیید', fr: 'Verrouillage après validation' },
      text: {
        en: 'Statements are designed to become read-only once approved, with every earlier change kept in the audit trail.',
        fa: 'صورت‌وضعیت پس از تأیید فقط‌خواندنی خواهد شد و هر تغییر پیش از آن در ردپای ممیزی می‌ماند.',
        fr: 'Une situation validée est conçue pour passer en lecture seule ; chaque modification antérieure reste dans la piste d’audit.',
      },
    },
    {
      title: { en: 'Limited customer access', fa: 'دسترسی محدود کارفرما', fr: 'Accès client limité' },
      text: {
        en: 'Customer users, if invited, are designed to see only their own contracts and statements.',
        fa: 'کاربر کارفرما، اگر دعوت شود، فقط قراردادها و صورت‌وضعیت‌های خودش را خواهد دید.',
        fr: 'Un client invité est conçu pour ne voir que ses propres contrats et situations.',
      },
    },
  ],
  faq: [
    {
      q: { en: 'What is progress billing?', fa: 'صورت‌وضعیت چیست؟', fr: 'Qu’est-ce qu’une situation de travaux ?' },
      a: {
        en: 'Billing in stages for the work done in a period, valued at contract prices. Some industries call it a statement or an interim payment application.',
        fa: 'صورتحساب مرحله‌ای برای کاری که در یک دوره انجام شده، به بهای قرارداد. در برخی صنایع به آن صورتحساب موقت یا درخواست پرداخت میان‌دوره‌ای هم می‌گویند.',
        fr: 'Une facturation par étapes des travaux réalisés sur une période, valorisés aux prix du contrat. On parle aussi de facturation à l’avancement ou de décompte intermédiaire.',
      },
    },
    {
      q: { en: 'Do we need PAX Projects or PAX Site?', fa: 'آیا به PAX Projects یا PAX Site نیاز داریم؟', fr: 'Faut-il PAX Projects ou PAX Site ?' },
      a: {
        en: 'No. Quantities and progress can be entered or imported; if those modules are used, they are designed to supply them automatically.',
        fa: 'خیر. مقادیر و پیشرفت را می‌توان ثبت یا از فایل وارد کرد؛ اگر آن ماژول‌ها استفاده شوند، برای تأمین خودکار این داده‌ها طراحی شده‌اند.',
        fr: 'Non. Quantités et avancement peuvent être saisis ou importés ; si ces modules sont utilisés, ils sont conçus pour les fournir automatiquement.',
      },
    },
    {
      q: { en: 'When can we start using PAX Contracts?', fa: 'از چه زمانی می‌توان از PAX Contracts استفاده کرد؟', fr: 'Quand pourra-t-on utiliser PAX Contracts ?' },
      a: {
        en: 'PAX Contracts is planned: designed and on the roadmap, not yet built. Join the early-access list to hear when it opens, or request a walkthrough of the design.',
        fa: 'PAX Contracts برنامه‌ریزی‌شده است: طراحی شده و در نقشه‌ی راه است، ولی هنوز ساخته نشده. در فهرست دسترسی زودهنگام ثبت‌نام کنید تا از آغاز آن باخبر شوید، یا معرفی طراحی را درخواست کنید.',
        fr: 'PAX Contracts est planifié : conçu et inscrit à la feuille de route, mais pas encore construit. Rejoignez l’accès anticipé pour être informé de son ouverture, ou demandez une présentation de la conception.',
      },
    },
  ],
};

export default page;
