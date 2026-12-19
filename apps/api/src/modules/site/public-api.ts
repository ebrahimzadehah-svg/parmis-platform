/* Public API of site: SiteService.exposure (man-hours and leading safety counts of approved reports, for hse-quality);
   other modules react to its events (site.report.approved, site.progress.reported). */
export { SiteService } from './application/site.service';
/* F-020: the day's feed of the modules that depend on site (quality, contracts) is registered here */
export { SiteDayRegistry, type DayFeedSource, type DayItem, type SubcontractOf, type SubcontractSource } from './application/day-feed';
