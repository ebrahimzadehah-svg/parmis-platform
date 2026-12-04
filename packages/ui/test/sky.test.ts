import { describe, expect, it } from 'vitest';
import { moonLitPath, moonPhase } from '../src';

/* The moon of the module header (the owner, 1405/09/14): its phase on known dates, and the shape of its lit part. */
describe('moon phase', () => {
  it('new moon of the solar eclipse, 8 April 2024 18:21 UTC: nothing lit', () => {
    const p = moonPhase(new Date(Date.UTC(2024, 3, 8, 18, 21)));
    expect(p.name).toBe('new');
    expect(p.illumination).toBeLessThan(0.02);
  });
  it('full moon of 23 April 2024 23:49 UTC: all lit', () => {
    const p = moonPhase(new Date(Date.UTC(2024, 3, 23, 23, 49)));
    expect(p.name).toBe('full');
    expect(p.illumination).toBeGreaterThan(0.98);
  });
  it('first quarter of 15 April 2024 19:13 UTC: half lit and growing; last quarter of 1 May 2024 11:27 UTC: half lit and shrinking', () => {
    const fq = moonPhase(new Date(Date.UTC(2024, 3, 15, 19, 13)));
    expect(fq.name).toBe('first-quarter'); expect(fq.waxing).toBe(true); expect(Math.abs(fq.illumination - 0.5)).toBeLessThan(0.06);
    const lq = moonPhase(new Date(Date.UTC(2024, 4, 1, 11, 27)));
    expect(lq.name).toBe('last-quarter'); expect(lq.waxing).toBe(false); expect(Math.abs(lq.illumination - 0.5)).toBeLessThan(0.06);
  });
  it('the lit part: a waxing crescent bows to the right, a waning one to the left; at the quarters the terminator is straight', () => {
    expect(moonLitPath(0.1, 10, 10, 8)).toMatch(/^M10\.00,2\.00A8\.00,8\.00 0 0 1 10\.00,18\.00A[\d.]+,8\.00 0 0 0 10\.00,2\.00Z$/);
    expect(moonLitPath(0.9, 10, 10, 8)).toMatch(/^M10\.00,2\.00A8\.00,8\.00 0 0 0 10\.00,18\.00A[\d.]+,8\.00 0 0 1 10\.00,2\.00Z$/);
    expect(moonLitPath(0.25, 10, 10, 8)).toContain('A0.00,8.00');
  });
});
