/* Equipment: the pure rules (docs/research/rnd/EQUIPMENT.md sections 6.1 and 6.2). */

/* ---------------------------------------------------------------- internal hire (scenario A) */
/* The charge of a period: each rate band (a rate amended mid-month applies from its day) times its working and idle
   hours; idle at the contract's share of the rate; a minimum of units per period where the contract sets one. */
export interface RateBand { from: string; rate: number; idlePct: number }
export interface UsageDay { day: string; work: number; idle: number }
export function hireCharge(days: readonly UsageDay[], bands: readonly RateBand[], opts: { minimumUnits?: number; dp?: number } = {}): { amount: number; lines: { from: string; work: number; idle: number; rate: number; idleRate: number; amount: number }[] } {
  const sorted = [...bands].sort((a, b) => a.from.localeCompare(b.from));
  const bandOf = (d: string) => [...sorted].reverse().find((b) => b.from <= d) ?? null;
  const dp = opts.dp ?? 0;
  const r = (x: number) => Math.round((x + Math.sign(x) * 1e-9) * 10 ** dp) / 10 ** dp;
  const by = new Map<string, { b: RateBand; work: number; idle: number }>();
  for (const u of days) { const b = bandOf(u.day); if (!b) continue; const cur = by.get(b.from) ?? { b, work: 0, idle: 0 }; cur.work += u.work; cur.idle += u.idle; by.set(b.from, cur); }
  const lines = [...by.values()].map(({ b, work, idle }) => { const idleRate = (b.rate * b.idlePct) / 100; return { from: b.from, work, idle, rate: b.rate, idleRate, amount: r(work * b.rate + idle * idleRate) }; });
  let amount = r(lines.reduce((s, l) => s + l.amount, 0));
  /* a minimum (scenario F, a hired machine): the units worked never count below it, at the latest rate */
  if (opts.minimumUnits && sorted.length) {
    const units = days.filter((d) => d.work > 0).length;
    if (units < opts.minimumUnits) amount = r(opts.minimumUnits * sorted.at(-1)!.rate);
  }
  return { amount, lines };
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
export const assignBlocked = (certs: readonly { validUntil: string }[], today: string, safetyPermission: boolean) => !safetyPermission && certs.some((c) => certState(c.validUntil, today) === 'expired');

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
