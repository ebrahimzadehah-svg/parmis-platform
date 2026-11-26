import type { ModulePage } from '../types';

/* PAX Engineering (engineering). Scope and owned data: ARCHITECTURE_BLUEPRINT §3-3. */
const page: ModulePage = {
  slug: 'engineering',
  hero: {
    title: {
      en: 'Every revision traced, every comment answered',
      fa: 'هر ویرایش ردیابی‌شده، هر نظر پاسخ‌داده‌شده',
      fr: 'Chaque révision tracée, chaque commentaire traité',
    },
    lead: {
      en: 'PAX Engineering is designed to control project documents from first issue to final approval: the master document register, revisions, transmittals, requests for information and client comments in one place.',
      fa: 'PAX Engineering طراحی شده تا مدارک پروژه را از نخستین ارسال تا تأیید نهایی کنترل کند: فهرست اصلی مدارک، ویرایش‌ها، ترانسمیتال‌ها، درخواست‌های اطلاعات فنی و نظرات کارفرما در یک جا.',
      fr: 'PAX Engineering est conçu pour maîtriser les documents du projet de la première émission à l’approbation finale : registre maître, révisions, transmissions, demandes d’information et commentaires client au même endroit.',
    },
  },
  who: {
    en: 'Engineering managers, discipline leads, document controllers, design and consulting teams, and client or consultant reviewers with limited access.',
    fa: 'مدیران مهندسی، سرپرستان رشته‌های تخصصی، کنترل‌کنندگان مدارک، تیم‌های طراحی و مشاوره، و بازبینان کارفرما یا مشاور با دسترسی محدود.',
    fr: 'Responsables ingénierie, chefs de discipline, contrôleurs documentaires, équipes de conception et de conseil, ainsi que relecteurs client ou consultant en accès limité.',
  },
  standalone: {
    en: 'Used alone, PAX Engineering is a complete document register for each project; engineering progress and related letters are entered or imported by hand.',
    fa: 'PAX Engineering به‌تنهایی دفتر کامل مدارک هر پروژه است؛ پیشرفت مهندسی و نامه‌های مرتبط به‌صورت دستی وارد یا درون‌ریزی می‌شوند.',
    fr: 'Utilisé seul, PAX Engineering est un registre documentaire complet pour chaque projet ; l’avancement de l’ingénierie et les courriers associés sont saisis ou importés manuellement.',
  },
  values: [
    {
      title: { en: 'The right revision, always', fa: 'همیشه ویرایش درست', fr: 'Toujours la bonne révision' },
      text: {
        en: 'Each document keeps its full revision history, so teams work from the latest approved version.',
        fa: 'هر مدرک سابقه‌ی کامل ویرایش‌هایش را نگه می‌دارد تا تیم‌ها با آخرین نسخه‌ی تأییدشده کار کنند.',
        fr: 'Chaque document garde tout son historique de révisions : les équipes travaillent sur la dernière version approuvée.',
      },
    },
    {
      title: { en: 'No comment left open', fa: 'هیچ نظری بی‌پاسخ نمی‌ماند', fr: 'Aucun commentaire oublié' },
      text: {
        en: 'Client comments and requests for information have an owner, a due date and a recorded answer.',
        fa: 'نظرات کارفرما و درخواست‌های اطلاعات فنی مسئول، مهلت و پاسخ ثبت‌شده دارند.',
        fr: 'Commentaires client et demandes d’information ont un responsable, une échéance et une réponse consignée.',
      },
    },
    {
      title: { en: 'Engineering progress you can trust', fa: 'پیشرفت مهندسی قابل اتکا', fr: 'Un avancement d’ingénierie fiable' },
      text: {
        en: 'Progress is measured from document status, not estimated, and can feed the project schedule.',
        fa: 'پیشرفت از وضعیت مدارک سنجیده می‌شود، نه با تخمین، و می‌تواند به برنامه‌ی زمانی پروژه برسد.',
        fr: 'L’avancement se mesure à l’état des documents, sans estimation, et peut alimenter le planning du projet.',
      },
    },
  ],
  challenges: [
    {
      pain: {
        en: 'Revisions get lost between e-mail, shared folders and printed copies.',
        fa: 'ویرایش‌ها میان ایمیل، پوشه‌های اشتراکی و نسخه‌های چاپی گم می‌شوند.',
        fr: 'Les révisions se perdent entre e-mails, dossiers partagés et copies papier.',
      },
      answer: {
        en: 'PAX Engineering is designed to keep every document and revision in a master register, with status and history in one record.',
        fa: 'PAX Engineering طراحی شده تا هر مدرک و ویرایش را در فهرست اصلی مدارک با وضعیت و سابقه در یک رکورد نگه دارد.',
        fr: 'PAX Engineering est conçu pour conserver chaque document et chaque révision dans un registre maître, avec statut et historique réunis.',
      },
    },
    {
      pain: {
        en: 'Requests for information and client comments go unanswered until they block the work.',
        fa: 'درخواست‌های اطلاعات فنی و نظرات کارفرما تا وقتی کار را متوقف کنند بی‌پاسخ می‌مانند.',
        fr: 'Demandes d’information et commentaires client restent sans réponse jusqu’à bloquer le travail.',
      },
      answer: {
        en: 'Each request and comment is designed to carry an owner and a due date, with overdue items visible to the team.',
        fa: 'هر درخواست و نظر طراحی شده تا مسئول و مهلت داشته باشد و موارد دیرکرددار برای تیم دیده شوند.',
        fr: 'Chaque demande et chaque commentaire sont conçus pour porter un responsable et une échéance, les retards restant visibles par l’équipe.',
      },
    },
    {
      pain: {
        en: 'Nobody can say quickly what was sent to whom, and when.',
        fa: 'هیچ‌کس نمی‌تواند سریع بگوید چه مدرکی، کی و برای چه کسی ارسال شده است.',
        fr: 'Personne ne sait dire rapidement ce qui a été envoyé, à qui et quand.',
      },
      answer: {
        en: 'Transmittals record every issue of documents with recipients, purpose and date, and can be cross-referenced with letters in PAX Correspondence.',
        fa: 'ترانسمیتال‌ها هر ارسال مدرک را با گیرنده، هدف و تاریخ ثبت می‌کنند و می‌توانند با نامه‌های PAX Correspondence ارجاع متقابل داشته باشند.',
        fr: 'Les transmissions consignent chaque envoi avec destinataires, objet et date, et peuvent être référencées avec les courriers de PAX Correspondence.',
      },
    },
    {
      pain: {
        en: 'Engineering progress is disconnected from the project schedule.',
        fa: 'پیشرفت مهندسی از برنامه‌ی زمانی پروژه جداست.',
        fr: 'L’avancement de l’ingénierie est déconnecté du planning du projet.',
      },
      answer: {
        en: 'Document status is designed to produce engineering progress, which can flow into PAX Projects as an optional connection.',
        fa: 'وضعیت مدارک طراحی شده تا پیشرفت مهندسی را بسازد و این پیشرفت با یک اتصال اختیاری به PAX Projects برسد.',
        fr: 'L’état des documents est conçu pour produire l’avancement de l’ingénierie, transmissible à PAX Projects par une connexion facultative.',
      },
    },
  ],
  features: [
    {
      title: { en: 'Master document register (MDR)', fa: 'فهرست اصلی مدارک (MDR)', fr: 'Registre maître des documents (MDR)' },
      text: {
        en: 'The planned list of project documents with codes, disciplines, planned dates and weights.',
        fa: 'فهرست برنامه‌ریزی‌شده‌ی مدارک پروژه با کد، رشته‌ی تخصصی، تاریخ‌های برنامه‌ای و وزن.',
        fr: 'La liste prévisionnelle des documents du projet avec codes, disciplines, dates prévues et pondérations.',
      },
    },
    {
      title: { en: 'Revisions and status', fa: 'ویرایش‌ها و وضعیت', fr: 'Révisions et statuts' },
      text: {
        en: 'Every revision with its issue purpose, review status and files, kept in order.',
        fa: 'هر ویرایش با هدف ارسال، وضعیت بازبینی و فایل‌هایش، به ترتیب نگه داشته می‌شود.',
        fr: 'Chaque révision avec son objet d’émission, son statut de revue et ses fichiers, conservée dans l’ordre.',
      },
    },
    {
      title: { en: 'Transmittals', fa: 'ترانسمیتال‌ها', fr: 'Transmissions' },
      text: {
        en: 'Formal issues of document sets to clients, consultants or partners, numbered and dated.',
        fa: 'ارسال رسمی مجموعه‌ی مدارک به کارفرما، مشاور یا شرکا، با شماره و تاریخ.',
        fr: 'Envois formels de lots de documents aux clients, consultants ou partenaires, numérotés et datés.',
      },
    },
    {
      title: { en: 'Requests for information (RFI)', fa: 'درخواست اطلاعات فنی (RFI)', fr: 'Demandes d’information (RFI)' },
      text: {
        en: 'Technical questions raised, assigned, answered and closed, with due dates.',
        fa: 'پرسش‌های فنی که مطرح، ارجاع، پاسخ داده و بسته می‌شوند، همراه با مهلت.',
        fr: 'Questions techniques posées, attribuées, traitées et clôturées, avec échéances.',
      },
    },
    {
      title: { en: 'Comment resolution (CRS)', fa: 'برگه‌ی پاسخ به نظرات (CRS)', fr: 'Fiche de traitement des commentaires (CRS)' },
      text: {
        en: 'Client comments recorded per document with the response and the revision that resolves them.',
        fa: 'نظرات کارفرما برای هر مدرک همراه با پاسخ و ویرایشی که آن را برطرف می‌کند ثبت می‌شوند.',
        fr: 'Les commentaires client sont consignés par document, avec la réponse et la révision qui les lève.',
      },
    },
    {
      title: { en: 'Engineering progress', fa: 'پیشرفت مهندسی', fr: 'Avancement de l’ingénierie' },
      text: {
        en: 'Weighted progress by discipline and document type, ready to send to PAX Projects.',
        fa: 'پیشرفت وزنی به تفکیک رشته‌ی تخصصی و نوع مدرک، آماده‌ی ارسال به PAX Projects.',
        fr: 'Avancement pondéré par discipline et type de document, prêt à être transmis à PAX Projects.',
      },
    },
    {
      title: { en: 'Linked letters', fa: 'نامه‌های مرتبط', fr: 'Courriers associés' },
      text: {
        en: 'Transmittals and letters cross-referenced with PAX Correspondence, so the paper trail stays together.',
        fa: 'ترانسمیتال و نامه با PAX Correspondence ارجاع متقابل دارند تا سوابق کنار هم بمانند.',
        fr: 'Transmissions et courriers référencés avec PAX Correspondence, pour garder tout l’historique ensemble.',
      },
    },
  ],
  workflows: [
    {
      title: { en: 'Document review cycle', fa: 'چرخه‌ی بازبینی مدرک', fr: 'Cycle de revue d’un document' },
      steps: [
        { en: 'Register the document in the MDR', fa: 'ثبت مدرک در MDR', fr: 'Inscrire le document au MDR' },
        { en: 'Upload a revision', fa: 'بارگذاری ویرایش', fr: 'Déposer une révision' },
        { en: 'Issue it by transmittal', fa: 'ارسال با ترانسمیتال', fr: 'L’émettre par transmission' },
        { en: 'Record client comments', fa: 'ثبت نظرات کارفرما', fr: 'Consigner les commentaires client' },
        { en: 'Answer in the CRS and revise', fa: 'پاسخ در CRS و ویرایش بعدی', fr: 'Répondre dans la CRS et réviser' },
        { en: 'Mark as approved', fa: 'ثبت وضعیت تأییدشده', fr: 'Marquer comme approuvé' },
      ],
    },
    {
      title: { en: 'Request for information', fa: 'درخواست اطلاعات فنی', fr: 'Demande d’information' },
      steps: [
        { en: 'Raise the question', fa: 'طرح پرسش', fr: 'Poser la question' },
        { en: 'Assign an owner and due date', fa: 'تعیین مسئول و مهلت', fr: 'Désigner un responsable et une échéance' },
        { en: 'Record the answer', fa: 'ثبت پاسخ', fr: 'Consigner la réponse' },
        { en: 'Close and link affected documents', fa: 'بستن و پیوند به مدارک متأثر', fr: 'Clôturer et lier les documents concernés' },
      ],
    },
  ],
  reports: [
    { en: 'MDR status', fa: 'وضعیت فهرست اصلی مدارک', fr: 'État du MDR' },
    { en: 'Overdue documents', fa: 'مدارک دیرکرددار', fr: 'Documents en retard' },
    { en: 'Transmittal log', fa: 'دفتر ترانسمیتال‌ها', fr: 'Journal des transmissions' },
    { en: 'Open RFIs and ageing', fa: 'درخواست‌های اطلاعات فنی باز و مدت انتظار', fr: 'RFI ouvertes et ancienneté' },
    { en: 'Open client comments', fa: 'نظرات باز کارفرما', fr: 'Commentaires client ouverts' },
    { en: 'Engineering progress curve', fa: 'منحنی پیشرفت مهندسی', fr: 'Courbe d’avancement de l’ingénierie' },
  ],
  uses: [
    {
      industry: { en: 'EPC and industrial projects', fa: 'پروژه‌های EPC و صنعتی', fr: 'Projets EPC et industriels' },
      text: {
        en: 'Large document sets reviewed by the client, with engineering progress reported in the schedule.',
        fa: 'مجموعه‌های بزرگ مدارک که کارفرما بازبینی می‌کند، با گزارش پیشرفت مهندسی در برنامه‌ی زمانی.',
        fr: 'De gros volumes de documents revus par le client, avec un avancement de l’ingénierie reporté au planning.',
      },
      with: ['project-controls', 'correspondence'],
    },
    {
      industry: { en: 'Design and consulting firms', fa: 'شرکت‌های طراحی و مشاوره', fr: 'Bureaux d’études et de conseil' },
      text: {
        en: 'Deliverables issued to clients with a clear record of every transmittal and response.',
        fa: 'تحویل‌دادنی‌هایی که به کارفرما ارسال می‌شوند، با سابقه‌ی روشن هر ترانسمیتال و پاسخ.',
        fr: 'Des livrables émis aux clients, avec une trace claire de chaque transmission et réponse.',
      },
      with: ['correspondence'],
    },
    {
      industry: { en: 'Oil, gas and energy', fa: 'نفت، گاز و انرژی', fr: 'Pétrole, gaz et énergie' },
      text: {
        en: 'Controlled revisions and comment resolution for facilities with strict document requirements.',
        fa: 'ویرایش کنترل‌شده و پاسخ به نظرات برای تأسیساتی با الزامات سخت‌گیرانه‌ی مدارک.',
        fr: 'Révisions maîtrisées et traitement des commentaires pour des installations aux exigences documentaires strictes.',
      },
      with: ['project-controls'],
    },
  ],
  security: [
    {
      title: { en: 'Project-scoped access', fa: 'دسترسی در محدوده‌ی پروژه', fr: 'Accès limité au projet' },
      text: {
        en: 'Roles are granted per project, so each team sees only the documents of its own projects.',
        fa: 'نقش‌ها برای هر پروژه داده می‌شوند و هر تیم فقط مدارک پروژه‌های خودش را می‌بیند.',
        fr: 'Les rôles sont attribués par projet : chaque équipe ne voit que les documents de ses projets.',
      },
    },
    {
      title: { en: 'External reviewers', fa: 'بازبینان بیرونی', fr: 'Relecteurs externes' },
      text: {
        en: 'Clients and consultants are designed to join as external users, limited to one project and with an expiry date.',
        fa: 'کارفرما و مشاور طراحی شده‌اند تا به‌عنوان کاربر بیرونی، محدود به یک پروژه و با تاریخ انقضا، وارد شوند.',
        fr: 'Clients et consultants sont prévus comme utilisateurs externes, limités à un projet et avec une date d’expiration.',
      },
    },
    {
      title: { en: 'Time-limited share links', fa: 'پیوند اشتراک زمان‌دار', fr: 'Liens de partage temporaires' },
      text: {
        en: 'A single file can be shared read-only through a link that expires and can be revoked.',
        fa: 'یک فایل را می‌توان با پیوندی فقط‌خواندنی، زمان‌دار و قابل لغو به اشتراک گذاشت.',
        fr: 'Un fichier peut être partagé en lecture seule par un lien qui expire et peut être révoqué.',
      },
    },
    {
      title: { en: 'Audit trail', fa: 'ردپای ممیزی', fr: 'Piste d’audit' },
      text: {
        en: 'Uploads, issues and status changes are designed to be recorded with who acted and when.',
        fa: 'بارگذاری، ارسال و تغییر وضعیت طراحی شده‌اند تا با نام انجام‌دهنده و زمان ثبت شوند.',
        fr: 'Dépôts, émissions et changements de statut sont conçus pour être tracés avec leur auteur et leur date.',
      },
    },
  ],
  faq: [
    {
      q: { en: 'What is an MDR?', fa: 'MDR چیست؟', fr: 'Qu’est-ce qu’un MDR ?' },
      a: {
        en: 'The master document register: the planned list of every document a project must produce, with its status and dates.',
        fa: 'فهرست اصلی مدارک: فهرست برنامه‌ریزی‌شده‌ی همه‌ی مدارکی که پروژه باید تهیه کند، با وضعیت و تاریخ‌ها.',
        fr: 'Le registre maître des documents : la liste prévue de tous les documents qu’un projet doit produire, avec leur statut et leurs dates.',
      },
    },
    {
      q: { en: 'Can our client review documents in PAX?', fa: 'آیا کارفرمای ما می‌تواند مدارک را در PAX بازبینی کند؟', fr: 'Notre client peut-il revoir les documents dans PAX ?' },
      a: {
        en: 'That is the intent: clients and consultants are designed to have external access limited to their project.',
        fa: 'هدف همین است: کارفرما و مشاور طراحی شده‌اند تا دسترسی بیرونی محدود به پروژه‌ی خود داشته باشند.',
        fr: 'C’est l’objectif : clients et consultants sont prévus avec un accès externe limité à leur projet.',
      },
    },
    {
      q: { en: 'Do I need PAX Projects as well?', fa: 'آیا به PAX Projects هم نیاز دارم؟', fr: 'Faut-il aussi PAX Projects ?' },
      a: {
        en: 'No. PAX Engineering works on its own; connecting PAX Projects only adds engineering progress to the schedule.',
        fa: 'خیر. PAX Engineering به‌تنهایی کار می‌کند؛ اتصال به PAX Projects فقط پیشرفت مهندسی را به برنامه‌ی زمانی می‌افزاید.',
        fr: 'Non. PAX Engineering fonctionne seul ; relier PAX Projects ajoute simplement l’avancement de l’ingénierie au planning.',
      },
    },
  ],
};

export default page;
