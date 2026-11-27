/* Microsoft Project XML (the "XML format" of MS Project, namespace http://schemas.microsoft.com/project). Read: tasks by
   OutlineLevel (summaries from the outline), Duration (ISO 8601, hours over the project's minutes per day), Milestone,
   constraints, PredecessorLink (Type 0 FF, 1 FS, 2 SF, 3 SS; LinkLag in tenths of minutes). Write: the same subset. */
import { dropSummaryLinks, isoDate, uniqueCodes, zeroToMilestone, type IoActivity, type IoConstraint, type IoRel, type IoSchedule, type IoWarning } from './model';
import { escapeXml, find, kids, parseXml, textOf } from './xml';

const TYPE_IN: Record<string, IoRel> = { '0': 'FF', '1': 'FS', '2': 'SF', '3': 'SS' };
const TYPE_OUT: Record<IoRel, string> = { FF: '0', FS: '1', SF: '2', SS: '3', FSM: '1' };
/* ConstraintType: 0 ASAP, 1 ALAP, 2 MSO, 3 MFO, 4 SNET, 5 SNLT, 6 FNET, 7 FNLT */
const CSTR_IN: Record<string, IoConstraint | null> = { '0': null, '1': 'ALAP', '2': 'MS', '3': 'MF', '4': 'SNET', '5': 'SNLT', '6': 'FNET', '7': 'FNLT' };
const CSTR_OUT: Record<IoConstraint, string> = { ALAP: '1', MS: '2', SO: '2', MF: '3', FO: '3', SNET: '4', SNLT: '5', FNET: '6', FNLT: '7' };

/* PT40H0M0S → hours */
export function isoDurationHours(v: string): number {
  const m = /P(?:(\d+(?:\.\d+)?)D)?T?(?:(\d+(?:\.\d+)?)H)?(?:(\d+(?:\.\d+)?)M)?(?:(\d+(?:\.\d+)?)S)?/.exec(v);
  if (!m) return 0;
  return Number(m[1] ?? 0) * 24 + Number(m[2] ?? 0) + Number(m[3] ?? 0) / 60 + Number(m[4] ?? 0) / 3600;
}

export function readMspXml(text: string): IoSchedule {
  const doc = parseXml(text);
  const project = find(doc, 'Project');
  if (!project) throw new Error('not-msp-xml');
  const warnings: IoWarning[] = [];
  const minutesPerDay = Number(textOf(project, 'MinutesPerDay') || 480) || 480;
  const hpd = minutesPerDay / 60;
  if (find(project, 'Calendars')) warnings.push({ code: 'calendar-not-imported' });
  const tasks = kids(find(project, 'Tasks'), 'Task').filter((t) => textOf(t, 'UID') !== '0' && textOf(t, 'IsNull') !== '1' && textOf(t, 'OutlineLevel') !== '0');
  const acts: IoActivity[] = [];
  const stack: { level: number; key: string }[] = [];
  let progress = 0;
  for (const t of tasks) {
    const uid = textOf(t, 'UID'); const level = Number(textOf(t, 'OutlineLevel') || 1);
    while (stack.length && stack[stack.length - 1]!.level >= level) stack.pop();
    const parentKey = stack[stack.length - 1]?.key ?? null;
    const mile = textOf(t, 'Milestone') === '1';
    const days = isoDurationHours(textOf(t, 'Duration')) / hpd;
    if (Number(textOf(t, 'PercentComplete') || 0) > 0) progress++;
    const ct = CSTR_IN[textOf(t, 'ConstraintType') || '0'] ?? null;
    acts.push({
      key: uid, parentKey, code: textOf(t, 'WBS') || textOf(t, 'ID') || uid, name: textOf(t, 'Name'), durationDays: mile ? 0 : Math.round(days * 100) / 100,
      milestone: mile, milestoneKind: mile ? 'finish' : undefined, constraint: ct ? { type: ct, date: isoDate(textOf(t, 'ConstraintDate')) } : null,
      predecessors: kids(t, 'PredecessorLink').map((l) => {
        const lag = Number(textOf(l, 'LinkLag') || 0) / 10 / 60 / hpd;
        return { key: textOf(l, 'PredecessorUID'), type: TYPE_IN[textOf(l, 'Type') || '1'] ?? 'FS', lagDays: Math.round(lag) };
      }),
    });
    stack.push({ level, key: uid });
  }
  const keys = new Set(acts.map((a) => a.key));
  for (const a of acts) a.predecessors = a.predecessors.filter((p) => keys.has(p.key) || (warnings.push({ code: 'unknown-predecessor', activity: a.code, reference: p.key }), false));
  if (progress) warnings.push({ code: 'progress-ignored', count: progress });
  uniqueCodes(acts, warnings); zeroToMilestone(acts, warnings); dropSummaryLinks(acts, warnings);
  return { name: textOf(project, 'Name') || textOf(project, 'Title') || undefined, start: isoDate(textOf(project, 'StartDate')) ?? undefined, activities: acts, warnings };
}

export function writeMspXml(x: { schedule: IoSchedule; projectName: string; dates?: Map<string, { start: string; finish: string }>; hoursPerDay?: number }): string {
  const h = x.hoursPerDay ?? 8;
  const acts = x.schedule.activities;
  const parents = new Set(acts.map((a) => a.parentKey).filter(Boolean) as string[]);
  const level = new Map<string, number>(); for (const a of acts) level.set(a.key, a.parentKey ? (level.get(a.parentKey) ?? 0) + 1 : 1);
  const uid = new Map(acts.map((a, i) => [a.key, i + 1]));
  const start = x.schedule.start ?? new Date().toISOString().slice(0, 10);
  const el = (n: string, v: string | number) => `<${n}>${escapeXml(String(v))}</${n}>`;
  const tasks = acts.map((a, i) => {
    const d = x.dates?.get(a.key);
    const hours = a.milestone || parents.has(a.key) ? 0 : a.durationDays * h;
    return ['<Task>', el('UID', uid.get(a.key)!), el('ID', i + 1), el('Name', a.name), el('WBS', a.code), el('OutlineLevel', level.get(a.key)!),
      el('Summary', parents.has(a.key) ? 1 : 0), el('Milestone', a.milestone ? 1 : 0), el('Duration', `PT${hours}H0M0S`), el('DurationFormat', 7),
      d ? el('Start', `${d.start}T08:00:00`) : '', d ? el('Finish', `${d.finish}T${String(8 + h).padStart(2, '0')}:00:00`) : '',
      a.constraint ? el('ConstraintType', CSTR_OUT[a.constraint.type]) : el('ConstraintType', 0), a.constraint?.date ? el('ConstraintDate', `${a.constraint.date}T08:00:00`) : '',
      ...a.predecessors.filter((p) => uid.has(p.key)).map((p) => `<PredecessorLink>${el('PredecessorUID', uid.get(p.key)!)}${el('Type', TYPE_OUT[p.type])}${el('LinkLag', p.lagDays * h * 60 * 10)}${el('LagFormat', 7)}</PredecessorLink>`),
      '</Task>'].join('');
  });
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Project xmlns="http://schemas.microsoft.com/project">${el('Name', x.projectName)}${el('StartDate', `${start}T08:00:00`)}${el('MinutesPerDay', h * 60)}<Tasks>${tasks.join('')}</Tasks></Project>\n`;
}
