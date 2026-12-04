/* Sign-in and the API with a page's own session, shared by the staging scenarios */
import { expect, type APIResponse, type Browser, type Page } from '@playwright/test';
import { demoPassword } from './demo-accounts';

export const ORIGIN = 'https://staging.pax-parmis.fr';

/* The hosting company's own protection (not PAX) sometimes answers a burst of requests with its block page
   ("blocked by a security enabled on the hosting account … Rate-limited"). Such a request never reached PAX, so it is
   safe to send again: the scenarios wait a minute and try once more, and say plainly when the host still blocks. */
const HOST_BLOCK = /blocked by a security enabled on the hosting account|rate-limited/i;
const HOST_WAIT_MS = 65_000;
export const isHostBlock = (status: number, body: string) => (status === 429 || status === 403 || status === 503) && HOST_BLOCK.test(body);
const hostBlockedPage = async (page: Page) => HOST_BLOCK.test(await page.content().catch(() => ''));
const hostFailure = (what: string) => new Error(`host block: the hosting company's protection refused ${what} twice, a minute apart (not a PAX failure)`);

/* one sign-in per person and run: later tests reuse the session, as a person who stays signed in does. The suite then
   stays well under the server's limit of sign-in steps per address and minute (30), whatever the number of tests. */
const sessions = new Map<string, Awaited<ReturnType<import('@playwright/test').BrowserContext['storageState']>>>();

async function openApp(page: Page) {
  await page.goto('/app/?lang=en');
  if (!(await hostBlockedPage(page))) return;
  await page.waitForTimeout(HOST_WAIT_MS);
  await page.goto('/app/?lang=en');
  if (await hostBlockedPage(page)) throw hostFailure('the application page');
}

/* every later page.goto of a scenario: the host's block page is waited out once, as at sign-in (DEF-042 class) */
function guardNavigation(page: Page): Page {
  const goto = page.goto.bind(page);
  page.goto = (async (url: string, options?: Parameters<Page['goto']>[1]) => {
    const r = await goto(url, options);
    if (!(await hostBlockedPage(page))) return r;
    await page.waitForTimeout(HOST_WAIT_MS);
    const again = await goto(url, options);
    if (await hostBlockedPage(page)) throw hostFailure(`the page ${url}`);
    return again;
  }) as Page['goto'];
  return page;
}

export async function signedIn(browser: Browser, email: string): Promise<Page> {
  return guardNavigation(await signIn(browser, email));
}

async function signIn(browser: Browser, email: string): Promise<Page> {
  const saved = sessions.get(email);
  if (saved) {
    const page = await (await browser.newContext({ storageState: saved })).newPage();
    await openApp(page);
    const ok = await page.getByRole('navigation', { name: 'Main navigation' }).isVisible({ timeout: 15_000 }).catch(() => false)
      || await page.getByRole('navigation', { name: 'Main navigation' }).waitFor({ timeout: 15_000 }).then(() => true).catch(() => false);
    if (ok) return page;
    sessions.delete(email);
    await page.context().close();
  }
  for (let attempt = 1; ; attempt++) {
    const page = await (await browser.newContext()).newPage();
    await openApp(page);
    await page.getByLabel('E-mail').fill(email);
    await page.getByLabel('Password', { exact: true }).fill(demoPassword(email));
    await page.getByRole('button', { name: /^Sign in/ }).click();
    const nav = page.getByRole('navigation', { name: 'Main navigation' });
    const ok = await nav.waitFor({ timeout: 30_000 }).then(() => true).catch(() => false);
    if (ok) { sessions.set(email, await page.context().storageState()); return page; }
    /* the sign-in answer was the host's block page (its body reaches the page as the "no answer" / error path) */
    const blocked = await hostBlockedPage(page) || await page.request.get('/api/v1/identity/sessions/current').then(async (r) => isHostBlock(r.status(), await r.text())).catch(() => false);
    if (!blocked) await expect(nav, `sign-in of ${email}`).toBeVisible({ timeout: 1 });
    await page.context().close();
    if (attempt >= 2) throw hostFailure(`the sign-in of ${email}`);
    await new Promise((r) => setTimeout(r, HOST_WAIT_MS));
  }
}

/* one request, sent again once a minute later when the host's protection (not PAX) refused it */
async function throughHost(send: () => Promise<APIResponse>, what: string): Promise<APIResponse> {
  const first = await send();
  if (!isHostBlock(first.status(), await first.text().catch(() => ''))) return first;
  await new Promise((r) => setTimeout(r, HOST_WAIT_MS));
  const second = await send();
  if (isHostBlock(second.status(), await second.text().catch(() => ''))) throw hostFailure(what);
  return second;
}

/* The API with the page's own session: the CSRF token the server gives the session, and the same Origin */
export async function apiOf(page: Page) {
  const s = await throughHost(() => page.request.get('/api/v1/identity/sessions/current'), 'the session check');
  expect(s.status()).toBe(200);
  const headers = { 'x-csrf-token': (await s.json()).csrfToken as string, origin: ORIGIN };
  const ok = async (r: Promise<APIResponse>) => { const x = await r; expect(x.ok(), `${x.status()} ${await x.text()}`).toBe(true); return x.status() === 204 ? null : x.json(); };
  return {
    get: (url: string) => ok(throughHost(() => page.request.get(`/api/v1${url}`), `GET ${url}`)),
    post: (url: string, data: unknown) => ok(throughHost(() => page.request.post(`/api/v1${url}`, { headers, data }), `POST ${url}`)),
    put: (url: string, data: unknown) => ok(throughHost(() => page.request.put(`/api/v1${url}`, { headers, data }), `PUT ${url}`)),
    raw: (method: 'put' | 'post', url: string, data: unknown) => throughHost(() => page.request[method](`/api/v1${url}`, { headers, data }), `${method.toUpperCase()} ${url}`),
  };
}
