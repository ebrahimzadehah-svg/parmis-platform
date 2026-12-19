/* F-010: the people and machines of the site's approved daily reports, per day, for the planned versus actual
   histograms (read through the registry site fills; nothing without the site module). schedule.view on THIS project. */
import { Controller, Get, Inject, Param, Query } from '@nestjs/common';
import { idParam, type RequestContext } from '@pax/shared';
import { z } from 'zod';
import { RequirePermission } from '../../../kernel/access';
import { Database } from '../../../kernel/db';
import { Ctx } from '../../../kernel/request-context';
import { ZodPipe } from '../../../kernel/validation';
import { AuthzService, CompanyService } from '../../company-core/public-api';
import { ProgressCellRegistry } from '../application/progress-cells';

const id = new ZodPipe(idParam);
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const range = new ZodPipe(z.strictObject({ from: date, to: date }).refine((q) => q.from <= q.to && Date.parse(q.to) - Date.parse(q.from) <= 3 * 366 * 86_400_000, 'At most three years'));

@Controller('v1/project-controls/projects/:projectId/resource-actuals')
export class ActualsController {
  constructor(
    @Inject(Database) private readonly database: Database,
    @Inject(AuthzService) private readonly authz: AuthzService,
    @Inject(CompanyService) private readonly company: CompanyService,
    @Inject(ProgressCellRegistry) private readonly registry: ProgressCellRegistry,
  ) {}

  @Get() @RequirePermission('project-controls.schedule.view')
  async get(@Ctx() ctx: RequestContext, @Param('projectId', id) projectId: string, @Query(range) q: { from: string; to: string }) {
    const p = await this.company.getProject(ctx, projectId);
    await this.authz.assert(ctx, 'project-controls.schedule.view', { projectId, legalEntityId: p.legalEntityId, orgUnitId: p.orgUnitId });
    const src = this.registry.actuals;
    return { source: Boolean(src), days: src ? await src.resourceActuals(this.database.tenant(ctx), projectId, q.from, q.to) : [] };
  }
}
