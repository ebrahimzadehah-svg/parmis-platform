import { defineManifest } from '@pax/shared';

/* Staff services (ADR-056): the leave register, first step of the people's time records. A shared service of the core
   like forms: every company has it. An approved leave request (forms) is recorded here at once; a voided one is marked
   cancelled. Each person sees their own leave, a line manager the leave of the people who report to them, the HR officer
   the whole register. Attendance, leave balances and payroll are later steps of the HR module. */
export const manifest = defineManifest({
  id: 'staff',
  version: '0.1.0',
  kind: 'shared-service',
  tablePrefix: 'stf_',
  entitlement: null,
  /* F-070: the personnel file's document copies are files of the documents service */
  dependsOn: { required: ['company-core', 'identity', 'forms', 'audit', 'documents'] },
  permissions: [
    /* the whole leave register of the scope (HR, administration); one's own and one's team's are always visible */
    'staff.leave.view',
    /* the employee records (ADR-057): see them; add the people without an account, edit, end */
    'staff.employee.view',
    'staff.employee.manage',
    /* the leave rules, opening balances and corrections (ADR-057 H-1) */
    'staff.leave.manage',
    /* ADR-087 (J-0): jobs, establishments, positions and who holds which position when; manage proposes, approves,
       ends and corrects assignments and their cost split */
    'staff.position.view',
    'staff.position.manage',
  ],
  sensitivePermissions: ['staff.leave.view', 'staff.employee.manage', 'staff.leave.manage', 'staff.position.manage'],
  events: { emits: [], consumes: ['forms.submission.decided', 'forms.submission.voided'] },
});
