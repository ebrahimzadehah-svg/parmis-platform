import { defineConfig } from 'vitest/config';

// Tests are plain logic (dictionaries); colour tokens are tested in packages/ui.
export default defineConfig({
  resolve: { alias: { '@': decodeURIComponent(new URL('./src', import.meta.url).pathname) } },
  test: { include: ['test/**/*.test.ts'], environment: 'node' },
});
