/* Library targets (ADR-054 T-8): the library never runs a template. The module that runs a category registers how it
   turns an adopted version into its own record, in the adoption's transaction, with its own rules. The dependency goes
   from that module to the library (its public-api), never the other way. */
import { Injectable } from '@nestjs/common';
import type { Kysely } from 'kysely';
import type { RequestContext } from '@pax/shared';

export interface LibraryTitle { fa: string; en: string; fr: string }
export interface MaterializeInput {
  title: LibraryTitle; summary: LibraryTitle | null; tags: string[];
  payload: unknown;
  /* the engine's record of an earlier version of the same template: a newer version becomes its next version */
  engineKey: string | null;
}
/* AUD-LIB-004: the engine's own records still in progress on one adopted revision, for a person to review after a recall.
   AUD-001 (12-03): the engine applies its own read policy to the count and the list (what the reader may not open is
   neither counted nor named), and the list is paged, never cut. */
export interface InFlight { total: number; items: { label: string; link: string | null }[] }
export interface InFlightPage { offset: number; limit: number }
export interface LibraryTarget {
  category: string; module: string; payloadType: string;
  materialize(trx: Kysely<any>, ctx: RequestContext, actor: string, input: MaterializeInput): Promise<{ engineKey: string; ref: Record<string, unknown> }>;
  /* the records in progress on the engine version this ref names and on the company's own later versions built on it,
     up to (not including) engine version `before` (the next version taken from PAX), or all later ones when null; only
     those the reader (ctx) may read; total counts them, items is the requested page */
  inFlight?(db: Kysely<any>, ctx: RequestContext, ref: Record<string, unknown>, before: number | null, page: InFlightPage): Promise<InFlight>;
}

@Injectable()
export class LibraryTargets {
  private readonly byCategory = new Map<string, LibraryTarget>();
  register(t: LibraryTarget): void {
    if (this.byCategory.has(t.category)) throw new Error(`library: category ${t.category} already has a target`);
    this.byCategory.set(t.category, t);
  }
  get(category: string): LibraryTarget | undefined { return this.byCategory.get(category); }
}
