/* UUIDv7 identifiers (CONVENTIONS section 2): generated in the application, stored as BINARY(16),
   exchanged as the canonical string. Time-ordered for index locality, not guessable (IDOR). */
import { randomBytes } from 'node:crypto';

const HEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

let lastMs = 0;
let seq = 0;

/* RFC 9562 version 7, with a 12-bit counter in rand_a to stay monotonic within one millisecond */
export function uuidv7(now: number = Date.now()): string {
  if (now <= lastMs) { seq = (seq + 1) & 0xfff; if (seq === 0) lastMs += 1; now = lastMs; } else { lastMs = now; seq = randomBytes(2).readUInt16BE(0) & 0x7ff; }
  const b = randomBytes(16);
  b.writeUIntBE(now, 0, 6);
  b[6] = 0x70 | (seq >> 8);
  b[7] = seq & 0xff;
  b[8] = 0x80 | (b[8]! & 0x3f);
  return fromBin(b);
}

export const isUuid = (s: unknown): s is string => typeof s === 'string' && HEX.test(s);

export function toBin(uuid: string): Buffer {
  if (!isUuid(uuid)) throw new TypeError('not a UUID');
  return Buffer.from(uuid.replace(/-/g, ''), 'hex');
}

export function fromBin(b: Uint8Array): string {
  if (b.length !== 16) throw new TypeError('UUID must be 16 bytes');
  const h = Buffer.from(b).toString('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}
