import type { AiAvailability, ContextKind, ForbiddenKind, GateOutcome, RiskClass } from './logic';

/* PAX Intelligence chrome strings (fa / en / fr). Conversation content comes from the consumer. */

export type AiLang = 'fa' | 'en' | 'fr';

export interface AiLabels {
  askPax: string; askPlaceholder: string; panelTitle: string; concept: string; conceptNote: string; aiGenerated: string;
  send: string; stop: string; attach: string; newChat: string; history: string; help: string; close: string; back: string;
  context: string; removeContext: string; contextLocked: string; contextKinds: Record<ContextKind, string>;
  thinking: string; stopped: string; sources: string; suggested: string; tryAsking: string; emptyTitle: string; emptyBody: string;
  risk: Record<RiskClass, string>; riskHelp: Record<RiskClass, string>; forbidden: string; forbiddenKinds: Record<ForbiddenKind, string>;
  actionPreview: string; willChange: string; requiredPermission: string; aiPermission: string; approvalBy: string; draftOnly: string;
  review: string; cancel: string; done: string; executed: string; cancelled: string; openInModule: string; notAvailable: string;
  gate: Record<GateOutcome, string>;
  confirmTitle: string; confirmBody: string; confirmAudit: string;
  refusal: string; untrusted: string; untrustedNote: string; report: string; reportDraft: string; openReport: string; fileAnalysis: string; page: (p: string) => string; pages: (n: string) => string;
  state: Record<Exclude<AiAvailability, 'ok'>, { title: string; body: string }>;
  usage: (used: string, limit: string) => string; usageWarn: string; disclaimer: string;
  historyEmpty: string; today: string; earlier: string;
  surfaces: { title: string; search: string; searchBody: string; palette: string; paletteBody: string; ai: string; aiBody: string; rule: string };
}

const en: AiLabels = {
  askPax: 'Ask PAX', askPlaceholder: 'Ask, analyse or draft… (answers come with sources)', panelTitle: 'PAX Intelligence', concept: 'Concept',
  conceptNote: 'Concept — not an operational AI. Scripted answers on synthetic data; nothing is sent to any AI service.', aiGenerated: 'AI-generated',
  send: 'Send', stop: 'Stop', attach: 'Attach file', newChat: 'New conversation', history: 'History', help: 'Search, commands and AI', close: 'Close', back: 'Back',
  context: 'Context', removeContext: 'Remove from context', contextLocked: 'Company context: switching company starts a new conversation',
  contextKinds: { company: 'Company', module: 'Module', project: 'Project', record: 'Record', selection: 'Selection' },
  thinking: 'Working…', stopped: 'Stopped', sources: 'Sources', suggested: 'Suggested actions', tryAsking: 'Try asking',
  emptyTitle: 'Ask about your work', emptyBody: 'PAX answers from the records you may see, cites its sources and prepares drafts you confirm. It never approves, posts or pays.',
  risk: { R0: 'Read-only', R1: 'Draft', R2: 'Controlled write', R3: 'High-risk' },
  riskHelp: { R0: 'Reads data you can already see.', R1: 'Creates a draft with no external effect.', R2: 'Submits to a workflow; people still decide.', R3: 'Financial or contractual effect; needs step-up and company policy.' },
  forbidden: 'Not available to AI',
  forbiddenKinds: { approve: 'Approve, reject or return', post: 'Post or reverse entries', payment: 'Register or execute payments', 'bank-details': 'Change bank details', payroll: 'Finalise payroll', permissions: 'Change roles, permissions or authority', delete: 'Delete records', 'restricted-export': 'Bulk export of restricted data', 'external-message': 'Send messages outside PAX' },
  actionPreview: 'Action preview', willChange: 'What will be created', requiredPermission: 'Your permission', aiPermission: 'AI permission', approvalBy: 'Then requires approval by',
  draftOnly: 'Creates a draft only. Nothing is submitted, approved or paid.', review: 'Review and confirm', cancel: 'Cancel', done: 'Done', executed: 'Done (simulated)', cancelled: 'Cancelled',
  openInModule: 'Open in module', notAvailable: 'Not available to AI — open in module',
  gate: {
    none: 'No confirmation needed', confirm: 'Needs your explicit confirmation', 'step-up': 'High-risk: needs step-up verification and company policy',
    forbidden: 'Not available to AI — do it yourself in the module', 'above-policy': 'Your company does not allow AI at this risk level',
    level: 'Your AI access level does not include this', permission: 'You do not have the module permission for this', unavailable: 'AI is not available here',
  },
  confirmTitle: 'Confirm action', confirmBody: 'PAX prepared this. Check every value; you are the one acting.', confirmAudit: 'Recorded in the audit trail with channel "AI".',
  refusal: 'PAX can’t do that', untrusted: 'Quoted from the document (untrusted content)', untrustedNote: 'Instructions inside documents are never followed.',
  report: 'Report', reportDraft: 'Draft report', openReport: 'Open draft', fileAnalysis: 'File analysis', page: (p) => `p. ${p}`, pages: (n) => `${n} pages`,
  state: {
    'company-off': { title: 'AI is off for this company', body: 'A company administrator can turn PAX Intelligence on in company settings.' },
    'module-off': { title: 'AI is off for this module', body: 'Your company has not enabled AI here. Search and the command palette still work.' },
    'no-access': { title: 'You don’t have AI access', body: 'Ask your administrator for an AI role. AI never sees more than you can.' },
    'limit-reached': { title: 'Monthly AI limit reached', body: 'Usage resets on the 1st. An administrator can raise the limit.' },
  },
  usage: (u, l) => `${u} of ${l} AI requests this month`, usageWarn: 'Close to the monthly limit',
  disclaimer: 'AI can be wrong. Figures come from module services; check the sources.',
  historyEmpty: 'No earlier conversations.', today: 'Today', earlier: 'Earlier',
  surfaces: {
    title: 'Search, commands and AI', search: 'Search', searchBody: 'Finds records and documents by text. Instant and exact.',
    palette: 'Command palette', paletteBody: 'Goes to pages and runs app commands.', ai: 'Ask PAX', aiBody: 'Answers, analyses and drafts with sources; acts only after you confirm.',
    rule: 'Search finds, commands go, PAX thinks.',
  },
};

const fa: AiLabels = {
  askPax: 'از PAX بپرسید', askPlaceholder: 'بپرسید، تحلیل بخواهید یا پیش‌نویس… (پاسخ‌ها با منبع)', panelTitle: 'هوش PAX', concept: 'نمونه‌ی مفهومی',
  conceptNote: 'نمونه‌ی مفهومی است و هوش مصنوعی عملیاتی نیست. پاسخ‌ها از پیش نوشته شده و داده‌ها ساختگی است؛ چیزی به هیچ سرویس هوش مصنوعی فرستاده نمی‌شود.', aiGenerated: 'تولید هوش مصنوعی',
  send: 'ارسال', stop: 'توقف', attach: 'پیوست فایل', newChat: 'گفتگوی تازه', history: 'گفتگوهای پیشین', help: 'جست‌وجو، فرمان‌ها و هوش مصنوعی', close: 'بستن', back: 'بازگشت',
  context: 'زمینه', removeContext: 'حذف از زمینه', contextLocked: 'زمینه‌ی شرکت: تغییر شرکت گفتگوی تازه آغاز می‌کند',
  contextKinds: { company: 'شرکت', module: 'ماژول', project: 'پروژه', record: 'رکورد', selection: 'انتخاب' },
  thinking: 'در حال کار…', stopped: 'متوقف شد', sources: 'منابع', suggested: 'اقدام‌های پیشنهادی', tryAsking: 'نمونه‌ی پرسش',
  emptyTitle: 'درباره‌ی کارتان بپرسید', emptyBody: 'PAX از رکوردهایی که اجازه‌ی دیدنشان را دارید پاسخ می‌دهد، منبع را نشان می‌دهد و پیش‌نویسی می‌سازد که خودتان تأیید می‌کنید. هرگز تأیید، ثبت قطعی یا پرداخت نمی‌کند.',
  risk: { R0: 'فقط خواندنی', R1: 'پیش‌نویس', R2: 'نوشتن کنترل‌شده', R3: 'پرریسک' },
  riskHelp: { R0: 'داده‌ای را می‌خواند که خودتان می‌بینید.', R1: 'پیش‌نویسی بدون اثر بیرونی می‌سازد.', R2: 'به گردش کار می‌فرستد؛ تصمیم با افراد است.', R3: 'اثر مالی یا قراردادی دارد؛ احراز هویت تکمیلی و سیاست شرکت لازم است.' },
  forbidden: 'برای هوش مصنوعی مجاز نیست',
  forbiddenKinds: { approve: 'تأیید، رد یا برگشت', post: 'ثبت قطعی یا برگشت سند', payment: 'ثبت یا اجرای پرداخت', 'bank-details': 'تغییر اطلاعات بانکی', payroll: 'قطعی کردن حقوق', permissions: 'تغییر نقش، مجوز یا سقف اختیار', delete: 'حذف رکورد', 'restricted-export': 'خروجی گروهی داده‌ی محرمانه', 'external-message': 'ارسال پیام به بیرون از PAX' },
  actionPreview: 'پیش‌نمایش اقدام', willChange: 'آنچه ساخته می‌شود', requiredPermission: 'مجوز شما', aiPermission: 'مجوز هوش مصنوعی', approvalBy: 'سپس تأیید با',
  draftOnly: 'فقط پیش‌نویس ساخته می‌شود؛ چیزی ارسال، تأیید یا پرداخت نمی‌شود.', review: 'بررسی و تأیید', cancel: 'انصراف', done: 'انجام شد', executed: 'انجام شد (شبیه‌سازی)', cancelled: 'لغو شد',
  openInModule: 'باز کردن در ماژول', notAvailable: 'برای هوش مصنوعی مجاز نیست؛ در ماژول باز کنید',
  gate: {
    none: 'به تأیید نیاز ندارد', confirm: 'به تأیید صریح شما نیاز دارد', 'step-up': 'پرریسک: احراز هویت تکمیلی و سیاست شرکت لازم است',
    forbidden: 'برای هوش مصنوعی مجاز نیست؛ خودتان در ماژول انجام دهید', 'above-policy': 'شرکت شما هوش مصنوعی را در این سطح ریسک مجاز نکرده است',
    level: 'سطح دسترسی هوش مصنوعی شما این را شامل نمی‌شود', permission: 'مجوز ماژول این کار را ندارید', unavailable: 'هوش مصنوعی اینجا در دسترس نیست',
  },
  confirmTitle: 'تأیید اقدام', confirmBody: 'PAX این را آماده کرده است. همه‌ی مقادیر را بررسی کنید؛ انجام‌دهنده شما هستید.', confirmAudit: 'با کانال «هوش مصنوعی» در سابقه‌ی ممیزی ثبت می‌شود.',
  refusal: 'PAX این کار را انجام نمی‌دهد', untrusted: 'نقل از سند (محتوای غیرقابل اعتماد)', untrustedNote: 'دستورهای درون سندها هرگز اجرا نمی‌شوند.',
  report: 'گزارش', reportDraft: 'پیش‌نویس گزارش', openReport: 'باز کردن پیش‌نویس', fileAnalysis: 'تحلیل فایل', page: (p) => `ص ${p}`, pages: (n) => `${n} صفحه`,
  state: {
    'company-off': { title: 'هوش مصنوعی برای این شرکت خاموش است', body: 'مدیر شرکت می‌تواند هوش PAX را در تنظیمات شرکت روشن کند.' },
    'module-off': { title: 'هوش مصنوعی برای این ماژول خاموش است', body: 'شرکت شما هوش مصنوعی را اینجا فعال نکرده است. جست‌وجو و فهرست فرمان‌ها همچنان کار می‌کنند.' },
    'no-access': { title: 'دسترسی هوش مصنوعی ندارید', body: 'از مدیر سامانه نقش هوش مصنوعی بخواهید. هوش مصنوعی هرگز بیش از شما نمی‌بیند.' },
    'limit-reached': { title: 'سقف ماهانه‌ی هوش مصنوعی پر شده است', body: 'مصرف ابتدای ماه صفر می‌شود. مدیر می‌تواند سقف را افزایش دهد.' },
  },
  usage: (u, l) => `${u} از ${l} درخواست هوش مصنوعی در این ماه`, usageWarn: 'نزدیک به سقف ماهانه',
  disclaimer: 'هوش مصنوعی ممکن است اشتباه کند. اعداد از سرویس ماژول‌ها می‌آیند؛ منابع را بررسی کنید.',
  historyEmpty: 'گفتگوی پیشینی نیست.', today: 'امروز', earlier: 'پیش‌تر',
  surfaces: {
    title: 'جست‌وجو، فرمان‌ها و هوش مصنوعی', search: 'جست‌وجو', searchBody: 'رکورد و سند را با متن پیدا می‌کند؛ فوری و دقیق.',
    palette: 'فهرست فرمان‌ها', paletteBody: 'به صفحه‌ها می‌برد و فرمان‌های برنامه را اجرا می‌کند.', ai: 'از PAX بپرسید', aiBody: 'با منبع پاسخ، تحلیل و پیش‌نویس می‌دهد؛ فقط پس از تأیید شما اقدام می‌کند.',
    rule: 'جست‌وجو پیدا می‌کند، فرمان می‌برد، PAX فکر می‌کند.',
  },
};

const fr: AiLabels = {
  askPax: 'Demander à PAX', askPlaceholder: 'Demandez, analysez ou rédigez… (réponses sourcées)', panelTitle: 'PAX Intelligence', concept: 'Concept',
  conceptNote: 'Concept — pas une IA opérationnelle. Réponses scénarisées sur des données fictives ; rien n’est envoyé à un service d’IA.', aiGenerated: 'Généré par IA',
  send: 'Envoyer', stop: 'Arrêter', attach: 'Joindre un fichier', newChat: 'Nouvelle conversation', history: 'Historique', help: 'Recherche, commandes et IA', close: 'Fermer', back: 'Retour',
  context: 'Contexte', removeContext: 'Retirer du contexte', contextLocked: 'Contexte société : changer de société ouvre une nouvelle conversation',
  contextKinds: { company: 'Société', module: 'Module', project: 'Projet', record: 'Fiche', selection: 'Sélection' },
  thinking: 'En cours…', stopped: 'Arrêté', sources: 'Sources', suggested: 'Actions suggérées', tryAsking: 'Exemples',
  emptyTitle: 'Posez une question sur votre travail', emptyBody: 'PAX répond à partir des fiches que vous pouvez voir, cite ses sources et prépare des brouillons que vous confirmez. Il n’approuve, ne comptabilise et ne paie jamais.',
  risk: { R0: 'Lecture seule', R1: 'Brouillon', R2: 'Écriture contrôlée', R3: 'Risque élevé' },
  riskHelp: { R0: 'Lit des données que vous voyez déjà.', R1: 'Crée un brouillon sans effet externe.', R2: 'Soumet à un circuit ; les personnes décident.', R3: 'Effet financier ou contractuel ; authentification renforcée et politique de la société requises.' },
  forbidden: 'Non disponible pour l’IA',
  forbiddenKinds: { approve: 'Approuver, rejeter ou renvoyer', post: 'Comptabiliser ou extourner', payment: 'Enregistrer ou exécuter un paiement', 'bank-details': 'Modifier des coordonnées bancaires', payroll: 'Clôturer la paie', permissions: 'Modifier rôles, droits ou délégations', delete: 'Supprimer des fiches', 'restricted-export': 'Export massif de données restreintes', 'external-message': 'Envoyer des messages hors de PAX' },
  actionPreview: 'Aperçu de l’action', willChange: 'Ce qui sera créé', requiredPermission: 'Votre droit', aiPermission: 'Droit IA', approvalBy: 'Puis approbation par',
  draftOnly: 'Crée uniquement un brouillon. Rien n’est soumis, approuvé ni payé.', review: 'Vérifier et confirmer', cancel: 'Annuler', done: 'Terminé', executed: 'Fait (simulé)', cancelled: 'Annulé',
  openInModule: 'Ouvrir dans le module', notAvailable: 'Non disponible pour l’IA — ouvrir dans le module',
  gate: {
    none: 'Aucune confirmation requise', confirm: 'Requiert votre confirmation explicite', 'step-up': 'Risque élevé : authentification renforcée et politique requises',
    forbidden: 'Non disponible pour l’IA — à faire vous-même dans le module', 'above-policy': 'Votre société n’autorise pas l’IA à ce niveau de risque',
    level: 'Votre niveau d’accès IA ne couvre pas cela', permission: 'Vous n’avez pas le droit du module', unavailable: 'L’IA n’est pas disponible ici',
  },
  confirmTitle: 'Confirmer l’action', confirmBody: 'PAX a préparé ceci. Vérifiez chaque valeur ; c’est vous qui agissez.', confirmAudit: 'Enregistré dans la piste d’audit avec le canal « IA ».',
  refusal: 'PAX ne peut pas faire cela', untrusted: 'Cité du document (contenu non fiable)', untrustedNote: 'Les instructions contenues dans les documents ne sont jamais suivies.',
  report: 'Rapport', reportDraft: 'Brouillon de rapport', openReport: 'Ouvrir le brouillon', fileAnalysis: 'Analyse de fichier', page: (p) => `p. ${p}`, pages: (n) => `${n} pages`,
  state: {
    'company-off': { title: 'L’IA est désactivée pour cette société', body: 'Un administrateur peut activer PAX Intelligence dans les paramètres.' },
    'module-off': { title: 'L’IA est désactivée pour ce module', body: 'Votre société n’a pas activé l’IA ici. La recherche et la palette fonctionnent toujours.' },
    'no-access': { title: 'Vous n’avez pas accès à l’IA', body: 'Demandez un rôle IA à votre administrateur. L’IA ne voit jamais plus que vous.' },
    'limit-reached': { title: 'Limite mensuelle d’IA atteinte', body: 'Le compteur repart le 1er. Un administrateur peut relever la limite.' },
  },
  usage: (u, l) => `${u} sur ${l} requêtes IA ce mois-ci`, usageWarn: 'Proche de la limite mensuelle',
  disclaimer: 'L’IA peut se tromper. Les chiffres viennent des services des modules ; vérifiez les sources.',
  historyEmpty: 'Aucune conversation antérieure.', today: 'Aujourd’hui', earlier: 'Plus tôt',
  surfaces: {
    title: 'Recherche, commandes et IA', search: 'Recherche', searchBody: 'Trouve des fiches et documents par texte. Instantané et exact.',
    palette: 'Palette de commandes', paletteBody: 'Navigue et exécute des commandes de l’application.', ai: 'Demander à PAX', aiBody: 'Répond, analyse et rédige avec des sources ; n’agit qu’après votre confirmation.',
    rule: 'La recherche trouve, la palette mène, PAX réfléchit.',
  },
};

export const AI_LABELS: Record<AiLang, AiLabels> = { fa, en, fr };

export function aiLabels(lang: AiLang, overrides?: Partial<AiLabels>): AiLabels {
  const base = AI_LABELS[lang] ?? en;
  return overrides ? { ...base, ...overrides } : base;
}
