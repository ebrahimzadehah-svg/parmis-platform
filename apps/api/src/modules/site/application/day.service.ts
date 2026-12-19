/* F-020 (legacy drnat.js, dr.js scwSec, drQcForms): the day of a daily report as the other modules saw it, by the
   report's nature: the inspections and nonconformities of the day (quality), the letters in and out (correspondence),
   the purchase orders approved or due and the goods received (procurement, inventory), the staged activities whose
   steps a procurement or permits report records (project controls), and the signed subcontracts with each line's
   quantity reported up to the day before (contracts lines, site's own approved reports). Read only; nothing is copied
   into the report. Each source answers what it can: a module not entitled or not registered gives an empty list. */
import { Inject, Injectable } from '@nestjs/common';
import Decimal from 'decimal.js';
import { fromBin, toBin } from '@pax/db';
import type { DailyReportContent } from '@pax/domain';
import type { RequestContext } from '@pax/shared';
import { CorrespondenceService } from '../../correspondence/public-api';
import { InventoryService } from '../../inventory/public-api';
import { ProcurementService } from '../../procurement/public-api';
import { ScheduleService } from '../../project-controls/public-api';
import { SiteDayRegistry, type DayItem } from './day-feed';
import { SiteService } from './site.service';

type Row = Record<string, any>;
const day = (v: unknown) => (v === null || v === undefined ? null : String(v).slice(0, 10));
const json = <T>(v: unknown): T => (typeof v === 'string' ? JSON.parse(v) : v) as T;
const safe = async <T>(f: () => Promise<T>, d: T): Promise<T> => { try { return await f(); } catch { return d; } };

@Injectable()
export class SiteDayService {
  constructor(
    @Inject(SiteService) private readonly site: SiteService,
    @Inject(SiteDayRegistry) private readonly registry: SiteDayRegistry,
    @Inject(CorrespondenceService) private readonly letters: CorrespondenceService,
    @Inject(ProcurementService) private readonly procurement: ProcurementService,
    @Inject(InventoryService) private readonly inventory: InventoryService,
    @Inject(ScheduleService) private readonly schedule: ScheduleService,
  ) {}

  async feed(ctx: RequestContext, reportId: string) {
    const a = await this.site.access(ctx, reportId);
    const projectId = fromBin(a.r.project_id); const date = day(a.r.report_date)!;
    const quality: DayItem[] = this.registry.quality ? await safe(() => this.registry.quality!.items(a.db, projectId, date), []) : [];
    const letters = await safe(() => this.letters.dayLetters(a.db, projectId, date), []);
    const orders = await safe(() => this.procurement.dayOrders(a.db, projectId, date), []);
    const receipts = await safe(() => this.inventory.dayReceipts(a.db, projectId, date), []);
    const staged = await safe(() => this.schedule.stagedActivities(a.db, projectId), []);
    const subs = this.registry.subcontracts ? await safe(() => this.registry.subcontracts!.ofProject(a.db, projectId), []) : [];
    /* each subcontract line's quantity in the approved reports before this day (the "done to yesterday" of legacy scwSec) */
    const done = new Map<string, Decimal>();
    if (subs.length) {
      const rows = await a.db.selectFrom('site_daily_reports').select(['content']).where('project_id', '=', toBin(projectId)).where('status', '=', 'approved').where('report_date', '<', date).execute() as Row[];
      for (const r of rows) for (const w of json<DailyReportContent>(r.content).work) {
        if (w.kind !== 'subcontract' || !w.contractId || !w.contractItem || typeof w.quantity !== 'number') continue;
        const k = `${w.contractId}:${w.contractItem}`; done.set(k, (done.get(k) ?? new Decimal(0)).plus(w.quantity));
      }
    }
    return {
      date, phase: a.r.phase as string,
      quality, letters, procurement: { orders, receipts },
      staged: staged.filter((x) => (a.r.phase === 'P' ? x.phase === 'P' : a.r.phase === 'G' ? x.phase === 'G' : false) || x.phase === null && (a.r.phase === 'P' || a.r.phase === 'G')),
      subcontracts: subs.map((c) => ({ ...c, items: c.items.map((i) => ({ ...i, doneBefore: (done.get(`${c.id}:${i.code}`) ?? new Decimal(0)).toString() })) })),
    };
  }
}
