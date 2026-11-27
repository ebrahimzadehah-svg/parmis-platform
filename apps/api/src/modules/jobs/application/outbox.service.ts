/* Transactional outbox (ARCHITECTURE_BLUEPRINT 1; DATA_MODEL 5-7). publish() writes the event in the caller's tenant
   transaction; dispatch() (Cron) hands each event to every declared consumer once (sys_inbox makes consumers idempotent
   across retries), then marks it published. A failing consumer is retried on the next run; after 10 attempts the event
   stays for inspection (dead letter). Cross-tenant read: pending events by time only (reviewed allow-list). */
import { Inject, Injectable } from '@nestjs/common';
import type { Kysely } from 'kysely';
import { fromBin, toBin, uuidv7 } from '@pax/db';
import { systemContext, type RequestContext } from '@pax/shared';
import { Database } from '../../../kernel/db';
import type { EventEnvelope, EventHandler, Get } from '../../../kernel/module';
import { cleanInfrastructure } from './retention';

const instant = (d: Date) => d.toISOString().slice(0, 23).replace('T', ' ');
const MAX_ATTEMPTS = 10;

export interface NewEvent { type: string; schemaVersion?: number; aggregateType: string; aggregateId?: string | null; payload: unknown }

@Injectable()
export class OutboxService {
  constructor(@Inject(Database) private readonly database: Database) {}

  async publish(db: Kysely<any>, ctx: RequestContext, e: NewEvent): Promise<string> {
    const id = uuidv7();
    await db.insertInto('sys_outbox').values({
      id: toBin(id), event_type: e.type, schema_version: e.schemaVersion ?? 1, aggregate_type: e.aggregateType,
      aggregate_id: e.aggregateId ? toBin(e.aggregateId) : null, payload: JSON.stringify(e.payload ?? null),
      actor_id: ctx.actor.kind === 'user' ? toBin(ctx.actor.userId) : null, channel: ctx.actor.channel, occurred_at: instant(new Date()),
    }).execute();
    return id;
  }

  async clean(): Promise<void> { await cleanInfrastructure(this.database.unscoped()); }

  async dispatch(consumers: ReadonlyMap<string, readonly (readonly [string, EventHandler])[]>, get: Get, deadline: number): Promise<{ published: number; failed: number }> {
    const db = this.database.unscoped();
    const stats = { published: 0, failed: 0 };
    const pending = await db.selectFrom('sys_outbox').selectAll().where('published_at', 'is', null).where('attempts', '<', MAX_ATTEMPTS)
      .orderBy('occurred_at').limit(200).execute();
    for (const row of pending) {
      if (Date.now() >= deadline) break;
      const env: EventEnvelope = {
        id: fromBin(row.id), tenantId: fromBin(row.tenant_id), type: row.event_type, schemaVersion: Number(row.schema_version),
        aggregateType: row.aggregate_type, aggregateId: row.aggregate_id ? fromBin(row.aggregate_id) : null,
        payload: typeof row.payload === 'string' ? JSON.parse(row.payload) : row.payload, actorId: row.actor_id ? fromBin(row.actor_id) : null,
        channel: row.channel, occurredAt: String(row.occurred_at),
      };
      const ctx = systemContext(`event:${env.id}`, 'outbox', env.tenantId);
      try {
        for (const [consumer, handler] of consumers.get(env.type) ?? []) {
          const seen = await db.selectFrom('sys_inbox').select('consumer').where('tenant_id', '=', row.tenant_id).where('consumer', '=', consumer).where('event_id', '=', row.id).executeTakeFirst();
          if (seen) continue;
          await handler(env, { ctx, get });
          await db.insertInto('sys_inbox').values({ tenant_id: row.tenant_id, consumer, event_id: row.id }).execute();
        }
        await db.updateTable('sys_outbox').set({ published_at: instant(new Date()) }).where('id', '=', row.id).where('tenant_id', '=', row.tenant_id).execute();
        stats.published++;
      } catch (e) {
        await db.updateTable('sys_outbox').set((eb) => ({ attempts: eb('attempts', '+', 1), last_error: String((e as Error).message ?? e).slice(0, 1000) }))
          .where('id', '=', row.id).where('tenant_id', '=', row.tenant_id).execute();
        stats.failed++;
      }
    }
    return stats;
  }

  /* Console health: pending events, delivery lag and dead letters, by event type only (no tenant, payload or error text) */
  async health(now = new Date()): Promise<OutboxHealth> {
    const db = this.database.unscoped();
    const since = instant(new Date(now.getTime() - 86_400_000));
    const pending = await db.selectFrom('sys_outbox').select([(eb) => eb.fn.countAll<string>().as('n'), (eb) => eb.fn.min<string>('occurred_at').as('oldest')])
      .where('published_at', 'is', null).where('attempts', '<', MAX_ATTEMPTS).executeTakeFirst();
    const failing = await db.selectFrom('sys_outbox').select((eb) => eb.fn.countAll<string>().as('n'))
      .where('published_at', 'is', null).where('attempts', '>', 0).where('attempts', '<', MAX_ATTEMPTS).executeTakeFirst();
    const dead = await db.selectFrom('sys_outbox').select(['event_type', (eb) => eb.fn.countAll<string>().as('n')])
      .where('published_at', 'is', null).where('attempts', '>=', MAX_ATTEMPTS).groupBy('event_type').orderBy('event_type').execute();
    const published = await db.selectFrom('sys_outbox').select((eb) => eb.fn.countAll<string>().as('n')).where('published_at', '>=', since).executeTakeFirst();
    return {
      pending: Number(pending?.n ?? 0), oldestPendingAt: pending?.oldest ? `${String(pending.oldest).replace(' ', 'T')}Z` : null,
      failing: Number(failing?.n ?? 0), published24h: Number(published?.n ?? 0),
      deadLetters: dead.map((r) => ({ type: r.event_type, count: Number(r.n) })),
    };
  }
}

export interface OutboxHealth { pending: number; oldestPendingAt: string | null; failing: number; published24h: number; deadLetters: { type: string; count: number }[] }
