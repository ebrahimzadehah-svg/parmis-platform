/* Bundles the API into self-contained files under dist/ so the server needs
   no node_modules at runtime (Passenger app root stays tiny and reproducible).
   Decorators: legacy TypeScript decorators (tsconfig experimentalDecorators);
   no emitDecoratorMetadata, so all injection uses explicit @Inject tokens. */
import { build } from 'esbuild';
import { cpSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
await build({
  entryPoints: { main: 'src/main.ts', cron: 'src/cron.ts', migrate: 'src/migrate.ts', selftest: 'src/selftest.ts', demo: 'src/demo.ts' },
  outdir: 'dist', bundle: true, platform: 'node', target: 'node24', format: 'cjs',
  sourcemap: true, keepNames: true, legalComments: 'none', logLevel: 'info', tsconfig: 'tsconfig.json',
  external: ['@nestjs/microservices', '@nestjs/microservices/*', '@nestjs/websockets', '@nestjs/websockets/*',
    'class-transformer', 'class-transformer/*', 'class-validator', '@nestjs/platform-express', '@fastify/static', '@fastify/view', 'cache-manager'],
});

/* COR-1 (ADR-093): the PDF engine's WebAssembly and the letter fonts travel with the bundle (dist/assets) */
const require = createRequire(import.meta.url);
mkdirSync('dist/assets/typst', { recursive: true });
cpSync(join(dirname(require.resolve('@myriaddreamin/typst-ts-web-compiler/wasm')), 'typst_ts_web_compiler_bg.wasm'), 'dist/assets/typst/typst_ts_web_compiler_bg.wasm');
cpSync('assets/fonts', 'dist/assets/fonts', { recursive: true });
