/* GL-20 (F-8): the opening balances of a company's first fiscal year, pasted from a spreadsheet (another program's trial
   balance). Each row: account, [details], debit, credit — separated by tabs, semicolons or commas. Details may be several,
   joined by "/" (up to four). Persian or Arabic digits and thousands separators are read; a header row is skipped. Nothing
   is guessed: a row that cannot be read is reported with its number, and the others are kept. */
import { toEn } from './legacy/dates.js';

export interface OpeningLine { account: string; details: (string | null)[]; debit: string; credit: string }
export type OpeningIssue = 'account' | 'amount' | 'both-sides' | 'columns';

/* the book's standard decides the separators (audit A-05): a French book writes 1 234,56 (space or no-break space for
   thousands, comma for decimals; a dot is ambiguous and reported); an Iranian one 1,234,567 or ۱٬۲۳۴٫۵ (comma for
   thousands; a comma followed by one or two digits at the end looks like a decimal comma and is reported, never guessed) */
const amount = (s: string, standard: 'ir' | 'fr'): string | null => {
  const t = toEn(s).trim();
  if (t === '') return '0';
  let v: string;
  if (standard === 'fr') {
    if (t.includes('.')) return null;
    v = t.replace(/[\s\u00a0\u202f]/g, '').replace(',', '.');
    if ((v.match(/\./g) ?? []).length > 1) return null;
  } else {
    if (/,\d{1,2}$/.test(t)) return null;
    v = t.replace(/[\s,\u00a0\u202f]/g, '');
  }
  return /^\d{1,20}(\.\d{1,4})?$/.test(v) ? v.replace(/^0+(?=\d)/, '') : null;
};

export function parseOpeningPaste(text: string, standard: 'ir' | 'fr' = 'ir'): { lines: OpeningLine[]; issues: { row: number; issue: OpeningIssue }[] } {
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
    const debit = amount(cells[cells.length - 2]!, standard); const credit = amount(cells[cells.length - 1]!, standard);
    if (debit === null || credit === null) { issues.push({ row: i + 1, issue: 'amount' }); return; }
    if (Number(debit) > 0 && Number(credit) > 0) { issues.push({ row: i + 1, issue: 'both-sides' }); return; }
    if (Number(debit) === 0 && Number(credit) === 0) return;
    lines.push({ account: acc, details: [...det, null, null, null, null].slice(0, 4), debit, credit });
  });
  return { lines, issues };
}
