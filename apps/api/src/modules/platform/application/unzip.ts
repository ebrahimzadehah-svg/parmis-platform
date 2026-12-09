/* The entries of a ZIP file (read from its central directory): stored or deflated (Node's zlib), no encryption, no
   ZIP64. Enough for a publisher's archive of CSV files; anything else is refused with its reason. Paths stay names: an
   entry is never written to disk. */
import { inflateRawSync } from 'node:zlib';

/* `want` names the entries to unpack (the others are skipped unread); the limits count what is unpacked */
export function unzip(buf: Buffer, opts: { want?: (name: string) => boolean; files?: number; bytes?: number } = {}): { name: string; bytes: Buffer }[] {
  const limits = { files: opts.files ?? 200, bytes: opts.bytes ?? 200 * 1024 * 1024 };
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 22 - 65535); i--) if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error('zip: no end of central directory');
  const count = buf.readUInt16LE(eocd + 10); let p = buf.readUInt32LE(eocd + 16);
  const out: { name: string; bytes: Buffer }[] = []; let total = 0;
  for (let k = 0; k < count; k++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) throw new Error('zip: bad central directory');
    const flags = buf.readUInt16LE(p + 8); const method = buf.readUInt16LE(p + 10);
    const csize = buf.readUInt32LE(p + 20); const usize = buf.readUInt32LE(p + 24);
    const nlen = buf.readUInt16LE(p + 28); const xlen = buf.readUInt16LE(p + 30); const clen = buf.readUInt16LE(p + 32);
    const local = buf.readUInt32LE(p + 42);
    const name = buf.subarray(p + 46, p + 46 + nlen).toString(flags & 0x800 ? 'utf8' : 'latin1');
    p += 46 + nlen + xlen + clen;
    if (name.endsWith('/') || (opts.want && !opts.want(name))) continue;
    if (out.length >= limits.files) throw new Error(`zip: more than ${limits.files} files to read`);
    if (flags & 1) throw new Error(`zip: ${name} is encrypted`);
    if (csize === 0xffffffff || usize === 0xffffffff) throw new Error('zip: ZIP64 is not read');
    total += usize; if (total > limits.bytes) throw new Error('zip: too large once unpacked');
    if (buf.readUInt32LE(local) !== 0x04034b50) throw new Error('zip: bad local header');
    const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
    const raw = buf.subarray(start, start + csize);
    const bytes = method === 0 ? Buffer.from(raw) : method === 8 ? inflateRawSync(raw) : (() => { throw new Error(`zip: ${name} uses method ${method}`); })();
    if (bytes.length !== usize) throw new Error(`zip: ${name} has the wrong size`);
    out.push({ name, bytes });
  }
  return out;
}
