/* Sign-in and the API with a page's own session, shared by the staging scenarios */
import { expect, type APIResponse, type Browser, type Page } from '@playwright/test';
import { demoPassword } from './demo-accounts';

export const ORIGIN = 'https://staging.pax-parmis.fr';

export async function signedIn(browser: Browser, email: string): Promise<Page> {
  const page = await (await browser.newContext()).newPage();
  await page.goto('/app/?lang=en');
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(demoPassword(email));
  await page.getByRole('button', { name: /^Sign in/ }).click();
  await expect(page.getByRole('navigation', { name: 'Main navigation' })).toBeVisible({ timeout: 30_000 });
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
