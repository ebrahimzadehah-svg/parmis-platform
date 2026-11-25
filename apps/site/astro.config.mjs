// PAX public website (Phase 2, deliverable 2.6). Static output, no server runtime (ADR-010).
import { defineConfig } from 'astro/config';
import react from '@astrojs/react';

export default defineConfig({
  site: 'https://staging.pax-parmis.fr',
  output: 'static',
  trailingSlash: 'always',
  integrations: [react()],
  i18n: { locales: ['fa', 'en', 'fr'], defaultLocale: 'en', routing: { prefixDefaultLocale: true, redirectToDefaultLocale: false } },
  build: { format: 'directory' },
});
