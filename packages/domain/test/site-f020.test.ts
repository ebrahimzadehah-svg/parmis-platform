import { describe, expect, it } from 'vitest';
import { checkReport, emptyReport, pruneReport, reportSummary, unitSections, workStatus, DEFAULT_SECTIONS, type DailyReportContent, type SiteWorkItem } from '../src/site';

/* F-020: the daily report's parts by nature (synthetic fixtures) */
const items = new Map<string, SiteWorkItem>([
  ['w1', { id: 'w1', number: '1', title: 'Concrete', unit: 'm3', quantity: 100, activityId: null, weight: 1 }],
  ['w2', { id: 'w2', number: '2', title: 'Lump', unit: 'ls', quantity: null, activityId: null, weight: 1 }],
  ['w3', { id: 'w3', number: '3', title: 'By place', unit: 'u', quantity: 10, activityId: null, weight: 1, trackedBy: 'location' }],
]);
const rep = (o: Partial<DailyReportContent>): DailyReportContent => ({ ...emptyReport(), ...o });

describe('F-020 daily report by nature', () => {
  it('a unit saved before the nature parts shows its phase\'s nature defaults; one that chose any keeps its own list', () => {
    expect(unitSections('C', ['work', 'notes'])).toEqual(['work', 'notes', 'piecework', 'quality']);
    expect(unitSections('P', ['notes'])).toEqual(['notes', 'stages', 'procurement', 'letters']);
    expect(unitSections('C', ['work', 'letters'])).toEqual(['work', 'letters']);
    expect(unitSections('G', null)).toEqual(DEFAULT_SECTIONS.G);
    expect(DEFAULT_SECTIONS.G).toContain('stages');
  });
  it('piecework counts the person a full day, once, even if also on a crew with fewer hours', () => {
    const c = rep({ work: [{ id: 'a', kind: 'crew', workItemId: 'w1', quantity: 2, foreman: 'p1', hours: 4 }], piecework: [{ id: 'k', person: 'p1', work: 'Formwork row 3', quantity: 12, unit: 'm2' }, { id: 'k2', person: 'p2', work: 'Rebar', quantity: null }] });
    expect(reportSummary(c, 8)).toMatchObject({ people: 2, manHours: 16 });
  });
  it('checks: piecework needs a person and a job; a stage needs its step, once; a contract line needs its line; a line names its work', () => {
    const c = rep({
      piecework: [{ id: 'k', person: '', work: '' }, { id: 'k2', person: 'p', work: 'x', quantity: 0 }],
      stages: [{ id: 's1', activityId: 'a1', step: 'FAT' }, { id: 's2', activityId: 'a1', step: 'FAT' }, { id: 's3', activityId: 'a1', step: '' }, { id: 's4', activityId: 'a1', step: 'Shipping' }],
      work: [{ id: 'w', kind: 'subcontract', contractId: 'c1', contractItem: null, quantity: 3 }, { id: 'v', kind: 'subcontract', contractId: 'c1', contractItem: 'B2', quantity: 3 }],
    });
    const codes = checkReport(c, items, new Map()).map((i) => `${i.path}:${i.code}`);
    expect(codes).toEqual(expect.arrayContaining(['piecework.0.person:who', 'piecework.0.work:required', 'piecework.1.quantity:positive', 'stages.1.step:stage-twice', 'stages.2.step:required', 'work.0.line:line', 'work.0.title:required']));
    expect(codes.filter((x) => x.startsWith('work.1'))).toEqual([]);
    expect(codes).not.toContain('stages.0.step:stage-twice');
    expect(codes.filter((x) => x.startsWith('stages.3'))).toEqual([]);
  });
  it('empty piecework and stage rows are dropped before saving; a row with only a note stays', () => {
    const c = pruneReport(rep({ piecework: [{ id: 'k', person: '', work: '' }, { id: 'k2', person: 'p', work: '' }], stages: [{ id: 's', activityId: '', step: '' }, { id: 't', activityId: '', step: '', note: 'why' }] }));
    expect(c.piecework!.map((x) => x.id)).toEqual(['k2']);
    expect(c.stages!.map((x) => x.id)).toEqual(['t']);
  });
  it('status columns: today, cumulative (approved before + today), total and percent; lump and by-place works have none', () => {
    const rows = workStatus([{ workItemId: 'w1', quantity: 5 }, { workItemId: 'w1', quantity: 2.5 }, { workItemId: 'w2', quantity: null }, { workItemId: 'w3', quantity: 1 }, { workItemId: null, quantity: 4 }], items, { w1: 40 });
    expect(rows).toEqual([{ workItemId: 'w1', today: 7.5, cumulative: 47.5, total: 100, percent: 47.5 }]);
    expect(workStatus([{ workItemId: 'w1', quantity: 10 }], items, { w1: 95 })[0]!.percent).toBe(105);
  });
});
