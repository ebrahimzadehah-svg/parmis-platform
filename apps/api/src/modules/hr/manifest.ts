import { defineManifest } from '@pax/shared';

/* Human resources (ADR-058; docs/strategy/HR_ATTENDANCE_PLAN.md): the business module sold apart (owner's decision,
   ADR-057). Step H-2: daily attendance from approved daily site reports and the administration's group entry; the day
   of each person computed with the calendar, the leave register and approved trip orders; conflicts for a person to
   settle. Monthly time records and payroll are the next steps. */
export const manifest = defineManifest({
  id: 'hr',
  version: '0.4.0',
  kind: 'business',
  tablePrefix: 'hr_',
  entitlement: 'hr',
  /* site is optional: with it, approved daily reports feed attendance; without it, the daily entry does */
  dependsOn: { required: ['company-core', 'identity', 'audit', 'staff', 'forms'], optional: ['site'] },
  permissions: [
    /* the attendance of everyone in the company (one's own and one's team's are always visible) */
    'hr.attendance.view',
    /* the group entry of a day: present by default, absent or sick as exceptions */
    'hr.attendance.manage',
    /* lock and unlock the company's month, export it for payroll (ADR-059) */
    'hr.month.lock',
    /* import time-clock files and map badges to people (ADR-060) */
    'hr.clock.import',
  ],
  sensitivePermissions: ['hr.attendance.manage', 'hr.month.lock', 'hr.clock.import'],
  events: { emits: [], consumes: ['site.report.approved', 'site.report.returned', 'site.day.approved', 'site.day.reopened', 'site.report.unapproved', 'site.report.cancelled'] },
});
