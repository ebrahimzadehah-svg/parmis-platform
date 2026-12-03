/* Time-clock file import (ADR-060, H-2b part 1), pure rules. A device's CSV export is read with a mapping the company
   sets (columns, date and time formats, direction codes, the device's time zone); every punch keeps its raw local time
   and becomes an instant (UTC) so that a night shift and a daylight-saving change are counted exactly. Punches of one
   badge are paired in time order; what cannot be paired is quarantined, never guessed. No biometric data: a badge (card
   or device id), a date, a time and, when the device gives it, a direction. */

export type ClockDateFormat = 'YYYY-MM-DD' | 'DD/MM/YYYY' | 'MM/DD/YYYY' | 'YYYY/MM/DD' | 'DD.MM.YYYY';
export interface ClockMapping {
  delimiter: ',' | ';' | '\t';
  header: boolean;
  /* 1-based column numbers; date and time may be the same column ("2027-03-20 08:00") */
  badgeColumn: number;
  dateColumn: number;
  timeColumn: number;
  directionColumn: number | null;
  dateFormat: ClockDateFormat;
  /* the device's codes for in and out (compared without case and spaces), e.g. "I"/"O", "0"/"1", "in"/"out" */
  inCode: string | null;
  outCode: string | null;
  /* IANA zone of the device, e.g. "Asia/Tehran", "Europe/Paris" */
  timeZone: string;
}

export interface ClockPunch { line: number; badge: string; local: string; at: number; direction: 'in' | 'out' | null }
export interface ClockReject { line: number; raw: string; reason: 'columns' | 'badge' | 'date' | 'time' | 'direction' }

/* the longest shift: a pair further apart is not a shift (both punches are quarantined) */
export const MAX_SHIFT_HOURS = 16;
export const MAX_CLOCK_LINES = 50_000;

/* RFC 4180-style split of one text into rows (quotes, doubled quotes, CRLF) */
export function splitCsv(text: string, delimiter: string): string[][] {
  const rows: string[][] = []; let row: string[] = []; let cell = ''; let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (ch === '"') quoted = false; else cell += ch;
    } else if (ch === '"' && cell === '') quoted = true;
    else if (ch === delimiter) { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += ch;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

const DATE_RE: Record<ClockDateFormat, { re: RegExp; order: [number, number, number] }> = {
  'YYYY-MM-DD': { re: /^(\d{4})-(\d{1,2})-(\d{1,2})$/, order: [1, 2, 3] },
  'YYYY/MM/DD': { re: /^(\d{4})\/(\d{1,2})\/(\d{1,2})$/, order: [1, 2, 3] },
  'DD/MM/YYYY': { re: /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/, order: [3, 2, 1] },
  'MM/DD/YYYY': { re: /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/, order: [3, 1, 2] },
  'DD.MM.YYYY': { re: /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/, order: [3, 2, 1] },
};
const pad = (n: number) => String(n).padStart(2, '0');

export function parseClockDate(s: string, f: ClockDateFormat): string | null {
  const d = DATE_RE[f]; const m = d.re.exec(s.trim());
  if (!m) return null;
  const y = Number(m[d.order[0]]); const mo = Number(m[d.order[1]]); const da = Number(m[d.order[2]]);
  const t = new Date(Date.UTC(y, mo - 1, da));
  if (t.getUTCFullYear() !== y || t.getUTCMonth() !== mo - 1 || t.getUTCDate() !== da) return null;
  return `${y}-${pad(mo)}-${pad(da)}`;
}
export function parseClockTime(s: string): string | null {
  const m = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(s.trim());
  if (!m) return null;
  const h = Number(m[1]); const mi = Number(m[2]); const se = Number(m[3] ?? 0);
  if (h > 23 || mi > 59 || se > 59) return null;
  return `${pad(h)}:${pad(mi)}:${pad(se)}`;
}

/* the offset (ms) of a zone at an instant */
function offsetAt(at: number, timeZone: string): number {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }).formatToParts(new Date(at));
  const v = (t: string) => Number(parts.find((p) => p.type === t)!.value);
  return Date.UTC(v('year'), v('month') - 1, v('day'), v('hour'), v('minute'), v('second')) - Math.floor(at / 1000) * 1000;
}
/* a wall-clock time of a zone as an instant. Deterministic at a daylight-saving change: a time that occurs twice (the
   clock goes back) is its first occurrence; a time that does not exist (the clock goes forward) is moved forward by
   the gap, as the device's own clock would show it */
export function zonedInstant(local: string, timeZone: string): number {
  const [d, t] = local.split('T') as [string, string];
  const [y, mo, da] = d.split('-').map(Number) as [number, number, number];
  const [h, mi, se] = t.split(':').map(Number) as [number, number, number];
  const wall = Date.UTC(y, mo - 1, da, h, mi, se ?? 0);
  const o1 = offsetAt(wall - 86_400_000 / 2, timeZone); const o2 = offsetAt(wall + 86_400_000 / 2, timeZone);
  /* before the change (earlier offset) first: the first occurrence of a repeated time */
  for (const o of [Math.max(o1, o2), Math.min(o1, o2)]) { const at = wall - o; if (offsetAt(at, timeZone) === o) return at; }
  /* a skipped time: the earlier offset puts it after the gap */
  return wall - Math.min(o1, o2);
}

const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, '');

/* read a device file with a mapping: punches and rejected rows (each with its line number and reason) */
export function readClockFile(text: string, m: ClockMapping): { punches: ClockPunch[]; rejects: ClockReject[] } {
  const rows = splitCsv(text.replace(/^﻿/, ''), m.delimiter);
  const punches: ClockPunch[] = []; const rejects: ClockReject[] = [];
  const need = Math.max(m.badgeColumn, m.dateColumn, m.timeColumn, m.directionColumn ?? 0);
  rows.forEach((r, i) => {
    const line = i + 1;
    if (m.header && i === 0) return;
    if (r.every((c) => c.trim() === '')) return;
    const raw = r.join(m.delimiter === '\t' ? ' ' : m.delimiter).slice(0, 300);
    if (r.length < need) { rejects.push({ line, raw, reason: 'columns' }); return; }
    const badge = (r[m.badgeColumn - 1] ?? '').trim();
    if (!badge || badge.length > 60) { rejects.push({ line, raw, reason: 'badge' }); return; }
    let dateText = (r[m.dateColumn - 1] ?? '').trim(); let timeText = (r[m.timeColumn - 1] ?? '').trim();
    if (m.dateColumn === m.timeColumn) { const [a, b] = dateText.split(/[ T]+/); dateText = a ?? ''; timeText = b ?? ''; }
    const date = parseClockDate(dateText, m.dateFormat);
    if (!date) { rejects.push({ line, raw, reason: 'date' }); return; }
    const time = parseClockTime(timeText);
    if (!time) { rejects.push({ line, raw, reason: 'time' }); return; }
    let direction: 'in' | 'out' | null = null;
    if (m.directionColumn) {
      const v = norm(r[m.directionColumn - 1] ?? '');
      if (m.inCode !== null && v === norm(m.inCode)) direction = 'in';
      else if (m.outCode !== null && v === norm(m.outCode)) direction = 'out';
      else { rejects.push({ line, raw, reason: 'direction' }); return; }
    }
    const local = `${date}T${time}`;
    punches.push({ line, badge, local, at: zonedInstant(local, m.timeZone), direction });
  });
  return { punches, rejects };
}

export interface ClockInterval { badge: string; workDate: string; inLocal: string; outLocal: string; minutes: number }
export type ClockLooseReason = 'in-without-out' | 'out-without-in' | 'shift-too-long';
export interface ClockLoose { badge: string; workDate: string; local: string; reason: ClockLooseReason }

/* pair the punches of each badge in time order. With directions: an in opens, the next out closes. Without them:
   punches alternate in, out. A pair further apart than MAX_SHIFT_HOURS is not a shift. The work date is the date of the
   in punch (a night shift belongs to the day it started). Same badge and instant twice: counted once. */
export function pairPunches(punches: readonly Pick<ClockPunch, 'badge' | 'local' | 'at' | 'direction'>[]): { intervals: ClockInterval[]; loose: ClockLoose[] } {
  const intervals: ClockInterval[] = []; const loose: ClockLoose[] = [];
  const byBadge = new Map<string, Pick<ClockPunch, 'badge' | 'local' | 'at' | 'direction'>[]>();
  for (const p of punches) { const a = byBadge.get(p.badge) ?? []; if (!a.some((x) => x.at === p.at)) a.push(p); byBadge.set(p.badge, a); }
  const maxMs = MAX_SHIFT_HOURS * 3_600_000;
  for (const [badge, list] of [...byBadge.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
    list.sort((a, b) => a.at - b.at);
    const directed = list.some((p) => p.direction !== null);
    let open: (typeof list)[number] | null = null;
    const drop = (p: (typeof list)[number], reason: ClockLooseReason) => loose.push({ badge, workDate: p.local.slice(0, 10), local: p.local, reason });
    for (const p of list) {
      const dir = directed ? p.direction : open ? 'out' : 'in';
      if (dir === 'in') { if (open) drop(open, 'in-without-out'); open = p; continue; }
      if (!open) { drop(p, 'out-without-in'); continue; }
      if (p.at - open.at > maxMs) {
        drop(open, 'shift-too-long');
        /* without directions the punch starts the next pair; with directions an out cannot */
        if (directed) drop(p, 'shift-too-long'); open = directed ? null : p;
        continue;
      }
      intervals.push({ badge, workDate: open.local.slice(0, 10), inLocal: open.local, outLocal: p.local, minutes: Math.round((p.at - open.at) / 60_000) });
      open = null;
    }
    if (open) drop(open, 'in-without-out');
  }
  return { intervals, loose };
}

/* the hours of a person's day from its intervals, to the tenth of an hour (as the other sources) */
export function clockHours(minutes: readonly number[]): number { return Math.round(minutes.reduce((a, b) => a + b, 0) / 6) / 10; }
