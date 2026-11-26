import { describe, expect, it } from 'vitest';
import { en } from '../src/i18n/en';
import { fa } from '../src/i18n/fa';

/* Both dictionaries have the same keys, and the Persian one has no English leaking in
   (only codes, acronyms and brand names are allowed in Latin script). */

type Tree = { [k: string]: unknown };

function walk(node: unknown, path: string[], out: Map<string, unknown>) {
  if (node && typeof node === 'object') {
    for (const [k, v] of Object.entries(node as Tree)) walk(v, [...path, k], out);
  } else out.set(path.join('.'), node);
}

const flat = (d: unknown) => {
  const m = new Map<string, unknown>();
  walk(d, [], m);
  return m;
};

const ALLOWED_LATIN = [
  /SOD-0\d/g, /\b(SPI|CPI|WBS|CBS|BAC|CSV|PDF|API|IRR|EUR)\b/g, /finance\.bank-account/g, /\b(Attio|Linear|Plane|PAX)\b/g, /ADR-\d+/g,
  /^English$/g, /member-of/g, /\b[GJKX]\b/g, /\bEnter\b/g, /⌘K/g, /@/g,
];

describe('dictionaries', () => {
  const a = flat(en);
  const b = flat(fa);

  it('have identical keys', () => {
    expect([...b.keys()].sort()).toEqual([...a.keys()].sort());
  });

  it('use functions in the same places with the same arity', () => {
    for (const [k, v] of a) {
      const w = b.get(k);
      expect(typeof w, k).toBe(typeof v);
      if (typeof v === 'function') expect((w as (...x: string[]) => string).length, k).toBe((v as (...x: string[]) => string).length);
    }
  });

  it('Persian strings contain no stray English words', () => {
    const offenders: string[] = [];
    for (const [k, v] of b) {
      const s = typeof v === 'function' ? (v as (...x: string[]) => string)('۱', '۲') : String(v);
      let rest = s;
      for (const re of ALLOWED_LATIN) rest = rest.replace(re, '');
      if (/[A-Za-z]{2,}/.test(rest)) offenders.push(`${k}: ${s}`);
    }
    expect(offenders).toEqual([]);
  });

  it('Persian strings use the Persian yeh and kaf, not Arabic forms', () => {
    const bad = [...b.entries()].filter(([, v]) => typeof v === 'string' && /[يك]/.test(v as string)).map(([k]) => k);
    expect(bad).toEqual([]);
  });
});
