/* Regression tests of console defects (docs/quality/DEFECT_REGISTER.md), so a fixed defect stays fixed (ADR-051, gate 4). */
import { expect, test } from '@playwright/test';

/* DEF-015: a page that fails to draw is contained in its own frame: the menu stays, and another page opens normally */
test('DEF-015: a page that fails to draw does not blank the console; the menu still works', async ({ page }) => {
  /* the system page receives data it cannot draw (an empty object instead of its health report) */
  await page.route('**/v1/console/system**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{}' }));
  await page.route('**/v1/platform/health**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{}' }));
  await page.goto('/?lang=en#/system');
  await expect(page.locator('[data-boundary="failed"]')).toBeVisible();
  await expect(page.getByRole('button', { name: /try again/i })).toBeVisible();
  const nav = page.getByRole('navigation').first();
  await expect(nav).toBeVisible();
  /* leaving the page starts the next one afresh */
  await page.goto('/?lang=en#/companies');
  await expect(page.locator('[data-boundary="failed"]')).toHaveCount(0);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
});

/* DEF-016: the evidence page never presents automated checks or PAX's own reading as a specialist's review */
const EVIDENCE = {
  generatedAt: '2026-12-02T10:00:00.000Z', commit: 'fixture', branch: 'main', dirty: false, durationS: 1,
  unit: { total: 2, passed: 2, files: 1, byModule: { 'hse-quality': { total: 2, passed: 2 } }, failures: [] },
  browser: [{ label: 'web', environment: 'local synthetic', total: 1, passed: 1, failed: 0, tests: [{ title: 't', file: 'incident.spec.ts', status: 'passed', ms: 1, module: 'hse-quality' }] }],
  selftest: null,
  defects: { total: 1, open: 0, openCritical: 0, items: [{ id: 'DEF-001', severity: 'high', infrastructure: false, state: 'fixed', summary: 'x' }] },
  gates: [{ no: 1, status: 'met', evidenceFa: 'x' }],
  validation: { total: 3, byGroup: { regulatory: { total: 3, draft: 1, sourceChecked: 1, tested: 1 } } },
};
test('DEF-016: the evidence page names its columns for what they are, and says none of them is a specialist review', async ({ page }) => {
  await page.route('**/qa/readiness.json', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(EVIDENCE) }));
  await page.route('**/qa/history.json', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ runs: [] }) }));
  await page.goto('/?lang=en#/readiness?view=evidence');
  const table = page.locator('table', { has: page.getByRole('columnheader', { name: 'Source read by PAX' }) });
  await expect(table).toBeVisible();
  for (const h of ['Draft', 'Source read by PAX', 'Automatic test']) await expect(table.getByRole('columnheader', { name: h, exact: true })).toBeVisible();
  await expect(page.getByText(/specialist.?s? review(ed)?$/i)).toHaveCount(0);
  await expect(page.getByText('None of these columns is a specialist\'s validation.', { exact: false })).toBeVisible();
});
