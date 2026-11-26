/* Loads KEY=VALUE pairs from the environment file that lives OUTSIDE the
   deployed code (~/sites/<env>/.env, mode 600). Secrets never enter the repo. */
import { existsSync, readFileSync } from 'node:fs';
import { resolve, sep } from 'node:path';

/* App root (~/sites/<env>/api). Bundles run from <root>/dist or, with versioned deploys,
   from <root>/releases/<id>/dist (Node resolves the dist symlink to the real path). */
export function appRoot(dir: string = __dirname): string {
  const i = dir.lastIndexOf(`${sep}releases${sep}`);
  return i >= 0 ? dir.slice(0, i) : resolve(dir, '..');
}
/* Environment folder (~/sites/<env>): holds .env and logs/ */
export const envHome = (dir?: string) => resolve(appRoot(dir), '..');

/* Release id written by the deploy script next to dist/ (tools/deploy/api-staging.sh) */
export function releaseId(dir: string = __dirname): string {
  const file = resolve(dir, '../RELEASE');
  if (existsSync(file)) return readFileSync(file, 'utf8').trim();
  return process.env.PAX_RELEASE || 'dev';
}

export function loadEnv(): void {
  const file = process.env.PARMIS_ENV_FILE || resolve(envHome(), '.env');
  if (!existsSync(file)) return;
  for (const line of readFileSync(file, 'utf8').split('\n')) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(line);
    if (m && process.env[m[1]!] === undefined) process.env[m[1]!] = m[2];
  }
}
export function need(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`missing environment variable ${name}`);
  return v;
}
