import { describe, expect, it } from 'vitest';
import {
  BREAKPOINTS, DATA_TABLE_LABELS, OPERATORS, applyFilters, changeField, changeOperator, compareValues, createMemoryAdapter, createStorageAdapter,
  csvCell, describeRuleValue, defaultTableFormat, groupRows, layoutForWidth, matchRule, matchesSearch, normalizeDigits, orderCurrencies,
  parseNumber, sameRules, sortRows, summarize, toCsv, type FilterField, type FilterRule, type StorageLike,
} from '../src';
import { readFileSync } from 'node:fs';

/* DataTable logic (@pax/ui/table): filter operators per column type, grouping totals, CSV escaping, sorting,
   persistence of views and column visibility, labels in fa/en/fr, breakpoints. */

interface Doc { id: string; no: string; party: string; status: string; amount: number; currency: 'IRR' | 'EUR'; date: string; note: string | null }

const DOCS: Doc[] = [
  { id: '1', no: 'PV-0001', party: 'Sample Steel Co.', status: 'pending', amount: 12_000_000_000, currency: 'IRR', date: '2026-11-20', note: 'rebar' },
  { id: '2', no: 'PV-0002', party: 'Sample Cement Supply', status: 'approved', amount: 4_500_000_000, currency: 'IRR', date: '2026-11-02', note: null },
  { id: '3', no: 'PI-0003', party: 'Sample Lift Systems', status: 'pending', amount: 85_250.5, currency: 'EUR', date: '2026-10-23', note: '' },
  { id: '4', no: 'RV-0004', party: 'Sample Roads Authority', status: 'paid', amount: 30_000_000_000, currency: 'IRR', date: '2026-10-01', note: 'advance' },
  { id: '5', no: 'PI-0005', party: 'Sample Transformer Supplier', status: 'draft', amount: 120_000, currency: 'EUR', date: '2026-11-26', note: 'transformer' },
];

const FIELDS: FilterField<Doc>[] = [
  { id: 'party', label: 'Party', kind: 'text', get: (d) => d.party },
  { id: 'note', label: 'Note', kind: 'text', get: (d) => d.note },
  { id: 'status', label: 'Status', kind: 'status', get: (d) => d.status, options: ['draft', 'pending', 'approved', 'paid'].map((v) => ({ value: v, label: v })) },
  { id: 'currency', label: 'Currency', kind: 'enum', get: (d) => d.currency, options: [{ value: 'IRR', label: 'IRR' }, { value: 'EUR', label: 'EUR' }] },
  { id: 'amount', label: 'Amount', kind: 'amount', get: (d) => d.amount },
  { id: 'n', label: 'Number', kind: 'number', get: (d) => Number(d.id) },
  { id: 'date', label: 'Date', kind: 'date', get: (d) => d.date, presets: [{ value: 'today', label: 'today', date: '2026-11-26' }, { value: 'monthStart', label: 'start of month', date: '2026-10-23' }] },
];

const ids = (rules: Array<Omit<FilterRule, 'id'>>) => applyFilters(DOCS, rules.map((r, i) => ({ id: `r${i}`, ...r })), FIELDS).map((d) => d.id);

describe('filter operators by column type', () => {
  it('offers type-specific operators', () => {
    expect(OPERATORS.text).toContain('contains');
    expect(OPERATORS.text).not.toContain('gt');
    expect(OPERATORS.amount).toEqual(expect.arrayContaining(['gt', 'lt', 'between']));
    expect(OPERATORS.date).toEqual(expect.arrayContaining(['before', 'after', 'on', 'between']));
    expect(OPERATORS.status).toEqual(['is', 'isNot', 'isAnyOf']);
    expect(OPERATORS.enum[0]).toBe('is');
  });

  it('text: contains, does not contain, starts with, is, empty — case-insensitive', () => {
    expect(ids([{ field: 'party', op: 'contains', value: 'SAMPLE S' }])).toEqual(['1']);
    expect(ids([{ field: 'party', op: 'notContains', value: 'sample' }])).toEqual([]);
    expect(ids([{ field: 'party', op: 'startsWith', value: 'sample r' }])).toEqual(['4']);
    expect(ids([{ field: 'party', op: 'is', value: 'sample cement supply' }])).toEqual(['2']);
    expect(ids([{ field: 'note', op: 'isEmpty', value: '' }])).toEqual(['2', '3']);
    expect(ids([{ field: 'note', op: 'isNotEmpty', value: '' }])).toEqual(['1', '4', '5']);
  });

  it('status / enum: is, is not, is any of', () => {
    expect(ids([{ field: 'status', op: 'is', value: 'pending' }])).toEqual(['1', '3']);
    expect(ids([{ field: 'status', op: 'isNot', value: 'pending' }])).toEqual(['2', '4', '5']);
    expect(ids([{ field: 'status', op: 'isAnyOf', value: 'draft,paid' }])).toEqual(['4', '5']);
    expect(ids([{ field: 'currency', op: 'is', value: 'EUR' }])).toEqual(['3', '5']);
  });

  it('amount: comparisons, inclusive between, Persian digits and grouping separators', () => {
    expect(ids([{ field: 'amount', op: 'gt', value: '10000000000' }])).toEqual(['1', '4']);
    expect(ids([{ field: 'amount', op: 'lt', value: '100,000' }])).toEqual(['3']);
    expect(ids([{ field: 'amount', op: 'gte', value: '۱۲٬۰۰۰٬۰۰۰٬۰۰۰' }])).toEqual(['1', '4']);
    expect(ids([{ field: 'amount', op: 'between', value: '120000', value2: '85250.5' }])).toEqual(['3', '5']);
    expect(ids([{ field: 'amount', op: 'eq', value: '85250.5' }])).toEqual(['3']);
  });

  it('number: equality and ranges', () => {
    expect(ids([{ field: 'n', op: 'lte', value: '2' }])).toEqual(['1', '2']);
    expect(ids([{ field: 'n', op: 'neq', value: '3' }])).toEqual(['1', '2', '4', '5']);
    expect(ids([{ field: 'n', op: 'between', value: '2', value2: '' }])).toEqual(['2', '3', '4', '5']);
  });

  it('date: before / after are strict, on-or-after inclusive, presets resolve, between inclusive', () => {
    expect(ids([{ field: 'date', op: 'after', value: 'monthStart' }])).toEqual(['1', '2', '5']);
    expect(ids([{ field: 'date', op: 'onOrAfter', value: 'monthStart' }])).toEqual(['1', '2', '3', '5']);
    expect(ids([{ field: 'date', op: 'before', value: 'today' }])).toEqual(['1', '2', '3', '4']);
    expect(ids([{ field: 'date', op: 'on', value: '2026-11-02' }])).toEqual(['2']);
    expect(ids([{ field: 'date', op: 'between', value: '2026-11-20', value2: '2026-10-23' }])).toEqual(['1', '2', '3']);
  });

  it('combines rules with AND; incomplete rules and unknown fields do not filter', () => {
    expect(ids([{ field: 'status', op: 'is', value: 'pending' }, { field: 'currency', op: 'is', value: 'IRR' }])).toEqual(['1']);
    expect(ids([{ field: 'amount', op: 'gt', value: '' }])).toHaveLength(5);
    expect(ids([{ field: 'nope', op: 'is', value: 'x' }])).toHaveLength(5);
    expect(matchRule(null, { op: 'gt', value: '5' }, 'number')).toBe(false);
  });

  it('builder helpers reset the operator for the field type and keep values sensible', () => {
    const r: FilterRule = { id: 'a', field: 'party', op: 'contains', value: 'x' };
    const toStatus = changeField(r, FIELDS[2]);
    expect(toStatus).toMatchObject({ field: 'status', op: 'is', value: 'draft' });
    expect(changeOperator({ ...toStatus, op: 'isAnyOf', value: 'paid,draft' }, 'is').value).toBe('paid');
    expect(changeOperator(r, 'isEmpty').value).toBe('');
    const fmt = defaultTableFormat('en');
    expect(describeRuleValue(FIELDS[2], { id: 'b', field: 'status', op: 'isAnyOf', value: 'draft,paid' }, fmt)).toBe('draft, paid');
    expect(describeRuleValue(FIELDS[6], { id: 'c', field: 'date', op: 'after', value: 'monthStart' }, fmt)).toBe('start of month');
    expect(describeRuleValue(FIELDS[4], { id: 'd', field: 'amount', op: 'gt', value: '' }, fmt)).toBe('…');
  });

  it('detects unsaved changes regardless of rule ids', () => {
    expect(sameRules([{ id: 'x', field: 'status', op: 'is', value: 'draft' }], [{ id: 'y', field: 'status', op: 'is', value: 'draft' }])).toBe(true);
    expect(sameRules([{ id: 'x', field: 'status', op: 'is', value: 'draft' }], [])).toBe(false);
  });
});

describe('search and number parsing', () => {
  it('normalises Persian and Arabic digits', () => {
    expect(normalizeDigits('۱۴۰۵/۰۹/۰۵')).toBe('1405/09/05');
    expect(parseNumber('٣٫٥')).toBe(3.5);
    expect(parseNumber('')).toBeNull();
    expect(parseNumber('abc')).toBeNull();
  });
  it('matches every term, case-insensitive', () => {
    expect(matchesSearch('PV-1405-0231 Sample Steel Co.', 'steel 0231')).toBe(true);
    expect(matchesSearch('PV-1405-0231 Sample Steel Co.', 'cement')).toBe(false);
    expect(matchesSearch('PV-1405-0231', '۰۲۳۱')).toBe(true);
    expect(matchesSearch('anything', '   ')).toBe(true);
  });
});

describe('grouping with group totals', () => {
  const amount = (d: Doc) => d.amount;
  const currency = (d: Doc) => d.currency;

  it('groups in the preferred order, then by first appearance', () => {
    const g = groupRows(DOCS, (d) => d.status, ['draft', 'pending']);
    expect(g.map((x) => x.key)).toEqual(['draft', 'pending', 'approved', 'paid']);
    expect(g[1].rows.map((d) => d.id)).toEqual(['1', '3']);
  });

  it('sums per currency and never adds IRR to EUR', () => {
    const t = summarize(DOCS, amount, currency);
    expect(t.count).toBe(5);
    expect(t.sums).toEqual({ IRR: 46_500_000_000, EUR: 205_250.5 });
    const pending = summarize(groupRows(DOCS, (d) => d.status).find((x) => x.key === 'pending')!.rows, amount, currency);
    expect(pending).toEqual({ count: 2, sums: { IRR: 12_000_000_000, EUR: 85_250.5 } });
    expect(summarize([], amount, currency)).toEqual({ count: 0, sums: {} });
  });

  it('group totals add up to the grand total', () => {
    const groups = groupRows(DOCS, (d) => d.status).map((g) => summarize(g.rows, amount, currency));
    const irr = groups.reduce((s, g) => s + (g.sums.IRR ?? 0), 0);
    const n = groups.reduce((s, g) => s + g.count, 0);
    expect(irr).toBe(46_500_000_000);
    expect(n).toBe(DOCS.length);
  });

  it('orders currencies: preferred first, rest alphabetical', () => {
    expect(orderCurrencies({ EUR: 1, USD: 2, IRR: 3 }, ['IRR'])).toEqual(['IRR', 'EUR', 'USD']);
  });
});

describe('sorting', () => {
  it('compares numbers, ISO dates and text; blanks last', () => {
    expect(compareValues(2, 10)).toBeLessThan(0);
    expect(compareValues('2026-10-01', '2026-09-30')).toBeGreaterThan(0);
    expect(compareValues('PV-2', 'PV-10')).toBeLessThan(0); // numeric collation
    expect(compareValues(null, 'a')).toBeGreaterThan(0);
    expect(compareValues('', null)).toBe(0);
  });
  it('sorts by several keys, stable, descending supported', () => {
    const byStatusThenAmountDesc = sortRows(DOCS, [{ get: (d) => d.status }, { get: (d) => d.amount, desc: true }]);
    expect(byStatusThenAmountDesc.map((d) => d.id)).toEqual(['2', '5', '4', '1', '3']);
    expect(sortRows(DOCS, [{ get: (d) => d.date, desc: true }]).map((d) => d.id)).toEqual(['5', '1', '2', '3', '4']);
    expect(sortRows(DOCS, [{ get: (d) => d.note }]).map((d) => d.id).slice(-2)).toEqual(['2', '3']);
  });
  it('sorts Persian text with the Persian collation', () => {
    const fa = ['ی', 'آ', 'ب', 'پ'];
    expect(fa.slice().sort((a, b) => compareValues(a, b, 'fa'))).toEqual(['آ', 'ب', 'پ', 'ی']);
  });
});

describe('CSV export escaping', () => {
  it('quotes fields with commas, quotes, semicolons, line breaks and edge spaces', () => {
    expect(csvCell('plain')).toBe('plain');
    expect(csvCell('a,b')).toBe('"a,b"');
    expect(csvCell('say "hi"')).toBe('"say ""hi"""');
    expect(csvCell('line1\nline2')).toBe('"line1\nline2"');
    expect(csvCell('a;b')).toBe('"a;b"');
    expect(csvCell(' padded')).toBe('" padded"');
  });
  it('neutralises spreadsheet formulas but keeps negative numbers', () => {
    expect(csvCell('=SUM(A1:A2)')).toBe("'=SUM(A1:A2)");
    expect(csvCell('@cmd')).toBe("'@cmd");
    expect(csvCell('+98 21')).toBe("'+98 21");
    expect(csvCell('-12.5')).toBe('-12.5');
    expect(csvCell(-12.5)).toBe('-12.5');
  });
  it('writes null/undefined as empty, numbers verbatim, Persian unchanged', () => {
    expect(csvCell(null)).toBe('');
    expect(csvCell(undefined)).toBe('');
    expect(csvCell(46500000000)).toBe('46500000000');
    expect(csvCell('شرکت فولاد، نمونه')).toBe('شرکت فولاد، نمونه');
  });
  it('builds a document with BOM, header row and CRLF', () => {
    const csv = toCsv(['no', 'party'], [['PV-1', 'Steel, Co.'], ['PV-2', 'Cement']]);
    expect(csv.charCodeAt(0)).toBe(0xfeff);
    expect(csv.slice(1)).toBe('no,party\r\nPV-1,"Steel, Co."\r\nPV-2,Cement');
    expect(toCsv(['a'], [], { bom: false })).toBe('a');
  });
});

describe('persistence adapters (views and column visibility)', () => {
  const fakeStorage = (): StorageLike & { data: Map<string, string> } => {
    const data = new Map<string, string>();
    return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => { data.set(k, v); } };
  };

  it('round-trips column visibility, widths and page size through storage', () => {
    const s = fakeStorage();
    const a = createStorageAdapter('pax:test', s);
    expect(a.loadPrefs()).toEqual({});
    a.savePrefs({ visibility: { description: false, account: true }, sizing: { amount: 200 }, pageSize: 50 });
    expect(s.data.has('pax:test-prefs')).toBe(true);
    const b = createStorageAdapter('pax:test', s); // a new session reads the same storage
    expect(b.loadPrefs()).toEqual({ visibility: { description: false, account: true }, sizing: { amount: 200 }, pageSize: 50 });
  });

  it('saves and reloads custom views; keeps the legacy key layout', () => {
    const s = fakeStorage();
    const a = createStorageAdapter('pax-ui-preview:fin', s);
    a.saveViews([{ id: 'v1', name: 'Big EUR', filters: [{ id: 'f1', field: 'currency', op: 'is', value: 'EUR' }], group: 'status' }]);
    expect(s.data.has('pax-ui-preview:fin-views')).toBe(true);
    expect(createStorageAdapter('pax-ui-preview:fin', s).loadViews()).toEqual([
      { id: 'v1', name: 'Big EUR', filters: [{ id: 'f1', field: 'currency', op: 'is', value: 'EUR' }], group: 'status' },
    ]);
  });

  it('ignores corrupt or foreign data instead of throwing', () => {
    const s = fakeStorage();
    s.setItem('k-views', '{not json');
    s.setItem('k-prefs', JSON.stringify({ visibility: { a: 'yes', b: false }, sizing: { c: -1 }, pageSize: 'x' }));
    const a = createStorageAdapter('k', s);
    expect(a.loadViews()).toEqual([]);
    expect(a.loadPrefs()).toEqual({ visibility: { b: false }, sizing: {} });
    s.setItem('k-views', JSON.stringify([{ id: 1 }, { id: 'ok', filters: [], group: 'none' }]));
    expect(a.loadViews().map((v) => v.id)).toEqual(['ok']);
    expect(createStorageAdapter('k', null).loadPrefs()).toEqual({});
  });

  it('memory adapter isolates copies', () => {
    const m = createMemoryAdapter();
    const views = [{ id: 'v', filters: [{ id: 'f', field: 'x', op: 'is' as const, value: '1' }], group: 'none' }];
    m.saveViews(views);
    m.loadViews()[0].filters[0].value = 'changed';
    expect(m.loadViews()[0].filters[0].value).toBe('1');
    m.savePrefs({ visibility: { x: false } });
    expect(m.loadPrefs()).toEqual({ visibility: { x: false } });
  });
});

describe('labels and formatting', () => {
  const flat = (o: object): string[] => Object.entries(o).flatMap(([k, v]) => (v && typeof v === 'object' ? flat(v).map((x) => `${k}.${x}`) : [k])).sort();

  it('fa, en and fr have the same keys and an operator label for every operator', () => {
    expect(flat(DATA_TABLE_LABELS.fa)).toEqual(flat(DATA_TABLE_LABELS.en));
    expect(flat(DATA_TABLE_LABELS.fr)).toEqual(flat(DATA_TABLE_LABELS.en));
    const all = new Set(Object.values(OPERATORS).flat());
    for (const lang of ['fa', 'en', 'fr'] as const) for (const op of all) expect(DATA_TABLE_LABELS[lang].ops[op], `${lang}.${op}`).toBeTruthy();
  });

  it('Persian labels contain no English words and no Arabic yeh/kaf', () => {
    const strings = flat(DATA_TABLE_LABELS.fa).map((k) => {
      const v = k.split('.').reduce<unknown>((o, p) => (o as Record<string, unknown>)[p], DATA_TABLE_LABELS.fa);
      return typeof v === 'function' ? (v as (...a: string[]) => string)('۱', '۲') : String(v);
    });
    const offenders = strings.filter((s) => /[A-Za-z]{2,}/.test(s.replace(/\b(CSV|PDF|J|K|X|Enter)\b/g, '')) || /[يك]/.test(s));
    expect(offenders).toEqual([]);
  });

  it('formats Persian digits, keeps minor units per currency', () => {
    const fa = defaultTableFormat('fa');
    expect(fa.number(1234)).toBe('۱٬۲۳۴');
    const en = defaultTableFormat('en');
    expect(en.amount(12_000_000_000, 'IRR')).toBe('12,000,000,000');
    expect(en.amount(85250.5, 'EUR')).toBe('85,250.50');
    expect(defaultTableFormat('fr').number(1234)).toMatch(/^1\s?234$/u);
  });
});

describe('responsive breakpoints', () => {
  it('maps widths to layouts from the BREAKPOINTS tokens', () => {
    expect(layoutForWidth(360)).toBe('mobile');
    expect(layoutForWidth(390)).toBe('mobile');
    expect(layoutForWidth(767)).toBe('mobile');
    expect(layoutForWidth(BREAKPOINTS.md)).toBe('tablet');
    expect(layoutForWidth(1023)).toBe('tablet');
    expect(layoutForWidth(BREAKPOINTS.lg)).toBe('desktop');
    expect(layoutForWidth(1440)).toBe('desktop');
  });
  it('Tailwind breakpoints in styles.css equal the tokens', () => {
    const css = readFileSync(new URL('../src/styles.css', import.meta.url), 'utf8');
    for (const [k, v] of Object.entries(BREAKPOINTS)) expect(css).toContain(`--breakpoint-${k}: ${v}px;`);
  });
});
