import type { PaxModule } from '../../kernel/module';
import { ScheduleService } from './application/schedule.service';
import { ScheduleController } from './http/schedule.controller';
import { manifest } from './manifest';
import { projectControlsSchedule } from './migrations/0018_project-controls_schedule';
import { projectControlsProgress } from './migrations/0019_project-controls_progress';
import { projectControlsBaselines } from './migrations/0020_project-controls_baselines';
import { projectControlsMilestones } from './migrations/0022_project-controls_milestones';

export const projectControlsModule: PaxModule = {
  manifest,
  controllers: [ScheduleController],
  providers: [ScheduleService],
  migrations: { '0018_project-controls_schedule': projectControlsSchedule, '0019_project-controls_progress': projectControlsProgress, '0020_project-controls_baselines': projectControlsBaselines, '0022_project-controls_milestones': projectControlsMilestones },
};
