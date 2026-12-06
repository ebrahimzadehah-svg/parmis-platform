/* F-10a (FA-02, FA-03, FA-05, FA-10): the register around the depreciation rules of fixed-assets.ts.
   - A class (buildings, vehicles, computers…) gives a new asset its accounts, method and life, whether it is depreciated
     at all (land is not) and its tag: the class prefix and the next number, or a tag written by hand.
   - An asset that was already in the books before PAX (an opening asset) carries the depreciation accumulated before
     and the months already used: its cost and accumulated depreciation are in the opening balances, so no voucher is
     made, and depreciation goes on from the first period in PAX for the life that is left.
   - Many opening assets can be pasted from a spreadsheet: one row each, read and checked here before anything is sent.
   Pure rules. */
import Decimal from 'decimal.js';
import { toEn } from './legacy/dates.js';

/* the tag of the n-th asset of a class: its prefix and the number on four digits (or more when needed) */
export const assetTag = (prefix: string, n: number) => `${prefix}-${String(n).padStart(4, '0')}`;

export type AssetOpeningIssue = 'accumulated' | 'months';
/* an opening asset: what was depreciated cannot exceed what is depreciable, nor the months used exceed the life */
export function openingIssue(o: { cost: string; residual: string; accumulated: string; monthsUsed: number; lifeMonths: number | null; depreciable: boolean }): AssetOpeningIssue | null {
  const acc = new Decimal(o.accumulated || 0);
  if (acc.lt(0) || (!o.depreciable && acc.gt(0)) || acc.gt(new Decimal(o.cost).minus(o.residual || 0))) return 'accumulated';
  if (!Number.isInteger(o.monthsUsed) || o.monthsUsed < 0 || (o.lifeMonths !== null && o.monthsUsed > o.lifeMonths)) return 'months';
  return null;
}

export interface PastedAsset { code: string; name: string; cls: string; cost: string; accumulated: string; monthsUsed: number; inService: string; custodian: string | null; location: string | null }
export type PasteIssue = 'columns' | 'code' | 'name' | 'cost' | 'accumulated' | 'months' | 'date' | 'duplicate';
const num = (v: string) => toEn(v ?? '').replace(/[,٬\s]/g, '');
const isAmount = (v: string) => /^\d{1,20}(\.\d{1,4})?$/.test(v);

/* rows pasted from a spreadsheet (tabs, or semicolons): code, name, class, cost, accumulated depreciation, months used,
   date in service (YYYY-MM-DD), and optionally custodian and location; a first row of titles is skipped */
export function parseAssetPaste(text: string): { rows: PastedAsset[]; issues: { row: number; issue: PasteIssue }[] } {
  const lines = text.split(/\r?\n/).map((l) => l.replace(/\s+$/, '')).filter((l) => l.trim() !== '');
  const rows: PastedAsset[] = []; const issues: { row: number; issue: PasteIssue }[] = [];
  const seen = new Set<string>();
  lines.forEach((l, i) => {
    const c = (l.includes('\t') ? l.split('\t') : l.split(';')).map((x) => x.trim());
    if (i === 0 && c.length >= 4 && !isAmount(num(c[3] ?? ''))) return;
    const row = i + 1;
    if (c.length < 7) { issues.push({ row, issue: 'columns' }); return; }
    const [code, name, cls, cost, acc, months, date, custodian, location] = c as [string, string, string, string, string, string, string, string?, string?];
    const m = num(months);
    const d = toEn(date);
    const issue: PasteIssue | null = !code || code.length > 40 ? 'code' : seen.has(code) ? 'duplicate' : !name || name.length < 2 ? 'name' : !isAmount(num(cost)) || Number(num(cost)) <= 0 ? 'cost'
      : !isAmount(num(acc) || '0') || Number(num(acc) || 0) > Number(num(cost)) ? 'accumulated' : !/^\d{1,4}$/.test(m || '0') ? 'months' : !/^\d{4}-\d{2}-\d{2}$/.test(d) ? 'date' : null;
    if (issue) { issues.push({ row, issue }); return; }
    seen.add(code);
    rows.push({ code, name, cls, cost: num(cost), accumulated: num(acc) || '0', monthsUsed: Number(m || 0), inService: d, custodian: custodian?.trim() || null, location: location?.trim() || null });
  });
  return { rows, issues };
}
