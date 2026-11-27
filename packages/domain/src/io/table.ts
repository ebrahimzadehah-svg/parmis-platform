/* Schedules from and to tables (Excel sheets, CSV, a block pasted from Excel). Columns are matched by their header in
   English, French or Persian (and the names P6 and MS Project use when they export to Excel); the person can change the
   matching before anything is imported (legacy xlsimp.js matched automatically only). Hierarchy comes from an outline
   level, a dotted WBS code or the indentation of the name; predecessors use the same text as the grid ("A10, A20SS+2"),
   by code or by row number. Persian and Arabic digits are accepted. */
import { dropSummaryLinks, uniqueCodes, zeroToMilestone, type IoActivity, type IoRel, type IoSchedule, type IoWarning } from './model';

export type Field = 'code' | 'name' | 'duration' | 'level' | 'wbs' | 'predecessors' | 'milestone' | 'start' | 'finish' | 'percent' | 'ignore';
export const FIELDS: Field[] = ['code', 'name', 'duration', 'level', 'wbs', 'predecessors', 'milestone', 'start', 'finish', 'percent', 'ignore'];

export const latinDigits = (s: string) => s.replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0)).replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660)).replace(/٫/g, '.').replace(/٬/g, '');

/* RFC 4180 CSV with the delimiter guessed from the first line (comma, semicolon, tab) */
export function parseCsv(text: string): string[][] {
  const src = text.replace(/^﻿/, '');
  const first = src.split(/\r?\n/, 1)[0] ?? '';
  const delim = [',', ';', '\t'].map((d) => [d, first.split(d).length] as const).sort((a, b) => b[1] - a[1])[0]![0];
  const rows: string[][] = []; let row: string[] = []; let cell = ''; let q = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i]!;
    if (q) { if (ch === '"') { if (src[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += ch; continue; }
    if (ch === '"') q = true;
    else if (ch === delim) { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && src[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += ch;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((c) => c.trim() !== ''));
}

export function toCsv(rows: (string | number | null)[][]): string {
  const esc = (v: string | number | null) => { const s = v === null || v === undefined ? '' : String(v); return /[",;\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  return `﻿${rows.map((r) => r.map(esc).join(',')).join('\r\n')}\r\n`;
}

const SYN: Record<Exclude<Field, 'ignore'>, string[]> = {
  code: ['code', 'id', 'activity id', 'task id', 'task code', 'activity code', 'unique id', 'کد', 'شناسه', 'کد فعالیت', 'identifiant', 'code activité'],
  name: ['name', 'activity name', 'task name', 'description', 'title', 'نام', 'شرح', 'عنوان', 'نام فعالیت', 'شرح فعالیت', 'nom', 'nom de la tâche', 'libellé', 'activité'],
  duration: ['duration', 'original duration', 'planned duration', 'dur', 'days', 'مدت', 'مدت (روز)', 'روز', 'durée', 'durée (j)'],
  level: ['level', 'outline level', 'indent', 'سطح', 'niveau', 'niveau hiérarchique'],
  wbs: ['wbs', 'wbs code', 'outline number', 'کد wbs', 'شکست کار', 'ساختار شکست', 'otp', 'code otp'],
  predecessors: ['predecessors', 'predecessor', 'preds', 'پیش‌نیاز', 'پیش نیاز', 'پیش‌نیازها', 'پیشنیاز', 'prédécesseurs', 'antécédents'],
  milestone: ['milestone', 'type', 'activity type', 'نقطه عطف', 'نقطه‌ی عطف', 'مایلستون', 'نوع', 'jalon'],
  start: ['start', 'start date', 'early start', 'planned start', 'شروع', 'تاریخ شروع', 'début', 'date de début'],
  finish: ['finish', 'end', 'finish date', 'early finish', 'planned finish', 'پایان', 'تاریخ پایان', 'fin', 'date de fin'],
  percent: ['%', 'percent complete', '% complete', 'progress', 'درصد', 'پیشرفت', 'درصد پیشرفت', 'avancement', '% achevé'],
};
const norm = (s: string) => s.trim().toLowerCase().replace(/‌/g, ' ').replace(/[ـ]/g, '').replace(/\s+/g, ' ');

export function guessMapping(headers: string[]): Field[] {
  const used = new Set<Field>();
  return headers.map((h) => {
    const n = norm(h);
    for (const f of Object.keys(SYN) as Exclude<Field, 'ignore'>[]) {
      if (!used.has(f) && SYN[f].some((s) => norm(s) === n)) { used.add(f); return f; }
    }
    for (const f of Object.keys(SYN) as Exclude<Field, 'ignore'>[]) {
      if (!used.has(f) && SYN[f].some((s) => n.includes(norm(s)) && norm(s).length > 2)) { used.add(f); return f; }
    }
    return 'ignore';
  });
}

/* "5", "5d", "5 days", "40h", "2w", "۵ روز" → working days */
export function parseDuration(v: string, daysPerWeek = 6, hoursPerDay = 8): number | null {
  const s = norm(latinDigits(v)).replace(',', '.');
  if (!s) return null;
  const m = /^(-?\d+(?:\.\d+)?)\s*(d|days?|day|j|jours?|jour|روز|w|wk|wks|weeks?|semaines?|هفته|h|hrs?|hours?|heures?|ساعت|mo|mons?|months?|mois|ماه)?$/.exec(s);
  if (!m) return null;
  const n = Number(m[1]); const u = m[2] ?? 'd';
  if (/^(w|wk|wks|week|weeks|semaine|semaines|هفته)$/.test(u)) return n * daysPerWeek;
  if (/^(h|hr|hrs|hour|hours|heure|heures|ساعت)$/.test(u)) return n / hoursPerDay;
  if (/^(mo|mon|mons|month|months|mois|ماه)$/.test(u)) return n * Math.round(daysPerWeek * 52 / 12);
  return n;
}

const TRUE = new Set(['1', 'yes', 'y', 'true', 'x', '✓', 'milestone', 'tt_mile', 'tt_finmile', 'start milestone', 'finish milestone', 'بله', 'آری', 'نقطه عطف', 'مایلستون', 'oui', 'jalon', 'vrai']);

export interface TableImport { rows: string[][]; mapping: Field[]; headerRow: boolean; daysPerWeek?: number }

export function buildFromTable(x: TableImport): IoSchedule {
  const warnings: IoWarning[] = [];
  const col = (f: Field) => x.mapping.indexOf(f);
  const c = { code: col('code'), name: col('name'), dur: col('duration'), level: col('level'), wbs: col('wbs'), preds: col('predecessors'), mile: col('milestone'), start: col('start'), pct: col('percent') };
  const data = (x.headerRow ? x.rows.slice(1) : x.rows);
  interface Pre { key: string; row: number; code: string; name: string; level: number; wbs: string; dur: number; mile: boolean; kind?: 'start' | 'finish'; preds: string }
  const pre: Pre[] = [];
  let progress = 0;
  data.forEach((r, i) => {
    const get = (k: number) => (k >= 0 ? (r[k] ?? '').toString() : '');
    const rawName = get(c.name);
    if (!rawName.trim() && !get(c.code).trim()) { warnings.push({ code: 'empty-row', row: i + (x.headerRow ? 2 : 1) }); return; }
    const indent = /^(\s*)/.exec(rawName.replace(/\t/g, '    '))![1]!.length;
    const wbs = latinDigits(get(c.wbs)).trim();
    const level = c.level >= 0 ? Math.max(1, Math.round(Number(latinDigits(get(c.level))) || 1)) : wbs ? wbs.split(/[.\-/]/).filter(Boolean).length : c.name >= 0 ? Math.floor(indent / 2) + 1 : 1;
    const mileText = norm(get(c.mile));
    const dur = parseDuration(get(c.dur), x.daysPerWeek);
    if (c.pct >= 0 && Number(latinDigits(get(c.pct)).replace('%', '')) > 0) progress++;
    pre.push({
      key: `r${i + 1}`, row: i + 1, code: (get(c.code).trim() || wbs || `R${i + 1}`), name: rawName.trim() || get(c.code).trim(), level, wbs, dur: dur ?? 0,
      mile: TRUE.has(mileText) || mileText.includes('milestone') || mileText.includes('عطف'), kind: mileText.includes('start') || mileText.includes('شروع') ? 'start' : undefined, preds: get(c.preds),
    });
  });
  /* hierarchy: by dotted WBS code when present, otherwise by level */
  const acts: IoActivity[] = [];
  const stack: Pre[] = [];
  const wkey = (w: string) => w.split(/[.\-/]/).filter(Boolean).join('.');
  const byWbs = new Map(pre.filter((p) => p.wbs).map((p) => [wkey(p.wbs), p]));
  for (const p of pre) {
    let parent: Pre | undefined;
    if (p.wbs && c.level < 0) { const parts = wkey(p.wbs).split('.'); for (let k = parts.length - 1; k > 0 && !parent; k--) parent = byWbs.get(parts.slice(0, k).join('.')); }
    else { while (stack.length && stack[stack.length - 1]!.level >= p.level) stack.pop(); parent = stack[stack.length - 1]; stack.push(p); }
    acts.push({ key: p.key, parentKey: parent?.key ?? null, code: p.code, name: p.name, durationDays: p.mile ? 0 : p.dur, milestone: p.mile, milestoneKind: p.mile ? p.kind ?? 'finish' : undefined, predecessors: [] });
  }
  uniqueCodes(acts, warnings);
  /* predecessors: by code (case-insensitive), else by row number */
  const byCode = new Map(acts.map((a) => [a.code.toLowerCase(), a.key]));
  const byRow = new Map(pre.map((p) => [String(p.row), p.key]));
  pre.forEach((p, i) => {
    const a = acts[i]!;
    for (const tok of latinDigits(p.preds).split(/[,;،]+/).map((s) => s.trim()).filter(Boolean)) {
      const m = /^(.+?)\s*(FSM|FS|SS|FF|SF|DD|FD|DF|FF)?\s*(?:([+-])\s*(\d+(?:\.\d+)?)\s*(?:d|days?|j|jours?|روز|w|weeks?|h|hrs?)?)?$/i.exec(tok);
      const ref = m?.[1]?.trim() ?? tok; const type = ((m?.[2] ?? 'FS').toUpperCase().replace('DD', 'SS').replace('FD', 'FS').replace('DF', 'SF')) as IoRel;
      const lag = m?.[4] ? (m[3] === '-' ? -1 : 1) * Number(m[4]) : 0;
      const key = byCode.get(ref.toLowerCase()) ?? byRow.get(ref);
      if (!key || key === a.key) { warnings.push({ code: 'unknown-predecessor', activity: a.code, reference: tok }); continue; }
      a.predecessors.push({ key, type, lagDays: Math.round(lag) });
    }
  });
  if (progress) warnings.push({ code: 'progress-ignored', count: progress });
  zeroToMilestone(acts, warnings); dropSummaryLinks(acts, warnings);
  return { activities: acts, warnings };
}

/* Export table: one row per activity with calculated dates when given */
export function scheduleToRows(s: IoSchedule, labels: Record<'code' | 'name' | 'level' | 'duration' | 'milestone' | 'predecessors' | 'start' | 'finish' | 'float', string>,
  dates?: Map<string, { start: string; finish: string; float: number | null }>, yes = '✓'): (string | number | null)[][] {
  const level = new Map<string, number>(); for (const a of s.activities) level.set(a.key, a.parentKey ? (level.get(a.parentKey) ?? 0) + 1 : 1);
  const code = new Map(s.activities.map((a) => [a.key, a.code]));
  const parents = new Set(s.activities.map((a) => a.parentKey).filter(Boolean));
  return [
    [labels.code, labels.name, labels.level, labels.duration, labels.milestone, labels.predecessors, labels.start, labels.finish, labels.float],
    ...s.activities.map((a) => {
      const d = dates?.get(a.key);
      return [a.code, `${'  '.repeat((level.get(a.key) ?? 1) - 1)}${a.name}`, level.get(a.key) ?? 1, parents.has(a.key) || a.milestone ? null : a.durationDays, a.milestone ? yes : null,
        a.predecessors.map((p) => `${code.get(p.key) ?? ''}${p.type === 'FS' ? '' : p.type}${p.lagDays ? (p.lagDays > 0 ? '+' : '') + p.lagDays : ''}`).join(', ') || null,
        d?.start ?? null, d?.finish ?? null, d?.float ?? null];
    }),
  ];
}
