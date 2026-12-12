import type { PaxModule } from '../../kernel/module';
import { EquipmentService } from './application/equipment.service';
import { EquipmentController } from './http/equipment.controller';
import { manifest } from './manifest';
import { equipmentCore } from './migrations/0159_equipment_core';

export const equipmentModule: PaxModule = {
  manifest,
  controllers: [EquipmentController],
  providers: [EquipmentService],
  migrations: { '0159_equipment_core': equipmentCore },
};
