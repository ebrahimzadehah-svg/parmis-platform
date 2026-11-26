// Regenerates deploy/production.htaccess from the template and the inline-script hashes of a build.
// Usage (after a production build): PAX_SITE_ENV=production npm run build && node scripts/production-htaccess.mjs
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { inlineScriptHashes, renderProductionHtaccess } from './seo-integration.mjs';

const dist = fileURLToPath(new URL('../dist', import.meta.url));
const hashes = inlineScriptHashes(dist);
const out = fileURLToPath(new URL('../deploy/production.htaccess', import.meta.url));
writeFileSync(out, renderProductionHtaccess(fileURLToPath(new URL('../deploy/production.htaccess.template', import.meta.url)), hashes));
console.log(`deploy/production.htaccess written with ${hashes.length} script hash(es): ${hashes.join(' ')}`);
