/* Equipment: the pure rules (docs/research/rnd/EQUIPMENT.md sections 6.1 and 6.2). */

/* ---------------------------------------------------------------- internal hire (scenario A) */
/* The charge of a period: each rate band (a rate amended mid-month applies from its day) times its working and idle
   hours; idle at the contract's share of the rate; a minimum of units per period where the contract sets one. */
export interface RateBand { from: string; rate: number; idlePct: number }
export interface UsageDay { day: string; work: number; idle: number }
export function hireCharge(days: readonly UsageDay[], bands: readonly RateBand[], opts: { minimumUnits?: number; dp?: number; unit?: 'hour' | 'day' } = {}): { amount: number; lines: { from: string; work: number; idle: number; rate: number; idleRate: number; amount: number }[]; unrated: number } {
  const sorted = [...bands].sort((a, b) => a.from.localeCompare(b.from));
  const bandOf = (d: string) => [...sorted].reverse().find((b) => b.from <= d) ?? null;
  const dp = opts.dp ?? 0;
  const r = (x: number) => Math.round((x + Math.sign(x) * 1e-9) * 10 ** dp) / 10 ** dp;
  const by = new Map<string, { b: RateBand; work: number; idle: number }>();
  let unrated = 0;
  for (const u of days) { const b = bandOf(u.day); if (!b) { unrated += u.work + u.idle; continue; } const cur = by.get(b.from) ?? { b, work: 0, idle: 0 }; cur.work += u.work; cur.idle += u.idle; by.set(b.from, cur); }
  const lines = [...by.values()].map(({ b, work, idle }) => { const idleRate = (b.rate * b.idlePct) / 100; return { from: b.from, work, idle, rate: b.rate, idleRate, amount: r(work * b.rate + idle * idleRate) }; });
  let amount = r(lines.reduce((s, l) => s + l.amount, 0));
  /* a minimum (scenario F, a hired machine): never less than the minimum units at the latest rate (EQP-08: the larger
     of the two, the units in the rate's own unit: hours worked for an hourly rate, days worked for a daily one) */
  if (opts.minimumUnits && sorted.length) {
    const units = (opts.unit ?? 'day') === 'hour' ? days.reduce((s, d) => s + d.work, 0) : days.filter((d) => d.work > 0).length;
    if (units < opts.minimumUnits) amount = Math.max(amount, r(opts.minimumUnits * sorted.at(-1)!.rate));
  }
  /* EQP-09: usage before the first band is not dropped silently */
  return { amount, lines, unrated };
}

/* ---------------------------------------------------------------- meter readings (scenario C) */
/* A reading never goes back, unless the meter was replaced (with its reason) */
export type MeterProblem = 'backwards' | 'negative';
export function meterIssue(last: number | null, next: number, replaced = false): MeterProblem | null {
  if (!(next >= 0)) return 'negative';
  if (!replaced && last !== null && next < last) return 'backwards';
  return null;
}

/* ---------------------------------------------------------------- preventive maintenance (scenario C) */
/* Every N hours (or km) or N days, whichever comes first; "due soon" inside the margin */
export type PmState = 'ok' | 'due-soon' | 'due';
export function pmState(x: { everyHours?: number | null; everyDays?: number | null; lastHours: number; lastDay: string; nowHours: number; today: string; marginHours?: number; marginDays?: number }): { state: PmState; hoursLeft: number | null; daysLeft: number | null } {
  const hoursLeft = x.everyHours ? x.lastHours + x.everyHours - x.nowHours : null;
  const daysLeft = x.everyDays ? Math.round((Date.parse(`${x.lastDay}T00:00:00Z`) + x.everyDays * 86_400_000 - Date.parse(`${x.today}T00:00:00Z`)) / 86_400_000) : null;
  const due = (hoursLeft !== null && hoursLeft <= 0) || (daysLeft !== null && daysLeft <= 0);
  const soon = (hoursLeft !== null && hoursLeft <= (x.marginHours ?? 10)) || (daysLeft !== null && daysLeft <= (x.marginDays ?? 7));
  return { state: due ? 'due' : soon ? 'due-soon' : 'ok', hoursLeft, daysLeft };
}

/* ---------------------------------------------------------------- certificates (scenario E) */
/* Valid, warned 30 and 7 days before it ends, expired after; an expired one blocks a new assignment unless a safety
   permission with its reason is recorded (the company's default, ⚖️) */
export type CertState = 'valid' | 'warn-30' | 'warn-7' | 'expired';
export function certState(validUntil: string, today: string): CertState {
  const days = Math.round((Date.parse(`${validUntil}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000);
  return days < 0 ? 'expired' : days <= 7 ? 'warn-7' : days <= 30 ? 'warn-30' : 'valid';
}
/* EQP-01: each kind is judged by its latest certificate (a renewal supersedes the expired one) */
export function currentCerts<T extends { kind: string; validUntil: string }>(certs: readonly T[]): T[] {
  const by = new Map<string, T>();
  for (const c of certs) { const k = c.kind.trim().toLowerCase(); const cur = by.get(k); if (!cur || c.validUntil > cur.validUntil) by.set(k, c); }
  return [...by.values()];
}
/* EQP-03 with AUD #32: a safety permission covers an expired certificate, except a kind the entity lists as never covered
   (a gas detector's calibration): that one blocks whatever permission exists, until a renewed certificate */
export const expiredKinds = (certs: readonly { kind: string; validUntil: string }[], day: string) => currentCerts(certs).filter((c) => certState(c.validUntil, day) === 'expired').map((c) => c.kind);
export function assignBlocked(certs: readonly { kind: string; validUntil: string }[], day: string, safetyPermission: boolean, noPermitKinds: readonly string[] = []): boolean {
  const expired = expiredKinds(certs, day);
  if (!expired.length) return false;
  const never = new Set(noPermitKinds.map((k) => k.trim().toLowerCase()));
  if (expired.some((k) => never.has(k.trim().toLowerCase()))) return true;
  return !safetyPermission;
}
/* EQP-03: a safety permission lasts at most this many days */
export const PERMIT_MAX_DAYS = 30;
/* EQP-04: a machine's status from the facts: down while a corrective order is open; assigned while an assignment covers
   the day; else available */
export function machineStatus(x: { openCorrective: boolean; assignments: readonly { from: string; to: string | null; cancelled?: boolean }[]; today: string }): 'down' | 'assigned' | 'available' {
  if (x.openCorrective) return 'down';
  return x.assignments.some((a) => !a.cancelled && a.from <= x.today && (a.to ?? '9999-12-31') >= x.today) ? 'assigned' : 'available';
}
/* EQP-05: two assignments of one machine never overlap in dates, whatever their state */
export const assignmentsOverlap = (a: { from: string; to: string | null }, b: { from: string; to: string | null }) => a.from <= (b.to ?? '9999-12-31') && (a.to ?? '9999-12-31') >= b.from;

/* ---------------------------------------------------------------- one machine, one place, one day (scenario G) */
/* The same machine reported by two sites the same day: the second proposal is refused unless the hours are split
   with a reason, and never more than a day holds */
export function doubleBooking(existing: readonly { day: string; hours: number }[], next: { day: string; hours: number }, split: boolean): 'double-booked' | 'over-day' | null {
  const same = existing.filter((e) => e.day === next.day);
  if (same.length && !split) return 'double-booked';
  if (same.reduce((s, e) => s + e.hours, 0) + next.hours > 24) return 'over-day';
  return null;
}

/* ---------------------------------------------------------------- indicators (scenario D) and fuel (scenario H) */
export function indicators(x: { available: number; work: number; breakdownHours: number; breakdowns: number }) {
  return {
    utilisation: x.available > 0 ? x.work / x.available : null,
    availability: x.available > 0 ? (x.available - x.breakdownHours) / x.available : null,
    mtbf: x.breakdowns > 0 ? x.work / x.breakdowns : null,
    mttr: x.breakdowns > 0 ? x.breakdownHours / x.breakdowns : null,
  };
}
export const fuelAnomaly = (litres: number, hours: number, normPerHour: number, thresholdPct = 30) => (hours > 0 && normPerHour > 0 ? litres / hours > normPerHour * (1 + thresholdPct / 100) : false);

/* E-07, the operator's daily check (UE-02): every item of the machine class's checklist is answered; a failed item says
   what is wrong; a failed critical item stops the machine ("do not operate", a corrective work order opens). */
export interface InspectionItem { id: string; text: string; critical: boolean }
export interface InspectionAnswer { itemId: string; ok: boolean; note?: string | null }
export function inspectionResult(items: readonly InspectionItem[], answers: readonly InspectionAnswer[]): { result: 'pass' | 'defect' | 'critical'; failed: InspectionItem[]; missing: string[]; noteMissing: string[]; unknown: string[] } {
  const by = new Map(answers.map((a) => [a.itemId, a]));
  const missing = items.filter((i) => !by.has(i.id)).map((i) => i.id);
  const unknown = answers.filter((a) => !items.some((i) => i.id === a.itemId)).map((a) => a.itemId);
  const failed = items.filter((i) => by.get(i.id)?.ok === false);
  const noteMissing = failed.filter((i) => (by.get(i.id)?.note?.trim().length ?? 0) < 3).map((i) => i.id);
  return { result: failed.some((i) => i.critical) ? 'critical' : failed.length ? 'defect' : 'pass', failed, missing, noteMissing, unknown };
}

/* E-10, fuel: full tank to full tank. The litres of a full fill, with the partial fills since the previous full one,
   fed the hours since that full fill (FUEL-03), so its rate is litres / (meter − that meter); above the machine's norm by
   more than the threshold, an anomaly. A meter replacement starts a new segment (FUEL-01): fills are ordered and rated
   within their segment only, by day then meter. A partial fill, the first full fill of a segment and a fill whose meter did
   not move have no rate. */
export interface FuelFill { day: string; litres: number; meter: number; full?: boolean; segment?: number }
export function fuelRates<T extends FuelFill>(fills: readonly T[], normPerHour: number | null, thresholdPct = 30): (T & { hours: number | null; rate: number | null; anomaly: boolean })[] {
  const out = new Map<T, { hours: number | null; rate: number | null; anomaly: boolean }>();
  const segs = new Map<number, T[]>();
  for (const f of fills) { const k = f.segment ?? 0; segs.set(k, [...(segs.get(k) ?? []), f]); }
  for (const list of segs.values()) {
    const sorted = [...list].sort((a, b) => a.day.localeCompare(b.day) || a.meter - b.meter);
    let lastFull: T | null = null; let partial = 0;
    for (const f of sorted) {
      if (f.full === false) { partial += f.litres; out.set(f, { hours: null, rate: null, anomaly: false }); continue; }
      const hours = lastFull && f.meter > lastFull.meter ? f.meter - lastFull.meter : null;
      const litres = f.litres + partial;
      const rate = hours ? Math.round((litres / hours) * 100) / 100 : null;
      out.set(f, { hours, rate, anomaly: rate !== null && !!normPerHour && fuelAnomaly(litres, hours!, normPerHour, thresholdPct) });
      lastFull = f; partial = 0;
    }
  }
  return [...fills].sort((a, b) => (a.segment ?? 0) - (b.segment ?? 0) || a.day.localeCompare(b.day) || a.meter - b.meter).map((f) => ({ ...f, ...out.get(f)! }));
}
/* FUEL-02: a new fill fits its segment when its meter lies between the fills before and after it by day */
export function fuelFits(fills: readonly FuelFill[], f: FuelFill): boolean {
  const seg = fills.filter((x) => (x.segment ?? 0) === (f.segment ?? 0));
  const before = seg.filter((x) => x.day <= f.day).reduce((m, x) => Math.max(m, x.meter), -Infinity);
  const after = seg.filter((x) => x.day > f.day).reduce((m, x) => Math.min(m, x.meter), Infinity);
  return f.meter >= before && f.meter <= after;
}
/* the segment of a day: how many meter replacements came on or before it */
export const meterSegment = (replacedOn: readonly string[], d: string) => replacedOn.filter((r) => r <= d).length;
