import { Body, Controller, Get, HttpCode, Inject, Param, Post, Put, Query, Res } from '@nestjs/common';
import { z } from 'zod';
import type { RequestContext } from '@pax/shared';
import { Authenticated } from '../../../kernel/access';
import { Ctx } from '../../../kernel/request-context';
import { ZodPipe } from '../../../kernel/validation';
import { EngineeringService } from '../application/engineering.service';

/* Engineering and document control (ADR-089): the service checks the project's engineering permissions */
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const uuid = z.string().uuid();
const purpose = z.enum(['IFI', 'IFR', 'IFA', 'IFC', 'ABD']);
const code = z.string().regex(/^[A-Z0-9]{1,4}$/);
const version = { expectedVersion: z.number().int().min(1) };
const docBody = {
  number: z.string().trim().min(1).max(80), clientNumber: z.string().trim().max(80).nullable().optional(), activityId: uuid.nullable().optional(), title: z.string().trim().min(1).max(300), discipline: z.string().trim().regex(/^[A-Z]{2,10}$/),
  docType: z.string().trim().max(30), originator: z.enum(['own', 'client', 'vendor', 'subcontractor']), weight: z.number().positive().max(100000).nullable().optional(),
  plannedOn: date.nullable().optional(), clientApproval: z.boolean().nullable().optional(),
  /* E-2a */
  packageId: uuid.nullable().optional(), vendorNumber: z.string().trim().max(80).nullable().optional(),
  /* E-2d */
  handoverSection: z.string().trim().max(40).nullable().optional(), handoverRequired: z.boolean().nullable().optional(),
};
const createDoc = z.strictObject(docBody);
const importBody = z.strictObject({ dryRun: z.boolean(), docs: z.array(z.strictObject({ ...docBody, row: z.number().int().min(2).max(100000), activityCode: z.string().trim().max(40).nullable().optional() })).max(5000) });
const updateDoc = z.strictObject({ ...docBody, ...version });
const reason = z.strictObject({ reason: z.string().trim().min(3).max(500) });
const l3 = z.strictObject({ fa: z.string().trim().max(80), en: z.string().trim().max(80), fr: z.string().trim().max(80) });
const codeDef = z.strictObject({ code: z.string().regex(/^[A-Z0-9]{1,4}$/), label: l3, kind: z.enum(['approved', 'approved-with-comments', 'revise-resubmit', 'rejected', 'noted', 'not-required']), proceed: z.boolean(), resubmit: z.boolean(), approval: z.boolean() });
const credit = z.strictObject({ STARTED: z.number(), IDC: z.number(), IFR: z.number(), IFA: z.number(), APPROVED: z.number(), IFC: z.number(), ABD: z.number(), IFI: z.number().optional() });
const settings = z.strictObject({ revFormat: z.enum(['alpha-then-numeric', 'n', 'n2', 'a']), codes: z.array(codeDef).min(1).max(12), credits: z.strictObject({ default: credit, byType: z.record(z.string().max(30), credit).optional(), typeHours: z.record(z.string().max(30), z.number().min(0).max(100000)).optional(), approvalOnIfr: z.boolean().optional() }),
  clientApproval: z.boolean(), answerDays: z.number().int().min(1).max(120), resubmitDays: z.number().int().min(1).max(120).nullable(), workingDays: z.boolean(), externalReview: z.boolean(), asBuiltRequired: z.boolean().optional(),
  deemed: z.strictObject({ code: z.string().trim().min(1).max(4), clause: z.string().trim().max(200) }).nullable().optional() });
const createRev = z.strictObject({ code: z.string().trim().max(3).nullable().optional(), description: z.string().trim().max(1000).nullable().optional(), fileIds: z.array(uuid).max(30).optional() });
const updateRev = z.strictObject({ description: z.string().trim().max(1000).nullable().optional(), fileIds: z.array(uuid).max(30), ...version });
const versionBody = z.strictObject(version);
/* E-2i: the comment's place on the sheet (checked against the revision's files by the domain's markIssues) */
const mark = z.strictObject({ fileId: uuid, page: z.number().int().min(1).max(9999), x: z.number().min(0).max(1), y: z.number().min(0).max(1), w: z.number().min(0).max(1), h: z.number().min(0).max(1) });
const comment = z.strictObject({ source: z.enum(['client', 'consultant', 'internal']), text: z.string().trim().min(1).max(2000), responsibleUserId: uuid.nullable().optional(), dueOn: date.nullable().optional(), mark: mark.nullable().optional() });
const commentStep = z.strictObject({ step: z.enum(['answer', 'close', 'reopen']), response: z.string().trim().max(2000).nullable().optional(), responseKind: z.enum(['accepted', 'not-accepted']).nullable().optional(), note: z.string().trim().max(500).nullable().optional(), ...version });
const line = z.strictObject({ revisionId: uuid, sheets: z.number().int().min(1).max(10000).nullable().optional(), copies: z.number().int().min(1).max(1000).nullable().optional() });
const trBody = { recipient: z.string().trim().min(1).max(200), via: z.enum(['letter', 'email', 'client-system', 'hand', 'pax']), purpose, note: z.string().trim().max(1000).nullable().optional(), lines: z.array(line).max(200) };
const createTr = z.strictObject(trBody);
const updateTr = z.strictObject({ ...trBody, ...version });
const send = z.strictObject({ sentOn: date, dueOn: date.nullable().optional(), /* DEF-131 recheck */ late: z.strictObject({ reason: z.string().trim().max(300), fileIds: z.array(uuid).max(10) }).nullable().optional(), ...version });
const deemedAnswer = z.strictObject({ lineIds: z.array(uuid).min(1).max(200), ...version });
const answer = z.strictObject({ lines: z.array(z.strictObject({ lineId: uuid, code, answeredOn: date, ref: z.string().trim().max(120).nullable().optional(), /* DEF-130 */ correction: z.string().trim().max(300).nullable().optional() })).min(1).max(200), comments: z.array(z.strictObject({ lineId: uuid, text: z.string().trim().max(2000) })).max(500).optional(), ...version });
/* E-2j: the reviewer's boxes on the sheet, each with its comment */
const reviewAnswer = z.strictObject({ lines: z.array(z.strictObject({ lineId: uuid, code, comment: z.string().trim().max(2000).nullable().optional(), marks: z.array(z.strictObject({ text: z.string().trim().min(1).max(2000), mark })).max(100).optional() })).min(1).max(200), ...version });
const id = new ZodPipe(uuid);
type Reply = { header: (k: string, v: string) => unknown; send: (b: unknown) => unknown };

@Controller('v1/engineering')
export class EngineeringController {
  constructor(@Inject(EngineeringService) private readonly eng: EngineeringService) {}

  @Get('projects/:id/overview') @Authenticated()
  overview(@Ctx() ctx: RequestContext, @Param('id', id) p: string) { return this.eng.overview(ctx, p); }
  @Get('projects/:id/documents') @Authenticated()
  register(@Ctx() ctx: RequestContext, @Param('id', id) p: string) { return this.eng.register(ctx, p); }
  @Post('projects/:id/documents') @Authenticated() @HttpCode(201)
  createDocument(@Ctx() ctx: RequestContext, @Param('id', id) p: string, @Body(new ZodPipe(createDoc)) b: z.infer<typeof createDoc>) { return this.eng.createDocument(ctx, p, b); }
  /* the register from an Excel sheet: a preview (dryRun), then the import */
  @Post('projects/:id/documents/import') @Authenticated() @HttpCode(200)
  importDocuments(@Ctx() ctx: RequestContext, @Param('id', id) p: string, @Body(new ZodPipe(importBody)) b: z.infer<typeof importBody>) { return this.eng.importDocuments(ctx, p, b); }
  @Get('projects/:id/settings') @Authenticated()
  getSettings(@Ctx() ctx: RequestContext, @Param('id', id) p: string) { return this.eng.getSettings(ctx, p); }
  @Put('projects/:id/settings') @Authenticated() @HttpCode(204)
  async saveSettings(@Ctx() ctx: RequestContext, @Param('id', id) p: string, @Body(new ZodPipe(settings)) b: z.infer<typeof settings>) { await this.eng.saveSettings(ctx, p, b); }
  @Get('projects/:id/comments') @Authenticated()
  comments(@Ctx() ctx: RequestContext, @Param('id', id) p: string) { return this.eng.comments(ctx, p); }
  @Get('projects/:id/transmittals') @Authenticated()
  transmittals(@Ctx() ctx: RequestContext, @Param('id', id) p: string) { return this.eng.transmittals(ctx, p); }
  @Post('projects/:id/transmittals') @Authenticated() @HttpCode(201)
  createTransmittal(@Ctx() ctx: RequestContext, @Param('id', id) p: string, @Body(new ZodPipe(createTr)) b: z.infer<typeof createTr>) { return this.eng.createTransmittal(ctx, p, b); }
  /* the schedule's activities a document may drive (ADR-089) */
  @Get('projects/:id/activities') @Authenticated()
  activities(@Ctx() ctx: RequestContext, @Param('id', id) p: string) { return this.eng.activities(ctx, p); }
  /* the drawings usable for construction, for site and quality */
  @Get('projects/:id/construction') @Authenticated()
  construction(@Ctx() ctx: RequestContext, @Param('id', id) p: string) { return this.eng.constructionFor(ctx, p); }

  @Get('documents/:id') @Authenticated()
  document(@Ctx() ctx: RequestContext, @Param('id', id) d: string) { return this.eng.document(ctx, d); }
  @Put('documents/:id') @Authenticated() @HttpCode(204)
  async updateDocument(@Ctx() ctx: RequestContext, @Param('id', id) d: string, @Body(new ZodPipe(updateDoc)) b: z.infer<typeof updateDoc>) { await this.eng.updateDocument(ctx, d, b); }
  @Post('documents/:id/cancel') @Authenticated() @HttpCode(204)
  async cancelDocument(@Ctx() ctx: RequestContext, @Param('id', id) d: string, @Body(new ZodPipe(reason)) b: z.infer<typeof reason>) { await this.eng.cancelDocument(ctx, d, b.reason); }
  @Post('documents/:id/revisions') @Authenticated() @HttpCode(201)
  createRevision(@Ctx() ctx: RequestContext, @Param('id', id) d: string, @Body(new ZodPipe(createRev)) b: z.infer<typeof createRev>) { return this.eng.createRevision(ctx, d, b); }

  /* E-2c: two revisions side by side */
  @Get('documents/:id/compare') @Authenticated()
  compare(@Ctx() ctx: RequestContext, @Param('id', id) d: string, @Query('a', id) ra: string, @Query('b', id) rb: string) { return this.eng.compare(ctx, d, ra, rb); }
  @Get('revisions/:id/files/:fid') @Authenticated()
  async file(@Ctx() ctx: RequestContext, @Param('id', id) r: string, @Param('fid', id) fid: string, @Res() reply: Reply) {
    const f = await this.eng.revisionFile(ctx, r, fid);
    reply.header('content-type', f.mime);
    reply.header('content-disposition', `attachment; filename="${f.name.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_')}"; filename*=UTF-8''${encodeURIComponent(f.name)}`);
    reply.header('cache-control', 'private, max-age=300');
    reply.header('content-security-policy', "default-src 'none'; sandbox");
    return reply.send(Buffer.from(f.bytes));
  }
  @Put('revisions/:id') @Authenticated() @HttpCode(204)
  async updateRevision(@Ctx() ctx: RequestContext, @Param('id', id) r: string, @Body(new ZodPipe(updateRev)) b: z.infer<typeof updateRev>) { await this.eng.updateRevision(ctx, r, b); }
  @Post('revisions/:id/submit') @Authenticated() @HttpCode(200)
  submit(@Ctx() ctx: RequestContext, @Param('id', id) r: string, @Body(new ZodPipe(versionBody)) b: z.infer<typeof versionBody>) { return this.eng.submit(ctx, r, b.expectedVersion); }
  @Post('revisions/:id/cancel') @Authenticated() @HttpCode(204)
  async cancelRevision(@Ctx() ctx: RequestContext, @Param('id', id) r: string, @Body(new ZodPipe(reason)) b: z.infer<typeof reason>) { await this.eng.cancelRevision(ctx, r, b.reason); }
  @Post('revisions/:id/comments') @Authenticated() @HttpCode(201)
  addComment(@Ctx() ctx: RequestContext, @Param('id', id) r: string, @Body(new ZodPipe(comment)) b: z.infer<typeof comment>) { return this.eng.addComment(ctx, r, b); }
  @Post('comments/:id/step') @Authenticated() @HttpCode(204)
  async commentStep(@Ctx() ctx: RequestContext, @Param('id', id) c: string, @Body(new ZodPipe(commentStep)) b: z.infer<typeof commentStep>) { await this.eng.commentStep(ctx, c, b); }

  @Get('transmittals/:id') @Authenticated()
  transmittal(@Ctx() ctx: RequestContext, @Param('id', id) t: string) { return this.eng.transmittal(ctx, t); }
  @Put('transmittals/:id') @Authenticated() @HttpCode(204)
  async updateTransmittal(@Ctx() ctx: RequestContext, @Param('id', id) t: string, @Body(new ZodPipe(updateTr)) b: z.infer<typeof updateTr>) { await this.eng.updateTransmittal(ctx, t, b); }
  @Post('transmittals/:id/send') @Authenticated() @HttpCode(200)
  send(@Ctx() ctx: RequestContext, @Param('id', id) t: string, @Body(new ZodPipe(send)) b: z.infer<typeof send>) { return this.eng.send(ctx, t, b); }
  @Post('transmittals/:id/answer') @Authenticated() @HttpCode(204)
  async answer(@Ctx() ctx: RequestContext, @Param('id', id) t: string, @Body(new ZodPipe(answer)) b: z.infer<typeof answer>) { await this.eng.answer(ctx, t, b); }
  /* E-2h: the check behind a printed revision's QR code */
  @Get('check/:id') @Authenticated() check(@Ctx() ctx: RequestContext, @Param('id', id) r: string) { return this.eng.check(ctx, r); }
  /* E-2e: approval deemed under the project's contract once the client's delay passed */
  @Post('transmittals/:id/deemed') @Authenticated() @HttpCode(204)
  async deemed(@Ctx() ctx: RequestContext, @Param('id', id) t: string, @Body(new ZodPipe(deemedAnswer)) b: z.infer<typeof deemedAnswer>) { await this.eng.deemedAnswer(ctx, t, b); }
  @Post('transmittals/:id/cancel') @Authenticated() @HttpCode(204)
  async cancelTransmittal(@Ctx() ctx: RequestContext, @Param('id', id) t: string, @Body(new ZodPipe(reason)) b: z.infer<typeof reason>) { await this.eng.cancelTransmittal(ctx, t, b.reason); }

  /* ---------- the client's or consultant's reviewer in PAX (the owner's option, 1405/09/15) ---------- */
  @Get('review') @Authenticated()
  myReviews(@Ctx() ctx: RequestContext) { return this.eng.myReviews(ctx); }
  @Get('review/transmittals/:id') @Authenticated()
  reviewTransmittal(@Ctx() ctx: RequestContext, @Param('id', id) t: string) { return this.eng.reviewTransmittal(ctx, t); }
  @Post('review/transmittals/:id/answer') @Authenticated() @HttpCode(204)
  async reviewAnswer(@Ctx() ctx: RequestContext, @Param('id', id) t: string, @Body(new ZodPipe(reviewAnswer)) b: z.infer<typeof reviewAnswer>) { await this.eng.reviewAnswer(ctx, t, b); }
  @Get('review/transmittals/:id/revisions/:rid/files/:fid') @Authenticated()
  async reviewFile(@Ctx() ctx: RequestContext, @Param('id', id) t: string, @Param('rid', id) r: string, @Param('fid', id) fid: string, @Res() reply: Reply) {
    const f = await this.eng.reviewFile(ctx, t, r, fid);
    reply.header('content-type', f.mime);
    reply.header('content-disposition', `attachment; filename="${f.name.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_')}"; filename*=UTF-8''${encodeURIComponent(f.name)}`);
    reply.header('cache-control', 'private, max-age=300');
    reply.header('content-security-policy', "default-src 'none'; sandbox");
    return reply.send(Buffer.from(f.bytes));
  }
}
