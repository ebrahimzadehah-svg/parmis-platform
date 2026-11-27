/* Job queue (DATA_MODEL 5-6; API_STRATEGY 3-6). enqueue() runs inside the caller's tenant transaction, so work is queued
   only if the business change commits. runDue() is called by Cron: it claims due tasks across tenants with a conditional
   UPDATE (no double run between Passenger processes or overlapping Cron runs), then runs each task in its own tenant's
   context. Retries with exponential back-off; idempotent handlers are a module rule.
   Cross-tenant read: claims by status and time only (reviewed, architecture allow-list). */
import { Inject, Injectable } from '@nestjs/common';
import type { Kysely } from 'kysely';
import { fromBin, toBin, uuidv7 } from '@pax/db';
import { systemContext, type RequestContext } from '@pax/shared';
import { Database } from '../../../kernel/db';
import type { Get, JobHandler } from '../../../kernel/module';

const instant = (d: Date) => d.toISOString().slice(0, 23).replace('T', ' ');
const LOCK_MS = 5 * 60_000;

export interface EnqueueOptions { runAt?: Date; dedupKey?: string; maxAttempts?: number }

@Injectable()
export class QueueService {
  constructor(@Inject(Database) private readonly database: Database) {}

  /* db: the caller's tenant-scoped handle or transaction */
  async enqueue(db: Kysely<any>, kind: string, payload: unknown, o: EnqueueOptions = {}): Promise<string> {
    const id = uuidv7();
    await db.insertInto('job_tasks').values({
      id: toBin(id), kind, status: 'queued', run_at: instant(o.runAt ?? new Date()), payload: JSON.stringify(payload ?? null),
      max_attempts: o.maxAttempts ?? 5, dedup_key: o.dedupKey ?? null,
    }).onDuplicateKeyUpdate({ kind }).execute(); // same dedup key: keep the existing task
    return id;
  }

  async runDue(handlers: ReadonlyMap<string, JobHandler>, get: Get, deadline: number, worker = `cron-${process.pid}`): Promise<{ succeeded: number; failed: number; retried: number }> {
    const db = this.database.unscoped();
    const stats = { succeeded: 0, failed: 0, retried: 0 };
    while (Date.now() < deadline) {
      const now = instant(new Date());
      const due = await db.selectFrom('job_tasks').select(['id', 'tenant_id', 'kind', 'payload', 'attempts', 'max_attempts'])
        .where((eb) => eb.or([eb.and([eb('status', '=', 'queued'), eb('run_at', '<=', now)]), eb.and([eb('status', '=', 'running'), eb('locked_until', '<', now)])]))
        .orderBy('run_at').limit(20).execute();
      if (!due.length) break;
      for (const t of due) {
        if (Date.now() >= deadline) break;
        const claim = await db.updateTable('job_tasks')
          .set((eb) => ({ status: 'running', locked_by: worker, locked_until: instant(new Date(Date.now() + LOCK_MS)), attempts: eb('attempts', '+', 1) }))
          .where('id', '=', t.id).where('tenant_id', '=', t.tenant_id)
          .where((eb) => eb.or([eb('status', '=', 'queued'), eb.and([eb('status', '=', 'running'), eb('locked_until', '<', instant(new Date()))])]))
          .executeTakeFirst();
        if (Number(claim.numUpdatedRows) !== 1) continue; // another run took it
        const tenantId = fromBin(t.tenant_id); const taskId = fromBin(t.id);
        const ctx: RequestContext = systemContext(`job:${taskId}`, `job:${t.kind}`, tenantId);
        const handler = handlers.get(t.kind);
        try {
          if (!handler) throw new Error(`no handler for ${t.kind}`);
          await handler({ ctx, payload: typeof t.payload === 'string' ? JSON.parse(t.payload) : t.payload, taskId, get });
          await db.updateTable('job_tasks').set({ status: 'succeeded', finished_at: instant(new Date()), locked_until: null, last_error: null })
            .where('id', '=', t.id).where('tenant_id', '=', t.tenant_id).execute();
          stats.succeeded++;
        } catch (e) {
          const attempts = Number(t.attempts) + 1;
          const final = attempts >= Number(t.max_attempts);
          await db.updateTable('job_tasks').set({
            status: final ? 'failed' : 'queued', locked_until: null, last_error: String((e as Error).message ?? e).slice(0, 1000),
            run_at: instant(new Date(Date.now() + 60_000 * 2 ** Math.min(attempts, 8))), ...(final ? { finished_at: instant(new Date()) } : {}),
          }).where('id', '=', t.id).where('tenant_id', '=', t.tenant_id).execute();
          if (final) stats.failed++; else stats.retried++;
        }
      }
    }
    return stats;
  }

  /* Console health (PHASE6 console): counts by status and kind only. No tenant, payload or error text leaves this method,
     so the console sees how the machinery runs, never what it carries. */
  async health(now = new Date()): Promise<QueueHealth> {
    const db = this.database.unscoped();
    const since = instant(new Date(now.getTime() - 86_400_000));
    const at = instant(now);
    const byStatus = await db.selectFrom('job_tasks').select(['status', (eb) => eb.fn.countAll<string>().as('n')]).groupBy('status').execute();
    const due = await db.selectFrom('job_tasks').select([(eb) => eb.fn.countAll<string>().as('n'), (eb) => eb.fn.min<string>('run_at').as('oldest')])
      .where('status', '=', 'queued').where('run_at', '<=', at).executeTakeFirst();
    const retrying = await db.selectFrom('job_tasks').select((eb) => eb.fn.countAll<string>().as('n')).where('status', '=', 'queued').where('attempts', '>', 0).executeTakeFirst();
    const stuck = await db.selectFrom('job_tasks').select((eb) => eb.fn.countAll<string>().as('n')).where('status', '=', 'running').where('locked_until', '<', at).executeTakeFirst();
    const failedByKind = await db.selectFrom('job_tasks').select(['kind', (eb) => eb.fn.countAll<string>().as('n'), (eb) => eb.fn.max<string>('finished_at').as('last')])
      .where('status', '=', 'failed').where('finished_at', '>=', since).groupBy('kind').orderBy('kind').execute();
    const done = await db.selectFrom('job_tasks').select((eb) => eb.fn.countAll<string>().as('n')).where('status', '=', 'succeeded').where('finished_at', '>=', since).executeTakeFirst();
    return {
      byStatus: Object.fromEntries(byStatus.map((r) => [r.status, Number(r.n)])),
      due: Number(due?.n ?? 0), oldestDueAt: iso(due?.oldest), retrying: Number(retrying?.n ?? 0), stuck: Number(stuck?.n ?? 0),
      succeeded24h: Number(done?.n ?? 0),
      failed24h: failedByKind.map((r) => ({ kind: r.kind, count: Number(r.n), lastAt: iso(r.last) })),
    };
  }
}

const iso = (v: string | null | undefined) => (v ? `${String(v).replace(' ', 'T')}Z` : null);
export interface QueueHealth {
  byStatus: Record<string, number>; due: number; oldestDueAt: string | null; retrying: number; stuck: number; succeeded24h: number;
  failed24h: { kind: string; count: number; lastAt: string | null }[];
}
