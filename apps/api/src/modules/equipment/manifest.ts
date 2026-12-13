import { defineManifest } from '@pax/shared';

/* Equipment (docs/research/rnd/EQUIPMENT.md): the register of machines, their assignment to projects, usage, meter
   readings, certificates, preventive maintenance and work orders, internal hire rates. A module of its own: without
   site its usage is entered; with site the daily report's machine rows arrive as proposals to accept; with finance the
   month's internal hire is asked as a voucher (a later step). */
export const manifest = defineManifest({
  id: 'equipment',
  version: '0.1.0',
  kind: 'business',
  tablePrefix: 'eqp_',
  entitlement: 'equipment',
  dependsOn: { required: ['company-core', 'identity', 'audit', 'numbering', 'platform'], optional: ['site', 'finance', 'project-controls', 'procurement'] },
  permissions: [
    /* see the machines, their assignments, usage and certificates */
    'equipment.machine.view',
    /* the register, assignments, certificates, maintenance plans */
    'equipment.machine.manage',
    /* enter or accept usage and meter readings */
    'equipment.usage.record',
    /* work orders */
    'equipment.maintenance.manage',
    /* internal hire rates, approved and locked */
    'equipment.rate.manage',
    /* allow the assignment of a machine whose certificate expired (with the reason) */
    'equipment.safety.permit',
    /* the operator's daily check (E-07) */
    'equipment.inspection.record',
  ],
  sensitivePermissions: ['equipment.rate.manage', 'equipment.safety.permit'],
  events: { emits: ['equipment.usage.accepted'], consumes: ['site.report.approved', 'site.report.unapproved'] },
});
