import { Body, Controller, Delete, Get, HttpCode, Inject, Param, Post, Put, Query } from '@nestjs/common';
import { z } from 'zod';
import type { RequestContext } from '@pax/shared';
import { Authenticated } from '../../../kernel/access';
import { Ctx } from '../../../kernel/request-context';
import { ZodPipe } from '../../../kernel/validation';
import { ClaimsService, type ClaimBody, type EventBody } from '../application/claims.service';

const uuid = z.string().uuid();
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const dec = z.string().regex(/^\d{1,20}(\.\d{1,4})?$/);
const days = z.number().int().min(0).max(36500);
const version = z.number().int();
const cause = z.enum(['client', 'consultant', 'supplier', 'permits', 'force-majeure', 'contractor', 'other']);
const eventFields = {
  title: z.string().trim().min(1).max(300), description: z.string().trim().max(4000).nullish(), cause, entitlement: z.enum(['time-cost', 'time', 'none']).optional(),
  activityIds: z.array(uuid).max(50).optional(), criticalManual: z.enum(['critical', 'float', 'unknown']).nullish(), from: date, to: date.nullish(),
  eotRequested: days.nullish(), concurrentDays: days.optional(), notifiedOn: date.nullish(), noticeRef: z.string().trim().max(120).nullish(), archiveRef: z.string().trim().max(120).nullish(),
  inClaim: z.boolean().optional(), evidence: z.array(uuid).max(20).optional(),
};
const eventBody = z.strictObject(eventFields);
const eventUpdate = z.strictObject({ ...eventFields, expectedVersion: version });
const sourceBody = z.strictObject({ source: z.enum(['stoppage', 'discrepancy', 'activity', 'letter']), key: z.string().min(1).max(100) });
const stateBody = z.strictObject({ state: z.enum(['draft', 'notified', 'submitted', 'accepted', 'partial', 'rejected']), eotApproved: days.nullish(), decidedOn: date.nullish(), decisionRef: z.string().trim().max(120).nullish(), expectedVersion: version });
const head = z.strictObject({ kind: z.enum(['site', 'finance', 'costs', 'productivity', 'head-office', 'profit', 'idle', 'escalation', 'acceleration', 'other']), on: z.boolean(), mode: z.enum(['auto', 'manual']), value: dec.nullable(), note: z.string().trim().max(500).nullable() });
const claimBody = z.strictObject({
  settings: z.strictObject({ noticeDays: days, payDays: days, financeRatePct: dec, headOfficePct: dec, profitPct: dec, productivityPct: dec, siteOverheadMonthly: dec.nullable(), labourCost: dec.nullable() }),
  heads: z.array(head).max(10), deductions: z.array(z.strictObject({ title: z.string().trim().min(1).max(200), amount: dec })).max(30),
  number: z.string().trim().max(60).nullish(), date: date.nullish(), intro: z.string().max(8000).nullish(), conclusion: z.string().max(8000).nullish(), expectedVersion: version,
});
const submitBody = z.strictObject({ submittedOn: date, ref: z.string().trim().min(1).max(120), expectedVersion: version });

/* F-015/F-052: the delay and loss claim of a client contract (the service checks the rights at the contract's place) */
@Controller('v1/contracts')
export class ClaimsController {
  constructor(@Inject(ClaimsService) private readonly claims: ClaimsService) {}

  @Get(':id/claim') @Authenticated()
  get(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Query(new ZodPipe(z.strictObject({ asOf: date.optional() }))) q: { asOf?: string }) { return this.claims.get(ctx, id, q.asOf); }
  @Put(':id/claim') @Authenticated() @HttpCode(204)
  async save(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(claimBody)) b: ClaimBody) { await this.claims.save(ctx, id, b); }
  @Post(':id/claim/submit') @Authenticated()
  submit(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(submitBody)) b: z.infer<typeof submitBody>) { return this.claims.submit(ctx, id, b); }
  @Post(':id/claim/events') @Authenticated() @HttpCode(201)
  create(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(eventBody)) b: EventBody) { return this.claims.createEvent(ctx, id, b); }
  @Post(':id/claim/events/from-source') @Authenticated() @HttpCode(201)
  fromSource(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(sourceBody)) b: z.infer<typeof sourceBody>) { return this.claims.fromSource(ctx, id, b); }
  @Put('claim/events/:eid') @Authenticated() @HttpCode(204)
  async update(@Ctx() ctx: RequestContext, @Param('eid', new ZodPipe(uuid)) eid: string, @Body(new ZodPipe(eventUpdate)) b: EventBody & { expectedVersion: number }) { await this.claims.updateEvent(ctx, eid, b); }
  @Post('claim/events/:eid/state') @Authenticated() @HttpCode(204)
  async state(@Ctx() ctx: RequestContext, @Param('eid', new ZodPipe(uuid)) eid: string, @Body(new ZodPipe(stateBody)) b: z.infer<typeof stateBody>) { await this.claims.setState(ctx, eid, b); }
  @Delete('claim/events/:eid') @Authenticated() @HttpCode(204)
  async remove(@Ctx() ctx: RequestContext, @Param('eid', new ZodPipe(uuid)) eid: string) { await this.claims.removeEvent(ctx, eid); }
}
