/* The single outbound HTTP path (SECURITY_ARCHITECTURE 7-6; PR-10). Every call names its allowed hosts; the URL must be
   https; the resolved address may not be private, loopback or link-local (SSRF); redirects are followed only to an
   allowed host; a time limit and a response size cap apply. Streaming responses (AI providers later) use the same
   checks and count bytes as they arrive. */
import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';

export class OutboundError extends Error {
  constructor(readonly code: 'not-https' | 'host-not-allowed' | 'private-address' | 'timeout' | 'too-large' | 'redirect-refused' | 'network', detail?: string) {
    super(`outbound ${code}${detail ? `: ${detail}` : ''}`); this.name = 'OutboundError';
  }
}

export interface OutboundOptions {
  allowHosts: readonly string[];
  method?: string; headers?: Record<string, string>; body?: string | Uint8Array;
  timeoutMs?: number; maxBytes?: number; maxRedirects?: number;
  /* tests only: plain http to 127.0.0.1 */
  allowLoopbackForTests?: boolean;
}

export function isPrivateAddress(ip: string): boolean {
  const v = ip.startsWith('::ffff:') ? ip.slice(7) : ip;
  if (isIP(v) === 4) {
    const [a, b] = v.split('.').map(Number) as [number, number];
    return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168)
      || (a === 100 && b >= 64 && b <= 127) || a >= 224;
  }
  const l = v.toLowerCase();
  return l === '::1' || l === '::' || l.startsWith('fc') || l.startsWith('fd') || l.startsWith('fe80') || l.startsWith('ff');
}

async function checkTarget(url: URL, o: OutboundOptions): Promise<void> {
  const loopbackTest = o.allowLoopbackForTests && url.hostname === '127.0.0.1';
  if (url.protocol !== 'https:' && !loopbackTest) throw new OutboundError('not-https', url.protocol);
  if (!o.allowHosts.includes(url.hostname)) throw new OutboundError('host-not-allowed', url.hostname);
  if (loopbackTest) return;
  const addrs = isIP(url.hostname) ? [{ address: url.hostname }] : await lookup(url.hostname, { all: true }).catch(() => { throw new OutboundError('network', 'dns'); });
  if (addrs.some((a) => isPrivateAddress(a.address))) throw new OutboundError('private-address', url.hostname);
}

export async function outboundFetch(input: string, o: OutboundOptions): Promise<{ status: number; headers: Headers; body: Uint8Array }> {
  const res = await open(input, o);
  const max = o.maxBytes ?? 2_000_000;
  const chunks: Uint8Array[] = []; let total = 0;
  const reader = res.body?.getReader();
  if (reader) {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > max) { await reader.cancel(); throw new OutboundError('too-large', `${total} bytes`); }
      chunks.push(value);
    }
  }
  const body = new Uint8Array(total); let off = 0;
  for (const c of chunks) { body.set(c, off); off += c.byteLength; }
  return { status: res.status, headers: res.headers, body };
}

/* Streaming variant: the caller reads the stream; the byte cap and the time limit still apply */
export async function outboundStream(input: string, o: OutboundOptions): Promise<{ status: number; headers: Headers; stream: ReadableStream<Uint8Array> }> {
  const res = await open(input, o);
  const max = o.maxBytes ?? 20_000_000; let total = 0;
  const counted = res.body!.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk, controller) { total += chunk.byteLength; if (total > max) controller.error(new OutboundError('too-large')); else controller.enqueue(chunk); },
  }));
  return { status: res.status, headers: res.headers, stream: counted };
}

async function open(input: string, o: OutboundOptions): Promise<Response> {
  let url = new URL(input);
  const deadline = AbortSignal.timeout(o.timeoutMs ?? 10_000);
  for (let hop = 0; hop <= (o.maxRedirects ?? 3); hop++) {
    await checkTarget(url, o);
    let res: Response;
    try {
      res = await fetch(url, { method: o.method ?? 'GET', headers: o.headers, body: o.body as BodyInit | undefined, redirect: 'manual', signal: deadline });
    } catch (e) {
      throw new OutboundError((e as Error).name === 'TimeoutError' || (e as Error).name === 'AbortError' ? 'timeout' : 'network', (e as Error).message);
    }
    if (res.status >= 300 && res.status < 400 && res.headers.get('location')) {
      const next = new URL(res.headers.get('location')!, url);
      if (!o.allowHosts.includes(next.hostname)) throw new OutboundError('redirect-refused', next.hostname);
      url = next; continue;
    }
    return res;
  }
  throw new OutboundError('redirect-refused', 'too many redirects');
}
