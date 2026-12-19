import { Body, Controller, Delete, Get, HttpCode, Inject, Param, Post, Put, Res } from '@nestjs/common';
import { z } from 'zod';
import type { RequestContext } from '@pax/shared';
import { Authenticated } from '../../../kernel/access';
import { Ctx } from '../../../kernel/request-context';
import { ZodPipe } from '../../../kernel/validation';
import { PersonnelService } from '../application/personnel.service';

const uuid = z.string().uuid();
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const t = (n: number) => z.string().trim().max(n).nullable();
const profile = z.strictObject({
  firstName: t(100), lastName: t(100), fatherName: t(100), nationalId: z.string().regex(/^\d{10}$/).nullable(), idNumber: t(20), birthDate: day.nullable(), birthPlace: t(100), issuePlace: t(100),
  gender: z.enum(['male', 'female']).nullable(), marital: z.enum(['single', 'married']).nullable(), children: z.number().int().min(0).max(20).nullable(), insuranceNo: z.string().regex(/^\d{1,20}$/).nullable(),
  insured720: z.boolean().nullable(), education: t(120), mobile: t(20), phone: t(20), address: t(300), emergencyContact: t(200), iban: z.string().regex(/^IR\d{24}$/).nullable(), military: t(60), nationality: t(60),
});
const l3 = z.strictObject({ fa: z.string().trim().min(1).max(100), en: z.string().trim().min(1).max(100), fr: z.string().trim().min(1).max(100) });

/* F-070: the personnel file; the service checks staff.employee.view / manage */
@Controller('v1/staff/personnel')
export class PersonnelController {
  constructor(@Inject(PersonnelService) private readonly personnel: PersonnelService) {}

  @Get('checklist') @Authenticated()
  checklist(@Ctx() ctx: RequestContext) { return this.personnel.checklist(ctx); }
  @Post('doc-types') @Authenticated() @HttpCode(204)
  async docType(@Ctx() ctx: RequestContext, @Body(new ZodPipe(z.strictObject({ key: z.string().regex(/^[a-z][a-z0-9-]{1,39}$/), label: l3, required: z.boolean(), expires: z.boolean(), active: z.boolean() }))) b: never) { await this.personnel.saveDocType(ctx, b); }
  @Post('import') @Authenticated() @HttpCode(200)
  import(@Ctx() ctx: RequestContext, @Body(new ZodPipe(z.strictObject({ rows: z.array(z.array(z.string().max(500)).max(60)).min(1).max(2001), commit: z.boolean() }))) b: { rows: string[][]; commit: boolean }) { return this.personnel.importRows(ctx, b.rows, b.commit); }

  @Get(':id') @Authenticated()
  file(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string) { return this.personnel.file(ctx, id); }
  @Put(':id/profile') @Authenticated() @HttpCode(204)
  async profile(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(profile)) b: never) { await this.personnel.saveProfile(ctx, id, b); }
  @Post(':id/docs') @Authenticated()
  addDoc(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(z.strictObject({ typeKey: z.string().regex(/^[a-z][a-z0-9-]{1,39}$/), fileId: uuid, validUntil: day.nullable(), note: t(300) }))) b: never) { return this.personnel.addDoc(ctx, id, b); }
  @Delete(':id/docs/:doc') @Authenticated() @HttpCode(204)
  async removeDoc(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Param('doc', new ZodPipe(uuid)) doc: string) { await this.personnel.removeDoc(ctx, id, doc); }
  @Get(':id/docs/:doc/file') @Authenticated()
  async download(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Param('doc', new ZodPipe(uuid)) doc: string, @Res() reply: { header: (k: string, v: string) => unknown; send: (b: unknown) => unknown }) {
    const f = await this.personnel.download(ctx, id, doc);
    reply.header('content-type', f.mime);
    reply.header('content-disposition', `attachment; filename*=UTF-8''${encodeURIComponent(f.name)}`);
    reply.header('content-security-policy', "default-src 'none'; sandbox");
    return reply.send(Buffer.from(f.bytes));
  }
  @Put(':id/project-codes') @Authenticated() @HttpCode(204)
  async code(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(z.strictObject({ projectId: uuid, code: z.string().trim().min(1).max(40).nullable() }))) b: never) { await this.personnel.saveCode(ctx, id, b); }
}
