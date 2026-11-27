import { describe, expect, it } from 'vitest';
import { CONTROLS, REQUIREMENTS, STANDARDS, control, controlState, minimumFor, resolveProfile, type ProfileSetting } from '../src';

const s = (x: Partial<ProfileSetting> & Pick<ProfileSetting, 'level' | 'profile'>): ProfileSetting => ({ module: 'hse-quality', scopeId: null, locked: false, ...x });

describe('management profiles: resolution', () => {
  it('without any setting the default profile applies', () => expect(resolveProfile('hse-quality', [], {}).profile).toBe('professional'));
  it('the most specific setting wins', () => {
    const r = resolveProfile('hse-quality', [s({ level: 'company', profile: 'essentials' }), s({ level: 'project', scopeId: 'P', profile: 'enterprise' })], { projectId: 'P' });
    expect([r.profile, r.chosen.level]).toEqual(['enterprise', 'project']);
  });
  it('a lower level never goes below a minimum locked above it', () => {
    const set = [s({ level: 'legal-entity', scopeId: 'L', profile: 'professional', locked: true }), s({ level: 'project', scopeId: 'P', profile: 'essentials' })];
    const r = resolveProfile('hse-quality', set, { legalEntityId: 'L', projectId: 'P' });
    expect(r.profile).toBe('professional');
    expect(r.floors[0]).toMatchObject({ kind: 'locked', level: 'legal-entity' });
    expect(minimumFor('hse-quality', set, { legalEntityId: 'L', projectId: 'P' }, 'project', 'P')).toBe('professional');
  });
  it('a refinery needs the Enterprise profile for safety whatever the company chose; another module is not held', () => {
    const chain = { units: [{ id: 'U', type: 'refinery' as const }] };
    expect(resolveProfile('hse-quality', [s({ level: 'company', profile: 'essentials' })], chain).profile).toBe('enterprise');
    expect(resolveProfile('site', [s({ module: 'site', level: 'company', profile: 'essentials' })], chain).profile).toBe('essentials');
    expect(minimumFor('hse-quality', [], chain, 'operational-unit', 'U')).toBe('enterprise');
    expect(minimumFor('hse-quality', [], chain, 'company', null)).toBe('essentials');
  });
});

describe('management profiles: controls', () => {
  it('a mandatory control stays on in Essentials; a profile control follows the profile; a high-risk place switches it on', () => {
    expect(controlState(control('hse.investigation-before-close')!, 'essentials').active).toBe(true);
    expect(controlState(control('hse.independent-verification')!, 'essentials')).toEqual({ active: false, why: 'off' });
    expect(controlState(control('hse.independent-verification')!, 'professional').active).toBe(true);
    expect(controlState(control('hse.independent-verification')!, 'essentials', ['power-plant'])).toEqual({ active: true, why: 'high-risk' });
  });
  it('every control names requirements that exist, and every requirement names controls and standards that exist', () => {
    const req = new Set(REQUIREMENTS.map((r) => r.id)); const std = new Set(STANDARDS.map((x) => x.id)); const ctl = new Set(CONTROLS.map((c) => c.id));
    for (const c of CONTROLS) for (const r of c.requirements ?? []) expect(req.has(r), `${c.id} -> ${r}`).toBe(true);
    for (const r of REQUIREMENTS) { for (const c of r.controls) expect(ctl.has(c), `${r.id} -> ${c}`).toBe(true); for (const x of r.standards) expect(std.has(x.id), `${r.id} -> ${x.id}`).toBe(true); }
  });
  it('an implemented requirement names at least one test; a verified edition names its source and date', () => {
    for (const r of REQUIREMENTS.filter((x) => x.status !== 'planned')) expect(r.tests.length, r.id).toBeGreaterThan(0);
    for (const x of STANDARDS.filter((y) => y.verification.status === 'verified')) expect(!!x.verification.on && !!x.verification.source, x.id).toBe(true);
  });
});
