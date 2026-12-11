/* A ZIP archive of files kept as they are (method "stored": drawings and PDFs are already compressed), written without
   a library: local headers, the files, the central directory and its end record (APPNOTE 6.3, ZIP64 not needed under
   4 GiB and 65,535 files, which the caller keeps). Names are UTF-8 (flag bit 11). */
import { crc32 } from 'node:zlib';

const u16 = (n: number) => { const b = Buffer.alloc(2); b.writeUInt16LE(n); return b; };
const u32 = (n: number) => { const b = Buffer.alloc(4); b.writeUInt32LE(n >>> 0); return b; };
/* DOS date and time of a moment (the archive's files carry the moment it is made) */
function dos(d: Date) {
  const time = (d.getHours() << 11) | (d.getMinutes() << 5) | Math.floor(d.getSeconds() / 2);
  const date = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
  return { time, date };
}

export function zipStored(files: readonly { name: string; bytes: Uint8Array }[], at = new Date()): Buffer {
  if (files.length > 65_000) throw new Error('too many files');
  const { time, date } = dos(at);
  const parts: Buffer[] = []; const central: Buffer[] = [];
  let offset = 0;
  const seen = new Set<string>();
  for (const f of files) {
    /* DEF-093: an entry's path is made of real names only: no ".", ".." or empty segment, so nothing lands outside the
       folder it is unpacked in, whatever the tool; a name used twice gets a number, so no file hides another */
    const base = f.name.replace(/\\/g, '/').split('/').map((x) => x.trim()).filter((x) => x && x !== '.' && x !== '..').join('/') || '_';
    let name = base;
    for (let k = 2; seen.has(name); k++) name = base.replace(/(\.[^./]*)?$/, (ext) => ` (${k})${ext}`);
    seen.add(name);
    const n = Buffer.from(name, 'utf8'); const data = Buffer.from(f.bytes); const crc = crc32(data);
    const local = Buffer.concat([u32(0x04034b50), u16(20), u16(0x0800), u16(0), u16(time), u16(date), u32(crc), u32(data.length), u32(data.length), u16(n.length), u16(0), n]);
    central.push(Buffer.concat([u32(0x02014b50), u16(20), u16(20), u16(0x0800), u16(0), u16(time), u16(date), u32(crc), u32(data.length), u32(data.length), u16(n.length), u16(0), u16(0), u16(0), u16(0), u32(0), u32(offset), n]));
    parts.push(local, data);
    offset += local.length + data.length;
    if (offset > 0xffff_0000) throw new Error('archive too large');
  }
  const cd = Buffer.concat(central);
  const end = Buffer.concat([u32(0x06054b50), u16(0), u16(0), u16(files.length), u16(files.length), u32(cd.length), u32(offset), u16(0)]);
  return Buffer.concat([...parts, cd, end]);
}
