import { Body, Controller, Get, HttpCode, Inject, Param, Post, Put } from '@nestjs/common';
import { z } from 'zod';
import type { RequestContext } from '@pax/shared';
import { Authenticated } from '../../../kernel/access';
import { Ctx } from '../../../kernel/request-context';
import { ZodPipe } from '../../../kernel/validation';
import { TaxReturnService } from '../application/tax-return.service';

const uuid = z.string().uuid();
const key = z.string().regex(/^[a-z0-9-]{1,40}$/);
const version = z.strictObject({ expectedVersion: z.number().int() });

/* The draft of the Iranian performance declaration (ADR-077) */
@Controller('v1/finance/entities/:le')
export class TaxReturnController {
  constructor(@Inject(TaxReturnService) private readonly tax: TaxReturnService) {}

  @Get('tax-returns/:year') @Authenticated()
  view(@Ctx() ctx: RequestContext, @Param('le', new ZodPipe(uuid)) le: string, @Param('year', new ZodPipe(uuid)) year: string) { return this.tax.view(ctx, le, year); }
  @Put('tax-returns/:year/adjustments') @Authenticated() @HttpCode(204)
  adjust(@Ctx() ctx: RequestContext, @Param('le', new ZodPipe(uuid)) le: string, @Param('year', new ZodPipe(uuid)) year: string, @Body(new ZodPipe(z.strictObject({ table: key, line: key, measure: z.enum(['movement', 'opening', 'closing']), value: z.string().regex(/^-?\d{1,20}(\.\d{1,4})?$/).nullable(), reason: z.string().trim().min(5).max(500), expectedVersion: z.number().int() }))) b: { table: string; line: string; measure: string; value: string | null; reason: string; expectedVersion: number }) { return this.tax.adjust(ctx, le, year, b); }
  @Post('tax-returns/:year/finalize') @Authenticated() @HttpCode(204)
  finalize(@Ctx() ctx: RequestContext, @Param('le', new ZodPipe(uuid)) le: string, @Param('year', new ZodPipe(uuid)) year: string, @Body(new ZodPipe(version)) b: { expectedVersion: number }) { return this.tax.finalize(ctx, le, year, b.expectedVersion); }
  @Post('tax-returns/:year/reopen') @Authenticated() @HttpCode(204)
  reopen(@Ctx() ctx: RequestContext, @Param('le', new ZodPipe(uuid)) le: string, @Param('year', new ZodPipe(uuid)) year: string, @Body(new ZodPipe(z.strictObject({ reason: z.string().trim().min(5).max(500), expectedVersion: z.number().int() }))) b: { reason: string; expectedVersion: number }) { return this.tax.reopen(ctx, le, year, b.reason, b.expectedVersion); }
  @Put('report-mappings') @Authenticated() @HttpCode(204)
  mapping(@Ctx() ctx: RequestContext, @Param('le', new ZodPipe(uuid)) le: string, @Body(new ZodPipe(z.strictObject({ table: key, line: key, prefixes: z.array(z.string().regex(/^\d{1,20}$/)).max(30).nullable() }))) b: { table: string; line: string; prefixes: string[] | null }) { return this.tax.setMapping(ctx, le, b); }
}
