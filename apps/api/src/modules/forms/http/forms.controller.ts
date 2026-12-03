/* Forms API (docs/modules/forms.md). Permission in some scope at the door; the record's own scope, ownership and the
   personnel rule are decided in the service (404 outside it). */
import { Body, Controller, Delete, Get, HttpCode, Inject, Param, Post, Put, Query, Res } from '@nestjs/common';
import {
  actionQuery, archiveBody, clientAnswerBody, clientSentBody, createDefinitionBody, createSubmissionBody, definitionStatusBody, definitionVersionBody, idParam, saveDraftBody, submissionQuery, submitSubmissionBody,
  updateActionBody, updateSubmissionBody, voidSubmissionBody,
  type ActionQuery, type ArchiveBody, type ClientAnswerBody, type ClientSentBody, type CreateDefinitionBody, type CreateSubmissionBody, type RequestContext, type SaveDraftBody, type SubmissionQuery,
  type SubmitSubmissionBody, type UpdateActionBody, type UpdateSubmissionBody, type VoidSubmissionBody,
} from '@pax/shared';
import { z } from 'zod';
import { Authenticated, RequirePermission } from '../../../kernel/access';
import { ProblemException } from '../../../kernel/problem';
import { Ctx } from '../../../kernel/request-context';
import { ZodPipe } from '../../../kernel/validation';
import { ActionsService } from '../application/actions.service';
import { BuilderService } from '../application/builder.service';
import { FormsService } from '../application/forms.service';

const id = new ZodPipe(idParam);
const withdrawBody = z.strictObject({ reason: z.string().trim().max(1000).optional() });
const formKey = new ZodPipe(z.string().regex(/^c-[a-z0-9]{2,6}$/));

@Controller('v1/forms')
export class FormsController {
  constructor(
    @Inject(FormsService) private readonly forms: FormsService,
    @Inject(BuilderService) private readonly builder: BuilderService,
    @Inject(ActionsService) private readonly actions: ActionsService,
  ) {}

  /* The ready-made forms and their fields: not company data, every signed-in member of a company may read them */
  @Get('catalogue') @Authenticated()
  async catalogue(@Ctx() ctx: RequestContext) {
    if (!ctx.tenantId) throw new ProblemException(403, 'company-required', 'Choose a company first');
    return { items: await this.forms.catalogue(ctx) };
  }

  /* one's own forms need no view permission: the creating permission opens the register */
  @Get('submissions') @Authenticated() /* ADR-056: the service checks (forms role, or staff self-service for oneself) */
  list(@Ctx() ctx: RequestContext, @Query(new ZodPipe(submissionQuery)) q: SubmissionQuery) { return this.forms.list(ctx, q); }

  @Post('submissions') @Authenticated() /* ADR-056: the service checks (forms role, or staff self-service for oneself) */ @HttpCode(201)
  create(@Ctx() ctx: RequestContext, @Body(new ZodPipe(createSubmissionBody)) b: CreateSubmissionBody) { return this.forms.create(ctx, b); }

  /* who would approve this form if it were sent now */
  @Post('route-preview') @Authenticated() /* ADR-056: the service checks (forms role, or staff self-service for oneself) */ @HttpCode(200)
  preview(@Ctx() ctx: RequestContext, @Body(new ZodPipe(createSubmissionBody)) b: CreateSubmissionBody) { return this.forms.previewRoute(ctx, b); }

  /* approvers read the form they decide on without any forms permission: the service checks participation */
  @Get('submissions/:id') @Authenticated()
  get(@Ctx() ctx: RequestContext, @Param('id', id) sid: string) {
    if (!ctx.tenantId) throw new ProblemException(403, 'company-required', 'Choose a company first');
    return this.forms.get(ctx, sid);
  }

  @Put('submissions/:id') @Authenticated() /* ADR-056: the service checks (forms role, or staff self-service for oneself) */
  update(@Ctx() ctx: RequestContext, @Param('id', id) sid: string, @Body(new ZodPipe(updateSubmissionBody)) b: UpdateSubmissionBody) { return this.forms.update(ctx, sid, b.data, b.expectedVersion); }

  @Post('submissions/:id/submit') @Authenticated() /* ADR-056: the service checks (forms role, or staff self-service for oneself) */
  submit(@Ctx() ctx: RequestContext, @Param('id', id) sid: string, @Body(new ZodPipe(submitSubmissionBody)) b: SubmitSubmissionBody) { return this.forms.submit(ctx, sid, b.expectedVersion); }

  @Post('submissions/:id/withdraw') @Authenticated() /* ADR-056: the service checks (forms role, or staff self-service for oneself) */ @HttpCode(204)
  async withdraw(@Ctx() ctx: RequestContext, @Param('id', id) sid: string, @Body(new ZodPipe(withdrawBody)) b: { reason?: string }) { await this.forms.withdraw(ctx, sid, b.reason); }

  @Post('submissions/:id/void') @Authenticated() /* ADR-056: the service checks (forms role, or staff self-service for oneself) */ @HttpCode(204)
  async void(@Ctx() ctx: RequestContext, @Param('id', id) sid: string, @Body(new ZodPipe(voidSubmissionBody)) b: VoidSubmissionBody) { await this.forms.void(ctx, sid, b.reason); }

  @Delete('submissions/:id') @Authenticated() /* ADR-056: the service checks (forms role, or staff self-service for oneself) */ @HttpCode(204)
  async remove(@Ctx() ctx: RequestContext, @Param('id', id) sid: string) { await this.forms.remove(ctx, sid); }

  @Post('submissions/:id/client-sent') @RequirePermission('forms.client.respond') @HttpCode(204)
  async sent(@Ctx() ctx: RequestContext, @Param('id', id) sid: string, @Body(new ZodPipe(clientSentBody)) b: ClientSentBody) { await this.forms.sendToClient(ctx, sid, b); }

  @Post('submissions/:id/client-answer') @RequirePermission('forms.client.respond') @HttpCode(204)
  async answer(@Ctx() ctx: RequestContext, @Param('id', id) sid: string, @Body(new ZodPipe(clientAnswerBody)) b: ClientAnswerBody) { await this.forms.clientAnswer(ctx, sid, b); }

  @Post('submissions/:id/revise') @RequirePermission('forms.entry.create') @HttpCode(201)
  revise(@Ctx() ctx: RequestContext, @Param('id', id) sid: string) { return this.forms.revise(ctx, sid); }

  /* ---------- F-2: the form builder (forms.definition.manage for the whole company, checked in the service) ---------- */

  @Get('definitions') @RequirePermission('forms.definition.manage')
  definitions(@Ctx() ctx: RequestContext) { return this.builder.list(ctx); }

  @Post('definitions') @RequirePermission('forms.definition.manage') @HttpCode(201)
  createDefinition(@Ctx() ctx: RequestContext, @Body(new ZodPipe(createDefinitionBody)) b: CreateDefinitionBody) { return this.builder.create(ctx, b); }

  @Get('definitions/:key') @RequirePermission('forms.definition.manage')
  definition(@Ctx() ctx: RequestContext, @Param('key', formKey) key: string) { return this.builder.get(ctx, key); }

  @Put('definitions/:key/draft') @RequirePermission('forms.definition.manage')
  saveDraft(@Ctx() ctx: RequestContext, @Param('key', formKey) key: string, @Body(new ZodPipe(saveDraftBody)) b: SaveDraftBody) { return this.builder.saveDraft(ctx, key, b); }

  @Delete('definitions/:key/draft') @RequirePermission('forms.definition.manage')
  discardDraft(@Ctx() ctx: RequestContext, @Param('key', formKey) key: string, @Query(new ZodPipe(z.strictObject({ expectedVersion: z.coerce.number().int().min(1) }))) q: { expectedVersion: number }) { return this.builder.discardDraft(ctx, key, q.expectedVersion); }

  @Post('definitions/:key/publish') @RequirePermission('forms.definition.manage') @HttpCode(200)
  publish(@Ctx() ctx: RequestContext, @Param('key', formKey) key: string, @Body(new ZodPipe(definitionVersionBody)) b: { expectedVersion: number }) { return this.builder.publish(ctx, key, b.expectedVersion); }

  @Put('definitions/:key/status') @RequirePermission('forms.definition.manage')
  status(@Ctx() ctx: RequestContext, @Param('key', formKey) key: string, @Body(new ZodPipe(definitionStatusBody)) b: { status: 'active' | 'archived'; expectedVersion: number }) { return this.builder.setStatus(ctx, key, b.status, b.expectedVersion); }

  /* ---------- F-2: action items (owners need no forms permission: the service checks ownership and scope) ---------- */

  @Get('actions') @Authenticated()
  listActions(@Ctx() ctx: RequestContext, @Query(new ZodPipe(actionQuery)) q: ActionQuery) {
    if (!ctx.tenantId) throw new ProblemException(403, 'company-required', 'Choose a company first');
    return this.actions.list(ctx, q);
  }

  @Put('actions/:id') @Authenticated()
  updateAction(@Ctx() ctx: RequestContext, @Param('id', id) aid: string, @Body(new ZodPipe(updateActionBody)) b: UpdateActionBody) {
    if (!ctx.tenantId) throw new ProblemException(403, 'company-required', 'Choose a company first');
    return this.actions.update(ctx, aid, b);
  }

  /* ---------- F-3: files and the signed copy ---------- */

  @Put('submissions/:id/archive') @Authenticated()
  async archive(@Ctx() ctx: RequestContext, @Param('id', id) sid: string, @Body(new ZodPipe(archiveBody)) b: ArchiveBody) {
    if (!ctx.tenantId) throw new ProblemException(403, 'company-required', 'Choose a company first');
    await this.forms.archive(ctx, sid, b);
    return { ok: true };
  }

  /* always a download, never shown in place (SECURITY_ARCHITECTURE 7-5): images still display in an <img> */
  @Get('submissions/:id/files/:fileId') @Authenticated()
  async file(@Ctx() ctx: RequestContext, @Param('id', id) sid: string, @Param('fileId', id) fileId: string, @Res() reply: { header: (k: string, v: string) => unknown; send: (b: unknown) => unknown }) {
    if (!ctx.tenantId) throw new ProblemException(403, 'company-required', 'Choose a company first');
    const f = await this.forms.file(ctx, sid, fileId);
    const ascii = f.name.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_');
    reply.header('content-type', f.mime);
    reply.header('content-disposition', `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(f.name)}`);
    reply.header('content-length', String(f.bytes.length));
    reply.header('cache-control', 'private, no-store');
    reply.header('content-security-policy', "default-src 'none'; sandbox");
    return reply.send(Buffer.from(f.bytes));
  }
}
