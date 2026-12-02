/* Gate 5 on STAGING (ADR-051): an HSE incident goes from its report to its closing on the real server and database,
   by two real (synthetic) people of the demonstration ecosystem company demo-epc:
     - the safety officer (hse-officer, company-wide) reports, assesses, investigates, verifies and closes;
     - the operations manager owns the corrective action and marks it done (independent verification: the officer
       who verifies is not the one who did it).
   The report, the assessment and the investigation's first stages go through the API with the officer's own session,
   as the local suite already drives them in the page (tests/e2e-local/incident-lifecycle.spec.ts); the rest is done
   in the page. Each run leaves one closed incident titled "E2E …" in demo-epc (synthetic data, sandbox company). */
import { expect, test, type APIResponse, type Browser, type Page } from '@playwright/test';
import { demoPassword } from './demo-accounts';

test.describe.configure({ mode: 'serial' });
test.setTimeout(180_000);

const HSE = 'demo-epc.hse@example.invalid';
const OPS = 'demo-epc.ops@example.invalid';
const ORIGIN = 'https://staging.pax-parmis.fr';
const card = (page: Page) => page.locator('section[data-next-action]');
const now = (page: Page) => page.getByRole('navigation', { name: 'Where the case stands' }).locator('[aria-current="step"]');

async function signedIn(browser: Browser, email: string): Promise<Page> {
  const page = await (await browser.newContext()).newPage();
  await page.goto('/app/?lang=en');
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(demoPassword(email));
  await page.getByRole('button', { name: /^Sign in/ }).click();
  await expect(page.getByRole('navigation', { name: 'Main navigation' })).toBeVisible({ timeout: 30_000 });
  return page;
}

/* The API with the page's own session: the CSRF token the server gives the session, and the same Origin */
async function apiOf(page: Page) {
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

test('an incident on the real server: reported, assessed, investigated to its root cause, acted on by its owner, verified by another person, and closed', async ({ browser }) => {
  const officer = await signedIn(browser, HSE);
  const api = await apiOf(officer);
  const project = ((await api.get('/company-core/projects')).items as { id: string; code: string }[]).find((p) => p.code === 'EPC-01')!;
  expect(project, 'demo-epc has its project EPC-01').toBeTruthy();

  /* 1. the report: anyone tells it in a minute; it is numbered and waits for the safety officer */
  const stamp = new Date().toISOString().slice(0, 16).replace('T', ' ');
  const today = new Date().toISOString().slice(0, 10);
  const inc = await api.post(`/hse/projects/${project.id}/incidents`, {
    occurredOn: today, occurredTime: '09:40', title: `E2E clamp fell on a fitter's foot ${stamp}`, location: 'Pipe rack, level 4', description: 'A scaffold clamp fell from level 4 (staging browser test, synthetic).',
    immediateAction: 'Area barricaded', eventTypes: ['injury', 'dropped-object'], persons: [{ person: 'Fitter E2E (synthetic)', employer: 'subcontractor', employerName: 'Scaffold Co' }], potential: 'medium', photos: [], privacy: true,
  }) as { id: string; number: string };
  const B = `/hse/incidents/${inc.id}`;
  const ver = async () => ((await api.get(B)) as { version: number }).version;

  /* the real server refuses a fracture as first aid (the rule is not only in the page) */
  const fa = await api.raw('put', `${B}/persons`, { persons: [{ person: 'Fitter E2E (synthetic)', employer: 'subcontractor', injuryClass: 'first-aid', nature: 'fracture' }], expectedVersion: await ver() });
  expect(fa.status()).toBe(400);

  /* 2. assessment and the investigation's first stages, by the officer */
  await api.put(`${B}/persons`, { persons: [{ person: 'Fitter E2E (synthetic)', employer: 'subcontractor', employerName: 'Scaffold Co', injuryClass: 'medical', nature: 'fracture', bodyPart: 'Right foot' }], expectedVersion: await ver() });
  await api.put(`${B}/classification`, { actual: { environment: 0, asset: 0, operations: 0 }, potential: { people: 3, environment: 0, asset: 0, operations: 0 }, justification: null, expectedVersion: await ver() });
  await api.post(`${B}/step`, { step: 'assess', expectedVersion: await ver() });
  const me = (await api.get('/identity/sessions/current')) as { userId?: string; user?: { id: string } };
  const officerId = me.userId ?? me.user?.id;
  await api.post(`${B}/step`, { step: 'start-investigation', owner: officerId ?? null, due: today, expectedVersion: await ver() });
  await api.post(`${B}/procedure/stages/contain`, { note: null, expectedVersion: await ver(), data: { controls: ['area-barricaded', 'work-stopped'], detail: 'Area closed by the supervisor (E2E)', evidence: 'preserved', resumption: 'stopped', verifiedAt: `${today}T11:00`, onSite: true } });
  await api.post(`${B}/procedure/stages/prelim`, { note: null, expectedVersion: await ver(), data: { sequence: 'Clamp fell from level 4', sources: ['site-visit'], acts: ['line-of-fire'], permit: 'yes', jsa: 'partial', level: 'detailed' } });
  await api.put(`${B}/regulatory`, { reportable: 'no', expectedVersion: await ver() });

  /* the investigation workspace: causes are hypotheses until the safety officer validates them (as the screen saves it) */
  const save = async (change: (w: Record<string, any>) => void) => {
    const w = (await api.get(`${B}/investigation`)) as Record<string, any>;
    change(w);
    await api.put(`${B}/investigation`, {
      scope: w.scope ?? null, objectives: w.objectives ?? null, termsOfReference: w.termsOfReference ?? null, plan: w.plan ?? null, team: w.team, methods: w.methods, timeline: w.timeline,
      evidence: w.evidence.filter((e: { hidden?: boolean }) => !e.hidden).map(({ hidden, ...e }: Record<string, unknown>) => { void hidden; return e; }),
      faultTree: w.faultTree ?? [], eightD: w.eightD ?? {}, members: w.members ?? [], preliminary: w.report.preliminary ?? null,
      interviews: w.interviews.filter((i: { hidden?: boolean }) => !i.hidden).map(({ hidden, ...i }: Record<string, unknown>) => { void hidden; return i; }),
      causes: w.causes.map(({ validatedBy, validatedAt, ...c }: Record<string, unknown>) => { void validatedBy; void validatedAt; return c; }),
      barriers: w.barriers, findings: w.findings, recommendations: w.recommendations, topEvent: w.topEvent ?? null, threats: w.threats ?? [], consequences: w.consequences ?? [],
      summary: w.report.summary ?? null, conclusions: w.report.conclusions ?? null, expectedVersion: w.version,
    });
  };
  await save((w) => {
    w.methods = ['5-why'];
    w.causes = [
      { id: 'c1', level: 'direct', category: 'equipment', text: 'Clamp not secured to the tube', status: 'hypothesis', parentId: null, evidenceIds: [] },
      { id: 'c2', level: 'root', category: 'management', text: 'No toe boards required on temporary scaffolds', status: 'hypothesis', parentId: 'c1', evidenceIds: [] },
    ];
  });
  await save((w) => { for (const c of w.causes) c.status = 'validated'; });

  /* 3. in the page: the investigation is now complete-able */
  await officer.goto(`/app/?lang=en#/hse/inc/${inc.id}`);
  await expect(officer.getByRole('heading', { level: 1, name: /E2E clamp fell/ })).toBeVisible({ timeout: 30_000 });
  await expect(card(officer).getByRole('heading', { name: 'Complete the investigation' })).toBeVisible();
  await expect(card(officer)).toHaveAttribute('data-next-action', 'ready');
  await card(officer).getByTestId('next-primary').click();
  await officer.getByRole('dialog').getByRole('button', { name: 'Investigation complete' }).click();
  await expect(now(officer)).toContainText(/Actions|Close/);

  /* an action, owned by the operations manager */
  await officer.getByRole('radiogroup', { name: 'Overview' }).getByRole('radio', { name: /^Actions/ }).click();
  await officer.getByRole('button', { name: 'Add an action' }).first().click();
  const add = officer.getByRole('dialog');
  await add.getByLabel('Action', { exact: true }).fill('Fit toe boards on every level of the scaffold (E2E)');
  await add.getByLabel('Owner').selectOption({ label: 'Operations manager (synthetic)' });
  await add.getByRole('button', { name: 'Save' }).click();
  await expect(add).toBeHidden();
  await expect(card(officer).getByRole('heading', { name: 'Carry out the corrective actions' })).toBeVisible();
  /* (a safety officer manages the actions and may record "done" for the owner; here the owner does it themself) */

  /* 4. its owner, in their own session, marks it done */
  const owner = await signedIn(browser, OPS);
  await owner.goto(`/app/?lang=en#/hse/inc/${inc.id}`);
  await owner.getByRole('radiogroup', { name: 'Overview' }).getByRole('radio', { name: /^Actions/ }).click();
  await owner.getByRole('button', { name: 'Done', exact: true }).first().click();
  await owner.getByRole('dialog').getByRole('textbox').first().fill('Toe boards fitted on levels 1 to 6 (E2E)');
  await owner.getByRole('dialog').getByRole('button').filter({ hasText: /Done|Mark/ }).last().click();
  await expect(owner.getByRole('dialog')).toBeHidden();
  /* the owner cannot verify their own work */
  await expect(owner.getByRole('button', { name: 'Verify', exact: true })).toHaveCount(0);
  await owner.context().close();

  /* 5. the officer verifies it, completes the action plan and its effectiveness, and closes */
  await officer.reload();
  await expect(card(officer).getByRole('heading', { name: 'Verify the actions' })).toBeVisible({ timeout: 30_000 });
  await officer.getByRole('radiogroup', { name: 'Overview' }).getByRole('radio', { name: /^Actions/ }).click();
  await officer.getByRole('button', { name: 'Verify', exact: true }).first().click();
  await officer.getByRole('dialog').getByRole('button').filter({ hasText: /Verif/ }).last().click();
  await expect(card(officer).getByRole('heading', { name: 'Close the incident' })).toBeVisible();

  await card(officer).locator('li', { hasText: 'Earlier stages of the procedure finished' }).getByRole('button', { name: 'Open' }).click();
  const capa = officer.locator('[data-stage-sheet="capa"]');
  await expect(capa).toBeVisible();
  for (const tick of ['Each validated root cause has at least one action', 'The hierarchy of controls was considered', 'Owners agreed and dates are realistic']) await capa.getByRole('checkbox', { name: tick }).click();
  await capa.getByRole('radio', { name: 'Available' }).click();
  await capa.getByTestId('sheet-submit').click();
  await expect(officer.locator('#stage-capa').getByText('Done', { exact: true })).toBeVisible();
  await officer.locator('#stage-effect span.text-base').first().click();
  const eff = officer.locator('[data-stage-sheet="effect"]');
  await eff.getByRole('checkbox', { name: 'Site inspection' }).click();
  await eff.getByRole('radio', { name: 'Effective', exact: true }).click();
  await eff.getByLabel('Evidence').fill('Inspected levels 1 to 6: toe boards in place, no loose clamps (E2E)');
  await eff.getByRole('radio', { name: 'None' }).click();
  await eff.getByTestId('sheet-submit').click();
  await expect(officer.locator('#stage-effect').getByText('Done', { exact: true })).toBeVisible();

  await expect(card(officer)).toHaveAttribute('data-next-action', 'ready');
  await card(officer).getByTestId('next-primary').click();
  await officer.getByRole('dialog').getByRole('button', { name: 'Close the case' }).click();
  await expect(card(officer).getByRole('heading', { name: 'Incident closed' })).toBeVisible();
  await expect(now(officer)).toHaveCount(0);
  await officer.screenshot({ path: test.info().outputPath('staging-incident-closed.png'), fullPage: true });

  /* the server agrees: closed, with its history */
  const closed = (await api.get(B)) as { status: string };
  expect(closed.status).toBe('closed');
  await officer.context().close();
});
