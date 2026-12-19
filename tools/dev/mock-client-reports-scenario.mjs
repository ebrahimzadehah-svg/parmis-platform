/* F-013/F-028/F-111/F-080 client reports, development only, synthetic data only: the weekly report and the month's
   sections of project A with the real domain rules (@pax/domain client-report.ts) over faked approved reports. */
import { dom } from './mock-incident-scenario.mjs';

const P1 = '0193aaaa-0000-7000-8000-000000000101';
const project = { id: P1, code: 'A', name: 'برج مسکونی الف', legalEntityId: 'le1' };
const ACTS = [
  { id: 'a1', code: '2.1', name: 'فونداسیون‌ها', milestone: false, plannedStart: '2026-11-01', plannedFinish: '2026-12-10', actualStart: '2026-11-02', actualFinish: '2026-12-14', progress: 100, status: 'done', finishVariance: 4 },
  { id: 'a2', code: '2.2', name: 'اسکلت فلزی طبقه‌ی ۱', milestone: false, plannedStart: '2026-12-10', plannedFinish: '2027-01-05', actualStart: '2026-12-13', actualFinish: null, progress: 20, status: 'in-progress', finishVariance: 3 },
  { id: 'a3', code: '2.3', name: 'دیوار حائل', milestone: false, plannedStart: '2026-11-15', plannedFinish: '2026-12-01', actualStart: '2026-11-20', actualFinish: null, progress: 60, status: 'late', finishVariance: 9 },
  { id: 'a4', code: '3.1', name: 'سقف طبقه‌ی ۱', milestone: false, plannedStart: '2026-12-20', plannedFinish: '2026-12-30', actualStart: null, actualFinish: null, progress: 0, status: 'not-started', finishVariance: 0 },
  { id: 'm1', code: 'M2', name: 'تحویل اسکلت', milestone: true, plannedStart: '2027-01-10', plannedFinish: '2027-01-10', actualStart: null, actualFinish: null, progress: 0, status: 'not-started', finishVariance: 0 },
];
const POINTS = [{ date: '2026-12-11', planned: 30, actual: 26 }, { date: '2026-12-16', planned: 34, actual: 28.5 }];
const day = (o) => ({ reportId: 'dr-9', date: '2026-12-14', unit: 'C.MAIN', people: 12, manHours: 96, stoppageHours: 0, photos: [], activityIds: [], problems: null, deliveries: [], lti: 0, incidents: 0, nearMiss: 0, ...o });
const DAYS = [
  day({ reportId: 'dr-9', date: '2026-12-14', photos: ['ph-1', 'ph-2'], activityIds: ['a1'], deliveries: [{ name: 'سیمان', quantity: 8, unit: 't' }], problems: 'تأخیر بتن آماده' }),
  day({ reportId: 'dr-10', date: '2026-12-15', unit: 'C.ELE', people: 5, manHours: 40, stoppageHours: 2, photos: ['ph-3'], activityIds: ['a2'], deliveries: [{ name: 'سیمان', quantity: 4.5, unit: 't' }], nearMiss: 1 }),
  day({ reportId: 'dr-11', date: '2026-12-16', people: 14, manHours: 112, photos: ['ph-4'] }),
];
export function clientReportRoutes() {
  return [
    ['GET', /^\/site\/projects\/[^/]+\/client-report\/week\?/, (u) => {
      const date = new URLSearchParams(u.split('?')[1]).get('date');
      const ws = dom.weekStartOf(date, 'saturday');
      const w = dom.weeklyReport(ACTS, POINTS, ws, '2026-12-16' < ws ? ws : [dom.reportAddDays(ws, 6), '2026-12-16'].sort()[0]);
      return [200, { ...w, project, firstDay: 'saturday', site: dom.periodSite(DAYS, w.from, w.to), stoppages: 1, followUps: { waiting: 3, overdue: 1 }, photos: DAYS.filter((d) => d.date >= w.from && d.date <= w.to).flatMap((d) => d.photos.map((f) => ({ fileId: f, reportId: d.reportId, date: d.date }))) }];
    }],
    ['GET', /^\/site\/projects\/[^/]+\/client-report\/period\?/, (u) => {
      const q = new URLSearchParams(u.split('?')[1]); const from = q.get('from'); const to = q.get('to');
      const names = new Map(ACTS.map((a) => [a.id, { code: a.code, name: a.name }]));
      return [200, { from, to, project, site: dom.periodSite(DAYS, from, to),
        stoppages: from <= '2026-12-31' && to >= '2026-12-01' ? [{ number: 'A-STP-007', cause: 'client', title: 'تحویل‌نشدن نقشه', startedOn: '2026-12-08', endedOn: '2026-12-12', status: 'confirmed', days: 5 }] : [],
        engineering: { documents: 40, issued: 6, answered: 4, byCode: { A: 3, B: 1 }, waiting: 2 }, receipts: [{ date: '2026-12-14', ref: 'GRN-0012', title: 'فولاد البرز' }],
        album: dom.albumByActivity(DAYS, from, to).map((g) => ({ ...g, activity: g.activityId ? names.get(g.activityId) ?? null : null })),
        progress: { start: POINTS.filter((p) => p.date < from).at(-1) ?? null, end: POINTS.filter((p) => p.date <= to).at(-1) ?? null } }];
    }],
  ];
}
