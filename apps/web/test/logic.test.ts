import { describe, expect, it, vi } from 'vitest';
import { makeFmt, sepOf, toInstant } from '../src/lib/format';
import { routeForLink } from '../src/lib/links';
import { loadPrefs } from '../src/lib/prefs';
import { href, parseHash } from '../src/lib/router';

describe('hash router', () => {
  it('parses path, segments and query', () => {
    const r = parseHash('#/reset-password?token=abc_DEF-123');
    expect(r.path).toBe('/reset-password');
    expect(r.query.get('token')).toBe('abc_DEF-123');
    expect(parseHash('#/requests/0190f5a2-1111-7000-8000-000000000001').segments).toEqual(['requests', '0190f5a2-1111-7000-8000-000000000001']);
    expect(parseHash('').path).toBe('/');
    expect(parseHash('#/').segments).toEqual([]);
  });
  it('builds hrefs and drops undefined query values', () => {
    expect(href('/account', { tab: 'security', x: undefined })).toBe('#/account?tab=security');
    expect(href('/')).toBe('#/');
  });
  it('matches the e-mail links of the API (identity appLink)', () => {
    const link = 'https://staging.example/app/#/accept-invitation?token=' + 'a'.repeat(43);
    expect(parseHash(new URL(link).hash).query.get('token')).toBe('a'.repeat(43));
  });
});

describe('notification links', () => {
  const id = '0190f5a2-1111-7000-8000-000000000001';
  it('maps the workflow links to the request page', () => {
    expect(routeForLink(`/inbox/${id}`)).toBe(`/requests/${id}`);
    expect(routeForLink(`/requests/${id}`)).toBe(`/requests/${id}`);
    expect(routeForLink('/projects')).toBe('/projects');
  });
  it('never navigates outside the app', () => {
    for (const l of ['https://evil.example', '//evil.example/x', 'javascript:alert(1)', '/requests/../../x', '/inbox/not-a-uuid', null, '']) expect(routeForLink(l)).toBeNull();
  });
});

describe('dates', () => {
  it('reads database instants as UTC', () => {
    expect(toInstant('2026-11-26 09:30:00.000')!.toISOString()).toBe('2026-11-26T09:30:00.000Z');
    expect(toInstant('2026-11-26T09:30:00.000Z')!.toISOString()).toBe('2026-11-26T09:30:00.000Z');
    expect(toInstant('2026-11-26')!.toISOString()).toBe('2026-11-26T12:00:00.000Z');
    expect(toInstant(null)).toBeNull();
    expect(toInstant('garbage')).toBeNull();
  });
  it('formats with the Persian calendar in fa and keeps an em dash for no date', () => {
    const fa = makeFmt('fa');
    expect(fa.date('2026-03-21')).toMatch(/۱۴۰۵/);
    expect(makeFmt('en').date('2026-03-21')).toMatch(/2026/);
    expect(fa.date(null)).toBe('—');
  });
  it('DEF-141: the separator beside numbers is the Persian comma in fa, the middle dot elsewhere', () => {
    expect(makeFmt('fa').sep).toBe('، ');
    expect(sepOf('fa')).toBe('، ');
    expect(makeFmt('en').sep).toBe(' · ');
    expect(sepOf('fr')).toBe(' · ');
  });
  it('relative times', () => {
    const now = Date.parse('2026-11-26T10:00:00Z');
    expect(makeFmt('en', () => now).ago('2026-11-26 09:55:00')).toMatch(/5 min/);
  });
});

describe('preferences', () => {
  it('defaults to Persian and light, rejects unknown values', () => {
    /* ADR-081: dark by default on a computer, system on a touch screen; an old stored 'light' without a choice is not a choice */
    expect(loadPrefs(null, '', false)).toEqual({ lang: 'fa', theme: 'dark', collapsed: false, density: 'compact' });
    expect(loadPrefs(null, '', true).theme).toBe('system');
    expect(loadPrefs({ getItem: () => '{"lang":"xx","theme":"neon","collapsed":true}' }, '', false)).toEqual({ lang: 'fa', theme: 'dark', collapsed: true, density: 'compact' });
    expect(loadPrefs({ getItem: () => '{"lang":"fr","theme":"light"}' }, '', false).theme).toBe('dark');
    expect(loadPrefs({ getItem: () => '{"lang":"fr","theme":"light","themeSet":true}' }, '', false)).toEqual({ lang: 'fr', theme: 'light', themeSet: true, collapsed: false, density: 'compact' });
    expect(loadPrefs({ getItem: () => '{"theme":"system","themeSet":true}' }, '', false).theme).toBe('system');
    expect(loadPrefs({ getItem: () => 'not json' }).lang).toBe('fa');
  });
  it('the language passed by the website link wins (/app/?lang=en)', () => {
    expect(loadPrefs({ getItem: () => '{"lang":"fa"}' }, '?lang=en').lang).toBe('en');
    expect(loadPrefs({ getItem: () => '{"lang":"fr"}' }, '?lang=xx').lang).toBe('fr');
  });
});

describe('printed documents: the signature block (AUD-002)', () => {
  it('spreads the boxes over balanced rows of at most four', async () => {
    const { signatureColumns } = await import('../src/lib/print');
    expect([1, 2, 3, 4, 5, 6, 7, 8, 9].map(signatureColumns)).toEqual([1, 2, 3, 4, 3, 3, 4, 4, 3]);
  });
});

describe('reading again what the network dropped (staging finding of 1405/09/12)', () => {
  it('a read or a keyed company write the network dropped is sent once more; a sign-in write never', async () => {
    const { api } = await import('../src/lib/api');
    const real = globalThis.fetch;
    const ok = () => new Response(JSON.stringify({ items: [1] }), { status: 200, headers: { 'content-type': 'application/json' } });
    try {
      let n = 0;
      globalThis.fetch = (async () => { n++; if (n === 1) throw new TypeError('Failed to fetch'); return ok(); }) as typeof fetch;
      expect(await api('GET', '/x')).toEqual({ items: [1] }); expect(n).toBe(2);
      n = 0;
      globalThis.fetch = (async () => { n++; return n === 1 ? new Response('bad gateway', { status: 502 }) : ok(); }) as typeof fetch;
      expect(await api('GET', '/x')).toEqual({ items: [1] }); expect(n).toBe(2);
      /* a sign-in write keeps no key on the server: never repeated */
      n = 0;
      globalThis.fetch = (async () => { n++; throw new TypeError('Failed to fetch'); }) as typeof fetch;
      await expect(api('POST', '/identity/sessions', { body: {} })).rejects.toMatchObject({ code: 'network' }); expect(n).toBe(1);
      /* a company write is sent again with the same Idempotency-Key, so the server runs it once */
      n = 0; const keys: string[] = [];
      globalThis.fetch = (async (_u: unknown, init?: RequestInit) => { n++; keys.push(String((init?.headers as Record<string, string>)['idempotency-key'])); if (n === 1) throw new TypeError('Failed to fetch'); return ok(); }) as typeof fetch;
      expect(await api('POST', '/library/items/x/adopt', { body: { versionNo: 1 } })).toEqual({ items: [1] });
      expect(n).toBe(2); expect(keys[0]).toMatch(/^[0-9a-f-]{36}$/); expect(keys[1]).toBe(keys[0]);
      /* the first attempt still running: wait, then the stored answer */
      n = 0;
      globalThis.fetch = (async () => { n++; if (n === 1) throw new TypeError('Failed to fetch'); if (n === 2) return new Response(JSON.stringify({ type: 'https://pax/problems/idempotency-in-progress' }), { status: 409, headers: { 'content-type': 'application/problem+json', 'retry-after': '1' } }); return ok(); }) as typeof fetch;
      expect(await api('POST', '/library/items/x/adopt', { body: { versionNo: 1 } })).toEqual({ items: [1] }); expect(n).toBe(3);
      n = 0;
      globalThis.fetch = (async () => { n++; return new Response(JSON.stringify({ type: 'x/permission-denied' }), { status: 403 }); }) as typeof fetch;
      await expect(api('GET', '/x', { quiet: true })).rejects.toMatchObject({ status: 403 }); expect(n).toBe(1);
      /* DEF-021: a 429 without a body still says why (its header) and how long to wait */
      globalThis.fetch = (async () => new Response(null, { status: 429, headers: { 'x-problem-code': 'throttled', 'retry-after': '60' } })) as typeof fetch;
      await expect(api('POST', '/identity/sessions', { body: {}, quiet: true })).rejects.toMatchObject({ status: 429, code: 'throttled', retryAfterS: 60 });
    } finally { globalThis.fetch = real; }
  });

  it('DEF-021: a sign-in step with no answer ends after the deadline with its own message, not a wait for ever', async () => {
    const { api, NO_ANSWER_MS } = await import('../src/lib/api');
    const real = globalThis.fetch;
    vi.useFakeTimers();
    try {
      /* the host's proxy holds the answer: the request only ends when it is aborted */
      globalThis.fetch = ((_u: unknown, init?: RequestInit) => new Promise((_ok, ko) => init?.signal?.addEventListener('abort', () => ko(new DOMException('aborted', 'AbortError'))))) as typeof fetch;
      const p = api('POST', '/identity/sessions', { body: {}, quiet: true });
      const seen = expect(p).rejects.toMatchObject({ code: 'no-answer' });
      await vi.advanceTimersByTimeAsync(NO_ANSWER_MS + 10);
      await seen;
      /* the caller's own cancel stays a cancel */
      const c = new AbortController();
      const q = api('POST', '/identity/sessions', { body: {}, quiet: true, signal: c.signal });
      c.abort();
      await expect(q).rejects.toMatchObject({ name: 'AbortError' });
    } finally { vi.useRealTimers(); globalThis.fetch = real; }
  });
});
