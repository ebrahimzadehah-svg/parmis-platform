import type { PaxModule } from '../../kernel/module';
import { BalanceService } from './application/balance.service';
import { EmployeeService } from './application/employee.service';
import { LeaveService } from './application/leave.service';
import { PositionService } from './application/positions.service';
import { PersonnelService } from './application/personnel.service';
import { PersonnelController } from './http/personnel.controller';
import { staffPersonnel } from './migrations/0209_staff_personnel';
import { staffPositionReportsTo } from './migrations/0210_staff_position_reports_to';
import { EmployeeController } from './http/employee.controller';
import { LeaveController } from './http/leave.controller';
import { PositionController } from './http/positions.controller';
import { manifest } from './manifest';
import { staffLeave } from './migrations/0069_staff_leave';
import { staffEmployees } from './migrations/0071_staff_employees';
import { staffLeaveBalance } from './migrations/0072_staff_leave_balance';
import { staffJobArchitecture } from './migrations/0090_staff_job_architecture';

export const staffModule: PaxModule = {
  manifest, controllers: [LeaveController, EmployeeController, PositionController, PersonnelController], providers: [BalanceService, LeaveService, EmployeeService, PositionService, PersonnelService],
  migrations: { '0069_staff_leave': staffLeave, '0071_staff_employees': staffEmployees, '0072_staff_leave_balance': staffLeaveBalance, '0090_staff_job_architecture': staffJobArchitecture, '0209_staff_personnel': staffPersonnel, '0210_staff_position_reports_to': staffPositionReportsTo },
  eventHandlers: {
    /* ADR-056: an approved leave request enters the register; a voided one is marked cancelled */
    'forms.submission.decided': { 'leave-register': async (e, c) => { if ((e.payload as { form?: string }).form === 'leave' && e.aggregateId) await c.get<LeaveService>(LeaveService).onDecided(c.ctx, e.aggregateId); } },
    'forms.submission.voided': { 'leave-register': async (e, c) => { if ((e.payload as { form?: string }).form === 'leave' && e.aggregateId) await c.get<LeaveService>(LeaveService).onVoided(c.ctx, e.aggregateId); } },
  },
};
