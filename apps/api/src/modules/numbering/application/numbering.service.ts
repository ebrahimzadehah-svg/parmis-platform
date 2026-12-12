/* Document numbering (DATA_MODEL 1-8, 5-1; D-74, H-63). next() runs in the document's own transaction: the counter row
   is incremented and read under its row lock, so two documents never get the same number and a rolled-back document
   gives its number back. A voided document keeps its number; numbers are never reissued. The most specific series wins
   (project > org unit > legal entity > company). Pattern tokens: {YYYY} {YY} {MM} {SEQ:n} and any {VAR} from vars. */
import { Inject, Injectable } from '@nestjs/common';
import type { Kysely } from 'kysely';
import { fromBin, toBin, uuidv7 } from '@pax/db';
import { dn2j, iso2dn } from '@pax/domain';
import type { RequestContext } from '@pax/shared';
import { Database } from '../../../kernel/db';
import { ProblemException } from '../../../kernel/problem';

const ZERO = '00000000-0000-0000-0000-000000000000';
const instant = (d: Date) => d.toISOString().slice(0, 23).replace('T', ' ');

export interface SeriesInput {
  documentType: string; scope: { type: 'company' | 'legal-entity' | 'org-unit' | 'operational-unit' | 'project'; id: string | null };
  pattern: string; reset: 'never' | 'year' | 'month'; calendar: 'gregorian' | 'persian'; assignOn?: 'create' | 'submit' | 'approve';
}

export interface NumberRequest {
  documentType: string; scope: { projectId?: string | null; operationalUnitId?: string | null; orgUnitId?: string | null; legalEntityId?: string | null };
  date: string; /* YYYY-MM-DD, the document date */
  vars?: Record<string, string>;
  owner: { module: string; type: string; id: string };
  /* the series to create when none applies yet (forms number themselves out of the box; the company edits it later) */
  fallback?: Omit<SeriesInput, 'documentType'>;
}

/* Year and month of a date in the series calendar (Persian via the verified legacy converter, C-04) */
export function periodOf(date: string, calendar: 'gregorian' | 'persian'): { year: number; month: number } {
  if (calendar === 'gregorian') { const [y, m] = date.split('-').map(Number) as [number, number]; return { year: y, month: m }; }
  const dn = iso2dn(date); if (dn === null) throw new Error('invalid date');
  const [jy, jm] = dn2j(dn) as [number, number, number];
  return { year: jy, month: jm };
}

export function periodKey(reset: SeriesInput['reset'], p: { year: number; month: number }): string {
  return reset === 'never' ? '-' : reset === 'year' ? String(p.year) : `${p.year}-${String(p.month).padStart(2, '0')}`;
}

export function formatNumber(pattern: string, seq: number, p: { year: number; month: number }, vars: Record<string, string> = {}): string {
  return pattern.replace(/\{([A-Z]+)(?::(\d+))?\}/g, (whole, name: string, width?: string) => {
    if (name === 'SEQ') return String(seq).padStart(Number(width ?? 1), '0');
    if (name === 'YYYY') return String(p.year);
    if (name === 'YY') return String(p.year).slice(-2);
    if (name === 'MM') return String(p.month).padStart(2, '0');
    if (vars[name] !== undefined) return vars[name]!;
    throw new Error(`numbering pattern needs ${whole}`);
  });
}

@Injectable()
export class NumberingService {
  constructor(@Inject(Database) private readonly database: Database) {}

  async createSeries(ctx: RequestContext, s: SeriesInput): Promise<string> {
    formatNumber(s.pattern, 1, { year: 2026, month: 1 }, new Proxy({}, { get: () => 'X' }) as Record<string, string>); // pattern sanity
    if (!s.pattern.includes('{SEQ')) throw new ProblemException(400, 'validation', 'A numbering pattern needs {SEQ}');
    const id = uuidv7();
    await this.database.tenant(ctx).insertInto('num_series').values({
      id: toBin(id), document_type: s.documentType, scope_type: s.scope.type, scope_id: toBin(s.scope.id ?? ZERO),
      pattern: s.pattern, reset: s.reset, calendar: s.calendar, assign_on: s.assignOn ?? 'create',
    }).execute();
    return id;
  }

  /* db: the document's tenant-scoped transaction */
  async next(db: Kysely<any>, r: NumberRequest): Promise<string> {
    const candidates = [
      ['project', r.scope.projectId], ['operational-unit', r.scope.operationalUnitId], ['org-unit', r.scope.orgUnitId], ['legal-entity', r.scope.legalEntityId], ['company', ZERO],
    ].filter(([, id]) => !!id) as [string, string][];
    let series: { id: Buffer; pattern: string; reset: SeriesInput['reset']; calendar: SeriesInput['calendar'] } | undefined;
    for (const [type, id] of candidates) {
      series = await db.selectFrom('num_series').select(['id', 'pattern', 'reset', 'calendar'])
        .where('document_type', '=', r.documentType).where('scope_type', '=', type).where('scope_id', '=', toBin(id)).where('status', '=', 'active').executeTakeFirst();
      if (series) break;
    }
    if (!series && r.fallback) {
      const f = r.fallback;
      try {
        await db.insertInto('num_series').values({
          id: toBin(uuidv7()), document_type: r.documentType, scope_type: f.scope.type, scope_id: toBin(f.scope.id ?? ZERO), pattern: f.pattern, reset: f.reset, calendar: f.calendar, assign_on: f.assignOn ?? 'submit',
        }).execute();
      } catch (e) { if ((e as { code?: string }).code !== 'ER_DUP_ENTRY') throw e; } // created at the same moment by another document
      series = await db.selectFrom('num_series').select(['id', 'pattern', 'reset', 'calendar']).where('document_type', '=', r.documentType)
        .where('scope_type', '=', f.scope.type).where('scope_id', '=', toBin(f.scope.id ?? ZERO)).where('status', '=', 'active').executeTakeFirst();
    }
    if (!series) throw new ProblemException(409, 'numbering-not-configured', `No numbering series for ${r.documentType}`);
    /* the series row is locked first, so two documents numbered at once wait for each other in turn instead of meeting
       in the counter's insert-or-update, where MariaDB can find a deadlock (seen on staging: two letters signed at once,
       DEF-151) */
    await db.selectFrom('num_series').select('id').where('id', '=', series.id).forUpdate().executeTakeFirst();
    const p = periodOf(r.date, series.calendar);
    const key = periodKey(series.reset, p);
    await db.insertInto('num_counters').values({ series_id: series.id, period_key: key, last_value: 1 })
      .onDuplicateKeyUpdate((eb) => ({ last_value: eb('last_value', '+', 1) })).execute();
    const { last_value } = await db.selectFrom('num_counters').select('last_value').where('series_id', '=', series.id).where('period_key', '=', key).executeTakeFirstOrThrow();
    const number = formatNumber(series.pattern, Number(last_value), p, r.vars);
    await db.insertInto('num_issued_numbers').values({
      id: toBin(uuidv7()), series_id: series.id, number, owner_module: r.owner.module, owner_type: r.owner.type, owner_id: toBin(r.owner.id), issued_at: instant(new Date()),
    }).execute();
    return number;
  }

  async void(db: Kysely<any>, ownerModule: string, ownerId: string): Promise<void> {
    await db.updateTable('num_issued_numbers').set({ voided_at: instant(new Date()) }).where('owner_module', '=', ownerModule).where('owner_id', '=', toBin(ownerId)).execute();
  }

  /* the series of a document type at one scope, or null (settings screens) */
  async seriesAt(db: Kysely<any>, documentType: string, scope: SeriesInput['scope']) {
    const r = await db.selectFrom('num_series').select(['id', 'pattern', 'reset', 'calendar']).where('document_type', '=', documentType).where('scope_type', '=', scope.type).where('scope_id', '=', toBin(scope.id ?? ZERO)).where('status', '=', 'active').executeTakeFirst();
    return r ? { id: fromBin(r.id), pattern: r.pattern as string, reset: r.reset as SeriesInput['reset'], calendar: r.calendar as SeriesInput['calendar'] } : null;
  }
  /* sets the pattern of a series (created when missing), in the caller's transaction. Counters are kept per period, so
     numbers already given are never given again; the caller checks the pattern keeps numbers unique (year in a yearly
     reset). */
  async setSeries(db: Kysely<any>, s: SeriesInput): Promise<void> {
    formatNumber(s.pattern, 1, { year: 2026, month: 1 }, new Proxy({}, { get: () => 'X' }) as Record<string, string>);
    if (!s.pattern.includes('{SEQ')) throw new ProblemException(400, 'validation', 'A numbering pattern needs {SEQ}');
    const have = await this.seriesAt(db, s.documentType, s.scope);
    if (have) await db.updateTable('num_series').set({ pattern: s.pattern, reset: s.reset, calendar: s.calendar }).where('id', '=', toBin(have.id)).execute();
    else await db.insertInto('num_series').values({ id: toBin(uuidv7()), document_type: s.documentType, scope_type: s.scope.type, scope_id: toBin(s.scope.id ?? ZERO), pattern: s.pattern, reset: s.reset, calendar: s.calendar, assign_on: s.assignOn ?? 'submit' }).execute();
  }

  async seriesFor(ctx: RequestContext) {
    const rows = await this.database.tenant(ctx).selectFrom('num_series').select(['id', 'document_type', 'scope_type', 'scope_id', 'pattern', 'reset', 'calendar']).execute();
    return rows.map((r) => ({ id: fromBin(r.id), documentType: r.document_type, scope: { type: r.scope_type, id: fromBin(r.scope_id) === ZERO ? null : fromBin(r.scope_id) }, pattern: r.pattern, reset: r.reset, calendar: r.calendar }));
  }
}
