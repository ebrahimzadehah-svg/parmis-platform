/* Audit trail (SECURITY_ARCHITECTURE 8-1, 8-2; DATA_MODEL 5-9). record() writes into the separate audit database in the
   SAME connection and transaction as the business change, with a per-tenant sequence; the app user may only INSERT and
   SELECT there. seal() (Cron, every minute) hashes each new batch of a tenant's events into aud_chain_seals:
   hash = SHA-256(previous hash | canonical rows); verify() recomputes the chain, so a deleted or edited row is detected.
   No secrets or Restricted values in "changes": the caller passes field names and safe values only; keys that look like
   secrets are dropped here as a last guard. Cross-tenant read in seal/verify: by tenant id and sequence only. */
import { Inject, Injectable } from '@nestjs/common';
import { createHash } from 'node:crypto';
import type { Kysely } from 'kysely';
import { fromBin, toBin, uuidv7 } from '@pax/db';
import type { RequestContext } from '@pax/shared';
import { Database } from '../../../kernel/db';

const instant = (d: Date) => d.toISOString().slice(0, 23).replace('T', ' ');
const SECRET_KEY = /pass(word)?|secret|token|otp|totp|iban|account[_-]?number|national[_-]?id|salary/i;
const BATCH = 500;

export interface AuditEvent {
  action: string;              // <module>.<entity>.<verb>
  objectModule: string; objectType: string; objectId?: string | null; projectId?: string | null;
  outcome?: 'success' | 'denied' | 'failed';
  changes?: Record<string, unknown> | null;
}

export function redactChanges(c: Record<string, unknown> | null | undefined): Record<string, unknown> | null {
  if (!c) return null;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(c)) out[k] = SECRET_KEY.test(k) ? '[changed]' : v && typeof v === 'object' && !Array.isArray(v) ? redactChanges(v as Record<string, unknown>) : v;
  return out;
}

const hex = (b: Buffer | null) => (b ? b.toString('hex') : '');
/* Stable text of one row for the chain; field order fixed */
export const canonical = (r: Record<string, unknown>) => [
  hex(r.id as Buffer), String(r.seq), String(r.occurred_at), r.actor_kind, hex(r.actor_id as Buffer | null), r.channel, hex(r.ai_interaction_id as Buffer | null),
  r.action, r.object_module, r.object_type, hex(r.object_id as Buffer | null), hex(r.project_id as Buffer | null), r.outcome, r.changes ?? '', r.request_id ?? '',
].join('\u001f');

export function chainHash(prev: Buffer | null, rows: Record<string, unknown>[]): Buffer {
  const h = createHash('sha256').update(prev ?? Buffer.alloc(0));
  for (const r of rows) h.update('\u001e').update(canonical(r));
  return h.digest();
}

@Injectable()
export class AuditService {
  constructor(@Inject(Database) private readonly database: Database) {}

  private get schema(): string | undefined { return this.database.auditSchema; }

  /* db: the caller's tenant-scoped transaction (same connection as the business change) */
  async record(db: Kysely<any>, ctx: RequestContext, e: AuditEvent): Promise<void> {
    const schema = this.schema;
    if (!schema) return; // development without an audit database; staging and production always have one
    await db.insertInto('sys_counters').values({ name: 'audit.seq', period_key: '-', value: 1 })
      .onDuplicateKeyUpdate((eb) => ({ value: eb('value', '+', 1) })).execute();
    const { value } = await db.selectFrom('sys_counters').select('value').where('name', '=', 'audit.seq').where('period_key', '=', '-').executeTakeFirstOrThrow();
    const actor = ctx.actor;
    await db.withSchema(schema).insertInto('aud_events').values({
      id: toBin(uuidv7()), seq: Number(value), occurred_at: instant(new Date()),
      actor_kind: actor.kind === 'user' ? 'user' : 'system', actor_id: actor.kind === 'user' ? toBin(actor.userId) : null,
      channel: actor.channel, ai_interaction_id: actor.kind === 'user' && actor.aiInteractionId ? toBin(actor.aiInteractionId) : null,
      action: e.action, object_module: e.objectModule, object_type: e.objectType,
      object_id: e.objectId ? toBin(e.objectId) : null, project_id: e.projectId ? toBin(e.projectId) : null,
      outcome: e.outcome ?? 'success', changes: e.changes ? JSON.stringify(redactChanges(e.changes)) : null, request_id: ctx.requestId.slice(0, 36),
    }).execute();
  }

  /* Seals every tenant's unsealed events (Cron) */
  async sealAll(deadline: number): Promise<number> {
    const schema = this.schema; if (!schema) return 0;
    const db = this.database.unscoped();
    const heads = await db.withSchema(schema).selectFrom('aud_events').select(['tenant_id', (eb) => eb.fn.max('seq').as('top')]).groupBy('tenant_id').execute();
    let sealed = 0;
    for (const h of heads) {
      if (Date.now() >= deadline) break;
      sealed += await this.seal(db, schema, fromBin(h.tenant_id), Number(h.top));
    }
    return sealed;
  }

  private async lastSeal(db: Kysely<any>, schema: string, tenantId: string) {
    return db.withSchema(schema).selectFrom('aud_chain_seals').select(['to_seq', 'hash']).where('chain', '=', `tenant:${tenantId}`).orderBy('to_seq', 'desc').executeTakeFirst();
  }

  private async seal(db: Kysely<any>, schema: string, tenantId: string, top: number): Promise<number> {
    let last = await this.lastSeal(db, schema, tenantId);
    let count = 0;
    while (Number(last?.to_seq ?? 0) < top) {
      const from = Number(last?.to_seq ?? 0);
      const rows = await db.withSchema(schema).selectFrom('aud_events').selectAll().where('tenant_id', '=', toBin(tenantId))
        .where('seq', '>', from).orderBy('seq').limit(BATCH).execute();
      if (!rows.length) break;
      const hash = chainHash(last?.hash ?? null, rows);
      const toSeq = Number(rows[rows.length - 1]!.seq);
      try {
        await db.withSchema(schema).insertInto('aud_chain_seals').values({
          id: toBin(uuidv7()), chain: `tenant:${tenantId}`, from_seq: from + 1, to_seq: toSeq, prev_hash: last?.hash ?? null, hash, sealed_at: instant(new Date()),
        }).execute();
      } catch (e) {
        if ((e as { code?: string }).code === 'ER_DUP_ENTRY') break; // another run sealed the same batch
        throw e;
      }
      last = { to_seq: toSeq, hash }; count++;
    }
    return count;
  }

  /* Recomputes the tenant's chain; reports the first seal that no longer matches its rows */
  async verify(tenantId: string): Promise<{ ok: boolean; seals: number; brokenAt?: number }> {
    const schema = this.schema; if (!schema) return { ok: true, seals: 0 };
    const db = this.database.unscoped();
    const seals = await db.withSchema(schema).selectFrom('aud_chain_seals').selectAll().where('chain', '=', `tenant:${tenantId}`).orderBy('to_seq').execute();
    let prev: Buffer | null = null;
    for (const s of seals) {
      const rows = await db.withSchema(schema).selectFrom('aud_events').selectAll().where('tenant_id', '=', toBin(tenantId))
        .where('seq', '>=', s.from_seq).where('seq', '<=', s.to_seq).orderBy('seq').execute();
      const expectedCount = Number(s.to_seq) - Number(s.from_seq) + 1;
      if (rows.length !== expectedCount || !chainHash(prev, rows).equals(s.hash) || !(prev === null ? s.prev_hash === null : prev.equals(s.prev_hash))) {
        return { ok: false, seals: seals.length, brokenAt: Number(s.from_seq) };
      }
      prev = s.hash;
    }
    return { ok: true, seals: seals.length };
  }
}
