import type { PaxModule } from '../../kernel/module';
import { AttendanceService } from './application/attendance.service';
import { AttendanceController } from './http/attendance.controller';
import { manifest } from './manifest';
import { hrAttendance } from './migrations/0073_hr_attendance';

export const hrModule: PaxModule = {
  manifest, controllers: [AttendanceController], providers: [AttendanceService],
  migrations: { '0073_hr_attendance': hrAttendance },
  eventHandlers: {
    /* ADR-058: an approved daily report gives the presence of its people; a returned one withdraws it */
    'site.report.approved': { attendance: async (e, c) => { if (e.aggregateId) await c.get<AttendanceService>(AttendanceService).onReportApproved(c.ctx, e.aggregateId); } },
    'site.report.returned': { attendance: async (e, c) => { if (e.aggregateId) await c.get<AttendanceService>(AttendanceService).onReportReturned(c.ctx, e.aggregateId); } },
  },
};
