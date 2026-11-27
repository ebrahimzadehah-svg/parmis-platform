/* Form definitions and their validation (PHASE6_PLAN 6.2; WORKFLOW_ENGINE 5-2; legacy fm.js FM_T). A definition is plain
   data (no code): fields with a type, labels in three languages, required, limits, options, a condition to show it,
   and repeatable tables with their columns and column sums. The same function validates in the browser and on the
   server, so a form the browser accepts is never refused by the server, and the other way round. */

export type Localized = { fa: string; en: string; fr: string };
export type FieldType = 'text' | 'textarea' | 'number' | 'money' | 'currency' | 'date' | 'time' | 'select' | 'multiselect' | 'boolean' | 'person' | 'activity' | 'link' | 'files' | 'table' | 'section';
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
  /* a table whose rows are actions to follow up (minutes of meeting, F-2): which columns say what, who and by when.
     Once the form is final or approved, each row becomes an action item with its own status. */
  actionPlan?: ActionPlan | null;
  /* builder only: help text under the field */
  help?: Localized | null;
}
export interface ActionPlan { what: string; who?: string | null; due?: string | null; status?: string | null }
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
    /* uploaded files (F-3): the ids the documents service gave; at most max files (10 by default) */
    case 'files':
      if (!Array.isArray(v) || v.some((x) => typeof x !== 'string' || !UUID.test(x)) || new Set(v).size !== v.length) return void errors.push({ path, code: 'type' });
      if (v.length > (f.max ?? 10)) errors.push({ path, code: 'max' });
      return;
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

/* structural checks of a definition built in the form builder: keys, options, tables, conditions, computed fields and
   action plans must point at fields that exist and have the right type. The codes name the field and the problem. */
export const BUILDER_TYPES: readonly FieldType[] = ['section', 'text', 'textarea', 'number', 'money', 'currency', 'date', 'time', 'select', 'multiselect', 'boolean', 'person', 'activity', 'link', 'files', 'table'];
export function checkFormDefinition(def: FormDefinition): string[] {
  const issues: string[] = [];
  if (!def || def.schemaVersion !== 1 || !Array.isArray(def.fields)) return ['definition: shape'];
  if (!def.fields.some((f) => f.type !== 'section')) issues.push('definition: empty');
  if (def.fields.length > 120) issues.push('definition: too-many');
  const walk = (fields: FieldDef[], where: string, inTable: boolean) => {
    const keys = new Set<string>();
    for (const f of fields) {
      const at = `${where}${f.key}`;
      if (!/^[a-z][a-zA-Z0-9_]{0,39}$/.test(f.key ?? '')) issues.push(`${at}: key`);
      if (keys.has(f.key)) issues.push(`${at}: duplicate`); keys.add(f.key);
      if (!BUILDER_TYPES.includes(f.type)) issues.push(`${at}: type`);
      if (!f.label || !(f.label.fa || f.label.en || f.label.fr)) issues.push(`${at}: label`);
      if (inTable && (f.type === 'table' || f.type === 'section')) issues.push(`${at}: nested`);
      if ((f.type === 'select' || f.type === 'multiselect')) {
        const vals = (f.options ?? []).map((o) => o.value);
        if (!vals.length) issues.push(`${at}: options`);
        if (vals.some((v) => !/^[a-z0-9][a-z0-9-]{0,39}$/.test(v)) || new Set(vals).size !== vals.length) issues.push(`${at}: option-values`);
      }
      if (f.min !== undefined && f.max !== undefined && f.min > f.max) issues.push(`${at}: range`);
      if (f.type === 'table') {
        if (!(f.columns ?? []).length) issues.push(`${at}: columns`);
        if ((f.columns ?? []).length > 15) issues.push(`${at}: too-many`);
        walk(f.columns ?? [], `${f.key}.`, true);
        const col = (k: string | null | undefined, types?: FieldType[]) => !k || (f.columns ?? []).some((c) => c.key === k && (!types || types.includes(c.type)));
        for (const c of f.sumOf ?? []) if (!col(c, ['number', 'money'])) issues.push(`${at}: sum`);
        const a = f.actionPlan;
        if (a && (!a.what || !col(a.what, ['text', 'textarea']) || !col(a.who, ['person', 'text']) || !col(a.due, ['date']) || !col(a.status, ['select']))) issues.push(`${at}: action-plan`);
      }
      if (f.visibleIf) {
        const target = fields.find((x) => x.key === f.visibleIf!.field);
        if (!target || target.key === f.key || !['select', 'boolean'].includes(target.type)) issues.push(`${at}: condition`);
      }
      const typed = (k: string | undefined, t: FieldType) => !k || fields.some((x) => x.key === k && x.type === t);
      if (f.computeDays && !(typed(f.computeDays.from, 'date') && typed(f.computeDays.to, 'date'))) issues.push(`${at}: compute`);
      if (f.computeHours && !(typed(f.computeHours.from, 'time') && typed(f.computeHours.to, 'time'))) issues.push(`${at}: compute`);
      if (f.notBefore && !typed(f.notBefore, 'date')) issues.push(`${at}: order`);
    }
  };
  walk(def.fields, '', false);
  if (def.fields.filter((f) => f.amount).length > 1) issues.push('definition: amount');
  return issues;
}

/* the action items of a final or approved form: one per row of each action-plan table that says what to do */
export interface ActionRow { field: string; row: number; what: string; who: string | null; due: string | null; status: 'open' | 'done' | 'cancelled' }
export function actionRows(def: FormDefinition, data: FormValues): ActionRow[] {
  const out: ActionRow[] = [];
  for (const f of def.fields) {
    const a = f.actionPlan;
    if (f.type !== 'table' || !a || !Array.isArray(data[f.key])) continue;
    (data[f.key] as FormValues[]).forEach((r, i) => {
      const what = typeof r[a.what] === 'string' ? (r[a.what] as string).trim() : '';
      if (!what) return;
      const who = a.who && typeof r[a.who] === 'string' ? (r[a.who] as string).trim() || null : null;
      const due = a.due && typeof r[a.due] === 'string' && DATE.test(r[a.due] as string) ? (r[a.due] as string) : null;
      const st = a.status ? r[a.status] : null;
      out.push({ field: f.key, row: i, what: what.slice(0, 500), who: who?.slice(0, 200) ?? null, due, status: st === 'done' ? 'done' : st === 'cancelled' ? 'cancelled' : 'open' });
    });
  }
  return out;
}

/* every file id a form's data names, in its own fields and in table rows (the files to link to the form) */
export function fileIdsOf(def: FormDefinition, data: FormValues): string[] {
  const out = new Set<string>();
  const take = (f: FieldDef, v: unknown) => { if (f.type === 'files' && Array.isArray(v)) for (const x of v) if (typeof x === 'string' && UUID.test(x)) out.add(x.toLowerCase()); };
  for (const f of def.fields) {
    if (f.type === 'table' && Array.isArray(data[f.key])) for (const r of data[f.key] as FormValues[]) for (const c of f.columns ?? []) take(c, r?.[c.key]);
    else take(f, data[f.key]);
  }
  return [...out];
}
