import { defineConfig } from 'vitest/config';
/* One worker: the hosting account counts threads against its 400-process limit (TECH_STACK section 7) */
export default defineConfig({ test: { pool: 'forks', poolOptions: { forks: { singleFork: true } } } });
