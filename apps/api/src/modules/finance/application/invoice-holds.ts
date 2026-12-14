/* C-09: a module whose documents are invoices in finance (R-6) may hold some of them from payment (a subcontractor's
   final installment until its clearance). Finance knows no module's rules: the module registers a source here, and
   finance asks it, by source type and key, before a payment request, a batch or an allocation names a held invoice. */
import { Injectable } from '@nestjs/common';
import type { Kysely } from 'kysely';
import { fromBin } from '@pax/db';

type Row = Record<string, any>;
export type InvoiceHoldSource = (db: Kysely<any>, le: string, items: { type: string; key: string }[]) => Promise<Map<string, string>>;

@Injectable()
export class InvoiceHoldRegistry {
  private readonly sources = new Map<string, InvoiceHoldSource>();
  register(module: string, s: InvoiceHoldSource) { this.sources.set(module, s); }
  /* the held invoices among these rows (id, source_module, source_type, source_key): invoice id -> reason */
  async holdsOf(db: Kysely<any>, le: string, rows: readonly Row[]): Promise<Map<string, string>> {
    const out = new Map<string, string>();
    const byModule = new Map<string, Row[]>();
    for (const r of rows) if (r.source_module && this.sources.has(r.source_module)) byModule.set(r.source_module, [...(byModule.get(r.source_module) ?? []), r]);
    for (const [m, rs] of byModule) {
      const held = await this.sources.get(m)!(db, le, rs.map((r) => ({ type: String(r.source_type), key: String(r.source_key) })));
      for (const r of rs) { const why = held.get(`${r.source_type}:${r.source_key}`); if (why) out.set(fromBin(r.id), why); }
    }
    return out;
  }
}
