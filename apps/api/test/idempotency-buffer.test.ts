import { describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';

/* internal audit R-01: a raw upload's key is the hash of its bytes, computed fast and without building a byte-by-byte JSON */
describe('idempotency of a raw upload (R-01)', () => {
  it('hashes 20 MB of bytes in well under a second, and two equal bodies give the same key', async () => {
    const mod = await import('../src/kernel/idempotency');
    const stable = (mod as unknown as { stableForTest?: (v: unknown) => string }).stableForTest!;
    const big = Buffer.alloc(20 * 1024 * 1024, 7);
    const t0 = Date.now();
    const a = stable(big);
    expect(Date.now() - t0).toBeLessThan(1000);
    expect(a).toBe(stable(Buffer.from(big)));
    expect(a).toBe(`buf:${createHash('sha256').update(big).digest('hex')}`);
    expect(stable({ b: 1, a: [2] })).toBe('{"a":[2],"b":1}');
  });
});
