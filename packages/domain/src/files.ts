/* File types accepted by PAX (SECURITY_ARCHITECTURE 7-5): an allowlist recognised from the first bytes of the content,
   never from the name or the type the browser sends. Active content (HTML, SVG, scripts) is not accepted at all; office
   documents are recognised inside their ZIP container. Every file is delivered back as a download (attachment), so a
   file that slipped through as something else still never runs in the browser. Pure functions: tested in the domain. */

export type FileKind = 'pdf' | 'image' | 'word' | 'excel' | 'powerpoint' | 'drawing' | 'archive' | 'text';
export interface FileType { mime: string; kind: FileKind; ext: string }

const starts = (b: Uint8Array, sig: number[], at = 0) => sig.every((x, i) => b[at + i] === x);
const ascii = (b: Uint8Array, from: number, to: number) => String.fromCharCode(...b.subarray(from, Math.min(to, b.length)));

/* the names of the entries of a ZIP, read from its local headers (enough to tell docx, xlsx and pptx apart) */
function zipNames(b: Uint8Array, max = 64): string[] {
  const out: string[] = [];
  let i = 0;
  while (i + 30 < b.length && out.length < max && starts(b, [0x50, 0x4b, 0x03, 0x04], i)) {
    const csize = b[i + 18]! | (b[i + 19]! << 8) | (b[i + 20]! << 16) | (b[i + 21]! << 24);
    const nlen = b[i + 26]! | (b[i + 27]! << 8); const xlen = b[i + 28]! | (b[i + 29]! << 8);
    out.push(ascii(b, i + 30, i + 30 + nlen));
    const flags = b[i + 6]! | (b[i + 7]! << 8);
    if (flags & 0x08 || csize < 0) break; // sizes after the data: stop at the names read so far
    i += 30 + nlen + xlen + (csize >>> 0);
  }
  return out;
}

/* plain text (CSV, TXT): valid UTF-8, no NUL and no markup at the start */
function isText(b: Uint8Array): boolean {
  if (b.length === 0) return false;
  const head = b.subarray(0, Math.min(b.length, 65536));
  if (head.includes(0)) return false;
  try { new TextDecoder('utf-8', { fatal: true }).decode(head.length === b.length ? head : head.subarray(0, head.length - 4)); } catch { return false; }
  const start = new TextDecoder().decode(head.subarray(0, 512)).replace(/^\uFEFF/, '').trimStart().toLowerCase();
  return !/^<(!doctype|html|svg|\?xml|script|body|head|iframe|object)/.test(start);
}

export function detectFileType(b: Uint8Array, name = ''): FileType | null {
  const lower = name.toLowerCase();
  if (starts(b, [0x25, 0x50, 0x44, 0x46, 0x2d])) return { mime: 'application/pdf', kind: 'pdf', ext: 'pdf' };
  if (starts(b, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return { mime: 'image/png', kind: 'image', ext: 'png' };
  if (starts(b, [0xff, 0xd8, 0xff])) return { mime: 'image/jpeg', kind: 'image', ext: 'jpg' };
  if (ascii(b, 0, 6) === 'GIF87a' || ascii(b, 0, 6) === 'GIF89a') return { mime: 'image/gif', kind: 'image', ext: 'gif' };
  if (ascii(b, 0, 4) === 'RIFF' && ascii(b, 8, 12) === 'WEBP') return { mime: 'image/webp', kind: 'image', ext: 'webp' };
  if (ascii(b, 4, 8) === 'ftyp' && /^(heic|heix|mif1|msf1|hevc)$/.test(ascii(b, 8, 12))) return { mime: 'image/heic', kind: 'image', ext: 'heic' };
  if (starts(b, [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1])) {
    /* the old Office formats share one container: the name decides which one, the content that it is one */
    if (lower.endsWith('.xls')) return { mime: 'application/vnd.ms-excel', kind: 'excel', ext: 'xls' };
    if (lower.endsWith('.ppt')) return { mime: 'application/vnd.ms-powerpoint', kind: 'powerpoint', ext: 'ppt' };
    return { mime: 'application/msword', kind: 'word', ext: 'doc' };
  }
  if (/^AC10[0-9]{2}$/.test(ascii(b, 0, 6))) return { mime: 'image/vnd.dwg', kind: 'drawing', ext: 'dwg' };
  if (starts(b, [0x50, 0x4b, 0x03, 0x04])) {
    const names = zipNames(b);
    if (names.some((n) => n.startsWith('word/'))) return { mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', kind: 'word', ext: 'docx' };
    if (names.some((n) => n.startsWith('xl/'))) return { mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', kind: 'excel', ext: 'xlsx' };
    if (names.some((n) => n.startsWith('ppt/'))) return { mime: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', kind: 'powerpoint', ext: 'pptx' };
    return { mime: 'application/zip', kind: 'archive', ext: 'zip' };
  }
  if ((lower.endsWith('.csv') || lower.endsWith('.txt') || lower.endsWith('.dxf')) && isText(b)) {
    const ext = lower.endsWith('.csv') ? 'csv' : lower.endsWith('.dxf') ? 'dxf' : 'txt';
    return { mime: ext === 'csv' ? 'text/csv' : ext === 'dxf' ? 'image/vnd.dxf' : 'text/plain', kind: ext === 'dxf' ? 'drawing' : 'text', ext };
  }
  return null;
}

/* a file name safe to store and to send back: no path, no control or reserved characters, at most 180 characters,
   the extension of the detected type */
export function cleanFileName(name: string, type: FileType): string {
  const base = (name.split(/[\\/]/).pop() ?? '').normalize('NFC').replace(/[\u0000-\u001f\u007f<>:"|?*\u202a-\u202e\u2066-\u2069]/g, '').replace(/\s+/g, ' ').trim();
  const stem = base.replace(/\.[A-Za-z0-9]{1,6}$/, '').slice(0, 170) || 'file';
  return `${stem}.${type.ext}`;
}
