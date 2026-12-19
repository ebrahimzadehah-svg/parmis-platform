import type { PaxModule } from '../../kernel/module';
import { InventoryService } from './application/inventory.service';
import { UnitsService } from './application/units.service';
import { InventoryController } from './http/inventory.controller';
import { manifest } from './manifest';
import { inventoryCore } from './migrations/0152_inventory_core';
import { inventoryReturns } from './migrations/0155_inventory_returns';
import { inventoryUnits } from './migrations/0185_inventory_units';
import { inventoryMaterialTrace } from './migrations/0202_inventory_material_trace';

export const inventoryModule: PaxModule = {
  manifest,
  controllers: [InventoryController],
  providers: [InventoryService, UnitsService],
  migrations: { '0152_inventory_core': inventoryCore, '0155_inventory_returns': inventoryReturns, '0185_inventory_units': inventoryUnits, '0202_inventory_material_trace': inventoryMaterialTrace },
};
