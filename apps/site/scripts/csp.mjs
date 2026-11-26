/* After `astro build`: a Content-Security-Policy meta tag with the hashes of each page's inline scripts (tools/csp). */
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { withCspMeta } from '../../../tools/csp/csp.mjs';

const dist = new URL('../dist/', import.meta.url).pathname;
let pages = 0;
const walk = (dir) => {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p);
    else if (name.endsWith('.html')) { writeFileSync(p, withCspMeta(readFileSync(p, 'utf8'))); pages++; }
  }
};
walk(dist);
console.log(`csp: policy added to ${pages} pages`);
