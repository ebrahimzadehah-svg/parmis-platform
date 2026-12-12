import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { withCspMeta } from '../../tools/csp/csp.mjs';

/* PAX web app (PHASE3_PLAN 3.8). Served from /app/ on the same origin as /api, so the session cookie (__Host-) and the
   CSRF token work without CORS. `base: './'` keeps the built files independent of the folder.
   Local development: PAX_API_DEV=http://127.0.0.1:3000 npm run dev (proxies /api to a local API). */
export default defineConfig({
  plugins: [react(), tailwindcss(), {
    /* CSP with the hash of the inline theme script (tools/csp); build only: the dev server injects its own scripts */
    name: 'pax-csp', apply: 'build', transformIndexHtml: { order: 'post', handler: (html: string) => withCspMeta(html) },
  }],
  base: './',
  resolve: { alias: { '@': decodeURIComponent(new URL('./src', import.meta.url).pathname) } },
  /* pdf.js's worker is a .mjs file (ADR-089 E-2c): published as .js so that any web server sends it as JavaScript */
  build: { outDir: 'dist', sourcemap: false, chunkSizeWarningLimit: 1200,
    rollupOptions: { output: { assetFileNames: (a) => (a.names?.[0] ?? a.name ?? '').endsWith('.mjs') ? 'assets/[name]-[hash].js' : 'assets/[name]-[hash][extname]' } } },
  /* the composer's word processor is loaded on its own (ADR-094): pre-bundled at start, so the first visit does not make
     the dev server find new dependencies and reload the page mid-way (the browser tests on a fresh server saw that) */
  optimizeDeps: { include: ['@tiptap/react', '@tiptap/core', '@tiptap/starter-kit', '@tiptap/extension-text-align', '@tiptap/extension-text-style', '@tiptap/extension-highlight', '@tiptap/extension-table', '@tiptap/extension-drag-handle-react', 'pdfjs-dist'] },
  server: { proxy: { '/api': { target: process.env.PAX_API_DEV ?? 'http://127.0.0.1:3000', changeOrigin: false, rewrite: (p) => p.replace(/^\/api/, '') } } },
});
