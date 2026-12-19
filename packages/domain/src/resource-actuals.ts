/* Planned versus actual people and machines (F-010; legacy rl2.js histogram and estimate accuracy). The plan is the
   resource loading of the schedule on its planned dates (units per working day); the actual is what the approved daily
   reports counted (people by role, machines by name). A report's role or machine name is matched to a project resource
   by its code or its name (case and spaces ignored); the rest stays "not in the plan". Estimate accuracy per resource =
   actual units ÷ planned units over the same days up to the last reported day. Pure rules. */

export type Bucket2 = 'day' | 'week';
const DAY = 86_400_000;
export const dayNumber = (iso: string) => Math.round(Date.parse(`${iso.slice(0, 10)}T00:00:00Z`) / DAY);
export const isoOfDay = (n: number) => new Date(n * DAY).toISOString().slice(0, 10);

/* a resource of the plan matched by code or name */
const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ');
export function matchResource<T extends { id: string; code: string; name: string }>(resources: readonly T[], key: string): T | null {
  const k = norm(key);
  return resources.find((r) => norm(r.code) === k) ?? resources.find((r) => norm(r.name) === k) ?? null;
}

export interface PvaRow { from: string; to: string; planned: number; actual: number | null }
/* the plan and the actual per day or per week (weeks start on the plan's first day); a period after the last reported
   day has no actual (null), so the chart does not drop to zero */
export function plannedVsActual(planned: ReadonlyMap<number, number>, actual: ReadonlyMap<number, number>, from: string, to: string, bucket: Bucket2, lastReported: string | null): PvaRow[] {
  const a = dayNumber(from), b = dayNumber(to); const last = lastReported ? dayNumber(lastReported) : -Infinity;
  const step = bucket === 'week' ? 7 : 1;
  const out: PvaRow[] = [];
  for (let d = a; d <= b; d += step) {
    const e = Math.min(b, d + step - 1);
    let p = 0, x = 0; for (let i = d; i <= e; i++) { p += planned.get(i) ?? 0; x += actual.get(i) ?? 0; }
    /* per week: the average per working day of the plan, so the two scales compare */
    out.push({ from: isoOfDay(d), to: isoOfDay(e), planned: p, actual: d <= last ? x : null });
  }
  return out;
}

export interface AccuracyRow { key: string; resourceId: string | null; planned: number; actual: number; ratio: number | null }
/* units (person-days, machine-days) planned and reported up to the last reported day, per resource */
export function estimateAccuracy(plannedByResource: ReadonlyMap<string, ReadonlyMap<number, number>>, actualByKey: ReadonlyMap<string, ReadonlyMap<number, number>>, match: (key: string) => string | null, from: string, lastReported: string): AccuracyRow[] {
  const a = dayNumber(from), z = dayNumber(lastReported);
  const sum = (m: ReadonlyMap<number, number> | undefined) => { let t = 0; if (m) for (const [d, v] of m) if (d >= a && d <= z) t += v; return t; };
  const rows = new Map<string, AccuracyRow>();
  for (const [key, m] of actualByKey) {
    const id = match(key);
    const k = id ?? `?${key}`;
    const r = rows.get(k) ?? { key, resourceId: id, planned: id ? sum(plannedByResource.get(id)) : 0, actual: 0, ratio: null };
    r.actual += sum(m); rows.set(k, r);
  }
  for (const [id, m] of plannedByResource) if (!rows.has(id)) { const p = sum(m); if (p > 0) rows.set(id, { key: id, resourceId: id, planned: p, actual: 0, ratio: null }); }
  for (const r of rows.values()) r.ratio = r.planned > 0 ? r.actual / r.planned : null;
  return [...rows.values()].sort((x, y) => y.planned + y.actual - (x.planned + x.actual));
}
