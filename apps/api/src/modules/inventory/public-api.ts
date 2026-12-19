/* What other modules may use of inventory: the service (procurement's receipts post through it) */
export { InventoryService } from './application/inventory.service';
/* INV-x: the units of items kept by unit (cable drums) and their reservations, read and reserved by work fronts (WF-3) */
export { UnitsService, type UnitView, type LineUnits, type TraceEnd } from './application/units.service';
