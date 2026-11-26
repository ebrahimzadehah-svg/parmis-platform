import type { PaxModule } from '../../kernel/module';
import { REGISTRY, type RegistryRef } from '../../kernel/tokens';
import { OutboxService } from './application/outbox.service';
import { QueueService } from './application/queue.service';
import { manifest } from './manifest';
import { jobsQueue } from './migrations/0007_jobs_queue';

export const jobsModule: PaxModule = {
  manifest,
  providers: [QueueService, OutboxService],
  migrations: { '0007_jobs_queue': jobsQueue },
  cronTasks: [
    { name: 'jobs.dispatch-outbox', everyMinutes: 1, run: async (get) => { await get<OutboxService>(OutboxService).dispatch(get<RegistryRef>(REGISTRY).eventConsumers, get, Date.now() + 15_000); } },
    { name: 'jobs.run-due', everyMinutes: 1, run: async (get) => { await get<QueueService>(QueueService).runDue(get<RegistryRef>(REGISTRY).jobHandlers, get, Date.now() + 20_000); } },
    { name: 'jobs.clean', everyMinutes: 60, run: async (get) => { await get<OutboxService>(OutboxService).clean(); } },
  ],
};
