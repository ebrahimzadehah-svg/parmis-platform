import { createServer, type Server } from 'node:http';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MemoryCache, tenantKey } from '../src/kernel/cache';
import { isPrivateAddress, outboundFetch, outboundStream, OutboundError } from '../src/kernel/outbound-http';
import { LocalFileStorage, storageKey, UrlSigner } from '../src/kernel/storage';

const T1 = '0190f5a2-0000-7000-8000-00000000000a';
const T2 = '0190f5a2-0000-7000-8000-00000000000b';

let server: Server; let port = 0;
beforeAll(async () => {
  server = createServer((req, res) => {
    if (req.url === '/big') { res.end('x'.repeat(5000)); return; }
    if (req.url === '/slow') { setTimeout(() => res.end('late'), 500); return; }
    if (req.url === '/redirect-away') { res.statusCode = 302; res.setHeader('location', 'https://evil.example/'); res.end(); return; }
    res.end('ok');
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', () => r()));
  port = (server.address() as { port: number }).port;
});
afterAll(() => new Promise<void>((r) => server.close(() => r())));

const ok = { allowHosts: ['127.0.0.1'], allowLoopbackForTests: true };
const codeOf = async (p: Promise<unknown>) => { try { await p; return 'ok'; } catch (e) { return e instanceof OutboundError ? e.code : String(e); } };

describe('outbound HTTP (PR-10, SSRF)', () => {
  it('fetches from an allowed host', async () => {
    const r = await outboundFetch(`http://127.0.0.1:${port}/`, ok);
    expect(new TextDecoder().decode(r.body)).toBe('ok');
  });
  it('refuses plain http, hosts not on the list, and private addresses', async () => {
    expect(await codeOf(outboundFetch('http://example.com/', { allowHosts: ['example.com'] }))).toBe('not-https');
    expect(await codeOf(outboundFetch('https://example.com/', { allowHosts: ['other.example'] }))).toBe('host-not-allowed');
    expect(await codeOf(outboundFetch('https://10.0.0.5/', { allowHosts: ['10.0.0.5'] }))).toBe('private-address');
    expect(await codeOf(outboundFetch('https://169.254.169.254/latest/meta-data', { allowHosts: ['169.254.169.254'] }))).toBe('private-address');
  });
  it('enforces the size cap, the time limit, and refuses redirects to other hosts', async () => {
    expect(await codeOf(outboundFetch(`http://127.0.0.1:${port}/big`, { ...ok, maxBytes: 1000 }))).toBe('too-large');
    expect(await codeOf(outboundFetch(`http://127.0.0.1:${port}/slow`, { ...ok, timeoutMs: 100 }))).toBe('timeout');
    expect(await codeOf(outboundFetch(`http://127.0.0.1:${port}/redirect-away`, ok))).toBe('redirect-refused');
  });
  it('streams with the same checks', async () => {
    const r = await outboundStream(`http://127.0.0.1:${port}/`, ok);
    expect(await new Response(r.stream).text()).toBe('ok');
  });
  it('classifies private ranges', () => {
    for (const ip of ['10.1.2.3', '172.16.0.1', '192.168.1.1', '127.0.0.1', '::1', 'fd00::1', '::ffff:10.0.0.1', '100.64.0.1']) expect(isPrivateAddress(ip)).toBe(true);
    for (const ip of ['109.234.167.238', '8.8.8.8', '2a00:1450::1']) expect(isPrivateAddress(ip)).toBe(false);
  });
});

describe('file storage (TENANCY_MODEL 4)', () => {
  it('keys live under tenants/<id>/ and cannot escape', () => {
    expect(storageKey(T1, 'documents', 'a.pdf')).toBe(`tenants/${T1}/documents/a.pdf`);
    expect(() => storageKey('nope', 'a')).toThrow();
    expect(() => storageKey(T1, '..', 'x')).toThrow();
    expect(() => storageKey(T1, 'a/b')).toThrow();
  });
  it('local adapter round-trips and refuses keys outside tenants/', async () => {
    const root = await mkdtemp(join(tmpdir(), 'pax-storage-'));
    try {
      const s = new LocalFileStorage(root);
      const k = storageKey(T1, 'x.txt');
      await s.put(k, new TextEncoder().encode('hello'));
      expect(new TextDecoder().decode(await s.get(k))).toBe('hello');
      await expect(s.put('other/x.txt', new Uint8Array())).rejects.toThrow();
      await s.delete(k);
      await expect(s.get(k)).rejects.toThrow();
    } finally { await rm(root, { recursive: true, force: true }); }
  });
  it('signed URLs expire after five minutes and are bound to the key', () => {
    const signer = new UrlSigner(randomBytes(32));
    const k = storageKey(T1, 'x.pdf'); const t0 = Date.now();
    const { exp, sig } = signer.sign(k, t0);
    expect(signer.verify(k, exp, sig, t0 + 60_000)).toBe(true);
    expect(signer.verify(k, exp, sig, t0 + 301_000)).toBe(false);
    expect(signer.verify(storageKey(T2, 'x.pdf'), exp, sig, t0)).toBe(false);
    expect(signer.verify(k, exp + 100, sig, t0)).toBe(false);
  });
});

describe('cache (TENANCY_MODEL 4)', () => {
  it('requires a tenant or platform prefix, expires, and clears one tenant only', async () => {
    const c = new MemoryCache();
    expect(() => c.set('ent', 1, 1000)).toThrow();
    c.set(tenantKey(T1, 'authz', 'm1'), 'a', 1000); c.set(tenantKey(T2, 'authz', 'm1'), 'b', 1000); c.set('p:catalogue', 'c', 1000);
    c.clearTenant(T1);
    expect(c.get(tenantKey(T1, 'authz', 'm1'))).toBeUndefined();
    expect(c.get(tenantKey(T2, 'authz', 'm1'))).toBe('b');
    c.set(tenantKey(T2, 'short'), 1, 1);
    await new Promise((r) => setTimeout(r, 5));
    expect(c.get(tenantKey(T2, 'short'))).toBeUndefined();
  });
});
