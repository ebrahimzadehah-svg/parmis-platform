/* F-9a (TR-02, TR-05): cheque books and the Sayad identifier. A bank account's cheque books hold numbered leaves (first
   number and count); once a bank account has a book, a cheque drawn on it must be a leaf of one of its open books, not
   used before and not spoiled. The leaves used, spoiled and free are counted per book. The Sayad identifier is the
   16-digit national number of an Iranian cheque (digits only; Persian digits are read). */
import { toEn } from './legacy/dates.js';

export interface ChequeBook { id: string; firstNo: number; leaves: number; state: 'active' | 'closed' }
export type LeafIssue = 'no-book' | 'closed' | 'used' | 'spoiled' | 'not-a-number';

export const normalizeSayad = (v: string | null | undefined): string | null => { const s = toEn(v ?? '').replace(/[\s-]/g, ''); return s ? s : null; };
export const validSayad = (v: string | null): boolean => v === null || /^\d{16}$/.test(v);

/* the book a leaf belongs to, or why it cannot be used; with no book for the bank there is nothing to check */
export function leafCheck(number: string, books: readonly ChequeBook[], used: ReadonlySet<string>, spoiled: ReadonlySet<string>): { bookId: string | null } | { issue: LeafIssue } {
  if (!books.length) return { bookId: null };
  const n = toEn(number).trim();
  if (!/^\d{1,15}$/.test(n)) return { issue: 'not-a-number' };
  const v = Number(n);
  const book = books.find((b) => v >= b.firstNo && v < b.firstNo + b.leaves);
  if (!book) return { issue: 'no-book' };
  if (book.state !== 'active') return { issue: 'closed' };
  const key = String(v);
  if (spoiled.has(key)) return { issue: 'spoiled' };
  if (used.has(key)) return { issue: 'used' };
  return { bookId: book.id };
}

/* the leaves of one book: used, spoiled, free, and the next free one */
export function bookLeaves(book: ChequeBook, used: ReadonlySet<string>, spoiled: ReadonlySet<string>): { used: number; spoiled: number; free: number; nextFree: string | null } {
  let u = 0, s = 0, next: string | null = null;
  for (let i = 0; i < book.leaves; i++) {
    const k = String(book.firstNo + i);
    if (spoiled.has(k)) s++; else if (used.has(k)) u++; else if (next === null) next = k;
  }
  return { used: u, spoiled: s, free: book.leaves - u - s, nextFree: next };
}
