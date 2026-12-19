/* Evidence files of an activity or milestone (F-004). Access on the project is decided in the service. */
import { Body, Controller, Get, HttpCode, Inject, Param, Put, Res } from '@nestjs/common';
import { idParam, type RequestContext } from '@pax/shared';
import { z } from 'zod';
import { RequirePermission } from '../../../kernel/access';
import { Ctx } from '../../../kernel/request-context';
import { ZodPipe } from '../../../kernel/validation';
import { EvidenceService } from '../application/evidence.service';

const id = new ZodPipe(idParam);
const filesBody = new ZodPipe(z.strictObject({ fileIds: z.array(z.string().regex(/^[0-9a-f-]{36}$/i)).max(20) }));
type Reply = { header: (k: string, v: string) => unknown; send: (b: unknown) => unknown };

@Controller('v1/project-controls/projects/:projectId/activities/:activityId/evidence')
export class EvidenceController {
  constructor(@Inject(EvidenceService) private readonly evidence: EvidenceService) {}

  @Get() @RequirePermission('project-controls.schedule.view')
  list(@Ctx() ctx: RequestContext, @Param('projectId', id) projectId: string, @Param('activityId', id) activityId: string) { return this.evidence.list(ctx, projectId, activityId); }

  @Put() @RequirePermission('project-controls.progress.update') @HttpCode(204)
  async set(@Ctx() ctx: RequestContext, @Param('projectId', id) projectId: string, @Param('activityId', id) activityId: string, @Body(filesBody) b: { fileIds: string[] }) { await this.evidence.set(ctx, projectId, activityId, b.fileIds); }

  @Get(':fileId') @RequirePermission('project-controls.schedule.view')
  async file(@Ctx() ctx: RequestContext, @Param('projectId', id) projectId: string, @Param('activityId', id) activityId: string, @Param('fileId', id) fileId: string, @Res() reply: Reply) {
    const f = await this.evidence.read(ctx, projectId, activityId, fileId);
    reply.header('content-type', f.mime);
    reply.header('content-disposition', `attachment; filename="${f.name.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_')}"; filename*=UTF-8''${encodeURIComponent(f.name)}`);
    reply.header('cache-control', 'private, max-age=300');
    reply.header('content-security-policy', "default-src 'none'; sandbox");
    return reply.send(Buffer.from(f.bytes));
  }
}
