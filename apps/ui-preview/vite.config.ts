import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

/* Phase 2 design preview: three application-UI options (docs/phase2/UI_OPTIONS.md).
   `base: './'` so the built files work from any folder on staging. */
export default defineConfig({
  plugins: [react(), tailwindcss()],
  base: './',
  resolve: { alias: { '@': decodeURIComponent(new URL('./src', import.meta.url).pathname) } },
  build: { outDir: 'dist', sourcemap: false, chunkSizeWarningLimit: 1000 },
});
