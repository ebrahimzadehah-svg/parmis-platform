/* F-020 (legacy drnat.js): what the owning modules did on a report's day, shown in the daily report of the matching
   nature and printed with it, never typed twice and never stored in the report. Site does not import the modules that
   depend on it (quality, contracts): they fill this registry at start-up. Correspondence, procurement and inventory are
   read directly (they do not depend on site). With no source registered nothing is shown. */
import { Injectable } from '@nestjs/common';
import type { Kysely } from 'kysely';

/* one thing done that day: its kind (inspection, ncr, letter-in, letter-out, order, receipt…), reference, title, state */
export interface DayItem { kind: string; ref: string | null; title: string; state: string | null; link: string | null }
export interface DayFeedSource { items(db: Kysely<any>, projectId: string, date: string): Promise<DayItem[]> }
/* the subcontracts of a project and their lines (contracts), for the subcontractor work of a report */
export interface SubcontractLine { code: string; description: string; unit: string; quantity: string }
export interface SubcontractOf { id: string; code: string; title: string; party: string; items: SubcontractLine[] }
export interface SubcontractSource { ofProject(db: Kysely<any>, projectId: string): Promise<SubcontractOf[]> }

@Injectable()
export class SiteDayRegistry {
  quality: DayFeedSource | null = null;
  subcontracts: SubcontractSource | null = null;
  registerQuality(s: DayFeedSource) { this.quality = s; }
  registerSubcontracts(s: SubcontractSource) { this.subcontracts = s; }
}
