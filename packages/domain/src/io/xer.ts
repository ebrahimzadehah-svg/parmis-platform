/* Primavera P6 XER (tab-separated tables: %T table, %F fields, %R rows, %E end). Read: PROJECT, CALENDAR, PROJWBS,
   TASK, TASKPRED; WBS nodes become summaries, tasks become activities under their WBS node. Write: a minimal project
   with its calendars (F-014: the project week and holidays, and the named activity calendars), the WBS from the summaries, tasks and relationships (legacy x15 xXer, rewritten at line ~47950).
   Durations in XER are hours: hours per day come from the calendar (day_hr_cnt, default 8). */
import { dropSummaryLinks, isoDate, uniqueCodes, zeroToMilestone, type IoActivity, type IoConstraint, type IoRel, type IoSchedule, type IoWarning } from './model';
import { modeWorkdays, readClndrData, writeClndrData, type IoCalendar } from './calendars';

type Table = { fields: string[]; rows: Record<string, string>[] };

export function parseXerTables(text: string): Map<string, Table> {
  const tables = new Map<string, Table>();
  let cur: Table | null = null;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/\r$/, '');
    const parts = line.split('\t');
    if (parts[0] === '%T') { cur = { fields: [], rows: [] }; tables.set(parts[1]!.trim(), cur); }
    else if (parts[0] === '%F' && cur) cur.fields = parts.slice(1);
    else if (parts[0] === '%R' && cur) { const row: Record<string, string> = {}; cur.fields.forEach((f, i) => { row[f] = parts[i + 1] ?? ''; }); cur.rows.push(row); }
  }
  return tables;
}

const REL_IN: Record<string, IoRel> = { PR_FS: 'FS', PR_SS: 'SS', PR_FF: 'FF', PR_SF: 'SF' };
const CSTR_IN: Record<string, IoConstraint> = {
  CS_MSOA: 'SNET', CS_MSOB: 'SNLT', CS_MSO: 'SO', CS_MEOA: 'FNET', CS_MEOB: 'FNLT', CS_MEO: 'FO', CS_MANDSTART: 'MS', CS_MANDFIN: 'MF', CS_ALAP: 'ALAP',
};

export function readXer(text: string, projectIndex = 0): IoSchedule {
  const t = parseXerTables(text);
  const warnings: IoWarning[] = [];
  const project = t.get('PROJECT')?.rows[projectIndex];
  const projId = project?.proj_id;
  const inProj = (r: Record<string, string>) => !projId || r.proj_id === projId;
  const cal = t.get('CALENDAR')?.rows ?? [];
  const hpd = (clndrId?: string) => Number(cal.find((c) => c.clndr_id === clndrId)?.day_hr_cnt || cal[0]?.day_hr_cnt || 8) || 8;
  /* F-014: the project calendar (the project's, else the default one) and the calendars the tasks name */
  const projCal = cal.find((c) => c.clndr_id === project?.clndr_id) ?? cal.find((c) => c.default_flag === 'Y') ?? cal[0];
  const projData = projCal ? readClndrData(projCal.clndr_data ?? '') : null;
  if (cal.length && !projData) warnings.push({ code: 'calendar-not-imported' });
  const calendars: IoCalendar[] = [];
  const calKey = (id: string | undefined) => {
    if (!id || id === projCal?.clndr_id) return null;
    if (calendars.some((c) => c.key === `cal:${id}`)) return `cal:${id}`;
    const row = cal.find((c) => c.clndr_id === id); const d = row ? readClndrData(row.clndr_data ?? '') : null;
    if (!row || !d) return null;
    calendars.push({ key: `cal:${id}`, name: row.clndr_name || `Calendar ${id}`, ...d });
    return `cal:${id}`;
  };

  const wbs = (t.get('PROJWBS')?.rows ?? []).filter(inProj);
  const root = wbs.find((w) => w.proj_node_flag === 'Y');
  const acts: IoActivity[] = [];
  const wbsKey = (id: string) => `wbs:${id}`;
  /* WBS nodes in tree order (parents first), the project node itself is not a row */
  const children = new Map<string, Record<string, string>[]>();
  for (const w of wbs) if (w !== root) children.set(w.parent_wbs_id ?? '', [...(children.get(w.parent_wbs_id ?? '') ?? []), w]);
  for (const list of children.values()) list.sort((a, b) => Number(a.seq_num || 0) - Number(b.seq_num || 0));
  const tasks = (t.get('TASK')?.rows ?? []).filter(inProj);
  const byWbs = new Map<string, Record<string, string>[]>();
  for (const k of tasks) byWbs.set(k.wbs_id ?? '', [...(byWbs.get(k.wbs_id ?? '') ?? []), k]);
  let progress = 0;
  const pushTasks = (wbsId: string, parentKey: string | null) => {
    for (const k of byWbs.get(wbsId) ?? []) {
      const h = hpd(k.clndr_id);
      const mile = k.task_type === 'TT_Mile' || k.task_type === 'TT_FinMile';
      const dur = Number(k.target_drtn_hr_cnt || k.remain_drtn_hr_cnt || 0) / h;
      if (Number(k.phys_complete_pct || 0) > 0 || k.status_code === 'TK_Active' || k.status_code === 'TK_Complete') progress++;
      const c = CSTR_IN[k.cstr_type ?? ''];
      acts.push({
        key: `task:${k.task_id}`, parentKey, code: k.task_code || k.task_id!, name: k.task_name || k.task_code || '', durationDays: mile ? 0 : Math.max(0, Math.round(dur * 100) / 100),
        milestone: mile, milestoneKind: k.task_type === 'TT_Mile' ? 'start' : mile ? 'finish' : undefined,
        constraint: c ? { type: c, date: isoDate(k.cstr_date) } : null, predecessors: [], calendarKey: calKey(k.clndr_id),
      });
    }
  };
  const walk = (parentId: string, parentKey: string | null) => {
    for (const w of children.get(parentId) ?? []) {
      acts.push({ key: wbsKey(w.wbs_id!), parentKey, code: w.wbs_short_name || w.wbs_id!, name: w.wbs_name || w.wbs_short_name || '', durationDays: 0, milestone: false, predecessors: [] });
      walk(w.wbs_id!, wbsKey(w.wbs_id!));
      pushTasks(w.wbs_id!, wbsKey(w.wbs_id!));
    }
  };
  if (root) { walk(root.wbs_id!, null); pushTasks(root.wbs_id!, null); }
  else { walk('', null); }
  /* tasks whose WBS was not found */
  const placed = new Set(acts.map((a) => a.key));
  for (const k of tasks) if (!placed.has(`task:${k.task_id}`)) { byWbs.set('__orphans', [k]); pushTasks('__orphans', null); }
  /* a WBS node without any task inside is still a summary only if it has children; otherwise drop it */
  const hasChild = new Set(acts.map((a) => a.parentKey).filter(Boolean) as string[]);
  const kept = acts.filter((a) => !a.key.startsWith('wbs:') || hasChild.has(a.key));

  const byKey = new Map(kept.map((a) => [a.key, a]));
  for (const p of t.get('TASKPRED')?.rows ?? []) {
    const succ = byKey.get(`task:${p.task_id}`); const pred = `task:${p.pred_task_id}`;
    if (!succ) continue;
    if (!byKey.has(pred)) { warnings.push({ code: 'unknown-predecessor', activity: succ.code, reference: p.pred_task_id ?? '' }); continue; }
    const h = hpd(tasks.find((x) => x.task_id === p.task_id)?.clndr_id);
    const lag = Number(p.lag_hr_cnt || 0) / h;
    if (!Number.isInteger(lag)) warnings.push({ code: 'lag-rounded', activity: succ.code });
    succ.predecessors.push({ key: pred, type: REL_IN[p.pred_type ?? ''] ?? 'FS', lagDays: Math.round(lag) });
  }
  if (progress) warnings.push({ code: 'progress-ignored', count: progress });
  const res = (t.get('TASKRSRC')?.rows ?? []).filter(inProj).length;
  if (res) warnings.push({ code: 'resources-ignored', count: res });
  uniqueCodes(kept, warnings); zeroToMilestone(kept, warnings); dropSummaryLinks(kept, warnings);
  return { name: project?.proj_short_name, start: isoDate(project?.plan_start_date) ?? undefined, activities: kept, warnings,
    ...(projData ? { workdays: projData.workdays, holidays: projData.holidays } : {}), ...(calendars.length ? { calendars } : {}) };
}

/* ---------------------------------------------------------------- write */

const REL_OUT: Record<IoRel, string> = { FS: 'PR_FS', SS: 'PR_SS', FF: 'PR_FF', SF: 'PR_SF', FSM: 'PR_FS' };
const CSTR_OUT: Record<IoConstraint, string> = {
  SNET: 'CS_MSOA', SNLT: 'CS_MSOB', SO: 'CS_MSO', FNET: 'CS_MEOA', FNLT: 'CS_MEOB', FO: 'CS_MEO', MS: 'CS_MANDSTART', MF: 'CS_MANDFIN', ALAP: 'CS_ALAP',
};

export interface XerExport { schedule: IoSchedule; projectCode: string; projectName: string; dates?: Map<string, { start: string; finish: string }>; exportedAt?: Date; hoursPerDay?: number }

export function writeXer(x: XerExport): string {
  const h = x.hoursPerDay ?? 8;
  const at = (x.exportedAt ?? new Date()).toISOString().slice(0, 10);
  const lines: string[] = [`ERMHDR\t22.12\t${at}\tProject\tPAX\tPAX\tdbxDatabaseNoName\tProject Management\tUSD`];
  const table = (name: string, fields: string[], rows: (string | number | null)[][]) => {
    lines.push(`%T\t${name}`, `%F\t${fields.join('\t')}`);
    for (const r of rows) lines.push(`%R\t${r.map((v) => (v === null || v === undefined ? '' : String(v).replace(/[\t\r\n]+/g, ' '))).join('\t')}`);
  };
  const start = x.schedule.start ?? at;
  /* F-014: the project calendar (its week and holidays) and every named activity calendar */
  const workdays = x.schedule.workdays?.length ? x.schedule.workdays : modeWorkdays(x.schedule.calendar);
  const cals = x.schedule.calendars ?? [];
  const calId = new Map(cals.map((c, i) => [c.key, i + 2]));
  table('PROJECT', ['proj_id', 'proj_short_name', 'plan_start_date', 'clndr_id', 'def_duration_type', 'def_task_type', 'task_code_base', 'task_code_step'], [[1, x.projectCode, `${start} 08:00`, 1, 'DT_FixedDUR2', 'TT_Task', 1000, 10]]);
  table('CALENDAR', ['clndr_id', 'default_flag', 'clndr_name', 'proj_id', 'base_clndr_id', 'clndr_type', 'day_hr_cnt', 'week_hr_cnt', 'clndr_data'], [
    [1, 'Y', x.projectCode || 'PAX', '', '', 'CA_Base', h, h * workdays.length, writeClndrData(workdays, x.schedule.holidays ?? [], h)],
    ...cals.map((c) => [calId.get(c.key)!, 'N', c.name, 1, '', 'CA_Project', h, h * c.workdays.length, writeClndrData(c.workdays, c.holidays, h)]),
  ]);
  const acts = x.schedule.activities;
  const parents = new Set(acts.map((a) => a.parentKey).filter(Boolean) as string[]);
  const wbsId = new Map<string, number>(); const taskId = new Map<string, number>();
  let n = 2; for (const a of acts) if (parents.has(a.key)) wbsId.set(a.key, n++);
  let k = 1; for (const a of acts) if (!parents.has(a.key)) taskId.set(a.key, k++);
  table('PROJWBS', ['wbs_id', 'proj_id', 'seq_num', 'proj_node_flag', 'wbs_short_name', 'wbs_name', 'parent_wbs_id', 'status_code'], [
    [1, 1, 0, 'Y', x.projectCode, x.projectName, '', 'WS_Open'],
    ...acts.filter((a) => parents.has(a.key)).map((a, i) => [wbsId.get(a.key)!, 1, i + 1, 'N', a.code, a.name, a.parentKey ? wbsId.get(a.parentKey)! : 1, 'WS_Open']),
  ]);
  const fmtD = (d?: string) => (d ? `${d} 08:00` : '');
  table('TASK', ['task_id', 'proj_id', 'wbs_id', 'clndr_id', 'task_type', 'duration_type', 'status_code', 'task_code', 'task_name', 'target_drtn_hr_cnt', 'remain_drtn_hr_cnt', 'cstr_type', 'cstr_date', 'early_start_date', 'early_end_date', 'target_start_date', 'target_end_date'],
    acts.filter((a) => !parents.has(a.key)).map((a) => {
      const dt = x.dates?.get(a.key);
      return [taskId.get(a.key)!, 1, a.parentKey ? wbsId.get(a.parentKey)! : 1, (a.calendarKey && calId.get(a.calendarKey)) || 1, a.milestone ? (a.milestoneKind === 'start' ? 'TT_Mile' : 'TT_FinMile') : 'TT_Task', 'DT_FixedDUR2', 'TK_NotStart',
        a.code, a.name, a.milestone ? 0 : a.durationDays * h, a.milestone ? 0 : a.durationDays * h, a.constraint ? CSTR_OUT[a.constraint.type] : '', a.constraint?.date ? `${a.constraint.date} 08:00` : '',
        fmtD(dt?.start), fmtD(dt?.finish), fmtD(dt?.start), fmtD(dt?.finish)];
    }));
  let r = 1;
  table('TASKPRED', ['task_pred_id', 'task_id', 'pred_task_id', 'proj_id', 'pred_proj_id', 'pred_type', 'lag_hr_cnt'],
    acts.filter((a) => !parents.has(a.key)).flatMap((a) => a.predecessors.filter((p) => taskId.has(p.key)).map((p) => [r++, taskId.get(a.key)!, taskId.get(p.key)!, 1, 1, REL_OUT[p.type], p.type === 'FSM' ? p.lagDays * 22 * h : p.lagDays * h])));
  lines.push('%E');
  return `${lines.join('\r\n')}\r\n`;
}
