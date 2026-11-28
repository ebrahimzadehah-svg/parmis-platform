/* The work sheets of the incident procedure's stages (ADR-051; the owner: "a stage must say what to do and give the
   form it is done with"). Each human stage says why it exists, the steps to follow, where in the case the related
   work is done, and how it is closed: by its own form (containment, preliminary investigation, formal mandate,
   action-plan approval, effectiveness), by a step of the case (assessment, root cause analysis, review, closing) or
   by data recorded elsewhere (flash report, reporting decision). The server stores a sheet per stage and round and
   refuses to close a stage whose form is incomplete; the browser shows the same checks. */
import type { Text } from './procedure';

const t = (en: string, fr: string, fa: string): Text => ({ en, fr, fa });

export type SheetFieldKind = 'check' | 'choice' | 'multi' | 'text' | 'long' | 'datetime';
export interface SheetOption { value: string; label: Text }
export interface SheetField {
  id: string; kind: SheetFieldKind; label: Text; help?: Text; options?: SheetOption[];
  /* required always, or only when another field has one of these values */
  required?: boolean; requiredWhen?: { field: string; in: string[] };
  /* a tick that must be given (a declaration), or values that stop the stage from closing */
  mustTick?: boolean; blocking?: { values: string[]; why: Text };
}
export type SheetLink = 'people' | 'classification' | 'details' | 'scope' | 'causes' | 'report' | 'actions' | 'regulatory';
export interface StageSheet {
  node: string; closedBy: 'form' | 'step' | 'data'; purpose: Text; steps: Text[]; reference?: string;
  fields: SheetField[]; atLeastOne?: { fields: string[]; label: Text }[]; links: SheetLink[]; closeHint?: Text;
}
export type SheetValue = string | string[] | boolean | null;
export type SheetData = Record<string, SheetValue>;
export interface SheetIssue { path: string; code: 'required' | 'option' | 'length' | 'type' | 'tick' | 'blocking' | 'one-of' }

const o = (value: string, en: string, fr: string, fa: string): SheetOption => ({ value, label: t(en, fr, fa) });
const YES_NO_NA = [o('yes', 'Yes', 'Oui', 'بله'), o('no', 'No', 'Non', 'خیر'), o('not-required', 'Not required', 'Non requis', 'لازم نبود')];

export const INCIDENT_STAGE_SHEETS: Record<string, StageSheet> = {
  flash: {
    node: 'flash', closedBy: 'data', links: ['details'],
    purpose: t('The first report: what happened, where and to whom, sent within the target so that the safety team can act at once.', 'La première déclaration : quoi, où, qui, envoyée dans le délai pour que l’équipe sécurité agisse aussitôt.', 'نخستین گزارش: چه شد، کجا و برای چه کسی؛ در مهلت فرستاده می‌شود تا تیم ایمنی فوراً اقدام کند.'),
    steps: [t('Describe what happened, the place and the people affected.', 'Décrivez les faits, le lieu et les personnes touchées.', 'رخداد، محل و افراد آسیب‌دیده را شرح دهید.'), t('Write the immediate measures already taken.', 'Indiquez les mesures immédiates déjà prises.', 'اقدام‌های فوری انجام‌شده را بنویسید.'), t('Send it: the safety officers are alerted automatically.', 'Envoyez : les responsables sécurité sont alertés automatiquement.', 'بفرستید؛ مسئولان ایمنی خودکار خبردار می‌شوند.')],
    fields: [], closeHint: t('Closes by itself when the report is sent.', 'Se clôt d’elle-même à l’envoi de la déclaration.', 'با فرستادن گزارش خودبه‌خود بسته می‌شود.'),
  },
  assess: {
    node: 'assess', closedBy: 'step', links: ['people', 'classification'],
    purpose: t('Decide how serious it is: the outcome of each person, what actually happened and what could have happened, and whether an investigation is needed.', 'Décider de la gravité : la conséquence pour chaque personne, la gravité réelle et potentielle, et si une analyse est requise.', 'تعیین جدیت رویداد: پیامد هر نفر، آنچه رخ داد و آنچه می‌توانست رخ دهد، و اینکه بررسی لازم است یا نه.'),
    steps: [t('People affected: give each person an outcome (first aid … fatality) and the nature of the injury.', 'Personnes touchées : la conséquence de chacune et la nature de la lésion.', 'افراد آسیب‌دیده: برای هر نفر پیامد (کمک اولیه تا فوت) و نوع آسیب را ثبت کنید.'), t('Classification: confirm actual and potential severity in the four dimensions.', 'Classement : confirmez la gravité réelle et potentielle dans les quatre dimensions.', 'طبقه‌بندی: شدت واقعی و بالقوه را در چهار بُعد تأیید کنید.'), t('Press “Assessment done” on the next-action card.', 'Cliquez « Évaluation faite » dans la carte de la prochaine action.', 'روی کارت «اقدام لازم بعدی»، «ارزیابی انجام شد» را بزنید.')],
    fields: [], closeHint: t('Closes with the step “Assessment done”.', 'Se clôt avec l’étape « Évaluation faite ».', 'با مرحله‌ی «ارزیابی انجام شد» بسته می‌شود.'),
  },
  contain: {
    node: 'contain', closedBy: 'form', links: ['details'], reference: 'ISO 45001 §10.2 a)',
    purpose: t('Confirm on site that the immediate controls are in place and hold, so that no one else is hurt, and decide whether work may resume.', 'Confirmer sur le terrain que les mesures conservatoires sont en place et tiennent, pour que personne d’autre ne soit blessé, et décider de la reprise.', 'در محل تأیید کنید کنترل‌های فوری برقرارند و پایدارند تا کس دیگری آسیب نبیند، و درباره‌ی ازسرگیری کار تصمیم بگیرید.'),
    steps: [t('Go to the place with the supervisor of the area.', 'Rendez-vous sur place avec le responsable de la zone.', 'همراه سرپرست محدوده به محل بروید.'), t('Check each control taken after the event (tick them below).', 'Vérifiez chaque mesure prise (cochez-les ci-dessous).', 'هر کنترلی را که پس از رویداد برقرار شد بررسی و پایین علامت بزنید.'), t('Make sure the evidence is preserved for the investigation.', 'Assurez-vous que les preuves sont préservées pour l’analyse.', 'مطمئن شوید شواهد برای بررسی حفظ شده‌اند.'), t('Decide whether work stays stopped, resumes with conditions or resumes.', 'Décidez : arrêt maintenu, reprise sous conditions, ou reprise.', 'تصمیم بگیرید کار متوقف بماند، با شرط ادامه یابد یا عادی ادامه یابد.')],
    fields: [
      { id: 'controls', kind: 'multi', required: true, label: t('Controls in place', 'Mesures en place', 'کنترل‌های برقرار'), options: [
        o('area-barricaded', 'Area barricaded, access restricted', 'Zone balisée, accès restreint', 'محدوده محصور و ورود محدود شد'), o('work-stopped', 'Work stopped', 'Travaux arrêtés', 'کار متوقف شد'),
        o('isolated', 'Equipment isolated and locked out (LOTO)', 'Équipement consigné (LOTO)', 'تجهیز ایزوله و قفل‌وبرچسب شد (LOTO)'), o('made-safe', 'Energy released, equipment made safe', 'Énergies dissipées, équipement mis en sécurité', 'انرژی تخلیه و تجهیز ایمن شد'),
        o('spill-contained', 'Release or spill contained', 'Fuite ou déversement contenu', 'نشت یا ریزش مهار شد'), o('similar-checked', 'Similar equipment or tasks checked', 'Équipements ou tâches similaires vérifiés', 'تجهیزات یا کارهای مشابه بررسی شدند'),
        o('injured-cared', 'Injured person cared for', 'Victime prise en charge', 'از فرد آسیب‌دیده مراقبت شد'), o('other', 'Other', 'Autre', 'دیگر')] },
      { id: 'detail', kind: 'long', required: true, label: t('What was done, by whom and when', 'Ce qui a été fait, par qui et quand', 'چه کاری، توسط چه کسی و کی انجام شد') },
      { id: 'evidence', kind: 'choice', required: true, label: t('Evidence for the investigation', 'Preuves pour l’analyse', 'شواهد برای بررسی'), options: [o('preserved', 'Scene and equipment preserved', 'Lieux et équipement préservés', 'صحنه و تجهیز حفظ شد'), o('photos', 'Photos and measurements only', 'Photos et relevés seulement', 'فقط عکس و اندازه‌گیری'), o('not-possible', 'Not possible (say why above)', 'Impossible (expliquez ci-dessus)', 'ممکن نبود (دلیل را بالا بنویسید)'), o('not-applicable', 'Not applicable', 'Sans objet', 'موضوعیت ندارد')] },
      { id: 'resumption', kind: 'choice', required: true, label: t('Work', 'Travaux', 'وضعیت کار'), options: [o('stopped', 'Stays stopped', 'Restent arrêtés', 'متوقف می‌ماند'), o('conditions', 'Resumes with conditions', 'Reprennent sous conditions', 'با شرط ادامه می‌یابد'), o('resumed', 'Resumes normally', 'Reprennent normalement', 'عادی ادامه می‌یابد')] },
      { id: 'conditions', kind: 'long', requiredWhen: { field: 'resumption', in: ['conditions'] }, label: t('Conditions of the resumption', 'Conditions de la reprise', 'شرط‌های ادامه‌ی کار') },
      { id: 'verifiedAt', kind: 'datetime', required: true, label: t('Checked on site at', 'Vérifié sur place le', 'زمان بازدید در محل') },
      { id: 'onSite', kind: 'check', mustTick: true, label: t('I checked these controls on site myself', 'J’ai vérifié ces mesures moi-même sur place', 'این کنترل‌ها را خودم در محل بررسی کردم') },
    ],
  },
  prelim: {
    node: 'prelim', closedBy: 'form', links: ['scope', 'causes'], reference: 'ISO 45001 §10.2 b)',
    purpose: t('Establish the facts within the target: what happened, in what order, and the immediate causes. Root causes come later, in the analysis.', 'Établir les faits dans le délai : ce qui s’est passé, dans quel ordre, et les causes immédiates. Les causes racines viennent ensuite.', 'واقعیت‌ها را در مهلت روشن کنید: چه شد، به چه ترتیبی، و علت‌های مستقیم. علت‌های ریشه‌ای بعداً در تحلیل می‌آیند.'),
    steps: [t('Talk to the injured person, when possible, and to each witness separately.', 'Entendez la victime si possible et chaque témoin séparément.', 'در صورت امکان با فرد آسیب‌دیده و با هر شاهد جداگانه صحبت کنید.'), t('Look at the place, the equipment and the documents: work permit, risk assessment (JSA), training.', 'Examinez le lieu, l’équipement et les documents : permis de travail, analyse de risques, formation.', 'محل، تجهیز و مدارک را ببینید: مجوز کار، ارزیابی ریسک (JSA)، آموزش.'), t('Write the sequence of events, in order.', 'Rédigez la chronologie des faits.', 'ترتیب رخدادها را به‌ترتیب بنویسید.'), t('Tick the immediate causes and propose the level of the investigation.', 'Cochez les causes immédiates et proposez le niveau d’analyse.', 'علت‌های مستقیم را علامت بزنید و سطح بررسی را پیشنهاد دهید.')],
    fields: [
      { id: 'sequence', kind: 'long', required: true, label: t('Sequence of events', 'Chronologie des faits', 'ترتیب رخدادها') },
      { id: 'sources', kind: 'multi', required: true, label: t('Sources of the facts', 'Sources des faits', 'منبع واقعیت‌ها'), options: [
        o('site-visit', 'Site visit', 'Visite du lieu', 'بازدید محل'), o('injured', 'Injured person', 'Victime', 'فرد آسیب‌دیده'), o('witnesses', 'Witnesses', 'Témoins', 'شاهدان'), o('photos', 'Photos', 'Photos', 'عکس'),
        o('permit', 'Work permit', 'Permis de travail', 'مجوز کار'), o('jsa', 'Risk assessment (JSA)', 'Analyse de risques (JSA)', 'ارزیابی ریسک (JSA)'), o('training', 'Training records', 'Dossiers de formation', 'سوابق آموزش'),
        o('maintenance', 'Maintenance records', 'Dossiers de maintenance', 'سوابق نگهداری'), o('cctv', 'Video', 'Vidéo', 'فیلم'), o('other', 'Other', 'Autre', 'دیگر')] },
      { id: 'witnesses', kind: 'long', label: t('Witnesses (name or role)', 'Témoins (nom ou fonction)', 'شاهدان (نام یا سمت)') },
      { id: 'conditions', kind: 'multi', label: t('Immediate causes — conditions', 'Causes immédiates — conditions', 'علت‌های مستقیم — شرایط'), options: [
        o('guarding', 'Missing or inadequate guarding', 'Protection absente ou inadaptée', 'حفاظ نبود یا ناکافی بود'), o('equipment', 'Defective equipment or tool', 'Équipement ou outil défectueux', 'تجهیز یا ابزار معیوب'), o('housekeeping', 'Poor housekeeping', 'Mauvais rangement', 'نظم و نظافت ضعیف'),
        o('access', 'Unsafe access or work at height', 'Accès dangereux ou travail en hauteur', 'دسترسی ناایمن یا کار در ارتفاع'), o('environment', 'Lighting, weather, noise', 'Éclairage, météo, bruit', 'نور، هوا، صدا'), o('energy', 'Energy not isolated', 'Énergie non consignée', 'انرژی ایزوله نشده'), o('other', 'Other', 'Autre', 'دیگر')] },
      { id: 'acts', kind: 'multi', label: t('Immediate causes — acts', 'Causes immédiates — actes', 'علت‌های مستقیم — اعمال'), options: [
        o('procedure', 'Procedure not followed', 'Mode opératoire non suivi', 'دستورالعمل رعایت نشد'), o('ppe', 'PPE not worn or wrong', 'EPI absent ou inadapté', 'تجهیز حفاظت فردی نبود یا نامناسب بود'), o('line-of-fire', 'In the line of fire', 'Dans la ligne de tir', 'قرار گرفتن در مسیر خطر'),
        o('tool', 'Wrong tool or method', 'Mauvais outil ou méthode', 'ابزار یا روش نادرست'), o('rushing', 'Rushing', 'Précipitation', 'عجله'), o('bypass', 'Safety device bypassed', 'Sécurité neutralisée', 'دور زدن وسیله‌ی ایمنی'), o('other', 'Other', 'Autre', 'دیگر')] },
      { id: 'permit', kind: 'choice', required: true, label: t('Was a work permit in place?', 'Un permis de travail était-il en place ?', 'مجوز کار وجود داشت؟'), options: YES_NO_NA },
      { id: 'jsa', kind: 'choice', required: true, label: t('Did the risk assessment cover this task?', 'L’analyse de risques couvrait-elle la tâche ?', 'ارزیابی ریسک این کار را پوشش می‌داد؟'), options: [o('covered', 'Yes, covered', 'Oui', 'بله، پوشش می‌داد'), o('partial', 'Partly', 'En partie', 'تا حدی'), o('not-covered', 'No', 'Non', 'خیر'), o('none', 'There was none', 'Aucune n’existait', 'ارزیابی‌ای نبود')] },
      { id: 'level', kind: 'choice', required: true, label: t('Proposed level of the investigation', 'Niveau d’analyse proposé', 'سطح پیشنهادی بررسی'), options: [o('basic', 'Basic (supervisor)', 'Simple (encadrement)', 'ساده (سرپرست)'), o('detailed', 'Detailed (safety officer)', 'Approfondie (sécurité)', 'مفصل (کارشناس ایمنی)'), o('formal', 'Formal (independent team)', 'Formelle (équipe indépendante)', 'رسمی (تیم مستقل)')] },
    ],
    atLeastOne: [{ fields: ['conditions', 'acts'], label: t('At least one immediate cause (a condition or an act)', 'Au moins une cause immédiate (condition ou acte)', 'دست‌کم یک علت مستقیم (شرایط یا عمل)') }],
  },
  regulatory: {
    node: 'regulatory', closedBy: 'data', links: ['regulatory'],
    purpose: t('Decide whether the event must be reported to the authority, the client or the insurer, to whom and by when.', 'Décider si l’événement doit être déclaré à l’autorité, au client ou à l’assureur, à qui et quand.', 'تصمیم بگیرید رویداد باید به مرجع رسمی، کارفرما یا بیمه اعلام شود یا نه، به چه کسی و تا کی.'),
    steps: [t('Open Reporting: PAX lists the obligations of the country that may apply, with their legal source.', 'Ouvrez Déclarations : PAX liste les obligations du pays qui peuvent s’appliquer, avec leur source.', '«اعلان و گزارش» را باز کنید؛ PAX الزام‌های احتمالی کشور را با منبع قانونی‌شان نشان می‌دهد.'), t('For each, decide: applies or not, with the reason.', 'Pour chacune, décidez : s’applique ou non, avec le motif.', 'برای هر کدام تصمیم بگیرید اعمال می‌شود یا نه، با دلیل.'), t('Record “reportable: yes or no”, the authority and the deadline; then the date and reference once notified.', 'Indiquez « à déclarer : oui ou non », l’autorité et l’échéance ; puis la date et la référence une fois déclaré.', '«باید اعلام شود: بله یا خیر»، مرجع و مهلت را ثبت کنید؛ پس از اعلام، تاریخ و شماره را.')],
    fields: [], closeHint: t('Closes by itself once “reportable: yes or no” is recorded in Reporting.', 'Se clôt d’elle-même dès que « à déclarer : oui ou non » est enregistré.', 'وقتی در «اعلان و گزارش» گزینه‌ی «باید اعلام شود: بله یا خیر» ثبت شود، خودبه‌خود بسته می‌شود.'),
  },
  formal: {
    node: 'formal', closedBy: 'form', links: ['scope'],
    purpose: t('For a serious or high-potential event: write what the investigation must answer and appoint an independent team.', 'Pour un événement grave ou à haut potentiel : rédiger le mandat de l’analyse et nommer une équipe indépendante.', 'برای رویداد جدی یا با پتانسیل بالا: بنویسید بررسی باید به چه پرسش‌هایی پاسخ دهد و تیم مستقل تعیین کنید.'),
    steps: [t('Investigation › Overview: write the terms of reference.', 'Analyse › Vue d’ensemble : rédigez les termes de référence.', 'بررسی › نمای کلی: شرح وظایف را بنویسید.'), t('Investigation › Team: a leader independent of the area and at least one more member.', 'Analyse › Équipe : un pilote indépendant de la zone et au moins un autre membre.', 'بررسی › تیم: سرپرستی مستقل از محدوده و دست‌کم یک عضو دیگر.'), t('Confirm here.', 'Confirmez ici.', 'این‌جا تأیید کنید.')],
    fields: [
      { id: 'independent', kind: 'check', mustTick: true, label: t('The leader is independent of the area involved', 'Le pilote est indépendant de la zone concernée', 'سرپرست بررسی از محدوده‌ی درگیر مستقل است') },
      { id: 'agreed', kind: 'check', mustTick: true, label: t('The terms of reference were agreed with the management', 'Les termes de référence ont été validés par la direction', 'شرح وظایف با مدیریت هماهنگ شده است') },
      { id: 'specialists', kind: 'text', label: t('Specialists involved (optional)', 'Spécialistes associés (facultatif)', 'متخصصان همراه (اختیاری)') },
    ], closeHint: t('Also needs the terms of reference and a team of two or more in the investigation.', 'Exige aussi les termes de référence et une équipe d’au moins deux personnes.', 'شرح وظایف و تیم دست‌کم دونفره در بخش بررسی هم لازم است.'),
  },
  rca: {
    node: 'rca', closedBy: 'step', links: ['causes', 'report'],
    purpose: t('Find the root causes behind the immediate causes, and validate them.', 'Trouver les causes racines derrière les causes immédiates, et les valider.', 'علت‌های ریشه‌ای پشت علت‌های مستقیم را پیدا و تأیید کنید.'),
    steps: [t('Investigation › Causes: build the cause tree or the 5 whys.', 'Analyse › Causes : arbre des causes ou 5 pourquoi.', 'بررسی › علت‌ها: درخت علت یا ۵ چرا را بسازید.'), t('Mark the root causes and validate them; for a people cause, tick the factors behind it.', 'Marquez et validez les causes racines ; pour une cause humaine, cochez ses facteurs.', 'علت‌های ریشه‌ای را علامت بزنید و تأیید کنید؛ برای علت انسانی، عامل‌های پشت آن را.'), t('Press “Investigation complete” on the next-action card.', 'Cliquez « Analyse terminée ».', 'روی کارت «اقدام لازم بعدی»، «بررسی کامل شد» را بزنید.')],
    fields: [], closeHint: t('Closes with the step “Investigation complete”.', 'Se clôt avec l’étape « Analyse terminée ».', 'با مرحله‌ی «بررسی کامل شد» بسته می‌شود.'),
  },
  review: {
    node: 'review', closedBy: 'step', links: ['report'],
    purpose: t('A manager other than the investigation leader reviews the findings.', 'Un responsable autre que le pilote revoit les conclusions.', 'مدیری غیر از سرپرست بررسی یافته‌ها را بازبینی می‌کند.'),
    steps: [t('Read the report and the root causes.', 'Lisez le rapport et les causes racines.', 'گزارش و علت‌های ریشه‌ای را بخوانید.'), t('Approve, or return to the investigation with a reason.', 'Approuvez, ou renvoyez à l’analyse avec un motif.', 'تأیید کنید، یا با دلیل به بررسی برگردانید.')],
    fields: [], closeHint: t('Closes with “Approve” or “Return”.', 'Se clôt avec « Approuver » ou « Renvoyer ».', 'با «تأیید» یا «برگرداندن» بسته می‌شود.'),
  },
  capa: {
    node: 'capa', closedBy: 'form', links: ['actions'], reference: 'ISO 45001 §8.1.2, §10.2 c)',
    purpose: t('Approve the action plan: each root cause has an effective action, with an owner and a realistic date.', 'Approuver le plan d’actions : chaque cause racine a une action efficace, un responsable et une date réaliste.', 'برنامه‌ی اقدام را تأیید کنید: هر علت ریشه‌ای اقدامی مؤثر، مسئول و تاریخ واقع‌بینانه دارد.'),
    steps: [t('Open Actions and read each action.', 'Ouvrez Actions et lisez chaque action.', '«اقدام‌ها» را باز کنید و هر اقدام را بخوانید.'), t('Prefer elimination, substitution and engineering to procedures, training and PPE.', 'Préférez suppression, substitution et ingénierie aux consignes, formations et EPI.', 'حذف، جایگزینی و کنترل مهندسی را بر دستورالعمل، آموزش و تجهیز حفاظت فردی ترجیح دهید.'), t('Check the owners agreed and the dates are realistic, then approve here.', 'Vérifiez l’accord des responsables et les dates, puis approuvez ici.', 'موافقت مسئولان و واقع‌بینانه بودن تاریخ‌ها را بررسی کنید و این‌جا تأیید کنید.')],
    fields: [
      { id: 'coverage', kind: 'check', mustTick: true, label: t('Each validated root cause has at least one action', 'Chaque cause racine validée a au moins une action', 'هر علت ریشه‌ای تأییدشده دست‌کم یک اقدام دارد') },
      { id: 'hierarchy', kind: 'check', mustTick: true, label: t('The hierarchy of controls was considered', 'La hiérarchie des mesures de prévention a été prise en compte', 'سلسله‌مراتب کنترل در نظر گرفته شد') },
      { id: 'owners', kind: 'check', mustTick: true, label: t('Owners agreed and dates are realistic', 'Les responsables ont accepté et les dates sont réalistes', 'مسئولان موافق‌اند و تاریخ‌ها واقع‌بینانه‌اند') },
      { id: 'resources', kind: 'choice', required: true, label: t('Resources', 'Moyens', 'منابع'), options: [o('available', 'Available', 'Disponibles', 'فراهم است'), o('requested', 'Requested', 'Demandés', 'درخواست شده'), o('not-needed', 'None needed', 'Aucun besoin', 'لازم نیست')] },
      { id: 'comment', kind: 'long', label: t('Comment', 'Commentaire', 'توضیح'), help: t('Required when the case has no action: say why none is needed.', 'Requis si le dossier n’a aucune action : dites pourquoi aucune n’est nécessaire.', 'اگر پرونده هیچ اقدامی ندارد لازم است: بنویسید چرا اقدامی لازم نیست.') },
    ], closeHint: t('Needs at least one action on the case, or a written reason why none is needed.', 'Exige au moins une action, ou le motif écrit de leur absence.', 'دست‌کم یک اقدام روی پرونده لازم است، یا دلیل نوشته‌شده برای نبود آن.'),
  },
  effect: {
    node: 'effect', closedBy: 'form', links: ['actions'], reference: 'ISO 45001 §10.2 d)',
    purpose: t('Some time after the actions, check that they work and that the risk did not come back.', 'Quelque temps après les actions, vérifier qu’elles fonctionnent et que le risque n’est pas revenu.', 'مدتی پس از اقدام‌ها بررسی کنید مؤثرند و ریسک برنگشته است.'),
    steps: [t('Check on site and in the records, against each action’s effectiveness criteria.', 'Vérifiez sur place et dans les enregistrements, selon les critères d’efficacité.', 'در محل و در سوابق، با معیار اثربخشی هر اقدام بسنجید.'), t('Record the result and the evidence.', 'Enregistrez le résultat et les preuves.', 'نتیجه و شواهد را ثبت کنید.'), t('If they do not work, add or reopen actions instead of closing.', 'Si elles ne fonctionnent pas, ajoutez ou rouvrez des actions au lieu de clôturer.', 'اگر مؤثر نیستند، به‌جای بستن، اقدام تازه بگذارید یا اقدام را دوباره باز کنید.')],
    fields: [
      { id: 'methods', kind: 'multi', required: true, label: t('How it was checked', 'Méthode de vérification', 'روش بررسی'), options: [o('inspection', 'Site inspection', 'Inspection du lieu', 'بازرسی محل'), o('observation', 'Observation of the task', 'Observation de la tâche', 'مشاهده‌ی کار'), o('records', 'Records', 'Enregistrements', 'سوابق'), o('interviews', 'Interviews', 'Entretiens', 'گفت‌وگو'), o('measurement', 'Measurement', 'Mesure', 'اندازه‌گیری'), o('audit', 'Audit', 'Audit', 'ممیزی')] },
      { id: 'result', kind: 'choice', required: true, label: t('Result', 'Résultat', 'نتیجه'), options: [o('effective', 'Effective', 'Efficace', 'مؤثر'), o('partially-effective', 'Partly effective', 'Partiellement efficace', 'تا حدی مؤثر'), o('ineffective', 'Not effective', 'Inefficace', 'مؤثر نیست')],
        blocking: { values: ['ineffective'], why: t('Not effective: add or reopen actions first; this stage closes once the controls work.', 'Inefficace : ajoutez ou rouvrez d’abord des actions ; l’étape se clôt quand les mesures fonctionnent.', 'مؤثر نیست: اول اقدام تازه بگذارید یا اقدام را باز کنید؛ این مرحله وقتی بسته می‌شود که کنترل‌ها کار کنند.') } },
      { id: 'evidence', kind: 'long', required: true, label: t('Evidence', 'Preuves', 'شواهد') },
      { id: 'recurrence', kind: 'choice', required: true, label: t('Similar event since the actions?', 'Événement similaire depuis ?', 'از زمان اقدام‌ها رویداد مشابهی رخ داده؟'), options: [o('none', 'None', 'Aucun', 'خیر'), o('similar', 'Yes, a similar event', 'Oui, un événement similaire', 'بله، رویداد مشابه')] },
    ],
  },
  closure: {
    node: 'closure', closedBy: 'step', links: [],
    purpose: t('Close the case once everything required is done.', 'Clôturer le dossier quand tout ce qui est requis est fait.', 'وقتی همه‌ی کارهای لازم انجام شد، پرونده را ببندید.'),
    steps: [t('Check the next-action card: nothing is left.', 'Vérifiez la carte de la prochaine action : plus rien ne manque.', 'کارت «اقدام لازم بعدی» را ببینید؛ چیزی نمانده باشد.'), t('Press “Close the case”.', 'Cliquez « Clôturer le dossier ».', '«بستن پرونده» را بزنید.')],
    fields: [], closeHint: t('Closes with the step “Close the case”.', 'Se clôt avec l’étape « Clôturer ».', 'با مرحله‌ی «بستن پرونده» بسته می‌شود.'),
  },
};

const TEXT_MAX = 4000;
const isEmpty = (v: SheetValue | undefined) => v === null || v === undefined || v === false || (typeof v === 'string' && !v.trim()) || (Array.isArray(v) && v.length === 0);
/* what is wrong with a sheet: its types and options always; when complete, also what is required to close the stage */
export function checkSheet(sheet: StageSheet, data: SheetData, complete: boolean): SheetIssue[] {
  const out: SheetIssue[] = [];
  const known = new Set(sheet.fields.map((f) => f.id));
  for (const k of Object.keys(data)) if (!known.has(k)) out.push({ path: k, code: 'type' });
  for (const f of sheet.fields) {
    const v = data[f.id];
    const allowed = new Set((f.options ?? []).map((x) => x.value));
    if (v !== undefined && v !== null) {
      if (f.kind === 'check' && typeof v !== 'boolean') out.push({ path: f.id, code: 'type' });
      if (f.kind === 'multi' && (!Array.isArray(v) || v.some((x) => !allowed.has(x)) || new Set(v).size !== v.length)) out.push({ path: f.id, code: Array.isArray(v) ? 'option' : 'type' });
      if (f.kind === 'choice' && (typeof v !== 'string' || (v !== '' && !allowed.has(v)))) out.push({ path: f.id, code: typeof v === 'string' ? 'option' : 'type' });
      if ((f.kind === 'text' || f.kind === 'long') && (typeof v !== 'string' || v.length > TEXT_MAX)) out.push({ path: f.id, code: typeof v === 'string' ? 'length' : 'type' });
      if (f.kind === 'datetime' && (typeof v !== 'string' || (v !== '' && Number.isNaN(Date.parse(v))))) out.push({ path: f.id, code: 'type' });
    }
    if (!complete) continue;
    const when = f.requiredWhen ? (() => { const w = data[f.requiredWhen!.field]; return typeof w === 'string' && f.requiredWhen!.in.includes(w); })() : false;
    if ((f.required || when) && isEmpty(v)) out.push({ path: f.id, code: 'required' });
    if (f.mustTick && v !== true) out.push({ path: f.id, code: 'tick' });
    if (f.blocking && typeof v === 'string' && f.blocking.values.includes(v)) out.push({ path: f.id, code: 'blocking' });
  }
  if (complete) (sheet.atLeastOne ?? []).forEach((g, i) => { if (g.fields.every((k) => isEmpty(data[k]))) out.push({ path: `atLeastOne.${i}`, code: 'one-of' }); });
  return out;
}
/* how far a sheet is: the required points given, out of all of them */
export function sheetProgress(sheet: StageSheet, data: SheetData): { done: number; total: number } {
  const issues = new Set(checkSheet(sheet, data, true).map((i) => i.path));
  const points = [...sheet.fields.filter((f) => f.required || f.mustTick || f.requiredWhen).map((f) => f.id), ...(sheet.atLeastOne ?? []).map((_, i) => `atLeastOne.${i}`)];
  const live = points.filter((p) => { const f = sheet.fields.find((x) => x.id === p); if (!f?.requiredWhen) return true; const w = data[f.requiredWhen.field]; return typeof w === 'string' && f.requiredWhen.in.includes(w); });
  return { done: live.filter((p) => !issues.has(p)).length, total: live.length };
}
