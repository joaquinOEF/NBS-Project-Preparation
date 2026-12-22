import { test, expect } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { TestApi } from './helpers/testApi';

// A CALL'S FILES, THROUGH THE ROUTES AND THE SCREEN (docs/call-files.md).
//
// The reading is the fake reader's (server/services/callFileReader.ts): string
// rules over one plain layout, so everything after the model — the check, the
// line-up, the screens, the answers, the outcome, the undo — runs for real.
//
// The call, the organisations and every figure are invented. This repository
// is public and a network's real application is not ours to publish.

const SHEET = `## Ficha 1 — Associação Aurora
Subprojeto: Quintal que Bebe a Chuva
Valor total do subprojeto: R$ 800.000,00
- Jardim de chuva no pátio (180 m²): R$ 95.000,00
- Caminhão para coleta: R$ 250.000,00

## Ficha 2 — Coletivo Beira-Rio
Subprojeto: Escola de Mídia do Bairro
Valor total: R$ 300.000,00
- Equipamentos de gravação: R$ 60.000,00

## Ficha 3 — Grupo Sementeira do Vale
Subprojeto: Telhado vivo
Valor total: R$ 500.000,00
`;
const BUDGET = `Organização | Total
Associação Aurora | 900000
`;
const upload = (name: string, text: string) => ({ name, mimeType: 'text/plain', buffer: Buffer.from(text) });

test.describe("a call's files — from upload to what the answers add up to", () => {
  test('a late reply from another network never empties the list of the one that is open', async ({ page }) => {
    const api = new TestApi(page.request);
    test.skip(!(await api.ping()).fakeModel, 'needs the fake model');
    const tag = randomUUID().slice(0, 6);
    const cohort = (await api.createCohort(`Late calls ${tag}`)).cohort;
    await api.inviteMember(cohort.id, { orgName: 'Associação Aurora', neighborhood: 'Centro', withSession: true });
    await api.createCoordinator({ email: `late-calls-${tag}@e2e.test`, password: 'pw-123456' }); // no cohort = admin
    const slug = cohort.coordinatorSlug;
    const base = `/api/cohort/${slug}/call-files`;
    const callId = (await (await page.request.post(base, { multipart: { label: 'Fundo Tarde', files: upload('candidatura.txt', SHEET) } })).json()).call.id;
    await expect.poll(async () => (await (await page.request.get(base)).json()).calls.find((c: any) => c.id === callId)?.status, { timeout: 30_000 }).toBe('ready');

    // An admin's page opens on the default network, then moves to the one in the
    // link. Hold every reply that is not for this one until its list is shown.
    let release!: () => void;
    const shown = new Promise<void>(r => { release = r; });
    let held = 0, delivered = 0;
    await page.route(/\/api\/cohort\/[^/]+\/call-files$/, async route => {
      if (route.request().url().includes(`/${slug}/`)) return route.continue();
      held++;
      const response = await route.fetch();
      await shown;
      await route.fulfill({ response }).catch(() => {});
      delivered++;
    });
    await page.goto(`/orchestrator?cohort=${slug}&view=projects`);
    const list = page.getByTestId('call-files');
    await expect(list).toContainText('Fundo Tarde', { timeout: 30_000 });
    expect(held, 'the page asked for another network first').toBeGreaterThan(0);
    release();
    await expect.poll(() => delivered).toBe(held);
    await page.waitForTimeout(500);
    await expect(list).toContainText('Fundo Tarde');
  });

  test('read, reviewed one screen per project, summed only when confirmed, and undone by removing the call', async ({ page, request }) => {
    const api = new TestApi(page.request);
    test.skip(!(await api.ping()).fakeModel, 'needs the fake model');

    const cohort = (await api.createCohort(`Rede ${randomUUID().slice(0, 6)}`)).cohort;
    await api.createCoordinator({ email: `edital-${randomUUID()}@e2e.test`, password: 'pw-123456', cohortId: cohort.id });
    const slug = cohort.coordinatorSlug;
    const ids: Record<string, string> = {};
    for (const orgName of ['Associação Aurora', 'Coletivo Beira-Rio', 'Instituto Quatro Ventos']) {
      ids[orgName] = (await api.inviteMember(cohort.id, { orgName, neighborhood: 'Centro', withSession: true })).member.id;
    }
    const base = `/api/cohort/${slug}/call-files`;

    // A call needs a short name: it is what the tags carry.
    expect((await page.request.post(base, { multipart: { files: upload('candidatura.txt', SHEET) } })).status()).toBe(400);
    const up = await page.request.post(base, { multipart: { label: 'Fundo Teste', files: upload('candidatura.txt', SHEET) } });
    expect(up.status()).toBe(201);
    const callId = (await up.json()).call.id;
    const call = async () => (await (await page.request.get(base)).json()).calls.find((c: any) => c.id === callId);
    await expect.poll(async () => (await call()).status, { timeout: 30_000 }).toBe('ready');
    expect(await call()).toMatchObject({ label: 'Fundo Teste', projects: 3, missed: [], answered: 0 });

    // A second file joins the same call and is read with the first: now one project states two totals.
    await page.request.post(base, { multipart: { callId, files: upload('orcamento.txt', BUDGET) } });
    await expect.poll(async () => { const c = await call(); return c.status === 'ready' ? c.files.length : 0; }, { timeout: 30_000 }).toBe(2);

    const review = async () => (await (await page.request.get(`${base}/${callId}/review`)).json());
    let r = await review();
    expect(r.contradictions).toHaveLength(1);
    expect(r.contradictions[0].values.map((v: any) => v.amount).sort()).toEqual([800000, 900000]);
    // No organisation has a proposal on the platform yet: two are known, one is nobody the network knows.
    expect(r.screens.map((s: any) => s.kind)).toEqual(['choose', 'choose', 'who']);
    expect(r.notMentioned.map((m: any) => m.orgName)).toEqual(['Instituto Quatro Ventos']);
    const [aurora, beira, who] = r.screens;
    // Every value carries the passage it was read from.
    expect(aurora.lined.project.totals[0].source).toMatchObject({ filename: 'candidatura.txt', quote: 'Valor total do subprojeto: R$ 800.000,00' });

    // Nothing is counted before anybody answers.
    const outcome = async () => (await (await page.request.get(`${base}/${callId}/outcome`)).json()).outcome;
    expect((await outcome()).totals.asked.n).toBe(0);

    const answer = (data: any) => page.request.put(`${base}/${callId}/answers`, { data });
    expect((await answer({ key: 'not-a-screen', choice: 'file' })).status()).toBe(400);
    await answer({ key: '__file__', choice: 'high' });
    await answer({ key: aurora.key, choice: 'file' });
    await answer({ key: beira.key, choice: 'ask' });
    let o = await outcome();
    expect(o.totals.asked).toMatchObject({ low: 900000, high: 900000, n: 1 });
    expect(o.totals.natureBased).toBe(95000);
    expect(o.open).toBe(2);
    // "Ask the organisation first" puts the question itself on the list to ask.
    expect(o.orgs.find((g: any) => g.memberId === ids['Coletivo Beira-Rio']).ask).toHaveLength(1);

    // Saying who an organisation is moves its project there — and that organisation is no longer "not mentioned".
    await answer({ key: who.key, choice: 'member', memberId: ids['Instituto Quatro Ventos'] });
    r = await review();
    expect(r.notMentioned).toHaveLength(0);
    expect(r.screens.map((s: any) => s.kind)).toEqual(['choose', 'choose', 'who', 'choose']);
    expect(r.screens[3].title).toBe('Instituto Quatro Ventos');
    expect(r.answers[who.key]).toMatchObject({ choice: 'member' });
    expect(r.answers[who.key].by).toContain('@e2e.test');

    // A later call that writes the same name does not ask again.
    const second = (await (await page.request.post(base, { multipart: { label: 'Outro Fundo', files: upload('outra.txt', SHEET) } })).json()).call.id;
    await expect.poll(async () => (await (await page.request.get(base)).json()).calls.find((c: any) => c.id === second).status, { timeout: 30_000 }).toBe('ready');
    const r2 = await (await page.request.get(`${base}/${second}/review`)).json();
    expect(r2.screens.map((s: any) => s.kind)).toEqual(['choose', 'choose', 'choose']);
    expect((await page.request.delete(`${base}/${second}`)).ok()).toBe(true);

    // On the coordinator's screen: the call, its review one screen at a time, and what it adds up to.
    await page.goto('/orchestrator');
    await page.getByTestId('view-projects').click();
    await expect(page.getByTestId('call')).toHaveAttribute('data-status', 'ready');
    await expect(page.getByTestId('call-outcome-row').filter({ hasText: 'Quintal que Bebe a Chuva' })).toHaveAttribute('data-state', 'in');
    await page.getByTestId('call-review-open').click();
    await expect(page.getByTestId('call-review-step')).toHaveAttribute('data-key', '__file__');
    await expect(page.getByTestId('call-contradiction')).toHaveCount(1);
    await expect(page.getByTestId('call-option-high')).toHaveAttribute('aria-pressed', 'true'); // what was answered before
    await page.getByTestId('call-review-next').click();
    await expect(page.getByTestId('call-review-step')).toHaveAttribute('data-key', aurora.key);
    await expect(page.getByTestId('tag-call').first()).toContainText('novo · Fundo Teste');
    await page.keyboard.press('Escape');

    // Removing the call removes its files, its reading and every answer.
    expect((await page.request.delete(`${base}/${callId}`)).ok()).toBe(true);
    expect((await (await page.request.get(base)).json()).calls).toHaveLength(0);
    expect((await page.request.get(`${base}/${callId}/review`)).status()).toBe(404);
  });

  test("another network's coordinator cannot read or answer it", async ({ page, request, browser }) => {
    const api = new TestApi(page.request);
    test.skip(!(await api.ping()).fakeModel, 'needs the fake model');
    const mine = (await api.createCohort(`Rede ${randomUUID().slice(0, 6)}`)).cohort;
    await api.createCoordinator({ email: `edital-${randomUUID()}@e2e.test`, password: 'pw-123456', cohortId: mine.id });
    const callId = (await (await page.request.post(`/api/cohort/${mine.coordinatorSlug}/call-files`, { multipart: { label: 'Fundo Teste', files: upload('candidatura.txt', SHEET) } })).json()).call.id;

    const ctx = await browser.newContext();
    const other = new TestApi(ctx.request);
    const theirs = (await other.createCohort(`Rede ${randomUUID().slice(0, 6)}`)).cohort;
    await other.createCoordinator({ email: `outra-${randomUUID()}@e2e.test`, password: 'pw-123456', cohortId: theirs.id });
    expect((await ctx.request.get(`/api/cohort/${mine.coordinatorSlug}/call-files`)).ok()).toBe(false);
    expect((await ctx.request.get(`/api/cohort/${theirs.coordinatorSlug}/call-files/${callId}/review`)).status()).toBe(404);
    expect((await ctx.request.delete(`/api/cohort/${theirs.coordinatorSlug}/call-files/${callId}`)).status()).toBe(404);
    await ctx.close();
  });
});
