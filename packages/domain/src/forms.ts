/* Form definitions and their validation (PHASE6_PLAN 6.2; WORKFLOW_ENGINE 5-2; legacy fm.js FM_T). A definition is plain
   data (no code): fields with a type, labels in three languages, required, limits, options, a condition to show it,
   and repeatable tables with their columns and column sums. The same function validates in the browser and on the
   server, so a form the browser accepts is never refused by the server, and the other way round. */

export type Localized = { fa: string; en: string; fr: string };
export type FieldType = 'text' | 'textarea' | 'number' | 'money' | 'currency' | 'date' | 'time' | 'select' | 'multiselect' | 'boolean' | 'person' | 'activity' | 'link' | 'table' | 'section';
export interface FieldOption { value: string; label: Localized }
export interface FieldCondition { field: string; equals: string | boolean }
export interface FieldDef {
  key: string; type: FieldType; label: Localized; required?: boolean;
  min?: number; max?: number; maxLength?: number; options?: FieldOption[];
  /* shown only when another field has a value (a hidden field is not required and not kept) */
  visibleIf?: FieldCondition | null;
  /* number of days between two date fields, both included (legacy leave and mission forms) */
  computeDays?: { from: string; to: string };
  /* hours between two time fields (overtime; past midnight counts into the next day) */
  computeHours?: { from: string; to: string };
  /* a date field that may not be before another one (to-date after from-date) */
  notBefore?: string;
  /* tables */
  columns?: FieldDef[]; minRows?: number; maxRows?: number; sumOf?: string[]; seedRows?: Localized[]; seedColumn?: string;
  /* the field whose amount routes the approval (legacy money forms) */
  amount?: boolean;
}
export interface FormDefinition {
  schemaVersion: 1;
  fields: FieldDef[];
}
export type FormValues = Record<string, unknown>;
export interface FieldError { path: string; code: 'required' | 'type' | 'min' | 'max' | 'length' | 'option' | 'rows' | 'unknown' | 'order' }

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const HTTPS = /^https:\/\/\S+$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const fieldVisible = (f: FieldDef, data: FormValues) => !f.visibleIf || data[f.visibleIf.field] === f.visibleIf.equals;
const empty = (v: unknown) => v === undefined || v === null || v === '' || (Array.isArray(v) && v.length === 0);

function checkValue(f: FieldDef, v: unknown, path: string, errors: FieldError[]) {
  if (empty(v)) { if (f.required) errors.push({ path, code: 'required' }); return; }
  switch (f.type) {
    case 'text': case 'textarea':
      if (typeof v !== 'string') return void errors.push({ path, code: 'type' });
      if (v.length > (f.maxLength ?? (f.type === 'text' ? 300 : 5000))) errors.push({ path, code: 'length' });
      return;
    case 'number': case 'money':
      if (typeof v !== 'number' || !Number.isFinite(v)) return void errors.push({ path, code: 'type' });
      if (f.min !== undefined && v < f.min) errors.push({ path, code: 'min' });
      if (f.max !== undefined && v > f.max) errors.push({ path, code: 'max' });
      return;
    case 'currency': if (typeof v !== 'string' || !/^[A-Z]{3}$/.test(v)) errors.push({ path, code: 'type' }); return;
    case 'date': if (typeof v !== 'string' || !DATE.test(v)) errors.push({ path, code: 'type' }); return;
    case 'time': if (typeof v !== 'string' || !TIME.test(v)) errors.push({ path, code: 'type' }); return;
    case 'boolean': if (typeof v !== 'boolean') errors.push({ path, code: 'type' }); return;
    case 'select': if (typeof v !== 'string' || !(f.options ?? []).some((o) => o.value === v)) errors.push({ path, code: 'option' }); return;
    case 'multiselect': if (!Array.isArray(v) || v.some((x) => !(f.options ?? []).some((o) => o.value === x))) errors.push({ path, code: 'option' }); return;
    /* a member of the company (user id) or, for people outside it, a name */
    case 'person': if (typeof v !== 'string' || v.length > 200) errors.push({ path, code: 'type' }); return;
    case 'activity': if (typeof v !== 'string' || !UUID.test(v)) errors.push({ path, code: 'type' }); return;
    case 'link': if (typeof v !== 'string' || !HTTPS.test(v) || v.length > 500) errors.push({ path, code: 'type' }); return;
    case 'table': {
      if (!Array.isArray(v)) return void errors.push({ path, code: 'type' });
      if ((f.minRows ?? 0) > v.length || v.length > (f.maxRows ?? 200)) errors.push({ path, code: 'rows' });
      v.forEach((row, i) => {
        if (!row || typeof row !== 'object' || Array.isArray(row)) return void errors.push({ path: `${path}.${i}`, code: 'type' });
        for (const c of f.columns ?? []) checkValue(c, (row as FormValues)[c.key], `${path}.${i}.${c.key}`, errors);
        for (const k of Object.keys(row)) if (!(f.columns ?? []).some((c) => c.key === k)) errors.push({ path: `${path}.${i}.${k}`, code: 'unknown' });
      });
      return;
    }
    case 'section': return;
  }
}

/* number of days from a to b, both included (null when either is missing or b is before a) */
export function daysBetween(a: unknown, b: unknown): number | null {
  if (typeof a !== 'string' || !DATE.test(a)) return null;
  const to = typeof b === 'string' && DATE.test(b) ? b : a;
  return to >= a ? Math.round((Date.parse(to) - Date.parse(a)) / 86_400_000) + 1 : null;
}

/* hours from a to b (HH:MM); past midnight wraps into the next day */
export function hoursBetween(a: unknown, b: unknown): number | null {
  if (typeof a !== 'string' || typeof b !== 'string' || !TIME.test(a) || !TIME.test(b)) return null;
  const m = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
  const d = (m(b) - m(a) + 1440) % 1440;
  return Math.round((d / 60) * 100) / 100;
}

const clean = (f: FieldDef, v: unknown): unknown => {
  if (typeof v === 'string') return f.type === 'textarea' ? v.replace(/\s+$/, '') : v.trim();
  if (f.type === 'table' && Array.isArray(v)) {
    /* rows left completely empty are dropped (a seeded checklist row keeps its item, so it stays) */
    return v.map((row) => (row && typeof row === 'object' && !Array.isArray(row)
      ? Object.fromEntries(Object.entries(row as FormValues).map(([k, x]) => [k, clean((f.columns ?? []).find((c) => c.key === k) ?? f, x)]).filter(([, x]) => !empty(x)))
      : row)).filter((row) => !(row && typeof row === 'object' && !Array.isArray(row) && Object.keys(row).length === 0));
  }
  return v;
};

/* the data as it will be stored: hidden fields dropped, computed fields filled, text trimmed, empty rows dropped */
export function normalizeForm(def: FormDefinition, data: FormValues): FormValues {
  const out: FormValues = {};
  for (const f of def.fields) {
    if (f.type === 'section' || !fieldVisible(f, data)) continue;
    let v = clean(f, data[f.key]);
    if (f.computeDays) v = daysBetween(data[f.computeDays.from], data[f.computeDays.to]) ?? v;
    if (f.computeHours) v = hoursBetween(data[f.computeHours.from], data[f.computeHours.to]) ?? v;
    if (!empty(v)) out[f.key] = v;
  }
  return out;
}

/* what the server stores and refuses: unknown keys of the raw data, then the checks on the normalized data */
export function prepareForm(def: FormDefinition, data: FormValues): { values: FormValues; errors: FieldError[] } {
  const known = new Set(def.fields.map((f) => f.key));
  const unknown: FieldError[] = Object.keys(data).filter((k) => !known.has(k)).map((path) => ({ path, code: 'unknown' }));
  const values = normalizeForm(def, data);
  return { values, errors: [...unknown, ...validateForm(def, values)] };
}

export function validateForm(def: FormDefinition, data: FormValues): FieldError[] {
  const errors: FieldError[] = [];
  const known = new Set(def.fields.map((f) => f.key));
  for (const k of Object.keys(data)) if (!known.has(k)) errors.push({ path: k, code: 'unknown' });
  for (const f of def.fields) {
    if (f.type === 'section' || !fieldVisible(f, data)) continue;
    checkValue(f, data[f.key], f.key, errors);
    const other = f.notBefore ? data[f.notBefore] : undefined;
    if (f.type === 'date' && typeof data[f.key] === 'string' && typeof other === 'string' && DATE.test(other) && (data[f.key] as string) < other) errors.push({ path: f.key, code: 'order' });
  }
  return errors;
}

/* sums of the summed columns of each table (shown under the table and on the print) */
export function tableSums(def: FormDefinition, data: FormValues): Record<string, Record<string, number>> {
  const out: Record<string, Record<string, number>> = {};
  for (const f of def.fields) {
    if (f.type !== 'table' || !f.sumOf?.length) continue;
    const rows = Array.isArray(data[f.key]) ? (data[f.key] as FormValues[]) : [];
    out[f.key] = Object.fromEntries(f.sumOf.map((c) => [c, rows.reduce((n, r) => n + (typeof r[c] === 'number' ? (r[c] as number) : 0), 0)]));
  }
  return out;
}

/* the amount that routes the approval: the amount field, else the sum of the first summed table column */
export function formAmount(def: FormDefinition, data: FormValues): number | null {
  const f = def.fields.find((x) => x.amount);
  if (f && typeof data[f.key] === 'number') return data[f.key] as number;
  const s = tableSums(def, data);
  for (const t of def.fields) if (t.type === 'table' && t.amount && t.sumOf?.[0]) return s[t.key]?.[t.sumOf[0]] ?? null;
  return null;
}

/* structural checks of a definition built in the form builder */
export function checkFormDefinition(def: FormDefinition): string[] {
  const issues: string[] = [];
  const keys = new Set<string>();
  const walk = (fields: FieldDef[], where: string) => {
    for (const f of fields) {
      if (!/^[a-z][a-zA-Z0-9_]{0,39}$/.test(f.key)) issues.push(`${where}${f.key}: key`);
      if (keys.has(where + f.key)) issues.push(`${where}${f.key}: duplicate`); keys.add(where + f.key);
      if ((f.type === 'select' || f.type === 'multiselect') && !(f.options ?? []).length) issues.push(`${where}${f.key}: options`);
      if (f.type === 'table') { if (!(f.columns ?? []).length) issues.push(`${where}${f.key}: columns`); walk(f.columns ?? [], `${f.key}.`); }
      if (f.visibleIf && !fields.some((x) => x.key === f.visibleIf!.field)) issues.push(`${where}${f.key}: condition`);
    }
  };
  walk(def.fields, '');
  return issues;
}
