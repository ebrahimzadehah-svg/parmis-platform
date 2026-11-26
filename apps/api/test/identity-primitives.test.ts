import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { csrfTokenFor, FieldCipher, randomToken, safeEqual, sha256 } from '../src/kernel/crypto';
import { checkPolicy, hashPassword, HashBusyError, needsRehash, verifyPassword } from '../src/modules/identity/application/passwords';
import { base32Encode, hotp, newRecoveryCodes, normalizeRecoveryCode, otpauthUri, stepAt, verifyTotp } from '../src/modules/identity/application/totp';

const keys = `1:${randomBytes(32).toString('base64')},2:${randomBytes(32).toString('base64')}`;
const ctx = { tenantId: null, table: 'idn_mfa_methods', column: 'secret', recordId: 'r1' };

describe('field encryption (5-2)', () => {
  it('round-trips and records the key id', () => {
    const c = new FieldCipher(keys, 2);
    const stored = c.encrypt('top secret', ctx);
    expect(c.decrypt(stored, ctx).toString()).toBe('top secret');
    expect(c.keyIdOf(stored)).toBe(2);
    expect(stored.toString('utf8')).not.toContain('top secret');
  });
  it('fails when the value is moved to another row, column or tenant (AAD)', () => {
    const c = new FieldCipher(keys, 1);
    const stored = c.encrypt('x', ctx);
    expect(() => c.decrypt(stored, { ...ctx, recordId: 'r2' })).toThrow();
    expect(() => c.decrypt(stored, { ...ctx, column: 'other' })).toThrow();
    expect(() => c.decrypt(stored, { ...ctx, tenantId: 'another' })).toThrow();
  });
  it('detects tampering and still reads values written with an older key after rotation', () => {
    const old = new FieldCipher(keys, 1);
    const stored = old.encrypt('x', ctx);
    const rotated = new FieldCipher(keys, 2);
    expect(rotated.decrypt(stored, ctx).toString()).toBe('x');
    const tampered = Buffer.from(stored); tampered[20] = tampered[20]! ^ 1;
    expect(() => rotated.decrypt(tampered, ctx)).toThrow();
  });
  it('refuses short keys and a missing active key', () => {
    expect(() => new FieldCipher('1:AAAA', 1)).toThrow(/32 bytes/);
    expect(() => new FieldCipher(keys, 3)).toThrow(/active/);
  });
});

describe('tokens', () => {
  it('are 256-bit, hashed with SHA-256, compared in constant time; CSRF depends on the session token', () => {
    const t = randomToken();
    expect(Buffer.from(t, 'base64url')).toHaveLength(32);
    expect(sha256(t)).toHaveLength(32);
    expect(safeEqual(sha256(t), sha256(t))).toBe(true);
    expect(safeEqual('a', 'ab')).toBe(false);
    expect(csrfTokenFor(t)).not.toBe(csrfTokenFor(randomToken()));
  });
});

describe('password policy (3-1)', () => {
  it('needs 15 characters (8 with company-wide MFA), allows any characters, no composition rules', () => {
    expect(checkPolicy('short pass', [])).toContain('too-short');
    expect(checkPolicy('correct horse battery staple', [])).toEqual([]);
    expect(checkPolicy('اسب درست باتری منگنه', [])).toEqual([]);
    expect(checkPolicy('kiwi-moon-7', [], { mfaForAll: true })).toEqual([]);
    expect(checkPolicy('x'.repeat(129), [])).toContain('too-long');
  });
  it('refuses common passwords, repeated characters and context words', () => {
    expect(checkPolicy('passwordpassword', [])).toContain('common');
    expect(checkPolicy('aaaaaaaaaaaaaaaaaa', [])).toContain('common');
    expect(checkPolicy('ahad.ebrahim2026', ['ahad.ebrahim'])).toContain('contains-context');
    expect(checkPolicy('paxpaxpaxpax2026', [])).toContain('contains-context');
  });
});

describe('password hashing (3-2)', () => {
  it('Argon2id PHC string with the configured parameters; NFKC before hashing', async () => {
    const h = await hashPassword('ﬁve fine words here ok');
    expect(h).toMatch(/^\$argon2id\$v=19\$m=19456,t=2,p=1\$/);
    expect(needsRehash(h)).toBe(false);
    expect(await verifyPassword('five fine words here ok', h)).toBe(true);
    expect(await verifyPassword('five fine words here OK', h)).toBe(false);
    expect(needsRehash('$argon2id$v=19$m=4096,t=3,p=1$abc$def')).toBe(true);
  });
  it('at most two hashes at a time per process', async () => {
    const results = await Promise.allSettled([hashPassword('aaaaaaaaaaaaaaaa1'), hashPassword('aaaaaaaaaaaaaaaa2'), hashPassword('aaaaaaaaaaaaaaaa3')]);
    expect(results.filter((r) => r.status === 'rejected' && r.reason instanceof HashBusyError)).toHaveLength(1);
  });
});

describe('TOTP (RFC 6238)', () => {
  /* RFC 6238 appendix B, SHA1 secret "12345678901234567890", 8 digits */
  const secret = Buffer.from('12345678901234567890');
  it('matches the RFC test vectors', () => {
    expect(hotp(secret, stepAt(59_000), 8)).toBe('94287082');
    expect(hotp(secret, stepAt(1_111_111_109_000), 8)).toBe('07081804');
    expect(hotp(secret, stepAt(2_000_000_000_000), 8)).toBe('69279037');
  });
  it('accepts one step either side, never replays a used step', () => {
    const now = 1_800_000_000_000;
    const code = hotp(secret, stepAt(now) - 1);
    const step = verifyTotp(secret, code, now, null);
    expect(step).toBe(stepAt(now) - 1);
    expect(verifyTotp(secret, code, now, step)).toBeNull();
    expect(verifyTotp(secret, hotp(secret, stepAt(now) - 2), now, null)).toBeNull();
    expect(verifyTotp(secret, '12345', now, null)).toBeNull();
  });
  it('base32 and otpauth URI', () => {
    expect(base32Encode(Buffer.from('foobar'))).toBe('MZXW6YTBOI');
    expect(otpauthUri(secret, 'a@b.c')).toMatch(/^otpauth:\/\/totp\/PAX%3Aa%40b\.c\?secret=GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ&issuer=PAX/);
  });
  it('recovery codes: 10 distinct, normalised for comparison', () => {
    const codes = newRecoveryCodes();
    expect(new Set(codes).size).toBe(10);
    expect(normalizeRecoveryCode(codes[0]!.toLowerCase())).toBe(codes[0]!.replace('-', ''));
  });
});
