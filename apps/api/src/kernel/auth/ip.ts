/* IP address as 4 or 16 bytes for storage and throttling (security log; never in the application log) */
import { isIP } from 'node:net';

export function ipBytes(ip?: string): Buffer | null {
  if (!ip) return null;
  const v = ip.startsWith('::ffff:') ? ip.slice(7) : ip;
  if (isIP(v) === 4) return Buffer.from(v.split('.').map(Number));
  if (isIP(v) === 6) {
    const [head, tail] = v.split('::');
    const h = head ? head.split(':') : []; const t = tail ? tail.split(':') : [];
    const groups = [...h, ...Array(8 - h.length - t.length).fill('0'), ...t];
    return Buffer.from(groups.flatMap((g) => { const n = parseInt(g || '0', 16); return [n >> 8, n & 255]; }));
  }
  return null;
}
