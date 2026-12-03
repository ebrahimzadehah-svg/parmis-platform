import { describe, expect, it } from 'vitest';
import { canonicalJson, checkLibraryStep, installPlan, libraryTarget, shownValidity, updateState, validityIn, type GovernanceFacts } from '../src/library';

const f = (o: Partial<GovernanceFacts>): GovernanceFacts => ({ state: 'draft', actor: 'a', actorRank: 'operator', author: 'a', reviewer: null, contentOk: true, ...o });

describe('library governance: written, reviewed by someone else, published by a third person', () => {
  it('only the author submits a draft, and only valid content', () => {
    expect(checkLibraryStep('submit', f({}))).toBeNull();
    expect(checkLibraryStep('submit', f({ actor: 'b' }))).toBe('not-allowed');
    expect(checkLibraryStep('submit', f({ contentOk: false }))).toBe('invalid-content');
    expect(checkLibraryStep('submit', f({ state: 'in-review' }))).toBe('state');
    expect(libraryTarget('submit')).toBe('in-review');
  });
  it('the author does not review their own content; a viewer does not review', () => {
    expect(checkLibraryStep('accept-review', f({ state: 'in-review', actor: 'a' }))).toBe('own-work');
    expect(checkLibraryStep('accept-review', f({ state: 'in-review', actor: 'b' }))).toBeNull();
    expect(checkLibraryStep('accept-review', f({ state: 'in-review', actor: 'b', actorRank: 'viewer' }))).toBe('not-allowed');
    expect(checkLibraryStep('return', f({ state: 'reviewed', actor: 'b' }))).toBeNull();
    expect(libraryTarget('return')).toBe('draft');
  });
  it('a third person, an owner, publishes: neither the author nor the reviewer', () => {
    const r = f({ state: 'reviewed', author: 'a', reviewer: 'b', actorRank: 'owner' });
    expect(checkLibraryStep('publish', { ...r, actor: 'a' })).toBe('own-work');
    expect(checkLibraryStep('publish', { ...r, actor: 'b' })).toBe('own-work');
    expect(checkLibraryStep('publish', { ...r, actor: 'c' })).toBeNull();
    expect(checkLibraryStep('publish', { ...r, actor: 'c', actorRank: 'operator' })).toBe('not-allowed');
    expect(checkLibraryStep('publish', { ...r, actor: 'c', state: 'in-review' })).toBe('state');
    expect(checkLibraryStep('publish', { ...r, actor: 'c', contentOk: false })).toBe('invalid-content');
  });
  it('only a published version is retired, by an owner', () => {
    expect(checkLibraryStep('retire', f({ state: 'published', actorRank: 'owner' }))).toBeNull();
    expect(checkLibraryStep('retire', f({ state: 'draft', actorRank: 'owner' }))).toBe('state');
    expect(checkLibraryStep('retire', f({ state: 'published' }))).toBe('not-allowed');
  });
});

describe('library validity: published is not confirmed; dates and reviews decide what is shown', () => {
  it('a confirmed version past its review date asks for a review; past its validity it has expired', () => {
    expect(shownValidity('specialist-confirmed', '2027-01-01', '2028-01-01', '2026-12-02')).toBe('specialist-confirmed');
    expect(shownValidity('specialist-confirmed', '2026-11-01', '2028-01-01', '2026-12-02')).toBe('review-due');
    expect(shownValidity('specialist-confirmed', '2026-11-01', '2026-11-30', '2026-12-02')).toBe('expired');
    expect(shownValidity('draft', '2026-01-01', null, '2026-12-02')).toBe('draft');
    expect(shownValidity('rejected', null, '2020-01-01', '2026-12-02')).toBe('rejected');
  });
  it('the jurisdiction\'s own review decides; another country\'s never applies (AUD-LIB-009)', () => {
    const reviews = [
      { jurisdiction: 'IR', verdict: 'confirmed' as const, reviewedOn: '2026-10-01' },
      { jurisdiction: 'FR', verdict: 'rejected' as const, reviewedOn: '2026-11-01' },
    ];
    expect(validityIn('draft', reviews, 'IR')).toMatchObject({ validity: 'specialist-confirmed', by: 'local' });
    expect(validityIn('draft', reviews, 'FR')).toMatchObject({ validity: 'rejected', by: 'local' });
    expect(validityIn('source-read', reviews, 'DE')).toMatchObject({ validity: 'source-read', by: 'base' });
  });
  it('an international review applies only where the country has none, and says it is international; a newer one does not override a local review', () => {
    const reviews = [
      { jurisdiction: 'FR', verdict: 'rejected' as const, reviewedOn: '2026-10-01' },
      { jurisdiction: 'INTL', verdict: 'confirmed' as const, reviewedOn: '2026-12-01' },
    ];
    expect(validityIn('draft', reviews, 'FR')).toMatchObject({ validity: 'rejected', by: 'local' });
    expect(validityIn('draft', reviews, 'IR')).toMatchObject({ validity: 'specialist-confirmed', by: 'international' });
    expect(validityIn('draft', reviews, null)).toMatchObject({ validity: 'specialist-confirmed', by: 'international' });
    expect(validityIn('draft', [], 'IR')).toMatchObject({ validity: 'draft', by: 'base' });
  });
  it('on the same day the review recorded later wins, whatever the order given', () => {
    const a = { jurisdiction: 'IR', verdict: 'confirmed' as const, reviewedOn: '2026-12-01', recordedAt: '2026-12-01 09:00:00.000' };
    const b = { jurisdiction: 'IR', verdict: 'rejected' as const, reviewedOn: '2026-12-01', recordedAt: '2026-12-01 10:00:00.000' };
    expect(validityIn('draft', [b, a], 'IR').validity).toBe('rejected');
    expect(validityIn('draft', [a, b], 'IR').validity).toBe('rejected');
  });
});

describe('library dependencies: the plan of an installation names what is missing', () => {
  const c = { entitledModules: new Set(['quality']), adopted: new Map([['checklist.base', 2]]), published: new Map([['checklist.base', [1, 2, 3]]]) };
  it('a module not in the subscription, or a required item outside its range, stops the installation', () => {
    const p = installPlan({ modules: ['quality', 'site'], items: [{ key: 'checklist.base', minVersion: 3 }, { key: 'checklist.other', minVersion: 1 }] }, c);
    expect(p.ok).toBe(false);
    expect(p.missingModules).toEqual(['site']);
    expect(p.missingItems.map((m) => [m.key, m.have])).toEqual([['checklist.base', 2], ['checklist.other', null]]);
  });
  it('everything in place: the plan is ok and lists what is satisfied', () => {
    const p = installPlan({ modules: ['quality'], items: [{ key: 'checklist.base', minVersion: 1, maxVersion: 2 }] }, c);
    expect(p).toMatchObject({ ok: true, satisfied: ['checklist.base'] });
  });
});

describe('library updates: nothing changes by itself', () => {
  it('a newer PAX version is offered; a customised one says so; a retired upstream says so', () => {
    expect(updateState(2, 2, false, false)).toBe('current');
    expect(updateState(2, 3, false, false)).toBe('update-available');
    expect(updateState(2, 3, true, false)).toBe('update-available-customized');
    expect(updateState(2, 3, false, true)).toBe('retired-upstream');
  });
  it('the content hash input does not depend on the order of keys', () => {
    expect(canonicalJson({ b: 1, a: [{ y: 2, x: 1 }] })).toBe(canonicalJson({ a: [{ x: 1, y: 2 }], b: 1 }));
    expect(canonicalJson({ a: 1, b: undefined })).toBe('{"a":1}');
  });
});

describe('library forms (C-2): the ready-made forms are library content that passes the form builder\'s rules', () => {
  it('every ready-made form of this build passes the content check of form@1', async () => {
    const { FORM_TEMPLATES } = await import('../src/form-templates');
    const { LIBRARY_CONTENT_CHECKS } = await import('../src/library');
    const bad = FORM_TEMPLATES.map((t) => ({ k: t.key, i: LIBRARY_CONTENT_CHECKS['form@1']!({ templateKey: t.key, definition: t.definition }) })).filter((x) => x.i.length);
    expect(bad).toEqual([]);
    expect(FORM_TEMPLATES.length).toBe(20);
  });
  it('a form for no ready-made form of the build, or with a broken field, is refused', async () => {
    const { LIBRARY_CONTENT_CHECKS } = await import('../src/library');
    expect(LIBRARY_CONTENT_CHECKS['form@1']!({ templateKey: 'nonexistent', definition: { schemaVersion: 1, fields: [{ key: 'a', type: 'text', label: { fa: 'a', en: 'a', fr: 'a' } }] } }).map((x) => x.code)).toContain('unknown-form');
    expect(LIBRARY_CONTENT_CHECKS['form@1']!({ templateKey: 'leave', definition: { schemaVersion: 1, fields: [{ key: 'Bad Key', type: 'text', label: { fa: 'a', en: 'a', fr: 'a' } }] } }).length).toBeGreaterThan(0);
  });
});

describe('form routes: the project manager signs only forms about a project (owner 1405/09/12)', () => {
  it('a company request skips the project manager; a project request keeps it; no company form is left without an approver', async () => {
    const { FORM_TEMPLATES, formRoute } = await import('../src/form-templates');
    const { resolveRoute } = await import('../src/workflow');
    const people = (r: string) => (r === 'role:requester' ? [] : [`${r}-holder`]);
    const leave = FORM_TEMPLATES.find((t) => t.key === 'leave')!;
    const company = resolveRoute(formRoute(leave), { project_id: null }, 'requester', people, ['admin']);
    const project = resolveRoute(formRoute(leave), { project_id: 'p1' }, 'requester', people, ['admin']);
    expect(company.stages.find((s) => s.key === 'pm')?.skipped).toBe('condition');
    expect(project.stages.find((s) => s.key === 'pm')?.skipped).toBeNull();
    for (const t of FORM_TEMPLATES.filter((x) => x.scope === 'either' && x.approval)) {
      const r = resolveRoute(formRoute(t), { project_id: null }, 'requester', people, ['admin']);
      expect(r.error, t.key).toBeFalsy();
      expect(r.stages.some((s) => !s.skipped && s.kind !== 'notify'), t.key).toBe(true);
    }
  });
});

describe('library procedures (C-3): the ready-made incident procedures are library content checked by the procedure engine', () => {
  it('each profile\'s procedure passes; an unknown procedure or one that drops a mandatory control is refused', async () => {
    const { hseIncidentProcedure } = await import('../src/hse-procedures');
    const { LIBRARY_CONTENT_CHECKS } = await import('../src/library');
    const check = LIBRARY_CONTENT_CHECKS['procedure@1']!;
    for (const k of ['essentials', 'professional', 'enterprise'] as const) expect(check({ procKey: `hse-quality.incident.${k}`, graph: hseIncidentProcedure(k) }), k).toEqual([]);
    expect(check({ procKey: 'quality.ncr.unknown', graph: hseIncidentProcedure('essentials') }).map((x) => x.code)).toEqual(['unknown-procedure']);
    const g = hseIncidentProcedure('essentials');
    const dropped = { ...g, nodes: g.nodes.map((n) => ({ ...n, control: undefined })) };
    expect(check({ procKey: 'hse-quality.incident.essentials', graph: dropped }).length).toBeGreaterThan(0);
  });
});

describe('library procedures (C-3): what reusable content may not hold (AUD-001 C-3 advisory)', () => {
  it('a step assigned to one company\'s person, or a transition to a step that does not exist, is refused', async () => {
    const { hseIncidentProcedure } = await import('../src/hse-procedures');
    const { LIBRARY_CONTENT_CHECKS } = await import('../src/library');
    const check = LIBRARY_CONTENT_CHECKS['procedure@1']!;
    const g = hseIncidentProcedure('essentials');
    const withPerson = { ...g, nodes: g.nodes.map((n, i) => (i === 1 ? { ...n, responsible: ['user:0193aaaa-0000-7000-8000-0000000000a1'] } : n)) };
    expect(check({ procKey: 'hse-quality.incident.essentials', graph: withPerson }).map((x) => x.code)).toContain('company-person');
    const dangling = { ...g, edges: [...g.edges, { from: g.nodes[1]!.id, to: 'no-such-step' }] };
    expect(check({ procKey: 'hse-quality.incident.essentials', graph: dangling }).map((x) => x.code)).toContain('unknown-node');
  });
});

describe('library validity in every jurisdiction case (AUD-LIB-009 verification follow-up)', () => {
  const R = (jurisdiction: string, verdict: 'confirmed' | 'rejected', reviewedOn: string) => ({ jurisdiction, verdict, reviewedOn });
  it('unknown country: the international review, labelled international; with none, the base; another country never', async () => {
    const { validityIn } = await import('../src/library');
    expect(validityIn('draft', [R('INTL', 'confirmed', '2026-11-01'), R('FR', 'rejected', '2026-11-20')], null)).toMatchObject({ validity: 'specialist-confirmed', by: 'international' });
    expect(validityIn('draft', [R('FR', 'rejected', '2026-11-20')], undefined)).toMatchObject({ validity: 'draft', by: 'base' });
  });
  it('known country: its own review; without one the international review; its rejection beats a newer international confirmation', async () => {
    const { validityIn } = await import('../src/library');
    expect(validityIn('draft', [R('IR', 'confirmed', '2026-10-01')], 'IR')).toMatchObject({ validity: 'specialist-confirmed', by: 'local' });
    expect(validityIn('draft', [R('INTL', 'confirmed', '2026-10-01')], 'IR')).toMatchObject({ validity: 'specialist-confirmed', by: 'international' });
    expect(validityIn('draft', [R('IR', 'rejected', '2026-10-01'), R('INTL', 'confirmed', '2026-12-01')], 'IR')).toMatchObject({ validity: 'rejected', by: 'local' });
  });
});

describe('library C-3b: what taking a newer version would change, and the roles it needs', () => {
  it('a procedure with a renamed step, a new step and a removed one; the roles its steps name', async () => {
    const { hseIncidentProcedure } = await import('../src/hse-procedures');
    const { libraryDiff, libraryRequiredRoles } = await import('../src/library');
    const g = hseIncidentProcedure('essentials');
    const v2 = { ...g, nodes: [...g.nodes.filter((n) => n.id !== g.nodes[2]!.id).map((n, i) => (i === 1 ? { ...n, name: { ...n.name, en: `${n.name.en} (v2)` } } : n)), { ...g.nodes[1]!, id: 'new-step', name: { en: 'New step', fr: 'Nouvelle étape', fa: 'مرحله‌ی تازه' } }] };
    const d = libraryDiff('procedure@1', { procKey: 'k', graph: g }, { procKey: 'k', graph: v2 });
    expect(d.added.map((x) => x.id)).toEqual(['new-step']);
    expect(d.removed.map((x) => x.id)).toEqual([g.nodes[2]!.id]);
    expect(d.changed.map((x) => x.id)).toEqual([g.nodes[1]!.id]);
    const roles = libraryRequiredRoles('procedure@1', { procKey: 'k', graph: g });
    expect(roles.length).toBeGreaterThan(0);
    expect(roles.every((r) => /^[a-z][a-z-]*$/.test(r))).toBe(true);
  });
  it('a form: fields by key; nothing changed gives an empty diff', async () => {
    const { FORM_TEMPLATES } = await import('../src/form-templates');
    const { libraryDiff } = await import('../src/library');
    const t = FORM_TEMPLATES.find((x) => x.key === 'leave')!;
    expect(libraryDiff('form@1', { templateKey: 'leave', definition: t.definition }, { templateKey: 'leave', definition: t.definition })).toEqual({ added: [], removed: [], changed: [] });
    const more = { ...t.definition, fields: [...t.definition.fields, { key: 'extra', type: 'text', label: { fa: 'ب', en: 'b', fr: 'b' } }] };
    expect(libraryDiff('form@1', { templateKey: 'leave', definition: t.definition }, { templateKey: 'leave', definition: more }).added).toEqual([{ id: 'extra', label: { fa: 'ب', en: 'b', fr: 'b' } }]);
  });
});
