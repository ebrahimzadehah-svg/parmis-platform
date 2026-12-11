import { Body, Controller, Get, HttpCode, Inject, Param, Post, Put, Query, Res } from '@nestjs/common';
import { z } from 'zod';
import type { RequestContext } from '@pax/shared';
import { Authenticated } from '../../../kernel/access';
import { Ctx } from '../../../kernel/request-context';
import { ZodPipe } from '../../../kernel/validation';
import { TagService } from '../application/tag.service';

/* The tag register and the structured handover, E-2k (ADR-089): the service checks the project's engineering permissions */
const uuid = z.string().uuid();
const id = new ZodPipe(uuid);
const tag = z.strictObject({ number: z.string().max(80), description: z.string().max(300), tagClass: z.string().max(80).nullable().optional(), discipline: z.string().max(10).nullable().optional(), classCode: z.string().max(120).nullable().optional() });
const version = { expectedVersion: z.number().int().min(1) };
type Reply = { header: (k: string, v: string) => unknown; send: (b: unknown) => unknown };

@Controller('v1/engineering')
export class TagController {
  constructor(@Inject(TagService) private readonly tags: TagService) {}

  @Get('projects/:id/tags') @Authenticated() list(@Ctx() ctx: RequestContext, @Param('id', id) p: string) { return this.tags.list(ctx, p); }
  @Post('projects/:id/tags') @Authenticated() @HttpCode(201) create(@Ctx() ctx: RequestContext, @Param('id', id) p: string, @Body(new ZodPipe(tag)) b: z.infer<typeof tag>) { return this.tags.create(ctx, p, b); }
  @Put('tags/:id') @Authenticated() @HttpCode(204) async update(@Ctx() ctx: RequestContext, @Param('id', id) t: string, @Body(new ZodPipe(tag.extend(version))) b: z.infer<typeof tag> & { expectedVersion: number }) { await this.tags.update(ctx, t, b); }
  @Post('tags/:id/void') @Authenticated() @HttpCode(204) async void(@Ctx() ctx: RequestContext, @Param('id', id) t: string, @Body(new ZodPipe(z.strictObject({ reason: z.string().max(300), ...version }))) b: { reason: string; expectedVersion: number }) { await this.tags.void(ctx, t, b); }
  /* E-2n: the register from and to Excel (read and written in the browser) */
  @Post('projects/:id/tags/import') @Authenticated() importTags(@Ctx() ctx: RequestContext, @Param('id', id) p: string, @Body(new ZodPipe(z.strictObject({ dryRun: z.boolean(), tags: z.array(z.strictObject({ row: z.number().int().min(1), number: z.string().max(80), description: z.string().max(300), tagClass: z.string().max(80).nullable().optional(), classCode: z.string().max(120).nullable().optional(), discipline: z.string().max(10).nullable().optional(), documents: z.array(z.string().max(80)).max(200).optional() })).max(5000) }))) b: { dryRun: boolean; tags: { row: number; number: string; description: string; tagClass?: string | null; classCode?: string | null; discipline?: string | null; documents?: string[] }[] }) { return this.tags.importTags(ctx, p, b); }
  @Get('projects/:id/tags/rows') @Authenticated() exportRows(@Ctx() ctx: RequestContext, @Param('id', id) p: string) { return this.tags.exportRows(ctx, p); }
  /* E-2o: the values of a tag's properties */
  @Get('tags/:id/values') @Authenticated() values(@Ctx() ctx: RequestContext, @Param('id', id) t: string) { return this.tags.values(ctx, t); }
  @Put('tags/:id/values') @Authenticated() saveValues(@Ctx() ctx: RequestContext, @Param('id', id) t: string, @Body(new ZodPipe(z.strictObject({ values: z.array(z.strictObject({ property: z.string().max(160), value: z.string().max(400), unit: z.string().max(80).nullable().optional() })).max(500) }))) b: { values: { property: string; value: string; unit?: string | null }[] }) { return this.tags.saveValues(ctx, t, b.values); }
  @Get('documents/:id/tags') @Authenticated() ofDocument(@Ctx() ctx: RequestContext, @Param('id', id) d: string) { return this.tags.ofDocument(ctx, d); }
  @Put('documents/:id/tags') @Authenticated() @HttpCode(204) async setDocumentTags(@Ctx() ctx: RequestContext, @Param('id', id) d: string, @Body(new ZodPipe(z.strictObject({ tagIds: z.array(uuid).max(500) }))) b: { tagIds: string[] }) { await this.tags.setDocumentTags(ctx, d, b.tagIds); }
  /* E-2l: the reference library of the PAX library (CFIHOS RDL) */
  @Get('projects/:id/reference') @Authenticated() reference(@Ctx() ctx: RequestContext, @Param('id', id) p: string) { return this.tags.reference(ctx, p); }
  @Get('projects/:id/reference/:tbl') @Authenticated() referenceFind(@Ctx() ctx: RequestContext, @Param('id', id) p: string, @Param('tbl', new ZodPipe(z.enum(['tag-class', 'document-type', 'dexpi-class', 'unit']))) tbl: 'tag-class' | 'document-type' | 'dexpi-class' | 'unit', @Query('q', new ZodPipe(z.string().max(100).default(''))) q: string) { return this.tags.referenceFind(ctx, p, tbl, q); }
  @Get('tags/:id/class') @Authenticated() tagClass(@Ctx() ctx: RequestContext, @Param('id', id) t: string) { return this.tags.tagClass(ctx, t); }
  @Get('projects/:id/handover-data') @Authenticated() data(@Ctx() ctx: RequestContext, @Param('id', id) p: string) { return this.tags.data(ctx, p); }
  @Put('projects/:id/handover-data/classes') @Authenticated() @HttpCode(204) async classes(@Ctx() ctx: RequestContext, @Param('id', id) p: string, @Body(new ZodPipe(z.strictObject({ classes: z.record(z.string().max(30), z.string().max(60)) }))) b: { classes: Record<string, string> }) { await this.tags.saveClasses(ctx, p, b.classes); }
  @Get('projects/:id/handover-data/zip') @Authenticated()
  async zip(@Ctx() ctx: RequestContext, @Param('id', id) p: string, @Res() reply: Reply) {
    const z = await this.tags.export(ctx, p);
    reply.header('content-type', 'application/zip');
    reply.header('content-disposition', `attachment; filename="${z.name.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_')}"; filename*=UTF-8''${encodeURIComponent(z.name)}`);
    reply.header('cache-control', 'private, no-store');
    reply.header('content-security-policy', "default-src 'none'; sandbox");
    return reply.send(z.bytes);
  }
}
