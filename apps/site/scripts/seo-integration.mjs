// Build-time SEO and deployment helpers (docs/website/SEO_STRATEGY.md, DEPLOYMENT_PLAN.md).
// - Always: collect the SHA-256 hashes of every inline executable <script> in the built HTML.
// - Indexable (production) build only: write sitemap.xml (with hreflang alternates), an open robots.txt and
//   dist/.htaccess generated from deploy/production.htaccess.template with the CSP hashes filled in.
// - Staging build: public/robots.txt (Disallow: /) is kept, no sitemap is emitted.
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const LANGS = ['fa', 'en', 'fr'];

export function htmlFiles(dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out.push(...htmlFiles(p));
    else if (name.endsWith('.html')) out.push(p);
  }
  return out;
}

/** sha256 of each inline script that the browser executes (JSON-LD and other data blocks are not scripts for CSP). */
export function inlineScriptHashes(dist) {
  const set = new Set();
  for (const f of htmlFiles(dist)) {
    const html = readFileSync(f, 'utf8');
    for (const m of html.matchAll(/<script(\s[^>]*)?>([\s\S]*?)<\/script>/g)) {
      const attrs = m[1] ?? '';
      if (/\ssrc=/.test(attrs)) continue;
      const type = /type="([^"]+)"/.exec(attrs)?.[1];
      if (type && !/^(module|text\/javascript|application\/javascript)$/.test(type)) continue;
      set.add(`'sha256-${createHash('sha256').update(m[2], 'utf8').digest('base64')}'`);
    }
  }
  return [...set].sort();
}

export function renderProductionHtaccess(templatePath, hashes) {
  return readFileSync(templatePath, 'utf8').replace('__CSP_SCRIPT_HASHES__', hashes.join(' '));
}

/** Remove /_astro/ files that no HTML or CSS file references (e.g. the archived concepts' bundle when the
    preview flag is off, the unused React client runtime of a site without islands). */
export function pruneOrphans(dist) {
  const astro = join(dist, '_astro');
  const files = readdirSync(astro);
  const refs = htmlFiles(dist).map((f) => readFileSync(f, 'utf8'))
    .concat(files.filter((f) => /\.(css|js)$/.test(f)).map((f) => readFileSync(join(astro, f), 'utf8')));
  // a CSS/JS file only counts as referenced through HTML; fonts may be referenced by any CSS that is itself kept
  const html = refs.slice(0, htmlFiles(dist).length).join('\n');
  const keptCode = files.filter((f) => /\.(css|js)$/.test(f) && html.includes(`/_astro/${f}`));
  const keptText = html + keptCode.map((f) => readFileSync(join(astro, f), 'utf8')).join('\n');
  const removed = files.filter((f) => !keptText.includes(f));
  for (const f of removed) rmSync(join(astro, f));
  return removed;
}

export function paxSeo({ indexable, origin }) {
  return {
    name: 'pax-seo',
    hooks: {
      'astro:build:done': ({ dir, logger }) => {
        const dist = fileURLToPath(dir);
        const removed = pruneOrphans(dist);
        logger.info(`pruned ${removed.length} unreferenced asset(s)`);
        const hashes = inlineScriptHashes(dist);
        logger.info(`inline script hashes: ${hashes.length}`);
        if (!indexable) { logger.info('staging build: noindex, robots Disallow, no sitemap'); return; }
        const pages = htmlFiles(dist)
          .map((f) => `/${relative(dist, f).split(sep).join('/')}`.replace(/index\.html$/, ''))
          .filter((p) => /^\/(fa|en|fr)\//.test(p) && !/\/404\/$/.test(p))
          .filter((p) => !/<meta name="robots" content="noindex/.test(readFileSync(join(dist, p, 'index.html'), 'utf8')))
          .sort();
        const rests = [...new Set(pages.map((p) => p.replace(/^\/(fa|en|fr)\//, '')))];
        const urls = rests.map((rest) => LANGS.map((l) => {
          const alt = LANGS.map((a) => `    <xhtml:link rel="alternate" hreflang="${a}" href="${origin}/${a}/${rest}"/>`).join('\n');
          return `  <url>\n    <loc>${origin}/${l}/${rest}</loc>\n${alt}\n    <xhtml:link rel="alternate" hreflang="x-default" href="${origin}/"/>\n  </url>`;
        }).join('\n')).join('\n');
        writeFileSync(join(dist, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${urls}\n</urlset>\n`);
        writeFileSync(join(dist, 'robots.txt'), `User-agent: *\nAllow: /\nDisallow: /preview/\n\nSitemap: ${origin}/sitemap.xml\n`);
        const tpl = fileURLToPath(new URL('../deploy/production.htaccess.template', import.meta.url));
        writeFileSync(join(dist, '.htaccess'), renderProductionHtaccess(tpl, hashes));
        logger.info(`production build: sitemap.xml (${rests.length * LANGS.length} URLs), robots.txt, .htaccess`);
      },
    },
  };
}
