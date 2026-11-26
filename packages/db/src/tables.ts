/* Table classification by prefix (CONVENTIONS section 2, DATA_MODEL section 1-2): the prefix,
   not the presence of a tenant_id column, decides whether a table is tenant data. */
import { CONTROL_PLANE_MODULES, MODULE_CATALOGUE, SYSTEM_PREFIX, type ModuleId } from '@pax/shared';

export type TableClass = 'tenant' | 'platform' | 'unknown';

const PLATFORM_PREFIXES = CONTROL_PLANE_MODULES.map((m) => MODULE_CATALOGUE[m].prefix);
const TENANT_PREFIXES = [
  ...(Object.keys(MODULE_CATALOGUE) as ModuleId[]).filter((m) => !CONTROL_PLANE_MODULES.includes(m)).map((m) => MODULE_CATALOGUE[m].prefix),
  SYSTEM_PREFIX,
];
/* Platform-level tables that live in the audit database under the aud_ prefix (DATA_MODEL section 5-9) */
const PLATFORM_EXCEPTIONS = new Set(['aud_platform_events', 'aud_chain_seals']);

export function classifyTable(name: string): TableClass {
  if (PLATFORM_EXCEPTIONS.has(name)) return 'platform';
  if (PLATFORM_PREFIXES.some((p) => name.startsWith(p))) return 'platform';
  if (TENANT_PREFIXES.some((p) => name.startsWith(p))) return 'tenant';
  return 'unknown';
}

/* Owning module of a table, from its prefix (longest match: srch_ before site_ is not ambiguous, but stay safe) */
export function ownerOf(name: string): ModuleId | 'sys' | undefined {
  if (name.startsWith(SYSTEM_PREFIX)) return 'sys';
  let best: ModuleId | undefined;
  for (const id of Object.keys(MODULE_CATALOGUE) as ModuleId[]) {
    const p = MODULE_CATALOGUE[id].prefix;
    if (name.startsWith(p) && (!best || p.length > MODULE_CATALOGUE[best].prefix.length)) best = id;
  }
  return best;
}
