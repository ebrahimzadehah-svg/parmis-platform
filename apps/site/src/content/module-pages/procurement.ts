import type { ModulePage } from '../types';

/* PAX Procurement (procurement). Scope and owned data: ARCHITECTURE_BLUEPRINT §3-3 (request, RFQ, offer, order,
   receipt, supplier purchasing details); connections: §5 events and catalog EDGES. Status: Planned. Any department;
   project and cost centre are optional tags. */
const page: ModulePage = {
  slug: 'procurement',
  hero: {
    title: {
      en: 'Every purchase traced, from request to receipt',
      fa: 'هر خرید، از درخواست تا رسید، قابل ردیابی',
      fr: 'Chaque achat suivi, de la demande à la réception',
    },
    lead: {
      en: 'Purchase requests, requests for quotation, supplier offers, purchase orders and goods receipts in one flow. Designed to show commitments to finance as soon as an order is approved.',
      fa: 'درخواست خرید، استعلام بها، پیشنهاد تأمین‌کننده، سفارش و رسید کالا در یک جریان؛ طراحی‌شده تا تعهد به محض تأیید سفارش برای مالی دیده شود.',
      fr: 'Demandes d’achat, demandes de prix, offres fournisseurs, commandes et réceptions dans un seul flux. Conçu pour rendre les engagements visibles par la finance dès la validation d’une commande.',
    },
  },
  who: {
    en: 'Purchasing managers, buyers, requesters in any department, storekeepers and finance teams.',
    fa: 'مدیران خرید، کارشناسان خرید، درخواست‌کنندگان در هر واحد، انبارداران و تیم‌های مالی.',
    fr: 'Responsables achats, acheteurs, demandeurs de tous les services, magasiniers et équipes financières.',
  },
  standalone: {
    en: 'Used alone, PAX Procurement is designed to run from request to goods receipt; without PAX Finance, supplier invoices and payments stay in your accounting and orders can be exported.',
    fa: 'PAX Procurement به‌تنهایی برای مسیر درخواست تا رسید کالا طراحی شده است؛ بدون PAX Finance، فاکتور خرید و پرداخت در حسابداری شما می‌ماند و سفارش‌ها قابل خروجی‌گرفتن‌اند.',
    fr: 'Utilisé seul, PAX Procurement est conçu pour aller de la demande à la réception ; sans PAX Finance, factures fournisseurs et paiements restent dans votre comptabilité et les commandes peuvent être exportées.',
  },
  values: [
    {
      title: { en: 'One trail per purchase', fa: 'یک مسیر برای هر خرید', fr: 'Une piste par achat' },
      text: {
        en: 'Request, offers, order and receipt are linked, so every purchase traces back to who asked and who approved.',
        fa: 'درخواست، پیشنهادها، سفارش و رسید به هم پیوسته‌اند تا هر خرید تا درخواست‌کننده و تأییدکننده‌اش قابل ردیابی باشد.',
        fr: 'Demande, offres, commande et réception sont liées : chaque achat remonte à son demandeur et à son valideur.',
      },
    },
    {
      title: { en: 'Commitments visible early', fa: 'تعهد، زود دیده می‌شود', fr: 'Des engagements visibles tôt' },
      text: {
        en: 'Approved purchase orders are designed to become commitments in PAX Finance, before any invoice arrives.',
        fa: 'سفارش تأییدشده طوری طراحی شده که پیش از رسیدن هر فاکتوری، در PAX Finance به تعهد تبدیل شود.',
        fr: 'Les commandes validées sont conçues pour devenir des engagements dans PAX Finance, avant toute facture.',
      },
    },
    {
      title: { en: 'Comparable offers', fa: 'پیشنهادهای قابل مقایسه', fr: 'Des offres comparables' },
      text: {
        en: 'Supplier offers side by side for the same request, with the choice and its reason recorded.',
        fa: 'پیشنهادهای تأمین‌کنندگان کنار هم برای یک درخواست، با ثبت انتخاب و دلیل آن.',
        fr: 'Les offres fournisseurs côte à côte pour une même demande, avec le choix et sa justification enregistrés.',
      },
    },
  ],
  challenges: [
    {
      pain: {
        en: 'Requests and quotes get lost in e-mail.',
        fa: 'درخواست‌ها و استعلام‌ها در ایمیل گم می‌شوند.',
        fr: 'Demandes et devis se perdent dans les e-mails.',
      },
      answer: {
        en: 'Requests and requests for quotation become records with a status, an owner and a deadline in one approval workflow.',
        fa: 'درخواست و استعلام به سابقه‌ای با وضعیت، مسئول و مهلت در یک گردش تأیید تبدیل می‌شوند.',
        fr: 'Demandes d’achat et demandes de prix deviennent des dossiers avec statut, responsable et délai dans un même circuit de validation.',
      },
    },
    {
      pain: {
        en: 'Finance learns about a purchase only when the invoice arrives.',
        fa: 'مالی فقط با رسیدن فاکتور از خرید باخبر می‌شود.',
        fr: 'La finance découvre l’achat à réception de la facture.',
      },
      answer: {
        en: 'A commitment on order approval, and stock or accrued cost on receipt, when PAX Finance is used.',
        fa: 'تعهد هنگام تأیید سفارش و موجودی یا هزینه‌ی تعهدی هنگام رسید، اگر PAX Finance استفاده شود.',
        fr: 'Un engagement dès la validation de la commande, puis stock ou charge à payer à la réception, si PAX Finance est utilisé.',
      },
    },
    {
      pain: {
        en: 'The same person orders, receives and approves payment.',
        fa: 'یک نفر سفارش می‌دهد، تحویل می‌گیرد و پرداخت را تأیید می‌کند.',
        fr: 'La même personne commande, réceptionne et valide le paiement.',
      },
      answer: {
        en: 'Separation of duties designed so that buyer, receiver and payment approver are different people.',
        fa: 'تفکیک وظایفی که طراحی شده تا خریدار، تحویل‌گیرنده و تأییدکننده‌ی پرداخت سه نفر متفاوت باشند.',
        fr: 'Une séparation des tâches conçue pour que l’acheteur, le réceptionnaire et le valideur du paiement soient des personnes différentes.',
      },
    },
    {
      pain: {
        en: 'Buyers cannot tell whether a supplier has been paid.',
        fa: 'خریدار نمی‌داند تأمین‌کننده پول خود را گرفته است یا نه.',
        fr: 'L’acheteur ignore si le fournisseur a été payé.',
      },
      answer: {
        en: 'Payment status designed to flow back from PAX Finance to the order.',
        fa: 'وضعیت پرداخت طوری طراحی شده که از PAX Finance به سفارش برگردد.',
        fr: 'Le statut de paiement est conçu pour revenir de PAX Finance vers la commande.',
      },
    },
  ],
  features: [
    {
      title: { en: 'Purchase requests', fa: 'درخواست خرید', fr: 'Demandes d’achat' },
      text: {
        en: 'Requests from any department, with items, quantities, need date and, optionally, a project or cost centre.',
        fa: 'درخواست از هر واحد، با اقلام، مقدار، تاریخ نیاز و در صورت نیاز پروژه یا مرکز هزینه.',
        fr: 'Demandes de tout service, avec articles, quantités, date de besoin et, en option, projet ou centre de coûts.',
      },
    },
    {
      title: { en: 'Requests for quotation', fa: 'استعلام بها', fr: 'Demandes de prix' },
      text: {
        en: 'One request for several suppliers, with each offer recorded against it.',
        fa: 'یک استعلام برای چند تأمین‌کننده، با ثبت هر پیشنهاد در برابر آن.',
        fr: 'Une demande pour plusieurs fournisseurs, avec chaque offre enregistrée en regard.',
      },
    },
    {
      title: { en: 'Quote comparison', fa: 'مقایسه‌ی پیشنهادها', fr: 'Comparaison des offres' },
      text: {
        en: 'Offers compared on price, delivery and terms, with the reason for the selection.',
        fa: 'مقایسه‌ی پیشنهادها از نظر قیمت، زمان تحویل و شرایط، با ثبت دلیل انتخاب.',
        fr: 'Offres comparées sur le prix, le délai et les conditions, avec la justification du choix.',
      },
    },
    {
      title: { en: 'Purchase orders', fa: 'سفارش خرید', fr: 'Commandes' },
      text: {
        en: 'Numbered orders, approved within authority limits, in any currency.',
        fa: 'سفارش با شماره‌گذاری خودکار، تأیید در حد اختیار و مبلغ به هر ارز.',
        fr: 'Commandes numérotées, validées selon les seuils de délégation, en toute devise.',
      },
    },
    {
      title: { en: 'Goods receipt', fa: 'رسید کالا', fr: 'Réceptions' },
      text: {
        en: 'Full or partial receipts against the order, with differences recorded.',
        fa: 'رسید کامل یا جزئی در برابر سفارش، با ثبت مغایرت‌ها.',
        fr: 'Réceptions totales ou partielles sur commande, avec les écarts enregistrés.',
      },
    },
    {
      title: { en: 'Supplier details', fa: 'اطلاعات تأمین‌کننده', fr: 'Fiches fournisseurs' },
      text: {
        en: 'Purchasing details per supplier, on top of the shared partner record in PAX Core.',
        fa: 'جزئیات خرید هر تأمین‌کننده، بر پایه‌ی پرونده‌ی مشترک طرف تجاری در PAX Core.',
        fr: 'Données d’achat par fournisseur, en complément de la fiche partenaire commune de PAX Core.',
      },
    },
    {
      title: { en: 'Attachments', fa: 'پیوست‌ها', fr: 'Pièces jointes' },
      text: {
        en: 'Specifications, offers and delivery notes attached to each record.',
        fa: 'مشخصات فنی، پیشنهادها و برگه‌های تحویل، پیوست هر سابقه.',
        fr: 'Spécifications, offres et bons de livraison joints à chaque dossier.',
      },
    },
  ],
  workflows: [
    {
      title: { en: 'Request to order', fa: 'از درخواست تا سفارش', fr: 'De la demande à la commande' },
      steps: [
        { en: 'Request submitted', fa: 'ثبت درخواست', fr: 'Demande soumise' },
        { en: 'Approved within authority', fa: 'تأیید در حد اختیار', fr: 'Validée selon le seuil' },
        { en: 'Quotations requested', fa: 'استعلام بها', fr: 'Demandes de prix envoyées' },
        { en: 'Offer selected', fa: 'انتخاب پیشنهاد', fr: 'Offre retenue' },
        { en: 'Order approved, commitment created', fa: 'تأیید سفارش و ثبت تعهد', fr: 'Commande validée, engagement créé' },
      ],
    },
    {
      title: { en: 'Receipt to payment status', fa: 'از رسید تا وضعیت پرداخت', fr: 'De la réception au paiement' },
      steps: [
        { en: 'Goods received', fa: 'دریافت کالا', fr: 'Marchandises reçues' },
        { en: 'Differences checked', fa: 'بررسی مغایرت', fr: 'Écarts contrôlés' },
        { en: 'Receipt confirmed', fa: 'تأیید رسید', fr: 'Réception confirmée' },
        { en: 'Invoice and payment in Finance (optional)', fa: 'فاکتور و پرداخت در مالی (اختیاری)', fr: 'Facture et paiement en Finance (en option)' },
        { en: 'Status back on the order', fa: 'بازگشت وضعیت به سفارش', fr: 'Statut renvoyé sur la commande' },
      ],
    },
  ],
  reports: [
    { en: 'Open purchase requests', fa: 'درخواست‌های خرید باز', fr: 'Demandes d’achat en cours' },
    { en: 'Purchase orders by supplier', fa: 'سفارش‌ها به تفکیک تأمین‌کننده', fr: 'Commandes par fournisseur' },
    { en: 'Orders awaiting receipt', fa: 'سفارش‌های در انتظار رسید', fr: 'Commandes en attente de réception' },
    { en: 'Quote comparison history', fa: 'سابقه‌ی مقایسه‌ی پیشنهادها', fr: 'Historique des comparaisons d’offres' },
    { en: 'Spend by category and cost centre', fa: 'خرید به تفکیک دسته و مرکز هزینه', fr: 'Achats par catégorie et centre de coûts' },
    { en: 'Supplier on-time delivery', fa: 'تحویل به‌موقع تأمین‌کنندگان', fr: 'Ponctualité des livraisons fournisseurs' },
  ],
  uses: [
    {
      industry: { en: 'Manufacturing and industrial', fa: 'تولید و صنعت', fr: 'Industrie et production' },
      text: {
        en: 'Raw materials and spare parts bought against approved requests, with commitments visible to finance.',
        fa: 'خرید مواد اولیه و قطعات یدکی بر پایه‌ی درخواست تأییدشده، با تعهدهایی که مالی می‌بیند.',
        fr: 'Matières premières et pièces de rechange achetées sur demande validée, avec des engagements visibles par la finance.',
      },
      with: ['finance'],
    },
    {
      industry: { en: 'EPC and construction', fa: 'EPC و ساخت', fr: 'EPC et construction' },
      text: {
        en: 'Materials ordered for a project and received into the site store when PAX Site is used.',
        fa: 'مصالح و تجهیزات سفارش‌شده برای پروژه، که با استفاده از PAX Site وارد انبار کارگاه می‌شوند.',
        fr: 'Matériaux commandés pour un projet et entrés au magasin de chantier si PAX Site est utilisé.',
      },
      with: ['site', 'finance'],
    },
    {
      industry: { en: 'Engineering and consulting', fa: 'مهندسی و مشاوره', fr: 'Ingénierie et conseil' },
      text: {
        en: 'Procurement services for clients, billed under a customer contract in PAX Contracts.',
        fa: 'خدمات خرید برای کارفرما، با صورتحساب ذیل قرارداد مشتری در PAX Contracts.',
        fr: 'Prestations d’achat pour le compte de clients, facturées au titre d’un contrat dans PAX Contracts.',
      },
      with: ['contracts', 'finance'],
    },
  ],
  security: [
    {
      title: { en: 'Separation of duties', fa: 'تفکیک وظایف', fr: 'Séparation des tâches' },
      text: {
        en: 'Buyer, receiver and payment approver are designed as separate roles; a small team can relax this only through an explicit, recorded policy.',
        fa: 'خریدار، تحویل‌گیرنده و تأییدکننده‌ی پرداخت نقش‌های جدا طراحی شده‌اند؛ تیم کوچک فقط با سیاستی صریح و ثبت‌شده می‌تواند این قاعده را نرم کند.',
        fr: 'Acheteur, réceptionnaire et valideur du paiement sont conçus comme rôles distincts ; une petite équipe ne peut l’assouplir que par une règle explicite et tracée.',
      },
    },
    {
      title: { en: 'Approval-authority limits', fa: 'سقف اختیار تأیید', fr: 'Seuils de validation' },
      text: {
        en: 'Order approvals are designed to check each approver’s limit by amount, currency and category.',
        fa: 'تأیید سفارش طوری طراحی شده که سقف اختیار هر تأییدکننده را بر اساس مبلغ، ارز و دسته بسنجد.',
        fr: 'La validation d’une commande est conçue pour vérifier le seuil de chaque valideur selon le montant, la devise et la catégorie.',
      },
    },
    {
      title: { en: 'No self-approval', fa: 'بدون خودتأییدی', fr: 'Pas d’auto-validation' },
      text: {
        en: 'Designed so that no one can approve their own purchase request.',
        fa: 'طراحی‌شده تا هیچ‌کس نتواند درخواست خرید خودش را تأیید کند.',
        fr: 'Conçu pour que personne ne puisse valider sa propre demande d’achat.',
      },
    },
    {
      title: { en: 'Limited supplier access', fa: 'دسترسی محدود تأمین‌کننده', fr: 'Accès fournisseur limité' },
      text: {
        en: 'Supplier users, if invited, are designed to see only their own orders, with access that expires.',
        fa: 'کاربر تأمین‌کننده، اگر دعوت شود، فقط سفارش‌های خودش را خواهد دید و دسترسی‌اش تاریخ انقضا دارد.',
        fr: 'Un fournisseur invité est conçu pour ne voir que ses propres commandes, avec un accès à durée limitée.',
      },
    },
  ],
  faq: [
    {
      q: { en: 'Can we use PAX Procurement without PAX Finance?', fa: 'آیا بدون PAX Finance می‌توان از PAX Procurement استفاده کرد؟', fr: 'Peut-on utiliser PAX Procurement sans PAX Finance ?' },
      a: {
        en: 'Yes. It is designed to run from request to goods receipt on its own; invoices and payments stay in your accounting until you add PAX Finance.',
        fa: 'بله. طراحی شده تا از درخواست تا رسید کالا مستقل کار کند؛ فاکتور و پرداخت تا افزودن PAX Finance در حسابداری خود شما می‌ماند.',
        fr: 'Oui. Il est conçu pour fonctionner seul de la demande à la réception ; factures et paiements restent dans votre comptabilité jusqu’à l’ajout de PAX Finance.',
      },
    },
    {
      q: { en: 'Is it only for project purchases?', fa: 'آیا فقط برای خرید پروژه است؟', fr: 'Est-ce réservé aux achats de projet ?' },
      a: {
        en: 'No. Requests can come from any department; a project or cost centre is an optional tag.',
        fa: 'خیر. درخواست می‌تواند از هر واحدی بیاید؛ پروژه یا مرکز هزینه فقط برچسبی اختیاری است.',
        fr: 'Non. Les demandes peuvent venir de tout service ; projet et centre de coûts sont des axes facultatifs.',
      },
    },
    {
      q: { en: 'When can we start using PAX Procurement?', fa: 'از چه زمانی می‌توان از PAX Procurement استفاده کرد؟', fr: 'Quand pourra-t-on utiliser PAX Procurement ?' },
      a: {
        en: 'PAX Procurement is planned: designed and on the roadmap, not yet built. Join the early-access list to hear when it opens, or request a walkthrough of the design.',
        fa: 'PAX Procurement برنامه‌ریزی‌شده است: طراحی شده و در نقشه‌ی راه است، ولی هنوز ساخته نشده. در فهرست دسترسی زودهنگام ثبت‌نام کنید تا از آغاز آن باخبر شوید، یا معرفی طراحی را درخواست کنید.',
        fr: 'PAX Procurement est planifié : conçu et inscrit à la feuille de route, mais pas encore construit. Rejoignez l’accès anticipé pour être informé de son ouverture, ou demandez une présentation de la conception.',
      },
    },
  ],
};

export default page;
