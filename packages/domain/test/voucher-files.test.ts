import { describe, expect, it } from 'vitest';
import { voucherFilesChange, VOUCHER_FILES_MAX } from '../src/voucher-files';

describe('voucher files (GL-12)', () => {
  it('a draft takes and gives up files freely', () => {
    expect(voucherFilesChange('draft', ['a'], ['b'], true)).toBeNull();
    expect(voucherFilesChange('checked', ['a', 'b'], [], true)).toBeNull();
  });
  it('a posted or void voucher keeps its evidence: adding is allowed, removing is not', () => {
    expect(voucherFilesChange('posted', ['a'], ['a', 'b'], true)).toBeNull();
    expect(voucherFilesChange('posted', ['a', 'b'], ['a'], true)).toBe('evidence-kept');
    expect(voucherFilesChange('void', ['a'], [], true)).toBe('evidence-kept');
  });
  it('needs the right to write vouchers, and has a limit', () => {
    expect(voucherFilesChange('draft', [], ['a'], false)).toBe('not-allowed');
    expect(voucherFilesChange('draft', [], Array.from({ length: VOUCHER_FILES_MAX + 1 }, (_, i) => String(i)), true)).toBe('too-many');
  });
});
