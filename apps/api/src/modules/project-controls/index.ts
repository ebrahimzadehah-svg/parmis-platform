import type { PaxModule } from '../../kernel/module';
import { CostService } from './application/cost.service';
import { PeriodService } from './application/period.service';
import { ResourceService } from './application/resource.service';
import { ScheduleService } from './application/schedule.service';
import { CostController } from './http/cost.controller';
import { ResourceController } from './http/resource.controller';
import { ScheduleController } from './http/schedule.controller';
import { manifest } from './manifest';
import { projectControlsSchedule } from './migrations/0018_project-controls_schedule';
import { projectControlsProgress } from './migrations/0019_project-controls_progress';
import { projectControlsBaselines } from './migrations/0020_project-controls_baselines';
import { projectControlsMilestones } from './migrations/0022_project-controls_milestones';
import { projectControlsResources } from './migrations/0023_project-controls_resources';
import { projectControlsCost } from './migrations/0024_project-controls_cost';
import { projectControlsPeriods } from './migrations/0025_project-controls_periods';

export const projectControlsModule: PaxModule = {
  manifest,
  controllers: [ScheduleController, ResourceController, CostController],
  providers: [ScheduleService, ResourceService, CostService, PeriodService],
  migrations: { '0018_project-controls_schedule': projectControlsSchedule, '0019_project-controls_progress': projectControlsProgress, '0020_project-controls_baselines': projectControlsBaselines, '0022_project-controls_milestones': projectControlsMilestones, '0023_project-controls_resources': projectControlsResources, '0024_project-controls_cost': projectControlsCost, '0025_project-controls_periods': projectControlsPeriods },
};
