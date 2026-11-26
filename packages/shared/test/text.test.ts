import { describe, expect, it } from 'vitest';
import { normalizeForSearch, searchTokens } from '../src';

describe('Persian search normalization (PR-12)', () => {
  it('folds Arabic yeh and kaf, heh with hamza, diacritics and tatweel', () => {
    expect(normalizeForSearch('كيلومتر')).toBe(normalizeForSearch('کیلومتر'));
    expect(normalizeForSearch('خانۀ')).toBe('خانه');
    expect(normalizeForSearch('مـــدیر')).toBe('مدیر');
    expect(normalizeForSearch('مُدیرِ')).toBe('مدیر');
  });
  it('turns the zero-width non-joiner into a space and digits into ASCII', () => {
    expect(normalizeForSearch('می‌خواهم')).toBe('می خواهم');
    expect(normalizeForSearch('پروژه ۱۴۰۵ و ٢٠٢٦')).toBe('پروژه 1405 و 2026');
  });
  it('lower-cases Latin, NFKC, collapses spaces; Persian and French survive', () => {
    expect(normalizeForSearch('  Contrat   ÉTÉ ﬁnal ')).toBe('contrat été final');
    expect(searchTokens('گزارش‌روزانه، پروژه A-12')).toEqual(['گزارش', 'روزانه', 'پروژه', 'a', '12'].filter((t) => t.length >= 2));
  });
});
