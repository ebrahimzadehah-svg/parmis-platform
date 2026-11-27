/* Health and safety rules (docs/modules/hse-quality.md 3-4; LEGACY_HSE_QUALITY_INVENTORY). One engine for the server and
   the browser: what is recordable and what is a lost-time case (OSHA 29 CFR 1904.7), the checks of an incident, the
   man-hours of each day (approved daily reports, a manual figure replacing them for its days), and the safety
   statistics of a period with the legacy errors H-D1 to H-D6 corrected. */

import { casesOf, worstPerson, type AffectedPerson, type PersonCases } from './hse-case';

export const INCIDENT_KINDS = ['injury', 'near-miss', 'environment', 'property'] as const;
export type IncidentKind = (typeof INCIDENT_KINDS)[number];
export const INJURY_CLASSES = ['first-aid', 'medical', 'restricted', 'lost-time', 'fatality'] as const;
export type InjuryClass = (typeof INJURY_CLASSES)[number];
export const POTENTIALS = ['low', 'medium', 'high', 'critical'] as const;
export type Potential = (typeof POTENTIALS)[number];
export const ROOT_CAUSES = ['people', 'procedure', 'equipment', 'environment', 'management', 'design'] as const;
export const OBS_KINDS = ['unsafe-act', 'unsafe-condition', 'positive', 'environment'] as const;
export type ObservationKind = (typeof OBS_KINDS)[number];
export const OBS_CATEGORIES = ['ppe', 'housekeeping', 'height', 'lifting', 'electrical', 'excavation', 'fire', 'tools', 'traffic', 'scaffolding', 'chemicals', 'other'] as const;
export const RISKS = ['low', 'medium', 'high'] as const;
/* OSHA stops counting days away or restricted at 180 */
export const DAYS_CAP = 180;

/* recordable: beyond first aid (medical treatment, restricted work, days away, death); a lost-time case: days away or death */
export const isRecordable = (c: InjuryClass | null | undefined) => c === 'medical' || c === 'restricted' || c === 'lost-time' || c === 'fatality';
export const isLti = (c: InjuryClass | null | undefined) => c === 'lost-time' || c === 'fatality';
export const isDart = (c: InjuryClass | null | undefined) => c === 'restricted' || c === 'lost-time';

/* The category of an incident by what actually happened (the owner's request, 1405/09/06; close to the categories large
   manufacturers use): 1 death, amputation or a permanent disability; 2 lost time (a day away or more); 3 restricted work
   or medical treatment; 4 first aid; 5 damage to assets or the environment only, nobody hurt; 6 a near miss. The
   potential (what could have happened) stays apart. */
export const INCIDENT_CATEGORIES = [1, 2, 3, 4, 5, 6] as const;
export type IncidentCategory = (typeof INCIDENT_CATEGORIES)[number];
export function incidentCategory(i: { kind: IncidentKind; injuryClass?: InjuryClass | null; permanent?: boolean | null }): IncidentCategory {
  if (i.kind === 'near-miss') return 6;
  if (i.kind !== 'injury') return 5;
  if (i.injuryClass === 'fatality' || i.permanent) return 1;
  if (i.injuryClass === 'lost-time') return 2;
  if (i.injuryClass === 'restricted' || i.injuryClass === 'medical') return 3;
  return 4;
}
/* a near miss that could have killed or maimed is investigated like an injury */
export const needsInvestigation = (i: { kind: IncidentKind; potential: Potential; injuryClass?: InjuryClass | null; permanent?: boolean | null }) =>
  (i.kind === 'injury' && (i.injuryClass !== 'first-aid' || !!i.permanent)) || i.potential === 'high' || i.potential === 'critical';

export interface IncidentInput {
  kind: IncidentKind; occurredOn: string; potential: Potential; title: string; description?: string | null;
  injuryClass?: InjuryClass | null; daysAway?: number | null; daysRestricted?: number | null; person?: string | null; permanent?: boolean | null;
}
export interface HseIssue { path: string; code: 'required' | 'future' | 'range' | 'class' | 'days' }

export function checkIncident(i: IncidentInput, today: string): HseIssue[] {
  const out: HseIssue[] = [];
  if (!i.title?.trim()) out.push({ path: 'title', code: 'required' });
  if (i.occurredOn > today) out.push({ path: 'occurredOn', code: 'future' });
  if (i.kind === 'injury') {
    if (!i.injuryClass) out.push({ path: 'injuryClass', code: 'required' });
    if (!i.person?.trim()) out.push({ path: 'person', code: 'required' });
    const away = i.daysAway ?? 0; const restricted = i.daysRestricted ?? 0;
    if (away < 0 || away > DAYS_CAP || !Number.isInteger(away)) out.push({ path: 'daysAway', code: 'range' });
    if (restricted < 0 || restricted > DAYS_CAP || !Number.isInteger(restricted)) out.push({ path: 'daysRestricted', code: 'range' });
    /* the days must agree with the class: days away only for a lost-time case, restricted days not for first aid */
    if (away > 0 && i.injuryClass !== 'lost-time') out.push({ path: 'daysAway', code: 'days' });
    if (restricted > 0 && (i.injuryClass === 'first-aid' || i.injuryClass === 'medical')) out.push({ path: 'daysRestricted', code: 'days' });
  } else if (i.injuryClass || i.daysAway || i.daysRestricted || i.permanent) out.push({ path: 'injuryClass', code: 'class' });
  return out;
}

/* ---------- man-hours ---------- */

export interface ManualExposure { from: string; to: string; hours: number }
const DAY = 86_400_000;
const days = (from: string, to: string) => { const out: string[] = []; for (let t = Date.parse(`${from}T12:00:00Z`); t <= Date.parse(`${to}T12:00:00Z`); t += DAY) out.push(new Date(t).toISOString().slice(0, 10)); return out; };

/* the man-hours of each day: the approved daily reports, except the days a manual figure covers, which take their
   share of it (spread evenly) instead; the two are never added (legacy H-D4) */
export function hoursByDay(reported: readonly { date: string; hours: number }[], manual: readonly ManualExposure[]): Map<string, number> {
  const out = new Map<string, number>();
  for (const r of reported) out.set(r.date, (out.get(r.date) ?? 0) + (Number.isFinite(r.hours) ? r.hours : 0));
  for (const m of [...manual].sort((a, b) => a.from.localeCompare(b.from))) {
    const ds = days(m.from, m.to); if (!ds.length) continue;
    const share = m.hours / ds.length;
    for (const d of ds) out.set(d, share);
  }
  return out;
}

/* ---------- statistics of a period ---------- */

/* persons: the people affected (phase B; one case each). Without them, the H-1 single-person fields count. */
export interface StatIncident {
  id: string; occurredOn: string; kind: IncidentKind; potential: Potential; injuryClass?: InjuryClass | null; daysAway?: number | null; daysRestricted?: number | null; permanent?: boolean | null; status: string;
  persons?: readonly AffectedPerson[]; hipo?: boolean; pseTier?: 0 | 1 | 2 | 3 | null;
}
export interface StatObservation { createdOn: string; kind: ObservationKind; status: string; closedOn?: string | null }
export interface StatAction { dueOn: string | null; status: string }
export interface LeadCounts { toolbox: number; toolboxPeople: number; inspections: number; trainingHours: number }

export interface HseStats {
  manHours: number; incidents: number; nearMisses: number; seriousNearMisses: number; firstAid: number; recordable: number; lti: number; fatalities: number;
  daysAway: number; daysRestricted: number; dartCases: number; trir: number | null; ltifr: number | null; dart: number | null; severity: number | null;
  daysWithoutLti: number | null; lastLti: string | null; byCategory: Record<IncidentCategory, number>;
  cases: number; thirdParty: number; illnesses: number; highPotential: number; pse: { tier1: number; tier2: number; tier3: number; rate1: number | null; rate2: number | null };
  observations: number; unsafe: number; closedUnsafe: number; closeRate: number | null; positive: number;
  openActions: number; overdueActions: number;
  lead: LeadCounts & { perThousandHours: { inspections: number | null; trainingHours: number | null }; leadingToLagging: number | null };
}

const rate = (n: number, hours: number, base: number) => (hours > 0 ? Math.round((n * base / hours) * 100) / 100 : null);

/* incidents and observations of [from, to]; lastLti looks at every incident up to `to` (legacy H-D3); voided records
   never count; the hours map covers at least [from, to] */
export function hseStats(p: {
  from: string; to: string; hours: Map<string, number>; incidents: readonly StatIncident[]; observations: readonly StatObservation[]; actions: readonly StatAction[]; lead: LeadCounts; today: string;
}): HseStats {
  const inRange = (d: string) => d >= p.from && d <= p.to;
  const live = p.incidents.filter((i) => i.status !== 'void');
  const inc = live.filter((i) => inRange(i.occurredOn));
  /* every incident as people: its persons, or the single person of an H-1 record */
  const people = (i: StatIncident): AffectedPerson[] => i.persons ? [...i.persons] : i.kind === 'injury' && i.injuryClass ? [{ id: i.id, person: '-', employer: 'own', injuryClass: i.injuryClass, daysAway: i.daysAway, daysRestricted: i.daysRestricted, permanent: !!i.permanent }] : [];
  const sum = (xs: readonly StatIncident[]) => xs.reduce((acc, i) => { const c = casesOf(people(i)); (Object.keys(acc) as (keyof PersonCases)[]).forEach((k) => { acc[k] += c[k]; }); return acc; }, casesOf([]));
  const cases = sum(inc);
  const catOf = (i: StatIncident) => { if (!i.persons) return incidentCategory(i); const w = worstPerson(i.persons); return incidentCategory(w ? { kind: w.injuryClass ? 'injury' : i.kind, injuryClass: w.injuryClass, permanent: w.permanent } : i); };
  let manHours = 0; let firstWorked: string | null = null;
  for (const [d, h] of p.hours) { if (inRange(d)) manHours += h; if (h > 0 && d <= p.to && (!firstWorked || d < firstWorked)) firstWorked = d; }
  const lastLti = live.filter((i) => i.occurredOn <= p.to && casesOf(people(i)).lti > 0).map((i) => i.occurredOn).sort().pop() ?? null;
  const since = lastLti ?? firstWorked;
  const recordable = cases.recordable;
  const lti = cases.lti;
  const daysAway = cases.daysAway;
  const obs = p.observations.filter((o) => o.status !== 'void' && inRange(o.createdOn));
  const unsafe = obs.filter((o) => o.kind !== 'positive');
  const closedUnsafe = unsafe.filter((o) => o.status === 'closed').length;
  const live2 = p.actions.filter((a) => a.status === 'open' || a.status === 'done');
  const lagging = inc.filter((i) => i.kind === 'injury' || i.kind === 'near-miss').length;
  const perK = (n: number) => (manHours > 0 ? Math.round((n / (manHours / 1000)) * 100) / 100 : null);
  return {
    manHours: Math.round(manHours), incidents: inc.length, nearMisses: inc.filter((i) => i.kind === 'near-miss').length,
    seriousNearMisses: inc.filter((i) => i.kind === 'near-miss' && (i.potential === 'high' || i.potential === 'critical')).length,
    firstAid: cases.firstAid, recordable, lti, fatalities: cases.fatalities,
    daysAway, daysRestricted: cases.daysRestricted, dartCases: cases.dart,
    trir: rate(recordable, manHours, 200_000), ltifr: rate(lti, manHours, 1_000_000), dart: rate(cases.dart, manHours, 200_000), severity: rate(daysAway, manHours, 200_000),
    byCategory: Object.fromEntries(INCIDENT_CATEGORIES.map((c) => [c, inc.filter((i) => catOf(i) === c).length])) as Record<IncidentCategory, number>,
    cases: cases.cases, thirdParty: cases.thirdParty, illnesses: cases.illnesses, highPotential: inc.filter((i) => i.hipo).length,
    /* PSE rate per 200,000 hours worked (API RP 754 reporting), confirmed tiers only */
    pse: { tier1: inc.filter((i) => i.pseTier === 1).length, tier2: inc.filter((i) => i.pseTier === 2).length, tier3: inc.filter((i) => i.pseTier === 3).length,
      rate1: rate(inc.filter((i) => i.pseTier === 1).length, manHours, 200_000), rate2: rate(inc.filter((i) => i.pseTier === 2).length, manHours, 200_000) },
    daysWithoutLti: since ? Math.max(0, Math.round((Date.parse(`${p.to}T12:00:00Z`) - Date.parse(`${since}T12:00:00Z`)) / DAY)) : null, lastLti,
    observations: obs.length, unsafe: unsafe.length, closedUnsafe, closeRate: unsafe.length ? Math.round((closedUnsafe / unsafe.length) * 100) : null, positive: obs.length - unsafe.length,
    openActions: live2.length, overdueActions: live2.filter((a) => a.status === 'open' && !!a.dueOn && a.dueOn < p.today).length,
    lead: { ...p.lead, perThousandHours: { inspections: perK(p.lead.inspections), trainingHours: perK(p.lead.trainingHours) },
      leadingToLagging: lagging ? Math.round(((p.lead.toolbox + p.lead.inspections + obs.length) / lagging) * 10) / 10 : null },
  };
}
