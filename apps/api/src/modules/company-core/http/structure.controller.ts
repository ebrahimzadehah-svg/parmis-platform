/* Operational units and portfolios API (ADR-043). Permission in some scope at the door; the record's own scope in the
   service (404 outside it). */
import { Body, Controller, Get, HttpCode, Inject, Param, Post, Put } from '@nestjs/common';
import {
  createOperationalUnitBody, createPortfolioBody, idParam, portfolioMembersBody, projectUnitBody, updateOperationalUnitBody, updatePortfolioBody,
  type CreateOperationalUnitBody, type CreatePortfolioBody, type PortfolioMembersBody, type RequestContext, type UpdateOperationalUnitBody, type UpdatePortfolioBody,
} from '@pax/shared';
import { z } from 'zod';
import { RequirePermission } from '../../../kernel/access';
import { Ctx } from '../../../kernel/request-context';
import { ZodPipe } from '../../../kernel/validation';
import { StructureService } from '../application/structure.service';

const id = new ZodPipe(idParam);

@Controller('v1/company-core')
export class StructureController {
  constructor(@Inject(StructureService) private readonly structure: StructureService) {}

  @Get('operational-units') @RequirePermission('company-core.operational-unit.view')
  units(@Ctx() ctx: RequestContext) { return this.structure.listUnits(ctx); }

  @Get('operational-units/:id') @RequirePermission('company-core.operational-unit.view')
  unit(@Ctx() ctx: RequestContext, @Param('id', id) unitId: string) { return this.structure.getUnit(ctx, unitId); }

  @Post('operational-units') @RequirePermission('company-core.operational-unit.manage') @HttpCode(201)
  createUnit(@Ctx() ctx: RequestContext, @Body(new ZodPipe(createOperationalUnitBody)) b: CreateOperationalUnitBody) { return this.structure.createUnit(ctx, b); }

  @Put('operational-units/:id') @RequirePermission('company-core.operational-unit.manage') @HttpCode(204)
  async updateUnit(@Ctx() ctx: RequestContext, @Param('id', id) unitId: string, @Body(new ZodPipe(updateOperationalUnitBody)) b: UpdateOperationalUnitBody) { await this.structure.updateUnit(ctx, unitId, b); }

  @Put('projects/:id/operational-unit') @RequirePermission('company-core.project.manage') @HttpCode(204)
  async projectUnit(@Ctx() ctx: RequestContext, @Param('id', id) projectId: string, @Body(new ZodPipe(projectUnitBody)) b: z.infer<typeof projectUnitBody>) { await this.structure.setProjectUnit(ctx, projectId, b.operationalUnitId); }

  @Get('portfolios') @RequirePermission('company-core.portfolio.view')
  portfolios(@Ctx() ctx: RequestContext) { return this.structure.listPortfolios(ctx); }

  @Get('portfolios/:id') @RequirePermission('company-core.portfolio.view')
  portfolio(@Ctx() ctx: RequestContext, @Param('id', id) pid: string) { return this.structure.getPortfolio(ctx, pid); }

  @Post('portfolios') @RequirePermission('company-core.portfolio.manage') @HttpCode(201)
  createPortfolio(@Ctx() ctx: RequestContext, @Body(new ZodPipe(createPortfolioBody)) b: CreatePortfolioBody) { return this.structure.createPortfolio(ctx, b); }

  @Put('portfolios/:id') @RequirePermission('company-core.portfolio.manage') @HttpCode(204)
  async updatePortfolio(@Ctx() ctx: RequestContext, @Param('id', id) pid: string, @Body(new ZodPipe(updatePortfolioBody)) b: UpdatePortfolioBody) { await this.structure.updatePortfolio(ctx, pid, b); }

  @Post('portfolios/:id/members') @RequirePermission('company-core.portfolio.manage') @HttpCode(204)
  async members(@Ctx() ctx: RequestContext, @Param('id', id) pid: string, @Body(new ZodPipe(portfolioMembersBody)) b: PortfolioMembersBody) { await this.structure.changeMembers(ctx, pid, b); }
}
