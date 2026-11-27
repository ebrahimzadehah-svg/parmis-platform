import type { PaxModule } from '../../kernel/module';
import { ScheduleService } from './application/schedule.service';
import { ScheduleController } from './http/schedule.controller';
import { manifest } from './manifest';
import { projectControlsSchedule } from './migrations/0018_project-controls_schedule';
import { projectControlsProgress } from './migrations/0019_project-controls_progress';

export const projectControlsModule: PaxModule = {
  manifest,
  controllers: [ScheduleController],
  providers: [ScheduleService],
  migrations: { '0018_project-controls_schedule': projectControlsSchedule, '0019_project-controls_progress': projectControlsProgress },
};
