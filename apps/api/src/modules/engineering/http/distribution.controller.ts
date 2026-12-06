import { Body, Controller, Delete, Get, HttpCode, Inject, Param, Post, Put, Res } from '@nestjs/common';
import { z } from 'zod';
import type { RequestContext } from '@pax/shared';
import { Authenticated } from '../../../kernel/access';
import { Ctx } from '../../../kernel/request-context';
import { ZodPipe } from '../../../kernel/validation';
import { DistributionService } from '../application/distribution.service';

/* The distribution of issued documents, E-2f (ADR-089): the service checks the project's engineering permissions, and a
   colleague's own copies need none */
const uuid = z.string().uuid();
const id = new ZodPipe(uuid);
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const rule = z.strictObject({ discipline: z.string().trim().max(10).nullable().optional(), docType: z.string().trim().max(30).nullable().optional(), purposes: z.array(z.enum(['IFI', 'IFR', 'IFA', 'IFC', 'ABD'])).max(5),
  recipientUserId: uuid.nullable().optional(), recipientName: z.string().trim().max(200).nullable().optional(), role: z.enum(['action', 'information']), medium: z.enum(['electronic', 'paper', 'both']), copies: z.number().int().min(0).max(999).nullable().optional() });
const ack = z.strictObject({ ackOn: date.nullable().optional(), ref: z.string().trim().max(120).nullable().optional(), expectedVersion: z.number().int().min(1) });
type Reply = { header: (k: string, v: string) => unknown; send: (b: unknown) => unknown };

@Controller('v1/engineering')
export class DistributionController {
  constructor(@Inject(DistributionService) private readonly dist: DistributionService) {}

  @Get('projects/:id/distribution') @Authenticated() rules(@Ctx() ctx: RequestContext, @Param('id', id) p: string) { return this.dist.rules(ctx, p); }
  @Post('projects/:id/distribution') @Authenticated() add(@Ctx() ctx: RequestContext, @Param('id', id) p: string, @Body(new ZodPipe(rule)) b: z.infer<typeof rule>) { return this.dist.saveRule(ctx, p, b); }
  @Put('projects/:id/distribution/:rid') @Authenticated() change(@Ctx() ctx: RequestContext, @Param('id', id) p: string, @Param('rid', id) r: string, @Body(new ZodPipe(rule)) b: z.infer<typeof rule>) { return this.dist.saveRule(ctx, p, { ...b, id: r }); }
  @Delete('distribution/:id') @Authenticated() @HttpCode(204) async remove(@Ctx() ctx: RequestContext, @Param('id', id) r: string) { await this.dist.removeRule(ctx, r); }
  @Get('transmittals/:id/copies') @Authenticated() ofTransmittal(@Ctx() ctx: RequestContext, @Param('id', id) t: string) { return this.dist.ofTransmittal(ctx, t); }
  @Get('copies/mine') @Authenticated() mine(@Ctx() ctx: RequestContext) { return this.dist.mine(ctx); }
  @Post('copies/:id/ack') @Authenticated() @HttpCode(204) async ack(@Ctx() ctx: RequestContext, @Param('id', id) c: string, @Body(new ZodPipe(ack)) b: z.infer<typeof ack>) { await this.dist.ack(ctx, c, b); }
  @Get('copies/:id/files/:fid') @Authenticated()
  async file(@Ctx() ctx: RequestContext, @Param('id', id) c: string, @Param('fid', id) fid: string, @Res() reply: Reply) {
    const f = await this.dist.myFile(ctx, c, fid);
    reply.header('content-type', f.mime);
    reply.header('content-disposition', `attachment; filename="${f.name.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_')}"; filename*=UTF-8''${encodeURIComponent(f.name)}`);
    reply.header('cache-control', 'private, max-age=300');
    reply.header('content-security-policy', "default-src 'none'; sandbox");
    return reply.send(Buffer.from(f.bytes));
  }
}
