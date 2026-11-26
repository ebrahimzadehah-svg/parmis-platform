/* Role templates (PERMISSION_MODEL 6). Code, versioned; copied into core_roles when a company is set up.
   Only company-admin is locked. Templates for business modules arrive with each module (Phase 6). */
import type { ScopeType } from './authz-engine';

export interface RoleTemplate {
  key: string; version: number; name: { fa: string; en: string; fr: string };
  maxScope: ScopeType; locked: boolean; assignableToExternal: boolean;
  /* explicit list, or a selector over the registry's permissions */
  permissions: (all: readonly string[], sensitive: ReadonlySet<string>) => string[];
}

const views = (all: readonly string[]) => all.filter((p) => p.endsWith('.view'));
const ofModule = (all: readonly string[], m: string) => all.filter((p) => p.startsWith(`${m}.`));

export const ROLE_TEMPLATES: readonly RoleTemplate[] = [
  {
    /* All company-core administration, including the sensitive access-management permissions.
       Not: sensitive data classes, AI permissions (PERMISSION_MODEL 15 item 2: granted explicitly, with audit). */
    key: 'company-admin', version: 1, maxScope: 'company', locked: true, assignableToExternal: false,
    name: { fa: 'مدیر شرکت', en: 'Company administrator', fr: "Administrateur de l'entreprise" },
    permissions: (all) => [...ofModule(all, 'company-core'), ...ofModule(all, 'workflow'), 'ai.policy.view'].filter((p) => all.includes(p)),
  },
  {
    key: 'executive', version: 1, maxScope: 'company', locked: false, assignableToExternal: false,
    name: { fa: 'مدیریت ارشد', en: 'Executive', fr: 'Direction' },
    permissions: (all, sensitive) => views(all).filter((p) => !sensitive.has(p) && !p.startsWith('ai.')),
  },
  {
    key: 'read-only', version: 1, maxScope: 'company', locked: false, assignableToExternal: true,
    name: { fa: 'فقط مشاهده', en: 'Read only', fr: 'Lecture seule' },
    permissions: (all, sensitive) => views(all).filter((p) => !sensitive.has(p) && !p.startsWith('ai.') && !p.startsWith('company-core.member.') && !p.startsWith('company-core.role.') && !p.startsWith('company-core.security-policy.')),
  },
  {
    key: 'project-member', version: 1, maxScope: 'project', locked: false, assignableToExternal: true,
    name: { fa: 'عضو پروژه', en: 'Project member', fr: 'Membre du projet' },
    permissions: (all) => ['company-core.project.view'].filter((p) => all.includes(p)),
  },
];
