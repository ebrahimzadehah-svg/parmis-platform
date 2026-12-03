/* The workflow engine refuses a route it cannot run (2-1), and accepts every resolver the shipped routes use: the
   staging selftest found the line-manager resolver refused at the first leave (ADR-056) */
import { describe, expect, it } from 'vitest';
import { FORM_TEMPLATES, formRoute } from '@pax/domain';
import { validateDefinition } from '../src/modules/workflow/application/workflow.service';

const one = (resolver: string) => ({ thresholds: {}, options: { merge: true, same: true, allowSelfWhenNoOther: false }, stages: [{ key: 'a', name: 'A', kind: 'approve' as const, completion: 'one' as const, groups: [{ label: 'A', resolver }], slaDays: 2 }] });

describe('workflow definitions', () => {
  it('every shipped form route is accepted', () => {
    for (const t of FORM_TEMPLATES) if (t.approval) expect(() => validateDefinition(formRoute(t) as never), t.key).not.toThrow();
  });
  it('accepts role, user, field and line-manager resolvers; refuses anything else', () => {
    for (const r of ['role:site-supervisor', 'user:0190c0de-0000-7000-8000-000000000001', 'field:p2', 'manager-of:p', 'manager-of:p?role:site-supervisor']) expect(() => validateDefinition(one(r) as never), r).not.toThrow();
    for (const r of ['manager-of:', 'manager-of:p?user:x', 'boss:p', 'role:']) expect(() => validateDefinition(one(r) as never), r).toThrow();
  });
});
