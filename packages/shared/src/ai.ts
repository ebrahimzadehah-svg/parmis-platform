/* PAX Intelligence action classes (AI_ACTION_POLICY section 2, ADR-021).
   Reserved in Phase 3 so module manifests can declare tools later without a schema change (AP-01).
   Ordered from least to most restrictive: a policy may only move a tool to the right. */
export const ACTION_CLASSES = ['read', 'analysis', 'draft', 'create', 'update', 'workflow', 'high-risk', 'prohibited'] as const;
export type ActionClass = (typeof ACTION_CLASSES)[number];

export const actionClassRank = (c: ActionClass): number => ACTION_CLASSES.indexOf(c);

/* A policy may tighten a tool's class, never loosen it (floor rule F-10) */
export function tighten(declared: ActionClass, requested: ActionClass): ActionClass {
  return actionClassRank(requested) >= actionClassRank(declared) ? requested : declared;
}
