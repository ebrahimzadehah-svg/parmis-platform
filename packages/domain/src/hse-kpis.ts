/* The register of safety indicators (ADR-047 phase 5; docs/architecture/HSE_KPI_DEFINITIONS.md). Each indicator has its
   formula, numerator, denominator, normalization base, scope, version and the state of its review, so two figures are
   compared only when they are defined the same way. Rates of several sites are computed from the summed counts and
   hours, never by averaging the sites' rates; a site without man-hours makes the consolidated rate incomplete, never
   lower. A low count of incidents is not read as good performance on its own (leading indicators sit next to it). */
import type { Text } from './procedure';

export type KpiKind = 'lagging' | 'leading' | 'process-safety' | 'process';
export interface KpiDefinition {
  id: string; kind: KpiKind; name: Text;
  numerator: Text; denominator: Text | null; base: 200_000 | 1_000_000 | 100 | null;
  /* who is counted */
  scope: Text;
  source: string; version: number; review: 'reviewed' | 'draft';
}
const t = (en: string, fr: string, fa: string): Text => ({ en, fr, fa });
const WORKFORCE = t('Employees and contractors; third parties apart', 'Salariés et sous-traitants ; tiers à part', 'کارکنان و پیمانکاران؛ شخص ثالث جدا');
const HOURS = t('Hours worked (approved daily reports, else entered by hand)', 'Heures travaillées (rapports journaliers approuvés, sinon saisies)', 'نفرساعت (گزارش روزانه‌ی تأییدشده، وگرنه ورود دستی)');

export const KPI_DEFINITIONS: readonly KpiDefinition[] = [
  { id: 'trir', kind: 'lagging', name: t('Total recordable incident rate (TRIR)', 'Taux d\'incidents enregistrables (TRIR)', 'نرخ موارد قابل ثبت (TRIR)'), numerator: t('Recordable cases (beyond first aid, one per person)', 'Cas enregistrables (au-delà des premiers soins, un par personne)', 'موارد قابل ثبت (فراتر از کمک اولیه، هر نفر یک مورد)'), denominator: HOURS, base: 200_000, scope: WORKFORCE, source: 'OSHA 29 CFR 1904.7; IOGP 2023su', version: 1, review: 'reviewed' },
  { id: 'ltifr', kind: 'lagging', name: t('Lost-time injury frequency rate (LTIFR)', 'Taux de fréquence des accidents avec arrêt (LTIFR)', 'نرخ تکرار حوادث منجر به غیبت (LTIFR)'), numerator: t('Lost-time cases (days away or death)', 'Cas avec arrêt (jours d\'absence ou décès)', 'موارد منجر به غیبت یا فوت'), denominator: HOURS, base: 1_000_000, scope: WORKFORCE, source: 'IOGP safety performance indicators', version: 1, review: 'reviewed' },
  { id: 'dart', kind: 'lagging', name: t('Days away, restricted or transferred rate (DART)', 'Taux DART', 'نرخ DART'), numerator: t('Cases with days away or restricted work', 'Cas avec arrêt ou poste aménagé', 'موارد با غیبت یا کار محدود'), denominator: HOURS, base: 200_000, scope: WORKFORCE, source: 'OSHA 29 CFR 1904.7', version: 1, review: 'reviewed' },
  { id: 'severity', kind: 'lagging', name: t('Severity rate (days away)', 'Taux de gravité (jours d\'absence)', 'نرخ شدت (روزهای غیبت)'), numerator: t('Calendar days away (capped at 180 per case)', 'Jours d\'absence calendaires (plafond 180 par cas)', 'روزهای تقویمی غیبت (سقف ۱۸۰ برای هر مورد)'), denominator: HOURS, base: 200_000, scope: WORKFORCE, source: 'OSHA 29 CFR 1904.7(b)(3)', version: 1, review: 'draft' },
  { id: 'pse1', kind: 'process-safety', name: t('Tier 1 process safety event rate', 'Taux d\'événements PSE Tier 1', 'نرخ رویداد ایمنی فرایند Tier 1'), numerator: t('Tier 1 events confirmed by a person', 'Événements Tier 1 confirmés par une personne', 'رویدادهای Tier 1 تأییدشده به دست انسان'), denominator: HOURS, base: 200_000, scope: t('Process safety events of the site', 'Événements de sécurité des procédés du site', 'رویدادهای ایمنی فرایند محل'), source: 'API RP 754; IOGP 456', version: 1, review: 'draft' },
  { id: 'pse2', kind: 'process-safety', name: t('Tier 2 process safety event rate', 'Taux d\'événements PSE Tier 2', 'نرخ رویداد ایمنی فرایند Tier 2'), numerator: t('Tier 2 events confirmed by a person', 'Événements Tier 2 confirmés par une personne', 'رویدادهای Tier 2 تأییدشده به دست انسان'), denominator: HOURS, base: 200_000, scope: t('Process safety events of the site', 'Événements de sécurité des procédés du site', 'رویدادهای ایمنی فرایند محل'), source: 'API RP 754; IOGP 456', version: 1, review: 'draft' },
  { id: 'hipo', kind: 'lagging', name: t('High-potential events', 'Événements à haut potentiel', 'رویدادهای با شدت بالقوه‌ی زیاد'), numerator: t('Events with a potential severity of 4 or more', 'Événements de gravité potentielle 4 ou plus', 'رویدادهای با شدت بالقوه‌ی ۴ یا بیشتر'), denominator: null, base: null, scope: t('Every event, harm or not', 'Tout événement, avec ou sans dommage', 'هر رویداد، با آسیب یا بی آسیب'), source: 'IOGP 2023su (HiPo)', version: 1, review: 'draft' },
  { id: 'close-rate', kind: 'leading', name: t('Unsafe observations closed', 'Observations dangereuses soldées', 'مشاهده‌های ناایمن بسته‌شده'), numerator: t('Unsafe observations closed', 'Observations dangereuses soldées', 'مشاهده‌های ناایمن بسته‌شده'), denominator: t('Unsafe observations recorded', 'Observations dangereuses enregistrées', 'مشاهده‌های ناایمن ثبت‌شده'), base: 100, scope: t('Observations of the period', 'Observations de la période', 'مشاهده‌های دوره'), source: 'PAX', version: 1, review: 'draft' },
  { id: 'on-time', kind: 'process', name: t('Procedure deadlines met on time', 'Échéances de procédure tenues', 'مهلت‌های رویه که به‌موقع انجام شد'), numerator: t('Deadlines met by their due date in force', 'Échéances tenues à la date en vigueur', 'مهلت‌هایی که تا مهلت معتبر انجام شد'), denominator: t('Deadlines due in the period (met or not)', 'Échéances échues sur la période', 'مهلت‌های سررسیده در دوره'), base: 100, scope: t('Internal and statutory deadlines of incident procedures', 'Échéances internes et légales des procédures d\'incident', 'مهلت‌های داخلی و قانونی رویه‌های حادثه'), source: 'PAX (ADR-047)', version: 1, review: 'draft' },
];
export const kpiById = (id: string) => KPI_DEFINITIONS.find((k) => k.id === id);

/* the counts a site contributes; hours null when the site has no man-hours for the period */
export interface SiteCounts { recordable: number; lti: number; dartCases: number; daysAway: number; pse1: number; pse2: number; hipo: number; hours: number | null }
export interface Consolidated { counts: Omit<SiteCounts, 'hours'> & { hours: number }; sitesWithoutHours: number; rates: Record<'trir' | 'ltifr' | 'dart' | 'severity' | 'pse1' | 'pse2', number | null>; complete: boolean }
const rateOf = (n: number, hours: number, base: number) => (hours > 0 ? Math.round((n * base / hours) * 100) / 100 : null);
/* sums first, then rates; a site without hours keeps its counts but makes the rates incomplete */
export function consolidate(sites: readonly SiteCounts[]): Consolidated {
  const withHours = sites.filter((s) => s.hours !== null && s.hours > 0);
  const sum = (k: keyof Omit<SiteCounts, 'hours'>, from: readonly SiteCounts[]) => from.reduce((x, s) => x + s[k], 0);
  const hours = withHours.reduce((x, s) => x + (s.hours ?? 0), 0);
  const counts = { recordable: sum('recordable', sites), lti: sum('lti', sites), dartCases: sum('dartCases', sites), daysAway: sum('daysAway', sites), pse1: sum('pse1', sites), pse2: sum('pse2', sites), hipo: sum('hipo', sites), hours };
  /* rates only over the sites that have hours (their counts with their hours) */
  const r = (k: keyof Omit<SiteCounts, 'hours'>, base: number) => rateOf(sum(k, withHours), hours, base);
  return { counts, sitesWithoutHours: sites.length - withHours.length, complete: withHours.length === sites.length,
    rates: { trir: r('recordable', 200_000), ltifr: r('lti', 1_000_000), dart: r('dartCases', 200_000), severity: r('daysAway', 200_000), pse1: r('pse1', 200_000), pse2: r('pse2', 200_000) } };
}
