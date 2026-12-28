import { test, expect } from '@playwright/test';
import { verifyDetails, verifyProgramme, verifyReading, type CallFileText, type CallReading, type PlatformProposal } from '../shared/call-projects';
import { callOverview, namedMoney } from '../shared/call-overview';

// AN APPLICATION AT A GLANCE (shared/call-overview.ts, docs/call-files.md → "The overview").
// Every organisation and figure here is invented: this repository is public.

const DOC: CallFileText = { id: 'doc', filename: 'candidatura.docx', text: `O programa apoiará 9 projetos.
Cada projeto apresenta autorização de uso do terreno.
Ficha 1 — Associação Aurora
Valor total: R$ 500.000,00
Duração de 12 meses. Atende 40 moradores.
O terreno é de um vizinho e ainda não há termo de uso.
Ficha 2 — Coletivo Beira-Rio
Valor total: R$ 300.000,00
Ficha 3 — Grupo Sementeira
Valor total: R$ 200.000,00` };
const BUDGET: CallFileText = { id: 'xls', filename: 'orcamento.xlsx', text: `## Sheet: Itens
Mudas | 2 selecionados: R$ 500.000 (Associação Aurora R$ 400.000; Coletivo Beira-Rio R$ 100.000) | 2 selecionados: R$ 500.000 (Associação Aurora R$ 400.000; Coletivo Beira-Rio R$ 100.000)
Obras | 2 selecionados: R$ 600.000 (Associação Aurora R$ 400.000; Coletivo Beira-Rio R$ 200.000)
## Sheet: Resumo
Mudas | (Associação Aurora R$ 400.000; Coletivo Beira-Rio R$ 100.000)` };
const FILES = [DOC, BUDGET];
const PLATFORM: PlatformProposal[] = ['Associação Aurora', 'Coletivo Beira-Rio', 'Grupo Sementeira', 'Instituto Quatro Ventos']
  .map((orgName, i) => ({ memberId: 'abcd'[i], orgName, solutionId: null, solutionLabel: null, budget: null }));
const project = (n: number, name: string, amount: number, total: string, land?: string) => verifyReading({
  organisation: { name, file: 0, quote: `Ficha ${n} — ${name}` }, title: `Projeto ${n}`, summary: 'Um projeto.', items: [], cobenefits: [],
  totals: [{ amount, file: 0, quote: total }], ...(land ? { land: { value: land, file: 0, quote: land } } : {}),
}, FILES)!;
const reading = (over: Partial<CallReading> = {}): CallReading => ({
  call: { name: 'Fundo Teste', funder: 'Fundo Teste', proponent: '' }, files: [], missed: [], model: 'fake', at: '2026-12-28T00:00:00Z', ms: 1,
  projects: [
    project(1, 'Associação Aurora', 500000, 'Valor total: R$ 500.000,00', 'O terreno é de um vizinho e ainda não há termo de uso.'),
    project(2, 'Coletivo Beira-Rio', 300000, 'Valor total: R$ 300.000,00'),
    project(3, 'Grupo Sementeira', 200000, 'Valor total: R$ 200.000,00'),
  ], ...over,
});
const overview = (over = {}, r = reading()) => callOverview({ label: 'Fundo Teste', reading: r, files: FILES, platform: PLATFORM, answers: {}, ...over });

test.describe('call overview — what a budget sets aside for each organisation', () => {
  const names = PLATFORM.map(p => ({ id: p.memberId, orgName: p.orgName }));
  test('its lines are added up once: not twice for a copied cell, nor for a second sheet', () => {
    const m = namedMoney(BUDGET, names);
    expect(m.get('a')).toMatchObject({ amount: 800000, lines: 2, name: 'Associação Aurora' });
    expect(m.get('b')).toMatchObject({ amount: 300000, lines: 2 });
    expect(m.has('c')).toBe(false);
  });
  test('a line about something else that mentions the name is not its share', () => {
    expect(namedMoney({ ...BUDGET, text: 'x (transporte de materiais e apoio à Associação Aurora R$ 5.000)' }, names).size).toBe(0);
  });
});

test.describe('call overview — what stands out', () => {
  test('the files’ differences are stated, with both numbers and no verdict', () => {
    const o = overview(), of = (id: string) => o.findings.find(f => f.id === id);
    expect(of('money')!.text).toBe('Associação Aurora pede R$ 500.000 e tem R$ 800.000 na planilha.');
    expect(of('money')!.keys).toEqual([o.projects[0].key]); // the second one's sum equals its total
    expect(of('missing')!.text).toBe('Não encontramos Grupo Sementeira na planilha, que traz valores das outras organizações.');
    expect(of('land')!.text).toContain('Nenhum dos projetos');
    expect(o.projects[0].money.map(m => [m.how, m.amount])).toEqual([['stated', 500000], ['summed', 800000]]);
    expect(overview({ lang: 'en' }).findings[0].text).toBe('Associação Aurora asks for R$ 500,000 and has R$ 800,000 in the spreadsheet.');
  });
  test('an open point about the land says what the organisation answered on the platform', () => {
    const o = overview({ facts: { b: { hazards: [], said: [], plans: [], tenure: 'O terreno é nosso' } } });
    expect(o.projects[1].points.map(p => p.text)).toContain('Os arquivos não dizem de quem é o terreno. Na plataforma, a organização respondeu: “O terreno é nosso”.');
  });
  test('two amounts set against each other are one open point, in both languages', () => {
    const files = [{ ...DOC, text: `${DOC.text}\nValor total revisto: R$ 550.000,00` }, BUDGET], base = reading();
    const twice = { ...base.projects[0], totals: [...base.projects[0].totals, { amount: 550000, source: { fileId: 'doc', filename: DOC.filename, quote: 'Valor total revisto: R$ 550.000,00' } }] };
    const words = { [twice.key]: { summary: '', ask: [{ point: 'O total é R$ 500.000 ou R$ 550.000?', file: 0, quote: 'Valor total revisto: R$ 550.000,00' }] } };
    const points = (lang: 'pt' | 'en') => overview({ lang, files, words }, { ...base, projects: [twice, ...base.projects.slice(1)] }).projects[0].points.map(p => p.text);
    expect(points('pt')).toContain('O total aparece com valores diferentes: R$ 500.000 e R$ 550.000.');
    expect(points('en')).toContain('The total is written with different amounts: R$ 500,000 and R$ 550,000.');
    for (const lang of ['pt', 'en'] as const) expect(points(lang).join(' '), lang).not.toContain('O total é');
  });
  test('it needs no answer, and it never touches what is confirmed', () => {
    const o = overview();
    expect(o.asked).toEqual({ low: 1000000, high: 1000000 });
    expect(o.projects.map(p => p.state)).toEqual(['open', 'open', 'open']);
    expect(o.others.map(x => x.orgName)).toEqual(['Instituto Quatro Ventos']);
  });
  test('an older reading says it has no details instead of saying the files have none', () => {
    const o = overview();
    expect(o.detailed).toBe(false);
    expect(o.projects[0].details).toBeNull();
  });
  test('an organisation a project probably belongs to is not listed as left out', () => {
    const file: CallFileText = { ...DOC, text: 'Ficha 1 — Associação casa verde\nValor total: R$ 500.000,00' };
    const p = verifyReading({ organisation: { name: 'Associação casa verde', file: 0, quote: 'Ficha 1 — Associação casa verde' }, title: 'Costura', summary: 'x', items: [], cobenefits: [], totals: [{ amount: 500000, file: 0, quote: 'Valor total: R$ 500.000,00' }] }, [file])!;
    const o = callOverview({ label: 'F', reading: reading({ projects: [p] }), files: [file], answers: {}, platform: [{ memberId: 'k', orgName: 'Ksa Verde', solutionId: null, solutionLabel: null, budget: null }] });
    expect(o.others).toEqual([]);
    expect(o.projects[0]).toMatchObject({ likely: 'Ksa Verde', memberId: null, organisation: 'Associação casa verde' });
  });
});

test.describe('call overview — details keep only what their passage proves', () => {
  test('a number that is not in the passage, or a passage in no file, is left out', () => {
    const d = verifyDetails({ details: [
      { kind: 'prazo', text: '12 meses', number: 12, file: 1, quote: 'Duração de 12 meses' }, // wrong file: found, not believed
      { kind: 'pessoas', text: '400 moradores', number: 400, file: 0, quote: 'Atende 40 moradores' },
      { kind: 'entrega', text: 'Uma praça', file: 0, quote: 'uma praça nova' },
    ] }, FILES);
    expect(d).toEqual([{ kind: 'prazo', text: '12 meses', number: 12, source: { fileId: 'doc', filename: 'candidatura.docx', quote: 'Duração de 12 meses' } }]);
  });
  test('so are how many projects are planned and what is asked of each', () => {
    const call = { name: '', funder: '', proponent: '' };
    const good = verifyProgramme({ call, projects: [], promised: { count: 9, file: 0, quote: 'O programa apoiará 9 projetos.' }, requirements: [{ text: 'autorização de uso do terreno', file: 0, quote: 'Cada projeto apresenta autorização de uso do terreno.' }] }, FILES);
    expect(good.promised?.count).toBe(9); expect(good.requirements).toHaveLength(1);
    expect(verifyProgramme({ call, projects: [], promised: { count: 12, file: 0, quote: 'O programa apoiará 9 projetos.' } }, FILES)).toEqual({});
  });
});
