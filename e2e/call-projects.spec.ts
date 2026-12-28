import { test, expect } from '@playwright/test';
import { amountsIn, amountInQuote, quoteIn, verifyReading, lineUp, contradictionsOf, reviewScreen, inventsNumber, plainSummary, outcomeOf, aliasesFrom, lineUpKnown, askedOf, type CallFileText, type RawReading, type PlatformProposal, carryAnswers, factsOf, isGenericLine, partKey, projectsOf, replyKey, type Answers } from '../shared/call-projects';
import { matchOrgName, suggestOrgName } from '../shared/network-solutions';
import { keepGuesses } from '../server/services/callFileReader';

// PROJECTS FROM A CALL'S FILES — read by a model, checked and lined up here
// (shared/call-projects.ts, docs/call-files.md).
//
// The call, the organisations and every figure are invented. This repository
// is public and a network's real application is not ours to publish.

const SHEET = `## Ficha 1 — Associação Aurora
Subprojeto: Quintal que Bebe a Chuva
Local: Rua das Acácias, 120, bairro Morro Alto. O terreno é da associação de moradores vizinha e ainda não há termo de uso.
Valor total do subprojeto: R$ 800\\.000,00
- Jardim de chuva no pátio \\(180 m²\\): R$ 95\\.000,00
- Horta comunitária: R$ 40\\.000,00
- Caminhão para coleta: R$ 250\\.000,00
- Equipe e formação: R$ 300\\.000,00
As oficinas formam jovens para empregos verdes.

## Ficha 2 — Coletivo Beira-Rio
Subprojeto: Escola de Mídia do Bairro
Oficinas de vídeo e redes sociais para jovens. Valor total: R$ 300\\.000,00
- Equipamentos de gravação: R$ 60\\.000,00

## Ficha 3 — Grupo Sementeira do Vale
Subprojeto: Telhado vivo
Valor total: R$ 500\\.000,00`;

const BUDGET = `## Sheet: Orçamento
Organização | Total
Associação Aurora | 900000
Coletivo Beira-Rio | 300000`;

// As the reader hands files over: markdown's escapes removed once, at load.
const FILES: CallFileText[] = [
  { id: 'doc', filename: 'candidatura.docx', text: SHEET.replace(/\\([^\w\s])/g, '$1') },
  { id: 'xls', filename: 'orcamento.xlsx', text: BUDGET },
];

const PLATFORM: PlatformProposal[] = [
  { memberId: 'a', orgName: 'Associação Aurora', solutionId: 'jardins-de-chuva', solutionLabel: 'Jardins de chuva', budget: { low: 40000, high: 110000 } },
  { memberId: 'b', orgName: 'Coletivo Beira-Rio', solutionId: 'hortas-urbanas', solutionLabel: 'Hortas urbanas', budget: null },
  { memberId: 'c', orgName: 'Instituto Quatro Ventos', solutionId: 'biovaletas', solutionLabel: 'Biovaletas', budget: null },
];

const aurora = (over: Partial<RawReading> = {}): RawReading => ({
  organisation: { name: 'Associação Aurora', file: 0, quote: 'Ficha 1 — Associação Aurora' },
  title: 'Quintal que Bebe a Chuva',
  summary: 'Um jardim de chuva e uma horta no pátio da associação.',
  place: { value: 'Rua das Acácias, 120, Morro Alto', file: 0, quote: 'Local: Rua das Acácias, 120, bairro Morro Alto' },
  totals: [
    { amount: 800000, file: 0, quote: 'Valor total do subprojeto: R$ 800.000,00' },
    { amount: 900000, file: 1, quote: 'Associação Aurora | 900000' },
  ],
  items: [
    { name: 'Jardim de chuva no pátio', technique: 'jardim de chuva', kind: 'sbn', level: 'linha', amount: 95000, size: '180 m²', file: 0, quote: 'Jardim de chuva no pátio (180 m²): R$ 95.000,00' },
    { name: 'Horta comunitária', technique: 'horta comunitária', kind: 'sbn-comunitaria', level: 'linha', amount: 40000, file: 0, quote: 'Horta comunitária: R$ 40.000,00' },
    { name: 'Caminhão para coleta', technique: 'caminhão', kind: 'outro', level: 'linha', amount: 250000, file: 0, quote: 'Caminhão para coleta: R$ 250.000,00' },
  ],
  land: { value: 'Terreno da associação vizinha, sem termo de uso', file: 0, quote: 'ainda não há termo de uso' },
  cobenefits: [{ tag: 'empregos-verdes', file: 0, quote: 'formam jovens para empregos verdes' }],
  ...over,
});

test.describe('call projects — what a passage has to prove', () => {
  test('amounts are read in the forms an application and a spreadsheet use', () => {
    expect(amountsIn('R$ 1.200.000,00')).toEqual([1200000]);
    expect(amountsIn('R$ 1\\.200\\.000,00 (um milhão)')).toContain(1200000);
    expect(amountsIn('Associação Aurora | 900000')).toEqual([900000]);
    expect(amountsIn('143250.5')).toEqual([143250.5]);
    expect(amountsIn('cerca de 1,2 milhão')).toEqual([1200000]);
    expect(amountsIn('R$ 20 mil')).toEqual([20000]);
    expect(amountInQuote(95000, 'Jardim de chuva (180 m²): R$ 95.000,00')).toBe(true);
    expect(amountInQuote(95000, 'Jardim de chuva (180 m²)')).toBe(false);
  });

  test('a passage counts whatever its case, quoting and markdown escapes — and only if it is there', () => {
    expect(quoteIn('valor total do subprojeto: R$ 800.000,00', FILES[0].text)).toBe(true);
    expect(quoteIn('Valor total do subprojeto: R$ 800\\.000,00', FILES[0].text)).toBe(true);
    expect(quoteIn('“Local: Rua das Acácias, 120”', FILES[0].text)).toBe(true);
    expect(quoteIn('Valor total do subprojeto: R$ 850.000,00', FILES[0].text)).toBe(false);
    expect(quoteIn('R$', FILES[0].text)).toBe(false); // too short to prove anything
  });

  test('a reading keeps what its passages prove and names what it drops', () => {
    const p = verifyReading(aurora({
      totals: [
        { amount: 800000, file: 0, quote: 'Valor total do subprojeto: R$ 800.000,00' },
        { amount: 750000, file: 0, quote: 'Valor total do subprojeto: R$ 800.000,00' },   // the amount is not in its passage
        { amount: 990000, file: 0, quote: 'Total aprovado: R$ 990.000,00' },              // the passage is in no file
      ],
    }), FILES)!;
    expect(p.totals.map(t => t.amount)).toEqual([800000]);
    expect(p.dropped).toHaveLength(2);
    expect(p.items).toHaveLength(3);
    expect(p.items[0].solutionId).toBe('jardins-de-chuva');
    expect(p.land?.value).toContain('sem termo de uso');
    expect(p.cobenefits.map(c => c.tag)).toEqual(['empregos-verdes']);
  });

  test('which file a passage is in is found, not believed', () => {
    const p = verifyReading(aurora({ totals: [{ amount: 900000, file: 0, quote: 'Associação Aurora | 900000' }] }), FILES)!;
    expect(p.totals).toHaveLength(1);
    expect(p.totals[0].source.filename).toBe('orcamento.xlsx');
  });

  test('an item whose price is not in its passage is kept without the price', () => {
    const p = verifyReading(aurora({ items: [{ name: 'Horta comunitária', technique: 'horta', kind: 'sbn-comunitaria', level: 'linha', amount: 70000, file: 0, quote: 'Horta comunitária: R$ 40.000,00' }] }), FILES)!;
    expect(p.items[0].amount).toBeNull();
    expect(p.dropped.join(' ')).toContain('70000');
  });

  test('a project whose organisation is not in the files is not a project', () => {
    expect(verifyReading(aurora({ organisation: { name: 'Associação Fantasma', file: 0, quote: 'Ficha 9 — Associação Fantasma' } }), FILES)).toBeNull();
  });
});

test.describe('call projects — lined up with the platform', () => {
  test('the same solution on both sides is an overlap, priced against the platform range', () => {
    const l = lineUp(verifyReading(aurora(), FILES)!, PLATFORM);
    expect(l.memberId).toBe('a');
    expect(l.relation).toBe('overlap');
    expect(l.overlap?.name).toBe('Jardim de chuva no pátio');
    expect(l.price).toBe('inside');
    expect(l.natureBased).toBe(135000);
    expect(l.priced).toBe(385000);
  });

  test('a price outside the published range is marked', () => {
    const raw = aurora(); raw.items[0] = { ...raw.items[0], amount: 250000, quote: 'Caminhão para coleta: R$ 250.000,00' };
    expect(lineUp(verifyReading(raw, FILES)!, PLATFORM).price).toBe('outside');
  });

  test('two totals for one project are a contradiction, shown with both sources', () => {
    const c = contradictionsOf(verifyReading(aurora(), FILES)!);
    expect(c).toHaveLength(1);
    expect(c[0].values.map(v => v.amount).sort()).toEqual([800000, 900000]);
    expect(new Set(c[0].values.map(v => v.source.filename)).size).toBe(2);
  });

  test('a subtotal is shown and never summed', () => {
    const raw = aurora();
    raw.items.push({ name: 'Infraestrutura verde', technique: 'infraestrutura', kind: 'sbn', level: 'grupo', amount: 95000, file: 0, quote: 'Jardim de chuva no pátio (180 m²): R$ 95.000,00' });
    const l = lineUp(verifyReading(raw, FILES)!, PLATFORM);
    expect(l.natureBased).toBe(135000);
  });

  test('a known organisation with a different project is "different"; an unknown one is never guessed', () => {
    const beira = verifyReading({
      organisation: { name: 'Coletivo Beira-Rio', file: 0, quote: 'Ficha 2 — Coletivo Beira-Rio' }, title: 'Escola de Mídia do Bairro', summary: 'Oficinas de vídeo.',
      totals: [{ amount: 300000, file: 0, quote: 'Valor total: R$ 300.000,00' }],
      items: [{ name: 'Equipamentos de gravação', technique: 'equipamentos', kind: 'outro', level: 'linha', amount: 60000, file: 0, quote: 'Equipamentos de gravação: R$ 60.000,00' }], cobenefits: [],
    }, FILES)!;
    expect(lineUp(beira, PLATFORM).relation).toBe('different');
    const vale = verifyReading({
      organisation: { name: 'Grupo Sementeira do Vale', file: 0, quote: 'Ficha 3 — Grupo Sementeira do Vale' }, title: 'Telhado vivo', summary: 'Um telhado verde.',
      totals: [{ amount: 500000, file: 0, quote: 'Valor total: R$ 500.000,00' }], items: [], cobenefits: [],
    }, FILES)!;
    const l = lineUp(vale, PLATFORM);
    expect(l.memberId).toBeNull();
    expect(l.relation).toBe('unknown-org');
    expect(reviewScreen(l, FILES).options.some(o => o.suggested)).toBe(false);
  });
});

test.describe('call projects — the screen a coordinator answers', () => {
  const lined = () => lineUp(verifyReading(aurora(), FILES)!, PLATFORM);

  test('an overlap asks one thing and names what is being confirmed', () => {
    const s = reviewScreen(lined(), FILES, null, 'Edital Verde');
    expect(s.kind).toBe('same');
    expect(s.question).toContain('Jardim de chuva no pátio');
    expect(s.question).toContain('Associação Aurora');
    expect(s.options.map(o => o.id)).toEqual(['same', 'off']);
    expect(s.options[0].then).toContain('contado uma vez');
    expect(s.summary).toBe(plainSummary(lined()));
  });

  test("the model's words are used only when every amount in them was read", () => {
    const good = reviewScreen(lined(), FILES, { summary: 'A Aurora planejou um jardim de chuva. O edital inclui esse jardim (R$ 95.000) num projeto de R$ 800.000.', ask: [] });
    expect(good.summary).toContain('R$ 95.000');
    const bad = reviewScreen(lined(), FILES, { summary: 'A Aurora planejou um jardim de chuva. O edital pede R$ 2.500.000 para ele.', ask: [] });
    expect(bad.summary).toBe(plainSummary(lined()));
    expect(inventsNumber('são 5 escolas e 180 m²', lined())).toBe(false);
  });

  test('a point to ask the organisation must rest on a passage that exists', () => {
    const s = reviewScreen(lined(), FILES, { summary: 'x', ask: [
      { point: 'O terreno é de outra associação e não há termo de uso.', file: 0, quote: 'ainda não há termo de uso' },
      { point: 'A prefeitura já negou a obra.', file: 0, quote: 'a prefeitura negou a obra' },
      { point: 'Na plataforma a organização disse que não quer horta.', file: -1, quote: '' },
    ] });
    expect(s.ask.map(a => a.point)).toEqual(['O terreno é de outra associação e não há termo de uso.', 'Na plataforma a organização disse que não quer horta.']);
    expect(s.ask[0].source?.filename).toBe('candidatura.docx');
    expect(s.ask[1].source).toBeNull();
  });
});

test.describe('call projects — what the answers add up to', () => {
  const beira = (): RawReading => ({
    organisation: { name: 'Coletivo Beira-Rio', file: 0, quote: 'Ficha 2 — Coletivo Beira-Rio' },
    title: 'Escola de Mídia do Bairro', summary: 'Oficinas de vídeo.',
    totals: [{ amount: 300000, file: 0, quote: 'Valor total: R$ 300.000,00' }],
    items: [{ name: 'Equipamentos de gravação', technique: 'equipamento', kind: 'outro', level: 'linha', amount: 60000, file: 0, quote: 'Equipamentos de gravação: R$ 60.000,00' }],
    cobenefits: [],
  });
  const sementeira = (): RawReading => ({
    organisation: { name: 'Grupo Sementeira do Vale', file: 0, quote: 'Ficha 3 — Grupo Sementeira do Vale' },
    title: 'Telhado vivo', summary: 'Um telhado verde.',
    totals: [{ amount: 500000, file: 0, quote: 'Valor total: R$ 500.000,00' }],
    items: [{ name: 'Telhado vivo', technique: 'telhado verde', kind: 'sbn', level: 'linha', file: 0, quote: 'Subprojeto: Telhado vivo' }],
    cobenefits: [],
  });
  const projects = () => [aurora(), beira(), sementeira()].map(r => verifyReading(r, FILES)!);
  const [A, B, S] = projects().map(p => p.key);

  test('nothing is counted until somebody answers', () => {
    const o = outcomeOf(projects(), PLATFORM, {});
    expect(o.totals.asked.n).toBe(0);
    expect(o.open).toBe(4); // Aurora's one project, Beira-Rio's two, the unknown organisation's one
    // The organisation the call does not mention keeps what it has, counted.
    expect(o.orgs.find(g => g.memberId === 'c')!.rows.map(r => [r.origin, r.state])).toEqual([['platform', 'in']]);
  });

  test('"the same" is one row with both origins; the two amounts are never added to each other', () => {
    const o = outcomeOf(projects(), PLATFORM, { [A]: { choice: 'same' } });
    const rows = o.orgs.find(g => g.memberId === 'a')!.rows;
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ origin: 'both', state: 'in', platform: { low: 40000, high: 110000 }, asked: { low: 800000, high: 900000 }, natureBased: 135000 });
    expect(rows[0].shared).toMatchObject({ name: 'Jardim de chuva no pátio', amount: 95000, price: 'inside' });
    expect(o.totals.platform).toMatchObject({ low: 40000, high: 110000, n: 1 });
    expect(o.totals.asked).toMatchObject({ low: 800000, high: 900000, n: 1 });
  });

  test("the answer about the application's own contradictions decides which total is shown", () => {
    const l = lineUp(projects()[0], PLATFORM);
    expect(askedOf(l, 'range')).toEqual({ low: 800000, high: 900000 });
    expect(askedOf(l, 'high')).toEqual({ low: 900000, high: 900000 });
    expect(askedOf(l, 'low')).toEqual({ low: 800000, high: 800000 });
  });

  test('"something is off" is shown with its note and not counted', () => {
    const o = outcomeOf(projects(), PLATFORM, { [A]: { choice: 'off', note: 'O jardim fica em outro endereço.' } });
    expect(o.off).toBe(1);
    expect(o.orgs.find(g => g.memberId === 'a')!.rows[0]).toMatchObject({ state: 'off', note: 'O jardim fica em outro endereço.' });
    expect(o.totals.asked.n).toBe(0);
  });

  test('two different projects: each choice keeps one, both, or neither yet', () => {
    const states = (choice: string) => outcomeOf(projects(), PLATFORM, { [B]: { choice } }).orgs.find(g => g.memberId === 'b')!.rows.map(r => `${r.origin}:${r.state}`);
    expect(states('both')).toEqual(['platform:in', 'call:in']);
    expect(states('platform')).toEqual(['platform:in', 'call:out']);
    expect(states('file')).toEqual(['platform:out', 'call:in']);
    expect(states('ask')).toEqual(['platform:open', 'call:open']);
  });

  test('a name somebody matched moves the project, and is remembered for the next call', () => {
    const answers = { [`who:${S}`]: { choice: 'member', memberId: 'c' } };
    expect(lineUp(projects()[2], PLATFORM).relation).toBe('unknown-org');
    expect(lineUpKnown(projects()[2], PLATFORM, answers).memberId).toBe('c');
    // A later call that writes the same name: no answer of its own, the earlier one applies.
    const aliases = aliasesFrom([{ projects: projects(), answers }]);
    expect(lineUpKnown(projects()[2], PLATFORM, {}, aliases).memberId).toBe('c');
    // "Not of the network" in this call is not overridden by an older answer.
    expect(lineUpKnown(projects()[2], PLATFORM, { [`who:${S}`]: { choice: 'outside' } }, aliases).memberId).toBeNull();
  });

  test('an organisation outside the network is on record once somebody says so; unsure stays open', () => {
    const row = (choice: string) => outcomeOf(projects(), PLATFORM, { [`who:${S}`]: { choice } }).orgs.find(g => !g.inNetwork)!.rows[0];
    expect(row('outside')).toMatchObject({ origin: 'call', state: 'in', natureBased: null, natureBasedUnpriced: ['Telhado vivo'] });
    expect(row('unsure').state).toBe('open');
  });

  test('only the points a coordinator kept are listed to ask, with their passage', () => {
    const words = { [A]: { summary: 'Um jardim de chuva.', ask: [
      { point: 'O terreno tem termo de uso?', file: 0, quote: 'ainda não há termo de uso' },
      { point: 'Quem cuida da horta?', file: 0, quote: 'Horta comunitária: R$ 40.000,00' },
    ] } };
    const o = outcomeOf(projects(), PLATFORM, { [A]: { choice: 'same', ask: [0] } }, { files: FILES, words });
    expect(o.asks).toBe(1);
    expect(o.orgs.find(g => g.memberId === 'a')!.ask[0]).toMatchObject({ point: 'O terreno tem termo de uso?', source: { filename: 'candidatura.docx' } });
  });

  test('a point unticked on the project screen is gone, even when the "who is this" answer once carried it', () => {
    const words = { [A]: { summary: 'x', ask: [{ point: 'O terreno tem termo de uso?', file: -1, quote: '' }] } };
    const asks = (answers: Answers) => outcomeOf(projects(), PLATFORM, answers, { files: FILES, words }).asks;
    const who = { choice: 'member', memberId: 'a', ask: [0] };
    expect(asks({ [`who:${A}`]: who })).toBe(1); // answered before the points moved to the project screen
    expect(asks({ [`who:${A}`]: who, [A]: { choice: 'same', ask: [] } })).toBe(0);
    expect(asks({ [`who:${A}`]: who, [A]: { choice: 'same', ask: [0] } })).toBe(1);
  });

  test('who an organisation is gets asked once: never among the points, and the others keep their number', () => {
    const l = lineUp(verifyReading(aurora(), FILES)!, PLATFORM);
    const ask = [
      { point: 'O Grupo Sementeira não aparece entre as organizações da rede: está cadastrado com outro nome?', file: -1, quote: '' },
      { point: 'A Sementeira do edital já tem cadastro na rede?', file: -1, quote: '' },
      { point: 'O terreno tem termo de uso?', file: -1, quote: '' },
      { point: 'Na plataforma a organização disse que não quer horta: o edital inclui uma. Qual vale?', file: -1, quote: '' },
    ];
    expect(reviewScreen(l, FILES, { summary: 'x', ask }).ask.map(a => a.n)).toEqual([2, 3]);
    const stranger = lineUp(verifyReading(aurora(), FILES)!, []);
    expect(reviewScreen(stranger, FILES, { summary: 'x', ask })).toMatchObject({ kind: 'who', ask: [] });
  });

  test('money for nature-based works nobody named is said, and never counted as a part', () => {
    const files = [{ ...FILES[0], text: `${FILES[0].text}\nPequenas intervenções de implantação das SbN piloto: R$ 90.000,00\nEquipes de implantação e manutenção de SbN: R$ 80.000,00` }, ...FILES.slice(1)];
    const raw = aurora(); raw.items.push({ name: 'Pequenas intervenções de implantação das SbN piloto', technique: 'intervenções', kind: 'sbn', level: 'linha', amount: 90000, file: 0, quote: 'Pequenas intervenções de implantação das SbN piloto: R$ 90.000,00' });
    raw.items.push({ name: 'Equipes de implantação e manutenção de SbN', technique: 'equipes', kind: 'outro', level: 'linha', amount: 80000, file: 0, quote: 'Equipes de implantação e manutenção de SbN: R$ 80.000,00' }); // wages, not works
    const l = lineUp(verifyReading(raw, files)!, PLATFORM);
    expect(l.natureUnnamed).toBe(90000);
    expect(l.natureBased).toBe(135000);
  });

  test('a model may suggest who an organisation is: the screen shows its reason and a person still answers', () => {
    const p = { ...verifyReading(aurora(), FILES)!, organisation: { name: 'Coop. Vinte de Maio', source: { fileId: 'f0', filename: 'x', quote: 'x' } } };
    const net = [{ ...PLATFORM[0], memberId: 'v', orgName: 'Cooperativa de Trabalho 20 de Maio' }, { ...PLATFORM[0], memberId: 'w', orgName: 'Outra' }];
    const raw = (organisation: string) => ({ suggestions: [{ name: 0, organisation, reasonPt: '“Vinte” é “20” por extenso.', reasonEn: '“Vinte” is “20” in words.' }] });
    expect(keepGuesses([p], raw('o9'), net)[0].guess).toBeUndefined();           // not on the list
    expect(keepGuesses([p], raw('Cooperativa'), net)[0].guess).toBeUndefined();
    const [guessed] = keepGuesses([p], raw('o1'), net);
    const l = lineUp(guessed, net);
    expect(l).toMatchObject({ memberId: null, relation: 'unknown-org' });          // suggested, never matched
    const s = reviewScreen(l, FILES, null, 'Fundo', 'en');
    expect(s.summary).toContain('“Vinte” is “20” in words.');
    expect(s.options[0]).toMatchObject({ id: 'likely', memberId: 'v', suggested: true });
  });

  test('the same screen in English: the labels change, the files and the stored question do not', () => {
    const l = lineUp(verifyReading(aurora(), FILES)!, PLATFORM);
    const pt = reviewScreen(l, FILES, null, 'Fundo Verde'), en = reviewScreen(l, FILES, null, 'Fundo Verde', 'en');
    expect(en.options.map(o => o.id)).toEqual(pt.options.map(o => o.id));
    expect(en.question).toContain('Jardim de chuva no pátio');
    expect(`${en.question} ${en.summary} ${en.options.map(o => `${o.label} ${o.then}`).join(' ')}`).not.toMatch(/\b(não|projeto|organização|plataforma|planejou|fica)\b/i);
    const B = projects().find(p => p.organisation.name === 'Coletivo Beira-Rio')!.key;
    const q = (lang: 'pt' | 'en') => outcomeOf(projects(), PLATFORM, { [B]: { choice: 'ask' } }, { files: FILES, lang }).orgs.flatMap(o => o.ask)[0];
    expect(q('en').point).toBe(q('pt').point); // an answer is stored under it, whatever the language
    expect(q('en').shown).toContain('portfolio');
  });

  // ── corrected, added and answered by a coordinator ──
  const read = () => projects()[0];
  const rowOf = (answers: Answers) => outcomeOf(projects(), PLATFORM, answers, { files: FILES }).orgs.find(g => g.memberId === 'a')!.rows.find(r => r.projectKey === A)!;

  test('a correction changes what is counted, never the reading, and says what the files gave', () => {
    const part = read().items.find(i => i.amount != null)!;
    const fix = { total: 700000, parts: { [partKey(part)]: { amount: 12345 } }, added: [{ name: 'Viveiro de mudas', natureBased: true, amount: 5000 }] };
    const out = projectsOf(projects(), { [`fix:${A}`]: { choice: 'fix', fix } }).find(p => p.key === A)!;
    expect(out.totals.map(t => t.amount)).toEqual([700000]);
    expect(out.items.find(i => i.name === part.name && i.byCoordination)).toMatchObject({ amount: 12345, byCoordination: { was: part.amount } });
    expect(out.items.at(-1)).toMatchObject({ name: 'Viveiro de mudas', byCoordination: { added: true } });
    expect(read().items.find(i => i.name === part.name)!.amount).toBe(part.amount);
    expect(rowOf({ [`fix:${A}`]: { choice: 'fix', fix }, [A]: { choice: 'same' } })).toMatchObject({ state: 'in', asked: { low: 700000, high: 700000 } });
  });

  test('a part taken out that a newer file writes another way asks again instead of coming back quietly', () => {
    const fix = { parts: { 'parte que nao existe mais|1': { out: true } } };
    expect(rowOf({ [`fix:${A}`]: { choice: 'fix', fix }, [A]: { choice: 'same' } }).pending).toEqual({ why: 'changed', key: A });
  });

  test('an answer holds while the facts do, and the screen opens again when they change', () => {
    expect(rowOf({ [A]: { choice: 'same', facts: factsOf(read()) } }).state).toBe('in');
    expect(rowOf({ [A]: { choice: 'same', facts: 'outros fatos' } }).pending?.why).toBe('changed');
  });

  test('a project that comes back under another title keeps its answers, corrections and replies', () => {
    const after = projects().map(p => p.key === A ? { ...p, key: 'outro titulo', title: 'Outro título' } : p);
    const rk = replyKey(A, 'Quem cuida?');
    const out = carryAnswers(projects(), after, { [A]: { choice: 'same' }, [`fix:${A}`]: { choice: 'fix' }, [rk]: { choice: 'reply', projectKey: A, point: 'Quem cuida?', note: 'O mutirão' }, __file__: { choice: 'range' } });
    expect(Object.keys(out).sort()).toEqual(['__file__', 'fix:outro titulo', 'outro titulo', replyKey('outro titulo', 'Quem cuida?')].sort());
    expect(out[replyKey('outro titulo', 'Quem cuida?')].projectKey).toBe('outro titulo');
  });

  test('money for nature-based works nobody named is not a nature-based part', () => {
    const generic = { ...read().items[0], name: 'Pequenas intervenções de implantação das SbN piloto', kind: 'sbn' as const, group: false, solutionId: null, amount: 30000 };
    expect(isGenericLine(generic)).toBe(true);
    expect(isGenericLine({ ...generic, name: 'Implantação de jardim de chuva', solutionId: 'jardins-de-chuva' })).toBe(false);
  });
});

test.describe('call projects — a name written another way', () => {
  const orgs = [{ id: 'k', orgName: 'Ksa Verde' }, { id: 'a', orgName: 'Associação Aurora' }, { id: 'n', orgName: 'Instituto Quatro Ventos' }];
  test('the one organisation it probably is, is suggested — not matched', () => {
    expect(matchOrgName('Associação casa verde', orgs)).toBeNull();
    expect(suggestOrgName('Associação casa verde', orgs)).toBe('k');
    // One shared word is not a name; neither is a word that only sounds alike; two candidates are none.
    expect(suggestOrgName('Praça Verde', orgs)).toBeNull();
    expect(suggestOrgName('Caso Virado', orgs)).toBeNull();
    expect(suggestOrgName('Casa Verde', [...orgs, { id: 'k2', orgName: 'Caza Verde' }])).toBeNull();
  });
  test('the suggestion is the first answer, and it is not counted until somebody gives it', () => {
    const files: CallFileText[] = [{ id: 'f', filename: 'c.txt', text: 'Ficha 9 — Associação casa verde\nLocal: bairro Morro Alto\nValor total: R$ 500.000,00\nOficinas de costura' }];
    const platform: PlatformProposal[] = [{ memberId: 'k', orgName: 'Ksa Verde', bairro: 'Morro Alto', solutionId: 'hortas-urbanas', solutionLabel: 'Hortas urbanas', budget: null }];
    const p = verifyReading({ organisation: { name: 'Associação casa verde', file: 0, quote: 'Ficha 9 — Associação casa verde' }, title: 'Costura', summary: 'Oficinas.',
      place: { value: 'Morro Alto', file: 0, quote: 'Local: bairro Morro Alto' }, totals: [{ amount: 500000, file: 0, quote: 'Valor total: R$ 500.000,00' }],
      items: [{ name: 'Oficinas de costura', technique: 'oficina', kind: 'outro', level: 'linha', file: 0, quote: 'Oficinas de costura' }], cobenefits: [] }, files)!;
    const l = lineUp(p, platform);
    expect(l.relation).toBe('unknown-org');
    expect(l.memberId).toBeNull();
    const s = reviewScreen(l, files, null, 'Fundo Teste');
    expect(s.options[0]).toMatchObject({ id: 'likely', memberId: 'k', label: 'Sim, é Ksa Verde', suggested: true });
    expect(s.summary).toContain('no mesmo bairro (Morro Alto)');
    expect(outcomeOf([p], platform, {}).totals.asked.n).toBe(0);
  });
});
