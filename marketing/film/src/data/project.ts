/* Synthetic demonstration project. Fictional: no real company, site, person or contract.
   The schedule respects PAX's real limits (≤ 2,000 activities per schedule, SCHEDULE_LIMITS) and shows only what the
   schedule workspace really draws: WBS tree, bars, FS links, CPM critical path, baseline bars, float, data date. */

export const PROJECT = {
  company: 'Northgate Energy (Demo)',
  code: 'NGP-T2',
  name: 'Gas Processing Train 2 — EPC',
  budget: '€250.0M',
  activities: 1846,
  critical: 212,
  dataDate: '14 Dec 2026',
  forecastFinish: '26 Mar 2029',
  baselineFinish: '12 Mar 2029',
} as const;

export interface Row {
  id: string;
  name: string;
  level: 0 | 1 | 2;
  summary?: boolean;
  start: number; // weeks from project start
  dur: number; // weeks
  pct: number; // 0..100
  crit?: boolean;
  ms?: boolean; // milestone
  bl?: [number, number]; // baseline start, duration (weeks)
  float?: number; // weeks
  link?: string; // FS successor id (drawn)
}

/* Week 0 = 6 Apr 2026. Data date (14 Dec 2026) = week 36. */
export const DATA_WEEK = 36;
export const TOTAL_WEEKS = 156;

const r = (id: string, name: string, level: 0 | 1 | 2, start: number, dur: number, pct: number, extra: Partial<Row> = {}): Row => ({
  id, name, level, start, dur, pct, bl: [start - (extra.crit ? 1 : 0), dur], float: extra.crit ? 0 : Math.max(1, (id.charCodeAt(id.length - 1) % 7) + 1), ...extra,
});

export const ROWS: Row[] = [
  r('NGP', 'NGP-T2 Gas Processing Train 2', 0, 0, 156, 41.8, { summary: true }),
  r('1', 'Engineering', 1, 0, 70, 78, { summary: true }),
  r('1.1', 'Process & P&ID issue for construction', 2, 0, 30, 100, { link: '1.2' }),
  r('1.2', 'Piping isometrics — Area 30 pipe rack', 2, 14, 34, 88, { crit: true, link: '3.3' }),
  r('1.3', 'Structural steel — connection design', 2, 8, 28, 96, { link: '3.2' }),
  r('1.4', 'E&I cable schedules & loop diagrams', 2, 22, 40, 61),
  r('1.5', 'Vendor data — compressor K-201', 2, 18, 36, 72, { crit: true, link: '2.2' }),
  r('2', 'Procurement', 1, 6, 82, 54, { summary: true }),
  r('2.1', 'Pipe & fittings — bulk MTO lot 2', 2, 16, 30, 70, { link: '3.3' }),
  r('2.2', 'Compressor K-201 — fabrication & FAT', 2, 10, 64, 58, { crit: true, link: '3.5' }),
  r('2.3', 'Structural steel supply — PR-01…PR-05', 2, 12, 30, 92, { link: '3.2' }),
  r('2.4', 'Switchgear & MCC deliveries', 2, 30, 38, 34),
  r('2.5', 'Valves — long-lead package V-07', 2, 20, 44, 49),
  r('3', 'Construction', 1, 26, 104, 22, { summary: true }),
  r('3.1', 'Civil — foundations Area 20/30', 2, 26, 22, 83, { link: '3.2' }),
  r('3.2', 'Pipe rack PR-03 — steel erection', 2, 38, 14, 62, { crit: true, link: '3.3' }),
  r('3.3', 'Piping erection — rack & modules', 2, 48, 40, 9, { crit: true, link: '3.6' }),
  r('3.4', 'Compressor K-201 foundation', 2, 34, 18, 74, { crit: true, link: '3.5' }),
  r('3.5', 'K-201 set, align & grout', 2, 76, 10, 0, { crit: true, link: '3.6' }),
  r('3.6', 'Hydrotest — loops 01–48', 2, 86, 24, 0, { crit: true, link: '4.1' }),
  r('3.7', 'Cable pulling & termination', 2, 70, 36, 0),
  r('3.8', 'Insulation & painting', 2, 96, 26, 0),
  r('4', 'Commissioning', 1, 104, 52, 0, { summary: true }),
  r('4.1', 'Pre-commissioning — systems 01–24', 2, 110, 22, 0, { crit: true, link: 'M3' }),
  r('4.2', 'Loop checks & function tests', 2, 116, 20, 0),
  r('M1', 'Pipe rack PR-03 complete', 2, 52, 0, 0, { ms: true }),
  r('M2', 'Mechanical completion — Train 2', 2, 132, 0, 0, { ms: true, crit: true }),
  r('M3', 'Ready for start-up', 2, 150, 0, 0, { ms: true, crit: true }),
  r('3.9', 'Fire & gas detection installation', 2, 92, 28, 0),
  r('3.10', 'Flare system tie-in', 2, 100, 12, 0),
  r('2.6', 'Instrumentation — field devices', 2, 34, 40, 28),
  r('1.6', '3D model reviews — 90% & IFC', 2, 4, 40, 100),
  r('3.11', 'Buildings — substation & control room', 2, 30, 46, 37),
  r('3.12', 'Underground utilities — Area 40', 2, 32, 20, 66),
];

/* The row that a site progress proposal updates in the film (real flow: site.progress.reported → proposal → approval). */
export const UPDATED_ROW = '3.2';
export const UPDATE = { from: 62, to: 71, report: 'DR-2026-0912', qty: '38 t erected today' };

export const SCURVE = {
  // cumulative %, monthly, 0..36 months
  planned: [0, 0.6, 1.5, 2.8, 4.5, 6.6, 9.2, 12.2, 15.6, 19.4, 23.5, 27.9, 32.4, 37.1, 41.8, 44.0, 49.2, 54.0, 58.7, 63.2, 67.5, 71.6, 75.4, 78.9, 82.1, 85.0, 87.6, 89.9, 91.9, 93.6, 95.1, 96.4, 97.5, 98.4, 99.2, 99.7, 100],
  actualUntil: 14, // index of data date
  actual: [0, 0.5, 1.3, 2.5, 4.0, 5.9, 8.4, 11.1, 14.2, 17.8, 21.6, 25.7, 30.1, 34.6, 40.9],
  actualAfter: 41.8,
};

export const KPI = {
  plannedPct: 44.0,
  actualFrom: 40.9,
  actualTo: 41.8,
  spiFrom: 0.93,
  spiTo: 0.95,
  cpi: 1.02,
};

export const PHONE = {
  date: 'Mon 14 Dec 2026',
  area: 'Area 30 · Pipe rack PR-03',
  works: [{ name: 'PR-03 steel erection', qty: '38', unit: 't' }],
  crews: [
    { role: 'Steel erectors', n: 24 },
    { role: 'Riggers', n: 8 },
    { role: 'Welders', n: 12 },
  ],
  equipment: [
    { name: 'Crawler crane CC-250', h: '9.5' },
    { name: 'Telehandler TH-04', h: '8.0' },
  ],
};
