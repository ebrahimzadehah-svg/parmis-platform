import { describe, expect, it } from 'vitest';
import { albumByActivity, periodSite, pointAt, weekStartOf, weeklyReport, type ReportActivity, type ReportDay } from '../src/client-report';

/* synthetic fixtures (F-013/F-028/F-111) */
const act = (o: Partial<ReportActivity>): ReportActivity => ({ id: 'x', code: '1', name: 'A', milestone: false, plannedStart: null, plannedFinish: null, actualStart: null, actualFinish: null, progress: 0, status: 'not-started', finishVariance: null, ...o });
const day = (o: Partial<ReportDay>): ReportDay => ({ reportId: 'r', date: '2026-12-12', unit: 'C.MAIN', people: 0, manHours: 0, stoppageHours: 0, photos: [], activityIds: [], problems: null, deliveries: [], lti: 0, incidents: 0, nearMiss: 0, ...o });

describe('client reporting', () => {
  it('a week starts on Saturday in Iran and on Monday elsewhere', () => {
    expect(weekStartOf('2026-12-17', 'saturday')).toBe('2026-12-12'); /* Thursday → Saturday before */
    expect(weekStartOf('2026-12-12', 'saturday')).toBe('2026-12-12');
    expect(weekStartOf('2026-12-17', 'monday')).toBe('2026-12-14');
    expect(weekStartOf('2026-12-13', 'monday')).toBe('2026-12-07'); /* Sunday → Monday before */
  });
  it('the progress point is the last one on or before the date', () => {
    const pts = [{ date: '2026-12-05', planned: 10, actual: 8 }, { date: '2026-12-12', planned: 14, actual: 11 }];
    expect(pointAt(pts, '2026-12-11')?.actual).toBe(8);
    expect(pointAt(pts, '2026-12-12')?.actual).toBe(11);
    expect(pointAt(pts, '2026-12-01')).toBeNull();
  });
  it('the week: finished, started (not finished), late by delay, next week\'s plan, milestones of five weeks; a running week ends at the analysis date', () => {
    const acts = [
      act({ id: 'f', code: '1.1', actualStart: '2026-12-01', actualFinish: '2026-12-14', status: 'done' }),
      act({ id: 's', code: '1.2', actualStart: '2026-12-13', status: 'in-progress', plannedStart: '2026-12-10', plannedFinish: '2026-12-30' }),
      act({ id: 'l1', code: '1.3', status: 'late', finishVariance: 3, plannedStart: '2026-11-01', plannedFinish: '2026-11-20' }),
      act({ id: 'l2', code: '1.4', status: 'late-start', finishVariance: 9 }),
      act({ id: 'n', code: '2.1', plannedStart: '2026-12-21', plannedFinish: '2026-12-25' }),
      act({ id: 'm', code: 'M1', milestone: true, plannedStart: '2027-01-10', plannedFinish: '2027-01-10' }),
      act({ id: 'm2', code: 'M2', milestone: true, plannedFinish: '2027-02-01' }),
      act({ id: 'late-fin', code: '1.5', actualFinish: '2026-12-18', status: 'done' }),
      act({ id: 'both', code: '1.6', actualStart: '2026-12-13', actualFinish: '2026-12-15', status: 'done' }),
    ];
    const pts = [{ date: '2026-12-11', planned: 20, actual: 18 }, { date: '2026-12-16', planned: 25, actual: 21.5 }];
    const w = weeklyReport(acts, pts, '2026-12-12', '2026-12-16');
    expect([w.from, w.to, w.nextFrom, w.nextTo]).toEqual(['2026-12-12', '2026-12-16', '2026-12-19', '2026-12-25']);
    expect(w.finished.map((a) => a.id)).toEqual(['f', 'both']);
    expect(w.started.map((a) => a.id)).toEqual(['s']);
    expect(w.late.map((a) => a.id)).toEqual(['l2', 'l1']);
    expect(w.next.map((a) => a.id)).toEqual(['s', 'n']);
    expect(w.milestones.map((a) => a.id)).toEqual(['m']);
    expect(w.summary).toEqual({ actual: 21.5, planned: 25, variance: -3.5, gained: 3.5 });
  });
  it('the period on site: people by day (units added), peak and average, man-hours, deliveries summed by name and unit, problems, safety', () => {
    const s = periodSite([
      day({ date: '2026-12-12', people: 10, manHours: 80, deliveries: [{ name: 'Cement', quantity: 5, unit: 't' }], problems: 'Rain' }),
      day({ date: '2026-12-12', unit: 'C.ELE', people: 4, manHours: 32, deliveries: [{ name: 'Cement', quantity: 2.5, unit: 't' }], lti: 1 }),
      day({ date: '2026-12-13', people: 6, manHours: 48, stoppageHours: 3, nearMiss: 2 }),
      day({ date: '2026-12-30', people: 99, manHours: 999 }),
    ], '2026-12-01', '2026-12-29');
    expect(s.people).toEqual([{ date: '2026-12-12', people: 14, manHours: 112 }, { date: '2026-12-13', people: 6, manHours: 48 }]);
    expect([s.reports, s.days, s.peakPeople, s.averagePeople, s.manHours, s.stoppageHours]).toEqual([3, 2, 14, 10, 160, 3]);
    expect(s.deliveries).toEqual([{ name: 'Cement', unit: 't', quantity: 7.5 }]);
    expect(s.problems).toEqual([{ date: '2026-12-12', unit: 'C.MAIN', text: 'Rain' }]);
    expect(s.safety).toEqual({ lti: 1, incidents: 0, nearMiss: 2 });
  });
  it('album: photos under each activity of their report, once each; a report with no activity goes to general, last', () => {
    const g = albumByActivity([
      day({ reportId: 'r1', date: '2026-12-12', photos: ['p1', 'p2'], activityIds: ['a', 'b', 'a'] }),
      day({ reportId: 'r2', date: '2026-12-13', photos: ['p3'], activityIds: ['a'] }),
      day({ reportId: 'r3', date: '2026-12-13', photos: ['p4', 'p5', 'p6', 'p7'] }),
      day({ reportId: 'r4', date: '2026-11-01', photos: ['p9'], activityIds: ['a'] }),
    ], '2026-12-01', '2026-12-31');
    expect(g.map((x) => [x.activityId, x.photos.map((p) => p.fileId)])).toEqual([['a', ['p1', 'p2', 'p3']], ['b', ['p1', 'p2']], [null, ['p4', 'p5', 'p6', 'p7']]]);
  });
});
