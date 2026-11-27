/* Forms API (docs/modules/forms.md). Permission in some scope at the door; the record's own scope, ownership and the
   personnel rule are decided in the service (404 outside it). */
import { Body, Controller, Delete, Get, HttpCode, Inject, Param, Post, Put, Query } from '@nestjs/common';
import {
  clientAnswerBody, clientSentBody, createSubmissionBody, idParam, submissionQuery, submitSubmissionBody, updateSubmissionBody, voidSubmissionBody,
  type ClientAnswerBody, type ClientSentBody, type CreateSubmissionBody, type RequestContext, type SubmissionQuery, type SubmitSubmissionBody, type UpdateSubmissionBody, type VoidSubmissionBody,
} from '@pax/shared';
import { z } from 'zod';
import { Authenticated, RequirePermission } from '../../../kernel/access';
import { ProblemException } from '../../../kernel/problem';
import { Ctx } from '../../../kernel/request-context';
import { ZodPipe } from '../../../kernel/validation';
import { FormsService } from '../application/forms.service';

const id = new ZodPipe(idParam);
const withdrawBody = z.strictObject({ reason: z.string().trim().max(1000).optional() });

@Controller('v1/forms')
export class FormsController {
  constructor(@Inject(FormsService) private readonly forms: FormsService) {}

  /* The ready-made forms and their fields: not company data, every signed-in member of a company may read them */
  @Get('catalogue') @Authenticated()
  catalogue(@Ctx() ctx: RequestContext) {
    if (!ctx.tenantId) throw new ProblemException(403, 'company-required', 'Choose a company first');
    return { items: this.forms.catalogue() };
  }

  /* one's own forms need no view permission: the creating permission opens the register */
  @Get('submissions') @RequirePermission('forms.entry.create')
  list(@Ctx() ctx: RequestContext, @Query(new ZodPipe(submissionQuery)) q: SubmissionQuery) { return this.forms.list(ctx, q); }

  @Post('submissions') @RequirePermission('forms.entry.create') @HttpCode(201)
  create(@Ctx() ctx: RequestContext, @Body(new ZodPipe(createSubmissionBody)) b: CreateSubmissionBody) { return this.forms.create(ctx, b); }

  /* who would approve this form if it were sent now */
  @Post('route-preview') @RequirePermission('forms.entry.create') @HttpCode(200)
  preview(@Ctx() ctx: RequestContext, @Body(new ZodPipe(createSubmissionBody)) b: CreateSubmissionBody) { return this.forms.previewRoute(ctx, b); }

  /* approvers read the form they decide on without any forms permission: the service checks participation */
  @Get('submissions/:id') @Authenticated()
  get(@Ctx() ctx: RequestContext, @Param('id', id) sid: string) {
    if (!ctx.tenantId) throw new ProblemException(403, 'company-required', 'Choose a company first');
    return this.forms.get(ctx, sid);
  }

  @Put('submissions/:id') @RequirePermission('forms.entry.create')
  update(@Ctx() ctx: RequestContext, @Param('id', id) sid: string, @Body(new ZodPipe(updateSubmissionBody)) b: UpdateSubmissionBody) { return this.forms.update(ctx, sid, b.data, b.expectedVersion); }

  @Post('submissions/:id/submit') @RequirePermission('forms.entry.create')
  submit(@Ctx() ctx: RequestContext, @Param('id', id) sid: string, @Body(new ZodPipe(submitSubmissionBody)) b: SubmitSubmissionBody) { return this.forms.submit(ctx, sid, b.expectedVersion); }

  @Post('submissions/:id/withdraw') @RequirePermission('forms.entry.create') @HttpCode(204)
  async withdraw(@Ctx() ctx: RequestContext, @Param('id', id) sid: string, @Body(new ZodPipe(withdrawBody)) b: { reason?: string }) { await this.forms.withdraw(ctx, sid, b.reason); }

  @Post('submissions/:id/void') @RequirePermission('forms.entry.create') @HttpCode(204)
  async void(@Ctx() ctx: RequestContext, @Param('id', id) sid: string, @Body(new ZodPipe(voidSubmissionBody)) b: VoidSubmissionBody) { await this.forms.void(ctx, sid, b.reason); }

  @Delete('submissions/:id') @RequirePermission('forms.entry.create') @HttpCode(204)
  async remove(@Ctx() ctx: RequestContext, @Param('id', id) sid: string) { await this.forms.remove(ctx, sid); }

  @Post('submissions/:id/client-sent') @RequirePermission('forms.client.respond') @HttpCode(204)
  async sent(@Ctx() ctx: RequestContext, @Param('id', id) sid: string, @Body(new ZodPipe(clientSentBody)) b: ClientSentBody) { await this.forms.sendToClient(ctx, sid, b); }

  @Post('submissions/:id/client-answer') @RequirePermission('forms.client.respond') @HttpCode(204)
  async answer(@Ctx() ctx: RequestContext, @Param('id', id) sid: string, @Body(new ZodPipe(clientAnswerBody)) b: ClientAnswerBody) { await this.forms.clientAnswer(ctx, sid, b); }

  @Post('submissions/:id/revise') @RequirePermission('forms.entry.create') @HttpCode(201)
  revise(@Ctx() ctx: RequestContext, @Param('id', id) sid: string) { return this.forms.revise(ctx, sid); }
}
