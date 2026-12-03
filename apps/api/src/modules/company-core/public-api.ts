/* Public API of company-core (ARCHITECTURE_BLUEPRINT section 1). Modules check access only through these (PERMISSION_MODEL 3). */
export { AuthzService, applyScope } from './application/authz.service';
export type { RecordScope, ScopeFilter, Decision } from './application/authz-engine';
export { CompanyService, type CompanySetup } from './application/company.service';
export { PeopleDirectory, type PersonSource } from './application/people-directory';
export { StructureService } from './application/structure.service';
export { ProfileService, type EffectiveProfile } from './application/profile.service';
export { CalendarService, defaultCalendar, type CalendarPlace, type CalendarView } from './application/calendar.service';
