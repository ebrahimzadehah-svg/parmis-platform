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

/* Parses KEY=VALUE lines of an environment file (missing file = empty) */
export function readEnvFile(file: string): Record<string, string> {
  const out: Record<string, string> = {};
  if (!existsSync(file)) return out;
  for (const line of readFileSync(file, 'utf8').split('\n')) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(line);
    if (m) out[m[1]!] = m[2]!;
  }
  return out;
}

/* Loads an environment file into process.env; never overrides variables that are already set */
export function loadEnv(file: string = process.env.PARMIS_ENV_FILE || resolve(envHome(), '.env')): void {
  for (const [k, v] of Object.entries(readEnvFile(file))) if (process.env[k] === undefined) process.env[k] = v;
}
export function need(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`missing environment variable ${name}`);
  return v;
}

/* Public origin of the web app for links in e-mails (PAX_PUBLIC_ORIGIN, else by environment) */
export function publicOrigin(env: NodeJS.ProcessEnv = process.env): string {
  if (env.PAX_PUBLIC_ORIGIN) return env.PAX_PUBLIC_ORIGIN.replace(/\/+$/, '');
  return env.PAX_ENV === 'production' ? 'https://pax-parmis.fr' : 'https://staging.pax-parmis.fr';
}

/* Origin of the Owner Console (setup links for staff): admin.<public host> unless set */
export function consoleOrigin(env: NodeJS.ProcessEnv = process.env): string {
  if (env.PAX_CONSOLE_ORIGIN) return env.PAX_CONSOLE_ORIGIN.replace(/\/+$/, '');
  return env.PAX_ENV === 'production' ? 'https://admin.pax-parmis.fr' : 'https://admin.staging.pax-parmis.fr';
}

/* Origin of the customer web app (links in e-mails sent from the console build, whose own origin is the console's) */
export function appOrigin(env: NodeJS.ProcessEnv = process.env): string {
  if (env.PAX_APP_ORIGIN) return env.PAX_APP_ORIGIN.replace(/\/+$/, '');
  return env.PAX_ENV === 'production' ? 'https://pax-parmis.fr' : 'https://staging.pax-parmis.fr';
}
