/* ADR-051: the nature of an injury sets the least outcome it allows, and the next required action follows the real
   state of the case (the facts the server checks before each step). */
import { describe, expect, it } from 'vitest';
import { belowNature, checkPersons, minClassFor, injuryNatureOf, nextAction, type NextFacts } from '../src/hse-case';

const base: NextFacts = {
  status: 'reported', investigationRequired: false, hasRootCause: false, openActions: 0, reviewRequired: false, classified: true,
  reviewed: false, investigationStarted: false, severityReviewed: false, persons: 0, unclassified: 0, natureConflicts: 0, toVerify: 0,
  formal: false, investigationMissing: [], stagesOpen: { rca: null, closure: null }, actions: { inWork: 0, toVerify: 0, toReview: 0, total: 0 },
};

describe('a fracture is never first aid', () => {
  it('recognises coded and older free-text natures', () => {
    expect(injuryNatureOf('fracture')).toBe('fracture');
    expect(injuryNatureOf('شکستگی انگشت')).toBe('fracture');
    expect(injuryNatureOf('Fracture du poignet')).toBe('fracture');
    expect(injuryNatureOf('bruise')).toBeNull();
    expect(minClassFor('loss-of-consciousness')).toBe('medical');
    expect(minClassFor('contusion')).toBeNull();
  });
  it('refuses a fracture classed as first aid, accepts it as medical or worse', () => {
    expect(belowNature({ injuryClass: 'first-aid', nature: 'fracture' })).toBe(true);
    expect(belowNature({ injuryClass: 'medical', nature: 'fracture' })).toBe(false);
    expect(belowNature({ injuryClass: 'lost-time', nature: 'شکستگی' })).toBe(false);
    expect(belowNature({ injuryClass: null, nature: 'fracture' })).toBe(false);
    const issues = checkPersons([{ id: 'a', person: 'X', employer: 'own', injuryClass: 'first-aid', nature: 'fracture' }], false);
    expect(issues).toContainEqual({ path: 'persons.0.injuryClass', code: 'nature-class' });
  });
});

describe('the next required action', () => {
  it('a new report waits for its assessment, blocked until each person has an outcome', () => {
    const n = nextAction({ ...base, persons: 2, unclassified: 1, classified: false });
    expect(n.stage).toBe('assess');
    expect(n.key).toBe('assess');
    expect(n.ready).toBe(false);
    expect(n.goto).toBe('people');
    expect(n.checklist.find((x) => x.key === 'people-outcome')).toMatchObject({ done: false, blocking: true, n: 1 });
    expect(n.stages.map((s) => s.state)).toEqual(['done', 'current', 'todo', 'todo', 'todo', 'todo']);
  });
  it('a fracture recorded as first aid blocks the assessment', () => {
    const n = nextAction({ ...base, persons: 1, natureConflicts: 1, classified: false });
    expect(n.ready).toBe(false);
    expect(n.checklist.some((x) => x.key === 'nature-class' && x.blocking)).toBe(true);
  });
  it('an unconfirmed severity is advised but does not block', () => {
    const n = nextAction({ ...base });
    expect(n.ready).toBe(true);
    expect(n.goto).toBe('classification');
  });
  it('an investigation needs its root cause and, when formal, its terms, team, report and the procedure stages', () => {
    const n = nextAction({ ...base, status: 'investigating', investigationRequired: true, investigationStarted: true, formal: true,
      investigationMissing: ['root-cause', 'team'], stagesOpen: { rca: ['containment'], closure: null } });
    expect(n.key).toBe('complete-investigation');
    expect(n.who).toBe('leader');
    expect(n.ready).toBe(false);
    expect(n.goto).toBe('causes');
    expect(n.checklist.map((x) => [x.key, x.done])).toEqual([['root-cause', false], ['terms-of-reference', true], ['team', false], ['report', true], ['procedure-stages', false]]);
  });
  it('after the investigation: actions in work, then verification, then closing', () => {
    const f = { ...base, status: 'actions' as const, investigationRequired: true, investigationStarted: true, hasRootCause: true };
    expect(nextAction({ ...f, actions: { inWork: 2, toVerify: 1, toReview: 0, total: 3 } })).toMatchObject({ stage: 'actions', key: 'finish-actions', who: 'owners', ready: false });
    expect(nextAction({ ...f, actions: { inWork: 0, toVerify: 1, toReview: 0, total: 3 } })).toMatchObject({ stage: 'verify', key: 'verify-actions', who: 'verifier', ready: false });
    const c = nextAction({ ...f, actions: { inWork: 0, toVerify: 0, toReview: 0, total: 3 } });
    expect(c).toMatchObject({ stage: 'close', key: 'close', step: 'close', ready: true });
    expect(c.stages.map((s) => s.state)).toEqual(['done', 'done', 'done', 'done', 'done', 'current']);
  });
  it('a required management review not done yet blocks the closing', () => {
    const n = nextAction({ ...base, status: 'actions', investigationRequired: true, investigationStarted: true, reviewRequired: true, reviewed: false });
    expect(n.ready).toBe(false);
    expect(n.checklist.some((x) => x.key === 'review' && x.blocking)).toBe(true);
  });
  it('a case closed without investigation marks the skipped stages', () => {
    const n = nextAction({ ...base, status: 'closed' });
    expect(n.key).toBe('closed');
    expect(n.others).toEqual(['reopen', 'archive']);
    expect(n.stages.map((s) => s.state)).toEqual(['done', 'done', 'skipped', 'skipped', 'skipped', 'done']);
  });
  it('an assessed case not requiring investigation can close, or start one', () => {
    const n = nextAction({ ...base, status: 'assessed', stagesOpen: { rca: null, closure: ['regulatory'] } });
    expect(n).toMatchObject({ key: 'close-without-investigation', step: 'close', others: ['start-investigation'], ready: false, goto: 'procedure' });
  });
});
