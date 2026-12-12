import { describe, expect, it } from 'vitest';
import { docBody } from '../src/modules/inventory/http/inventory.controller';

/* DEF-150: the API's own check of a stock document refused the fields a receipt against an order and a return need
   (orderId, orderLineId, sourceLineId), so the service's rules were unreachable from the page; the selftest calls the
   service and the browser tests a mock, so neither saw it. The boundary is tested here. */
const W = '0193aaaa-0000-7000-8000-000000000001';
const I = '0193aaaa-0000-7000-8000-000000000002';
const L = '0193aaaa-0000-7000-8000-000000000003';
describe('inventory API: the document body', () => {
  it('takes a receipt against an order and a return naming its line', () => {
    expect(docBody.safeParse({ warehouseId: W, kind: 'receipt', docDate: '2026-12-12', orderId: L, lines: [{ itemId: I, qty: 5, orderLineId: L }] }).success).toBe(true);
    expect(docBody.safeParse({ warehouseId: W, kind: 'return-supplier', docDate: '2026-12-12', lines: [{ itemId: I, qty: 5, sourceLineId: L }] }).success).toBe(true);
  });
  it('still refuses what is not a field', () => {
    expect(docBody.safeParse({ warehouseId: W, kind: 'receipt', docDate: '2026-12-12', lines: [{ itemId: I, qty: 5, price: 3 }] }).success).toBe(false);
  });
});
