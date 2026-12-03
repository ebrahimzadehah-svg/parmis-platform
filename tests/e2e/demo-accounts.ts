/* Demo account passwords, read from the host at run time (mode 600 file written by the demo seed). Synthetic accounts
   of the sandbox demo company, the demonstration ecosystem (demo-epc, …), the e2e companies and the QA company (qa-audit) only; nothing is printed or written locally. */
import { execFileSync } from 'node:child_process';

let cache: Map<string, string> | null = null;
export function demoPassword(email: string): string {
  if (!cache) {
    const out = execFileSync('ssh', ['-o', 'BatchMode=yes', '-o', 'ConnectTimeout=15', '-o', 'ControlMaster=auto', '-o', `ControlPath=${process.env.HOME}/.ssh/pax-%r@%h:%p`, '-o', 'ControlPersist=600', process.env.PAX_SSH_HOST ?? 'parmis-o2switch', 'cat ~/sites/staging/.pax-demo-credentials ~/sites/staging/.pax-demo-ecosystem-credentials ~/sites/staging/.pax-e2e-credentials ~/sites/staging/.pax-qa-credentials 2>/dev/null'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
    cache = new Map(out.split('\n').filter((l) => l.includes('@example.invalid\t')).map((l) => l.split('\t') as [string, string]));
  }
  const p = cache.get(email);
  if (!p) throw new Error(`no demo password for ${email}: run the demo seed on staging`);
  return p;
}

/* After a synthetic company is rebuilt (its passwords change) */
export function forgetDemoPasswords(): void { cache = null; }
