/* Cache port (TENANCY_MODEL 4: keys t:<tenant_id>:...; platform keys p:...). In-process LRU with TTL now; Redis later
   behind the same interface (INFRASTRUCTURE_STRATEGY 3). A cache is never the source of truth: a miss recomputes. */
const KEY = /^(t:[0-9a-f-]{36}|p):[a-z0-9._:-]+$/i;

export interface Cache {
  get<T>(key: string): T | undefined;
  set<T>(key: string, value: T, ttlMs: number): void;
  delete(key: string): void;
  /* drops every key of one tenant (access change, offboarding) */
  clearTenant(tenantId: string): void;
}

export const tenantKey = (tenantId: string, ...parts: string[]) => `t:${tenantId}:${parts.join(':')}`;

export class MemoryCache implements Cache {
  private readonly map = new Map<string, { v: unknown; until: number }>();
  constructor(private readonly max = 5_000) {}

  get<T>(key: string): T | undefined {
    const e = this.map.get(key);
    if (!e) return undefined;
    if (e.until < Date.now()) { this.map.delete(key); return undefined; }
    this.map.delete(key); this.map.set(key, e); // recently used last
    return e.v as T;
  }

  set<T>(key: string, value: T, ttlMs: number): void {
    if (!KEY.test(key)) throw new Error(`cache key must start with t:<tenant_id>: or p: (${key})`);
    this.map.delete(key);
    if (this.map.size >= this.max) this.map.delete(this.map.keys().next().value!);
    this.map.set(key, { v: value, until: Date.now() + ttlMs });
  }

  delete(key: string): void { this.map.delete(key); }

  clearTenant(tenantId: string): void {
    const prefix = `t:${tenantId}:`;
    for (const k of [...this.map.keys()]) if (k.startsWith(prefix)) this.map.delete(k);
  }
}
