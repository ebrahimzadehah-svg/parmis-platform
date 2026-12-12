import { createHash } from 'node:crypto';
/* Idempotency-Key (API_STRATEGY 6-2). For tenant routes marked @Idempotent() (required) or any POST/PUT/PATCH/DELETE that
   sends the header: the first request reserves the key, runs, and stores its response; a repeat with the same body gets
   the stored response with Idempotency-Replayed: true; the same key with another body is 422; a repeat while the first
   is still running is 409 with Retry-After. A failed request releases its key.
   Deviation (recorded in PHASE3_PLAN 3.5): the key is reserved in its own short transaction, not in the business
   transaction; if the process dies between the business commit and storing the response, a retry after the 60-second
   lock runs again. Mandatory endpoints (financial documents, Phase 6) will join the business transaction. */
import { type CallHandler, type ExecutionContext, HttpStatus, Inject, Injectable, type NestInterceptor, SetMetadata } from '@nestjs/common';
import { HTTP_CODE_METADATA } from '@nestjs/common/constants';
import { Reflector } from '@nestjs/core';
import { from, lastValueFrom, type Observable } from 'rxjs';
import { toBin, uuidv7 } from '@pax/db';
import { sha256 } from './crypto';
import { Database } from './db';
import { ProblemException } from './problem';
import { contextOf } from './request-context';

const IDEMPOTENT = 'pax:idempotent';
export const Idempotent = (opts: { required?: boolean } = {}) => SetMetadata(IDEMPOTENT, { required: opts.required ?? false });

const UNSAFE = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
const KEY = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const LOCK_MS = 60_000; const TTL_MS = 24 * 60 * 60_000; const MAX_BODY = 64_000;
const instant = (d: Date) => d.toISOString().slice(0, 23).replace('T', ' ');
const parse = (v: string | Date) => (v instanceof Date ? v : new Date(`${v.replace(' ', 'T')}Z`));

/* The status Nest will send: @HttpCode() or the default (201 for POST, 200 otherwise) */
const statusOf = (context: ExecutionContext, method: string): number =>
  (Reflect.getMetadata(HTTP_CODE_METADATA, context.getHandler()) as number | undefined) ?? (method === 'POST' ? HttpStatus.CREATED : HttpStatus.OK);

function stable(v: unknown): string {
  /* internal audit R-01: a raw upload is a Buffer; walking it as an object built a JSON string of every byte (about
     100 MB of memory per MB), enough to freeze the shared API. Its bytes are hashed directly. */
  if (Buffer.isBuffer(v) || v instanceof Uint8Array) return `buf:${createHash('sha256').update(v).digest('hex')}`;
  if (Array.isArray(v)) return `[${v.map(stable).join(',')}]`;
  if (v && typeof v === 'object') return `{${Object.keys(v as object).sort().map((k) => `${JSON.stringify(k)}:${stable((v as Record<string, unknown>)[k])}`).join(',')}}`;
  return JSON.stringify(v ?? null);
}

@Injectable()
export class IdempotencyInterceptor implements NestInterceptor {
  constructor(@Inject(Reflector) private readonly reflector: Reflector, @Inject(Database) private readonly database: Database) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    return from(this.run(context, next));
  }

  private async run(context: ExecutionContext, next: CallHandler): Promise<unknown> {
    const req = context.switchToHttp().getRequest<{ method: string; headers: Record<string, string | undefined>; body?: unknown; routeOptions?: { url?: string }; url: string }>();
    const reply = context.switchToHttp().getResponse<{ status(c: number): unknown; header(n: string, v: string): unknown; statusCode: number }>();
    const meta = this.reflector.getAllAndOverride<{ required: boolean } | undefined>(IDEMPOTENT, [context.getHandler(), context.getClass()]);
    const key = req.headers['idempotency-key'];
    if (!UNSAFE.has(req.method) || (!meta && !key)) return lastValueFrom(next.handle());
    if (!key) throw new ProblemException(400, 'idempotency-key-required', 'This request needs an Idempotency-Key header');
    if (!KEY.test(key)) throw new ProblemException(400, 'validation', 'Idempotency-Key must be a UUID');
    const ctx = contextOf(req);
    if (!ctx.tenantId || ctx.actor.kind !== 'user') return lastValueFrom(next.handle()); // tenant routes only
    const db = this.database.tenant(ctx);
    const route = (req.routeOptions?.url ?? req.url).slice(0, 200);
    const hash = sha256(`${req.method}\n${route}\n${stable(req.body)}`);
    const principal = toBin(ctx.actor.userId);
    const id = toBin(uuidv7());

    try {
      await db.insertInto('sys_idempotency_keys').values({
        id, principal_id: principal, idem_key: key.toLowerCase(), method: req.method, route, request_hash: hash, state: 'in-progress',
        locked_until: instant(new Date(Date.now() + LOCK_MS)), expires_at: instant(new Date(Date.now() + TTL_MS)),
      }).execute();
    } catch (e) {
      if ((e as { code?: string }).code !== 'ER_DUP_ENTRY') throw e;
      const row = await db.selectFrom('sys_idempotency_keys').select(['id', 'request_hash', 'state', 'response_status', 'response_body', 'locked_until'])
        .where('principal_id', '=', principal).where('idem_key', '=', key.toLowerCase()).executeTakeFirstOrThrow();
      if (!Buffer.from(row.request_hash).equals(hash)) throw new ProblemException(422, 'idempotency-key-reused', 'This Idempotency-Key was used with a different request');
      if (row.state === 'completed') {
        reply.status(Number(row.response_status)); reply.header('idempotency-replayed', 'true');
        return row.response_body ? JSON.parse(row.response_body) : undefined;
      }
      if (parse(row.locked_until) > new Date()) throw new ProblemException(409, 'idempotency-in-progress', 'The same request is still running', { 'retry-after': '5' });
      /* the first attempt died: take over */
      const took = await db.updateTable('sys_idempotency_keys').set({ locked_until: instant(new Date(Date.now() + LOCK_MS)) })
        .where('id', '=', row.id).where('state', '=', 'in-progress').where('locked_until', '=', row.locked_until).executeTakeFirst();
      if (Number(took.numUpdatedRows) !== 1) throw new ProblemException(409, 'idempotency-in-progress', 'The same request is still running', { 'retry-after': '5' });
      return this.execute(db, row.id, next, statusOf(context, req.method));
    }
    return this.execute(db, id, next, statusOf(context, req.method));
  }

  private async execute(db: ReturnType<Database['tenant']>, id: Buffer, next: CallHandler, status: number): Promise<unknown> {
    try {
      const result = await lastValueFrom(next.handle());
      const body = result === undefined ? null : JSON.stringify(result);
      await db.updateTable('sys_idempotency_keys').set({
        state: 'completed', response_status: status, response_body: body && body.length <= MAX_BODY ? body : null,
      }).where('id', '=', id).execute();
      return result;
    } catch (e) {
      await db.deleteFrom('sys_idempotency_keys').where('id', '=', id).execute().catch(() => undefined);
      throw e;
    }
  }
}
export const stableForTest = stable;
