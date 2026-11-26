/* DataTable logic without React or DOM: filter operators, search, grouping and totals, sorting comparator,
   CSV serialisation. Everything here is unit-tested in packages/ui/test/table.test.ts.
   These helpers only shape what is displayed; they never change business values. */

export type ColumnKind = 'text' | 'number' | 'date' | 'enum' | 'status' | 'amount';

export type FilterOperator =
  | 'contains' | 'notContains' | 'startsWith' | 'is' | 'isNot' | 'isAnyOf' | 'isEmpty' | 'isNotEmpty'
  | 'eq' | 'neq' | 'gt' | 'gte' | 'lt' | 'lte' | 'between'
  | 'before' | 'after' | 'on' | 'onOrBefore' | 'onOrAfter';

/** Operators offered per column type (first = default when a field is picked). */
export const OPERATORS: Record<ColumnKind, readonly FilterOperator[]> = {
  text: ['contains', 'notContains', 'is', 'isNot', 'startsWith', 'isEmpty', 'isNotEmpty'],
  number: ['eq', 'neq', 'gt', 'gte', 'lt', 'lte', 'between', 'isEmpty', 'isNotEmpty'],
  amount: ['gt', 'gte', 'lt', 'lte', 'eq', 'between'],
  date: ['before', 'after', 'on', 'onOrBefore', 'onOrAfter', 'between', 'isEmpty', 'isNotEmpty'],
  enum: ['is', 'isNot', 'isAnyOf', 'isEmpty', 'isNotEmpty'],
  status: ['is', 'isNot', 'isAnyOf'],
};

/** Operators that take no value, and the one that takes two. */
export const NO_VALUE_OPERATORS: ReadonlySet<FilterOperator> = new Set(['isEmpty', 'isNotEmpty']);
export const RANGE_OPERATORS: ReadonlySet<FilterOperator> = new Set(['between']);

export interface FilterRule {
  id: string;
  field: string;
  op: FilterOperator;
  /** enum `isAnyOf`: comma-separated values; date: ISO yyyy-mm-dd or a preset value */
  value: string;
  /** upper bound for `between` */
  value2?: string;
}

export interface FilterOption {
  value: string;
  label: string;
}

/** A symbolic date (e.g. "today", "start of this month") resolved to an ISO date by the consumer. */
export interface DatePreset {
  value: string;
  label: string;
  date: string;
}

export interface FilterField<T> {
  id: string;
  label: string;
  kind: ColumnKind;
  /** value the rule is tested against: string for text/enum/status, number for number/amount, ISO date for date */
  get: (row: T) => unknown;
  options?: FilterOption[];
  presets?: DatePreset[];
}

const DIGITS: Record<string, string> = {};
'۰۱۲۳۴۵۶۷۸۹'.split('').forEach((c, i) => { DIGITS[c] = String(i); });
'٠١٢٣٤٥٦٧٨٩'.split('').forEach((c, i) => { DIGITS[c] = String(i); });

/** Persian and Arabic-Indic digits → ASCII; Persian decimal separator → "."; grouping separators removed. */
export function normalizeDigits(s: string): string {
  return s.replace(/[۰-۹٠-٩]/g, (c) => DIGITS[c] ?? c).replace(/٫/g, '.').replace(/[٬,\s_]/g, '');
}

/** Parses user-typed numbers ("12,500", "۱۲٬۵۰۰", "1 000.5"); null when empty or not a number. */
export function parseNumber(input: string): number | null {
  const t = normalizeDigits(input).replace(/[^\d.\-]/g, '');
  if (t === '' || t === '-' || t === '.') return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

function isBlank(v: unknown): boolean {
  return v === null || v === undefined || (typeof v === 'string' && v.trim() === '');
}

function resolveDate(value: string, presets?: DatePreset[]): string {
  return presets?.find((p) => p.value === value)?.date ?? value;
}

/** Does one value satisfy one rule? Incomplete rules (no value yet) do not filter anything out. */
export function matchRule(raw: unknown, rule: Pick<FilterRule, 'op' | 'value' | 'value2'>, kind: ColumnKind, presets?: DatePreset[]): boolean {
  const { op } = rule;
  if (op === 'isEmpty') return isBlank(raw);
  if (op === 'isNotEmpty') return !isBlank(raw);
  if (rule.value === '' || rule.value === undefined) return true;

  switch (kind) {
    case 'text': {
      const s = String(raw ?? '').toLocaleLowerCase();
      const v = rule.value.toLocaleLowerCase();
      switch (op) {
        case 'contains': return s.includes(v);
        case 'notContains': return !s.includes(v);
        case 'startsWith': return s.startsWith(v);
        case 'is': return s === v;
        case 'isNot': return s !== v;
        default: return true;
      }
    }
    case 'number':
    case 'amount': {
      const v = parseNumber(rule.value);
      if (v === null) return true;
      const n = typeof raw === 'number' ? raw : isBlank(raw) ? null : parseNumber(String(raw));
      if (n === null) return op === 'neq';
      switch (op) {
        case 'eq': return n === v;
        case 'neq': return n !== v;
        case 'gt': return n > v;
        case 'gte': return n >= v;
        case 'lt': return n < v;
        case 'lte': return n <= v;
        case 'between': {
          const v2 = parseNumber(rule.value2 ?? '');
          if (v2 === null) return n >= v;
          return n >= Math.min(v, v2) && n <= Math.max(v, v2);
        }
        default: return true;
      }
    }
    case 'date': {
      const d = isBlank(raw) ? '' : String(raw).slice(0, 10);
      if (!d) return false;
      const v = resolveDate(rule.value, presets);
      switch (op) {
        case 'before': return d < v;
        case 'after': return d > v;
        case 'on': return d === v;
        case 'onOrBefore': return d <= v;
        case 'onOrAfter': return d >= v;
        case 'between': {
          const v2 = rule.value2 ? resolveDate(rule.value2, presets) : '';
          if (!v2) return d >= v;
          const [lo, hi] = v <= v2 ? [v, v2] : [v2, v];
          return d >= lo && d <= hi;
        }
        default: return true;
      }
    }
    case 'enum':
    case 'status': {
      const s = isBlank(raw) ? '' : String(raw);
      switch (op) {
        case 'is': return s === rule.value;
        case 'isNot': return s !== rule.value;
        case 'isAnyOf': return rule.value.split(',').map((x) => x.trim()).filter(Boolean).includes(s);
        default: return true;
      }
    }
  }
}

/** Rows that satisfy every rule (AND). Rules on unknown fields are ignored. */
export function applyFilters<T>(rows: readonly T[], rules: readonly FilterRule[], fields: readonly FilterField<T>[]): T[] {
  if (!rules.length) return rows.slice();
  const byId = new Map(fields.map((f) => [f.id, f]));
  const active = rules.filter((r) => byId.has(r.field));
  return rows.filter((row) => active.every((r) => {
    const f = byId.get(r.field)!;
    return matchRule(f.get(row), r, f.kind, f.presets);
  }));
}

/** Quick search: every whitespace-separated term must occur in the row's search text (case-insensitive, digits normalised). */
export function matchesSearch(text: string, query: string): boolean {
  const terms = query.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
  if (!terms.length) return true;
  const hay = text.toLocaleLowerCase();
  const hayDigits = normalizeDigits(hay);
  return terms.every((t) => hay.includes(t) || hayDigits.includes(normalizeDigits(t)));
}

/** Same rules, same field, same operator and value (ids ignored): used for the "unsaved changes" badge. */
export function sameRules(a: readonly FilterRule[], b: readonly FilterRule[]): boolean {
  const key = (r: readonly FilterRule[]) => JSON.stringify(r.map(({ field, op, value, value2 }) => [field, op, value, value2 ?? '']));
  return key(a) === key(b);
}

/* ---------------------------------------------------------------- grouping and totals */

export interface Totals {
  count: number;
  /** sum per currency code ('' when the column has no currency) */
  sums: Record<string, number>;
}

/** Count and per-currency sums. Amounts in different currencies are never added together. */
export function summarize<T>(rows: readonly T[], amount?: (row: T) => number, currency?: (row: T) => string): Totals {
  const sums: Record<string, number> = {};
  if (amount) {
    for (const r of rows) {
      const c = currency ? currency(r) : '';
      const v = amount(r);
      if (Number.isFinite(v)) sums[c] = (sums[c] ?? 0) + v;
    }
  }
  return { count: rows.length, sums };
}

export interface RowGroup<T> {
  key: string;
  rows: T[];
}

/** Groups rows by key. Keys listed in `order` come first in that order, the rest in order of first appearance. */
export function groupRows<T>(rows: readonly T[], keyOf: (row: T) => string, order?: readonly string[]): RowGroup<T>[] {
  const map = new Map<string, T[]>();
  for (const r of rows) {
    const k = keyOf(r);
    const list = map.get(k);
    if (list) list.push(r); else map.set(k, [r]);
  }
  const out: RowGroup<T>[] = [];
  for (const k of order ?? []) {
    const list = map.get(k);
    if (list) { out.push({ key: k, rows: list }); map.delete(k); }
  }
  for (const [k, list] of map) out.push({ key: k, rows: list });
  return out;
}

/** Currencies in display order: those in `preferred` first, then the rest alphabetically. */
export function orderCurrencies(sums: Record<string, number>, preferred: readonly string[] = []): string[] {
  const keys = Object.keys(sums);
  return [...preferred.filter((c) => keys.includes(c)), ...keys.filter((c) => !preferred.includes(c)).sort()];
}

/* ---------------------------------------------------------------- sorting */

const collators = new Map<string, Intl.Collator>();
function collator(locale: string) {
  let c = collators.get(locale);
  if (!c) { c = new Intl.Collator(locale, { numeric: true, sensitivity: 'base' }); collators.set(locale, c); }
  return c;
}

/** Ascending comparator for cell values: blanks last, numbers numerically, ISO dates chronologically, text by locale. */
export function compareValues(a: unknown, b: unknown, locale = 'en'): number {
  const ba = isBlank(a);
  const bb = isBlank(b);
  if (ba || bb) return ba === bb ? 0 : ba ? 1 : -1;
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  if (a instanceof Date && b instanceof Date) return a.getTime() - b.getTime();
  if (typeof a === 'boolean' && typeof b === 'boolean') return Number(a) - Number(b);
  return collator(locale).compare(String(a), String(b));
}

/** Sorts a copy of `rows` by one or more keys (stable). */
export function sortRows<T>(rows: readonly T[], keys: ReadonlyArray<{ get: (row: T) => unknown; desc?: boolean }>, locale = 'en'): T[] {
  return rows
    .map((row, i) => ({ row, i }))
    .sort((x, y) => {
      for (const k of keys) {
        const c = compareValues(k.get(x.row), k.get(y.row), locale);
        if (c !== 0) return k.desc ? -c : c;
      }
      return x.i - y.i;
    })
    .map((x) => x.row);
}

/* ---------------------------------------------------------------- CSV */

/** One CSV field (RFC 4180): quoted when it contains a delimiter, quote, line break or edge space; quotes doubled.
    Text that a spreadsheet would run as a formula (=, +, -, @, tab, CR) is prefixed with an apostrophe. */
export function csvCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  let s = value instanceof Date ? value.toISOString() : String(value);
  if (typeof value === 'string' && /^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s)) s = `'${s}`;
  return /[",;\r\n]/.test(s) || /^\s|\s$/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** Full CSV document with a UTF-8 byte-order mark (so spreadsheet apps read Persian correctly) and CRLF line ends. */
export function toCsv(headers: readonly string[], rows: ReadonlyArray<readonly unknown[]>, opts: { bom?: boolean } = {}): string {
  const lines = [headers.map(csvCell).join(','), ...rows.map((r) => r.map(csvCell).join(','))];
  return (opts.bom === false ? '' : '﻿') + lines.join('\r\n');
}
