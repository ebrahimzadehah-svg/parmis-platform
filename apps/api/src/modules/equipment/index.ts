import type { EventHandler, PaxModule } from '../../kernel/module';
import { EquipmentService } from './application/equipment.service';
import { EquipmentController } from './http/equipment.controller';
import { manifest } from './manifest';
import { equipmentCore } from './migrations/0159_equipment_core';
import { equipmentPermitFrom } from './migrations/0160_equipment_permit_from';
import { equipmentSettings } from './migrations/0161_equipment_settings';
import { equipmentHirePostings } from './migrations/0165_equipment_hire_postings';
import { equipmentInspections } from './migrations/0167_equipment_inspections';
import { equipmentFuel } from './migrations/0169_equipment_fuel';
import { equipmentFuelFullTank } from './migrations/0171_equipment_fuel_full_tank';
import { equipmentExternalHire } from './migrations/0172_equipment_external_hire';
import { equipmentExternalFrom } from './migrations/0174_equipment_external_from';
import { equipmentNoPermitKinds } from './migrations/0198_equipment_no_permit_kinds';

/* P1: an approved daily report proposes the hours of the machines it names; a report taken back withdraws them. Site sends
   the lines in its event (payload.equipment: [{ machineId, work, idle }]); a report without them proposes nothing. */
const reportApproved: EventHandler = async (e, c) => {
  const p = e.payload as { projectId?: string; date?: string; equipment?: { machineId: string; work: number; idle?: number | null }[] };
  if (!p?.projectId || !p.date || !e.aggregateId || !Array.isArray(p.equipment) || !p.equipment.length) return;
  await c.get<EquipmentService>(EquipmentService).proposeFromReport(c.ctx, { projectId: p.projectId, reportId: e.aggregateId, date: p.date, lines: p.equipment, actorId: e.actorId });
};
const reportUnapproved: EventHandler = async (e, c) => {
  if (e.aggregateId) await c.get<EquipmentService>(EquipmentService).withdrawReport(c.ctx, e.aggregateId);
};

export const equipmentModule: PaxModule = {
  manifest,
  controllers: [EquipmentController],
  providers: [EquipmentService],
  eventHandlers: { 'site.report.approved': { 'equipment-usage': reportApproved }, 'site.report.unapproved': { 'equipment-usage-withdraw': reportUnapproved } },
  migrations: { '0159_equipment_core': equipmentCore, '0160_equipment_permit_from': equipmentPermitFrom, '0161_equipment_settings': equipmentSettings, '0165_equipment_hire_postings': equipmentHirePostings, '0167_equipment_inspections': equipmentInspections, '0169_equipment_fuel': equipmentFuel, '0171_equipment_fuel_full_tank': equipmentFuelFullTank, '0172_equipment_external_hire': equipmentExternalHire, '0174_equipment_external_from': equipmentExternalFrom, '0198_equipment_no_permit_kinds': equipmentNoPermitKinds },
};
