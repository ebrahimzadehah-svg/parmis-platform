import type { EventHandler, PaxModule } from '../../kernel/module';
import { ChangeService } from './application/change.service';
import { PackagePlanRegistry, PlanService } from './application/plan.service';
import { CostService } from './application/cost.service';
import { CostFeed } from './application/cost-feed';
import { PeriodService } from './application/period.service';
import { ResourceService } from './application/resource.service';
import { ScheduleService, type ReportedItem } from './application/schedule.service';
import { ProgressCellRegistry, ProgressCellService } from './application/progress-cells';
import { CreditController } from './http/credit.controller';
import { ChangeController } from './http/change.controller';
import { PlanController } from './http/plan.controller';
import { CostController } from './http/cost.controller';
import { ResourceController } from './http/resource.controller';
import { ScheduleController } from './http/schedule.controller';
import { RiskController } from './http/risk.controller';
import { RiskService } from './application/risk.service';
import { WeightsController } from './http/weights.controller';
import { WeightService } from './application/weights.service';
import { PortfolioController } from './http/portfolio.controller';
import { PortfolioService } from './application/portfolio.service';
import { CashflowController } from './http/cashflow.controller';
import { CashflowService } from './application/cashflow.service';
import { ActualsController } from './http/actuals.controller';
import { EvidenceController } from './http/evidence.controller';
import { EvidenceService } from './application/evidence.service';
import { manifest } from './manifest';
import { hasEntitlement } from '@pax/shared';
import { PlatformService } from '../platform/public-api';
import { projectControlsSchedule } from './migrations/0018_project-controls_schedule';
import { projectControlsProgress } from './migrations/0019_project-controls_progress';
import { projectControlsBaselines } from './migrations/0020_project-controls_baselines';
import { projectControlsMilestones } from './migrations/0022_project-controls_milestones';
import { projectControlsResources } from './migrations/0023_project-controls_resources';
import { projectControlsCost } from './migrations/0024_project-controls_cost';
import { projectControlsPeriods } from './migrations/0025_project-controls_periods';
import { projectControlsChanges } from './migrations/0026_project-controls_changes';
import { projectControlsCalendarsWeights } from './migrations/0027_project-controls_calendars_weights';
import { projectControlsWeeklyPlans } from './migrations/0028_project-controls_weekly_plans';
import { projectControlsProgressSources } from './migrations/0102_project-controls_progress_sources';
import { projectControlsProgressProposals } from './migrations/0103_project-controls_progress_proposals';
import { projectControlsChangeSourceRef } from './migrations/0114_project-controls_change_source_ref';
import { projectControlsCreditWeights } from './migrations/0164_project-controls_credit_weights';
import { projectControlsRisks } from './migrations/0211_project-controls_risks';
import { projectControlsPhysicalWeights } from './migrations/0212_project-controls_physical_weights';
import { projectControlsCashflow } from './migrations/0213_project-controls_cashflow';
import { projectControlsActivityFields } from './migrations/0214_project-controls_activity_fields';

/* ADR-089: the documents linked to an engineering activity propose its progress; one source per activity. Project
   controls approves the proposal before the schedule changes (the owner, 1405/09/15). */
const engineeringProgress: EventHandler = async (e, c) => {
  const p = e.payload as { projectId: string; reportDate: string; items: ReportedItem[]; released?: string[]; actorId: string; ref?: string | null };
  if (!p?.projectId) return;
  const svc = c.get<ScheduleService>(ScheduleService);
  if (p.released?.length) await svc.releaseFromDocuments(c.ctx, p.projectId, p.released);
  if (Array.isArray(p.items) && p.items.length) await svc.proposeProgress(c.ctx, p.projectId, p.reportDate, p.items, p.actorId ?? e.actorId ?? '00000000-0000-0000-0000-000000000000', 'engineering', p.ref ?? null);
};

/* approved daily reports propose the progress of the schedule (site 6.3); a company without a schedule is left alone */
const siteProgress: EventHandler = async (e, c) => {
  const p = e.payload as { projectId: string; reportDate: string; items: ReportedItem[]; actorId: string; ref?: string | null };
  if (!p?.projectId || !Array.isArray(p.items) || !p.items.length) return;
  /* PC-x: works measured by place add their parts' credit (the site counted them 0) */
  const cells = c.get<ProgressCellService>(ProgressCellService);
  await c.get<ScheduleService>(ScheduleService).proposeProgress(c.ctx, p.projectId, p.reportDate, (trx) => cells.augment(trx, p.projectId, p.items), p.actorId ?? e.actorId ?? '00000000-0000-0000-0000-000000000000', 'site', p.ref ?? null);
};

/* PC-x: a change of acceptance (accepted, rejected, a nonconformity on places raised or closed) proposes the work's activity again */
const qualityCells: EventHandler = async (e, c) => {
  const p = e.payload as { projectId?: string | null; workItemId?: string | null; number?: string | null };
  if (!p?.projectId || !p.workItemId) return;
  await c.get<ProgressCellService>(ProgressCellService).recompute(c.ctx, p.projectId, p.workItemId, e.actorId ?? '00000000-0000-0000-0000-000000000000', p.number ? `quality:${p.number}` : 'quality');
};

/* ADR-089 E-2b: an engineering technical query whose answer has a cost or schedule impact proposes a trend (only for a
   company that also has project controls: modules stay independent) */
const queryChange: EventHandler = async (e, c) => {
  const p = e.payload as { projectId: string; ref: string; title: string; source: 'employer' | 'design' | 'site' | 'regulatory' | 'contractor'; identifiedOn: string; description: string | null; estDays: number; actorId: string };
  if (!p?.projectId || !p.ref) return;
  const snap = c.ctx.tenantId ? await c.get<PlatformService>(PlatformService).snapshot(c.ctx.tenantId) : null;
  if (!snap || !hasEntitlement(snap, 'project-controls')) return;
  await c.get<ChangeService>(ChangeService).proposeTrend(c.ctx, p.projectId, p, p.actorId ?? e.actorId ?? '00000000-0000-0000-0000-000000000000');
};

/* F-006, ready for the emitting modules: the registry refuses a consumed event no module emits, so these two handlers are
   registered (eventHandlers + manifest consumes) in the same commit that makes procurement emit
   'procurement.order.stage-reached' or site emit 'site.stages.reported'.
   The procurement module's stage of an order linked to an activity becomes a stage reached here, measured by this
   project's stage table and proposed to the schedule for approval (procurement never changes the schedule itself) */
export const procurementStage: EventHandler = async (e, c) => {
  const p = e.payload as { projectId?: string; activityId?: string | null; stage?: string; date?: string; reference?: string | null; actorId?: string };
  if (!p?.projectId || !p.activityId || !p.stage || !p.date) return;
  await c.get<WeightService>(WeightService).markFromModule(c.ctx, { projectId: p.projectId, activityId: p.activityId, stage: p.stage, date: p.date, reference: p.reference ?? null }, p.actorId ?? e.actorId ?? '00000000-0000-0000-0000-000000000000', 'procurement');
};

/* F-006 with track 2 (F-020): the stages a daily report records as reached (keys of this project's stage tables, read
   through WeightService.stageOptions) become stage marks, measured here and proposed to the schedule for approval */
export const siteStages: EventHandler = async (e, c) => {
  const p = e.payload as { projectId?: string; reportDate?: string; ref?: string | null; actorId?: string; items?: { activityId: string; kind: string; stage: string }[] };
  if (!p?.projectId || !p.reportDate || !Array.isArray(p.items)) return;
  const w = c.get<WeightService>(WeightService);
  for (const it of p.items) {
    if (!['procurement', 'permit', 'qc', 'transmittal'].includes(it.kind)) continue;
    await w.markFromModule(c.ctx, { projectId: p.projectId, activityId: it.activityId, stage: it.stage, date: p.reportDate, reference: p.ref ?? null, kind: it.kind as 'procurement' }, p.actorId ?? e.actorId ?? '00000000-0000-0000-0000-000000000000', 'site');
  }
};

export const projectControlsModule: PaxModule = {
  manifest,
  eventHandlers: { 'site.progress.reported': { 'site-progress': siteProgress }, 'quality.inspection.accepted': { 'quality-cells': qualityCells }, 'quality.inspection.rejected': { 'quality-cells': qualityCells }, 'quality.cells.changed': { 'quality-cells': qualityCells }, 'engineering.progress.reported': { 'engineering-progress': engineeringProgress }, 'engineering.query.change-proposed': { 'engineering-query-change': queryChange } },
  controllers: [ScheduleController, ResourceController, CostController, ChangeController, PlanController, CreditController, RiskController, WeightsController, PortfolioController, CashflowController, ActualsController, EvidenceController],
  providers: [ScheduleService, ResourceService, CostService, CostFeed, PeriodService, ChangeService, PlanService, PackagePlanRegistry, ProgressCellRegistry, ProgressCellService, RiskService, WeightService, PortfolioService, CashflowService, EvidenceService],
  migrations: { '0018_project-controls_schedule': projectControlsSchedule, '0019_project-controls_progress': projectControlsProgress, '0020_project-controls_baselines': projectControlsBaselines, '0022_project-controls_milestones': projectControlsMilestones, '0023_project-controls_resources': projectControlsResources, '0024_project-controls_cost': projectControlsCost, '0025_project-controls_periods': projectControlsPeriods, '0026_project-controls_changes': projectControlsChanges, '0027_project-controls_calendars_weights': projectControlsCalendarsWeights, '0028_project-controls_weekly_plans': projectControlsWeeklyPlans , '0102_project-controls_progress_sources': projectControlsProgressSources, '0103_project-controls_progress_proposals': projectControlsProgressProposals, '0114_project-controls_change_source_ref': projectControlsChangeSourceRef, '0164_project-controls_credit_weights': projectControlsCreditWeights, '0211_project-controls_risks': projectControlsRisks, '0212_project-controls_physical_weights': projectControlsPhysicalWeights, '0213_project-controls_cashflow': projectControlsCashflow, '0214_project-controls_activity_fields': projectControlsActivityFields },
};
