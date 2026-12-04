import { Body, Controller, Get, HttpCode, Inject, Param, Post } from '@nestjs/common';
import { z } from 'zod';
import type { RequestContext } from '@pax/shared';
import { Authenticated } from '../../../kernel/access';
import { Ctx } from '../../../kernel/request-context';
import { ZodPipe } from '../../../kernel/validation';
import { PettyCashService } from '../application/petty-cash.service';

const uuid = z.string().uuid();
const line = z.strictObject({ date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), description: z.string().trim().min(1).max(300), amount: z.string().regex(/^\d{1,20}(\.\d{1,4})?$/), account: z.string().trim().regex(/^\d{2,20}$/), details: z.array(z.string().trim().max(20).nullable()).max(4).optional(), receipt: z.string().trim().max(60).nullable().optional() });
const saveBody = z.strictObject({ id: uuid.nullable(), lines: z.array(line).min(1).max(200), expectedVersion: z.number().int().nullable() });
const reviewBody = z.strictObject({ decisions: z.array(z.strictObject({ decision: z.enum(['accepted', 'rejected']), reason: z.string().trim().max(300).nullable() })).max(200), action: z.enum(['approve', 'return']), note: z.string().trim().max(500).nullable(), expectedVersion: z.number().int() });

/* Petty cash (ADR-067): the service checks custodian, reviewer and reader */
@Controller('v1/finance/petty')
export class PettyCashController {
  constructor(@Inject(PettyCashService) private readonly petty: PettyCashService) {}

  @Get('funds') @Authenticated()
  funds(@Ctx() ctx: RequestContext) { return this.petty.funds(ctx); }

  @Get('funds/:id/claims') @Authenticated()
  claims(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string) { return this.petty.claims(ctx, id); }

  @Post('funds/:id/claims') @Authenticated() @HttpCode(200)
  save(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(saveBody)) b: z.infer<typeof saveBody>) { return this.petty.save(ctx, id, b); }

  @Post('claims/:id/submit') @Authenticated() @HttpCode(204)
  async submit(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(z.strictObject({ expectedVersion: z.number().int() }))) b: { expectedVersion: number }) { await this.petty.submit(ctx, id, b.expectedVersion); }

  @Post('claims/:id/review') @Authenticated() @HttpCode(200)
  review(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(reviewBody)) b: z.infer<typeof reviewBody>) { return this.petty.review(ctx, id, b); }
}
