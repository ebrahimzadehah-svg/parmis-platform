/* The register of reporting obligations (ADR-047 phase 5; docs/architecture/REGULATORY_OBLIGATION_MATRIX.md). Each rule
   names its jurisdiction, authority, legal reference and the official page read, the date it was read and the state
   of its review; the trigger and the calculation follow the text (not the incident's occurrence by default). PAX only
   suggests whether a rule applies: a person decides, and nothing is ever sent to an authority by the software. A rule
   whose review is pending says so wherever it is shown. Companies add their own rules (contracts, insurers) later. */
import type { DeadlineTrigger, DurationUnit } from './calendar';
import type { Text } from './procedure';

export interface RuleFacts {
  country: string | null;
  /* the outcomes of the people affected, employees and contractors apart from third parties */
  workforce: { fatality: boolean; hospitalized: boolean; amputation: boolean; eyeLoss: boolean; lostTime: boolean; injury: boolean };
  /* an employee of the company itself (the French declaration is the employer's) */
  ownEmployeeInjured: boolean;
}
export type Applicability = 'yes' | 'possible' | 'no';
export interface ReportingRule {
  id: string; jurisdiction: string; authority: Text; title: Text; reference: string; url: string; readOn: string;
  review: 'official-source-read' | 'specialist-reviewed';
  trigger: DeadlineTrigger; amount: number; unit: DurationUnit;
  /* "48 hours not counting Sundays and public holidays": a week of Monday to Saturday, the company's holidays off */
  calendar: 'calendar-time' | 'except-sundays-and-holidays';
  how: Text; note: Text;
  applies: (f: RuleFacts) => Applicability;
}
const t = (en: string, fr: string, fa: string): Text => ({ en, fr, fa });

export const REPORTING_RULES: readonly ReportingRule[] = [
  {
    id: 'us-osha-1904.39-fatality', jurisdiction: 'US', authority: t('OSHA', 'OSHA', 'OSHA'), title: t('Report a work-related fatality', 'Déclarer un décès lié au travail', 'گزارش فوت ناشی از کار'),
    reference: '29 CFR 1904.39(a)(1), (b)(6)-(b)(8)', url: 'https://www.osha.gov/laws-regs/regulations/standardnumber/1904/1904.39', readOn: '2026-11-28', review: 'official-source-read',
    trigger: 'employer-awareness', amount: 8, unit: 'calendar-hours', calendar: 'calendar-time',
    how: t('By phone or in person to the OSHA Area Office, 1-800-321-OSHA, or online', 'Par téléphone ou sur place au bureau OSHA, au 1-800-321-OSHA, ou en ligne', 'تلفنی یا حضوری به دفتر منطقه‌ای OSHA، شماره‌ی 1-800-321-OSHA یا برخط'),
    note: t('Only when the death occurs within 30 days of the incident; the clock starts when the employer learns of it', 'Seulement si le décès survient dans les 30 jours ; le délai court dès que l\'employeur l\'apprend', 'فقط اگر فوت تا ۳۰ روز پس از حادثه رخ دهد؛ از لحظه‌ی آگاهی کارفرما'),
    applies: (f) => (f.country !== 'US' ? 'no' : f.workforce.fatality ? 'yes' : 'no'),
  },
  {
    id: 'us-osha-1904.39-hospital', jurisdiction: 'US', authority: t('OSHA', 'OSHA', 'OSHA'), title: t('Report an in-patient hospitalization, an amputation or the loss of an eye', 'Déclarer une hospitalisation, une amputation ou la perte d\'un œil', 'گزارش بستری، قطع عضو یا از دست دادن چشم'),
    reference: '29 CFR 1904.39(a)(2), (b)(6)-(b)(10)', url: 'https://www.osha.gov/laws-regs/regulations/standardnumber/1904/1904.39', readOn: '2026-11-28', review: 'official-source-read',
    trigger: 'employer-awareness', amount: 24, unit: 'calendar-hours', calendar: 'calendar-time',
    how: t('By phone or in person to the OSHA Area Office, 1-800-321-OSHA, or online', 'Par téléphone ou sur place au bureau OSHA, au 1-800-321-OSHA, ou en ligne', 'تلفنی یا حضوری به دفتر منطقه‌ای OSHA، شماره‌ی 1-800-321-OSHA یا برخط'),
    note: t('Only when it occurs within 24 hours of the incident; observation or tests alone are not a hospitalization', 'Seulement si elle survient dans les 24 heures ; une simple observation n\'est pas une hospitalisation', 'فقط اگر تا ۲۴ ساعت پس از حادثه رخ دهد؛ تحت نظر بودن یا آزمایش بستری نیست'),
    applies: (f) => (f.country !== 'US' ? 'no' : f.workforce.amputation || f.workforce.eyeLoss || f.workforce.hospitalized ? 'yes' : f.workforce.lostTime ? 'possible' : 'no'),
  },
  {
    id: 'fr-css-r441-3', jurisdiction: 'FR', authority: t('Health insurance fund (CPAM)', 'Caisse primaire d\'assurance maladie (CPAM)', 'صندوق بیمه‌ی درمان (CPAM)'), title: t('Declare the work accident', 'Déclarer l\'accident du travail', 'اظهار حادثه‌ی کار'),
    reference: 'Code de la sécurité sociale, art. R441-3', url: 'https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000038423383', readOn: '2026-11-28', review: 'official-source-read',
    trigger: 'employer-awareness', amount: 48, unit: 'working-hours', calendar: 'except-sundays-and-holidays',
    how: t('Online on net-entreprises.fr, or by any means giving a certain date of receipt', 'En ligne sur net-entreprises.fr, ou par tout moyen conférant date certaine', 'برخط در net-entreprises.fr یا هر روشی که تاریخ دریافت را قطعی کند'),
    note: t('Reasoned reservations within ten clear days; a late declaration can be fined', 'Réserves motivées sous dix jours francs ; une déclaration tardive peut être sanctionnée', 'ایراد مستدل تا ده روز کامل؛ اظهار دیرهنگام جریمه دارد'),
    applies: (f) => (f.country !== 'FR' ? 'no' : f.ownEmployeeInjured ? 'yes' : f.workforce.injury ? 'possible' : 'no'),
  },
  {
    id: 'fr-ct-r4121-5', jurisdiction: 'FR', authority: t('Labour inspectorate', 'Inspection du travail', 'بازرسی کار'), title: t('Inform the labour inspectorate of a fatal accident', 'Informer l\'inspection du travail d\'un accident mortel', 'اطلاع حادثه‌ی مرگبار به بازرسی کار'),
    reference: 'Code du travail, art. R4121-5 (décret 2023-452)', url: 'https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000047665981/', readOn: '2026-11-28', review: 'official-source-read',
    trigger: 'employer-awareness', amount: 12, unit: 'calendar-hours', calendar: 'calendar-time',
    how: t('By any means giving a certain date to the sending (registered letter, for example)', 'Par tout moyen conférant date certaine (lettre recommandée par exemple)', 'با هر روشی که تاریخ ارسال را قطعی کند (مثلاً نامه‌ی سفارشی)'),
    note: t('Immediately and at the latest 12 hours after the death, or after the employer learns of it', 'Immédiatement et au plus tard 12 heures après le décès, ou après que l\'employeur en a connaissance', 'فوراً و حداکثر ۱۲ ساعت پس از فوت یا پس از آگاهی کارفرما'),
    applies: (f) => (f.country !== 'FR' ? 'no' : f.workforce.fatality ? 'yes' : 'no'),
  },
];
export const ruleById = (id: string) => REPORTING_RULES.find((r) => r.id === id);
/* the rules that may apply to an incident, the surest first */
export function suggestRules(f: RuleFacts): { rule: ReportingRule; applies: Applicability }[] {
  return REPORTING_RULES.map((rule) => ({ rule, applies: rule.applies(f) })).filter((x) => x.applies !== 'no').sort((a, b) => (a.applies === 'yes' ? 0 : 1) - (b.applies === 'yes' ? 0 : 1));
}
