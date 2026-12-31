import { test, expect } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { TestApi } from './helpers/testApi';
import { openProjects } from './helpers/projectsPage';

// THE PROJECTS PAGE — its first screen, one project's page, and the text for a funder.
// Invented organisations, the network is this test's own.

const seed = (name: string, bairro: string, lat: string, lng: string, solution: string, extra: Array<[string, string, string]> = []) => [
  ['org_profile', 'org_name', name], ['intervention_site', 'bairro', bairro], ['intervention_site', '_site_lat', lat], ['intervention_site', '_site_lng', lng],
  ['intervention_site', 'site_worry', 'alagamento'], ['intervention_site', 'land_tenure', 'private-owned'], ['intervention_site', 'site_area_m2', '300'],
  ['intervention_type', 'solution_tests_json', JSON.stringify([{ solutionId: solution, reaction: 'faz-sentido', testedAt: 'x' }])], ...extra,
].map(([sectionId, field, value]) => ({ sectionId, field, value }));

test.describe('the Projects page', () => {
  test.use({ locale: 'pt-BR' });

  test('from an empty page to a text for a funder', async ({ page, browser }) => {
    const api = new TestApi(page.request);
    test.skip(!(await api.ping()).fakeModel, 'needs the fake model');
    const tag = randomUUID().slice(0, 6);
    const cohort = (await api.createCohort(`Projetos ${tag}`)).cohort;
    await api.createCoordinator({ email: `ph-${tag}@e2e.test`, password: 'pw-123456', cohortId: cohort.id });
    const mk = async (name: string, sections: any[]) => {
      const m = (await api.inviteMember(cohort.id, { orgName: name, neighborhood: 'Floresta', withSession: true })).member;
      await api.seedState(m.cboStateId, { phase: 4, language: 'pt', sections });
      return m;
    };
    const a = await mk('Horta do Sol', seed('Horta do Sol', 'Floresta', '-30.0198', '-51.2032', 'jardins-de-chuva', [['intervention_site', 'site_story', 'Quando chove forte, a água da rua entra na horta.']]));
    await mk('Rua Verde', seed('Rua Verde', 'Floresta', '-30.0201', '-51.2040', 'jardins-de-chuva'));
    const slug = cohort.coordinatorSlug, base = `/api/cohort/${slug}`;

    await page.goto(`/orchestrator?cohort=${slug}`);
    await page.getByTestId('view-projects').click();
    await expect(page.getByTestId('projects-home-empty')).toBeVisible({ timeout: 30_000 });
    await page.getByTestId('projects-home-start').click();
    await page.getByTestId('preportfolio-generate').click();
    await expect(page.getByTestId('preportfolio-board')).toBeVisible({ timeout: 30_000 });
    // The board's group opens as a project; the back button returns to where one was.
    await page.getByTestId('preportfolio-title-0').fill('Chuva na Floresta');
    await expect(page.getByTestId('preportfolio-saving')).toHaveText('rascunho salvo', { timeout: 10_000 });
    await page.getByTestId('preportfolio-open-0').click();
    await expect(page.getByTestId('project-page-title')).toHaveText('Chuva na Floresta');
    await page.goBack();
    await expect(page.getByTestId('preportfolio-board')).toBeVisible();
    await page.getByTestId('projects-form-back').click();

    const card = page.getByTestId('projects-home-cards').getByRole('button');
    await expect(card).toHaveCount(1);
    await expect(card.getByTestId('project-tile-title')).toHaveText('Chuva na Floresta');
    await expect(card.getByTestId('tile-want')).toHaveText('Jardins de chuva (falta confirmar com todas)');
    await card.click();
    await expect(page.getByTestId('project-want')).toContainText('Quando chove forte, a água da rua entra na horta.');
    await expect(page.getByTestId('project-map')).toBeVisible();
    await expect(page.getByTestId('project-question')).toContainText('É por aí que querem começar');
    // What they answer is written down under the question, with who said it, and can be taken back.
    await page.getByTestId('project-next').getByRole('button', { name: 'Horta do Sol' }).click();
    await page.getByTestId('project-record').click();
    await page.getByTestId('note-who').fill('Rosa');
    await page.getByTestId('note-save').click();
    await expect(page.getByTestId('project-want')).toContainText('ito por eles (Rosa), anotado pela coordenação');
    await expect(page.getByTestId('project-notes')).toHaveCount(1);
    await page.getByTestId('note-saved').getByRole('button', { name: 'Desfazer' }).click();
    await expect(page.getByTestId('project-want')).not.toContainText('Rosa');
    // The whole record is one click further, in the organisation's own drawer.
    await page.getByTestId('project-next').getByRole('button', { name: 'Horta do Sol' }).click();
    await page.getByTestId('project-record').click();
    await page.getByTestId('note-record').click();
    await expect(page.getByRole('dialog')).toContainText('Horta do Sol');
    await page.keyboard.press('Escape');

    // A reload stays here, tab included.
    await page.getByTestId('project-tab-funder').click();
    await page.reload();
    await expect(page.getByTestId('project-draft')).toContainText('Chuva na Floresta', { timeout: 30_000 });
    const id = (await page.getByTestId('project-page').getAttribute('data-project'))!;
    const printed = await (await page.request.get(`${base}/project-pages/${id}/print?for=funder`)).text();
    for (const x of ['Chuva na Floresta', 'Horta do Sol', 'a água da rua']) expect(printed, x).toContain(x);
    // Asked once: one tick, for everything, and it stays.
    await expect(page.getByTestId('project-ask-share').getByRole('checkbox')).toHaveCount(2);
    await Promise.all([page.waitForResponse(x => x.url().includes('/project-consent/') && x.ok()), page.getByTestId(`may-share-${a.id}`).check()]);
    await page.reload();
    await expect(page.getByTestId('project-ask-share').getByRole('checkbox', { checked: true })).toHaveCount(1, { timeout: 30_000 });
    await page.getByTestId('project-tab-group').click();
    await page.getByTestId('project-group').getByRole('button', { name: 'Horta do Sol' }).click();
    await expect(page.getByTestId('project-sheet')).toContainText('Horta do Sol: a gente entendeu direito?');
    await expect(page.getByTestId(`may-share-${a.id}`)).toBeChecked();

    // Only this network's coordination may read or write any of it.
    expect((await page.request.put(`${base}/project-noted/${a.id}/confirm`, { data: { answer: 'other', words: '' } })).status()).toBe(400);
    const other = (await api.createCohort(`Outra ${tag}`)).cohort;
    expect((await page.request.put(`/api/cohort/${other.coordinatorSlug}/project-consent/${a.id}`, { data: {} })).ok()).toBe(false);
    const anon = await browser.newContext();
    expect((await anon.request.get(`${page.url().split('/orch')[0]}${base}/project-pages`)).ok()).toBe(false);
    await anon.close();

    // What goes on in one part goes on while another shows.
    await openProjects(page, 'use');
    await expect(page.getByTestId('projects-zip')).toBeVisible();
    await expect(page.getByTestId('preportfolio-board')).toBeHidden();
  });

  test('a phone reads a project without sideways scrolling', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    const api = new TestApi(page.request);
    const tag = randomUUID().slice(0, 6);
    const cohort = (await api.createCohort(`Telefone ${tag}`)).cohort;
    await api.createCoordinator({ email: `phm-${tag}@e2e.test`, password: 'pw-123456', cohortId: cohort.id });
    const m = (await api.inviteMember(cohort.id, { orgName: 'Associação de Moradores com um Nome Bem Comprido', neighborhood: 'Floresta', withSession: true })).member;
    await api.seedState(m.cboStateId, { phase: 4, language: 'pt', sections: seed('Associação de Moradores com um Nome Bem Comprido', 'Floresta', '-30.0198', '-51.2032', 'jardins-de-chuva') });
    const made = await page.request.post(`/api/cohort/${cohort.coordinatorSlug}/projects`, { data: { title: 'Projeto feito à mão', memberIds: [m.id] } });
    expect(made.ok()).toBe(true);
    await page.goto(`/orchestrator?cohort=${cohort.coordinatorSlug}&view=projects`);
    await page.getByTestId('projects-home-cards').getByRole('button').click({ timeout: 30_000 });
    for (const tab of ['overview', 'group', 'funder']) {
      await page.getByTestId(`project-tab-${tab}`).click({ timeout: 5_000 });
      await expect(page.getByTestId(`project-tab-${tab}`)).toHaveAttribute('aria-selected', 'true');
      // The page's own font may not load, and the one in its place is wider: the machine must not decide the result.
      for (const font of ['Poppins', 'Verdana, DejaVu Sans', 'Courier New, Liberation Mono']) {
        await page.addStyleTag({ content: `* { font-family: ${font} !important }` });
        expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), `${tab} in ${font}`).toBeLessThanOrEqual(0);
      }
      await page.addStyleTag({ content: `* { font-family: Poppins !important }` });
      if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/phone-${tab}.png` });
    }
  });
});
