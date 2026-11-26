/* Content-Security-Policy with hashes for built static HTML (SECURITY_ARCHITECTURE 7-1, PHASE3_PLAN 3.9; ST-11).
   Every inline <script> (no src) is hashed (SHA-256) and allowed by that hash only; no 'unsafe-inline' for scripts.
   Styles keep 'unsafe-inline' (component libraries set inline styles; no script execution follows from it).
   The policy goes into a <meta http-equiv> tag at the top of <head>, so it is versioned with the build; frame-ancestors
   cannot be set by a meta tag and stays with X-Frame-Options from the server. */
import { createHash } from 'node:crypto';

export function inlineScriptHashes(html) {
  const hashes = new Set();
  for (const m of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
    if (/\bsrc\s*=/.test(m[1])) continue;
    hashes.add(`'sha256-${createHash('sha256').update(m[2], 'utf8').digest('base64')}'`);
  }
  return [...hashes].sort();
}

export function cspFor(html, extra = {}) {
  const scripts = ["'self'", ...inlineScriptHashes(html), ...(extra.script ?? [])];
  return [
    "default-src 'self'",
    `script-src ${scripts.join(' ')}`,
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' data:${extra.img ? ` ${extra.img.join(' ')}` : ''}`,
    "font-src 'self'",
    `connect-src 'self'${extra.connect ? ` ${extra.connect.join(' ')}` : ''}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    'upgrade-insecure-requests',
  ].join('; ');
}

export function withCspMeta(html, extra) {
  const clean = html.replace(/<meta http-equiv="Content-Security-Policy"[^>]*>\s*/i, '');
  const meta = `<meta http-equiv="Content-Security-Policy" content="${cspFor(clean, extra).replace(/"/g, '&quot;')}">`;
  return clean.replace(/<head([^>]*)>/i, `<head$1>\n    ${meta}`);
}
