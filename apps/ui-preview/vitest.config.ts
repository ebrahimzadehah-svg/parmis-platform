import { defineConfig } from 'vitest/config';

// Tests are plain logic (dictionaries, colour contrast); no React plugin needed.
export default defineConfig({
  resolve: { alias: { '@': decodeURIComponent(new URL('./src', import.meta.url).pathname) } },
  test: { include: ['test/**/*.test.ts'], environment: 'node', css: { include: [/styles\.css/] } },
});
