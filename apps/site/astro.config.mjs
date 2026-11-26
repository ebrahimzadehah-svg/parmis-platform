// PAX public website (static, ADR-010; final design ADR-018). Language routing is explicit:
// src/pages/index.astro (chooser, x-default) and src/pages/[lang]/… (fa, en, fr).
// Environment: PAX_SITE_ENV=production switches canonical/OG to https://pax-parmis.fr, indexing on, sitemap,
// open robots.txt and dist/.htaccess (src/config.ts, scripts/seo-integration.mjs). Default = staging.
import { defineConfig } from 'astro/config';
import react from '@astrojs/react';
import tailwindcss from '@tailwindcss/vite';
import { SITE_CONFIG } from './src/config.ts';
import { paxSeo } from './scripts/seo-integration.mjs';

export default defineConfig({
  site: SITE_CONFIG.origin,
  output: 'static',
  trailingSlash: 'always',
  integrations: [react(), paxSeo({ indexable: SITE_CONFIG.indexable, origin: SITE_CONFIG.origin })],
  build: { format: 'directory', inlineStylesheets: 'never' },
  vite: { plugins: [tailwindcss()] },
  devToolbar: { enabled: false },
});
