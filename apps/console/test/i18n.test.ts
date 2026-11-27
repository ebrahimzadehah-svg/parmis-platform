/* Every language has every key of en, no empty text, and the same {placeholders} */
import { describe, expect, it } from 'vitest';
import { en } from '../src/i18n/en';
import { fa } from '../src/i18n/fa';
import { fr } from '../src/i18n/fr';

type Tree = { [k: string]: string | Tree };
function flat(t: Tree, p = ''): Record<string, string> {
  return Object.entries(t).reduce<Record<string, string>>((acc, [k, v]) => (typeof v === 'string' ? { ...acc, [`${p}${k}`]: v } : { ...acc, ...flat(v, `${p}${k}.`) }), {});
}
const ph = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
const base = flat(en as unknown as Tree);

describe.each([['fa', fa], ['fr', fr]] as const)('%s dictionary', (_, dict) => {
  const d = flat(dict as unknown as Tree);
  it('has exactly the keys of en', () => expect(Object.keys(d).sort()).toEqual(Object.keys(base).sort()));
  it('has no empty text', () => expect(Object.entries(d).filter(([, v]) => !v.trim())).toEqual([]));
  it('keeps the placeholders', () => {
    for (const [k, v] of Object.entries(base)) expect([k, ph(d[k] ?? '')]).toEqual([k, ph(v)]);
  });
});

it('Persian text is Persian (no untranslated English sentences)', () => {
  const d = flat(fa as unknown as Tree);
  const english = Object.entries(d).filter(([, v]) => /^[A-Za-z][a-z]+ [a-z]+ [a-z]+/.test(v));
  expect(english).toEqual([]);
});
