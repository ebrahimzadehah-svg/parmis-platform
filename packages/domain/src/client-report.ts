/* Client reporting (F-013, F-028, F-111, F-080; legacy wk.js wprHtml, final.js mprHtml sections, the photo report of
   lines 46729/47464, the HSE report): pure rules that put together what the owning modules already hold, for a week or
   a month, never a second entry and never a recomputed number. The schedule's own calculation gives the activities'
   dates and status and the progress points give planned and actual percent; the approved daily reports give people,
   man-hours, stoppages, deliveries and photos. Nothing here touches a database. */

const DAY = 86_400_000;
const dn = (iso: string) => Math.floor(Date.parse(`${iso.slice(0, 10)}T12:00:00Z`) / DAY);
const iso = (n: number) => new Date(n * DAY).toISOString().slice(0, 10);
export const reportAddDays = (d: string, k: number) => iso(dn(d) + k);

/* the first day of the week of a date: Saturday in Iran (legacy wkStart), Monday elsewhere (ISO 8601) */
export function weekStartOf(date: string, firstDay: 'saturday' | 'monday'): string {
  const g = new Date(`${date}T12:00:00Z`).getUTCDay(); /* 0 Sunday … 6 Saturday */
  const back = firstDay === 'saturday' ? (g + 1) % 7 : (g + 6) % 7;
  return reportAddDays(date, -back);
}

export interface ReportActivity {
  id: string; code: string; name: string; milestone: boolean;
  plannedStart: string | null; plannedFinish: string | null; actualStart: string | null; actualFinish: string | null;
  progress: number; status: string; finishVariance: number | null;
}
export interface ProgressPoint { date: string; planned: number; actual: number }
/* the last progress point on or before a date (the schedule's own record of planned and actual percent) */
export function pointAt(points: readonly ProgressPoint[], date: string): ProgressPoint | null {
  let best: ProgressPoint | null = null;
  for (const p of points) if (p.date <= date && (!best || p.date > best.date)) best = p;
  return best;
}

export interface WeeklyReport {
  from: string; to: string; nextFrom: string; nextTo: string;
  summary: { actual: number | null; planned: number | null; variance: number | null; gained: number | null };
  finished: ReportActivity[]; started: ReportActivity[]; late: ReportActivity[]; next: ReportActivity[]; milestones: ReportActivity[];
}

/* the weekly progress report (legacy wprHtml): the week's summary, activities finished and started in the week, the
   latest ones (largest delay first), next week's plan and the milestones of the next five weeks; a week still running
   ends at the analysis date */
export function weeklyReport(acts: readonly ReportActivity[], points: readonly ProgressPoint[], weekStart: string, asOf: string): WeeklyReport {
  const to = [reportAddDays(weekStart, 6), asOf].sort()[0]!;
  const nextFrom = reportAddDays(weekStart, 7); const nextTo = reportAddDays(weekStart, 13);
  const inWeek = (d: string | null) => !!d && d >= weekStart && d <= to;
  const end = pointAt(points, to); const start = pointAt(points, reportAddDays(weekStart, -1));
  const done = (a: ReportActivity) => a.status === 'done';
  return {
    from: weekStart, to, nextFrom, nextTo,
    summary: { actual: end?.actual ?? null, planned: end?.planned ?? null, variance: end ? Math.round((end.actual - end.planned) * 100) / 100 : null, gained: end ? Math.round((end.actual - (start?.actual ?? 0)) * 100) / 100 : null },
    finished: acts.filter((a) => inWeek(a.actualFinish)),
    started: acts.filter((a) => inWeek(a.actualStart) && !inWeek(a.actualFinish)),
    late: acts.filter((a) => !done(a) && (a.status === 'late' || a.status === 'late-start')).sort((x, y) => (y.finishVariance ?? 0) - (x.finishVariance ?? 0) || x.code.localeCompare(y.code)).slice(0, 12),
    next: acts.filter((a) => !done(a) && !a.milestone && !!a.plannedStart && !!a.plannedFinish && a.plannedStart <= nextTo && a.plannedFinish >= nextFrom).sort((x, y) => x.plannedStart!.localeCompare(y.plannedStart!)).slice(0, 15),
    milestones: acts.filter((a) => a.milestone && !done(a) && !!a.plannedFinish && a.plannedFinish >= weekStart && a.plannedFinish <= reportAddDays(weekStart, 34)).sort((x, y) => x.plannedFinish!.localeCompare(y.plannedFinish!)),
  };
}

/* the site part of a period (week or month) from its approved daily reports (one row per report) */
export interface ReportDay { reportId: string; date: string; unit: string; people: number; manHours: number; stoppageHours: number; photos: string[]; activityIds: string[]; problems: string | null; deliveries: { name: string; quantity: number; unit: string | null }[]; lti: number; incidents: number; nearMiss: number }
export interface PeriodSite {
  reports: number; days: number; people: { date: string; people: number; manHours: number }[]; peakPeople: number; averagePeople: number; manHours: number;
  stoppageHours: number; deliveries: { name: string; unit: string | null; quantity: number }[]; problems: { date: string; unit: string; text: string }[];
  safety: { lti: number; incidents: number; nearMiss: number };
}
export function periodSite(days: readonly ReportDay[], from: string, to: string): PeriodSite {
  const inside = days.filter((d) => d.date >= from && d.date <= to);
  const byDate = new Map<string, { people: number; manHours: number }>();
  for (const d of inside) { const x = byDate.get(d.date) ?? { people: 0, manHours: 0 }; x.people += d.people; x.manHours += d.manHours; byDate.set(d.date, x); }
  const people = [...byDate].sort(([a], [b]) => a.localeCompare(b)).map(([date, x]) => ({ date, people: x.people, manHours: Math.round(x.manHours * 100) / 100 }));
  const del = new Map<string, { name: string; unit: string | null; quantity: number }>();
  for (const d of inside) for (const x of d.deliveries) { const k = `${x.name}|${x.unit ?? ''}`; const v = del.get(k) ?? { name: x.name, unit: x.unit, quantity: 0 }; v.quantity = Math.round((v.quantity + x.quantity) * 1000) / 1000; del.set(k, v); }
  const sum = (f: (d: ReportDay) => number) => inside.reduce((n, d) => n + f(d), 0);
  return {
    reports: inside.length, days: byDate.size, people, peakPeople: people.reduce((m, p) => Math.max(m, p.people), 0),
    averagePeople: people.length ? Math.round((people.reduce((n, p) => n + p.people, 0) / people.length) * 10) / 10 : 0,
    manHours: Math.round(sum((d) => d.manHours) * 100) / 100, stoppageHours: Math.round(sum((d) => d.stoppageHours) * 100) / 100,
    deliveries: [...del.values()].sort((a, b) => a.name.localeCompare(b.name)),
    problems: inside.filter((d) => (d.problems ?? '').trim()).sort((a, b) => a.date.localeCompare(b.date)).map((d) => ({ date: d.date, unit: d.unit, text: d.problems!.trim() })),
    safety: { lti: sum((d) => d.lti), incidents: sum((d) => d.incidents), nearMiss: sum((d) => d.nearMiss) },
  };
}

/* the progress photo album by activity (legacy photo report): each approved report's photos under the activities its
   works or its finished activities belong to; a photo of a report that touched no activity goes under "general". A
   photo is listed once per activity even if two reports name it. */
export interface AlbumPhoto { fileId: string; reportId: string; date: string; unit: string }
export interface AlbumGroup { activityId: string | null; photos: AlbumPhoto[] }
export function albumByActivity(days: readonly ReportDay[], from: string, to: string): AlbumGroup[] {
  const groups = new Map<string | null, Map<string, AlbumPhoto>>();
  for (const d of days) {
    if (d.date < from || d.date > to || !d.photos.length) continue;
    const keys: (string | null)[] = d.activityIds.length ? d.activityIds : [null];
    for (const k of keys) { const g = groups.get(k) ?? new Map<string, AlbumPhoto>(); for (const f of d.photos) if (!g.has(f)) g.set(f, { fileId: f, reportId: d.reportId, date: d.date, unit: d.unit }); groups.set(k, g); }
  }
  return [...groups].map(([activityId, g]) => ({ activityId, photos: [...g.values()].sort((a, b) => a.date.localeCompare(b.date)) }))
    .sort((a, b) => (a.activityId === null ? 1 : 0) - (b.activityId === null ? 1 : 0) || b.photos.length - a.photos.length);
}
