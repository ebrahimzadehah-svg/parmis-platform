import { Body, Controller, Get, Inject, Param, Post, Put, Res } from '@nestjs/common';
import { z } from 'zod';
import type { RequestContext } from '@pax/shared';
import { Authenticated } from '../../../kernel/access';
import { Ctx } from '../../../kernel/request-context';
import { ZodPipe } from '../../../kernel/validation';
import { VendorService } from '../application/vendor.service';

/* Vendor documents and incoming transmittals, E-2a (ADR-089): the service checks the project's engineering permissions */
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const uuid = z.string().uuid();
const id = new ZodPipe(uuid);
const pkgBody = { number: z.string().trim().min(1).max(60), supplier: z.string().trim().min(1).max(200), title: z.string().trim().min(1).max(300), discipline: z.string().trim().regex(/^[A-Z]{2,10}$/),
  critical: z.boolean().optional(), orderedOn: date.nullable().optional(), resubmitDays: z.number().int().min(1).max(120).nullable().optional() };
const createPkg = z.strictObject(pkgBody);
const updatePkg = z.strictObject({ ...pkgBody, state: z.enum(['open', 'closed']).optional(), expectedVersion: z.number().int().min(1) });
const incomingLine = z.strictObject({ documentId: uuid.nullable().optional(), number: z.string().trim().max(80).nullable().optional(), title: z.string().trim().max(300).nullable().optional(), discipline: z.string().trim().max(10).nullable().optional(),
  docType: z.string().trim().max(30).nullable().optional(), code: z.string().trim().min(1).max(3), purpose: z.enum(['IFI', 'IFR', 'IFA', 'IFC', 'ABD']), fileIds: z.array(uuid).max(30) });
const incoming = z.strictObject({ senderKind: z.enum(['vendor', 'subcontractor', 'client', 'consultant']), packageId: uuid.nullable().optional(), sender: z.string().trim().min(1).max(200), theirNumber: z.string().trim().max(80).nullable().optional(),
  receivedOn: date, note: z.string().trim().max(1000).nullable().optional(), lines: z.array(incomingLine).min(1).max(200) });
const intake = z.strictObject({ decision: z.enum(['accept', 'refuse']), reason: z.string().trim().max(500).nullable().optional() });
const review = z.strictObject({ code: z.string().regex(/^[A-Z0-9]{1,4}$/), comments: z.array(z.string().trim().max(2000)).max(50).optional(), expectedVersion: z.number().int().min(1) });
const giveBack = z.strictObject({ revisionIds: z.array(uuid).min(1).max(200), sentOn: date, via: z.enum(['letter', 'email', 'client-system', 'hand']), note: z.string().trim().max(1000).nullable().optional() });

@Controller('v1/engineering')
export class VendorController {
  constructor(@Inject(VendorService) private readonly vendors: VendorService) {}

  @Get('projects/:id/packages') @Authenticated() packages(@Ctx() ctx: RequestContext, @Param('id', id) p: string) { return this.vendors.packages(ctx, p); }
  @Post('projects/:id/packages') @Authenticated() createPackage(@Ctx() ctx: RequestContext, @Param('id', id) p: string, @Body(new ZodPipe(createPkg)) b: z.infer<typeof createPkg>) { return this.vendors.createPackage(ctx, p, b); }
  @Get('packages/:id') @Authenticated() package(@Ctx() ctx: RequestContext, @Param('id', id) x: string) { return this.vendors.package(ctx, x); }
  @Put('packages/:id') @Authenticated() async updatePackage(@Ctx() ctx: RequestContext, @Param('id', id) x: string, @Body(new ZodPipe(updatePkg)) b: z.infer<typeof updatePkg>) { await this.vendors.updatePackage(ctx, x, b); return { ok: true }; }
  @Post('packages/:id/return') @Authenticated() giveBack(@Ctx() ctx: RequestContext, @Param('id', id) x: string, @Body(new ZodPipe(giveBack)) b: z.infer<typeof giveBack>) { return this.vendors.returnToVendor(ctx, x, b); }
  @Get('projects/:id/incoming') @Authenticated() incomingList(@Ctx() ctx: RequestContext, @Param('id', id) p: string) { return this.vendors.incomingList(ctx, p); }
  @Post('projects/:id/incoming') @Authenticated() register(@Ctx() ctx: RequestContext, @Param('id', id) p: string, @Body(new ZodPipe(incoming)) b: z.infer<typeof incoming>) { return this.vendors.registerIncoming(ctx, p, b); }
  @Get('incoming/:id') @Authenticated() incoming(@Ctx() ctx: RequestContext, @Param('id', id) x: string) { return this.vendors.incoming(ctx, x); }
  @Post('incoming/lines/:id/intake') @Authenticated() intake(@Ctx() ctx: RequestContext, @Param('id', id) x: string, @Body(new ZodPipe(intake)) b: z.infer<typeof intake>) { return this.vendors.intake(ctx, x, b); }
  @Get('incoming/lines/:id/files/:fid') @Authenticated()
  async file(@Ctx() ctx: RequestContext, @Param('id', id) x: string, @Param('fid', id) fid: string, @Res() reply: { header: (k: string, v: string) => unknown; send: (b: unknown) => unknown }) {
    const f = await this.vendors.lineFile(ctx, x, fid);
    reply.header('content-type', f.mime);
    reply.header('content-disposition', `attachment; filename="${f.name.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_')}"; filename*=UTF-8''${encodeURIComponent(f.name)}`);
    reply.header('cache-control', 'private, max-age=300');
    reply.header('content-security-policy', "default-src 'none'; sandbox");
    return reply.send(Buffer.from(f.bytes));
  }
  @Post('revisions/:id/vendor-review') @Authenticated() async review(@Ctx() ctx: RequestContext, @Param('id', id) x: string, @Body(new ZodPipe(review)) b: z.infer<typeof review>) { await this.vendors.review(ctx, x, b); return { ok: true }; }
}
