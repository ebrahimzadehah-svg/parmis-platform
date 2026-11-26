/* Text normalization for search and comparison (PR-12; AI_READINESS_ASSESSMENT R-10). One function shared by search,
   uniqueness checks and, later, AI retrieval, so they never disagree:
   - Arabic yeh and kaf variants -> Persian (ي ى -> ی, ك -> ک), teh marbuta and hamza forms kept but heh with hamza
     above folded (ۀ -> ه), tatweel and Arabic diacritics removed
   - Persian and Arabic-Indic digits -> ASCII
   - zero-width non-joiner (nim-fasele) and other zero-width marks -> a plain space (InnoDB FULLTEXT splits on spaces)
   - NFKC, lower case for Latin, collapsed whitespace
   Display text is never changed: this is for indexes and comparisons only. */

const MAP: Record<string, string> = {
  'ي': 'ی', 'ى': 'ی', 'ئ': 'ی', 'ك': 'ک', 'ۀ': 'ه', 'ة': 'ه', 'أ': 'ا', 'إ': 'ا', 'ٱ': 'ا', 'ؤ': 'و',
};
const PERSIAN_DIGITS = '۰۱۲۳۴۵۶۷۸۹';
const ARABIC_DIGITS = '٠١٢٣٤٥٦٧٨٩';

export function normalizeForSearch(input: string): string {
  let s = input.normalize('NFKC');
  s = s.replace(/[ً-ٰٟـ]/g, '');               // diacritics, superscript alef, tatweel
  s = s.replace(/[‌​‍‎‏﻿]/g, ' ');     // ZWNJ, ZWSP, ZWJ, LRM, RLM, BOM
  s = s.replace(/[يىئكۀةأإٱؤ]/g, (c) => MAP[c] ?? c);
  s = s.replace(/[۰-۹]/g, (d) => String(PERSIAN_DIGITS.indexOf(d))).replace(/[٠-٩]/g, (d) => String(ARABIC_DIGITS.indexOf(d)));
  s = s.toLowerCase();
  return s.replace(/\s+/g, ' ').trim();
}

/* Tokens for an index: normalized, split on non-letters/digits, shorter than 2 dropped */
export function searchTokens(input: string): string[] {
  return normalizeForSearch(input).split(/[^\p{L}\p{N}]+/u).filter((t) => t.length >= 2);
}

/* Search index port (PR-12). Implementations: database FULLTEXT now; a dedicated engine or vectors later
   (INFRASTRUCTURE_STRATEGY 3). tenantId is mandatory on every call (C-06: scope before retrieval). */
export interface SearchDocument { tenantId: string; type: string; id: string; text: string; scope: { legalEntityId?: string | null; orgUnitId?: string | null; projectId?: string | null } }
export interface SearchIndex {
  upsert(doc: SearchDocument): Promise<void>;
  remove(tenantId: string, type: string, id: string): Promise<void>;
  query(tenantId: string, text: string, opts: { types?: string[]; limit?: number }): Promise<{ type: string; id: string; score: number }[]>;
}
