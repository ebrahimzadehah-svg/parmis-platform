import type { PaxModule } from '../../kernel/module';
import { AttendanceService } from './application/attendance.service';
import { MonthService } from './application/month.service';
import { ClockService } from './application/clock.service';
import { ExceptionService } from './application/exception.service';
import { ExceptionController } from './http/exception.controller';
import { ShiftService } from './application/shift.service';
import { ShiftController } from './http/shift.controller';
import { ClockController } from './http/clock.controller';
import { MonthController } from './http/month.controller';
import { AttendanceController } from './http/attendance.controller';
import { manifest } from './manifest';
import { hrAttendance } from './migrations/0073_hr_attendance';
import { hrMonths } from './migrations/0074_hr_months';
import { hrClock } from './migrations/0075_hr_clock';
import { hrExceptions } from './migrations/0076_hr_exceptions';
import { hrPayrollClose } from './migrations/0077_hr_payroll_close';
import { hrShifts } from './migrations/0078_hr_shifts';

export const hrModule: PaxModule = {
  manifest, controllers: [AttendanceController, MonthController, ClockController, ExceptionController, ShiftController], providers: [AttendanceService, MonthService, ClockService, ExceptionService, ShiftService],
  migrations: { '0073_hr_attendance': hrAttendance, '0074_hr_months': hrMonths, '0075_hr_clock': hrClock, '0076_hr_exceptions': hrExceptions, '0077_hr_payroll_close': hrPayrollClose, '0078_hr_shifts': hrShifts },
  eventHandlers: {
    /* ADR-058: an approved daily report gives the presence of its people; a returned one withdraws it */
    'site.report.approved': { attendance: async (e, c) => { if (e.aggregateId) await c.get<AttendanceService>(AttendanceService).onReportApproved(c.ctx, e.aggregateId); } },
    'site.report.returned': { attendance: async (e, c) => { if (e.aggregateId) await c.get<AttendanceService>(AttendanceService).onReportReturned(c.ctx, e.aggregateId); } },
    /* ADR-091: in day mode the presence comes with the approved site day, and goes when the day is reopened */
    'site.day.approved': { attendance: async (e, c) => { for (const r of ((e.payload as { reports?: string[] } | null)?.reports ?? [])) await c.get<AttendanceService>(AttendanceService).onReportApproved(c.ctx, r); } },
    'site.day.reopened': { attendance: async (e, c) => { for (const r of ((e.payload as { reports?: string[] } | null)?.reports ?? [])) await c.get<AttendanceService>(AttendanceService).onReportReturned(c.ctx, r); } },
  },
};
