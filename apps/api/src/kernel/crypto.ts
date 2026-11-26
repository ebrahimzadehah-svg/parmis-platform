/* Cryptographic primitives (SECURITY_ARCHITECTURE 5-2 to 5-4). Node's built-in crypto only; no native npm module.
   - FieldCipher: AES-256-GCM field encryption, stored as  version(1) | key_id(2) | iv(12) | ciphertext | tag(16),
     with AAD = tenant_id | table | column | record id, so a value moved to another row or tenant fails to decrypt.
   - Tokens: 256-bit random, base64url; only SHA-256 hashes are stored; comparisons are constant-time. */
import { createCipheriv, createDecipheriv, createHash, randomBytes, timingSafeEqual } from 'node:crypto';

const FORMAT = 1;

export interface FieldContext { tenantId: string | null; table: string; column: string; recordId: string }
const aadOf = (c: FieldContext) => Buffer.from(`${c.tenantId ?? '-'}|${c.table}|${c.column}|${c.recordId}`, 'utf8');

export class FieldCipher {
  private readonly keys: Map<number, Buffer>;
  /* keys: "1:base64,2:base64" (PARMIS_DATA_KEYS); active: key id used for new values (PARMIS_DATA_KEY_ACTIVE) */
  constructor(keys: string, private readonly active: number) {
    this.keys = new Map(keys.split(',').filter(Boolean).map((pair) => {
      const [id, b64] = pair.split(':');
      const key = Buffer.from(b64 ?? '', 'base64');
      if (key.length !== 32) throw new Error(`data key ${id} must be 32 bytes`);
      return [Number(id), key] as const;
    }));
    if (!this.keys.has(active)) throw new Error('active data key is not in the key ring');
  }

  static fromEnv(env: NodeJS.ProcessEnv = process.env): FieldCipher {
    const keys = env.PARMIS_DATA_KEYS; const active = Number(env.PARMIS_DATA_KEY_ACTIVE);
    if (!keys || !active) throw new Error('PARMIS_DATA_KEYS and PARMIS_DATA_KEY_ACTIVE are required for field encryption');
    return new FieldCipher(keys, active);
  }

  encrypt(plaintext: Buffer | string, ctx: FieldContext): Buffer {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', this.keys.get(this.active)!, iv);
    cipher.setAAD(aadOf(ctx));
    const ct = Buffer.concat([cipher.update(typeof plaintext === 'string' ? Buffer.from(plaintext, 'utf8') : plaintext), cipher.final()]);
    const head = Buffer.alloc(3); head.writeUInt8(FORMAT, 0); head.writeUInt16BE(this.active, 1);
    return Buffer.concat([head, iv, ct, cipher.getAuthTag()]);
  }

  decrypt(stored: Buffer, ctx: FieldContext): Buffer {
    if (stored.length < 3 + 12 + 16 || stored.readUInt8(0) !== FORMAT) throw new Error('unknown field encryption format');
    const key = this.keys.get(stored.readUInt16BE(1));
    if (!key) throw new Error('field encrypted with an unknown key');
    const iv = stored.subarray(3, 15); const tag = stored.subarray(stored.length - 16);
    const decipher = createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAAD(aadOf(ctx)); decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(stored.subarray(15, stored.length - 16)), decipher.final()]);
  }

  keyIdOf(stored: Buffer): number { return stored.readUInt16BE(1); }
}

export const randomToken = (bytes = 32) => randomBytes(bytes).toString('base64url');
export const sha256 = (v: string | Buffer) => createHash('sha256').update(v).digest();

export function safeEqual(a: Buffer | string, b: Buffer | string): boolean {
  const x = Buffer.isBuffer(a) ? a : Buffer.from(a); const y = Buffer.isBuffer(b) ? b : Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/* CSRF token bound to the session (synchronizer pattern, 7-2): derived from the secret session token, so nothing
   extra is stored and a cross-site page, which cannot read the HttpOnly cookie, cannot compute it. */
export const csrfTokenFor = (sessionToken: string) => createHash('sha256').update(`pax-csrf:${sessionToken}`).digest('base64url');
