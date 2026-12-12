import type { EventHandler, PaxModule } from '../../kernel/module';
import { EngineeringService, REVIEW_REQUEST } from './application/engineering.service';
import { EngineeringController } from './http/engineering.controller';
import { VendorService } from './application/vendor.service';
import { VendorController } from './http/vendor.controller';
import { QueryService } from './application/query.service';
import { QueryController } from './http/query.controller';
import { HandoverService } from './application/handover.service';
import { HandoverController } from './http/handover.controller';
import { DistributionService } from './application/distribution.service';
import { DistributionController } from './http/distribution.controller';
import { manifest } from './manifest';
import { engineeringCore } from './migrations/0100_engineering_core';
import { engineeringVendor } from './migrations/0111_engineering_vendor';
import { engineeringQueries } from './migrations/0113_engineering_queries';
import { engineeringHandover } from './migrations/0118_engineering_handover';
import { engineeringDeemed } from './migrations/0121_engineering_deemed';
import { engineeringVendorClient } from './migrations/0124_engineering_vendor_client';
import { engineeringMarkup } from './migrations/0127_engineering_markup';
import { engineeringTags } from './migrations/0129_engineering_tags';
import { engineeringTagClass } from './migrations/0132_engineering_tag_class';
import { engineeringTagValues } from './migrations/0135_engineering_tag_values';
import { engineeringLateSend } from './migrations/0150_engineering_late_send';
import { engineeringCreditsFreeze } from './migrations/0151_engineering_credits_freeze';
import { TagController } from './http/tag.controller';
import { TagService } from './application/tag.service';
import { engineeringDistribution } from './migrations/0123_engineering_distribution';

/* a revision follows its internal review */
const follow: EventHandler = async (e, c) => {
  const p = e.payload as { subject?: { module: string; type: string; id: string } };
  if (p.subject) await c.get<EngineeringService>(EngineeringService).onRequestClosed(c.ctx, p.subject);
};

/* Engineering and document control (ADR-089) */
export const engineeringModule: PaxModule = {
  manifest,
  controllers: [EngineeringController, VendorController, QueryController, HandoverController, DistributionController, TagController],
  providers: [EngineeringService, VendorService, QueryService, HandoverService, DistributionService, TagService],
  migrations: { '0100_engineering_core': engineeringCore, '0111_engineering_vendor': engineeringVendor, '0113_engineering_queries': engineeringQueries, '0118_engineering_handover': engineeringHandover, '0121_engineering_deemed': engineeringDeemed, '0123_engineering_distribution': engineeringDistribution, '0124_engineering_vendor_client': engineeringVendorClient, '0127_engineering_markup': engineeringMarkup, '0129_engineering_tags': engineeringTags, '0132_engineering_tag_class': engineeringTagClass, '0135_engineering_tag_values': engineeringTagValues, '0150_engineering_late_send': engineeringLateSend, '0151_engineering_credits_freeze': engineeringCreditsFreeze },
  /* the internal review: the discipline lead, then the project manager (the company may change the route) */
  requestTypes: [{
    key: REVIEW_REQUEST, money: false, approvePermission: 'engineering.document.approve',
    template: { name: 'Document review', version: { thresholds: {}, options: { merge: true, same: true, allowSelfWhenNoOther: false }, stages: [
      { key: 'lead', name: 'Discipline lead', kind: 'approve', completion: 'one', groups: [{ label: 'Engineering lead', resolver: 'role:engineering-lead' }], slaDays: 3 },
      { key: 'pm', name: 'Project manager', kind: 'approve', completion: 'one', groups: [{ label: 'Project manager', resolver: 'role:project-manager' }], slaDays: 2 },
    ] } },
  }],
  eventHandlers: {
    'workflow.request.decided': { 'engineering-revision': follow },
    'workflow.request.returned': { 'engineering-revision': follow },
    'workflow.request.withdrawn': { 'engineering-revision': follow },
    'workflow.request.cancelled': { 'engineering-revision': follow },
  },
};
