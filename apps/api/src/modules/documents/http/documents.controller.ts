/* Documents API (API_STRATEGY 3-7): uploading a file. The body is the raw file (application/octet-stream) and the name
   comes in X-File-Name (URI-encoded). Downloads are served by the module that owns the record (it checks its permission). */
import { Body, Controller, Get, Headers, HttpCode, Inject, Post, Put, Res } from '@nestjs/common';
import { z } from 'zod';
import { ZodPipe } from '../../../kernel/validation';
import type { RequestContext } from '@pax/shared';
import { Authenticated } from '../../../kernel/access';
import { ProblemException } from '../../../kernel/problem';
import { Ctx } from '../../../kernel/request-context';
import { DocumentsService } from '../application/documents.service';

@Controller('v1/documents')
export class DocumentsController {
  constructor(@Inject(DocumentsService) private readonly docs: DocumentsService) {}

  @Post('uploads') @Authenticated() @HttpCode(201)
  upload(@Ctx() ctx: RequestContext, @Body() body: unknown, @Headers('x-file-name') rawName?: string) {
    if (!(body instanceof Uint8Array)) throw new ProblemException(415, 'file-type-not-allowed', 'Send the file as application/octet-stream');
    let name = 'file';
    try { name = decodeURIComponent(rawName ?? 'file').slice(0, 300); } catch { /* keep the default */ }
    return this.docs.upload(ctx, name, body);
  }

  /* the company's logo: every member may see it (it is on the company's printed forms) */
  @Get('company-logo') @Authenticated()
  async logo(@Ctx() ctx: RequestContext, @Res() reply: { status: (n: number) => { send: (b?: unknown) => unknown }; header: (k: string, v: string) => unknown; send: (b: unknown) => unknown }) {
    const f = await this.docs.logo(ctx);
    if (!f) return reply.status(204).send();
    reply.header('content-type', f.mime);
    reply.header('cache-control', 'private, max-age=300');
    reply.header('content-security-policy', "default-src 'none'; sandbox");
    return reply.send(Buffer.from(f.bytes));
  }

  @Put('company-logo') @Authenticated() @HttpCode(204)
  async setLogo(@Ctx() ctx: RequestContext, @Body(new ZodPipe(z.strictObject({ fileId: z.string().uuid().nullable() }))) b: { fileId: string | null }) {
    await this.docs.setLogo(ctx, b.fileId);
  }
}
