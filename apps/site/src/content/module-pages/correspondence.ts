import type { ModulePage } from '../types';

/* PAX Correspondence (correspondence). Scope and owned data: ARCHITECTURE_BLUEPRINT §3-3. Company-wide or hybrid:
   a project is an optional reference on a letter, never a requirement. */
const page: ModulePage = {
  slug: 'correspondence',
  hero: {
    title: {
      en: 'Every letter numbered, filed and followed up',
      fa: 'هر نامه شماره‌دار، بایگانی‌شده و پیگیری‌شده',
      fr: 'Chaque courrier numéroté, classé et suivi',
    },
    lead: {
      en: 'PAX Correspondence is designed to be the company’s official record of incoming, outgoing and internal letters and meeting minutes, with automatic numbering, attachments, replies and actions.',
      fa: 'PAX Correspondence طراحی شده تا مرجع رسمی شرکت برای نامه‌های وارده، صادره و داخلی و صورتجلسه‌ها باشد، با شماره‌گذاری خودکار، پیوست، پاسخ و اقدام.',
      fr: 'PAX Correspondence est conçu comme le registre officiel de l’entreprise pour les courriers entrants, sortants et internes et les procès-verbaux, avec numérotation automatique, pièces jointes, réponses et actions.',
    },
  },
  who: {
    en: 'Administrative and executive assistants, registry and records staff, managers who sign letters, and anyone who chairs meetings or owns their actions.',
    fa: 'کارکنان دبیرخانه و دفتر مدیریت، مسئولان بایگانی، مدیرانی که نامه امضا می‌کنند و هر کسی که جلسه برگزار می‌کند یا مسئول اقدام‌های آن است.',
    fr: 'Assistants de direction et administratifs, agents du bureau d’ordre et des archives, signataires des courriers et toute personne qui anime une réunion ou porte ses actions.',
  },
  standalone: {
    en: 'Used alone, PAX Correspondence is the company’s complete letter register and minute book; references to contracts or documents are simply typed in.',
    fa: 'PAX Correspondence به‌تنهایی دفتر کامل نامه‌ها و صورتجلسه‌های شرکت است؛ ارجاع به قرارداد یا مدرک به‌صورت متن وارد می‌شود.',
    fr: 'Utilisé seul, PAX Correspondence est le registre complet des courriers et des procès-verbaux de l’entreprise ; les références aux contrats ou documents sont saisies en texte libre.',
  },
  values: [
    {
      title: { en: 'One official register', fa: 'یک اندیکاتور رسمی', fr: 'Un registre officiel unique' },
      text: {
        en: 'Every letter gets its number from one register, per legal entity or unit, with no duplicates.',
        fa: 'هر نامه شماره‌اش را از یک اندیکاتور واحد، برای هر شخص حقوقی یا واحد، می‌گیرد؛ بدون شماره‌ی تکراری.',
        fr: 'Chaque courrier reçoit son numéro d’un registre unique, par entité juridique ou unité, sans doublon.',
      },
    },
    {
      title: { en: 'Nothing left unanswered', fa: 'هیچ نامه‌ای بی‌پاسخ نمی‌ماند', fr: 'Rien ne reste sans réponse' },
      text: {
        en: 'Letters that need a reply and meeting actions have an owner and a due date.',
        fa: 'نامه‌هایی که پاسخ می‌خواهند و اقدام‌های جلسه، مسئول و مهلت دارند.',
        fr: 'Les courriers appelant une réponse et les actions de réunion ont un responsable et une échéance.',
      },
    },
    {
      title: { en: 'A consistent company voice', fa: 'یک چهره‌ی یکسان برای شرکت', fr: 'Une image cohérente' },
      text: {
        en: 'Letterheads and signatures are set centrally, so every outgoing letter looks the same.',
        fa: 'سربرگ و امضا به‌صورت متمرکز تنظیم می‌شوند تا همه‌ی نامه‌های صادره یکسان باشند.',
        fr: 'En-têtes et signatures sont définis de façon centrale : tous les courriers sortants ont la même présentation.',
      },
    },
  ],
  challenges: [
    {
      pain: {
        en: 'Letter numbers are kept in a paper book or a spreadsheet, with gaps and duplicates.',
        fa: 'شماره‌ی نامه‌ها در دفتر کاغذی یا صفحه‌گسترده نگه داشته می‌شود، با شماره‌های جاافتاده و تکراری.',
        fr: 'Les numéros de courrier sont tenus dans un cahier ou un tableur, avec trous et doublons.',
      },
      answer: {
        en: 'PAX Correspondence is designed to number each letter automatically from a configurable pattern, in a single register.',
        fa: 'PAX Correspondence طراحی شده تا هر نامه را با الگوی قابل تنظیم و در یک اندیکاتور واحد خودکار شماره‌گذاری کند.',
        fr: 'PAX Correspondence est conçu pour numéroter automatiquement chaque courrier selon un modèle paramétrable, dans un registre unique.',
      },
    },
    {
      pain: {
        en: 'Nobody knows which letters are still waiting for a reply.',
        fa: 'هیچ‌کس نمی‌داند کدام نامه‌ها هنوز منتظر پاسخ‌اند.',
        fr: 'Personne ne sait quels courriers attendent encore une réponse.',
      },
      answer: {
        en: 'Incoming letters can be assigned with a reply deadline, and each reply is linked to the letter it answers.',
        fa: 'نامه‌ی وارده با مهلت پاسخ ارجاع می‌شود و هر پاسخ به نامه‌ای که به آن پاسخ می‌دهد پیوند می‌خورد.',
        fr: 'Les courriers entrants peuvent être attribués avec un délai de réponse, et chaque réponse est liée au courrier qu’elle traite.',
      },
    },
    {
      pain: {
        en: 'Meeting decisions are written down, but the actions are never followed up.',
        fa: 'تصمیم‌های جلسه نوشته می‌شوند، اما اقدام‌ها هرگز پیگیری نمی‌شوند.',
        fr: 'Les décisions de réunion sont notées, mais les actions ne sont jamais suivies.',
      },
      answer: {
        en: 'Minutes list each action with an owner and due date, so open actions can be reviewed at the next meeting.',
        fa: 'صورتجلسه هر اقدام را با مسئول و مهلت فهرست می‌کند تا اقدام‌های باز در جلسه‌ی بعد بررسی شوند.',
        fr: 'Le procès-verbal liste chaque action avec responsable et échéance, pour revoir les actions ouvertes à la réunion suivante.',
      },
    },
    {
      pain: {
        en: 'Outgoing letters are signed without a clear check of who is allowed to sign.',
        fa: 'نامه‌های صادره بدون بررسی روشن اینکه چه کسی مجاز به امضاست امضا می‌شوند.',
        fr: 'Les courriers sortants sont signés sans vérifier clairement qui a le droit de signer.',
      },
      answer: {
        en: 'Signature settings and an approval route are designed to control who signs which letters before they are sent.',
        fa: 'تنظیمات امضا و مسیر تأیید طراحی شده‌اند تا پیش از ارسال مشخص کنند چه کسی کدام نامه را امضا می‌کند.',
        fr: 'Paramètres de signature et circuit de validation sont conçus pour contrôler qui signe quels courriers avant leur envoi.',
      },
    },
  ],
  features: [
    {
      title: { en: 'Incoming, outgoing and internal letters', fa: 'نامه‌های وارده، صادره و داخلی', fr: 'Courriers entrants, sortants et internes' },
      text: {
        en: 'Each letter with sender, recipient, subject, date and its scanned or generated file.',
        fa: 'هر نامه با فرستنده، گیرنده، موضوع، تاریخ و فایل اسکن‌شده یا تولیدشده.',
        fr: 'Chaque courrier avec expéditeur, destinataire, objet, date et fichier numérisé ou généré.',
      },
    },
    {
      title: { en: 'Letter register', fa: 'اندیکاتور', fr: 'Registre du courrier' },
      text: {
        en: 'Automatic numbering per register, legal entity or unit, following the pattern you define.',
        fa: 'شماره‌گذاری خودکار برای هر اندیکاتور، شخص حقوقی یا واحد، با الگویی که تعریف می‌کنید.',
        fr: 'Numérotation automatique par registre, entité juridique ou unité, selon le modèle que vous définissez.',
      },
    },
    {
      title: { en: 'Replies and references', fa: 'پاسخ و ارجاع', fr: 'Réponses et références' },
      text: {
        en: 'Letters linked to the ones they answer or refer to, so a whole exchange can be read in order.',
        fa: 'نامه‌ها به نامه‌هایی که پاسخ می‌دهند یا به آن‌ها ارجاع دارند پیوند می‌خورند تا کل یک مکاتبه به ترتیب خوانده شود.',
        fr: 'Les courriers sont liés à ceux auxquels ils répondent ou renvoient : tout un échange se lit dans l’ordre.',
      },
    },
    {
      title: { en: 'Attachments', fa: 'پیوست‌ها', fr: 'Pièces jointes' },
      text: {
        en: 'Files attached to each letter and kept with it in the register.',
        fa: 'فایل‌هایی که به هر نامه پیوست و همراه آن در اندیکاتور نگه داشته می‌شوند.',
        fr: 'Fichiers joints à chaque courrier et conservés avec lui dans le registre.',
      },
    },
    {
      title: { en: 'Meeting minutes and actions', fa: 'صورتجلسه و اقدام‌ها', fr: 'Procès-verbaux et actions' },
      text: {
        en: 'Attendees, decisions and actions with owners and due dates, tracked until done.',
        fa: 'حاضران، تصمیم‌ها و اقدام‌ها با مسئول و مهلت، که تا انجام پیگیری می‌شوند.',
        fr: 'Participants, décisions et actions avec responsables et échéances, suivies jusqu’à leur réalisation.',
      },
    },
    {
      title: { en: 'Letterheads and signatures', fa: 'سربرگ و امضا', fr: 'En-têtes et signatures' },
      text: {
        en: 'Letterheads per legal entity and signature settings that define who signs what.',
        fa: 'سربرگ برای هر شخص حقوقی و تنظیمات امضا که مشخص می‌کند چه کسی چه چیزی را امضا کند.',
        fr: 'En-têtes par entité juridique et paramètres de signature qui définissent qui signe quoi.',
      },
    },
    {
      title: { en: 'Optional cross-references', fa: 'ارجاع متقابل اختیاری', fr: 'Références croisées facultatives' },
      text: {
        en: 'Letters can be referenced on PAX Contracts records and cross-referenced with PAX Engineering transmittals.',
        fa: 'نامه‌ها می‌توانند در قراردادهای PAX Contracts ارجاع داده شوند و با ترانسمیتال‌های PAX Engineering ارجاع متقابل داشته باشند.',
        fr: 'Les courriers peuvent être référencés dans PAX Contracts et croisés avec les transmissions de PAX Engineering.',
      },
    },
  ],
  workflows: [
    {
      title: { en: 'Outgoing letter', fa: 'نامه‌ی صادره', fr: 'Courrier sortant' },
      steps: [
        { en: 'Draft on the letterhead', fa: 'پیش‌نویس روی سربرگ', fr: 'Rédiger sur l’en-tête' },
        { en: 'Route for approval', fa: 'ارسال در مسیر تأیید', fr: 'Soumettre à validation' },
        { en: 'Signed by an authorised signatory', fa: 'امضا توسط امضاکننده‌ی مجاز', fr: 'Signature par un signataire habilité' },
        { en: 'Numbered in the register', fa: 'شماره‌گذاری در اندیکاتور', fr: 'Numérotation au registre' },
        { en: 'Send and file', fa: 'ارسال و بایگانی', fr: 'Envoyer et classer' },
      ],
    },
    {
      title: { en: 'Incoming letter to reply', fa: 'از نامه‌ی وارده تا پاسخ', fr: 'Du courrier entrant à la réponse' },
      steps: [
        { en: 'Register and scan the letter', fa: 'ثبت و اسکن نامه', fr: 'Enregistrer et numériser le courrier' },
        { en: 'Assign it with a deadline', fa: 'ارجاع با مهلت', fr: 'L’attribuer avec un délai' },
        { en: 'Draft and approve the reply', fa: 'پیش‌نویس و تأیید پاسخ', fr: 'Rédiger et valider la réponse' },
        { en: 'Send and link both letters', fa: 'ارسال و پیوند دو نامه', fr: 'Envoyer et lier les deux courriers' },
      ],
    },
  ],
  reports: [
    { en: 'Letter register', fa: 'اندیکاتور نامه‌ها', fr: 'Registre du courrier' },
    { en: 'Letters awaiting reply', fa: 'نامه‌های در انتظار پاسخ', fr: 'Courriers en attente de réponse' },
    { en: 'Overdue replies', fa: 'پاسخ‌های دیرکرددار', fr: 'Réponses en retard' },
    { en: 'Open meeting actions', fa: 'اقدام‌های باز جلسه‌ها', fr: 'Actions de réunion ouvertes' },
    { en: 'Correspondence by partner', fa: 'مکاتبات به تفکیک طرف', fr: 'Courriers par interlocuteur' },
  ],
  uses: [
    {
      industry: { en: 'Consulting and professional services', fa: 'مشاوره و خدمات تخصصی', fr: 'Conseil et services professionnels' },
      text: {
        en: 'Formal letters to clients and partners, linked to the contracts they concern.',
        fa: 'نامه‌های رسمی به مشتریان و شرکا، در پیوند با قراردادهای مربوط.',
        fr: 'Courriers formels aux clients et partenaires, liés aux contrats concernés.',
      },
      with: ['contracts'],
    },
    {
      industry: { en: 'Engineering and EPC', fa: 'مهندسی و EPC', fr: 'Ingénierie et EPC' },
      text: {
        en: 'Letters and transmittals kept side by side, so technical and contractual records match.',
        fa: 'نامه‌ها و ترانسمیتال‌ها کنار هم نگه داشته می‌شوند تا سوابق فنی و قراردادی با هم بخوانند.',
        fr: 'Courriers et transmissions conservés ensemble, pour des dossiers techniques et contractuels concordants.',
      },
      with: ['engineering', 'contracts'],
    },
    {
      industry: { en: 'Industrial and public-sector organisations', fa: 'سازمان‌های صنعتی و دولتی', fr: 'Organisations industrielles et publiques' },
      text: {
        en: 'A central register for head office and every unit, with letters referenced on supplier and client contracts.',
        fa: 'یک اندیکاتور مرکزی برای دفتر مرکزی و همه‌ی واحدها، با ارجاع نامه‌ها در قراردادهای مشتریان و تأمین‌کنندگان.',
        fr: 'Un registre central pour le siège et chaque unité, avec des courriers référencés dans les contrats clients et fournisseurs.',
      },
      with: ['contracts'],
    },
  ],
  security: [
    {
      title: { en: 'Access by entity or unit', fa: 'دسترسی به تفکیک شخص حقوقی یا واحد', fr: 'Accès par entité ou unité' },
      text: {
        en: 'Roles are granted on the company, a legal entity, a unit or a project, and personal access can be limited to one’s own letters.',
        fa: 'نقش‌ها روی شرکت، یک شخص حقوقی، یک واحد یا یک پروژه داده می‌شوند و دسترسی فردی می‌تواند به نامه‌های خود شخص محدود شود.',
        fr: 'Les rôles sont attribués sur l’entreprise, une entité juridique, une unité ou un projet, et l’accès peut se limiter à ses propres courriers.',
      },
    },
    {
      title: { en: 'Signing authority', fa: 'اختیار امضا', fr: 'Pouvoir de signature' },
      text: {
        en: 'Who may sign which letters is designed to be checked at the moment of signing, separately from who may draft them.',
        fa: 'طراحی شده که اختیار امضای هر نامه، جدا از اجازه‌ی نوشتن آن، در لحظه‌ی امضا سنجیده شود.',
        fr: 'Le droit de signer tel courrier est conçu pour être vérifié au moment de la signature, indépendamment du droit de le rédiger.',
      },
    },
    {
      title: { en: 'Controlled sharing', fa: 'اشتراک‌گذاری کنترل‌شده', fr: 'Un partage maîtrisé' },
      text: {
        en: 'A letter’s file can be shared outside the company only through a read-only link that expires and can be revoked.',
        fa: 'فایل نامه فقط با پیوندی فقط‌خواندنی، زمان‌دار و قابل لغو بیرون از شرکت به اشتراک گذاشته می‌شود.',
        fr: 'Le fichier d’un courrier ne se partage à l’extérieur que par un lien en lecture seule, qui expire et peut être révoqué.',
      },
    },
    {
      title: { en: 'Audit trail', fa: 'ردپای ممیزی', fr: 'Piste d’audit' },
      text: {
        en: 'Registration, approval, signature and sending are designed to be recorded with who acted and when.',
        fa: 'ثبت، تأیید، امضا و ارسال طراحی شده‌اند تا با نام انجام‌دهنده و زمان ثبت شوند.',
        fr: 'Enregistrement, validation, signature et envoi sont conçus pour être tracés avec leur auteur et leur date.',
      },
    },
  ],
  faq: [
    {
      q: { en: 'Is PAX Correspondence only for project letters?', fa: 'آیا PAX Correspondence فقط برای نامه‌های پروژه است؟', fr: 'PAX Correspondence est-il réservé aux courriers de projet ?' },
      a: {
        en: 'No. It is designed as the register of the whole company; a project is an optional reference on a letter.',
        fa: 'خیر. این ماژول اندیکاتور کل شرکت طراحی شده است؛ پروژه فقط ارجاعی اختیاری روی نامه است.',
        fr: 'Non. Il est conçu comme le registre de toute l’entreprise ; le projet n’est qu’une référence facultative sur un courrier.',
      },
    },
    {
      q: { en: 'Can each legal entity have its own numbering?', fa: 'آیا هر شخص حقوقی می‌تواند شماره‌گذاری خودش را داشته باشد؟', fr: 'Chaque entité juridique peut-elle avoir sa propre numérotation ?' },
      a: {
        en: 'Yes. Registers and numbering patterns are designed to be set per legal entity or unit.',
        fa: 'بله. اندیکاتورها و الگوهای شماره‌گذاری طراحی شده‌اند تا برای هر شخص حقوقی یا واحد تنظیم شوند.',
        fr: 'Oui. Registres et modèles de numérotation sont conçus pour être définis par entité juridique ou par unité.',
      },
    },
    {
      q: { en: 'Does it connect to other modules?', fa: 'آیا به ماژول‌های دیگر وصل می‌شود؟', fr: 'Est-il relié à d’autres modules ?' },
      a: {
        en: 'Optionally. Letters can be referenced on PAX Contracts records and cross-referenced with PAX Engineering transmittals.',
        fa: 'به‌صورت اختیاری. نامه‌ها می‌توانند در PAX Contracts ارجاع داده شوند و با ترانسمیتال‌های PAX Engineering ارجاع متقابل داشته باشند.',
        fr: 'De façon facultative. Les courriers peuvent être référencés dans PAX Contracts et croisés avec les transmissions de PAX Engineering.',
      },
    },
  ],
};

export default page;
