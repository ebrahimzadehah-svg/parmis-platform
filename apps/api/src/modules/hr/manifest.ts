import { defineManifest } from '@pax/shared';

/* Human resources (ADR-058; docs/strategy/HR_ATTENDANCE_PLAN.md): the business module sold apart (owner's decision,
   ADR-057). Step H-2: daily attendance from approved daily site reports and the administration's group entry; the day
   of each person computed with the calendar, the leave register and approved trip orders; conflicts for a person to
   settle. Monthly time records and payroll are the next steps. */
export const manifest = defineManifest({
  id: 'hr',
  version: '0.5.0',
  kind: 'business',
  tablePrefix: 'hr_',
  entitlement: 'hr',
  /* site is optional: with it, approved daily reports feed attendance; without it, the daily entry does */
    /* payroll (ADR-097) reads its rules pack from the library of the platform; with finance it asks for its vouchers */
  dependsOn: { required: ['company-core', 'identity', 'audit', 'staff', 'forms', 'platform'], optional: ['site', 'finance'] },
  permissions: [
    /* the attendance of everyone in the company (one's own and one's team's are always visible) */
    'hr.attendance.view',
    /* the group entry of a day: present by default, absent or sick as exceptions */
    'hr.attendance.manage',
    /* lock and unlock the company's month, export it for payroll (ADR-059) */
    'hr.month.lock',
    /* import time-clock files and map badges to people (ADR-060) */
    'hr.clock.import',
    /* payroll (ADR-097): see salaries (payslips of others, the amounts of runs, the lists); prepare decrees, inputs and
       runs; approve decrees, runs and settlements (never one's own work nor one's own pay); the company's own pay
       elements and rule values */
    'hr.payroll.view-salaries',
    'hr.payroll.prepare',
    'hr.payroll.approve',
    'hr.payroll.rules',
  ],
  sensitivePermissions: ['hr.attendance.manage', 'hr.month.lock', 'hr.clock.import', 'hr.payroll.view-salaries', 'hr.payroll.prepare', 'hr.payroll.approve', 'hr.payroll.rules'],
  events: { emits: [], consumes: ['site.report.approved', 'site.report.returned', 'site.day.approved', 'site.day.reopened', 'site.report.unapproved', 'site.report.cancelled'] },
});
