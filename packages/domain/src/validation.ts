/* Specialist validation (ADR-047 phase 6; docs/architecture/SPECIALIST_VALIDATION_PLAN.md). What PAX ships as rules a
   company relies on (legal reporting rules, indicator definitions, the incident classification, the incident
   procedures, the acceptance scenarios) is reviewed by a named specialist before the company treats it as validated.
   A review records who the specialist is (name, qualification, organisation), which version they reviewed, their
   verdict and remarks, and its evidence; it is never edited (a later review supersedes it). It holds for the version
   reviewed only: when PAX changes the item, the review is "out of date" until the specialist reviews the new one.
   Neither PAX nor any automated process records a review. Pure rules, no I/O. */
import type { Text } from './procedure';
import { KPI_DEFINITIONS } from './hse-kpis';
import { REPORTING_RULES } from './regulatory-rules';

export const VALIDATION_GROUPS = ['regulatory', 'kpi', 'classification', 'procedure', 'scenario'] as const;
export type ValidationGroup = (typeof VALIDATION_GROUPS)[number];
/* the kind of specialist each group asks for (shown to the person recording the review) */
export const SPECIALIST_OF: Record<ValidationGroup, Text> = {
  regulatory: { en: 'A lawyer or a labour-law specialist of the country', fr: 'Un avocat ou un spécialiste du droit du travail du pays', fa: 'وکیل یا متخصص حقوق کار همان کشور' },
  kpi: { en: 'An HSE performance specialist (IOGP, OSHA recordkeeping)', fr: 'Un spécialiste de la performance HSE (IOGP, enregistrement OSHA)', fa: 'متخصص شاخص‌های عملکرد ایمنی (IOGP، ثبت OSHA)' },
  classification: { en: 'An HSE specialist familiar with OSHA 1904 and ISO 45001', fr: 'Un spécialiste HSE (OSHA 1904, ISO 45001)', fa: 'متخصص ایمنی آشنا با OSHA 1904 و ISO 45001' },
  procedure: { en: 'The company\'s HSE manager, with an ISO 45001 lead auditor', fr: 'Le responsable HSE de l\'entreprise, avec un auditeur ISO 45001', fa: 'مدیر ایمنی شرکت، همراه ممیز ارشد ISO 45001' },
  scenario: { en: 'The company\'s HSE manager (acceptance on staging)', fr: 'Le responsable HSE de l\'entreprise (recette sur staging)', fa: 'مدیر ایمنی شرکت (پذیرش روی سرور آزمایشی)' },
};
export interface ValidationItem { group: ValidationGroup; id: string; version: string; title: Text; reference: string; url: string | null; shipped: 'official-source-read' | 'reviewed' | 'draft' | 'tested' }
const t = (en: string, fr: string, fa: string): Text => ({ en, fr, fa });

/* the acceptance scenarios of HSE_VALIDATION_SCENARIOS.md: each is checked by an automatic test; the specialist runs it
   on staging and accepts it */
export const VALIDATION_SCENARIOS: readonly { id: string; title: Text }[] = [
  { id: 'A', title: t('Small low-risk company (Essentials)', 'Petite entreprise à faible risque (Essentials)', 'شرکت کوچک کم‌خطر (پایه)') },
  { id: 'B', title: t('EPC contractor: projects, contractors, man-hours', 'Entreprise EPC : projets, sous-traitants, heures', 'پیمانکار EPC: پروژه‌ها، پیمانکاران، نفرساعت') },
  { id: 'C', title: t('Multi-site group: central oversight, site limits', 'Groupe multi-sites : supervision centrale', 'گروه چندسایته: نظارت مرکزی با محدودیت سایت') },
  { id: 'D', title: t('High-potential near miss in a refinery', 'Presque-accident à haut potentiel en raffinerie', 'شبه‌حادثه‌ی پرخطر در پالایشگاه') },
  { id: 'E', title: t('Process safety event (API RP 754 tiers)', 'Événement de sécurité des procédés (API RP 754)', 'رویداد ایمنی فرایند (رده‌های API RP 754)') },
  { id: 'F', title: t('Occupational injury, medical data restricted', 'Accident du travail, données médicales restreintes', 'آسیب شغلی با اطلاعات پزشکی محدود') },
  { id: 'G', title: t('Reporting to the authorities, statutory deadline', 'Déclaration aux autorités, délai légal', 'گزارش به مراجع و مهلت قانونی') },
  { id: 'H', title: t('Action found not effective: reopened', 'Action jugée inefficace : rouverte', 'اقدام بی‌اثر: بازگشایی') },
  { id: 'I', title: t('Profile raised from Essentials to Enterprise', 'Passage du profil Essentials à Enterprise', 'ارتقای پروفایل از پایه به سازمانی') },
  { id: 'J', title: t('Indicator correctness (several injured, third parties)', 'Justesse des indicateurs (plusieurs blessés, tiers)', 'درستی شاخص‌ها (چند مصدوم، شخص ثالث)') },
  { id: 'K', title: t('Privacy of names and medical details', 'Confidentialité des noms et données médicales', 'حریم نام‌ها و اطلاعات پزشکی') },
  { id: 'L', title: t('Mandatory safety controls kept', 'Contrôles de sécurité obligatoires maintenus', 'کنترل‌های ایمنی اجباری حفظ می‌شوند') },
  { id: 'M', title: t('A hypothetical cause does not close an investigation', 'Une cause hypothétique ne clôt pas l\'enquête', 'علت فرضی بررسی را کامل نمی‌کند') },
  { id: 'N', title: t('Confidential interview', 'Entretien confidentiel', 'مصاحبه‌ی محرمانه') },
  { id: 'O', title: t('More time on a critical action', 'Délai supplémentaire sur une action critique', 'تمدید اقدام بحرانی') },
  { id: 'P', title: t('Evidence of implementation', 'Preuve de mise en œuvre', 'شواهد اجرا') },
  { id: 'Q', title: t('Safety alert read and acknowledged by its audience', 'Alerte sécurité lue et confirmée par ses destinataires', 'هشدار ایمنی خوانده و تأیید می‌شود') },
  { id: 'R', title: t('Late action: reminder, notice, escalation', 'Action en retard : rappel, avis, escalade', 'اقدام عقب‌افتاده: یادآوری، اعلان، ارجاع') },
  { id: 'S', title: t('Change of plant or process waits for its MOC record', 'Une modification attend sa fiche MOC', 'تغییر تجهیزات یا فرایند منتظر سابقه‌ی مدیریت تغییر می‌ماند') },
];

export const PROCEDURE_VERSION = '2026-11-28';
export const CLASSIFICATION_VERSION = '2026-11-26';
export const SCENARIO_VERSION = '2026-11-28';

export function validationCatalogue(): ValidationItem[] {
  return [
    ...REPORTING_RULES.map((r): ValidationItem => ({ group: 'regulatory', id: r.id, version: r.readOn, title: r.title, reference: r.reference, url: r.url, shipped: r.review === 'specialist-reviewed' ? 'reviewed' : 'official-source-read' })),
    ...KPI_DEFINITIONS.map((k): ValidationItem => ({ group: 'kpi', id: k.id, version: `v${k.version}`, title: k.name, reference: k.source, url: null, shipped: k.review === 'reviewed' ? 'reviewed' : 'draft' })),
    { group: 'classification', id: 'osha-1904.7', version: CLASSIFICATION_VERSION, title: t('Classification of injuries and illnesses (recordable, lost time, restricted, first aid)', 'Classement des lésions (enregistrable, avec arrêt, poste aménagé, premiers soins)', 'طبقه‌بندی آسیب‌ها (قابل ثبت، غیبت، کار محدود، کمک اولیه)'), reference: '29 CFR 1904.7; INCIDENT_CLASSIFICATION_MODEL', url: 'https://www.osha.gov/laws-regs/regulations/standardnumber/1904/1904.7', shipped: 'draft' },
    { group: 'classification', id: 'severity-matrix', version: CLASSIFICATION_VERSION, title: t('Actual and potential severity matrix (people, environment, assets, reputation)', 'Matrice de gravité réelle et potentielle', 'ماتریس شدت واقعی و بالقوه'), reference: 'IOGP 2023su; INCIDENT_CLASSIFICATION_MODEL', url: null, shipped: 'draft' },
    { group: 'classification', id: 'api-rp-754-tiers', version: CLASSIFICATION_VERSION, title: t('Process safety event tiers', 'Niveaux des événements de sécurité des procédés', 'رده‌های رویداد ایمنی فرایند'), reference: 'API RP 754 (3rd ed.); IOGP 456', url: null, shipped: 'draft' },
    ...(['essentials', 'professional', 'enterprise'] as const).map((p): ValidationItem => ({ group: 'procedure', id: `hse-quality.incident.${p}`, version: PROCEDURE_VERSION, title: t(`Incident procedure (${p})`, `Procédure incident (${p})`, `رویه‌ی حادثه (${p === 'essentials' ? 'پایه' : p === 'professional' ? 'حرفه‌ای' : 'سازمانی'})`), reference: 'ISO 45001 10.2; INCIDENT_MANAGEMENT_LIFECYCLE', url: null, shipped: 'draft' })),
    ...VALIDATION_SCENARIOS.map((s): ValidationItem => ({ group: 'scenario', id: s.id, version: SCENARIO_VERSION, title: s.title, reference: 'HSE_VALIDATION_SCENARIOS', url: null, shipped: 'tested' })),
  ];
}

export const VERDICTS = ['confirmed', 'confirmed-with-remarks', 'rejected'] as const;
export type Verdict = (typeof VERDICTS)[number];
export interface ReviewFacts { version: string; verdict: Verdict; reviewedOn: string }
export type ValidationStatus = 'not-reviewed' | 'validated' | 'validated-with-remarks' | 'rejected' | 'out-of-date';

/* the state of an item for the company: its latest review of the current version, else "out of date" when only older
   versions were reviewed */
export function validationStatus(item: Pick<ValidationItem, 'version'>, reviews: readonly ReviewFacts[]): ValidationStatus {
  const current = reviews.filter((r) => r.version === item.version).sort((a, b) => b.reviewedOn.localeCompare(a.reviewedOn))[0];
  if (current) return current.verdict === 'confirmed' ? 'validated' : current.verdict === 'confirmed-with-remarks' ? 'validated-with-remarks' : 'rejected';
  return reviews.length ? 'out-of-date' : 'not-reviewed';
}
export type ReviewIssue = 'reviewer' | 'qualification' | 'remarks' | 'future' | 'version' | 'confirmation';
/* a review names its specialist and their qualification, is of today or before, of the current version, gives its
   remarks when it has any, and the person recording it confirms it is the specialist's own conclusion */
export function checkReview(b: { reviewerName: string; qualification: string; verdict: Verdict; remarks: string | null; reviewedOn: string; version: string; confirmed: boolean }, item: Pick<ValidationItem, 'version'>, today: string): ReviewIssue | null {
  if (b.reviewerName.trim().length < 3) return 'reviewer';
  if (b.qualification.trim().length < 3) return 'qualification';
  if (b.version !== item.version) return 'version';
  if (b.reviewedOn > today) return 'future';
  if (b.verdict !== 'confirmed' && (b.remarks ?? '').trim().length < 10) return 'remarks';
  return b.confirmed ? null : 'confirmation';
}
export function validationSummary(items: readonly { group: ValidationGroup; status: ValidationStatus }[]) {
  const by = Object.fromEntries(VALIDATION_GROUPS.map((g) => [g, { total: 0, validated: 0, remarks: 0, rejected: 0, outOfDate: 0 }])) as Record<ValidationGroup, { total: number; validated: number; remarks: number; rejected: number; outOfDate: number }>;
  for (const i of items) {
    const b = by[i.group]; b.total++;
    if (i.status === 'validated') b.validated++; else if (i.status === 'validated-with-remarks') b.remarks++; else if (i.status === 'rejected') b.rejected++; else if (i.status === 'out-of-date') b.outOfDate++;
  }
  return by;
}
