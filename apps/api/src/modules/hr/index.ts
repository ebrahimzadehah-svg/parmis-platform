import type { RequestContext } from '@pax/shared';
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
import { PayCommon } from './application/pay-common';
import { PayDecreeService } from './application/pay-decree.service';
import { PayRunService } from './application/pay-run.service';
import { PaySettlementService } from './application/pay-settlement.service';
import { PayrollController } from './http/payroll.controller';
import { hrPayroll } from './migrations/0196_hr_payroll';
import { hrPaySettings } from './migrations/0207_hr_pay_settings';
import { hrRotations } from './migrations/0208_hr_rotations';
import { hrAttendance } from './migrations/0073_hr_attendance';
import { hrMonths } from './migrations/0074_hr_months';
import { hrClock } from './migrations/0075_hr_clock';
import { hrExceptions } from './migrations/0076_hr_exceptions';
import { hrPayrollClose } from './migrations/0077_hr_payroll_close';
import { hrShifts } from './migrations/0078_hr_shifts';

export const hrModule: PaxModule = {
  manifest, controllers: [AttendanceController, MonthController, ClockController, ExceptionController, ShiftController, PayrollController], providers: [AttendanceService, MonthService, ClockService, ExceptionService, ShiftService, PayCommon, PayDecreeService, PayRunService, PaySettlementService],
  migrations: { '0073_hr_attendance': hrAttendance, '0074_hr_months': hrMonths, '0075_hr_clock': hrClock, '0076_hr_exceptions': hrExceptions, '0077_hr_payroll_close': hrPayrollClose, '0078_hr_shifts': hrShifts, '0196_hr_payroll': hrPayroll, '0207_hr_pay_settings': hrPaySettings, '0208_hr_rotations': hrRotations },
  eventHandlers: {
    /* ADR-058, ADR-091 and internal audit SD2-05: every site event that can change what a report gives runs one state-based
       sync (idempotent, order-independent; a locked month gets day notes instead of a change) */
    ...Object.fromEntries((['site.report.approved', 'site.report.returned', 'site.report.unapproved', 'site.report.cancelled'] as const).map((t) => [t, { attendance: async (e: { aggregateId?: string | null }, c: { ctx: RequestContext; get: <T>(x: unknown) => T }) => { if (e.aggregateId) await c.get<AttendanceService>(AttendanceService).syncReport(c.ctx, e.aggregateId); } }])),
    ...Object.fromEntries((['site.day.approved', 'site.day.reopened'] as const).map((t) => [t, { attendance: async (e: { payload: unknown }, c: { ctx: RequestContext; get: <T>(x: unknown) => T }) => { for (const r of ((e.payload as { reports?: string[] } | null)?.reports ?? [])) await c.get<AttendanceService>(AttendanceService).syncReport(c.ctx, r); } }])),
  },
};
