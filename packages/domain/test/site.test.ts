import { describe, expect, it } from 'vitest';
import { checkReport, emptyReport, materialBalance, progressFromReports, pruneReport, reportSummary, safetyRates, stoppageDays, type SiteWorkItem } from '../src/site';

const A1 = '01a21e0e-0000-7000-8000-000000000a01'; const A2 = '01a21e0e-0000-7000-8000-000000000a02';
const items: SiteWorkItem[] = [
  { id: 'w1', number: 'CW-1', title: 'Concrete C30', unit: 'm3', quantity: 100, activityId: A1, weight: 3 },
  { id: 'w2', number: 'CW-2', title: 'Rebar', unit: 't', quantity: 10, activityId: A1, weight: 1 },
  { id: 'w3', number: 'CW-3', title: 'Mobilisation', unit: 'LS', quantity: null, activityId: A2, weight: 1 },
];
const map = new Map(items.map((i) => [i.id, i]));

describe('daily report checks (legacy drValidate, with fixes)', () => {
  it('asks for a work, a positive quantity and who did it', () => {
    const c = { ...emptyReport(), work: [
      { id: 'a', kind: 'crew' as const, workItemId: 'w1', quantity: 0 },
      { id: 'b', kind: 'subcontract' as const, free: { title: 'Fence', unit: '' }, quantity: 5 },
      { id: 'c', kind: 'crew' as const, workItemId: 'w3', done: false, foreman: 'Ali' },
    ] };
    const codes = checkReport(c, map, new Map()).map((x) => `${x.path}:${x.code}`);
    expect(codes).toEqual(['work.0.quantity:positive', 'work.0.who:who', 'work.1.unit:unit', 'work.1.who:who', 'work.2.quantity:positive']);
  });

  it('DEF-212: a line of a work measured by tag or place needs its places, not a quantity (it could not be sent before)', () => {
    const keyed = new Map([...map, ['wt', { id: 'wt', number: 'CB-1', title: 'Cables', unit: 'pc', quantity: null, activityId: null, weight: 1, trackedBy: 'tag' }], ['wl', { id: 'wl', number: 'PV-1', title: 'Tables', unit: 'pc', quantity: 40, activityId: null, weight: 1, trackedBy: 'location' }]]);
    const c = { ...emptyReport(), work: [
      { id: 'a', kind: 'crew' as const, workItemId: 'wt', tags: ['C1..C3'], foreman: 'Ali' },
      { id: 'b', kind: 'crew' as const, workItemId: 'wl', locationIds: ['l1'], foreman: 'Ali' },
      { id: 'c', kind: 'crew' as const, workItemId: 'wt', foreman: 'Ali' },
    ] };
    expect(checkReport(c, keyed, new Map()).map((x) => `${x.path}:${x.code}`)).toEqual(['work.2.places:places']);
  });

  it('refuses more than what is left once the reports waiting for approval are counted too', () => {
    const c = { ...emptyReport(), work: [{ id: 'a', kind: 'crew' as const, workItemId: 'w1', quantity: 30, foreman: 'Ali' }, { id: 'b', kind: 'crew' as const, workItemId: 'w1', quantity: 15, foreman: 'Reza' }] };
    expect(checkReport(c, map, new Map([['w1', 40]])).map((x) => x.code)).toEqual(['over-remaining']);
    expect(checkReport(c, map, new Map([['w1', 45]]))).toEqual([]);
  });

  it('needs a cause and hours for each stoppage, and sane temperatures', () => {
    const c = { ...emptyReport(), stoppages: [{ cause: 'client' as const, hours: 0 }], conditions: { tMax: 10, tMin: 20 } };
    expect(checkReport(c, map, new Map()).map((x) => x.code)).toEqual(['hours', 'range']);
  });
});

describe('people and man-hours (legacy drHeads, one rule)', () => {
  it('counts each person once, the standard day when hours are missing, contractors by number', () => {
    const c = { ...emptyReport(),
      work: [{ id: 'a', kind: 'crew' as const, foreman: 'Ali', helpers: ['Reza', 'Ali'], hours: 10 }, { id: 'b', kind: 'subcontract' as const, subcontractor: 'Sub A', people: 4 }],
      attendance: [{ person: 'Driver' }], office: [{ person: 'Eng', status: 'P' as const, hours: 6 }, { person: 'Away', status: 'L' as const }],
      stoppages: [{ cause: 'client' as const, hours: 2.5 }] };
    expect(reportSummary(c)).toEqual({ people: 8, contractorPeople: 4, manHours: 10 + 10 + 8 + 6 + 32, stoppageHours: 2.5 });
  });

  it('drops rows left empty but keeps a row that only has a note', () => {
    const c = { ...emptyReport(), work: [{ id: 'a', kind: 'crew' as const }, { id: 'b', kind: 'crew' as const, note: 'waiting for the crane' }], attendance: [{ person: ' ' }] };
    const p = pruneReport(c);
    expect(p.work.map((w) => w.id)).toEqual(['b']);
    expect(p.attendance).toEqual([]);
  });
});

describe('progress from approved reports (legacy drApply, one combination rule)', () => {
  it('weights the works of an activity, dates the start and the finish, and completes an activity on request', () => {
    const r = progressFromReports([
      { date: '2026-02-02', content: { work: [{ id: 'a', kind: 'crew', workItemId: 'w1', quantity: 50 }], completed: [] } },
      { date: '2026-02-01', content: { work: [{ id: 'b', kind: 'crew', workItemId: 'w2', quantity: 10 }], completed: [] } },
      { date: '2026-02-05', content: { work: [{ id: 'c', kind: 'crew', workItemId: 'w3', done: true }], completed: [] } },
    ], items);
    const a1 = r.find((x) => x.activityId === A1)!; const a2 = r.find((x) => x.activityId === A2)!;
    expect(a1).toEqual({ activityId: A1, percent: 62.5, actualStart: '2026-02-01', actualFinish: null });
    expect(a2).toEqual({ activityId: A2, percent: 100, actualStart: '2026-02-05', actualFinish: '2026-02-05' });
    const done = progressFromReports([{ date: '2026-03-01', content: { work: [], completed: [A1] } }], items);
    expect(done).toEqual([{ activityId: A1, percent: 100, actualStart: '2026-03-01', actualFinish: '2026-03-01' }]);
  });

  it('audit PCX-01: a work measured by place earns nothing here, even if a line carries a quantity (project controls counts its parts)', () => {
    const keyed: SiteWorkItem[] = [{ id: 'k1', number: 'PV-01', title: 'tables', unit: 'table', quantity: 100, activityId: 'act-k', weight: 1, trackedBy: 'location' }, { id: 'q1', number: 'C-01', title: 'concrete', unit: 'm3', quantity: 100, activityId: 'act-k', weight: 1 }];
    const r = progressFromReports([{ date: '2026-02-01', content: { work: [{ id: 'a', kind: 'crew', workItemId: 'k1', quantity: 50, done: true }, { id: 'b', kind: 'crew', workItemId: 'q1', quantity: 50 }], completed: [] } }], keyed);
    /* only the quantity work counts: 50 of 100 at weight 1 of 2 = 25%; the keyed work keeps its weight in the total */
    expect(r.find((x) => x.activityId === 'act-k')).toEqual({ activityId: 'act-k', percent: 25, actualStart: '2026-02-01', actualFinish: null });
  });
  it('never goes past 100 and a partial lump work is not finished (legacy weakness 19)', () => {
    const r = progressFromReports([{ date: '2026-02-01', content: { work: [{ id: 'a', kind: 'crew', workItemId: 'w1', quantity: 500 }, { id: 'b', kind: 'crew', workItemId: 'w3', done: false }], completed: [] } }], items);
    expect(r.find((x) => x.activityId === A1)!.percent).toBe(75);
    expect(r.find((x) => x.activityId === A2)).toEqual({ activityId: A2, percent: 0, actualStart: '2026-02-01', actualFinish: null });
  });
});

describe('S-2: materials, client figures and safety', () => {
  it('balances materials: received from deliveries, consumed by works × factor, stock and what is left', () => {
    const mats = [{ id: 'm1', code: 'C30', name: 'Concrete', unit: 'm3', required: 500 }, { id: 'm2', code: 'RB', name: 'Rebar', unit: 't', required: null }, { id: 'm3', code: 'X', name: 'Unused', unit: 'u', required: 10 }];
    const works = [{ workItemId: 'w1', materials: [{ materialId: 'm1', factor: 1.02 }, { materialId: 'm2', factor: 0.08 }] }];
    const rows = materialBalance(mats, works, [
      { date: '2026-02-01', content: { work: [{ id: 'a', kind: 'crew', workItemId: 'w1', quantity: 100 }], completed: [], deliveries: [{ id: 'd', materialId: 'm1', quantity: 90 }] } },
    ]);
    expect(rows).toEqual([
      { materialId: 'm1', required: 500, received: 90, consumed: 102, stock: -12, left: 410, linked: true },
      { materialId: 'm2', required: null, received: 0, consumed: 8, stock: -8, left: null, linked: true },
      { materialId: 'm3', required: 10, received: 0, consumed: 0, stock: 0, left: 10, linked: false },
    ]);
  });

  it('takes the client figure once accepted or agreed, for progress and consumption alike', () => {
    const r = progressFromReports([{ date: '2026-02-02', content: { work: [{ id: 'a', kind: 'crew', workItemId: 'w1', quantity: 50 }], completed: [] }, overrides: { a: 40 } }], items);
    expect(r.find((x) => x.activityId === A1)!.percent).toBe(30);
  });

  it('computes LTIFR and TRIR and the days of a stoppage', () => {
    expect(safetyRates(500_000, 1, 3)).toEqual({ ltifr: 2, trir: 1.2 });
    expect(safetyRates(0, 1, 1)).toEqual({ ltifr: null, trir: null });
    expect(stoppageDays('2026-02-01', '2026-02-03', '2026-03-01')).toBe(3);
    expect(stoppageDays('2026-02-01', null, '2026-02-10')).toBe(10);
  });
});

describe('site × equipment: a line naming a machine of the register', () => {
  it('counts one machine, named once', () => {
    const c = { ...emptyReport(), equipment: [
      { name: 'EX-01', count: 1, hours: 8, machineId: 'm1' },
      { name: 'EX-01 again', count: 1, hours: 2, machineId: 'm1' },
      { name: 'CR-02', count: 2, hours: 5, machineId: 'm2' },
      { name: 'Loaders', count: 3, hours: 6 },
    ] };
    const issues = checkReport(c, new Map(), new Map()).filter((i) => i.path.startsWith('equipment'));
    expect(issues).toEqual([{ path: 'equipment.1.machineId', code: 'machine-twice' }, { path: 'equipment.2.count', code: 'machine-count' }]);
    expect(pruneReport(c).equipment[0]!.machineId).toBe('m1');
  });
});
