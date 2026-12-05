import { Body, Controller, Get, Inject, Param, Post, Put, Res } from '@nestjs/common';
import { z } from 'zod';
import type { RequestContext } from '@pax/shared';
import { Authenticated } from '../../../kernel/access';
import { Ctx } from '../../../kernel/request-context';
import { ZodPipe } from '../../../kernel/validation';
import { QueryService } from '../application/query.service';

/* Technical queries (RFI / TQ), E-2b (ADR-089): the service checks the project's engineering permissions */
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const uuid = z.string().uuid();
const id = new ZodPipe(uuid);
const impact = z.enum(['none', 'tbd', 'yes']);
const queryBody = {
  direction: z.enum(['outgoing', 'incoming', 'internal']), party: z.string().trim().max(200).nullable().optional(), packageId: uuid.nullable().optional(), senderKind: z.enum(['vendor', 'subcontractor']).nullable().optional(),
  theirRef: z.string().trim().max(80).nullable().optional(), via: z.enum(['letter', 'email', 'client-system', 'hand', 'pax']).nullable().optional(),
  subject: z.string().trim().min(1).max(300), question: z.string().trim().min(1).max(4000), proposal: z.string().trim().max(4000).nullable().optional(), discipline: z.string().trim().regex(/^[A-Z]{2,10}$/),
  priority: z.enum(['normal', 'urgent']).optional(), location: z.string().trim().max(200).nullable().optional(), refs: z.array(z.strictObject({ documentId: uuid, revisionId: uuid.nullable().optional() })).max(30).optional(),
  requiredBy: date.nullable().optional(), costImpact: impact.optional(), costNote: z.string().trim().max(200).nullable().optional(), scheduleImpact: impact.optional(), scheduleDays: z.number().int().min(1).max(3650).nullable().optional(),
  responsibleUserId: uuid.nullable().optional(), fileIds: z.array(uuid).max(30).optional(),
};
const create = z.strictObject(queryBody);
const update = z.strictObject({ ...queryBody, expectedVersion: z.number().int().min(1) });
const step = z.strictObject({ step: z.enum(['send', 'answer', 'close', 'reopen', 'void']), answer: z.string().trim().max(4000).nullable().optional(), answerRef: z.string().trim().max(120).nullable().optional(), answeredOn: date.nullable().optional(),
  revisionNeeded: z.boolean().optional(), costImpact: impact.optional(), scheduleImpact: impact.optional(), scheduleDays: z.number().int().min(1).max(3650).nullable().optional(), note: z.string().trim().max(500).nullable().optional(),
  fileIds: z.array(uuid).max(30).optional(), proposeChange: z.boolean().optional(), expectedVersion: z.number().int().min(1) });
const reviewerAnswer = z.strictObject({ answer: z.string().trim().min(1).max(4000), revisionNeeded: z.boolean().optional(), expectedVersion: z.number().int().min(1) });
type Reply = { header: (k: string, v: string) => unknown; send: (b: unknown) => unknown };
const sendFile = (reply: Reply, f: { name: string; mime: string; bytes: Uint8Array }) => {
  reply.header('content-type', f.mime);
  reply.header('content-disposition', `attachment; filename="${f.name.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_')}"; filename*=UTF-8''${encodeURIComponent(f.name)}`);
  reply.header('cache-control', 'private, max-age=300');
  reply.header('content-security-policy', "default-src 'none'; sandbox");
  return reply.send(Buffer.from(f.bytes));
};

@Controller('v1/engineering')
export class QueryController {
  constructor(@Inject(QueryService) private readonly queries: QueryService) {}

  @Get('projects/:id/queries') @Authenticated() list(@Ctx() ctx: RequestContext, @Param('id', id) p: string) { return this.queries.list(ctx, p); }
  @Post('projects/:id/queries') @Authenticated() create(@Ctx() ctx: RequestContext, @Param('id', id) p: string, @Body(new ZodPipe(create)) b: z.infer<typeof create>) { return this.queries.create(ctx, p, b); }
  @Get('queries/:id') @Authenticated() get(@Ctx() ctx: RequestContext, @Param('id', id) x: string) { return this.queries.get(ctx, x); }
  @Put('queries/:id') @Authenticated() async update(@Ctx() ctx: RequestContext, @Param('id', id) x: string, @Body(new ZodPipe(update)) b: z.infer<typeof update>) { await this.queries.update(ctx, x, b); return { ok: true }; }
  @Post('queries/:id/step') @Authenticated() step(@Ctx() ctx: RequestContext, @Param('id', id) x: string, @Body(new ZodPipe(step)) b: z.infer<typeof step>) { return this.queries.step(ctx, x, b); }
  @Post('queries/:id/propose-change') @Authenticated() async propose(@Ctx() ctx: RequestContext, @Param('id', id) x: string) { await this.queries.proposeChange(ctx, x); return { ok: true }; }
  @Get('queries/:id/files/:fid') @Authenticated() async file(@Ctx() ctx: RequestContext, @Param('id', id) x: string, @Param('fid', id) fid: string, @Res() reply: Reply) { return sendFile(reply, await this.queries.file(ctx, x, fid, false)); }
  @Get('queries/:id/answer-files/:fid') @Authenticated() async answerFile(@Ctx() ctx: RequestContext, @Param('id', id) x: string, @Param('fid', id) fid: string, @Res() reply: Reply) { return sendFile(reply, await this.queries.file(ctx, x, fid, true)); }
  @Get('documents/:id/queries') @Authenticated() forDocument(@Ctx() ctx: RequestContext, @Param('id', id) x: string) { return this.queries.forDocument(ctx, x); }
  /* the client's reviewer in PAX */
  @Get('review/queries') @Authenticated() forReviewer(@Ctx() ctx: RequestContext) { return this.queries.forReviewer(ctx); }
  @Post('review/queries/:id/answer') @Authenticated() async reviewerAnswer(@Ctx() ctx: RequestContext, @Param('id', id) x: string, @Body(new ZodPipe(reviewerAnswer)) b: z.infer<typeof reviewerAnswer>) { await this.queries.reviewerAnswer(ctx, x, b); return { ok: true }; }
}
