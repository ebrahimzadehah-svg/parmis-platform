import { describe, expect, it } from 'vitest';
import { appRoot, envHome } from '../src/kernel/env';

describe('deploy paths', () => {
  it('finds the app root from the classic and the versioned layout', () => {
    expect(appRoot('/home/u/sites/staging/api/dist')).toBe('/home/u/sites/staging/api');
    expect(appRoot('/home/u/sites/staging/api/releases/20261126-1900-abc1234/dist')).toBe('/home/u/sites/staging/api');
    expect(envHome('/home/u/sites/staging/api/releases/r1/dist')).toBe('/home/u/sites/staging');
  });
});
