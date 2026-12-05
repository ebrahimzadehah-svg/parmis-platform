import { Body, Controller, Get, Inject, Param, Post, Res } from '@nestjs/common';
import { z } from 'zod';
import type { RequestContext } from '@pax/shared';
import { Authenticated } from '../../../kernel/access';
import { Ctx } from '../../../kernel/request-context';
import { ZodPipe } from '../../../kernel/validation';
import { HandoverService } from '../application/handover.service';

/* The handover of a project's documents, E-2d (ADR-089): the service checks the project's engineering permissions */
const uuid = z.string().uuid();
const id = new ZodPipe(uuid);
const compile = z.strictObject({ title: z.string().trim().min(1).max(300), note: z.string().trim().max(1000).nullable().optional(),
  scope: z.strictObject({ sections: z.array(z.string().trim().max(40)).max(100).optional(), disciplines: z.array(z.string().trim().max(10)).max(50).optional(), packageId: uuid.nullable().optional() }).optional() });
const step = z.strictObject({ step: z.enum(['issue', 'void']), recipient: z.string().trim().max(200).nullable().optional(), issuedOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(), reason: z.string().trim().max(500).nullable().optional(), expectedVersion: z.number().int().min(1) });
type Reply = { header: (k: string, v: string) => unknown; send: (b: unknown) => unknown };

@Controller('v1/engineering')
export class HandoverController {
  constructor(@Inject(HandoverService) private readonly handover: HandoverService) {}

  @Get('projects/:id/handover') @Authenticated() readiness(@Ctx() ctx: RequestContext, @Param('id', id) p: string) { return this.handover.readiness(ctx, p); }
  @Post('projects/:id/handover/books') @Authenticated() compile(@Ctx() ctx: RequestContext, @Param('id', id) p: string, @Body(new ZodPipe(compile)) b: z.infer<typeof compile>) { return this.handover.compile(ctx, p, b); }
  @Get('handover/books/:id') @Authenticated() book(@Ctx() ctx: RequestContext, @Param('id', id) x: string) { return this.handover.book(ctx, x); }
  @Post('handover/books/:id/step') @Authenticated() async step(@Ctx() ctx: RequestContext, @Param('id', id) x: string, @Body(new ZodPipe(step)) b: z.infer<typeof step>) { await this.handover.step(ctx, x, b); return { ok: true }; }
  @Get('handover/books/:id/zip') @Authenticated()
  async zip(@Ctx() ctx: RequestContext, @Param('id', id) x: string, @Res() reply: Reply) {
    const z = await this.handover.zip(ctx, x);
    reply.header('content-type', 'application/zip');
    reply.header('content-disposition', `attachment; filename="${z.name.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_')}"; filename*=UTF-8''${encodeURIComponent(z.name)}`);
    reply.header('cache-control', 'private, no-store');
    reply.header('content-security-policy', "default-src 'none'; sandbox");
    return reply.send(z.bytes);
  }
}
