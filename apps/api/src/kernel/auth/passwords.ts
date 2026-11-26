/* Password policy and hashing (SECURITY_ARCHITECTURE 3-1, 3-2; NIST SP 800-63B-4).
   No composition rules and no periodic expiry; length 15..128 after NFKC (8 when the company requires MFA for all);
   a local block list of common and context words. Argon2id in WebAssembly (hash-wasm, no native module), p = 1,
   at most 2 hashes at a time per process (a third gets "busy" -> 503 with Retry-After). */
import { argon2id, argon2Verify } from 'hash-wasm';
import { randomBytes } from 'node:crypto';

export const ARGON = { memorySize: 19_456, iterations: 2, parallelism: 1, hashLength: 32 } as const;
const MAX_CONCURRENT = 2;
let running = 0;

export class HashBusyError extends Error { constructor() { super('password hashing is busy'); this.name = 'HashBusyError'; } }

export type PolicyIssue = 'too-short' | 'too-long' | 'common' | 'contains-context';

/* Small built-in list; the full breached-password list is loaded from a file in a later package (Q-04) */
const COMMON = new Set([
  'password', 'passw0rd', '123456789012345', 'qwertyuiopasdfg', '111111111111111', '000000000000000', 'letmeinletmein1',
  'iloveyouiloveyou', 'administrator123', 'welcome12345678', 'passwordpassword', 'azertyuiopqsdfg', '1234567890abcdef',
]);

export const normalizePassword = (p: string) => p.normalize('NFKC');

export function checkPolicy(password: string, context: string[], opts: { mfaForAll?: boolean } = {}): PolicyIssue[] {
  const p = normalizePassword(password);
  const length = [...p].length;
  const issues: PolicyIssue[] = [];
  if (length < (opts.mfaForAll ? 8 : 15)) issues.push('too-short');
  if (length > 128) issues.push('too-long');
  const lower = p.toLowerCase();
  if (COMMON.has(lower) || /^(.)\1+$/.test(lower) || /^(0123456789|1234567890)+/.test(lower)) issues.push('common');
  const words = ['pax', 'parmis', ...context].map((w) => w.toLowerCase()).filter((w) => w.length >= 3);
  if (words.some((w) => lower.includes(w) && lower.replaceAll(w, '').length < 8)) issues.push('contains-context');
  return issues;
}

async function limited<T>(fn: () => Promise<T>): Promise<T> {
  if (running >= MAX_CONCURRENT) throw new HashBusyError();
  running++;
  try { return await fn(); } finally { running--; }
}

export const hashPassword = (password: string) => limited(() => argon2id({
  password: normalizePassword(password), salt: randomBytes(16), ...ARGON, outputType: 'encoded',
}));

export const verifyPassword = (password: string, encoded: string) => limited(() => argon2Verify({ password: normalizePassword(password), hash: encoded }));

/* Rehash on successful sign-in when parameters were raised */
export const needsRehash = (encoded: string) => !encoded.startsWith(`$argon2id$v=19$m=${ARGON.memorySize},t=${ARGON.iterations},p=${ARGON.parallelism}$`);

/* Same work as a real verification, for unknown accounts: equal timing for "no such user" and "wrong password" (3-5) */
let dummy: string | undefined;
export async function burnVerification(password: string): Promise<void> {
  dummy ??= await hashPassword(randomBytes(24).toString('base64'));
  await verifyPassword(password, dummy).catch(() => false);
}
