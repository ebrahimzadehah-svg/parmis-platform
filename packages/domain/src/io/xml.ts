/* A small XML reader for exchange files (MS Project XML, Office Open XML parts). Elements, attributes and text only;
   no DTD, no external entities (nothing is ever fetched), so a hostile file cannot reach the network or the disk. */
export interface XNode { name: string; attrs: Record<string, string>; children: XNode[]; text: string }

const ENT: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
export const unescapeXml = (s: string) => s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (m, e: string) => {
  if (e[0] === '#') { const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10); return Number.isFinite(n) ? String.fromCodePoint(n) : m; }
  return ENT[e] ?? m;
});
export const escapeXml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function parseXml(src: string): XNode {
  const root: XNode = { name: '#root', attrs: {}, children: [], text: '' };
  const stack: XNode[] = [root];
  const re = /<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<!\[CDATA\[([\s\S]*?)\]\]>|<!DOCTYPE[^>]*>|<(\/?)([\w:.-]+)((?:\s+[\w:.-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|([^<]+)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(src))) {
    const top = stack[stack.length - 1]!;
    if (m[1] !== undefined) { top.text += m[1]; continue; }
    if (m[6] !== undefined) { top.text += unescapeXml(m[6]); continue; }
    if (!m[3]) continue;
    const name = m[3].includes(':') ? m[3].split(':').pop()! : m[3];
    if (m[2] === '/') { if (stack.length > 1) stack.pop(); continue; }
    const attrs: Record<string, string> = {};
    for (const a of (m[4] ?? '').matchAll(/([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) attrs[a[1]!.includes(':') ? a[1]!.split(':').pop()! : a[1]!] = unescapeXml(a[2] ?? a[3] ?? '');
    const node: XNode = { name, attrs, children: [], text: '' };
    top.children.push(node);
    if (m[5] !== '/') stack.push(node);
  }
  return root;
}

export const child = (n: XNode | undefined, name: string) => n?.children.find((c) => c.name === name);
export const kids = (n: XNode | undefined, name: string) => n?.children.filter((c) => c.name === name) ?? [];
export const textOf = (n: XNode | undefined, name: string) => child(n, name)?.text.trim() ?? '';
export function find(n: XNode, name: string): XNode | undefined {
  if (n.name === name) return n;
  for (const c of n.children) { const r = find(c, name); if (r) return r; }
  return undefined;
}
