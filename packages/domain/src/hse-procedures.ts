/* The starter procedures of an incident (ADR-047; docs/architecture/INCIDENT_MANAGEMENT_LIFECYCLE.md). PAX templates,
   not any company's procedure. Durations are internal targets a company changes, never statutory deadlines: those
   come from the regulatory obligations of the incident, each with its own trigger. Whatever the profile, a high-
   potential or category 1 event activates the formal investigation and the management review (hse.hipo-escalation),
   and the run's data decides the optional stages, so one graph serves a minor cut and a refinery release. */
import type { LadderStep, ProcedureGraph, ProcNode, ProcEdge, Text } from './procedure';

export type ProfileKey = 'essentials' | 'professional' | 'enterprise';
const t = (en: string, fr: string, fa: string): Text => ({ en, fr, fa });

/* the ladder of the amendment's example for a 24-hour target: reminders at half and three quarters, a warning near the
   end, the breach at the deadline, escalation to the site's management after 6 hours and to the company after 24 */
const LADDER: LadderStep[] = [
  { at: { fraction: 0.5 }, kind: 'reminder', to: ['responsible'] },
  { at: { fraction: 0.75 }, kind: 'reminder', to: ['responsible'] },
  { at: { fraction: 0.92 }, kind: 'warning', to: ['responsible'] },
  { at: { afterDueMinutes: 0 }, kind: 'breach', to: ['responsible', 'role:hse-officer'] },
  { at: { afterDueMinutes: 6 * 60 }, kind: 'escalation', to: ['role:site-manager'] },
  { at: { afterDueMinutes: 24 * 60 }, kind: 'escalation', to: ['role:executive'] },
];
const SHORT: LadderStep[] = [{ at: { fraction: 0.75 }, kind: 'reminder', to: ['responsible'] }, { at: { afterDueMinutes: 0 }, kind: 'breach', to: ['responsible', 'role:hse-officer'] }, { at: { afterDueMinutes: 24 * 60 }, kind: 'escalation', to: ['role:site-manager'] }];

/* default targets in hours (calendar time from the occurrence unless said otherwise), by profile */
const TARGETS: Record<ProfileKey, { flash: number; assess: number; contain: number; prelim: number; formal: number; rca: number; capa: number; review: number; effect: number }> = {
  essentials: { flash: 24, assess: 48, contain: 24, prelim: 7 * 24, formal: 48, rca: 14 * 24, capa: 21 * 24, review: 30 * 24, effect: 90 * 24 },
  professional: { flash: 4, assess: 8, contain: 8, prelim: 48, formal: 48, rca: 10 * 24, capa: 14 * 24, review: 30 * 24, effect: 60 * 24 },
  enterprise: { flash: 1, assess: 4, contain: 8, prelim: 24, formal: 48, rca: 7 * 24, capa: 14 * 24, review: 30 * 24, effect: 60 * 24 },
};

/* an action plan and its effectiveness check when the incident is investigated or has actions; a first-aid case with
   nothing to correct closes after containment and the reporting assessment */
const WORTH_ACTIONS = { any: [{ field: 'investigationRequired', op: 'eq' as const, value: true }, { field: 'hasActions', op: 'eq' as const, value: true }] };

export function hseIncidentProcedure(profile: ProfileKey): ProcedureGraph {
  const d = TARGETS[profile];
  const hours = (h: number, ladder: LadderStep[] = SHORT, trigger: 'occurrence' | 'stage-start' = 'occurrence') => ({ amount: h, unit: 'calendar-hours' as const, trigger, kind: 'internal' as const, ladder });
  const nodes: ProcNode[] = [
    { id: 'start', kind: 'start', name: t('Incident reported', 'Incident signalé', 'گزارش حادثه') },
    { id: 'flash', kind: 'task', name: t('Flash report', 'Rapport flash', 'گزارش فوری'), responsible: ['field:reporter', 'role:hse-officer'], deadline: hours(d.flash), control: 'hse.immediate-notification' },
    { id: 'assess', kind: 'task', name: t('Initial assessment', 'Évaluation initiale', 'ارزیابی اولیه'), responsible: ['role:hse-officer'], deadline: hours(d.assess), required: { fields: ['classified'] } },
    { id: 'split', kind: 'parallel', name: t('In parallel', 'En parallèle', 'هم‌زمان') },
    { id: 'contain', kind: 'verification', name: t('Containment verified', 'Mesures conservatoires vérifiées', 'تأیید کنترل‌های فوری'), responsible: ['role:hse-officer', 'role:site-manager'], deadline: hours(d.contain) },
    { id: 'prelim', kind: 'investigation', name: t('Preliminary investigation', 'Analyse préliminaire', 'بررسی مقدماتی'), responsible: ['field:leader', 'role:hse-officer'], deadline: hours(d.prelim, LADDER), condition: { field: 'investigationRequired', op: 'eq', value: true } },
    { id: 'regulatory', kind: 'data', name: t('Reporting obligations assessed', 'Obligations de déclaration évaluées', 'ارزیابی الزام‌های اعلان'), responsible: ['role:hse-officer'], deadline: hours(24) },
    { id: 'join', kind: 'join', name: t('Together', 'Ensemble', 'هم‌گرایی') },
    { id: 'formal', kind: 'investigation', name: t('Formal investigation: mandate and team', 'Analyse formelle : mandat et équipe', 'بررسی رسمی: شرح وظایف و تیم'), responsible: ['field:leader', 'role:hse-officer'], deadline: hours(d.formal, SHORT), condition: { field: 'formal', op: 'eq', value: true }, control: 'hse.formal-investigation-team' },
    { id: 'rca', kind: 'investigation', name: t('Root cause analysis', 'Analyse des causes racines', 'تحلیل علت ریشه‌ای'), responsible: ['field:leader', 'role:hse-officer'], deadline: hours(d.rca, LADDER), condition: { field: 'investigationRequired', op: 'eq', value: true }, control: 'hse.root-cause-validated', maxRounds: 5 },
    { id: 'review', kind: 'approval', name: t('Management review', 'Revue de direction', 'بازبینی مدیریت'), responsible: ['role:hse-officer', 'role:executive'], deadline: hours(d.review), condition: { field: 'reviewRequired', op: 'eq', value: true }, control: 'hse.hipo-escalation' },
    { id: 'capa', kind: 'approval', name: t('Action plan approved', 'Plan d\'actions approuvé', 'تأیید برنامه‌ی اقدام'), responsible: ['role:hse-officer'], deadline: hours(d.capa), condition: WORTH_ACTIONS, control: 'hse.actions-verified-before-close' },
    { id: 'effect', kind: 'verification', name: t('Effectiveness verified', 'Efficacité vérifiée', 'تأیید اثربخشی'), responsible: ['role:hse-officer'], deadline: hours(d.effect), condition: WORTH_ACTIONS, control: 'hse.independent-verification' },
    { id: 'closure', kind: 'closure', name: t('Closure', 'Clôture', 'بستن پرونده'), responsible: ['role:hse-officer'], control: 'hse.investigation-before-close' },
    { id: 'end', kind: 'end', name: t('Closed', 'Clos', 'بسته') },
  ];
  const e = (from: string, to: string, extra: Partial<ProcEdge> = {}): ProcEdge => ({ from, to, ...extra });
  const edges: ProcEdge[] = [
    e('start', 'flash'), e('flash', 'assess'), e('assess', 'split'),
    e('split', 'contain'), e('split', 'prelim'), e('split', 'regulatory'),
    e('contain', 'join'), e('prelim', 'join'), e('regulatory', 'join'),
    e('join', 'formal'), e('formal', 'rca'), e('rca', 'review'), e('review', 'capa'),
    e('review', 'rca', { kind: 'return' }), e('capa', 'rca', { kind: 'return' }),
    e('capa', 'effect'), e('effect', 'closure'), e('effect', 'rca', { kind: 'return' }), e('closure', 'end'),
  ];
  return { nodes, edges };
}

/* the controls an incident procedure may never drop (mandatory in every profile) */
export const HSE_PROCEDURE_CONTROLS = ['hse.immediate-notification', 'hse.root-cause-validated', 'hse.hipo-escalation', 'hse.investigation-before-close', 'hse.actions-verified-before-close'] as const;

/* the data a run of the incident procedure is judged on (kept up to date by the case: a reclassification changes it) */
export interface IncidentRunFacts { investigationRequired: boolean; formal: boolean; reviewRequired: boolean; highPotential: boolean; category: number; processSafety: boolean; hasActions: boolean }
export const incidentRunContext = (f: IncidentRunFacts) => ({ ...f });
