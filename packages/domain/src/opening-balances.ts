/* GL-20 (F-8): the opening balances of a company's first fiscal year, pasted from a spreadsheet (another program's trial
   balance). Each row: account, [details], debit, credit — separated by tabs, semicolons or commas. Details may be several,
   joined by "/" (up to four). Persian or Arabic digits and thousands separators are read; a header row is skipped. Nothing
   is guessed: a row that cannot be read is reported with its number, and the others are kept. */
import { toEn } from './legacy/dates.js';

export interface OpeningLine { account: string; details: (string | null)[]; debit: string; credit: string }
export type OpeningIssue = 'account' | 'amount' | 'both-sides' | 'columns';

const amount = (s: string): string | null => {
  const v = toEn(s).replace(/[\s,]/g, '');
  if (v === '') return '0';
  return /^\d{1,20}(\.\d{1,4})?$/.test(v) ? v.replace(/^0+(?=\d)/, '') : null;
};

export function parseOpeningPaste(text: string): { lines: OpeningLine[]; issues: { row: number; issue: OpeningIssue }[] } {
  const lines: OpeningLine[] = []; const issues: { row: number; issue: OpeningIssue }[] = [];
  const rows = text.replace(/\r/g, '').split('\n');
  rows.forEach((raw, i) => {
    if (!raw.trim()) return;
    const sep = raw.includes('\t') ? '\t' : raw.includes(';') ? ';' : ',';
    /* a comma inside an amount (1,200,000) only splits when no tab or semicolon is used: such a sheet must use them */
    const cells = raw.split(sep).map((c) => c.trim());
    const acc = toEn(cells[0] ?? '');
    if (!/^\d{1,20}$/.test(acc)) { if (i === 0) return; issues.push({ row: i + 1, issue: 'account' }); return; }
    if (cells.length !== 3 && cells.length !== 4) { issues.push({ row: i + 1, issue: 'columns' }); return; }
    const det = cells.length === 4 ? cells[1]!.split('/').map((x) => x.trim() || null).slice(0, 4) : [];
    const debit = amount(cells[cells.length - 2]!); const credit = amount(cells[cells.length - 1]!);
    if (debit === null || credit === null) { issues.push({ row: i + 1, issue: 'amount' }); return; }
    if (Number(debit) > 0 && Number(credit) > 0) { issues.push({ row: i + 1, issue: 'both-sides' }); return; }
    if (Number(debit) === 0 && Number(credit) === 0) return;
    lines.push({ account: acc, details: [...det, null, null, null, null].slice(0, 4), debit, credit });
  });
  return { lines, issues };
}
