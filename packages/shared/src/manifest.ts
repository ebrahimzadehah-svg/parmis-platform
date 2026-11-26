/* Module manifest schema (ARCHITECTURE_BLUEPRINT section 1 item 4, CONVENTIONS section 3).
   Every module declares one; the API's module registry validates them all at boot. */
import { z } from 'zod';
import { ACTION_CLASSES } from './ai';
import { MODULE_CATALOGUE, MODULE_KINDS, isModuleId, type ModuleId } from './catalogue';

const kebab = /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/;
const semver = /^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/;
const moduleId = z.string().refine(isModuleId, { message: 'unknown module id (not in the catalogue, CONVENTIONS section 1)' });

/* <module>.<resource>.<action>, all kebab-case */
const permissionName = z.string().regex(/^[a-z][a-z0-9-]*\.[a-z][a-z0-9-]*\.[a-z][a-z0-9-]*$/, 'permission must be <module>.<resource>.<action>');
/* <module>.<entity>.<past-tense verb> */
const eventName = z.string().regex(/^[a-z][a-z0-9-]*\.[a-z][a-z0-9-]*\.[a-z][a-z0-9-]*$/, 'event must be <module>.<entity>.<verb>');
/* <module> or <module>:<feature> */
const entitlementKey = z.string().regex(/^[a-z][a-z0-9-]*(:[a-z][a-z0-9-]*)?$/, 'entitlement must be <module> or <module>:<feature>');

/* Reserved AI tool declaration (PR-02, AP-01). Tools stay empty in Phase 3. */
export const aiToolSchema = z.strictObject({
  /* <module>.<resource>.<verb>@<major> (AM-03) */
  id: z.string().regex(/^[a-z][a-z0-9-]*\.[a-z][a-z0-9-]*\.[a-z][a-z0-9-]*@\d+$/, 'tool id must be <module>.<resource>.<verb>@<major>'),
  actionClass: z.enum(ACTION_CLASSES),
  permission: permissionName,
  description: z.string().min(1),
});

export const moduleManifestSchema = z
  .strictObject({
    id: moduleId,
    version: z.string().regex(semver, 'version must be semver'),
    kind: z.enum(MODULE_KINDS),
    tablePrefix: z.string().regex(/^[a-z]+_$/),
    dependsOn: z.strictObject({
      required: z.array(moduleId).default([]),
      optional: z.array(moduleId).default([]),
    }).default({ required: [], optional: [] }),
    permissions: z.array(permissionName).default([]),
    /* Never implied by view or edit; for AI always prohibited or high-risk (PERMISSION_MODEL P-6, AI_ACTION_POLICY AP-02) */
    sensitivePermissions: z.array(permissionName).default([]),
    events: z.strictObject({
      emits: z.array(eventName).default([]),
      consumes: z.array(eventName).default([]),
    }).default({ emits: [], consumes: [] }),
    /* null = always available (platform and most shared services; S-1); otherwise the key that must be entitled */
    entitlement: entitlementKey.nullable(),
    ai: z.strictObject({ tools: z.array(aiToolSchema).default([]) }).default({ tools: [] }),
  })
  .superRefine((m, ctx) => {
    if (!isModuleId(m.id)) return;
    const entry = MODULE_CATALOGUE[m.id as ModuleId];
    if (entry.kind !== m.kind) ctx.addIssue({ code: 'custom', path: ['kind'], message: `catalogue kind for ${m.id} is ${entry.kind}` });
    if (entry.prefix !== m.tablePrefix) ctx.addIssue({ code: 'custom', path: ['tablePrefix'], message: `catalogue prefix for ${m.id} is ${entry.prefix}` });
    if (!kebab.test(m.id)) ctx.addIssue({ code: 'custom', path: ['id'], message: 'id must be kebab-case' });
    const own = (name: string) => name.split('.')[0] === m.id;
    m.permissions.forEach((p, i) => { if (!own(p)) ctx.addIssue({ code: 'custom', path: ['permissions', i], message: `permission ${p} must start with ${m.id}.` }); });
    m.sensitivePermissions.forEach((p, i) => { if (!m.permissions.includes(p)) ctx.addIssue({ code: 'custom', path: ['sensitivePermissions', i], message: `sensitive permission ${p} is not declared in permissions` }); });
    m.events.emits.forEach((e, i) => { if (!own(e)) ctx.addIssue({ code: 'custom', path: ['events', 'emits', i], message: `emitted event ${e} must start with ${m.id}.` }); });
    m.ai.tools.forEach((t, i) => {
      if (!own(t.id)) ctx.addIssue({ code: 'custom', path: ['ai', 'tools', i, 'id'], message: `tool ${t.id} must start with ${m.id}.` });
      if (!m.permissions.includes(t.permission)) {
        ctx.addIssue({ code: 'custom', path: ['ai', 'tools', i, 'permission'], message: `tool permission ${t.permission} must be declared by ${m.id}` });
      }
    });
    if (m.entitlement !== null && m.entitlement.split(':')[0] !== m.id && m.id !== 'ai') {
      ctx.addIssue({ code: 'custom', path: ['entitlement'], message: `entitlement must start with ${m.id}` });
    }
    if (m.kind === 'business' && m.entitlement === null) {
      ctx.addIssue({ code: 'custom', path: ['entitlement'], message: 'business modules are sold separately and need an entitlement' });
    }
    const self = [...m.dependsOn.required, ...m.dependsOn.optional].includes(m.id as ModuleId);
    if (self) ctx.addIssue({ code: 'custom', path: ['dependsOn'], message: 'a module cannot depend on itself' });
    const both = m.dependsOn.required.filter((d) => m.dependsOn.optional.includes(d));
    if (both.length) ctx.addIssue({ code: 'custom', path: ['dependsOn'], message: `listed as both required and optional: ${both.join(', ')}` });
  });

export type ModuleManifestInput = z.input<typeof moduleManifestSchema>;
export type ModuleManifest = z.output<typeof moduleManifestSchema>;

export const defineManifest = (m: ModuleManifestInput): ModuleManifestInput => m;
