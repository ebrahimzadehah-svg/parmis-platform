import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

/* Static gallery of the design system (Phase 2, deliverables 2.1-2.4).
   `base: './'` so the built files work from any folder on staging. */
export default defineConfig({
  plugins: [react()],
  base: './',
  build: { outDir: 'dist', sourcemap: false },
});
