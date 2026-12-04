import { Body, Controller, Delete, Get, HttpCode, Inject, Param, Post, Query } from '@nestjs/common';
import { z } from 'zod';
import type { RequestContext } from '@pax/shared';
import { Authenticated } from '../../../kernel/access';
import { Ctx } from '../../../kernel/request-context';
import { ZodPipe } from '../../../kernel/validation';
import { ProjectCostService } from '../application/project-cost.service';

const uuid = z.string().uuid();
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const acct = z.string().trim().regex(/^\d{2,20}$/);
const rule = z.strictObject({ projectId: uuid.nullable(), costCode: z.string().trim().min(1).max(40).nullable(), debitAccount: acct, advanceAccount: acct.nullable(), creditAccount: acct, projectDetail: z.boolean() });

/* Project costs into the books (ADR-070) */
@Controller('v1/finance/entities/:le/project-costs')
export class ProjectCostController {
  constructor(@Inject(ProjectCostService) private readonly costs: ProjectCostService) {}

  @Get() @Authenticated()
  review(@Ctx() ctx: RequestContext, @Param('le', new ZodPipe(uuid)) le: string, @Query('through', new ZodPipe(date.optional())) through?: string) { return this.costs.review(ctx, le, through ?? null); }
  @Post('rules') @Authenticated()
  saveRule(@Ctx() ctx: RequestContext, @Param('le', new ZodPipe(uuid)) le: string, @Body(new ZodPipe(rule)) b: z.infer<typeof rule>) { return this.costs.saveRule(ctx, le, b); }
  @Delete('rules/:id') @Authenticated() @HttpCode(204)
  removeRule(@Ctx() ctx: RequestContext, @Param('le', new ZodPipe(uuid)) le: string, @Param('id', new ZodPipe(uuid)) id: string) { return this.costs.removeRule(ctx, le, id); }
  @Post('book') @Authenticated() @HttpCode(200)
  book(@Ctx() ctx: RequestContext, @Param('le', new ZodPipe(uuid)) le: string, @Body(new ZodPipe(z.strictObject({ through: date }))) b: { through: string }) { return this.costs.book(ctx, le, b.through); }
}
