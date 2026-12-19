/* Calendars in schedule exchange (F-014; legacy x15 xXer wrote calendars, PAX PC-2 wrote one): the project week and
   holidays and the named activity calendars, written to and read from P6 XER clndr_data and MS Project XML Calendars.
   Days of the week: PAX uses ISO 8601 (1 Monday … 7 Sunday); P6 and MS Project count 1 Sunday … 7 Saturday. P6 dates
   are day numbers from 1899-12-30 (the spreadsheet epoch). Pure rules. */

export interface IoCalendar { key: string; name: string; workdays: number[]; holidays: string[] }

export const isoToP6Day = (iso: number) => (iso % 7) + 1;
export const p6ToIsoDay = (p6: number) => (p6 === 1 ? 7 : p6 - 1);
const EPOCH = Date.parse('1899-12-30T00:00:00Z');
export const p6Serial = (iso: string) => Math.round((Date.parse(`${iso}T00:00:00Z`) - EPOCH) / 86_400_000);
export const p6Date = (serial: number) => new Date(EPOCH + serial * 86_400_000).toISOString().slice(0, 10);

/* the workdays of the legacy modes, ISO days */
export const modeWorkdays = (mode: 'all' | 'fri' | 'thufri' | undefined): number[] => (mode === 'all' ? [1, 2, 3, 4, 5, 6, 7] : mode === 'thufri' ? [1, 2, 3, 6, 7] : [1, 2, 3, 4, 6, 7]);

/* P6 clndr_data: days of the week with working hours, and the exceptions (holidays) */
export function writeClndrData(workdays: readonly number[], holidays: readonly string[], hoursPerDay: number): string {
  const end = String(8 + hoursPerDay).padStart(2, '0');
  const days = [1, 2, 3, 4, 5, 6, 7].map((p6) => `(0||${p6}()(${workdays.includes(p6ToIsoDay(p6)) ? `(0||0(s|08:00|f|${end}:00)())` : ''}))`).join('');
  const exc = holidays.map((d, i) => `(0||${i}(d|${p6Serial(d)})())`).join('');
  return `(0||CalendarData()((0||DaysOfWeek()(${days}))(0||Exceptions()(${exc}))))`;
}

export function readClndrData(data: string): { workdays: number[]; holidays: string[] } | null {
  if (!data || !/DaysOfWeek/.test(data)) return null;
  const dow = data.slice(data.indexOf('DaysOfWeek'), data.includes('Exceptions') ? data.indexOf('Exceptions') : undefined);
  const workdays: number[] = [];
  /* each day: (0||<n>()(…)); a working day has its periods inside, a day off is empty: (0||<n>()()) */
  for (let n = 1; n <= 7; n++) {
    const at = dow.indexOf(`(0||${n}()(`);
    if (at >= 0 && dow[at + `(0||${n}()(`.length] === '(') workdays.push(p6ToIsoDay(n));
  }
  let m: RegExpExecArray | null;
  const holidays: string[] = [];
  const exc = data.includes('Exceptions') ? data.slice(data.indexOf('Exceptions')) : '';
  /* (0||0(d|45000)()) — or the older PAX form (0||45000()()) */
  const ex = /\(0\|\|\d+\(d\|(\d{4,6})\)\(\)\)|\(0\|\|(\d{5})\(\)\(\)\)/g;
  while ((m = ex.exec(exc))) holidays.push(p6Date(Number(m[1] ?? m[2])));
  return { workdays: [...new Set(workdays)].sort(), holidays: [...new Set(holidays)].sort() };
}
