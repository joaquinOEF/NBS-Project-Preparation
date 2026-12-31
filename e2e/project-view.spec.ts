import { test, expect } from '@playwright/test';
import { alsoTheirs, heldBack, doubts, draftFor, draftText, excerpt, found, gapCount, goodToKnow, inDanger, mapDiffers, messageFor, moneyFacts, moneyLine, needLine, nextStep, openQuestions, sameWork, sceneFor, sizeText, solutionBy, speaksOf, suggestedName, toAsk, toldUs, wantLine, withNoted, type NotedAnswer, type OrgFacts, type ProjectGroup } from '../shared/project-view';
import { portfolioOrg } from '../shared/preportfolio';
import { NBS_SOLUTIONS } from '../shared/nbs-catalog';
import { censusByPlace, combinedCensusLine, summariseTracts, type WeightedTract } from '../shared/census';
import { readingSources } from '../server/services/orgReader';
import { applyCheck, landBeforePlace, saidCorrections, statements, abandonedWish, spelled, verifyReading, type RawReading } from '../shared/org-reading';
import { prenoteSolution } from '../shared/e4-prenote';
import { spoken, otherStreet, planName, saidSo } from '../server/services/projectFacts';
import { SOLUTION_PLAIN } from '../shared/solution-plain';

// WHAT A PROJECT'S PAGE SAYS (shared/project-view.ts). Invented organisations.
//
// What has to hold: a solution somebody else suggested is never called theirs;
// a size said about one work is never another's; and asked is never granted.

const WORDS = 'Quando chove, a água da rua entra na Horta A, na Rua do Teste.';
const org = (id: string, over: Partial<OrgFacts> = {}): OrgFacts => ({
  memberId: id, orgName: `Horta ${id.toUpperCase()}`, bairro: 'Bairro Exemplo', contact: 'Rosa', phase: 4, lat: -30.02, lng: -51.2, siteName: 'Rua do Teste, 10',
  words: { text: WORDS, notedByCoordination: false },
  solution: { id: 'jardins-de-chuva', label: 'Jardins de chuva', by: 'visita', confirmed: true, noted: false, size: '100 m²', sizeFrom: 'visit', plain: 'um canteiro mais baixo que a calçada', what: 'Depressões vegetadas que infiltram a água.' },
  wish: null, liked: [], visitSaid: null, otherSize: null, pinIn: null, checks: {}, changes: ['Menos água parada'], cnpj: true, start: { label: 'Agora', why: [] }, noted: {},
  official: [{ hazard: 'flood', level: 3, text: 'Alta suscetibilidade a inundação', plain: 'A água pode subir', source: 'SGB' }, { hazard: 'heat', level: 1, text: 'Baixa ameaça de calor', plain: '', source: 'PLAC' }, { hazard: 'landslide', level: 1, text: 'Baixa', plain: '', source: 'SGB' }],
  sectors: [], worries: ['flood'], budget: { low: 40000, high: 70000 }, outside: [], calls: [],
  tenure: { id: 'private-owned', label: 'Da organização' }, care: { id: 'nos', label: 'A própria organização' }, people: 'cerca de 40 famílias da Rua do Teste', partners: null, contribution: null, unsure: [], consent: null, ...over,
});
const P: ProjectGroup = { id: 'g1', from: 'board', title: 'Chuva no Bairro Exemplo', suggested: true, memberIds: ['a', 'b'], why: '', gains: [], cautions: [], plans: [], census: null };
const yes = { ok: true, by: 'x', at: '2027-01-05' };
const text = (orgs: OrgFacts[]) => draftText(P.title, draftFor(P, orgs, 'pt'));

test('the next step is the first thing nobody answered, and what they did not know is asked last', () => {
  expect(nextStep([org('a')]).id, 'all answered: only the one question about showing it is left').toBe('consent');
  const visit = org('a', { solution: { ...org('a').solution!, confirmed: false } });
  expect(nextStep([visit, org('b', { people: null })])).toMatchObject({ id: 'confirm', who: [{ memberId: 'a' }] });
  const said = messageFor('confirm', visit, 'pt');
  expect(said).toContain('a equipe técnica indicou jardins de chuva. É isso que vocês querem');
  expect(said, 'in plain words').toContain('um canteiro mais baixo que a calçada');
  expect(said, 'and what they told us already').toContain('Vocês contaram que se preocupam com');
  expect(openQuestions(org('a', { tenure: { id: 'public-informal', label: '' } }))).toEqual(['land']);
  expect(nextStep([org('a', { people: null, unsure: ['people'] }), org('b', { solution: { ...org('b').solution!, size: null } })]).id, 'a "não sei" waits for the others').toBe('size');
  expect(nextStep([org('a', { consent: yes })]).id).toBe('ready');
  expect(openQuestions(org('a', { solution: null }), true), 'a joint proposal is already their choice').toEqual([]);
});

test('the card says what is confirmed, what the official map marks, and what was asked for', () => {
  const call = { label: 'Fundo Teste', title: 'x', asked: { low: 5000, high: 5000 }, elsewhere: 9000, parts: [{ solutionId: 'hortas-urbanas', name: 'Horta', size: null, amount: null }] };
  const visit = org('b', { solution: { id: 'hortas-urbanas', label: 'Hortas urbanas', by: 'visita', confirmed: false, noted: false, size: null, sizeFrom: null, plain: null, what: null }, budget: null, official: null, lat: undefined, lng: undefined, calls: [call] });
  expect(wantLine(P, [visit, org('a')], 'pt')).toBe('Jardins de chuva e hortas urbanas (falta confirmar com 1 de 2)');
  expect(needLine([org('a'), org('c')], 'pt').text, 'a susceptibility is a "can", never an "is"').toBe('Nos mapas oficiais: pode inundar nos 2 lugares');
  expect(needLine([visit], 'pt').text).toBe('Falta marcar o lugar no mapa');
  const m = moneyFacts(P, [org('a'), visit]);
  expect(moneyLine(m, 2, 'pt')).toBe('Estimativa: R$ 40.000 a R$ 70.000, com 1 de 2 partes. Uma já está na candidatura Fundo Teste.');
  expect(m.asked[0].elsewhere).toBe(9000);
  // A first small request: confirmed, priced, and not already asked for elsewhere.
  const small = org('a', { budget: { low: 8000, high: 15000 } });
  expect(moneyFacts(P, [small]).first).toMatchObject({ name: 'Jardins de chuva', price: { low: 8000, high: 15000 } });
  expect(moneyFacts(P, [{ ...small, calls: [{ ...call, parts: [{ solutionId: 'jardins-de-chuva', name: 'Jardim de chuva', size: '80 m²', amount: 9000 }] }] }]).first).toBeNull();
  expect(moneyFacts(P, [{ ...small, solution: { ...small.solution!, confirmed: false } }]).first).toBeNull();
  expect(moneyFacts(P, [org('a', { budget: { low: 100, high: 300 } })]).first, 'a purchase is not a request').toBeNull();
  expect(sceneFor([org('a'), visit, org('c')])).toBe('rain');
});

test('where they and the official map differ is said, whichever way', () => {
  const low = org('a', { official: [{ hazard: 'flood', level: 1, text: '', plain: '', source: '' }] });
  expect(mapDiffers(low, 'pt')[0]).toContain('o mapa oficial de inundação marca nível baixo no ponto');
  expect(mapDiffers({ ...low, sectors: [{ kind: 'enxurrada', degree: 'alto', metres: 60, people: 10, when: '', source: '', geometry: null }] }, 'pt')).toEqual([]);
  expect(mapDiffers(org('a'), 'pt')).toEqual([]);
  // They compared their place with the neighbourhood, never with the map: only opposite answers are a difference.
  expect(mapDiffers(org('a', { checks: { flood: 'less' } }), 'pt')[0]).toContain('é menor que a média do bairro, e o mapa oficial marca nível alto');
  expect(mapDiffers(org('a', { checks: { flood: 'worse', landslide: 'less' }, worries: ['landslide'] }), 'pt')).toEqual([]);
  expect(mapDiffers(org('a', { pinIn: 'Outro Bairro' }), 'pt')[0]).toContain('cai no bairro Outro Bairro, e o registro diz Bairro Exemplo');
});

test('the text for a funder says what we know and marks what we do not; who to ask first is a reminder', () => {
  const call = { label: 'Fundo Teste', title: 'x', asked: null, elsewhere: null, parts: [] };
  const visit = org('b', { solution: { ...org('b').solution!, confirmed: false }, calls: [call], tenure: { id: 'noted:', label: 'Do clube (anotado pela coordenação)' }, start: null });
  const out = text([org('a'), visit]);
  for (const x of [WORDS, 'Horta B', 'Rua do Teste', '40 famílias', 'Depressões vegetadas', 'medido na visita técnica', '[a confirmação deles]', 'Ideia em conversa', 'Parte 2 de 2: Horta B', '[quando pode começar]', 'SGB']) expect(out, x).toContain(x);
  expect(out, 'applications elsewhere are the coordination\'s to know').not.toContain('Fundo Teste');
  expect(out, 'who typed it is not the reader\'s business').not.toContain('anotado pela coordenação');
  expect(gapCount(draftFor(P, [org('a'), visit], 'pt'))).toBe((out.match(/\[[^…]/g) ?? []).length);
  expect(toAsk([org('a', { consent: yes }), visit]).map(o => o.memberId)).toEqual(['b']);
  expect(messageFor('consent', org('a'), 'pt')).toContain('a ideia (jardins de chuva)');
});

test('what the coordination noted closes the question, says who said it, and the record wins', () => {
  const n = (over: Partial<NotedAnswer>): NotedAnswer => ({ answer: 'yes', words: '', who: 'Rosa', about: 'jardins-de-chuva', by: 'x', at: '2027-01-05', ...over });
  const open = org('a', { solution: { ...org('a').solution!, confirmed: false } });
  const ok = withNoted(open, { confirm: n({}) }, 'pt');
  expect(openQuestions(ok)).toEqual([]);
  expect(solutionBy(ok, 'pt')).toBe('dito por eles (Rosa), anotado pela coordenação');
  expect(solutionBy(ok, 'pt', true)).toContain('por vocês');
  const other = withNoted(open, { confirm: n({ answer: 'other', words: 'Uma cisterna' }) }, 'pt');
  const liking = { ...open, otherSize: { size: '1.200 m²', about: 'Teto verde' }, liked: [{ id: 'teto-verde', label: 'Teto verde', size: '1.200 m²', plain: 'plantas no telhado', what: null, budget: { low: 6000, high: 9000 } }] };
  for (const a of [n({ answer: 'other', pick: 'teto-verde' }), n({ answer: 'other', words: 'Queremos primeiro um teto verde na escola' })]) {
    const roof = withNoted(liking, { confirm: a }, 'pt');
    expect(roof, 'one they had tried comes with its size and its price').toMatchObject({ solution: { id: 'teto-verde', label: 'Teto verde', size: '1.200 m²', confirmed: true }, budget: { low: 6000, high: 9000 }, otherSize: null });
  }
  expect(other.solution).toMatchObject({ label: 'Uma cisterna', size: null }); expect(other.budget, 'the old price went with the old idea').toBeNull();
  expect(openQuestions(withNoted(open, { confirm: n({ about: 'hortas-urbanas' }) }, 'pt')), 'a yes to another idea is not a yes to this one').toEqual(['confirm']);
  expect(withNoted(org('a'), { people: n({ answer: 'said', words: 'todo mundo' }) }, 'pt').people).toContain('40 famílias');
});

test('a quote is the passage that tells what happens and what they want, with its cuts marked', () => {
  const long = 'Esse lugar é um canteiro da avenida. A obra foi feita no ano passado pela prefeitura. Ela passa bem embaixo do canteiro, de ponta a ponta. Muita gente anda por ali todos os dias para trabalhar. Quando chove demais, aquela parte alaga. A ideia seria fazer uma horta comunitária nesse espaço. Tem também um ponto de ônibus perto, que às vezes fica cheio. E uma escola, que abre de manhã e de tarde, com muitas crianças. E um posto de saúde.';
  const q = excerpt(long, ['flood']);
  expect(q).toBe('[…] Quando chove demais, aquela parte alaga. A ideia seria fazer uma horta comunitária nesse espaço. […]');
  expect(excerpt('Curto. Sem corte.', [])).toBe('Curto. Sem corte.');
});

test('a size said about one solution is never the size or the price of another', () => {
  const sections = (tests: unknown[], extra: Record<string, string> = {}) => ({
    intervention_site: { fields: Object.fromEntries(Object.entries({ bairro: 'Floresta', _site_lat: '-30.02', _site_lng: '-51.2', site_area_m2: '1200', ...extra }).map(([k, value]) => [k, { value }])) },
    intervention_type: { fields: { _visit_json: { value: JSON.stringify({ solutionId: 'jardins-de-chuva', recordedAt: '2026-11-10', date: '2026-10-01' }) }, solution_tests_json: { value: JSON.stringify(tests) } } },
  });
  const roof = { solutionId: 'teto-verde', reaction: 'faz-sentido', testedAt: 'x', areaM2: 1200 };
  expect(portfolioOrg('a', 'Horta A', sections([roof]))).toMatchObject({ budget: null, sizeOfAnother: true });
  expect(portfolioOrg('a', 'Horta A', sections([roof, { ...roof, solutionId: 'jardins-de-chuva', areaM2: 50 }])).budget).not.toBeNull();
  expect(portfolioOrg('a', 'Horta A', sections([], { site_area_source: 'medida em Praça - Teto verde.pdf' })).budget).toBeNull();
  expect(portfolioOrg('a', 'Horta A', sections([])).budget, 'the size of the place still stands in when nothing else was said').not.toBeNull();
  expect(sizeText(org('a'), 'pt')).toBe('100 m² (medido na visita)');
});

test('every solution of the catalogue can be explained to a neighbour', () => {
  for (const s of NBS_SOLUTIONS) for (const l of ['pt', 'en'] as const) expect(SOLUTION_PLAIN[s.id]?.[l], `${s.id} ${l}`).toBeTruthy();
});

test('a plan of the city is called by its name, and can still be found', () => {
  expect(planName('P6 – PLAC POA (plano final) V2.0, p. 124')).toBe('Plano de Ação Climática de Porto Alegre, p. 124');
  expect(planName('PMSB 2015 Vol2 Prognostico Objetivos Metas, p. 139')).toBe('Plano Municipal de Saneamento Básico, 2015, vol. 2, p. 139');
  expect(planName('Adoção de áreas públicas')).toBe('Adoção de áreas públicas');
});

test('what was said about another street, or asked for already, is said beside it', () => {
  expect(otherStreet('É um canteiro central da rua José Modelo, onde alaga.', 'Terreno da Quadra 9, Rua Ana Exemplo')).toBe('rua José Modelo');
  expect(otherStreet('Fica na rua Ana Exemplo. Perto da rua José Modelo.', 'Rua Ana Exemplo, 26')).toBeNull();
  expect(otherStreet('Quando chove, a água da rua entra.', 'Rua Ana Exemplo')).toBeNull();
  const moved = org('a', { words: { text: 'Ali alaga.', notedByCoordination: false, street: 'rua José Modelo' } });
  expect(text([moved])).toContain('“Ali alaga.” (sobre a rua José Modelo)');
  expect(doubts(moved, 'pt')).toEqual(['O que vocês contaram é sobre a rua José Modelo, e o lugar anotado é Rua do Teste, 10. Vale para os dois?']);
  expect(inDanger(org('a', { official: [], worries: [], words: { text: 'Às vezes há deslizamentos.', notedByCoordination: false } })), 'their own words are enough').toBe(true);
  expect(mapDiffers(moved, 'pt')[0]).toContain('Perguntem se vale para os dois');
  const call = { label: 'Fundo Teste', title: 'x', asked: null, elsewhere: null, parts: [{ solutionId: 'jardins-de-chuva', name: 'Jardim de chuva', size: '80 m²', amount: 9000 }] };
  expect(sameWork(org('a', { calls: [call] }), 'pt')[0]).toContain('(Jardim de chuva, 80 m², R$ 9.000). Aqui: 100 m², R$ 40.000 a R$ 70.000.');
  // A plan speaks in its own words, and only where it can be looked up.
  const plans = [{ orgName: 'Horta A', title: 'Plano Teste, p. 4', passage: 'Implementar jardins de chuva.' }, { orgName: 'Horta B', title: 'Um programa', passage: 'x' }];
  const out = draftText('t', draftFor({ ...P, plans }, [org('a'), org('b')], 'pt'));
  expect(out).toContain('“Implementar jardins de chuva.” (Plano Teste, p. 4)'); expect(out).not.toContain('Um programa');
  expect(text([org('a', { pinIn: 'Outro Bairro' })])).toContain('[confirmar o bairro]');
  expect(draftText('t', draftFor({ ...P, plans: [{ ...plans[0], passage: 'Na esquina há uma praça com árvores.' }] }, [org('a')], 'pt')), 'about something else').not.toContain('Plano Teste');
});

test('what they already told us is used, and their own words are quoted, not bent into our sentence', () => {
  const facts = org('a', { wish: { text: 'Mais sombra para as crianças', notedByCoordination: false }, partners: 'Prefeitura Municipal', contribution: 'Mutirão aos sábados', tenure: { id: 'public-informal', label: 'Público' } });
  for (const x of [WORDS, 'Mais sombra para as crianças', 'O que já trazem: mutirão aos sábados.', 'Parceiros, segundo a organização: Prefeitura Municipal.']) expect(text([facts]), x).toContain(x);
  expect(messageFor('land', facts, 'pt')).toContain('Vocês também contaram que têm parceria com a prefeitura.');
  const own = withNoted(org('a', { solution: { ...org('a').solution!, confirmed: false } }), { confirm: { answer: 'other', words: 'Queremos trocar o telhado', who: 'Rosa', about: 'jardins-de-chuva', by: 'x', at: 'y' } }, 'pt');
  expect(messageFor('size', own, 'pt')).toContain('e disseram: “Queremos trocar o telhado”. Que tamanho teria, mais ou menos?');
  expect(text([own])).toContain('O que querem fazer: “Queremos trocar o telhado”.');
  const liked = [{ id: 'x', label: 'Jardins de chuva', size: null, plain: null, what: null, budget: null }];
  expect(messageFor('confirm', org('a', { solution: { ...org('a').solution!, confirmed: false }, liked }), 'pt')).toContain('jardins de chuva fizeram sentido aí');
});

test('quotation marks only for their exact words, and a year is not a page', () => {
  const sent = ['Bom dia', 'quando chove a rua enche, e a gente nao consegue sair!'];
  expect(saidSo('Quando chove a rua enche, e a gente não consegue sair.', sent)).toBe(true);
  expect(saidSo('Rua que alaga com frequência, isolando os moradores.', sent)).toBe(false);
  expect(saidSo('Quando chove a rua enche, e a gente não consegue sair.', []), 'nothing to check it against').toBe(false);
  const retold = org('a', { words: { text: 'Rua que alaga.', notedByCoordination: false, retold: true } });
  expect(text([retold])).toContain('Segundo a organização, em resumo: Rua que alaga.');
  expect(toldUs(retold, 'pt')).toBe('Em resumo: Rua que alaga.');
  expect(planName('PDUS 2025 Relatorio Final, p. 2025')).toBe('Revisão do Plano Diretor, relatório final, 2025');
  expect(planName('PDUS 2025 Relatorio Final, p. 31')).toMatch(/p\. 31$/);
  expect(speaksOf('Captação e drenagem: jardins de chuva e telhados verdes.', 'Captação de água da chuva')).toBe(false);
});

test('answers do not follow a place that moved', () => {
  const moved = org('a', { tenure: null, care: null, before: ['Público, usado sem acordo formal'], alsoWished: 'A organização também queria uma horta.', words: { text: 'A ideia seria fazer uma horta.', street: 'rua José Modelo', notedByCoordination: false } });
  expect(openQuestions(moved)).toContain('land');
  expect(messageFor('land', moved, 'pt')).toContain('Sobre a rua José Modelo vocês já contaram. E em Rua do Teste, 10: de quem é o terreno');
  expect(text([moved])).toContain('[de quem é o terreno]');
  expect(mapDiffers(moved, 'pt').join(' ')).toContain('Perguntem de novo para o lugar de agora');
  expect(goodToKnow(moved, 'pt').join(' ')).toContain('Também queriam: a organização também queria uma horta.');
});

test('"I do not know the size yet" is not answered with the number of an earlier workshop', () => {
  const type = { solution_tests_json: JSON.stringify([{ solutionId: 'captacao-agua-da-chuva', reaction: 'faz-sentido', units: 1, testedAt: 'x' }]), _e4_solution_json: JSON.stringify({ solutionId: 'captacao-agua-da-chuva', source: 'organizacao' }) };
  const at = (t: Record<string, string>) => prenoteSolution({ site: {}, type: t, org: {}, ops: {} } as any);
  expect(at(type)?.units, 'not asked yet: the tested size is still the best guess').toBe(1);
  expect(at({ ...type, _e4_size_ok: 'yes' })?.units).toBeUndefined();
});

const NONE: RawReading = { problem: null, change: null, land: null, care: null, city: null, affected: null, brings: null, partners: null, alsoWished: null, hazards: [], watch: [] };
test('a reading keeps only what they said: quotes are found, numbers were given', () => {
  const sources = [
    { ref: 'M1', text: 'Ai guria, teve um desfile, enfim, quando chove forte desce barro do barranco e entra na cozinha, né.' },
    { ref: 'M2', text: 'somos dezessete familias. a prefeitura disse que muro ali nao pode' }, { ref: 'F1', text: 'Há uma fossa antiga sob o pátio.', file: 'ata.txt' },
  ];
  const it = (ref: string, quote: string, pt = 'Uma frase.') => ({ ref, quote, pt, en: 'A sentence.' });
  const { reading, dropped } = verifyReading({ ...NONE,
    problem: it('M1', 'quando chove forte desce barro do barranco […] entra na cozinha'),
    change: it('M1', 'a gente quer um jardim'), city: it('M2', 'a prefeitura disse que muro ali nao pode'),
    affected: it('M2', 'somos dezessete familias', 'São 17 famílias.'), brings: it('M1', 'teve um desfile', 'Têm R$ 25.000.'), partners: { ...it('M9', 'x'), settled: true },
    hazards: [{ ...it('M1', 'desce barro do barranco'), kind: 'landslide' }, { ...it('M1', 'faz muito calor'), kind: 'heat' }], watch: [it('F1', 'uma fossa antiga sob o pátio')],
  }, sources);
  expect(reading.problem?.quote).toContain('desce barro');
  expect(reading.change, 'never said').toBeNull(); expect(reading.partners, 'from nowhere').toBeNull();
  expect(reading.affected?.pt, 'a number written in words is theirs').toBe('São 17 famílias.');
  expect(reading.brings?.pt, 'an amount nobody gave').toBeNull();
  expect(reading.hazards).toEqual(['landslide']);
  expect(reading.watch[0].file).toBe('ata.txt'); expect(dropped.length).toBe(4);
  expect(verifyReading({ ...NONE, brings: it('M1', 'R$ 18.400,00', 'Têm R$ 18.400.') }, [{ ref: 'M1', text: 'dispomos de R$ 18.400,00' }]).reading.brings?.pt).toBe('Têm R$ 18.400.');
  expect(verifyReading({ ...NONE, brings: it('M1', 'uns 200 mil', 'Têm R$ 200.000.') }, [{ ref: 'M1', text: 'uns 200 mil' }]).reading.brings?.pt).toBe('Têm R$ 200.000.');
  expect(spelled('os vinte e cinco metros por oito, uns trinta mil reais, mil e duzentos')).toEqual(expect.arrayContaining(['25', '8', '30000', '1200']));
});

test('what is read: their messages and files, with the question an option answered, never a machine line', () => {
  const s = readingSources(['Vamos começar o Encontro 2.', "I'm uploading: \"a.txt\". Parsed content: x", 'Map selection (composite mode): x', 'É da prefeitura', JSON.stringify({ kind: 'answers', pairs: [{ question: 'De quem é?', answer: 'É da prefeitura' }] })], [{ filename: 'a.txt', text: 'Ata.' }]);
  expect(s.map(x => x.text)).toEqual(['Vamos começar o Encontro 2.', '(pergunta: De quem é?) É da prefeitura', 'Ata.']); expect(s[2].file).toBe('a.txt');
});

test('a tapped option is not a sentence of theirs', () => {
  const q = (quote: string) => ({ ref: 'M1', quote, pt: 'x', en: 'x' }), pairs = (answer: string) => [JSON.stringify({ kind: 'answers', pairs: [{ question: 'E?', answer }] })];
  expect(spoken(q('Isso ✓'), [])).toBeNull();
  expect(spoken(q('Gente usando o lugar'), pairs('Gente usando o lugar'))).toBeNull();
  expect(spoken(q('a beira parar de cair'), pairs('a beira parar de cair'))?.quote).toBe('a beira parar de cair');
});

test('what the reading found reaches the page: a refusal, a doubt about upkeep, what is buried', () => {
  const o = org('a', { tenure: { id: 'said', label: 'Área da prefeitura, com permissão vencida.', said: true }, care: null, careSoFar: 'Dois integrantes regam no começo; depois não está decidido.', city: 'O órgão respondeu que não fará a obra.', watch: [{ text: 'Há uma fossa antiga sob o pátio.', file: 'ata.txt' }], worries: [], sectors: [], official: [], words: null, wish: null, eroding: true });
  expect(messageFor('land', o, 'pt')).toContain('Sobre o terreno, entendemos: Área da prefeitura, com permissão vencida. Mudou alguma coisa');
  expect(messageFor('care', o, 'pt')).toContain('Dois integrantes regam no começo; depois não está decidido. O que ainda falta combinar?');
  expect(goodToKnow(o, 'pt').join(' ')).toContain('Com o poder público: o órgão respondeu que não fará a obra.');
  expect(text([o]), 'a refusal is for the coordination to weigh, not for a funder to find').not.toContain('não fará a obra');
  expect(text([o])).toContain('depois não está decidido. [quem cuida depois de pronto]');
  expect(goodToKnow(o, 'pt').join(' ')).toContain('Há uma fossa antiga sob o pátio. (ata.txt)');
  expect(inDanger(o), 'a bank that falls is a danger').toBe(true);
});

test('what leaves the screen says no more than the organisation did', () => {
  const sure = org('a'), waiting = org('b', { solution: { ...org('b').solution!, confirmed: false } });
  expect(suggestedName([sure], 'pt')).toBe(sure.solution!.label);
  expect(suggestedName([sure, waiting], 'pt'), 'an idea nobody confirmed is not in the name').toMatch(/^Projeto em /);
  const both = org('a', { inNet: org('a', { orgName: 'Nome na língua da rede' }) });
  expect(messageFor('people', both, 'pt'), 'written from the facts in the network language').toContain('Nome na língua da rede');
  const moved = org('a', { before: ['Público'], ideaOpen: true, siteName: 'Rua Nova, 5' });
  expect(draftText('x', draftFor({ ...P, memberIds: ['a'] }, [moved], 'pt'))).toContain('[se a ideia vale para o lugar de agora]');
  expect(openQuestions(moved), 'a gap somebody can close').toContain('confirm');
  expect(messageFor('confirm', moved, 'pt')).toContain('O lugar do projeto agora é Rua Nova, 5. Ali a ideia ainda é jardins de chuva, ou é outra coisa?');
});

test('what they added to a catalogue choice is the project; the catalogue is only the closest kind', () => {
  const s = org('a').solution!;
  const o = org('a', { solution: { ...s, label: 'Árvores de sombra e canteiros', kind: s.label, wants: 'Árvores de sombra e canteiros, com umas caixas de horta.', wantsYou: 'Vocês querem árvores de sombra.' }, budget: { low: 5000, high: 9000 } });
  expect(text([o])).toContain('O que querem fazer: árvores de sombra e canteiros, 100 m²');
  expect(text([o])).toContain('No catálogo de soluções, o tipo mais próximo é jardins de chuva.');
  expect(text([o])).toContain('A estimativa cobre só o tipo de obra do catálogo');
  expect(withNoted(o, { solution: { answer: 'said', words: 'só as árvores', who: '', about: s.id, by: '', at: '' } }, 'pt').solution?.label, 'a yes can be corrected').toBe('só as árvores');
  expect(withNoted(o, { solution: { answer: 'said', words: 'só as árvores', who: '', about: 'outra-ideia', by: '', at: '' } }, 'pt').solution?.label, 'but not one said about an earlier idea').toBe(o.solution!.label);
});

test('an address they corrected is asked about, never swapped in silence', () => {
  const o = org('a', { addressSaid: 'Rua Certa, 12' });
  expect(openQuestions(o)).toContain('place');
  expect(messageFor('place', o, 'pt')).toContain('Vocês escreveram que o endereço certo é Rua Certa, 12, e no mapa o lugar está em Rua do Teste');
  expect(text([o])).toContain('[confirmar o endereço: a organização escreveu Rua Certa, 12]');
  const said = withNoted(o, { place: { answer: 'said', words: 'na Rua Certa, 12', who: '', by: '', at: '' } }, 'pt');
  expect(openQuestions(said)).not.toContain('place');
  expect(text([said])).toContain('Lugar: na Rua Certa, 12 (anotado pela coordenação)');
});

test('what they want is said beside a suggestion of the visit, and what they wait for goes with the message', () => {
  const s = org('a').solution!;
  const o = org('a', { solution: { ...s, by: 'visita', confirmed: false }, ownIdea: { text: 'Querem bacias de contenção.', you: 'Vocês já estão projetando bacias de contenção.' }, awaiting: { text: 'Só aprovam depois de ler o texto.', you: 'Vocês querem ler o texto antes de aprovar.' }, consent: null });
  expect(messageFor('confirm', o, 'pt').replace(/\s+/g, ' ')).toMatch(/Também lemos o que vocês esperam de nós: vocês querem ler o texto antes de aprovar\.[\s\S]*Vocês já estão projetando bacias de contenção\. Na visita/);
  expect(text([o])).toContain('O que a organização contou: querem bacias de contenção.');
});

test('the official map: inside is not beside, and a mapped area nearby is to check, never theirs', () => {
  const sector = { kind: 'inundação', degree: 'alto', metres: 0, people: null, when: 'maio de 2022', source: 'SGB', geometry: null };
  expect(needLine([org('a', { sectors: [sector] }), org('b', { sectors: [{ ...sector, kind: 'enxurrada', metres: 60 }] })], 'pt').text).toMatch(/dentro de área de risco de inundação; ao lado de área de risco de enxurrada/);
  const o = org('a', { worries: ['landslide'], near: { ...sector, kind: 'deslizamento', metres: 383, hazard: 'landslide', sameStreet: true } });
  expect(found(o, 'pt')[0].text).toBe('Na mesma rua, a cerca de 380 m, há uma área de risco alto de deslizamento. Falta conferir se este lugar tem o mesmo problema');
  expect(text([o])).toContain('Na mesma rua, a cerca de 380 m');
});

test('what they corrected outright is found by code, whatever the reading caught', () => {
  expect(saidCorrections(['o nome correto é Cooperativa de Teste e Exemplo. meu nome é Rosa'], 'Cooperativa Exemplo de Teste').name).toBe('Cooperativa de Teste e Exemplo');
  expect(saidCorrections(['o nome correto da praça é Praça das Flores'], 'Horta Comunitária Alfa').name, 'the name of something else is not theirs').toBeNull();
  expect(saidCorrections(['Endereço correto Av Exemplo 77'], 'Horta A').address).toBe('Av Exemplo 77');
  expect(saidCorrections(['o endereço certo a gente manda depois'], 'Horta A').address).toBeNull();
});

test('an answer is about the place marked when it was given', () => {
  const mark = (n: string) => `Map selection (composite mode):\n- [custom] ${n} at (-30.0, -51.0)`, land = '{"kind":"answers","pairs":[{"question":"E vocês têm acesso a esse espaço hoje?","answer":"Sim, somos donas do terreno"}]}';
  expect(landBeforePlace([mark('Ponto marcado (-30.1, -51.1)'), land, mark('Garagem Teste')], 'Garagem Teste')).toBe(true);
  expect(landBeforePlace([mark('Garagem Teste'), land], 'Garagem Teste')).toBe(false);
});

test('land said of another place is asked again, and an answer closes it', () => {
  const o = org('a', { tenure: { id: 'earlier', label: 'Da organização. Isso foi dito antes de marcar Garagem Teste no mapa.', said: true }, you: { land: null, landAsk: 'Vale também para esse lugar?', care: null, people: null, city: null, watch: [] } });
  expect(openQuestions(o)).toContain('land');
  expect(messageFor('land', o, 'pt')).toContain('Isso foi dito antes de marcar Garagem Teste no mapa. Vale também para esse lugar?');
  expect(openQuestions(withNoted(o, { land: { answer: 'said', words: 'vale sim', who: '', by: '', at: '' } }, 'pt'))).not.toContain('land');
});

test('an answer about the first place is shown with the question whether it holds here', () => {
  const o = org('a', { tenure: null, care: null, people: null, words: { text: 'A água sobe.', street: 'Rua Velha' } as OrgFacts['words'], earlierSaid: { land: 'Público', care: 'Em parceria com a prefeitura', people: 'Quase todo mundo', change: null } });
  expect(heldBack(o, 'care', 'pt')).toBe('Sobre a Rua Velha, vocês contaram: em parceria com a prefeitura. Vale aqui também?');
  expect(text([o])).toMatch(/Sobre a Rua Velha, a organização contou: público; quem cuidaria: em parceria com a prefeitura; quase todo mundo\. +\[se isso vale para o lugar de agora\]/);
  expect(heldBack(org('b'), 'care', 'pt')).toBeNull();
});

test('what they liked and the cautions they gave reach the text for a funder', () => {
  const o = org('a', { alsoWished: 'uma composteira', pending: ['Falta quem assine o projeto.'], watch: [{ text: 'Há uma fossa antiga sob o pátio.', file: null }] });
  expect(alsoTheirs({ ...o, liked: [] }, 'pt', true)).toBe('Vocês também queriam: uma composteira.');
  expect(text([o])).toContain('antes da obra: Falta quem assine o projeto. Há uma fossa antiga sob o pátio.');
});

test('the word null is nothing', () => {
  expect(verifyReading({ ...NONE, alsoWished: { ref: 'M1', quote: 'uma horta', pt: 'null', en: 'null' } }, [{ ref: 'M1', text: 'uma horta' }]).reading.alsoWished).toBeNull();
});

test('the second reader may only take away, and only with words that were said', () => {
  const it = (pt: string) => ({ ref: 'M1', quote: null, pt, en: pt });
  const reading = { problem: null, change: null, land: it('O terreno é deles.'), care: null, city: it('Querem insistir na licença do muro.'), affected: null, brings: null, partners: null, alsoWished: null, hazards: [], watch: [it('Há um cabo enterrado.'), it('Há um poço.')] };
  expect(statements(reading).map(x => x.id)).toEqual(['land', 'city', 'watch.0', 'watch.1']);
  const src = [{ ref: 'M1', text: 'somos donas do terreno' }, { ref: 'M9', text: 'vai ser planta. mudamos' }];
  const { reading: out } = applyCheck(reading, { wrong: [
    { id: 'city', why: 'given-up', quote: 'vai ser planta', ref: 'M9' }, { id: 'watch.0', why: 'not-said', quote: '', ref: '' },
    { id: 'land', why: 'other-place', quote: 'isso ninguém disse', ref: 'M9' }] }, src);
  expect(out.city).toBeNull();
  expect(out.watch.map(x => x.pt)).toEqual(['Há um poço.']);
  expect(out.land?.pt, 'a refusal without real words behind it does not count').toBe('O terreno é deles.');
  expect(applyCheck(reading, { wrong: [{ id: 'land', why: 'other-place', quote: 'donas do terreno', ref: 'M1' }] }, src).reading.reopened).toEqual(['land']);
});

test('what the coordination notes goes back to the group, and a new address drops the old readings', () => {
  const o = org('a', { care: null, careSoFar: 'Falta definir quem rega.', addressSaid: 'Rua Certa, 12', you: { land: null, care: 'Ainda falta definir quem rega.', people: null, city: null, watch: [] } });
  const n = (words: string) => ({ answer: 'said' as const, words, who: '', by: '', at: '' });
  const x = withNoted(o, { care: n('a Rosa vai regar'), place: n('Rua Certa, 12') }, 'pt');
  expect(x.you?.care).toBe('Ainda falta definir quem rega. Depois vocês contaram: a Rosa vai regar');
  expect(x.official).toBeNull();
});

test('a danger today goes with every message', () => {
  expect(messageFor('care', org('a', { urgent: { text: 'Há uma rachadura.', you: 'Há uma rachadura acima da cozinha.', file: null } }), 'pt')).toContain('Antes de tudo: há uma rachadura acima da cozinha. A Defesa Civil já viu?');
});

test('a wish they gave up never takes the place of the choice', () => {
  const wall = { titlePt: 'Muro de pedra com passagem', pt: 'Querem um muro de pedra para segurar a beira.' };
  expect(abandonedWish(wall, 'Restauração de margens', ['muro-de-pedra'])).toBe(true);
  expect(abandonedWish({ pt: 'Querem árvores de sombra e canteiros, com umas caixas de horta.' }, 'Hortas urbanas', ['muro-de-pedra']), 'more than the catalogue name is not another work').toBe(false);
  expect(abandonedWish({ pt: 'Querem biovaletas com jardins de chuva.' }, 'Biovaletas', ['Jardins de chuva'])).toBe(false);
  const ask = { pt: 'Pediram ajuda para saber quanto custa o muro.' };
  expect(abandonedWish(ask, 'Restauração de margens', ['muro-de-pedra'], true), 'a request names the old work in short').toBe(true);
  expect(abandonedWish({ pt: 'Só aprovam depois de ler o texto.' }, 'Restauração de margens', ['muro-de-pedra'], true)).toBe(false);
});

test('a budget of their own comes before a price list, and says what is missing', () => {
  const o = org('a', { ownBudget: { text: 'Estimativa de um fornecedor.', total: 20000, have: 12000, missing: 8000, file: 'orcamento.pdf' }, signer: 'O condomínio tem o CNPJ e assina por ela.', cnpj: false });
  expect(moneyFacts(P, [o]).estimate, 'their quote replaces the price list').toEqual({ low: 20000, high: 20000 });
  expect(moneyFacts(P, [o]).first).toMatchObject({ own: true, price: { low: 8000, high: 8000 } });
  expect(text([o])).toMatch(/Orçamento da organização \(Horta A\): Estimativa de um fornecedor\. Já garantidos: R\$.12\.000\. Faltam: R\$.8\.000\./);
  expect(text([o])).toContain('(o condomínio tem o CNPJ e assina por ela)');
});

test('several places: the poorest one is not hidden in a joined figure', () => {
  const tract = (people: number, income: number) => ({ p: people, c: null, e: null, pp: null, d: people / 3, r: income, t: null, w: null });
  const places: Array<{ orgName: string; censusTracts: Record<string, WeightedTract> }> = [{ orgName: 'Grupo A', censusTracts: { '1': tract(900, 1200) } }, { orgName: 'Grupo B', censusTracts: { '2': tract(600, 6100) } }];
  const joined = summariseTracts({ ...places[0].censusTracts, ...places[1].censusTracts });
  const line = censusByPlace(places, joined, combinedCensusLine(joined, 2, { lang: 'pt' }), 'pt')!;
  expect(line.text).toMatch(/Grupo A: cerca de .* moradores.*1\.200.*Grupo B: .*6\.100/);
});
