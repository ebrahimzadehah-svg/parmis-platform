/* Statutory report engine, step F-7d (ADR-077; docs/modules/IR_TAX_RETURN_DESIGN.md). A form is versioned per year and
   made of tables; a table is made of lines. A line is either the sum of the accounts it maps (by code prefix: within a
   table each account goes to the line with its longest matching prefix, so nothing is counted twice), a formula of
   other lines of the table, a manual figure, or a heading. Each sum reads one measure of the account balances: the
   movement of the year, the balance at its start or at its end; its sign turns debit-positive balances into the form's
   reading (an income or a liability shown positive). Accounts with a balance that no line of a "covering" table takes
   are reported, so nothing is lost. Adjustments (with their reason) override a line's computed value and the formulas
   follow. Pure rules, exact decimals. */
import Decimal from 'decimal.js';

export type Measure = 'movement' | 'opening' | 'closing';
export interface FormLine {
  key: string; label: string; kind: 'sum' | 'formula' | 'manual' | 'heading' | 'ref' | 'percent'; prefixes?: string[]; sign?: 1 | -1; formula?: { key: string; sign: 1 | -1 }[]; total?: boolean;
  /* a sum reading another measure than the table's (a start-of-year balance in a table of the year's movement) */
  from?: Measure;
  /* ref: the value of a line of another table ("table.line"); percent: base x rate / 100, never below zero */
  ref?: string; base?: string; rate?: string;
  /* manual: the figure until it is adjusted; unit: how the figure reads */
  default?: string; unit?: 'amount' | 'percent';
}
export interface FormTable { key: string; title: string; covers?: string[]; measures: Measure[]; lines: FormLine[] }
export interface AccountBalance { account: string; opening: string; movement: string; closing: string }
export interface LineValue { key: string; label: string; kind: FormLine['kind']; total: boolean; unit: 'amount' | 'percent'; values: Record<string, string>; computed: Record<string, string>; accounts: string[]; adjusted: boolean }

/* the line of a table that takes an account: the longest matching prefix among its sum lines */
export function lineOf(table: FormTable, account: string, prefixesOf: (l: FormLine) => string[]): string | null {
  let best: string | null = null; let len = -1;
  for (const l of table.lines) {
    if (l.kind !== 'sum') continue;
    for (const p of prefixesOf(l)) if (p && account.startsWith(p) && p.length > len) { best = l.key; len = p.length; }
  }
  return best;
}

export function computeTable(table: FormTable, balances: readonly AccountBalance[], decimals: number, o: { prefixes?: Readonly<Record<string, string[]>>; adjustments?: Readonly<Record<string, Readonly<Record<string, string>>>>; refs?: Readonly<Record<string, Readonly<Record<string, string>>>> } = {}): { lines: LineValue[]; uncovered: AccountBalance[] } {
  const prefixesOf = (l: FormLine) => o.prefixes?.[l.key] ?? l.prefixes ?? [];
  const sums = new Map<string, Record<Measure, Decimal>>();
  const accountsOf = new Map<string, string[]>();
  const uncovered: AccountBalance[] = [];
  const covers = table.covers ?? [];
  for (const b of balances) {
    const k = lineOf(table, b.account, prefixesOf);
    if (!k) {
      const nonZero = table.measures.some((m) => !new Decimal(b[m]).isZero());
      if (nonZero && covers.some((c) => b.account.startsWith(c))) uncovered.push(b);
      continue;
    }
    const cur = sums.get(k) ?? { movement: new Decimal(0), opening: new Decimal(0), closing: new Decimal(0) };
    for (const m of ['movement', 'opening', 'closing'] as const) cur[m] = cur[m].plus(b[m]);
    sums.set(k, cur);
    accountsOf.set(k, [...(accountsOf.get(k) ?? []), b.account]);
  }
  const f = (x: Decimal) => x.toFixed(decimals);
  const fx = (l: FormLine, x: Decimal) => (l.unit === 'percent' ? x.toString() : f(x));
  const value = new Map<string, Record<string, Decimal>>();
  const computed = new Map<string, Record<string, Decimal>>();
  const out: LineValue[] = [];
  for (const l of table.lines) {
    const c: Record<string, Decimal> = {};
    for (const m of table.measures) {
      if (l.kind === 'sum') c[m] = (sums.get(l.key)?.[l.from ?? m] ?? new Decimal(0)).times(l.sign ?? 1);
      else if (l.kind === 'ref') c[m] = new Decimal(o.refs?.[l.ref ?? '']?.[m] ?? 0);
      else if (l.kind === 'percent') { const b = value.get(l.base ?? '')?.[m] ?? new Decimal(0); const r = value.get(l.rate ?? '')?.[m] ?? new Decimal(0); c[m] = Decimal.max(b, 0).times(r).div(100).toDecimalPlaces(decimals, Decimal.ROUND_HALF_UP); }
      else if (l.kind === 'manual') c[m] = new Decimal(l.default ?? 0);
      else if (l.kind === 'formula') c[m] = (l.formula ?? []).reduce((s, t) => s.plus((value.get(t.key)?.[m] ?? new Decimal(0)).times(t.sign)), new Decimal(0));
      else c[m] = new Decimal(0);
    }
    const adj = o.adjustments?.[l.key];
    const v: Record<string, Decimal> = { ...c };
    if (adj && l.kind !== 'heading') for (const [m, x] of Object.entries(adj)) if (table.measures.includes(m as Measure)) v[m] = new Decimal(x);
    computed.set(l.key, c); value.set(l.key, v);
    out.push({ key: l.key, label: l.label, kind: l.kind, total: !!l.total, unit: l.unit ?? 'amount', values: Object.fromEntries(Object.entries(v).map(([m, x]) => [m, fx(l, x)])), computed: Object.fromEntries(Object.entries(c).map(([m, x]) => [m, fx(l, x)])), accounts: accountsOf.get(l.key) ?? [], adjusted: !!adj && Object.keys(adj).length > 0 });
  }
  return { lines: out, uncovered };
}
