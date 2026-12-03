/* The company's library API (ADR-054). Reading needs library.template.view; adopting and deciding on a newer PAX version need
   library.template.manage (checked at company scope in the service). The company sees only the content of its own modules. */
import { Body, Controller, Get, HttpCode, Inject, Param, Post, Query } from '@nestjs/common';
import { libraryAdoptBody, libraryUpdateBody, type LibraryAdoptBody, type LibraryUpdateBody } from '@pax/shared';
import { z } from 'zod';
import { RequirePermission } from '../../../kernel/access';
import { Ctx } from '../../../kernel/request-context';
import { ZodPipe } from '../../../kernel/validation';
import type { RequestContext } from '@pax/shared';
import { LibraryService } from '../application/library.service';

const key = new ZodPipe(z.string().regex(/^[a-z][a-z0-9-]*(\.[a-z0-9-]+)+$/).max(80));
const versionQuery = new ZodPipe(z.strictObject({ version: z.coerce.number().int().min(1).optional() }));

@Controller('v1/library')
export class LibraryController {
  constructor(@Inject(LibraryService) private readonly library: LibraryService) {}

  @Get('catalog') @RequirePermission('library.template.view')
  catalog(@Ctx() ctx: RequestContext) { return this.library.catalog(ctx); }

  @Get('items/:key') @RequirePermission('library.template.view')
  preview(@Ctx() ctx: RequestContext, @Param('key', key) k: string, @Query(versionQuery) q: { version?: number }) { return this.library.preview(ctx, k, q.version); }

  @Post('items/:key/adopt') @RequirePermission('library.template.manage') @HttpCode(201)
  adopt(@Ctx() ctx: RequestContext, @Param('key', key) k: string, @Body(new ZodPipe(libraryAdoptBody)) b: LibraryAdoptBody) { return this.library.adopt(ctx, k, b); }

  @Get('mine') @RequirePermission('library.template.view')
  mine(@Ctx() ctx: RequestContext) { return this.library.mine(ctx); }

  /* C-3b: what taking a newer PAX version would change, and the company roles it needs that do not exist (read only) */
  @Get('mine/:key/preview') @RequirePermission('library.template.view')
  updatePreview(@Ctx() ctx: RequestContext, @Param('key', key) k: string, @Query(new ZodPipe(z.strictObject({ version: z.coerce.number().int().min(1) }))) q: { version: number }) { return this.library.updatePreview(ctx, k, q.version); }

  @Post('mine/:key/update') @RequirePermission('library.template.manage') @HttpCode(200)
  decide(@Ctx() ctx: RequestContext, @Param('key', key) k: string, @Body(new ZodPipe(libraryUpdateBody)) b: LibraryUpdateBody) { return this.library.decide(ctx, k, b); }
}
