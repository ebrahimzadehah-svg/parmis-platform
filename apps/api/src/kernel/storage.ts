/* File storage port (TENANCY_MODEL 4; SECURITY_ARCHITECTURE 5-4; INFRASTRUCTURE_STRATEGY 3). Keys are always
   tenants/<tenant_id>/...; the local adapter stores outside the web root; an S3-compatible adapter can replace it with
   no module change. Downloads go through the API with a permission check, or through a short signed URL (5 minutes,
   HMAC-SHA-256, nothing stored). */
import { createHmac } from 'node:crypto';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, resolve, sep } from 'node:path';
import { safeEqual } from './crypto';
import { envHome } from './env';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SEGMENT = /^[A-Za-z0-9][A-Za-z0-9._-]{0,120}$/;

export function storageKey(tenantId: string, ...parts: string[]): string {
  if (!UUID.test(tenantId)) throw new Error('storage key needs a tenant id');
  for (const p of parts) if (!SEGMENT.test(p) || p.includes('..')) throw new Error(`invalid storage key segment ${p}`);
  return ['tenants', tenantId.toLowerCase(), ...parts].join('/');
}

export const tenantOfKey = (key: string) => /^tenants\/([0-9a-f-]{36})\//.exec(key)?.[1];

export interface FileStorage {
  put(key: string, data: Uint8Array): Promise<void>;
  get(key: string): Promise<Uint8Array>;
  delete(key: string): Promise<void>;
}

export class LocalFileStorage implements FileStorage {
  constructor(private readonly root: string) {}
  private path(key: string): string {
    if (!tenantOfKey(key)) throw new Error('storage key outside tenants/');
    const p = resolve(this.root, key);
    if (!p.startsWith(resolve(this.root) + sep)) throw new Error('storage key escapes the root');
    return p;
  }
  async put(key: string, data: Uint8Array) { const p = this.path(key); await mkdir(dirname(p), { recursive: true, mode: 0o700 }); await writeFile(p, data, { mode: 0o600 }); }
  async get(key: string) { return new Uint8Array(await readFile(this.path(key))); }
  async delete(key: string) { await rm(this.path(key), { force: true }); }
}

/* Signed download URLs: /api/v1/documents/signed/<key>?exp=<unix>&sig=<hmac> */
export class UrlSigner {
  constructor(private readonly key: Buffer) { if (key.length < 32) throw new Error('signing key must be at least 32 bytes'); }
  sign(storageKeyValue: string, nowMs = Date.now(), ttlS = 300): { exp: number; sig: string } {
    const exp = Math.floor(nowMs / 1000) + ttlS;
    return { exp, sig: this.mac(storageKeyValue, exp) };
  }
  verify(storageKeyValue: string, exp: number, sig: string, nowMs = Date.now()): boolean {
    return Number.isInteger(exp) && exp >= Math.floor(nowMs / 1000) && safeEqual(this.mac(storageKeyValue, exp), sig);
  }
  private mac(k: string, exp: number) { return createHmac('sha256', this.key).update(`${k}\n${exp}`).digest('base64url'); }
}

/* ~/sites/<env>/storage (SECURITY_ARCHITECTURE 7-5), or PAX_STORAGE_DIR */
export function storageFromEnv(env: NodeJS.ProcessEnv = process.env): FileStorage {
  return new LocalFileStorage(env.PAX_STORAGE_DIR || resolve(envHome(), 'storage'));
}

/* In memory, for tests */
export class MemoryFileStorage implements FileStorage {
  readonly files = new Map<string, Uint8Array>();
  async put(key: string, data: Uint8Array) { if (!tenantOfKey(key)) throw new Error('storage key outside tenants/'); this.files.set(key, data); }
  async get(key: string) { const f = this.files.get(key); if (!f) throw Object.assign(new Error('not found'), { code: 'ENOENT' }); return f; }
  async delete(key: string) { this.files.delete(key); }
}
