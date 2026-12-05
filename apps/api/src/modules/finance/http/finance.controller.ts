/* Finance API, step F-1 (ADR-050; FINANCE_DESIGN.md). The module's entitlement is checked at the door (finance); the
   legal entity's rights in the service. */
import { Body, Controller, Get, HttpCode, Inject, Param, Post, Put, Query, Res } from '@nestjs/common';
import {
  accountBody, detailBody, financeSetupBody, idParam, ledgerQuery, periodBody, trialQuery, voucherBody, voucherFilesBody, postBatchBody, templateBody, templateUpdateBody, openingBody, voucherStepBody, vouchersQuery,
  type AccountBody, type DetailBody, type FinanceSetupBody, type RequestContext, type VoucherBody, type VoucherFilesBody, type PostBatchBody, type TemplateBody, type TemplateUpdateBody, type OpeningBody, type VoucherStepBody,
} from '@pax/shared';
import { z } from 'zod';
import { Authenticated } from '../../../kernel/access';
import { Ctx } from '../../../kernel/request-context';
import { ZodPipe } from '../../../kernel/validation';
import { FinanceService } from '../application/finance.service';
import { VoucherTemplateService } from '../application/template.service';

const id = new ZodPipe(idParam);
type Reply = { header: (k: string, v: string) => unknown; send: (b: unknown) => unknown };

@Controller('v1/finance')
export class FinanceController {
  constructor(@Inject(FinanceService) private readonly fin: FinanceService, @Inject(VoucherTemplateService) private readonly templates: VoucherTemplateService) {}

  @Get('entities') @Authenticated()
  entities(@Ctx() ctx: RequestContext) { return this.fin.entities(ctx); }

  @Post('entities/:le/setup') @Authenticated() @HttpCode(204)
  async setup(@Ctx() ctx: RequestContext, @Param('le', id) le: string, @Body(new ZodPipe(financeSetupBody)) b: FinanceSetupBody) { await this.fin.setup(ctx, le, b); }

  @Get('entities/:le/accounts') @Authenticated()
  chart(@Ctx() ctx: RequestContext, @Param('le', id) le: string) { return this.fin.chart(ctx, le); }

  @Put('entities/:le/accounts') @Authenticated() @HttpCode(204)
  async account(@Ctx() ctx: RequestContext, @Param('le', id) le: string, @Body(new ZodPipe(accountBody)) b: AccountBody) { await this.fin.saveAccount(ctx, le, b); }

  @Get('entities/:le/details') @Authenticated()
  details(@Ctx() ctx: RequestContext, @Param('le', id) le: string) { return this.fin.details(ctx, le); }

  @Put('entities/:le/details') @Authenticated() @HttpCode(204)
  async detail(@Ctx() ctx: RequestContext, @Param('le', id) le: string, @Body(new ZodPipe(detailBody)) b: DetailBody) { await this.fin.saveDetail(ctx, le, b); }

  @Get('entities/:le/years') @Authenticated()
  years(@Ctx() ctx: RequestContext, @Param('le', id) le: string) { return this.fin.years(ctx, le); }

  @Post('entities/:le/years') @Authenticated() @HttpCode(201)
  addYear(@Ctx() ctx: RequestContext, @Param('le', id) le: string) { return this.fin.addYear(ctx, le); }

  @Post('entities/:le/periods/:pid') @Authenticated() @HttpCode(204)
  async period(@Ctx() ctx: RequestContext, @Param('le', id) le: string, @Param('pid', id) pid: string, @Body(new ZodPipe(periodBody)) b: { close: boolean; reason?: string | null }) { await this.fin.setPeriod(ctx, le, pid, b.close, b.reason ?? null); }

  @Get('entities/:le/vouchers') @Authenticated()
  vouchers(@Ctx() ctx: RequestContext, @Param('le', id) le: string, @Query(new ZodPipe(vouchersQuery)) q: { from?: string; to?: string; state?: string; q?: string }) { return this.fin.vouchers(ctx, le, q); }

  @Post('entities/:le/vouchers') @Authenticated() @HttpCode(201)
  create(@Ctx() ctx: RequestContext, @Param('le', id) le: string, @Body(new ZodPipe(voucherBody)) b: VoucherBody) { return this.fin.createVoucher(ctx, le, b as never); }

  @Get('vouchers/:vid') @Authenticated()
  voucher(@Ctx() ctx: RequestContext, @Param('vid', id) vid: string) { return this.fin.voucher(ctx, vid); }

  @Put('vouchers/:vid') @Authenticated() @HttpCode(204)
  async update(@Ctx() ctx: RequestContext, @Param('vid', id) vid: string, @Body(new ZodPipe(voucherBody)) b: VoucherBody) { await this.fin.updateVoucher(ctx, vid, b as never); }

  @Put('vouchers/:vid/files') @Authenticated() @HttpCode(204)
  async files(@Ctx() ctx: RequestContext, @Param('vid', id) vid: string, @Body(new ZodPipe(voucherFilesBody)) b: VoucherFilesBody) { await this.fin.setVoucherFiles(ctx, vid, b.fileIds); }

  @Get('vouchers/:vid/files/:fid') @Authenticated()
  async file(@Ctx() ctx: RequestContext, @Param('vid', id) vid: string, @Param('fid', id) fid: string, @Res() reply: Reply) {
    const f = await this.fin.voucherFile(ctx, vid, fid);
    reply.header('content-type', f.mime);
    reply.header('content-disposition', `attachment; filename="${f.name.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_')}"; filename*=UTF-8''${encodeURIComponent(f.name)}`);
    reply.header('cache-control', 'private, max-age=300');
    reply.header('content-security-policy', "default-src 'none'; sandbox");
    return reply.send(Buffer.from(f.bytes));
  }

  @Post('entities/:le/vouchers/post-batch') @Authenticated()
  postBatch(@Ctx() ctx: RequestContext, @Param('le', id) le: string, @Body(new ZodPipe(postBatchBody)) b: PostBatchBody) { return this.fin.postBatch(ctx, le, b.to); }

  @Get('entities/:le/opening') @Authenticated()
  opening(@Ctx() ctx: RequestContext, @Param('le', id) le: string) { return this.fin.opening(ctx, le); }

  @Put('entities/:le/opening') @Authenticated()
  saveOpening(@Ctx() ctx: RequestContext, @Param('le', id) le: string, @Body(new ZodPipe(openingBody)) b: OpeningBody) { return this.fin.saveOpening(ctx, le, b.lines as never); }

  @Get('entities/:le/templates') @Authenticated()
  templateList(@Ctx() ctx: RequestContext, @Param('le', id) le: string) { return this.templates.list(ctx, le); }

  @Post('entities/:le/templates') @Authenticated() @HttpCode(201)
  templateCreate(@Ctx() ctx: RequestContext, @Param('le', id) le: string, @Body(new ZodPipe(templateBody)) b: TemplateBody) { return this.templates.create(ctx, le, b); }

  @Get('templates/:tid') @Authenticated()
  template(@Ctx() ctx: RequestContext, @Param('tid', id) tid: string) { return this.templates.get(ctx, tid); }

  @Put('templates/:tid') @Authenticated() @HttpCode(204)
  async templateUpdate(@Ctx() ctx: RequestContext, @Param('tid', id) tid: string, @Body(new ZodPipe(templateUpdateBody)) b: TemplateUpdateBody) { await this.templates.update(ctx, tid, b); }

  @Get('entities/:le/descriptions') @Authenticated()
  descriptions(@Ctx() ctx: RequestContext, @Param('le', id) le: string) { return this.fin.descriptions(ctx, le); }

  @Post('vouchers/:vid/step') @Authenticated()
  step(@Ctx() ctx: RequestContext, @Param('vid', id) vid: string, @Body(new ZodPipe(voucherStepBody)) b: VoucherStepBody) { return this.fin.step(ctx, vid, b.step, b.note ?? null, b.expectedVersion); }

  @Get('entities/:le/trial') @Authenticated()
  trial(@Ctx() ctx: RequestContext, @Param('le', id) le: string, @Query(new ZodPipe(trialQuery)) q: { from: string; to: string; level?: number; detail?: number }) { return this.fin.trial(ctx, le, q); }

  @Get('entities/:le/ledger') @Authenticated()
  ledger(@Ctx() ctx: RequestContext, @Param('le', id) le: string, @Query(new ZodPipe(ledgerQuery)) q: { account: string; from: string; to: string; detail?: string; follow?: string }) { return this.fin.ledger(ctx, le, q); }

  @Get('entities/:le/statements') @Authenticated()
  statements(@Ctx() ctx: RequestContext, @Param('le', id) le: string, @Query(new ZodPipe(z.strictObject({ at: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) }))) q: { at: string }) { return this.fin.statements(ctx, le, q.at); }
}
