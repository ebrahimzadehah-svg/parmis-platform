import { describe, expect, it } from 'vitest';
import { persianWords, rialToToman } from '../src';

/* GL-28 (F-8): amounts read back in words and in toman, so a toman is not typed where rials are meant. */
describe('amounts in words', () => {
  it('reads Persian amounts as they are written on cheques', () => {
    expect(persianWords(0)).toBe('صفر');
    expect(persianWords(15)).toBe('پانزده');
    expect(persianWords(120)).toBe('صد و بیست');
    expect(persianWords(1200000)).toBe('یک میلیون و دویست هزار');
    expect(persianWords('18,500,000')).toBe('هجده میلیون و پانصد هزار');
    expect(persianWords(2005000000)).toBe('دو میلیارد و پنج میلیون');
    expect(persianWords('۳۰۰۰۰۰۰۰')).toBe('سی میلیون');
    expect(persianWords(1000000000000)).toBe('یک هزار میلیارد');
  });
  it('refuses what is not a whole amount in range', () => {
    expect(persianWords('12.5')).toBeNull();
    expect(persianWords('abc')).toBeNull();
    expect(persianWords('1000000000000000')).toBeNull();
  });
  it('one toman is ten rials, with the remainder kept', () => {
    expect(rialToToman('1200000')).toEqual({ toman: '120000', rest: '0' });
    expect(rialToToman('1205')).toEqual({ toman: '120', rest: '5' });
  });
});
