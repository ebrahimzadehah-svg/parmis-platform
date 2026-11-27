import { describe, expect, it } from 'vitest';
import { CAPABILITIES, CONTEXT_TYPES, DEV_STATUSES, MODULE_CATALOGUE, MODULE_IDS, isModuleId } from '../src/index';

describe('capability map (ADR-043)', () => {
  const ids = new Set(CAPABILITIES.map((c) => c.id));
  it('has unique ids, valid statuses and contexts, and names in three languages', () => {
    expect(ids.size).toBe(CAPABILITIES.length);
    for (const c of CAPABILITIES) {
      expect(DEV_STATUSES, c.id).toContain(c.status);
      if (c.contexts !== 'any') for (const x of c.contexts) expect(CONTEXT_TYPES, `${c.id} ${x}`).toContain(x);
      expect(c.name.en && c.name.fr && c.name.fa, c.id).toBeTruthy();
      if (c.module) expect(isModuleId(c.module), c.id).toBe(true);
    }
  });
  it('lists every software module of the catalogue (except the console HTTP shell)', () => {
    for (const m of MODULE_IDS) if (m !== 'console') expect(ids.has(m), m).toBe(true);
    expect(MODULE_CATALOGUE['power-generation'].prefix).toBe('pg_');
  });
  it('only refers to capabilities that exist', () => {
    for (const c of CAPABILITIES) {
      for (const r of [...(c.requires ?? []), ...(c.integrates ?? []), ...(c.includes ?? []), ...(c.parent ? [c.parent] : [])]) expect(ids.has(r), `${c.id} -> ${r}`).toBe(true);
    }
  });
  it('never marks anything as commercially available while nothing is released (catalogue honesty)', () => {
    /* nothing is past functional preview until a professional or specialist validation really happened (ADR-046 maturity stages) */
    expect(CAPABILITIES.filter((c) => ['professional-validation', 'specialist-validation', 'release-candidate', 'commercial'].includes(c.status))).toEqual([]);
    expect(CAPABILITIES.find((c) => c.id === 'tender')!.module).toBeUndefined(); // built last with the owner (ADR-036)
  });
});

import { FLOWS, INDUSTRIES } from '../src/index';
describe('industry solutions (ADR-043)', () => {
  const ids = new Set(CAPABILITIES.map((c) => c.id));
  it('point only at capabilities and flows that exist', () => {
    for (const i of INDUSTRIES) {
      expect(ids.has(i.suite), i.suite).toBe(true);
      if (i.template) expect(ids.has(i.template), i.template).toBe(true);
      for (const k of i.kpis) expect(ids.has(k.source), `${i.key}.${k.key} -> ${k.source}`).toBe(true);
      for (const f of i.flows) expect(FLOWS[f], f).toBeTruthy();
      expect(new Set(i.kpis.map((k) => k.key)).size).toBe(i.kpis.length);
    }
    for (const f of Object.values(FLOWS)) for (const s of f.steps) expect(ids.has(s), s).toBe(true);
  });
});
