// PAX public website (Phase 2, deliverable 2.6). Static output, no server runtime (ADR-010).
// Language routing is explicit: src/pages/index.astro (chooser) and src/pages/[lang]/… (fa, en, fr).
import { defineConfig } from 'astro/config';
import react from '@astrojs/react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  site: 'https://staging.pax-parmis.fr',
  output: 'static',
  trailingSlash: 'always',
  integrations: [react()],
  build: { format: 'directory', inlineStylesheets: 'never' },
  vite: { plugins: [tailwindcss()] },
  devToolbar: { enabled: false },
});
