import type { PaxModule } from '../../kernel/module';
import { LeaveService } from './application/leave.service';
import { LeaveController } from './http/leave.controller';
import { manifest } from './manifest';
import { staffLeave } from './migrations/0069_staff_leave';

export const staffModule: PaxModule = {
  manifest, controllers: [LeaveController], providers: [LeaveService],
  migrations: { '0069_staff_leave': staffLeave },
  eventHandlers: {
    /* ADR-056: an approved leave request enters the register; a voided one is marked cancelled */
    'forms.submission.decided': { 'leave-register': async (e, c) => { if ((e.payload as { form?: string }).form === 'leave' && e.aggregateId) await c.get<LeaveService>(LeaveService).onDecided(c.ctx, e.aggregateId); } },
    'forms.submission.voided': { 'leave-register': async (e, c) => { if ((e.payload as { form?: string }).form === 'leave' && e.aggregateId) await c.get<LeaveService>(LeaveService).onVoided(c.ctx, e.aggregateId); } },
  },
};
