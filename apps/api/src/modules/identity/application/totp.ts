/* TOTP (RFC 6238 / RFC 4226): HMAC-SHA1, 6 digits, 30-second steps, window of one step either side.
   The caller stores the last step used, so a code can never be replayed (SECURITY_ARCHITECTURE 3-3). */
import { createHmac, randomBytes } from 'node:crypto';
import { safeEqual } from '../../../kernel/crypto';

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function base32Encode(b: Buffer): string {
  let bits = 0, value = 0, out = '';
  for (const byte of b) {
    value = (value << 8) | byte; bits += 8;
    while (bits >= 5) { out += ALPHABET[(value >>> (bits - 5)) & 31]; bits -= 5; }
  }
  if (bits > 0) out += ALPHABET[(value << (5 - bits)) & 31];
  return out;
}

/* 160-bit secret */
export const newTotpSecret = () => randomBytes(20);

export function hotp(secret: Buffer, counter: number, digits = 6): string {
  const msg = Buffer.alloc(8); msg.writeBigUInt64BE(BigInt(counter));
  const mac = createHmac('sha1', secret).update(msg).digest();
  const offset = mac[mac.length - 1]! & 0x0f;
  const bin = ((mac[offset]! & 0x7f) << 24) | (mac[offset + 1]! << 16) | (mac[offset + 2]! << 8) | mac[offset + 3]!;
  return String(bin % 10 ** digits).padStart(digits, '0');
}

export const stepAt = (ms: number) => Math.floor(ms / 1000 / 30);

/* Returns the matched step, or null. Steps at or before lastUsedStep are refused (no replay). */
export function verifyTotp(secret: Buffer, code: string, now: number, lastUsedStep: number | null): number | null {
  if (!/^\d{6}$/.test(code)) return null;
  const current = stepAt(now);
  for (const step of [current - 1, current, current + 1]) {
    if (lastUsedStep !== null && step <= lastUsedStep) continue;
    if (safeEqual(hotp(secret, step), code)) return step;
  }
  return null;
}

export function otpauthUri(secret: Buffer, account: string, issuer = 'PAX'): string {
  const label = encodeURIComponent(`${issuer}:${account}`);
  return `otpauth://totp/${label}?secret=${base32Encode(secret)}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=6&period=30`;
}

/* 10 recovery codes of 10 base32 characters (50 bits each), shown once, stored as SHA-256 */
export const newRecoveryCodes = (n = 10) => Array.from({ length: n }, () => base32Encode(randomBytes(7)).slice(0, 10).replace(/(.{5})/, '$1-'));
export const normalizeRecoveryCode = (c: string) => c.toUpperCase().replace(/[^A-Z2-7]/g, '');
