/* Registry of the twelve module page bodies (one file per module). */
import type { ModulePage } from '../types';
import finance from './finance';
import hr from './hr';
import companyManagement from './company-management';
import projectControls from './project-controls';
import site from './site';
import engineering from './engineering';
import procurement from './procurement';
import contracts from './contracts';
import subcontracts from './subcontracts';
import equipment from './equipment';
import hseQuality from './hse-quality';
import correspondence from './correspondence';

export const MODULE_PAGES: Record<string, ModulePage> = Object.fromEntries(
  [finance, hr, companyManagement, projectControls, site, engineering, procurement, contracts, subcontracts, equipment, hseQuality, correspondence].map((p) => [p.slug, p]),
);
