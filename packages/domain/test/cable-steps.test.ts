import { describe, expect, it } from 'vitest';
import { insulationVerdict, stepsBefore, testGate, testRecordGate } from '../src/cable-steps';

const rule = { minMOhm: 100, voltage: 1000 };
const steps = [{ id: 'pull', seq: 1 }, { id: 'gland', seq: 2 }, { id: 'term', seq: 3 }, { id: 'test', seq: 4 }];

describe('cable steps WF-3d (WORK-FRONTS.md §6.7, §9.5; E9, E10)', () => {
  it('§9.5 / E9: the lowest reading decides; below the project limit the test fails by itself, at the limit it passes', () => {
    expect(insulationVerdict(rule, { voltage: 1000, readings: [500, 80, 900] })).toEqual({ issue: null, pass: false, lowest: 80, result: 'fail' });
    expect(insulationVerdict(rule, { voltage: 1000, readings: [500, 100] })).toEqual({ issue: null, pass: true, lowest: 100, result: 'pass' });
    expect(insulationVerdict(rule, { voltage: 2500, readings: [99.9] }).pass).toBe(false);
  });
  it('the limit is project data: none set, no verdict; a test below the required voltage or without readings is refused', () => {
    expect(insulationVerdict(null, { voltage: 1000, readings: [500] }).issue).toBe('no-rule');
    expect(insulationVerdict({ minMOhm: 0, voltage: 500 }, { voltage: 1000, readings: [500] }).issue).toBe('no-rule');
    expect(insulationVerdict(rule, { voltage: 500, readings: [5000] })).toMatchObject({ issue: 'voltage', pass: false });
    expect(insulationVerdict(rule, { voltage: 1000, readings: [] }).issue).toBe('no-reading');
    expect(insulationVerdict(rule, { voltage: 1000, readings: [200, -1] }).issue).toBe('no-reading');
    expect(insulationVerdict(rule, { voltage: 1000, readings: [200, Number.NaN] }).issue).toBe('no-reading');
  });
  it('the steps before a step follow their order', () => {
    expect(stepsBefore(steps, 'test')).toEqual(['pull', 'gland', 'term']);
    expect(stepsBefore([...steps].reverse(), 'term')).toEqual(['pull', 'gland']);
    expect(stepsBefore(steps, 'pull')).toEqual([]);
    expect(stepsBefore([{ id: 'a', seq: 1 }, { id: 'b', seq: 1 }], 'b')).toEqual([]);
    expect(stepsBefore(steps, 'x')).toEqual([]);
  });
  it('E10: the test is ticked only for a cut cable with every earlier step done and a passing latest test', () => {
    expect(testGate({ cut: false, missing: [], latest: 'pass' })).toBe('not-cut');
    expect(testGate({ cut: true, missing: ['term'], latest: 'pass' })).toBe('steps');
    expect(testGate({ cut: true, missing: [], latest: null })).toBe('no-test');
    expect(testGate({ cut: true, missing: [], latest: 'fail' })).toBe('test-failed');
    expect(testGate({ cut: true, missing: [], latest: 'pass' })).toBeNull();
  });
  it('E10: a test is recorded only on a cut cable whose earlier steps are done', () => {
    expect(testRecordGate({ cut: false, missing: [] })).toBe('not-cut');
    expect(testRecordGate({ cut: true, missing: ['gland'] })).toBe('steps');
    expect(testRecordGate({ cut: true, missing: [] })).toBeNull();
  });
});

describe('censored insulation readings (AUD #19)', () => {
  const rule = { minMOhm: 100, voltage: 1000 };
  it('">2000" proves the least resistance met; "<50" fails; "<200" against 100 is indeterminate, never a pass', () => {
    expect(insulationVerdict(rule, { voltage: 1000, readings: [2000, 500], qualifiers: ['>', null] })).toMatchObject({ result: 'pass', pass: true });
    expect(insulationVerdict(rule, { voltage: 1000, readings: [50, 500], qualifiers: ['<', null] })).toMatchObject({ result: 'fail', pass: false });
    expect(insulationVerdict(rule, { voltage: 1000, readings: [200, 500], qualifiers: ['<', null] })).toMatchObject({ result: 'indeterminate', pass: false });
    expect(insulationVerdict(rule, { voltage: 1000, readings: [80], qualifiers: ['>'] })).toMatchObject({ result: 'indeterminate', pass: false });
  });
});

describe('the test gate and an indeterminate test (AUD #19)', () => {
  it('an indeterminate latest test does not credit the test step', () => {
    expect(testGate({ cut: true, missing: [], latest: 'indeterminate' })).toBe('test-failed');
    expect(testGate({ cut: true, missing: [], latest: 'pass' })).toBeNull();
  });
});
