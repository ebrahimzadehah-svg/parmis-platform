/* People who are not members (ADR-057): an employee without a user account, kept by the staff services, is referred to
   as "<prefix>:<id>" (emp:…) in a form's person field. The module that keeps such people registers a source here, so
   the workflow (who is this person's manager) and forms (what is their name) read them without depending on it. The
   dependency goes from that module to company-core, never the other way. */
import { Injectable } from '@nestjs/common';
import type { Kysely } from 'kysely';

export interface PersonSource {
  prefix: string;
  /* names of the people with these ids (without the prefix) */
  namesOf(db: Kysely<any>, ids: string[]): Promise<Map<string, string>>;
  /* the user id of the person's active line manager, or null */
  managerOf(db: Kysely<any>, id: string): Promise<string | null>;
}

const REF = /^([a-z]+):([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i;

@Injectable()
export class PeopleDirectory {
  private readonly sources = new Map<string, PersonSource>();
  register(s: PersonSource): void {
    if (this.sources.has(s.prefix)) throw new Error(`people directory: ${s.prefix} already registered`);
    this.sources.set(s.prefix, s);
  }
  /* "emp:<uuid>" of a registered source */
  isRef(v: unknown): v is string { const m = typeof v === 'string' ? REF.exec(v) : null; return !!m && this.sources.has(m[1]!.toLowerCase()); }
  async managerOf(db: Kysely<any>, ref: string): Promise<string | null> {
    const m = REF.exec(ref); const s = m ? this.sources.get(m[1]!.toLowerCase()) : undefined;
    return s ? s.managerOf(db, m![2]!.toLowerCase()) : null;
  }
  async namesOf(db: Kysely<any>, refs: string[]): Promise<Map<string, string>> {
    const out = new Map<string, string>();
    const byPrefix = new Map<string, string[]>();
    for (const r of refs) { const m = REF.exec(r); if (m && this.sources.has(m[1]!.toLowerCase())) byPrefix.set(m[1]!.toLowerCase(), [...(byPrefix.get(m[1]!.toLowerCase()) ?? []), m[2]!.toLowerCase()]); }
    for (const [p, ids] of byPrefix) for (const [id, name] of await this.sources.get(p)!.namesOf(db, ids)) out.set(`${p}:${id}`, name);
    return out;
  }
}
