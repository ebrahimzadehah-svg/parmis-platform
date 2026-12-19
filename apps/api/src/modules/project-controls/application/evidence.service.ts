/* Evidence files of an activity or milestone (F-004; legacy milestone page "file of the evidence"): files uploaded to
   the shared documents service and linked to the activity. Reading needs schedule.view on THIS project, linking needs
   progress.update (the evidence belongs with recording that a milestone is done). */
import { Inject, Injectable } from '@nestjs/common';
import { toBin } from '@pax/db';
import type { RequestContext } from '@pax/shared';
import { Database } from '../../../kernel/db';
import { ProblemException } from '../../../kernel/problem';
import { AuditService } from '../../audit/public-api';
import { AuthzService, CompanyService } from '../../company-core/public-api';
import { DocumentsService } from '../../documents/public-api';

@Injectable()
export class EvidenceService {
  constructor(
    @Inject(Database) private readonly database: Database,
    @Inject(AuthzService) private readonly authz: AuthzService,
    @Inject(CompanyService) private readonly company: CompanyService,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(DocumentsService) private readonly documents: DocumentsService,
  ) {}

  private owner(activityId: string) { return { module: 'project-controls', type: 'activity', id: activityId }; }
  private async check(ctx: RequestContext, projectId: string, activityId: string, permission: string) {
    const p = await this.company.getProject(ctx, projectId);
    await this.authz.assert(ctx, permission, { projectId, legalEntityId: p.legalEntityId, orgUnitId: p.orgUnitId });
    const db = this.database.tenant(ctx);
    const a = await db.selectFrom('pc_activities').select(['id', 'code']).where('id', '=', toBin(activityId)).where('project_id', '=', toBin(projectId)).executeTakeFirst();
    if (!a) throw new ProblemException(404, 'not-found', 'Not found');
    return { db, code: String(a.code) };
  }

  async list(ctx: RequestContext, projectId: string, activityId: string) {
    const { db } = await this.check(ctx, projectId, activityId, 'project-controls.schedule.view');
    return { items: await this.documents.list(db, this.owner(activityId), 'attachment') };
  }

  async set(ctx: RequestContext, projectId: string, activityId: string, fileIds: string[]): Promise<void> {
    const { db, code } = await this.check(ctx, projectId, activityId, 'project-controls.progress.update');
    await db.transaction().execute(async (trx) => {
      await this.documents.sync(trx, ctx, this.owner(activityId), 'attachment', fileIds);
      await this.audit.record(trx, ctx, { action: 'project-controls.evidence.files', objectModule: 'project-controls', objectType: 'activity', objectId: activityId, projectId, changes: { code, files: fileIds.length } });
    });
  }

  async read(ctx: RequestContext, projectId: string, activityId: string, fileId: string) {
    await this.check(ctx, projectId, activityId, 'project-controls.schedule.view');
    return this.documents.read(ctx, fileId, this.owner(activityId));
  }
}
