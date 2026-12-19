import type { EventHandler, PaxModule } from '../../kernel/module';
import { SiteService } from './application/site.service';
import { SiteExtrasService } from './application/extras.service';
import { SiteController } from './http/site.controller';
import { SiteDayRegistry } from './application/day-feed';
import { SiteDayService } from './application/day.service';
import { SiteClientReportService } from './application/client-report.service';
import { manifest } from './manifest';
import { siteCore } from './migrations/0039_site_core';
import { siteS2 } from './migrations/0040_site_s2';
import { siteDays } from './migrations/0144_site_days';
import { siteDiary } from './migrations/0153_site_diary';
import { siteMeasurement } from './migrations/0157_site_measurement';
import { siteWorkFronts } from './migrations/0175_site_work_fronts';
import { siteWorkFrontSources } from './migrations/0178_site_work_front_sources';
import { siteWorkFrontPpc } from './migrations/0179_site_work_front_ppc';
import { siteNorms } from './migrations/0182_site_norms';
import { siteCables } from './migrations/0188_site_cables';
import { siteCableTests } from './migrations/0189_site_cable_tests';
import { CablesService } from './application/cables.service';
import { WeldingService } from './application/welding.service';
import { siteWelding } from './migrations/0192_site_welding';
import { siteSteel } from './migrations/0194_site_steel';
import { siteModelLinks } from './migrations/0195_site_model_links';
import { sitePwhtNeed } from './migrations/0202_site_pwht_need';
import { siteBondedJoints } from './migrations/0203_site_bonded_joints';
import { siteCableTestEvidence } from './migrations/0204_site_cable_test_evidence';
import { siteWeldEnds } from './migrations/0206_site_weld_ends';
import { SteelService } from './application/steel.service';
import { FlangesService } from './application/flanges.service';
import { BondedService } from './application/bonded.service';
import { WorkFrontsService } from './application/work-fronts.service';
import { WorkFrontsController } from './http/work-fronts.controller';

/* the report follows its approval request */
const follow: EventHandler = async (e, c) => {
  const p = e.payload as { subject?: { module: string; type: string; id: string } };
  if (p.subject) await c.get<SiteService>(SiteService).onRequestClosed(c.ctx, p.subject);
};

export const siteModule: PaxModule = {
  manifest,
  controllers: [SiteController, WorkFrontsController],
  providers: [SiteDayRegistry, SiteDayService, SiteClientReportService, SiteService, SiteExtrasService, WorkFrontsService, CablesService, WeldingService, SteelService, FlangesService, BondedService],
  migrations: { '0039_site_core': siteCore, '0040_site_s2': siteS2, '0144_site_days': siteDays, '0153_site_diary': siteDiary, '0157_site_measurement': siteMeasurement, '0175_site_work_fronts': siteWorkFronts, '0178_site_work_front_sources': siteWorkFrontSources, '0179_site_work_front_ppc': siteWorkFrontPpc, '0182_site_norms': siteNorms, '0188_site_cables': siteCables, '0189_site_cable_tests': siteCableTests, '0192_site_welding': siteWelding, '0194_site_steel': siteSteel, '0195_site_model_links': siteModelLinks, '0202_site_pwht_need': sitePwhtNeed, '0203_site_bonded_joints': siteBondedJoints, '0204_site_cable_test_evidence': siteCableTestEvidence, '0206_site_weld_ends': siteWeldEnds },
  /* the approvers of the report's unit decide (one of them is enough); the company may change the route */
  requestTypes: [{
    key: 'site.daily-report', money: false, approvePermission: 'site.report.approve',
    template: { name: 'Daily site report', version: { thresholds: {}, options: { merge: true, same: true, allowSelfWhenNoOther: false }, stages: [
      { key: 'approver', name: 'Approver of the unit', kind: 'approve', completion: 'one', groups: [{ label: 'Approvers of the unit', resolver: 'field:approvers' }], slaDays: 1 },
    ] } },
  }],
  /* WF-1b: readiness read from engineering and the schedule, so a package is suspended or resumes without anyone opening it */
  cronTasks: [{ name: 'site.work-fronts.readiness', everyMinutes: 60, run: async (get) => { await get<WorkFrontsService>(WorkFrontsService).evaluateAll(Date.now() + 20_000); } }],
  eventHandlers: {
    'workflow.request.decided': { follow },
    'workflow.request.returned': { follow },
    'workflow.request.withdrawn': { follow },
    'workflow.request.cancelled': { follow },
  },
};
