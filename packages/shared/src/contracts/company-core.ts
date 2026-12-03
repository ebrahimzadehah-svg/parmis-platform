/* Request bodies of the company-core API (one Zod contract for API, web app and later AI tools) */
import { z } from 'zod';
import { LIFECYCLE_STAGE_KEYS, OPERATIONAL_UNIT_TYPE_KEYS, PORTFOLIO_MEMBER_KINDS, PORTFOLIO_TYPE_KEYS } from '../organization';
import { MANAGEMENT_PROFILES, PROFILED_MODULES, PROFILE_LEVELS } from '../profiles';

const uuid = z.string().regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i);
const code = z.string().trim().min(1).max(40).regex(/^[A-Za-z0-9._-]+$/);
const name = z.string().trim().min(1).max(200);
const country = z.string().regex(/^[A-Z]{2}$/);
const currency = z.string().regex(/^[A-Z]{3}$/);
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const reason = z.string().trim().min(3).max(500);
export const SCOPE_TYPES = ['company', 'legal-entity', 'org-unit', 'operational-unit', 'project', 'own'] as const;

export const updateProfileBody = z.strictObject({
  version: z.number().int().positive(),
  name: name.optional(), legalName: name.nullable().optional(), timezone: z.string().min(1).max(64).optional(),
  settings: z.strictObject({ rounding: z.enum(['half-up', 'half-even']).optional(), calendar: z.enum(['persian', 'gregorian']).optional() }).optional(),
});
export const createLegalEntityBody = z.strictObject({ name, country, currency, registrationNo: z.string().trim().max(60).optional() });
/* the identity printed on documents (AUD-002): name, name in Latin letters, registration number; country and currency stay */
export const updateLegalEntityBody = z.strictObject({ name, nameLatin: z.string().trim().max(200).nullable(), registrationNo: z.string().trim().max(60).nullable() });
export const createOrgUnitBody = z.strictObject({ legalEntityId: uuid, parentId: uuid.nullable().optional(), code, name });
export const createProjectBody = z.strictObject({ code, name, legalEntityId: uuid, orgUnitId: uuid.nullable().optional(), operationalUnitId: uuid.nullable().optional(), startDate: date.optional(), endDate: date.optional() });
/* Contract scope (PHASE6_PLAN PC-5; legacy sc.js): permits (G), engineering (E), procurement (P), construction (C).
   Sections outside the scope are hidden, never deleted; at least one of E, P and C stays in scope. */
export const CONTRACT_SCOPE = ['G', 'E', 'P', 'C'] as const;
export const contractScopeBody = z.strictObject({ scope: z.array(z.enum(CONTRACT_SCOPE)).min(1).max(4) })
  .refine((b) => b.scope.some((k) => k !== 'G'), { message: 'At least one of engineering, procurement or construction', path: ['scope'] });
export type ContractScopeBody = z.infer<typeof contractScopeBody>;
export const addProjectMemberBody = z.strictObject({ membershipId: uuid, title: z.string().trim().max(120).nullable().optional() });
export const inviteMemberBody = z.strictObject({ email: z.string().trim().email().max(254), roleKeys: z.array(z.string().min(1).max(60)).max(10).default([]) });
export const memberStatusBody = z.strictObject({ status: z.enum(['active', 'suspended']) });
export const assignRoleBody = z.strictObject({
  membershipId: uuid, roleKey: z.string().min(1).max(60),
  scope: z.strictObject({ type: z.enum(SCOPE_TYPES), id: uuid.nullable(), includeDescendants: z.boolean().optional() }),
  binding: z.enum(['fixed', 'member-of']).optional(), validTo: z.iso.datetime().nullable().optional(), reason,
});
/* Individual exception (PERMISSION_MODEL 4-2 steps 3 and 5): allow or deny one permission in one scope, for a period */
export const accessOverrideBody = z.strictObject({
  permissionKey: z.string().regex(/^[a-z][a-z0-9-]*\.[a-z][a-z0-9-]*\.[a-z][a-z0-9-]*$/).max(120), effect: z.enum(['allow', 'deny']),
  scope: z.strictObject({ type: z.enum(SCOPE_TYPES), id: uuid.nullable(), includeDescendants: z.boolean().optional() }),
  validFrom: z.iso.datetime().nullable().optional(), validTo: z.iso.datetime().nullable().optional(), reason,
});
export const revokeOverrideBody = z.strictObject({ reason });
/* Taking a role-template proposal (PERMISSION_MODEL 6-1): add the new permissions, or make the role the template again */
export const applyRoleTemplateBody = z.strictObject({ mode: z.enum(['add', 'reset']), reason });
export const switchCompanyBody = z.strictObject({ tenantId: uuid });
export const idParam = uuid;

/* ---------- operational units and portfolios (ADR-043) ---------- */

const uuidV = uuid;
const codeV = z.string().trim().min(1).max(40).regex(/^[A-Za-z0-9._\-/]+$/, 'Letters, digits, . _ - /');
const unitFields = {
  name: z.string().trim().min(1).max(200),
  type: z.enum(OPERATIONAL_UNIT_TYPE_KEYS as [string, ...string[]]),
  orgUnitId: uuidV.nullable().optional(),
  parentId: uuidV.nullable().optional(),
  lifecycleStage: z.enum(LIFECYCLE_STAGE_KEYS as [string, ...string[]]).optional(),
  status: z.enum(['active', 'inactive', 'archived']).optional(),
  country: z.string().regex(/^[A-Z]{2}$/).nullable().optional(),
  timezone: z.string().max(64).nullable().optional(),
  address: z.string().trim().max(500).nullable().optional(),
  description: z.string().trim().max(2000).nullable().optional(),
};
export const createOperationalUnitBody = z.strictObject({ code: codeV, legalEntityId: uuidV, ...unitFields });
export const updateOperationalUnitBody = z.strictObject({ ...unitFields, expectedVersion: z.number().int().min(1) });
export const projectUnitBody = z.strictObject({ operationalUnitId: uuidV.nullable() });

const portfolioFields = {
  name: z.string().trim().min(1).max(200),
  type: z.enum(PORTFOLIO_TYPE_KEYS as [string, ...string[]]),
  legalEntityId: uuidV.nullable().optional(),
  managerUserId: uuidV.nullable().optional(),
  description: z.string().trim().max(2000).nullable().optional(),
};
export const createPortfolioBody = z.strictObject({ code: codeV, ...portfolioFields });
export const updatePortfolioBody = z.strictObject({ ...portfolioFields, status: z.enum(['active', 'archived']).optional(), expectedVersion: z.number().int().min(1) });
export const portfolioMembersBody = z.strictObject({
  add: z.array(z.strictObject({ kind: z.enum(PORTFOLIO_MEMBER_KINDS), id: uuidV })).max(500).default([]),
  remove: z.array(z.strictObject({ kind: z.enum(PORTFOLIO_MEMBER_KINDS), id: uuidV })).max(500).default([]),
});
export type CreateOperationalUnitBody = z.infer<typeof createOperationalUnitBody>;
export type UpdateOperationalUnitBody = z.infer<typeof updateOperationalUnitBody>;
export type CreatePortfolioBody = z.infer<typeof createPortfolioBody>;
export type UpdatePortfolioBody = z.infer<typeof updatePortfolioBody>;
export type PortfolioMembersBody = z.infer<typeof portfolioMembersBody>;

/* ---------- management profiles (ADR-046) ---------- */
export const profileSettingBody = z.strictObject({
  module: z.enum(PROFILED_MODULES), level: z.enum(PROFILE_LEVELS), scopeId: uuid.nullable().optional(),
  profile: z.enum(MANAGEMENT_PROFILES), locked: z.boolean(), reason: z.string().trim().min(3).max(500),
});
export type ProfileSettingBody = z.infer<typeof profileSettingBody>;
export const profilePlaceQuery = z.strictObject({
  module: z.enum(PROFILED_MODULES), projectId: uuid.optional(), unitId: uuid.optional(), legalEntityId: uuid.optional(),
});

/* ---------- work calendars (ADR-047): the company's, and a site's or facility's when it differs ---------- */
const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$|^24:00$/);
export const workCalendarBody = z.strictObject({
  timeZone: z.string().min(1).max(64),
  workDays: z.array(z.number().int().min(0).max(6)).max(7),
  hours: z.array(z.strictObject({ start: hhmm, end: hhmm })).min(1).max(6),
  holidays: z.array(date).max(400),
  extraWorkdays: z.array(date).max(100),
});
export type WorkCalendarBody = z.infer<typeof workCalendarBody>;
