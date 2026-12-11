/* Company Core API (API_STRATEGY: /api/v1/company-core/...). Thin: validation and mapping. Every tenant route declares its
   permission; record scope is enforced in the service (404 outside the caller's scope). */
import { Body, Controller, Delete, Get, HttpCode, Inject, Param, Post, Put, Query } from '@nestjs/common';
import {
  accessOverrideBody, addProjectMemberBody, contractScopeBody, applyRoleTemplateBody, assignRoleBody, revokeOverrideBody, createLegalEntityBody, updateLegalEntityBody, createOrgUnitBody, createProjectBody, idParam, inviteMemberBody, memberStatusBody,
  updateProfileBody, type RequestContext,
} from '@pax/shared';
import { z } from 'zod';
import { Authenticated, Op, RequirePermission, StepUp } from '../../../kernel/access';
import { ProblemException } from '../../../kernel/problem';
import { Ctx } from '../../../kernel/request-context';
import { ZodPipe } from '../../../kernel/validation';
import { appLink, ClientIp, IdentityService } from '../../identity/public-api';
import { PlatformService, QuotaExceededError } from '../../platform/public-api';
import { AuthzService } from '../application/authz.service';
import { CompanyService } from '../application/company.service';
import { RoleTemplateService } from '../application/role-template.service';

const userOf = (ctx: RequestContext) => (ctx.actor.kind === 'user' ? ctx.actor.userId : '');
const id = new ZodPipe(idParam);
const roleKey = new ZodPipe(z.string().regex(/^[a-z][a-z0-9-]{0,59}$/));
const settingKey = new ZodPipe(z.string().regex(/^[a-z0-9][a-z0-9.:-]{0,119}$/));
const settingBody = z.strictObject({ value: z.unknown() });
const explainQuery = z.strictObject({
  permission: z.string().regex(/^[a-z][a-z0-9-]*\.[a-z][a-z0-9-]*\.[a-z][a-z0-9-]*$/), projectId: z.string().uuid().optional(), orgUnitId: z.string().uuid().optional(), legalEntityId: z.string().uuid().optional(),
});

@Controller('v1/company-core')
export class CompanyController {
  constructor(
    @Inject(CompanyService) private readonly company: CompanyService,
    @Inject(AuthzService) private readonly authz: AuthzService,
    @Inject(PlatformService) private readonly platform: PlatformService,
    @Inject(IdentityService) private readonly identity: IdentityService,
    @Inject(RoleTemplateService) private readonly templates: RoleTemplateService,
  ) {}

  /* For the web app to show or hide controls; not a security control (PERMISSION_MODEL 3) */
  @Get('me/access') @Authenticated({ self: true })
  async myAccess(@Ctx() ctx: RequestContext) {
    if (!ctx.tenantId) throw new ProblemException(403, 'company-required', 'Choose a company first');
    const s = await this.authz.summary(ctx);
    if (!s) throw new ProblemException(401, 'membership-inactive', 'Your membership in this company is not active');
    const snapshot = await this.platform.snapshot(ctx.tenantId);
    /* ADR-056: an active employee may file their own personal requests (forms module enabled) */
    const selfService = !!snapshot?.modules.forms && snapshot.modules.forms.state === 'enabled' && ctx.actor.kind === 'user' && (await this.company.isActiveEmployee(ctx, ctx.actor.userId));
    return { tenantId: ctx.tenantId, ...s, selfService, accessMode: snapshot?.accessMode ?? 'none', modules: snapshot ? Object.entries(snapshot.modules).filter(([, m]) => m.state === 'enabled').map(([k]) => k).sort() : [] };
  }

  /* The member's own settings in this company (saved table views); never another member's */
  @Get('me/settings/:key') @Authenticated({ self: true })
  async mySetting(@Ctx() ctx: RequestContext, @Param('key', settingKey) key: string) {
    await this.member(ctx);
    return (await this.company.getSetting(ctx, userOf(ctx), key)) ?? { value: null, version: 0 };
  }

  @Put('me/settings/:key') @Authenticated({ self: true }) @HttpCode(204)
  async putMySetting(@Ctx() ctx: RequestContext, @Param('key', settingKey) key: string, @Body(new ZodPipe(settingBody)) b: z.infer<typeof settingBody>) {
    await this.member(ctx);
    await this.company.putSetting(ctx, userOf(ctx), key, b.value);
  }

  private async member(ctx: RequestContext) {
    if (!ctx.tenantId) throw new ProblemException(403, 'company-required', 'Choose a company first');
    if (!(await this.authz.summary(ctx))) throw new ProblemException(401, 'membership-inactive', 'Your membership in this company is not active');
  }

  @Get('profile') @RequirePermission('company-core.profile.view')
  profile(@Ctx() ctx: RequestContext) { return this.company.profile(ctx); }

  @Put('profile') @RequirePermission('company-core.profile.manage') @HttpCode(204)
  async updateProfile(@Ctx() ctx: RequestContext, @Body(new ZodPipe(updateProfileBody)) b: z.infer<typeof updateProfileBody>) {
    const { version, ...patch } = b;
    await this.company.updateProfile(ctx, patch, version, userOf(ctx));
  }

  /* the company's identity for printed documents, for every member (AUD-002) */
  @Get('letterhead') @Authenticated({ self: true })
  async letterhead(@Ctx() ctx: RequestContext) { return this.company.letterhead(ctx); }

  @Get('legal-entities') @RequirePermission('company-core.legal-entity.view')
  async legalEntities(@Ctx() ctx: RequestContext) { return { items: await this.company.listLegalEntities(ctx) }; }

  @Post('legal-entities') @RequirePermission('company-core.legal-entity.manage') @Op('expand')
  async createLegalEntity(@Ctx() ctx: RequestContext, @Body(new ZodPipe(createLegalEntityBody)) b: z.infer<typeof createLegalEntityBody>) {
    try { await this.platform.reserve(ctx.tenantId!, 'legal_entities'); } catch (e) { throw quota(e); }
    return { id: await this.company.createLegalEntity(ctx, b, userOf(ctx)) };
  }

  @Put('legal-entities/:id') @RequirePermission('company-core.legal-entity.manage') @HttpCode(204)
  async updateLegalEntity(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(idParam)) id: string, @Body(new ZodPipe(updateLegalEntityBody)) b: z.infer<typeof updateLegalEntityBody>) {
    await this.company.updateLegalEntity(ctx, id, b);
  }

  @Get('org-units') @RequirePermission('company-core.org-unit.view')
  async orgUnits(@Ctx() ctx: RequestContext) { return { items: await this.company.listOrgUnits(ctx) }; }

  @Post('org-units') @RequirePermission('company-core.org-unit.manage')
  async createOrgUnit(@Ctx() ctx: RequestContext, @Body(new ZodPipe(createOrgUnitBody)) b: z.infer<typeof createOrgUnitBody>) {
    return { id: await this.company.createOrgUnit(ctx, b, userOf(ctx)) };
  }

  @Get('projects') @RequirePermission('company-core.project.view')
  async projects(@Ctx() ctx: RequestContext) { return { items: await this.company.listProjects(ctx) }; }

  @Get('projects/:id') @RequirePermission('company-core.project.view')
  project(@Ctx() ctx: RequestContext, @Param('id', id) projectId: string) { return this.company.getProject(ctx, projectId); }

  @Post('projects') @RequirePermission('company-core.project.create') @Op('expand')
  async createProject(@Ctx() ctx: RequestContext, @Body(new ZodPipe(createProjectBody)) b: z.infer<typeof createProjectBody>) {
    try { await this.platform.reserve(ctx.tenantId!, 'active_projects'); } catch (e) { throw quota(e); }
    return { id: await this.company.createProject(ctx, b, userOf(ctx)) };
  }

  /* PC-5: which contract sections (G/E/P/C) the company is committed to on this project */
  @Put('projects/:id/contract-scope') @RequirePermission('company-core.project.manage') @HttpCode(204)
  async contractScope(@Ctx() ctx: RequestContext, @Param('id', id) projectId: string, @Body(new ZodPipe(contractScopeBody)) b: z.infer<typeof contractScopeBody>) {
    await this.company.setContractScope(ctx, projectId, b.scope, userOf(ctx));
  }

  @Get('projects/:id/members') @RequirePermission('company-core.project.view')
  async projectMembers(@Ctx() ctx: RequestContext, @Param('id', id) projectId: string) {
    const items = await this.company.listProjectMembers(ctx, projectId);
    const names = await this.identity.namesOf(items.map((m) => m.userId));
    return { items: items.map((m) => ({ ...m, displayName: names.get(m.userId)?.displayName ?? null })) };
  }

  @Post('projects/:id/members/:membershipId/end') @RequirePermission('company-core.project.manage') @HttpCode(204)
  async endProjectMember(@Ctx() ctx: RequestContext, @Param('id', id) projectId: string, @Param('membershipId', id) membershipId: string, @Body(new ZodPipe(revokeOverrideBody)) b: z.infer<typeof revokeOverrideBody>) {
    await this.company.endProjectMember(ctx, projectId, membershipId, b.reason);
  }

  @Post('projects/:id/members') @RequirePermission('company-core.project.manage') @HttpCode(204)
  async addProjectMember(@Ctx() ctx: RequestContext, @Param('id', id) projectId: string, @Body(new ZodPipe(addProjectMemberBody)) b: z.infer<typeof addProjectMemberBody>) {
    await this.company.addProjectMember(ctx, projectId, b.membershipId, b.title ?? null);
  }

  @Get('members') @RequirePermission('company-core.member.view')
  async members(@Ctx() ctx: RequestContext) {
    const items = await this.company.listMembers(ctx);
    const names = await this.identity.namesOf(items.map((m) => m.userId));
    return { items: items.map((m) => ({ ...m, displayName: names.get(m.userId)?.displayName ?? null, email: names.get(m.userId)?.email ?? null })) };
  }

  /* Names of the people in the active company, for showing who acted or who is asked (workflow history, routes); no
     e-mail addresses, no status. Any member may see colleagues' names (PERMISSION_MODEL: identity is not secret inside a company). */
  @Get('people') @Authenticated()
  async people(@Ctx() ctx: RequestContext) {
    if (!ctx.tenantId) throw new ProblemException(403, 'company-required', 'Choose a company first');
    if (!(await this.authz.summary(ctx))) throw new ProblemException(401, 'membership-inactive', 'Your membership in this company is not active');
    const items = await this.company.listMembers(ctx);
    const names = await this.identity.namesOf(items.map((m) => m.userId));
    return { items: items.map((m) => ({ userId: m.userId, displayName: names.get(m.userId)?.displayName ?? null })) };
  }

  @Post('members/invitations') @RequirePermission('company-core.member.invite') @Op('expand') @HttpCode(201)
  async invite(@Ctx() ctx: RequestContext, @Body(new ZodPipe(inviteMemberBody)) b: z.infer<typeof inviteMemberBody>, @ClientIp() client: { origin: string }) {
    if (b.roleKeys.includes('company-admin')) throw new ProblemException(400, 'validation', 'Company administrators are appointed by an existing administrator, not by invitation');
    try { await this.platform.reserve(ctx.tenantId!, 'users_full'); } catch (e) { throw quota(e); }
    return { id: await this.identity.createInvitation(ctx.tenantId!, b.email, b.roleKeys, userOf(ctx), appLink(client.origin, 'accept-invitation')) };
  }

  @Put('members/:id/status') @RequirePermission('company-core.member.manage') @StepUp() @HttpCode(204)
  async memberStatus(@Ctx() ctx: RequestContext, @Param('id', id) membershipId: string, @Body(new ZodPipe(memberStatusBody)) b: z.infer<typeof memberStatusBody>) {
    await this.company.setMemberStatus(ctx, membershipId, b.status, userOf(ctx));
  }

  /* ADR-056: the member's line manager (or none) */
  @Put('members/:id/manager') @RequirePermission('company-core.member.manage') @HttpCode(204)
  async memberManager(@Ctx() ctx: RequestContext, @Param('id', id) membershipId: string, @Body(new ZodPipe(z.strictObject({ managerId: z.string().uuid().nullable() }))) b: { managerId: string | null }) {
    await this.company.setManager(ctx, membershipId, b.managerId, userOf(ctx));
  }

  @Get('roles') @RequirePermission('company-core.role.view')
  async roles(@Ctx() ctx: RequestContext) { return { items: await this.company.listRoles(ctx) }; }

  /* Template roles and what their template would change (PERMISSION_MODEL 6-1) */
  @Get('role-templates') @RequirePermission('company-core.role.view')
  async roleTemplates(@Ctx() ctx: RequestContext) { return { items: await this.templates.states(ctx) }; }

  @Post('role-templates/:roleKey/apply') @RequirePermission('company-core.role.manage') @StepUp() @HttpCode(204)
  async applyRoleTemplate(@Ctx() ctx: RequestContext, @Param('roleKey', roleKey) key: string, @Body(new ZodPipe(applyRoleTemplateBody)) b: z.infer<typeof applyRoleTemplateBody>) {
    await this.templates.apply(ctx, key, b.mode, b.reason);
  }

  /* Effective access of a member (PERMISSION_MODEL 4-2), straight from the engine: every permission with its scopes, the
     role or exception it comes from, and the individual denies. Names of the scopes for display. */
  @Get('members/:id/effective-access') @RequirePermission('company-core.role.view')
  async effective(@Ctx() ctx: RequestContext, @Param('id', id) membershipId: string) {
    const e = await this.authz.effectiveOf(ctx, membershipId);
    if (!e) throw new ProblemException(404, 'not-found', 'Not found');
    return { ...e, roles: await this.company.listRoles(ctx), names: await this.company.scopeNames(ctx) };
  }

  /* The signed-in member's own effective access (any member: "what can I do, and why") */
  @Get('me/effective-access') @Authenticated({ self: true })
  async myEffective(@Ctx() ctx: RequestContext) {
    const s = ctx.tenantId ? await this.authz.summary(ctx) : null;
    if (!s) throw new ProblemException(401, 'membership-inactive', 'Your membership in this company is not active');
    const e = (await this.authz.effectiveOf(ctx, s.membershipId))!;
    return { ...e, roles: await this.company.listRoles(ctx), names: await this.company.scopeNames(ctx) };
  }

  /* "May this member do X here, and why not?" for one permission, optionally on a project, unit or legal entity */
  @Get('members/:id/effective-access/explain') @RequirePermission('company-core.role.view')
  async explain(@Ctx() ctx: RequestContext, @Param('id', id) membershipId: string, @Query(new ZodPipe(explainQuery)) q: z.infer<typeof explainQuery>) {
    const record = q.projectId || q.orgUnitId || q.legalEntityId ? { projectId: q.projectId ?? null, orgUnitId: q.orgUnitId ?? null, legalEntityId: q.legalEntityId ?? null } : undefined;
    const d = await this.authz.explainFor(ctx, membershipId, q.permission, record);
    if (!d) throw new ProblemException(404, 'not-found', 'Not found');
    return { allowed: d.allowed, reason: d.reason, grants: d.grants, denies: d.denies };
  }

  /* Permissions that exist (for the exception form): key, module, whether sensitive */
  @Get('permissions') @RequirePermission('company-core.role.view')
  permissions() { return { items: this.company.permissionList() }; }

  @Get('members/:id/overrides') @RequirePermission('company-core.role.view')
  async overrides(@Ctx() ctx: RequestContext, @Param('id', id) membershipId: string) { return { items: await this.company.listOverrides(ctx, membershipId) }; }

  @Post('members/:id/overrides') @RequirePermission('company-core.role.assign') @StepUp() @HttpCode(201)
  async addOverride(@Ctx() ctx: RequestContext, @Param('id', id) membershipId: string, @Body(new ZodPipe(accessOverrideBody)) b: z.infer<typeof accessOverrideBody>) {
    return { id: await this.company.addOverride(ctx, membershipId, { ...b, validFrom: b.validFrom ? new Date(b.validFrom) : null, validTo: b.validTo ? new Date(b.validTo) : null }, userOf(ctx)) };
  }

  @Post('members/:id/overrides/:overrideId/revoke') @RequirePermission('company-core.role.assign') @StepUp() @HttpCode(204)
  async revokeOverride(@Ctx() ctx: RequestContext, @Param('id', id) membershipId: string, @Param('overrideId', id) overrideId: string, @Body(new ZodPipe(revokeOverrideBody)) b: z.infer<typeof revokeOverrideBody>) {
    await this.company.revokeOverride(ctx, membershipId, overrideId, b.reason);
  }

  @Get('members/:id/assignments') @RequirePermission('company-core.role.view')
  async assignments(@Ctx() ctx: RequestContext, @Param('id', id) membershipId: string) { return { items: await this.company.listAssignments(ctx, membershipId) }; }

  @Post('role-assignments') @RequirePermission('company-core.role.assign') @StepUp() @HttpCode(201)
  async assign(@Ctx() ctx: RequestContext, @Body(new ZodPipe(assignRoleBody)) b: z.infer<typeof assignRoleBody>) {
    return { id: await this.company.assignRole(ctx, { ...b, validTo: b.validTo ? new Date(b.validTo) : null }, userOf(ctx)) };
  }

  @Delete('role-assignments/:id') @RequirePermission('company-core.role.assign') @StepUp() @HttpCode(204)
  async revoke(@Ctx() ctx: RequestContext, @Param('id', id) assignmentId: string) {
    await this.company.revokeAssignment(ctx, assignmentId, userOf(ctx));
  }
}

function quota(e: unknown): unknown {
  return e instanceof QuotaExceededError ? new ProblemException(403, 'quota-exceeded', `The subscription limit for ${e.limitKey} is reached`) : e;
}
