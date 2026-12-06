import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { qrMatrix } from '../src/qr';

const sha = (m: boolean[][]) => createHash('sha256').update(m.map((r) => r.map((b) => (b ? 1 : 0)).join('')).join('\n')).digest('hex').slice(0, 16);

describe('QR code (E-2h): ISO/IEC 18004, byte mode, level M', () => {
  /* each of these symbols was read back by macOS's own QR reader (node tools/qa/qr/check.mjs): golden masters */
  it('the symbols an independent reader decoded stay the same', () => {
    expect(sha(qrMatrix('HELLO'))).toBe('c346c75add569873');
    expect(sha(qrMatrix('https://staging.pax-parmis.fr/app/#/eng/v/0193aaaa-0000-7000-8000-000000000101'))).toBe('43134656557da1d9');
    expect(sha(qrMatrix('نقشه‌ی فونداسیون A-ST-DWG-001 rev 2'))).toBe('50bfb664fba2b36f');
    expect(sha(qrMatrix('x'.repeat(150)))).toBe('9782fa7f0642d3e6');
    expect(sha(qrMatrix('y'.repeat(213)))).toBe('3bb4dc258df63cd7');
    expect(sha(qrMatrix('abc'.repeat(25)))).toBe('83e79f5cca4f8567');
    /* every mask, each read back by the same reader */
    const masks = ['847052d7038b6e43', 'e25fe59d03b55678', 'cea6223cc2568662', '11d6f7a3a8a57624', '916f518312dc6a59', '3256e38e1b202e64', 'f6005d55df4b5e35', 'c91a0e31f929dbc4'];
    masks.forEach((h, mask) => expect(sha(qrMatrix(`https://pax.example/eng/v/mask-${mask}`, { mask }))).toBe(h));
  });
  it('the smallest version that holds the text: 14 bytes in version 1, 15 in version 2, 213 at most', () => {
    expect(qrMatrix('x'.repeat(14)).length).toBe(21);
    expect(qrMatrix('x'.repeat(15)).length).toBe(25);
    expect(qrMatrix('x'.repeat(213)).length).toBe(57);
    expect(() => qrMatrix('x'.repeat(214))).toThrow(RangeError);
    /* bytes, not characters: a Persian letter is two */
    expect(qrMatrix('ن'.repeat(7)).length).toBe(21);
    expect(qrMatrix('ن'.repeat(8)).length).toBe(25);
  });
  it('the finder patterns at three corners, the timing lines and the dark module', () => {
    const m = qrMatrix('https://pax.example/eng/v/1');
    const s = m.length;
    const finder = (x0: number, y0: number) => {
      for (let y = 0; y < 7; y++) for (let x = 0; x < 7; x++) {
        const ring = Math.max(Math.abs(x - 3), Math.abs(y - 3));
        expect(m[y0 + y]![x0 + x]).toBe(ring !== 2);
      }
    };
    finder(0, 0); finder(s - 7, 0); finder(0, s - 7);
    for (let i = 8; i < s - 8; i++) { expect(m[6]![i]).toBe(i % 2 === 0); expect(m[i]![6]).toBe(i % 2 === 0); }
    expect(m[s - 8]![8]).toBe(true);
  });
  it('the format information, written twice, is a valid level-M code with the chosen mask', () => {
    const m = qrMatrix('A-ST-DWG-001');
    const s = m.length;
    const b = (x: number, y: number) => (m[y]![x] ? 1 : 0);
    let a = 0; for (let i = 0; i <= 5; i++) a |= b(8, i) << i; a |= b(8, 7) << 6; a |= b(8, 8) << 7; a |= b(7, 8) << 8; for (let i = 9; i < 15; i++) a |= b(14 - i, 8) << i;
    let c = 0; for (let i = 0; i < 8; i++) c |= b(s - 1 - i, 8) << i; for (let i = 8; i < 15; i++) c |= b(8, s - 15 + i) << i;
    expect(a).toBe(c);
    const f = a ^ 0x5412;
    expect(f >>> 13).toBe(0); /* level M */
    let r = f >>> 10; for (let i = 0; i < 10; i++) r = (r << 1) ^ ((r >>> 9) * 0x537);
    expect(r & 0x3ff).toBe(f & 0x3ff);
  });
});
