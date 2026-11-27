import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { withCspMeta } from '../../tools/csp/csp.mjs';

/* PAX Owner Console (PHASE4_PLAN 4.4). Served from the root of admin.<host> on the same origin as its /api, so the session cookie (__Host-) and the
   CSRF token work without CORS. `base: './'` keeps the built files independent of the folder.
   Local development: run the API with PAX_APP=console, then PAX_API_DEV=http://127.0.0.1:3000 npm run dev. */
export default defineConfig({
  plugins: [react(), tailwindcss(), {
    /* CSP with the hash of the inline theme script (tools/csp); build only: the dev server injects its own scripts */
    name: 'pax-csp', apply: 'build', transformIndexHtml: { order: 'post', handler: (html: string) => withCspMeta(html) },
  }],
  base: './',
  resolve: { alias: { '@': decodeURIComponent(new URL('./src', import.meta.url).pathname) } },
  build: { outDir: 'dist', sourcemap: false, chunkSizeWarningLimit: 1200 },
  server: { proxy: { '/api': { target: process.env.PAX_API_DEV ?? 'http://127.0.0.1:3000', changeOrigin: false, rewrite: (p) => p.replace(/^\/api/, '') } } },
});
