import { describe, expect, it } from 'vitest';
import { chainHash, redactChanges } from '../src/modules/audit/application/audit.service';

const row = (seq: number, action = 'company-core.role.assigned') => ({
  id: Buffer.alloc(16, seq), seq, occurred_at: '2026-11-26 10:00:00.000', actor_kind: 'user', actor_id: Buffer.alloc(16, 1), channel: 'ui',
  ai_interaction_id: null, action, object_module: 'company-core', object_type: 'role-assignment', object_id: null, project_id: null,
  outcome: 'success', changes: '{"role":"executive"}', request_id: 'r',
});

describe('audit chain (8-2)', () => {
  it('is deterministic and links to the previous seal', () => {
    const a = chainHash(null, [row(1), row(2)]);
    expect(chainHash(null, [row(1), row(2)]).equals(a)).toBe(true);
    expect(chainHash(a, [row(3)]).equals(chainHash(null, [row(3)]))).toBe(false);
  });
  it('detects an edited, removed or reordered row', () => {
    const a = chainHash(null, [row(1), row(2)]);
    expect(chainHash(null, [row(1), row(2, 'company-core.role.revoked')]).equals(a)).toBe(false);
    expect(chainHash(null, [row(1)]).equals(a)).toBe(false);
    expect(chainHash(null, [row(2), row(1)]).equals(a)).toBe(false);
  });
  it('drops values of keys that look like secrets, at any depth', () => {
    expect(redactChanges({ role: 'x', password: 'p', nested: { iban: 'FR76', ok: 1 } })).toEqual({ role: 'x', password: '[changed]', nested: { iban: '[changed]', ok: 1 } });
  });
});
