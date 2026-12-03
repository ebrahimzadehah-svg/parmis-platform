/* Sign-in and the API with a page's own session, shared by the staging scenarios */
import { expect, type APIResponse, type Browser, type Page } from '@playwright/test';
import { demoPassword } from './demo-accounts';

export const ORIGIN = 'https://staging.pax-parmis.fr';

/* one sign-in per person and run: later tests reuse the session, as a person who stays signed in does. The suite then
   stays well under the server's limit of sign-in steps per address and minute (30), whatever the number of tests. */
const sessions = new Map<string, Awaited<ReturnType<import('@playwright/test').BrowserContext['storageState']>>>();

export async function signedIn(browser: Browser, email: string): Promise<Page> {
  const saved = sessions.get(email);
  if (saved) {
    const page = await (await browser.newContext({ storageState: saved })).newPage();
    await page.goto('/app/?lang=en');
    const ok = await page.getByRole('navigation', { name: 'Main navigation' }).isVisible({ timeout: 15_000 }).catch(() => false)
      || await page.getByRole('navigation', { name: 'Main navigation' }).waitFor({ timeout: 15_000 }).then(() => true).catch(() => false);
    if (ok) return page;
    sessions.delete(email);
    await page.context().close();
  }
  const page = await (await browser.newContext()).newPage();
  await page.goto('/app/?lang=en');
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(demoPassword(email));
  await page.getByRole('button', { name: /^Sign in/ }).click();
  await expect(page.getByRole('navigation', { name: 'Main navigation' })).toBeVisible({ timeout: 30_000 });
  sessions.set(email, await page.context().storageState());
  return page;
}

/* The API with the page's own session: the CSRF token the server gives the session, and the same Origin */
export async function apiOf(page: Page) {
  const s = await page.request.get('/api/v1/identity/sessions/current');
  expect(s.status()).toBe(200);
  const headers = { 'x-csrf-token': (await s.json()).csrfToken as string, origin: ORIGIN };
  const ok = async (r: Promise<APIResponse>) => { const x = await r; expect(x.ok(), `${x.status()} ${await x.text()}`).toBe(true); return x.status() === 204 ? null : x.json(); };
  return {
    get: (url: string) => ok(page.request.get(`/api/v1${url}`)),
    post: (url: string, data: unknown) => ok(page.request.post(`/api/v1${url}`, { headers, data })),
    put: (url: string, data: unknown) => ok(page.request.put(`/api/v1${url}`, { headers, data })),
    raw: (method: 'put' | 'post', url: string, data: unknown) => page.request[method](`/api/v1${url}`, { headers, data }),
  };
}
