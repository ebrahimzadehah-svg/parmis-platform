/* Public API of project-controls (ARCHITECTURE_BLUEPRINT section 1): nothing yet for other modules; site and contracts
   will read progress and earned value through here. */
export { SCHEDULE_ENGINE, ScheduleService } from './application/schedule.service';
/* ADR-070: the recorded costs of a legal entity's projects, read by finance for its vouchers */
export { CostFeed, type FedProjectCost } from './application/cost-feed';
/* PC-x: site and quality register how their cells are read (project controls imports neither) */
export { ProgressCellRegistry, ProgressCellService, type QualityCellSource, type SiteCellSource } from './application/progress-cells';
