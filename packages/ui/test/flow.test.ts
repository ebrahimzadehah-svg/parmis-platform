import { describe, expect, it } from 'vitest';
import { branchPath } from '../src';

/* The branch diagram (ADR-081, the owner's details of 1405/09/14): one trunk, wide even arcs, a straight middle. */
describe('branch diagram geometry', () => {
  it('the middle branch runs straight from the root to its tile', () => {
    expect(branchPath(100, 150, 260, 400, 150, 60)).toBe('M100.0,150.0H400.0');
  });
  it('every branch leaves on one line and turns into the same trunk in two equal quarter arcs', () => {
    const up = branchPath(100, 150, 260, 400, 30, 60);
    const down = branchPath(100, 150, 260, 400, 270, 60);
    for (const d of [up, down]) expect(d.startsWith('M100.0,150.0H200.0A60.0,60.0')).toBe(true);
    /* down turns clockwise then back; up the other way round */
    expect(down).toContain('A60.0,60.0 0 0 1 260.0,210.0V210.0A60.0,60.0 0 0 0 320.0,270.0H400.0');
    expect(up).toContain('A60.0,60.0 0 0 0 260.0,90.0V90.0A60.0,60.0 0 0 1 320.0,30.0H400.0');
  });
  it('a short drop gets a smaller arc into the same trunk, so it stays inside the wider one and never crosses it', () => {
    const d = branchPath(100, 150, 260, 400, 190, 60);
    expect(d).toBe('M100.0,150.0H240.0A20.0,20.0 0 0 1 260.0,170.0V170.0A20.0,20.0 0 0 0 280.0,190.0H400.0');
  });
  it('mirrored for right-to-left readers: the turns reverse', () => {
    const d = branchPath(100, 150, 260, 400, 270, 60, (x) => 600 - x);
    expect(d).toBe('M500.0,150.0H400.0A60.0,60.0 0 0 0 340.0,210.0V210.0A60.0,60.0 0 0 1 280.0,270.0H200.0');
  });
});
