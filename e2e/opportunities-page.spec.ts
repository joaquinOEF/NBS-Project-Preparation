import { test, expect } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { TestApi } from './helpers/testApi';

// FIND OPPORTUNITIES on the screen: from the first look to a decision. An invented funder (fakeSteps).

test.use({ locale: 'pt-BR' });
test('the coordination looks, copies a message, decides, and can take it back', async ({ page, context }) => {
  const api = new TestApi(page.request);
  test.skip(!(await api.ping()).fakeModel, 'needs the fake model');
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const tag = randomUUID().slice(0, 6), cohort = (await api.createCohort(`Editais ${tag}`)).cohort;
  await api.createCoordinator({ email: `op-${tag}@e2e.test`, password: 'pw-123456', cohortId: cohort.id });
  const m = (await api.inviteMember(cohort.id, { orgName: 'Horta do Sol', neighborhood: 'Floresta', withSession: true })).member;
  await api.seedState(m.cboStateId, { phase: 4, language: 'pt', sections: [
    { sectionId: 'org_profile', field: 'org_name', value: 'Horta do Sol' }, { sectionId: 'org_profile', field: 'mission_summary', value: 'Cuidamos de uma horta de bairro' },
    { sectionId: 'org_profile', field: 'has_cnpj', value: 'nao' }, { sectionId: 'intervention_site', field: 'site_worry', value: 'alagamento' }, { sectionId: 'intervention_site', field: 'bairro', value: 'Floresta' },
  ] });
  await page.goto(`/orchestrator?cohort=${cohort.coordinatorSlug}&view=projects`);
  await page.getByTestId('projects-go-find').click({ timeout: 30_000 });
  await page.getByTestId('opportunities-start').click();
  const card = page.getByTestId('opportunity-title').filter({ hasText: 'Edital Águas do Bairro' });
  await expect(card).toBeVisible({ timeout: 20_000 });
  await expect(page.getByTestId('opportunities-headline')).toHaveText('1 edital aberto pode servir a algum grupo');
  await expect(page.getByTestId('opportunity-when')).toContainText('Até 20 de novembro');
  await expect(page.getByTestId('opportunity-ask')).toContainText('As contas foram fechadas?');
  await page.getByTestId('opportunity-copy').click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain('Encontramos um edital que talvez sirva para vocês: Edital Águas do Bairro');
  // What did not open is said.
  await page.getByTestId('opportunities-unread').locator('summary').first().click();
  await expect(page.getByTestId('opportunities-unread')).toContainText('Fundo que não abre');
  await page.getByTestId('opportunity-going').click();
  await expect(page.getByTestId('opportunity-decision')).toContainText('Vocês marcaram que vale a pena');
  await page.reload();
  await expect(page.getByTestId('opportunity-decision')).toBeVisible({ timeout: 20_000 });
  await page.getByTestId('opportunity-undo').click();
  await page.getByTestId('opportunity-aside').click();
  await expect(page.getByTestId('opportunities-headline')).toHaveText('Nenhum edital aberto que sirva hoje');
  await expect(page.locator('details[data-testid="opportunities-aside"]')).toContainText('Deixados de lado');
  // Each look costs money: not twice on the same day.
  await page.getByTestId('opportunities-again').click();
  await expect(page.getByText('já procurou nas últimas 24 horas')).toBeVisible();
  // Nobody else's network.
  expect((await page.request.put(`/api/cohort/${cohort.coordinatorSlug}/opportunities/nope/decision`, { data: { is: 'going' } })).status()).toBe(404);
  await page.setViewportSize({ width: 360, height: 740 });
  for (const font of ['Poppins', 'Verdana, DejaVu Sans']) {
    await page.addStyleTag({ content: `* { font-family: ${font} !important }` });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), font).toBeLessThanOrEqual(0);
  }
});
