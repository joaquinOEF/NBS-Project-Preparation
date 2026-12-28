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

// The coordination works in Portuguese; one step below switches to English.
test.use({ locale: 'pt-BR' });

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

    // In English every label the platform writes is English: the review, the table and why a row is open.
    await page.evaluate(() => (window as any).localStorage.setItem('i18nextLng', 'en'));
    await page.reload();
    await page.getByTestId('view-projects').click();
    await expect(page.getByTestId('call-files')).toContainText('Add an application');
    await page.getByTestId('call-checks').locator('> summary').click();
    await expect(page.getByTestId('call-pending').first()).toContainText('waiting for the organisation');
    await expect(page.getByTestId('call-outcome')).not.toContainText(/organização|conferido|em aberto|Pedido ao/);
    // Amounts too: R$ 1,000 here, R$ 1.000 in Portuguese.
    await expect(page.getByTestId('call-outcome-totals')).toContainText(/R\$ \d{1,3}(,\d{3})+/);
    await expect(page.getByTestId('call-outcome-totals')).not.toContainText(/R\$ \d{1,3}\.\d{3}/);
    await page.getByTestId('call-review-open').click();
    await page.getByTestId('call-review-next').click();
    await expect(page.getByTestId('call-review-question')).toContainText('Does the Fundo Teste project go into');
    await expect(page.getByTestId('call-review-step')).not.toContainText(/Pergunt|Tem algo|já na plataforma|Próximo/);
    await page.keyboard.press('Escape');

    // A new reading that fails leaves the earlier one in reach, and says so without the technical error.
    await page.route(/\/call-files$/, async route => {
      const response = await route.fetch(); const j = await response.json();
      await route.fulfill({ response, json: { calls: j.calls.map((c: any) => ({ ...c, status: 'failed', error: 'provider 500: {"x":1}' })) } });
    });
    await page.reload();
    await page.getByTestId('view-projects').click();
    await expect(page.getByTestId('call')).toHaveAttribute('data-status', 'failed');
    await expect(page.getByTestId('call')).toContainText('The earlier reading still stands');
    await expect(page.getByTestId('call')).not.toContainText('provider 500');
    await expect(page.getByTestId('call-review-open')).toBeVisible();
    await expect(page.getByTestId('call-checks')).toBeVisible();
    await page.unrouteAll({ behavior: 'ignoreErrors' });

    // Removing the call removes its files, its reading and every answer.
    expect((await page.request.delete(`${base}/${callId}`)).ok()).toBe(true);
    expect((await (await page.request.get(base)).json()).calls).toHaveLength(0);
    expect((await page.request.get(`${base}/${callId}/review`)).status()).toBe(404);
  });

  test('corrected, added and answered: what the reports read follows, and the organisation sees none of it', async ({ page }) => {
    const api = new TestApi(page.request);
    test.skip(!(await api.ping()).fakeModel, 'needs the fake model');
    const cohort = (await api.createCohort(`Rede ${randomUUID().slice(0, 6)}`)).cohort;
    await api.createCoordinator({ email: `edital-${randomUUID()}@e2e.test`, password: 'pw-123456', cohortId: cohort.id });
    const aurora = (await api.inviteMember(cohort.id, { orgName: 'Associação Aurora', neighborhood: 'Centro', withSession: true })).member;
    const ventos = (await api.inviteMember(cohort.id, { orgName: 'Instituto Quatro Ventos', neighborhood: 'Centro', withSession: true })).member;
    const base = `/api/cohort/${cohort.coordinatorSlug}/call-files`;
    const callId = (await (await page.request.post(base, { multipart: { label: 'Fundo Teste', files: upload('candidatura.txt', SHEET) } })).json()).call.id;
    const status = async () => (await (await page.request.get(base)).json()).calls[0];
    await expect.poll(async () => (await status()).status, { timeout: 30_000 }).toBe('ready');

    const review = async () => (await (await page.request.get(`${base}/${callId}/review`)).json());
    const outcome = async () => (await (await page.request.get(`${base}/${callId}/outcome`)).json()).outcome;
    const correct = (data: any) => page.request.put(`${base}/${callId}/corrections`, { data });
    const key = (await review()).screens.find((s: any) => s.title === 'Associação Aurora').key;
    const synergy = async () => (await (await page.request.get(`/api/cohort/${cohort.id}/synergies`)).json());
    const run = async () => {
      expect((await page.request.post(`/api/cohort/${cohort.id}/synergies`, { data: {} })).status()).toBe(202);
      await expect.poll(async () => (await synergy()).status, { timeout: 60_000 }).toBe('done');
    };

    // Before anybody confirms: the report names what it leaves out and why, and counts nothing.
    await run();
    let s = await synergy();
    expect(s.report.calls.rows).toHaveLength(0);
    expect(s.calls.leftOut.map((x: any) => x.why).sort()).toEqual(['unanswered', 'who', 'who']);

    // On the screen: "Tem algo errado" → another total, a part taken out, then the corrected project is confirmed.
    await page.goto(`/orchestrator?view=projects&edital=${callId}&tela=${encodeURIComponent(key)}`);
    await expect(page.getByTestId('call-review-step')).toHaveAttribute('data-key', key);
    await page.getByTestId('call-option-off').click();
    await page.getByTestId('call-fix-total').fill('750.000');
    await page.getByTestId('call-fix-part').filter({ hasText: 'Caminhão' }).getByRole('button', { name: 'tirar' }).click();
    await page.getByTestId('call-part-add').click();
    await page.getByTestId('call-new-part').getByLabel('Nome da parte').fill('Horta comunitária');
    await page.getByTestId('call-fix-save').click();
    await expect(page.getByTestId('call-fixed')).toBeVisible();
    await page.getByTestId('call-option-file').click();
    await page.getByTestId('call-review-next').click();
    await expect.poll(async () => (await outcome()).totals.asked).toMatchObject({ low: 750000, high: 750000, n: 1 });
    const parts = (await review()).screens.find((x: any) => x.key === key);
    expect(parts.parts.map((x: any) => x.name)).toContain('Caminhão para coleta'); // the files still say it
    expect(parts.lined.project.items.map((x: any) => x.name)).not.toContain('Caminhão para coleta');

    // A project the reading missed, and an answer an organisation gave.
    expect((await correct({ kind: 'add', project: { memberId: 'nobody', title: 'X' } })).status()).toBe(400);
    const added = await (await correct({ kind: 'add', project: { memberId: ventos.id, title: 'Viveiro da esquina', summary: 'Um viveiro.', total: 50000, parts: [] } })).json();
    expect((await correct({ kind: 'reply', projectKey: key, point: 'Quem cuida do jardim?', answer: 'O mutirão de sábado' })).ok()).toBe(true);
    const o = await outcome();
    expect(o.totals.asked).toMatchObject({ low: 800000, n: 2 });
    expect(o.orgs.find((g: any) => g.memberId === aurora.id).replies).toMatchObject([{ answer: 'O mutirão de sábado' }]);

    // The report written before says so; run again, it carries both.
    expect((await synergy()).calls.changed).toBe(2);
    await run();
    s = await synergy();
    expect(s.calls.changed).toBe(0);
    expect(s.report.calls.rows.map((x: any) => x.title).sort()).toEqual(['Quintal que Bebe a Chuva', 'Viveiro da esquina']);
    const html = await (await page.request.get(`/api/cohort/${cohort.id}/synergies/print`)).text();
    expect(html).toContain('O que as candidaturas acrescentam');
    expect(html).toContain('corrigido pela coordenação');

    // A newer version of the file: same facts keep the answer; another amount asks again, with the correction kept.
    await page.request.post(base, { multipart: { callId, files: upload('candidatura.txt', SHEET.replace('R$ 95.000,00', 'R$ 99.000,00')) } });
    await expect.poll(async () => (await status()).status, { timeout: 30_000 }).toBe('ready');
    expect((await outcome()).orgs.find((g: any) => g.memberId === aurora.id).rows.find((r: any) => r.projectKey === key).pending.why).toBe('changed');
    expect((await review()).screens.find((x: any) => x.key === key)).toMatchObject({ changed: true, fix: { fix: { total: 750000 } } });

    // Taking the added project out is as easy as adding it.
    await correct({ kind: 'add', key: added.key });
    expect((await outcome()).orgs.some((g: any) => g.memberId === ventos.id)).toBe(false);

    // ⚠️ Nothing of it on the organisation's own page: not the session, not its folder.
    for (const url of [`/api/cbo/${aurora.cboStateId}`, `/api/cbo/${aurora.cboStateId}/export`, `/api/cbo-member/by-token/${aurora.capabilityToken}`]) {
      const r = await page.request.get(url);
      expect(r.ok(), url).toBe(true);
      expect((await r.body()).toString('utf8'), url).not.toMatch(/Fundo Teste|Quintal que Bebe/);
    }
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

  test('the overview is there as soon as the files are read, and it can be taken away', async ({ page, browser }) => {
    const api = new TestApi(page.request);
    test.skip(!(await api.ping()).fakeModel, 'needs the fake model');
    const cohort = (await api.createCohort(`Visão ${randomUUID().slice(0, 6)}`)).cohort;
    await api.createCoordinator({ email: `visao-${randomUUID()}@e2e.test`, password: 'pw-123456', cohortId: cohort.id });
    for (const orgName of ['Associação Aurora', 'Instituto Quatro Ventos']) await api.inviteMember(cohort.id, { orgName, neighborhood: 'Centro', withSession: true });
    const base = `/api/cohort/${cohort.coordinatorSlug}/call-files`;
    const text = `Projetos previstos: 9\nCada projeto apresenta: autorização de uso do terreno\n\n${SHEET.replace('- Jardim de chuva', 'Prazo: 12 meses\nPessoas: 40 moradores\nEntrega: 3 canteiros\n- Jardim de chuva')}`;
    const callId = (await (await page.request.post(base, { multipart: { label: 'Fundo Visão', files: upload('candidatura.txt', text) } })).json()).call.id;
    await expect.poll(async () => (await page.request.get(`${base}/${callId}/overview`)).status(), { timeout: 30_000 }).toBe(200);
    const { overview: o } = await (await page.request.get(`${base}/${callId}/overview?lang=en`)).json();
    expect(o).toMatchObject({ detailed: true, promised: { count: 9 }, asked: { low: 1600000, high: 1600000 } });
    expect(o.requirements[0].text).toBe('autorização de uso do terreno');
    expect(o.projects[0].details.map((d: any) => [d.kind, d.number])).toEqual([['prazo', 12], ['pessoas', 40], ['entrega', 3]]);
    expect(o.others.map((x: any) => x.orgName)).toEqual(['Instituto Quatro Ventos']);

    const xlsx = await page.request.get(`${base}/${callId}/overview.xlsx`);
    expect(xlsx.headers()['content-disposition']).toContain('projetos-fundo-visao.xlsx');
    const ExcelJS = (await import('exceljs')).default; const wb = new ExcelJS.Workbook(); await wb.xlsx.load(await xlsx.body() as any);
    expect(wb.worksheets.map(w => w.name)).toEqual(['Projetos', 'Valores por arquivo', 'Partes e orçamento', 'Prazo, pessoas, entregas', 'Pontos em aberto', 'Sobre a candidatura']);
    expect(wb.worksheets[0].rowCount).toBe(4);

    const all = await (await page.request.get(`${base}/${callId}/overview/print`)).text();
    expect(all).toContain('Quintal que Bebe a Chuva'); expect(all).toContain('Telhado vivo');
    const one = await (await page.request.get(`${base}/${callId}/overview/print?project=${encodeURIComponent(o.projects[0].key)}`)).text();
    expect(one).toContain('Quintal que Bebe a Chuva'); expect(one).not.toContain('Telhado vivo');
    expect((await page.request.get(`${base}/${callId}/overview/print?project=nada`)).status()).toBe(404);

    // The whole page as one folder: what was read, the original as it was added, no contact details.
    const zipUrl = `/api/cohort/${cohort.coordinatorSlug}/projects.zip`;
    const JSZip = (await import('jszip')).default; const got = await page.request.get(`${zipUrl}?lang=pt`);
    expect(got.headers()['content-type']).toContain('application/zip');
    const zip = await JSZip.loadAsync(await got.body());
    for (const f of ['LEIA-PRIMEIRO.html', 'projetos.xlsx', 'para-ia.md', 'organizacoes/Associacao Aurora.html', 'candidaturas/Fundo Visao/o-que-foi-lido.html']) expect(Object.keys(zip.files), f).toContain(f);
    const md = await zip.file('para-ia.md')!.async('string');
    expect(md).toContain('Quintal que Bebe a Chuva'); expect(md).toContain('pedidos, não aprovados');
    const original = zip.file('candidaturas/Fundo Visao/originais/candidatura.txt');
    if (original) expect(await original.async('string')).toBe(text);
    else expect(await zip.file('LEIA-PRIMEIRO.html')!.async('string')).toContain('candidatura.txt');
    expect(Object.keys((await JSZip.loadAsync(await (await page.request.get(`${zipUrl}?lang=en`)).body())).files)).toContain('START-HERE.html');

    // The page: the application first, nothing to answer, each project one click away.
    await page.goto('/orchestrator?view=projects');
    await expect(page.getByTestId('app-lead')).toContainText('3 projetos, R$ 1.600.000 pedidos ao todo. A candidatura prevê 9.', { timeout: 20_000 });
    await expect(page.getByTestId('app-finding-land')).toBeVisible();
    await expect(page.getByTestId('app-confirmed')).toContainText('0 de 3');
    await page.getByTestId('app-row-open').first().click();
    await expect(page.getByTestId('app-project-title')).toHaveText('Quintal que Bebe a Chuva');
    await expect(page.getByTestId('app-project')).toContainText('40 moradores');
    // Its check opens from here, on this project; closing it leaves the page where it was.
    await page.getByTestId('app-project-review').click();
    await expect(page.getByTestId('call-review-step')).toHaveAttribute('data-key', o.projects[0].reviewKey);
    await page.keyboard.press('Escape');
    await page.getByTestId('app-project-back').click();
    await expect(page.getByTestId('app-row')).toHaveCount(3);
    // The parts open and close in any order, and a closed one stays closed.
    await page.getByTestId('projects-form-toggle').click();
    await expect(page.getByTestId('projects-form-toggle')).toHaveAttribute('aria-expanded', 'false');
    await page.reload();
    await expect(page.getByTestId('projects-form-toggle')).toHaveAttribute('aria-expanded', 'false');
    await expect(page.getByTestId('projects-use-toggle')).toHaveAttribute('aria-expanded', 'true');
    // The other files of the network sit with the applications.
    await expect(page.getByTestId('projects-gather').getByTestId('network-files')).toBeVisible();
    await expect(page.getByTestId('projects-zip')).toHaveAttribute('href', new RegExp(zipUrl));
    // A second application brings the comparison, without a reload.
    await page.getByTestId('call-add').click();
    await page.getByTestId('call-label').fill('Fundo Dois');
    await page.getByTestId('call-file-input').setInputFiles(upload('outra.txt', SHEET.split('## Ficha 2')[0]));
    await expect(page.getByTestId('app-compare')).toContainText('Fundo Dois', { timeout: 30_000 });
    await expect(page.getByTestId('app-overview')).toHaveCount(2);

    // Nobody without this network's account gets any of it.
    const other = await browser.newContext();
    expect((await other.request.get(zipUrl)).ok()).toBe(false);
    for (const path of ['overview', 'overview.xlsx', 'overview/print']) expect((await other.request.get(`${base}/${callId}/${path}`)).ok(), path).toBe(false);
    await other.close();
  });
});
