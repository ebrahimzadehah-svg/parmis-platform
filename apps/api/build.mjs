/* Bundles the API into self-contained files under dist/ so the server needs
   no node_modules at runtime (Passenger app root stays tiny and reproducible).
   Decorators: legacy TypeScript decorators (tsconfig experimentalDecorators);
   no emitDecoratorMetadata, so all injection uses explicit @Inject tokens. */
import { build } from 'esbuild';
await build({
  entryPoints: { main: 'src/main.ts', cron: 'src/cron.ts', migrate: 'src/migrate.ts', selftest: 'src/selftest.ts', demo: 'src/demo.ts' },
  outdir: 'dist', bundle: true, platform: 'node', target: 'node24', format: 'cjs',
  sourcemap: true, keepNames: true, legalComments: 'none', logLevel: 'info', tsconfig: 'tsconfig.json',
  external: ['@nestjs/microservices', '@nestjs/microservices/*', '@nestjs/websockets', '@nestjs/websockets/*',
    'class-transformer', 'class-transformer/*', 'class-validator', '@nestjs/platform-express', '@fastify/static', '@fastify/view', 'cache-manager'],
});
