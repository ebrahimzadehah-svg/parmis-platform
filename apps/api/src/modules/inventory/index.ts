import type { PaxModule } from '../../kernel/module';
import { InventoryService } from './application/inventory.service';
import { InventoryController } from './http/inventory.controller';
import { manifest } from './manifest';
import { inventoryCore } from './migrations/0152_inventory_core';
import { inventoryReturns } from './migrations/0155_inventory_returns';

export const inventoryModule: PaxModule = {
  manifest,
  controllers: [InventoryController],
  providers: [InventoryService],
  migrations: { '0152_inventory_core': inventoryCore, '0155_inventory_returns': inventoryReturns },
};
