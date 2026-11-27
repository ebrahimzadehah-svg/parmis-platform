/* Workflow API (WORKFLOW_ENGINE 11): inbox, requests and actions for the people involved; definitions, delegations and
   authority rules for administrators. Decisions are never accepted from the assistant channel (F-1). */
import { Body, Controller, Delete, Get, HttpCode, Inject, Param, Post, Put } from '@nestjs/common';
import { idParam, type RequestContext } from '@pax/shared';
import { z } from 'zod';
import { Authenticated, RequirePermission, StepUp } from '../../../kernel/access';
import { Idempotent } from '../../../kernel/idempotency';
import { ProblemException } from '../../../kernel/problem';
import { Ctx } from '../../../kernel/request-context';
import { ZodPipe } from '../../../kernel/validation';
import { ProcedureService } from '../application/procedure.service';
import { CapaService } from '../application/capa.service';
import { WorkflowService } from '../application/workflow.service';

const uuid = z.string().regex(/^[0-9a-f-]{36}$/i);
const actBody = z.strictObject({
  action: z.enum(['approve', 'review', 'return', 'reject', 'override', 'comment']), stage: z.string().min(1).max(60), expectedRound: z.number().int().positive(),
  comment: z.string().max(2000).optional(), reason: z.string().max(1000).optional(),
});
const condition: z.ZodType = z.lazy(() => z.union([
  z.strictObject({ all: z.array(condition) }), z.strictObject({ any: z.array(condition) }), z.strictObject({ not: condition }),
  z.strictObject({ field: z.string().min(1).max(80), op: z.enum(['eq', 'ne', 'in', 'nin', 'gt', 'ge', 'lt', 'le', 'between', 'is_null']), value: z.unknown().optional(), threshold: z.string().max(20).optional() }),
]));
const definitionBody = z.strictObject({
  requestType: z.string().min(1).max(120), name: z.string().trim().min(1).max(200),
  version: z.strictObject({
    thresholds: z.record(z.string(), z.number().nonnegative()),
    options: z.strictObject({ merge: z.boolean(), same: z.boolean(), allowSelfWhenNoOther: z.boolean() }),
    stages: z.array(z.strictObject({
      key: z.string().min(1).max(60), name: z.string().min(1).max(200), kind: z.enum(['approve', 'review', 'notify']),
      completion: z.union([z.enum(['one', 'all']), z.strictObject({ min: z.number().int().min(1) })]),
      groups: z.array(z.strictObject({ label: z.string().min(1).max(120), resolver: z.string().min(1).max(160) })).min(1),
      condition: condition.nullable().optional(), skipIfRequesterInRole: z.boolean().optional(), slaDays: z.number().int().min(0).max(365).optional(),
      requiresAuthority: z.boolean().optional(), escalateTo: z.string().max(120).nullable().optional(),
    })).min(1).max(30),
  }),
});
const generalBody = z.strictObject({ title: z.string().trim().min(3).max(300), description: z.string().trim().max(4000).optional(), projectId: uuid.nullable().optional() });
const delegationBody = z.strictObject({ principalId: uuid.optional(), delegateId: uuid, from: z.iso.datetime(), to: z.iso.datetime(), requestTypes: z.union([z.literal('*'), z.array(z.string().max(120)).min(1)]), note: z.string().max(500).optional() });
const authorityBody = z.strictObject({
  subjectKind: z.enum(['role', 'user']), subjectRef: z.string().min(1).max(120), category: z.string().min(1).max(120),
  scope: z.strictObject({ type: z.enum(['company', 'legal-entity', 'org-unit', 'project']), id: uuid.nullable() }),
  currency: z.string().regex(/^[A-Z]{3}$/), maxAmount: z.number().nonnegative(),
});

const userOf = (ctx: RequestContext) => {
  if (!ctx.tenantId) throw new ProblemException(403, 'company-required', 'Choose a company first');
  return ctx.actor.kind === 'user' ? ctx.actor.userId : '';
};
const id = new ZodPipe(idParam);

@Controller('v1/workflow')
export class WorkflowController {
  constructor(@Inject(WorkflowService) private readonly wf: WorkflowService, @Inject(ProcedureService) private readonly procedures: ProcedureService, @Inject(CapaService) private readonly capa: CapaService) {}

  /* ADR-047: the procedure stages waiting for me, with their deadlines */
  @Get('my-tasks') @Authenticated()
  async myTasks(@Ctx() ctx: RequestContext) {
    const tasks = await this.procedures.myTasks(ctx);
    /* and the actions I still owe, every module together (ADR-047 phase 4) */
    const actions = ctx.actor.kind === 'user' ? (await this.capa.mine(this.procedures.dbOf(ctx), ctx.actor.userId)).map((a) => ({ id: a.id, reference: a.reference, title: a.title, sourceModule: a.sourceModule, sourceType: a.sourceType, sourceId: a.sourceId, dueOn: a.dueOn, overdue: a.overdue, priority: a.priority, state: a.state })) : [];
    return { ...tasks, actions };
  }

  @Get('inbox') @Authenticated()
  async inbox(@Ctx() ctx: RequestContext) { return { items: await this.wf.inbox(ctx, userOf(ctx)) }; }

  @Get('requests') @Authenticated()
  async mine(@Ctx() ctx: RequestContext) { return { items: await this.wf.mine(ctx, userOf(ctx)) }; }

  /* A general approval request; the permission is checked on the project's scope in the service */
  @Post('requests') @Authenticated() @Idempotent() @HttpCode(201)
  async submitGeneral(@Ctx() ctx: RequestContext, @Body(new ZodPipe(generalBody)) b: z.infer<typeof generalBody>) {
    userOf(ctx);
    return this.wf.submitGeneral(ctx, b);
  }

  @Get('requests/:id') @Authenticated()
  request(@Ctx() ctx: RequestContext, @Param('id', id) requestId: string) { return this.wf.get(ctx, requestId, userOf(ctx)); }

  @Post('requests/:id/actions') @Authenticated() @Idempotent() @HttpCode(200)
  async act(@Ctx() ctx: RequestContext, @Param('id', id) requestId: string, @Body(new ZodPipe(actBody)) b: z.infer<typeof actBody>) {
    userOf(ctx);
    const s = await this.wf.act(ctx, { requestId, ...b });
    return { status: s.status, stage: 'stage' in s ? s.stage : null };
  }

  @Post('requests/:id/withdraw') @Authenticated() @HttpCode(200)
  async withdraw(@Ctx() ctx: RequestContext, @Param('id', id) requestId: string, @Body(new ZodPipe(z.strictObject({ reason: z.string().max(1000).optional() }))) b: { reason?: string }) {
    userOf(ctx);
    return { status: (await this.wf.withdraw(ctx, requestId, b.reason)).status };
  }

  @Get('definitions') @RequirePermission('workflow.definition.view')
  async definitions(@Ctx() ctx: RequestContext) { return { items: await this.wf.listDefinitions(ctx) }; }

  @Get('definitions/:type') @RequirePermission('workflow.definition.view')
  async definition(@Ctx() ctx: RequestContext, @Param('type', new ZodPipe(z.string().regex(/^[a-z0-9-]+(\.[a-z0-9-]+)+$/).max(120))) type: string) { return this.wf.getDefinition(ctx, type); }

  @Put('definitions') @RequirePermission('workflow.definition.manage') @StepUp()
  async publish(@Ctx() ctx: RequestContext, @Body(new ZodPipe(definitionBody)) b: z.infer<typeof definitionBody>) {
    return { versionId: await this.wf.publish(ctx, b.requestType, b.name, b.version as never, userOf(ctx)) };
  }

  @Post('delegations') @Authenticated() @HttpCode(201)
  async delegate(@Ctx() ctx: RequestContext, @Body(new ZodPipe(delegationBody)) b: z.infer<typeof delegationBody>) {
    const me = userOf(ctx);
    return { id: await this.wf.delegate(ctx, b.principalId ?? me, b.delegateId, new Date(b.from), new Date(b.to), b.requestTypes, b.note, me) };
  }

  @Delete('delegations/:id') @Authenticated() @HttpCode(204)
  async revokeDelegation(@Ctx() ctx: RequestContext, @Param('id', id) delegationId: string) { await this.wf.revokeDelegation(ctx, delegationId, userOf(ctx)); }

  @Post('authority-rules') @RequirePermission('workflow.authority.manage') @StepUp() @HttpCode(201)
  async addRule(@Ctx() ctx: RequestContext, @Body(new ZodPipe(authorityBody)) b: z.infer<typeof authorityBody>) {
    return { id: await this.wf.addAuthorityRule(ctx, b, userOf(ctx)) };
  }

  @Delete('authority-rules/:id') @RequirePermission('workflow.authority.manage') @StepUp() @HttpCode(204)
  async endRule(@Ctx() ctx: RequestContext, @Param('id', id) ruleId: string) { await this.wf.endAuthorityRule(ctx, ruleId); }
}
