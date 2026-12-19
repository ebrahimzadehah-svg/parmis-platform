/* Schedule exchange (PC-2): P6 XER, MS Project XML, Excel (.xlsx) and CSV read into one model and are written back;
   every imported schedule is checked with the same validation and engine as the server. Synthetic data only. */
import { describe, expect, it } from 'vitest';
import {
  buildFromTable, calculateSchedule, guessMapping, parseCsv, parseDuration, readMspXml, readXer, readXlsx, scheduleToRows, toCsv, unzip, writeMspXml, writeXer, writeXlsx,
  type IoSchedule, type ScheduleActivity,
} from '../src';

const sample: IoSchedule = {
  start: '2026-01-10', calendar: 'fri', holidays: ['2026-03-21'], warnings: [],
  activities: [
    { key: 'w1', parentKey: null, code: 'W1', name: 'Engineering', durationDays: 0, milestone: false, predecessors: [] },
    { key: 'a1', parentKey: 'w1', code: 'A10', name: 'Basic design', durationDays: 10, milestone: false, predecessors: [] },
    { key: 'a2', parentKey: 'w1', code: 'A20', name: 'Detailed design', durationDays: 20, milestone: false, predecessors: [{ key: 'a1', type: 'FS', lagDays: 0 }] },
    { key: 'a3', parentKey: 'w1', code: 'A30', name: 'Instrument design', durationDays: 15, milestone: false, predecessors: [{ key: 'a2', type: 'SS', lagDays: 5 }] },
    { key: 'm1', parentKey: null, code: 'M1', name: 'Design complete', durationDays: 0, milestone: true, milestoneKind: 'finish', predecessors: [{ key: 'a2', type: 'FS', lagDays: 0 }, { key: 'a3', type: 'FF', lagDays: 2 }], constraint: { type: 'FNLT', date: '2026-04-30' } },
  ],
};
const shape = (s: IoSchedule) => s.activities.map((a) => {
  const code = new Map(s.activities.map((x) => [x.key, x.code]));
  return { code: a.code, name: a.name, parent: a.parentKey ? code.get(a.parentKey) : null, dur: a.milestone ? 0 : a.durationDays, mile: a.milestone, preds: a.predecessors.map((p) => `${code.get(p.key)}${p.type}${p.lagDays}`) };
});
const engine = (s: IoSchedule) => calculateSchedule({
  start: s.start ?? '2026-01-10', calendar: { mode: 'fri', holidays: [] },
  activities: s.activities.map((a): ScheduleActivity => ({ id: a.key, name: a.name, parentId: a.parentKey, durationDays: a.durationDays, milestone: a.milestone, milestoneKind: a.milestoneKind, predecessors: a.predecessors.map((p) => ({ id: p.key, type: p.type, lagDays: p.lagDays })), constraint: a.constraint ?? null })),
});

describe('Primavera P6 XER', () => {
  it('round trip keeps WBS, activities, durations, milestones, relationships and constraints', () => {
    const xer = writeXer({ schedule: sample, projectCode: 'RF-2041', projectName: 'Revamp', exportedAt: new Date('2026-11-27T00:00:00Z') });
    expect(xer.startsWith('ERMHDR')).toBe(true);
    expect(xer).toContain('%T\tTASKPRED');
    const back = readXer(xer);
    expect(shape(back)).toEqual(shape(sample));
    expect(back.activities.find((a) => a.code === 'M1')!.constraint).toEqual({ type: 'FNLT', date: '2026-04-30' });
    /* F-014: the calendar is imported now: Friday off, the holiday kept */
    expect(back.warnings.some((w) => w.code === 'calendar-not-imported')).toBe(false);
    expect(back.workdays).toEqual([1, 2, 3, 4, 6, 7]);
    expect(back.holidays).toEqual(['2026-03-21']);
    expect(engine(back).ok).toBe(true);
  });
  it('reads hours per day from the calendar and turns zero-duration tasks into milestones (D-02)', () => {
    const xer = ['ERMHDR\t20.12', '%T\tCALENDAR', '%F\tclndr_id\tday_hr_cnt', '%R\t1\t10', '%T\tPROJECT', '%F\tproj_id\tproj_short_name\tplan_start_date', '%R\t1\tX\t2026-02-01 08:00',
      '%T\tPROJWBS', '%F\twbs_id\tproj_id\tproj_node_flag\twbs_short_name\twbs_name\tparent_wbs_id\tseq_num', '%R\t1\t1\tY\tX\tX\t\t0',
      '%T\tTASK', '%F\ttask_id\tproj_id\twbs_id\tclndr_id\ttask_type\ttask_code\ttask_name\ttarget_drtn_hr_cnt\tphys_complete_pct',
      '%R\t11\t1\t1\t1\tTT_Task\tT1\tPour\t50\t40', '%R\t12\t1\t1\t1\tTT_Task\tT2\tCheck\t0\t0',
      '%T\tTASKPRED', '%F\ttask_pred_id\ttask_id\tpred_task_id\tpred_type\tlag_hr_cnt', '%R\t1\t12\t11\tPR_FS\t20', '%R\t2\t12\t99\tPR_FS\t0', '%E'].join('\r\n');
    const s = readXer(xer);
    expect(s.start).toBe('2026-02-01');
    expect(s.activities[0]!.durationDays).toBe(5);
    expect(s.activities[1]!.milestone).toBe(true);
    expect(s.activities[1]!.predecessors).toEqual([{ key: 'task:11', type: 'FS', lagDays: 2 }]);
    expect(s.warnings.map((w) => w.code)).toEqual(expect.arrayContaining(['zero-duration-made-milestone', 'unknown-predecessor', 'progress-ignored']));
  });
});

describe('MS Project XML', () => {
  it('round trip keeps the outline, durations, links with lags and constraints', () => {
    const xml = writeMspXml({ schedule: sample, projectName: 'Revamp & <test>' });
    expect(xml).toContain('Revamp &amp; &lt;test&gt;');
    const back = readMspXml(xml);
    expect(back.name).toBe('Revamp & <test>');
    expect(shape(back)).toEqual(shape(sample));
    expect(engine(back).ok).toBe(true);
  });
  it('refuses a file that is not MS Project XML and never resolves entities from outside', () => {
    expect(() => readMspXml('<html><body/></html>')).toThrow('not-msp-xml');
    const xxe = '<?xml version="1.0"?><!DOCTYPE p [<!ENTITY x SYSTEM "file:///etc/passwd">]><Project><Name>&x;</Name><Tasks/></Project>';
    expect(readMspXml(xxe).name).toBe('&x;');
  });
});

describe('Excel and CSV tables', () => {
  it('guesses columns in English, Persian and French', () => {
    expect(guessMapping(['Activity ID', 'Activity Name', 'Original Duration', 'Predecessors'])).toEqual(['code', 'name', 'duration', 'predecessors']);
    expect(guessMapping(['کد', 'شرح فعالیت', 'مدت', 'پیش‌نیاز', 'سطح'])).toEqual(['code', 'name', 'duration', 'predecessors', 'level']);
    expect(guessMapping(['Code', 'Nom de la tâche', 'Durée', 'Prédécesseurs', 'Jalon'])).toEqual(['code', 'name', 'duration', 'predecessors', 'milestone']);
  });
  it('parses durations with units and Persian digits', () => {
    expect(parseDuration('۵ روز')).toBe(5);
    expect(parseDuration('40h')).toBe(5);
    expect(parseDuration('2w', 6)).toBe(12);
    expect(parseDuration('abc')).toBeNull();
  });
  it('builds the WBS from levels, links by code or row number, warns about unknown references', () => {
    const csv = 'Level,Code,Name,Duration,Predecessors,Milestone\n1,W1,Works,,,\n2,A10,Excavation,6,,\n2,A20,Foundations,8,A10,\n2,A30,Steel,15,"3FS+2, ZZ",\n1,M1,Handover,0,A30,yes\n';
    const s = buildFromTable({ rows: parseCsv(csv), mapping: guessMapping(parseCsv(csv)[0]!), headerRow: true });
    expect(shape(s)).toEqual([
      { code: 'W1', name: 'Works', parent: null, dur: 0, mile: false, preds: [] },
      { code: 'A10', name: 'Excavation', parent: 'W1', dur: 6, mile: false, preds: [] },
      { code: 'A20', name: 'Foundations', parent: 'W1', dur: 8, mile: false, preds: ['A10FS0'] },
      { code: 'A30', name: 'Steel', parent: 'W1', dur: 15, mile: false, preds: ['A20FS2'] },
      { code: 'M1', name: 'Handover', parent: null, dur: 0, mile: true, preds: ['A30FS0'] },
    ]);
    expect(s.warnings).toContainEqual({ code: 'unknown-predecessor', activity: 'A30', reference: 'ZZ' });
    expect(engine(s).ok).toBe(true);
  });
  it('builds the hierarchy from a dotted WBS code or from indentation', () => {
    const byWbs = buildFromTable({ rows: [['WBS', 'Name', 'Duration'], ['1', 'Phase', ''], ['1.1', 'Task a', '3'], ['1.2', 'Task b', '4'], ['2', 'Other', '2']], mapping: ['wbs', 'name', 'duration'], headerRow: true });
    expect(shape(byWbs).map((x) => x.parent)).toEqual([null, '1', '1', null]);
    const byIndent = buildFromTable({ rows: [['Phase', ''], ['  Task a', '3'], ['  Task b', '4']], mapping: ['name', 'duration'], headerRow: false });
    expect(shape(byIndent).map((x) => x.parent)).toEqual([null, 'R1', 'R1']);
  });
  it('CSV keeps quotes, commas and line breaks; the export reads back', () => {
    const rows = scheduleToRows(sample, { code: 'Code', name: 'Name', level: 'Level', duration: 'Duration', milestone: 'Milestone', predecessors: 'Predecessors', start: 'Start', finish: 'Finish', float: 'Float' });
    const csv = toCsv(rows);
    const back = buildFromTable({ rows: parseCsv(csv), mapping: guessMapping(parseCsv(csv)[0]!), headerRow: true });
    expect(shape(back)).toEqual(shape(sample).map((x) => ({ ...x })));
  });
});

describe('xlsx without a library', () => {
  it('writes a workbook that reads back with the same cells (two sheets, RTL, numbers and text)', async () => {
    const book = writeXlsx([{ name: 'برنامه', rtl: true, rows: [['کد', 'نام', 'مدت'], ['A10', 'خاکبرداری "الف"', 6], ['A20', 'a & b < c', 8.5]] }, { name: 'Second', rows: [['x']] }]);
    const files = await unzip(book);
    expect([...files.keys()]).toContain('xl/worksheets/sheet1.xml');
    const r = await readXlsx(book);
    expect(r.sheets).toEqual(['برنامه', 'Second']);
    expect(r.rows).toEqual([['کد', 'نام', 'مدت'], ['A10', 'خاکبرداری "الف"', '6'], ['A20', 'a & b < c', '8.5']]);
    expect((await readXlsx(book, 'Second')).rows).toEqual([['x']]);
  });
  it('reads deflated entries (as Excel writes them)', async () => {
    const xml = '<?xml version="1.0"?><sst><si><t>Hello</t></si></sst>';
    const cs = new CompressionStream('deflate-raw');
    const deflated = new Uint8Array(await new Response(new Blob([new TextEncoder().encode(xml)]).stream().pipeThrough(cs)).arrayBuffer());
    /* hand-built archive with one deflated entry */
    const name = new TextEncoder().encode('xl/sharedStrings.xml');
    const { crc32 } = await import('../src/io/xlsx');
    const crc = crc32(new TextEncoder().encode(xml)); const size = new TextEncoder().encode(xml).length;
    const le = (n: number, b: number) => Array.from({ length: b }, (_, i) => (n >>> (8 * i)) & 0xff);
    const local = [...le(0x04034b50, 4), ...le(20, 2), ...le(0, 2), ...le(8, 2), ...le(0, 4), ...le(crc, 4), ...le(deflated.length, 4), ...le(size, 4), ...le(name.length, 2), ...le(0, 2), ...name];
    const central = [...le(0x02014b50, 4), ...le(20, 2), ...le(20, 2), ...le(0, 2), ...le(8, 2), ...le(0, 4), ...le(crc, 4), ...le(deflated.length, 4), ...le(size, 4), ...le(name.length, 2), ...le(0, 2), ...le(0, 2), ...le(0, 2), ...le(0, 2), ...le(0, 4), ...le(0, 4), ...name];
    const end = [...le(0x06054b50, 4), ...le(0, 4), ...le(1, 2), ...le(1, 2), ...le(central.length, 4), ...le(local.length + deflated.length, 4), ...le(0, 2)];
    const files = await unzip(new Uint8Array([...local, ...deflated, ...central, ...end]));
    expect(new TextDecoder().decode(files.get('xl/sharedStrings.xml'))).toBe(xml);
  });
});

describe('calendars in exchange (F-014)', () => {
  const withCals: IoSchedule = { ...sample, workdays: [6, 7, 1, 2, 3], holidays: ['2026-03-21', '2026-03-22'], calendars: [{ key: 'c247', name: '24/7 curing', workdays: [1, 2, 3, 4, 5, 6, 7], holidays: [] }],
    activities: sample.activities.map((a) => (a.key === 'a3' ? { ...a, calendarKey: 'c247' } : a)) };
  it('P6 XER keeps the project week, its holidays, the named calendars and which activity uses which', () => {
    const xer = writeXer({ schedule: withCals, projectCode: 'RF', projectName: 'R' });
    /* DEF-237: holidays are written as P6 writes them, (0||n(d|serial)()), with the serial from 1899-12-30 */
    expect(xer).toContain(`(0||0(d|${Math.round((Date.parse('2026-03-21T00:00:00Z') - Date.parse('1899-12-30T00:00:00Z')) / 86_400_000)})())`);
    const back = readXer(xer);
    expect(back.workdays).toEqual([1, 2, 3, 6, 7]);
    expect(back.holidays).toEqual(['2026-03-21', '2026-03-22']);
    expect(back.calendars?.map((c) => [c.name, c.workdays])).toEqual([['24/7 curing', [1, 2, 3, 4, 5, 6, 7]]]);
    expect(back.activities.find((a) => a.code === 'A30')!.calendarKey).toBe(back.calendars![0]!.key);
    expect(back.activities.find((a) => a.code === 'A20')!.calendarKey ?? null).toBeNull();
  });
  it('MS Project XML keeps them too', () => {
    const back = readMspXml(writeMspXml({ schedule: withCals, projectName: 'R' }));
    expect(back.workdays).toEqual([1, 2, 3, 6, 7]);
    expect(back.holidays).toEqual(['2026-03-21', '2026-03-22']);
    expect(back.calendars?.[0]?.name).toBe('24/7 curing');
    expect(back.activities.find((a) => a.code === 'A30')!.calendarKey).toBe(back.calendars![0]!.key);
  });
  it('days of the week: ISO in PAX, Sunday first in P6 and MS Project', async () => {
    const { isoToP6Day, p6ToIsoDay, readClndrData, writeClndrData } = await import('../src');
    expect([1, 7].map(isoToP6Day)).toEqual([2, 1]);
    expect([1, 7].map(p6ToIsoDay)).toEqual([7, 6]);
    expect(readClndrData(writeClndrData([1, 2, 3, 4, 6, 7], ['2027-01-01'], 8))).toEqual({ workdays: [1, 2, 3, 4, 6, 7], holidays: ['2027-01-01'] });
  });
});
