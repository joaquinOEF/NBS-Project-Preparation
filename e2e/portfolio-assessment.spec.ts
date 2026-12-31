import { test, expect } from '@playwright/test';
import { openProjects } from './helpers/projectsPage';
import { randomUUID } from 'node:crypto';
import { TestApi } from './helpers/testApi';
import { createEmptyCboState } from '../shared/cbo-schema';
import type { PortfolioOrg } from '../shared/preportfolio';
import { assessGroup, evidenceFrom, jointEvidence, withConsent, withRecords, recordKey, cleanRecords, unitsForNames, DESTINATIONS, type AssessEvidence } from '../shared/portfolio-assessment';

// WHAT A GROUP HAS AND WHAT IT STILL NEEDS (docs/portfolio-assessment.md).
// Every organisation and figure here is invented.

const ev = (over: Partial<AssessEvidence> = {}): AssessEvidence => ({
  hazards: [{ hazard: 'flood', level: 3, source: 'SGB' }, { hazard: 'heat', level: 1, source: 'PLAC' }],
  areaM2: 100, units: null, study: null, approvals: [], cnpj: 'yes', funded: 'yes', largeBudget: 'yes', maintainer: 'yes', consent: 'yes', ...over,
});
const org = (id: string, over: Partial<PortfolioOrg> = {}, e: Partial<AssessEvidence> = {}): PortfolioOrg => ({
  memberId: id, orgName: `Org ${id.toUpperCase()}`, bairro: 'Floresta', lat: -30.02, lng: -51.2, families: ['flood'],
  solutionId: 'jardins-de-chuva', solutionLabel: 'Jardins de chuva', familiaId: 'aguas-pluviais',
  budget: { low: 40000, high: 70000 }, horizon: 'agora', horizonWhy: [], gaps: 0, visited: true, sizeMeasured: true,
  planLinks: [{ docId: 'd', title: 'Plano', passage: 'x', connection: 'y' } as any], evidence: ev(e), ...over,
});
const crit = (a: ReturnType<typeof assessGroup>, id: string) => a.criteria.find(c => c.id === id)!;
const ids = (a: ReturnType<typeof assessGroup>) => a.priorities.map(p => p.id);

test.describe('the assessment — pure', () => {
  test('a complete group has nothing pending; a fact that changes closes its step', () => {
    expect(ids(assessGroup(['a', 'b'], [org('a'), org('b')]))).toEqual([]);
    const weak = org('b', { solutionId: 'captacao-agua-da-chuva', solutionLabel: 'Captação de água da chuva' });
    const before = assessGroup(['a', 'b'], [org('a'), weak]);
    expect(crit(before, 'risco').headline).toBe('1 de 2 lugares de risco alto com solução forte');
    expect(ids(before)).toEqual(['risco']);
    expect(before.priorities[0].gap).toContain('Org B (captação de água da chuva; risco alto de inundação)');
    expect(ids(assessGroup(['a', 'b'], [org('a'), { ...weak, solutionId: 'biovaletas' }]))).toEqual([]);
  });

  test('a site with no high official class is not asked to reduce one', () => {
    const calm = org('b', { solutionId: 'hortas-urbanas' }, { hazards: [{ hazard: 'flood', level: 2, source: 'SGB' }] });
    const a = assessGroup(['a', 'b'], [org('a'), calm]);
    expect(crit(a, 'risco').state).toBe('tem');
    expect(crit(a, 'risco').notes.join(' ')).toContain('Sem risco alto no mapa oficial, no lugar marcado: Org B.');
    expect(ids(a)).not.toContain('risco');
  });

  test('not recorded is never counted as missing', () => {
    const a = assessGroup(['a', 'b'], [org('a'), org('b', {}, { cnpj: null, consent: null })]);
    const cnpj = crit(a, 'financiavel').measures.find(m => m.id === 'cnpj')!;
    expect(cnpj).toMatchObject({ have: 1, of: 2, missing: [], unknown: ['Org B'], state: 'parte' });
    expect(a.priorities.find(p => p.id === 'cnpj')!.action).toBe('Perguntar se tem CNPJ.');
    expect(ids(a), 'an unknown consent is not a refusal').not.toContain('consentimento');
    // Nobody recorded a request: the word is "not recorded".
    const permit = crit(assessGroup(['a'], [org('a', {}, { approvals: ['SMAMUS'] })]), 'municipio').measures.find(m => m.id === 'autorizacao')!;
    expect(permit.state).toBe('sem-registro');
  });

  test('a missing CNPJ names who could receive for the group', () => {
    const a = assessGroup(['a', 'b'], [org('a'), org('b', {}, { cnpj: 'no' })]);
    expect(a.priorities.find(p => p.id === 'cnpj')!.action).toBe('Combinar quem recebe o recurso pelo grupo. Com CNPJ: Org A.');
  });

  test('the destination decides what comes first, and its size is compared with its source', () => {
    const orgs = [org('a'), org('b', { planLinks: [] })];
    expect(ids(assessGroup(['a', 'b'], orgs))).toEqual(['planos']);
    const big = assessGroup(['a', 'b'], orgs, { destination: 'financiador-maior' });
    expect(ids(big)).toEqual(['escala', 'planos']);
    expect(big.priorities.map(p => p.needed)).toEqual([true, false]);
    expect(big.priorities[0].action).toContain('R$ 260.000');
    const small = assessGroup(['a', 'b'], [org('a', { budget: { low: 60000, high: 90000 } }), org('b')], { destination: 'doacao-pequena' });
    expect(small.priorities.find(p => p.id === 'recorte')!.gap).toContain('Org A');
    const city = assessGroup(['a', 'b'], orgs, { destination: 'prefeitura' });
    expect(crit(city, 'custo').state, 'nobody has told us the size the city works with').toBeNull();
    for (const d of DESTINATIONS) if (d.size) expect(d.size.source.pt.length).toBeGreaterThan(10);
  });

  test('a recorded fact closes its step, and emptying it opens the step again', () => {
    const orgs = [org('a', {}, { approvals: ['SMAMUS'], maintainer: null }), org('b', {}, { approvals: ['SMAMUS'], cnpj: 'no' })];
    const read = (records: any, o: any = {}) => assessGroup(['a', 'b'], withRecords(orgs, records), { cityContact: '', ...o });
    expect(ids(read({}))).toEqual(['contato', 'autorizacao', 'cnpj', 'manutencao']);
    expect(ids(assessGroup(['a', 'b'], orgs)), 'a line of the report has nowhere to record a contact').not.toContain('contato');
    const asked = read({ a: { permit: 'requested', upkeep: 'Mutirão mensal' } }, { cityContact: 'Secretaria do Verde' });
    expect(ids(asked)).toEqual(['autorizacao', 'resposta', 'cnpj']);
    expect(asked.priorities[0].gap).toContain('Org B');
    expect(asked.priorities[0].gap).not.toContain('Org A');
    expect(crit(asked, 'municipio').notes).toEqual(['Contato na prefeitura: Secretaria do Verde.']);
    const done = read({ a: { permit: 'given', upkeep: 'x' }, b: { permit: 'given' } }, { cityContact: 'x', receiver: 'a' });
    expect(ids(done)).toEqual([]);
    expect(crit(done, 'municipio').measures.find(m => m.id === 'autorizacao')!.state).toBe('tem');
    expect(crit(done, 'financiavel').notes).toEqual(['Recebe pelo grupo: Org A.']);
    expect(ids(read({ a: { permit: '', upkeep: '  ' } as any }))).toEqual(['contato', 'autorizacao', 'cnpj', 'manutencao']);
  });

  test('who receives: a partner closes it; a member without a CNPJ, or one that left the group, does not', () => {
    const orgs = [org('a', {}, { largeBudget: 'no' }), org('b', {}, { cnpj: 'no', largeBudget: 'no' }), org('c')];
    expect(ids(assessGroup(['a', 'b'], orgs, { receiver: 'ext:Parceira Exemplo' }))).toEqual([]);
    expect(ids(assessGroup(['a', 'b'], orgs, { receiver: 'ext:' }))).toEqual(['cnpj', 'historico']);
    const without = assessGroup(['a', 'b'], orgs, { receiver: 'b' });
    expect(ids(without)).toEqual(['cnpj', 'historico']);
    expect(without.priorities[0].gap).toContain('Definida para receber, sem CNPJ registrado: Org B.');
    expect(ids(assessGroup(['a', 'b'], orgs, { receiver: 'c' }))).toEqual(['cnpj', 'historico']);
  });

  test('an application is a line beside the reading: no state, count or step moves', () => {
    const weak = org('b', { solutionId: 'captacao-agua-da-chuva', solutionLabel: 'Captação de água da chuva' });
    const call = { label: 'Edital Exemplo', orgName: 'Org B', asked: { low: 500000, high: 500000 }, nature: [{ name: 'Biovaleta', solutionId: 'biovaletas' }], noLandDocument: true };
    const plain = assessGroup(['a', 'b'], [org('a'), weak]);
    const a = assessGroup(['a', 'b'], [org('a'), { ...weak, evidence: { ...weak.evidence!, calls: [call] } }]);
    expect(a.priorities).toEqual(plain.priorities);
    expect(a.criteria.map(c => [c.state, c.headline, c.measures])).toEqual(plain.criteria.map(c => [c.state, c.headline, c.measures]));
    expect(crit(a, 'risco').withCalls).toEqual(['Com a candidatura Edital Exemplo: Org B inclui biovaleta, solução forte para inundação.']);
    expect(crit(a, 'custo').withCalls[0]).toBe('Com a candidatura Edital Exemplo: Org B pede R$ 500.000. Pedido, ainda não aprovado, fora da soma.');
    expect(crit(a, 'municipio').withCalls[0]).toContain('sem documento de uso do terreno apresentado: Org B');
    expect(plain.criteria.every(c => c.withCalls.length === 0)).toBe(true);
  });

  test('records are cleaned, and a joint project has its own', () => {
    expect(cleanRecords({ a: { permit: 'maybe', upkeep: ' ' }, b: { permit: 'given', other: 1 }, c: null })).toEqual({ b: { permit: 'given' } });
    expect(cleanRecords('x')).toEqual({});
    const joint = org('a', { unit: { kind: 'joint', projectId: 'p1', title: 't', memberIds: ['a', 'b'], orgNames: [], points: [], background: [] } });
    expect(recordKey(joint)).toBe('project:p1');
    expect(withRecords([joint], { a: { permit: 'given' } })[0].evidence!.permit).toBeUndefined();
  });

  test('profile answers are read as stored: the label that was tapped, or the old id', () => {
    const read = (cnpj: string, biggest: string) => {
      const s = createEmptyCboState('porto-alegre');
      const set = (k: string, v: string) => { (s.sections as any).org_profile.fields[k] = { value: v, confidence: 'high', source: 'user', userEdited: false }; };
      set('has_cnpj', cnpj); set('biggest_project_budget', biggest);
      const e = evidenceFrom(s.sections, null);
      return [e.cnpj, e.largeBudget];
    };
    expect(read('Sim, temos CNPJ', 'Mais de R$ 200 mil')).toEqual(['yes', 'yes']);
    expect(read('yes', 'gt-200k')).toEqual(['yes', 'yes']);
    expect(read('Ainda não', 'R$ 10 a 50 mil')).toEqual(['no', 'no']);
    expect(read('Não temos certeza', '')).toEqual([null, null]);
  });

  test('a joint project: one member may receive for all, every member has to consent', () => {
    const e = jointEvidence(ev({ hazards: null }), [ev({ cnpj: 'no' }), ev({ hazards: [{ hazard: 'flood', level: 4, source: 'SGB' }] })]);
    expect(e.cnpj).toBe('yes');
    expect(e.hazards!.find(h => h.hazard === 'flood')!.level).toBe(4);
    const unit = org('a', { orgName: 'Org A + Org B', unit: { kind: 'joint', projectId: 'p', title: 't', memberIds: ['a', 'b'], orgNames: ['Org A', 'Org B'], points: [], background: [] } });
    expect(withConsent(unit, new Set(['a'])).evidence!.consent).toBe('no');
    expect(withConsent(unit, new Set(['a', 'b'])).evidence!.consent).toBe('yes');
    expect(unitsForNames(['Org B', 'org a', 'Outra'], [unit])).toEqual({ ids: ['a'], unknown: ['Outra'] });
  });
});

test.describe('the assessment — who receives it', () => {
  test.use({ locale: 'pt-BR' });

  test('an admin sees it and the destination survives a reload; a network coordinator never receives the evidence', async ({ page, playwright, baseURL }) => {
    const api = new TestApi(page.request);
    test.skip(!(await api.ping()).fakeModel, 'needs the fake model');
    const tag = randomUUID().slice(0, 6);
    const cohort = (await api.createCohort(`Assessment ${tag}`)).cohort;
    for (const [name, sol] of [['Horta do Sol', 'hortas-urbanas'], ['Rua Verde', 'jardins-de-chuva']]) {
      const m = (await api.inviteMember(cohort.id, { orgName: name, neighborhood: 'Floresta', withSession: true })).member;
      await api.seedState(m.cboStateId, { phase: 4, language: 'pt', sections: [
        { sectionId: 'org_profile', field: 'org_name', value: name },
        { sectionId: 'org_profile', field: 'has_cnpj', value: 'Sim, temos CNPJ' },
        { sectionId: 'intervention_site', field: 'bairro', value: 'Floresta' },
        { sectionId: 'intervention_site', field: '_site_lat', value: '-30.0198' },
        { sectionId: 'intervention_site', field: '_site_lng', value: '-51.2032' },
        { sectionId: 'intervention_site', field: 'site_worry', value: 'alagamento' },
        { sectionId: 'intervention_site', field: 'land_tenure', value: 'private-owned' },
        { sectionId: 'intervention_type', field: 'solution_tests_json', value: JSON.stringify([{ solutionId: sol, reaction: 'faz-sentido', areaM2: 120, testedAt: 'x' }]) },
      ] });
    }
    await api.createCoordinator({ email: `adm-${tag}@e2e.test`, password: 'pw-123456' }); // no cohort = admin
    await page.goto(`/orchestrator?cohort=${cohort.coordinatorSlug}`);
    const url = `/api/cohort/${cohort.coordinatorSlug}/preportfolio`;
    await page.request.post(`${url}/generate`, { data: {} });
    await page.reload();
    await openProjects(page, 'form');
    const box = page.getByTestId('assessment-0');
    await box.locator('summary').first().click({ timeout: 30_000 });
    await expect(page.getByTestId('assessment-internal-0')).toBeVisible();
    await expect(page.getByTestId('assessment-financiavel-0')).toContainText('2 de 2 com CNPJ');
    await page.getByTestId('assessment-destination-0').selectOption('financiador-maior');
    await expect(page.getByTestId('assessment-priority-escala')).toBeVisible();
    await expect(page.getByTestId('preportfolio-saving')).toHaveText('rascunho salvo', { timeout: 10_000 });

    // What was done outside the platform: recorded here, and its step goes away.
    const first = ((await (await page.request.get(url)).json()).groups[0].memberIds as string[])[0];
    await page.getByTestId('assessment-all-0').click();
    await expect(page.getByTestId('assessment-priority-manutencao')).toBeVisible();
    await page.getByTestId('assessment-record-0').locator('summary').click();
    for (const id of (await (await page.request.get(url)).json()).groups[0].memberIds) await page.getByTestId(`record-upkeep-${id}`).fill('Mutirão mensal');
    await expect(page.getByTestId('assessment-priority-manutencao')).toHaveCount(0);
    await page.getByTestId('record-receiver-0').selectOption('ext:');
    await page.getByTestId('record-partner-0').fill('Parceira Exemplo');
    await page.getByTestId('record-contact-0').fill('Secretaria do Verde');
    await expect.poll(async () => { const d = await (await page.request.get(url)).json(); return [d.records?.[first]?.upkeep, d.groups[0].receiver, d.groups[0].cityContact]; }, { timeout: 10_000 })
      .toEqual(['Mutirão mensal', 'ext:Parceira Exemplo', 'Secretaria do Verde']);
    await page.reload();
    await openProjects(page, 'form');
    await page.getByTestId('assessment-0').locator('summary').first().click({ timeout: 30_000 });
    await page.getByTestId('assessment-record-0').locator('summary').click();
    await expect(page.getByTestId('record-partner-0')).toHaveValue('Parceira Exemplo');
    await expect(page.getByTestId(`record-upkeep-${first}`)).toHaveValue('Mutirão mensal');

    // A network's own coordinator: the same board, no evidence in the reply.
    const other = await playwright.request.newContext({ baseURL });
    await new TestApi(other).createCoordinator({ email: `net-${tag}@e2e.test`, password: 'pw-123456', cohortId: cohort.id });
    const theirs = await (await other.get(url)).json();
    expect(theirs.orgs).toHaveLength(2);
    expect(theirs.orgs.some((o: any) => 'evidence' in o)).toBe(false);
    // …and saving a board that does not send the destination keeps it.
    expect('records' in theirs).toBe(false);
    await other.put(url, { data: { prefs: theirs.prefs, groups: theirs.groups.map(({ destination, receiver, cityContact, ...g }: any) => g), records: {} } });
    await other.dispose();

    const mine = await (await page.request.get(url)).json();
    expect(mine.orgs.every((o: any) => o.evidence)).toBe(true);
    expect(mine.groups[0].destination).toBe('financiador-maior');
    expect(mine.groups[0].receiver).toBe('ext:Parceira Exemplo');
    expect(mine.records[first].upkeep, 'an account that cannot see the records cannot erase them').toBe('Mutirão mensal');
    // "Gerar de novo" redoes the arrangement, never what was recorded.
    await page.request.post(`${url}/generate`, { data: {} });
    const again = await (await page.request.get(url)).json();
    expect(again.records[first].upkeep).toBe('Mutirão mensal');
    expect(again.groups.some((g: any) => g.cityContact === 'Secretaria do Verde')).toBe(true);
  });
});
