import { test, expect } from '@playwright/test';
import {
  applyMatchCheck, applySweep, datesIn, isIn, keptOut, laterDeadline, messageTo, questionsFor, opportunitiesView, readHtml, rulesLinks, shelfOf, unusedRules, verifyCall, verifyMatches,
  type Call, type PageDoc, type RawCall, type StoredLook,
} from '../shared/opportunities';
import { get, isPublic } from '../server/services/funderPages';
import { fakeSteps, look } from '../server/services/opportunityFinder';

// FIND OPPORTUNITIES — what code decides. An invented funder; no model, no web.

const PAGE = `Edital Quintal Vivo 2027
Inscrições até 5 de fevereiro de 2027, às 18h.
Apoio de até R$ 50.000 por grupo, para hortas e quintais comunitários.
Podem participar grupos sem fins lucrativos, com ou sem CNPJ.
O projeto deverá acontecer em municípios do bioma Mata Atlântica.
Não serão aceitas propostas de grupos com contas em aberto.
Escreva para quintal@fundo.example`;
const docs: PageDoc[] = [{ url: 'https://fundo.example/quintal', text: PAGE, links: [] }];
const raw = (over: Partial<RawCall> = {}): RawCall => ({
  kind: 'open_call', own: true, title: 'Edital Quintal Vivo', funder: 'Fundo Exemplo',
  closes: { date: '2027-02-05', time: '18h', quote: 'Inscrições até 5 de fevereiro de 2027, às 18h' },
  amount: { pt: 'Até R$ 50.000 por grupo', en: 'Up to R$ 50,000 per group', quote: 'Apoio de até R$ 50.000 por grupo' },
  paysFor: { pt: 'Hortas e quintais comunitários', en: 'Community gardens', quote: 'para hortas e quintais comunitários' }, contact: 'quintal@fundo.example',
  conditions: [{ kind: 'must', topic: 'territory', pt: 'O projeto precisa ser na Mata Atlântica', en: 'The project must be in the Atlantic Forest', quote: 'O projeto deverá acontecer em municípios do bioma Mata Atlântica', ask: 'Onde seria o projeto?' }], ...over,
});
const call = (over: Partial<RawCall> = {}): Call => verifyCall(raw(over), docs, [], '2026-12-31').call!;
const sheets = [{ memberId: 'a', orgName: 'Horta A', facts: [{ id: 'O1.1', text: 'O que escolheram fazer: horta comunitária' }] }, { memberId: 'b', orgName: 'Rua B', facts: [{ id: 'O2.1', text: 'Missão: cultura' }] }];
const stored = (c: Call, matches: StoredLook['findings'][number]['matches']): StoredLook => ({ version: 1, at: '2026-12-31T12:00:00Z', themes: ['horta'], findings: [{ call: c, matches }], unread: [], pages: 1 });
const fit = { memberId: 'a', orgName: 'Horta A', fits: true, why: { pt: 'Quer uma horta', en: 'Wants a garden' }, fact: 'x', clash: null };

test('a sentence without its passage, a number and a date the page does not give are not kept', () => {
  const { call: c, dropped } = verifyCall(raw({
    closes: { date: '2027-02-15', quote: 'Inscrições até 5 de fevereiro de 2027' }, places: { pt: '20 grupos', en: '20 groups', quote: 'serão escolhidos 20 grupos' },
    amount: { pt: 'Até R$ 80.000', en: 'Up to R$ 80,000', quote: 'Apoio de até R$ 50.000 por grupo' }, contact: 'outro@fundo.example',
  }), docs, [], '2026-12-31');
  expect([c!.closes, c!.places, c!.amount, c!.contact]).toEqual([null, null, null, null]);
  expect(dropped).toHaveLength(3);
  // Without a closing date and without the word that it is open all year, it is not shown as open.
  expect(shelfOf(c!, '2026-12-31')).toBe('closed');
  expect(call().closes).toMatchObject({ date: '2027-02-05', time: '18h' });
});

test('the same amount in words and in both languages is the same amount', () => {
  const d = [{ ...docs[0], text: `${PAGE}\nMeta de R$ 100 mil ou R$ 1,5 milhão.` }], a = (pt: string, en: string) => verifyCall(raw({ amount: { pt, en, quote: 'Meta de R$ 100 mil' } }), d, [], '2026-12-31').call!.amount;
  expect(a('R$ 100 mil', 'R$100,000')).not.toBeNull();
  expect(a('R$ 1,5 milhão', 'R$1,500,000')).not.toBeNull();
  expect(a('R$ 200 mil', 'R$200,000')).toBeNull();
  const cents = [{ ...docs[0], text: `${PAGE}\nAté R$100.000,00 no eixo 02` }];
  expect(verifyCall(raw({ amount: { pt: 'Até R$ 100 mil', en: 'Up to R$100,000', quote: 'Até R$100.000,00' } }), cents, [], '2026-12-31').call!.amount).not.toBeNull();
  // Written with zeros on the page and in words by us.
  expect(a('R$ 50 mil', 'R$50,000')).not.toBeNull();
});

test('a news site is a lead, never a source', () => {
  expect(verifyCall(raw({ own: false }), docs, [], '2026-12-31').call).toBeNull();
  expect(verifyCall(raw({ kind: 'other' }), docs, [], '2026-12-31').call).toBeNull();
});

test('dates are read as people write them, and an extension is noticed', () => {
  expect(datesIn('de 06/03/2026 a 30/04/2026, 1º de março de 2027, March 5, 2027')).toEqual(['2026-03-06', '2026-04-30', '2027-03-01', '2027-03-05']);
  expect(datesIn('até 31/02/2027 e 40/13/2027')).toEqual([]);
  // The dry run's mistake: 19 April read, 30 April valid.
  expect(laterDeadline('Inscrições até 19 de abril de 2026.\nO prazo para inscrições encerra-se em 30 de abril de 2026.', '2026-04-19')).toBe('2026-04-30');
  // "8.2" is a section of the rules, not 8 February.
  expect(datesIn('conforme o item 8.2 e 05.02.2027', 2027)).toEqual(['2027-02-05']);
  expect(laterDeadline('Inscrições até 19 de abril de 2026.\nResultado: divulgação até 30 de junho de 2026.', '2026-04-19')).toBeNull();
});

test('every rule nobody used goes to the second reader, and what it adds needs its passage', () => {
  const rest = unusedRules(PAGE, [raw().conditions[0].quote]);
  expect(rest).toEqual(['Podem participar grupos sem fins lucrativos, com ou sem CNPJ.', 'Não serão aceitas propostas de grupos com contas em aberto.']);
  const m = (quote: string) => ({ kind: 'excludes' as const, topic: 'accounts' as const, pt: 'Sem contas em aberto', en: 'No open accounts', quote, ask: 'As contas foram fechadas?' });
  const c = applySweep(call(), { missed: [m('Não serão aceitas propostas de grupos com contas em aberto'), m('é proibido ter dívidas com o município')], wrong: [{ id: 'amount', why: 'x' }] }, docs);
  expect(c.conditions.map(x => x.id)).toEqual(['R1', 'R2']);
  expect(c.amount).toBeNull();
});

test('an answer without a fact of theirs is a question, and so is a rule left out', () => {
  const c = applySweep(call({ conditions: [{ ...raw().conditions[0], quote: 'Podem participar grupos sem fins lucrativos' }] }), { missed: [{ kind: 'must', topic: 'cnpj', pt: 'Com ou sem CNPJ', en: 'With or without', quote: 'com ou sem CNPJ', ask: 'Têm CNPJ?' }], wrong: [] }, docs);
  const m = verifyMatches({ groups: [
    { org: 'O1', fits: true, fact: 'O1.1', why: { pt: 'Quer uma horta', en: 'Wants a garden' }, answers: [{ condition: 'R1', state: 'fails', fact: 'O1.1' }] },
    // The other group's fact proves nothing about this one.
    { org: 'O2', fits: true, fact: 'O1.1', why: { pt: 'x', en: 'x' }, answers: [{ condition: 'R1', state: 'ok', fact: 'O1.1' }] },
  ] }, c, sheets);
  expect(m[0].answers.map(a => a.state)).toEqual(['fails', 'ask']);
  expect(m[1]).toMatchObject({ fits: false, why: null });
  expect(m[1].answers.map(a => a.state)).toEqual(['ask', 'ask']);
  expect(applyMatchCheck(m, { wrong: [{ org: 'O1', condition: 'R1', why: 'x' }] })[0].answers[0].state).toBe('ask');
  expect(applyMatchCheck(m, { wrong: [{ org: 'O1', condition: null, why: 'x' }] })[0].fits).toBe(false);
});

test('what the city decides is one answer for everybody, unless a group works elsewhere', () => {
  const c = applySweep(call(), { missed: [{ kind: 'must', topic: 'who', pt: 'Sem fins lucrativos', en: 'Non-profit', quote: 'Podem participar grupos sem fins lucrativos', ask: 'São sem fins lucrativos?' }, { kind: 'must', topic: 'accounts', pt: 'Contas', en: 'Accounts', quote: 'Não serão aceitas propostas de grupos com contas em aberto', ask: 'Contas?' }], wrong: [] }, docs);
  const answer = (over = {}) => ({ everyone: [{ condition: 'R1', state: 'fails' as const, fact: 'C2' }], evident: ['R2', 'R3'], groups: [{ org: 'O1', fits: true, fact: 'O1.1', why: { pt: 'x', en: 'x' }, answers: [] }, { org: 'O2', fits: true, fact: 'O2.1', why: { pt: 'x', en: 'x' }, answers: [{ condition: 'R1', state: 'ok' as const, fact: 'O2.1' }] }], ...over });
  expect(keptOut(answer(), c)).toBe('R1');
  // Only a fact of the city can keep everybody out.
  expect(keptOut(answer({ everyone: [{ condition: 'R1', state: 'fails', fact: 'O1.1' }] }), c)).toBeNull();
  const m = verifyMatches(answer(), c, sheets);
  // Evident: not asked. About accounts nothing is evident.
  expect(m.map(x => x.answers.map(a => a.state))).toEqual([['fails', 'ok', 'ask'], ['ok', 'ok', 'ask']]);
  // Nor what is evident into one, for want of a fact.
  expect(applyMatchCheck(m, { wrong: [{ org: 'O1', condition: 'R2', why: 'x' }] })[0].answers[1].state).toBe('ok');
  // The second reader cannot turn the city's answer into a question.
  expect(applyMatchCheck(m, { wrong: [{ org: 'O1', condition: 'R1', why: 'x' }] })[0].answers[0].state).toBe('fails');
});

test('the page: three at most by date, a failed rule keeps a group out and is said, a decision stays', () => {
  const c = call(), ask = c.conditions.map(x => ({ condition: x.id, state: 'ask' as const, fact: null })), no = c.conditions.map(x => ({ condition: x.id, state: 'fails' as const, fact: 'Bioma: Pampa' }));
  const v = (l: StoredLook, d = {}, day = '2026-12-31') => opportunitiesView(l, d, day, 'pt', { running: false, failed: false });
  const one = v(stored(c, [{ ...fit, answers: ask }]));
  expect(one.now[0]).toMatchObject({ daysLeft: 36, when: 'Até 5 de fevereiro de 2027, 18h' });
  expect(one.now[0].groups[0].ask).toEqual(['Onde seria o projeto?']);
  expect(v(stored(c, [{ ...fit, answers: no }])).now).toHaveLength(0);
  const shut = stored(c, []); shut.findings[0].out = 'R1';
  const none = v(shut);
  expect([none.now.length, none.no[0].why]).toEqual([0, 'O projeto precisa ser na Mata Atlântica.']);
  // The day after, it is closed by itself.
  const after = v(stored(c, [{ ...fit, answers: ask }]), {}, '2027-02-06');
  expect([after.now.length, after.later[0].when]).toEqual([0, 'Fechou em 5 de fevereiro de 2027']);
  expect(v(stored(c, [{ ...fit, answers: ask }]), { [c.id]: { is: 'aside', by: '', at: '' } }).aside).toHaveLength(1);
  const many = stored(c, []); many.findings = [1, 2, 3, 4].map(i => ({ call: { ...c, id: `c${i}`, closes: { date: `2027-02-0${9 - i}`, time: null, quote: '' } }, matches: [{ ...fit, answers: ask }] }));
  expect([v(many).now.map(x => x.closes), v(many).more.length]).toEqual([['2027-02-05', '2027-02-06', '2027-02-07'], 1]);
});

test('what the group must raise or risk is said before what it pays; nothing is claimed about dates the page does not give', () => {
  const said = { pt: 'Arrecadar R$ 10 mil em 30 dias, ou não recebe nada', en: 'Raise R$10,000', quote: 'arrecadar R$ 10 mil em 30 dias' };
  const d = [{ ...docs[0], text: `${PAGE}\nO grupo deve arrecadar R$ 10 mil em 30 dias.\nPublicado em 28/11/2025` }];
  const c = verifyCall(raw({ brings: said, paysFor: { pt: 'Paga hortas', en: 'Gardens', quote: 'para hortas e quintais' } }), d, [], '2026-12-31').call!, m = { ...fit, answers: [] };
  const text = messageTo(c, m);
  expect(text.indexOf('arrecadar R$ 10 mil em 30 dias, ou não recebe nada')).toBeGreaterThan(0);
  expect(text.indexOf('arrecadar')).toBeLessThan(text.indexOf('O que paga: hortas.'));
  expect(text).toContain('5 de fevereiro de 2027, 18h.');
  expect(opportunitiesView(stored(c, [m]), {}, '2026-12-31', 'pt', { running: false, failed: false }).now[0].paysFor).toBe('Hortas.');
  const door = verifyCall(raw({ kind: 'recognition', closes: null, published: { date: '2025-11-28', quote: 'Publicado em 28/11/2025' } }), d, [], '2026-12-31').call!;
  const v = opportunitiesView(stored(door, [m]), {}, '2026-12-31', 'pt', { running: false, failed: false });
  expect(v.doors[0].when).toBe('A página não diz até quando, e é de 28 de novembro de 2025');
  expect(messageTo(door, m)).toContain('Encontramos um cadastro');
  expect(messageTo(door, m)).not.toContain('ano todo');
});

test('the questions likeliest to be a no for this group come first', () => {
  const extra = { kind: 'must' as const, topic: 'who' as const, pt: 'Sem fins lucrativos', en: 'Non-profit', quote: 'Podem participar grupos sem fins lucrativos', ask: 'A cooperativa é sem fins lucrativos?' };
  const c = call({ conditions: [raw().conditions[0], extra] }), answers = c.conditions.map(x => ({ condition: x.id, state: 'ask' as const, fact: null }));
  expect(questionsFor(c, { ...fit, answers })[0]).toBe('Onde seria o projeto?');
  expect(questionsFor(c, { ...fit, answers, first: ['R2', 'nope'] })[0]).toBe('A cooperativa é sem fins lucrativos?');
});

test('a weaker link keeps its questions and message; a failed rule is said, whatever the model called the link', () => {
  const c = call(), ask = [{ condition: 'R1', state: 'ask' as const, fact: null }], no = [{ condition: 'R1', state: 'fails' as const, fact: 'Lugar: Pampa' }];
  const view = (l: StoredLook) => opportunitiesView(l, {}, '2026-12-31', 'pt', { running: false, failed: false });
  const v = view(stored(c, [{ ...fit, memberId: 'b', orgName: 'Rua B', fits: false, answers: ask }, { ...fit, answers: ask }, { ...fit, memberId: 'd', orgName: 'Praça D', fits: false, answers: no }])).now[0];
  expect(v.groups.map(g => [g.orgName, g.weaker, g.ask.length])).toEqual([['Horta A', false, 1], ['Rua B', true, 1]]);
  expect(v.groups[1].message).toContain('Onde seria o projeto?');
  expect(v.cannot).toEqual([{ orgName: 'Praça D', why: 'O projeto precisa ser na Mata Atlântica.' }]);
  // On weak links alone a call is not put in front, and is not lost.
  const weak = view(stored(c, [{ ...fit, fits: false, answers: ask }]));
  expect([weak.now.length, weak.more.length]).toEqual([0, 1]);
});

test('what can be lost is never shortened, however it is written; the next round is beside the deadline', () => {
  const x = (pt: string) => ({ pt, en: pt, quote: 'para hortas e quintais comunitários' });
  const text = messageTo({ ...call(), brings: x('Arrecadar R$ 10 mil. Caso a meta não seja atingida, o grupo não recebe nada.'), payout: x('Só depois de provar os gastos'), again: x('De março a maio. Depois há outras.') }, { ...fit, answers: [] });
  expect(text).toContain('arrecadar R$ 10 mil. Caso a meta não seja atingida, o grupo não recebe nada.');
  expect(text).toContain('Quando o dinheiro chega: só depois de provar os gastos.');
  expect(text).toContain('Haverá outra rodada: de março a maio.');
});

test('the message asks and promises nothing', () => {
  const c = call(), text = messageTo(c, { ...fit, answers: [{ condition: 'R1', state: 'ask', fact: null }] });
  expect(text).toContain('O que paga: hortas e quintais comunitários.');
  expect(text).toContain('• Onde seria o projeto?');
  expect(text).toContain('Se não fizer, tudo bem.');
});

test('a page is read as text, with the files that hold its rules', () => {
  const d = readHtml('<script>x()</script><h1>Edital &amp; Regras</h1><p>At&eacute; 5<br>dias</p><a href="/a/edital-2027.pdf#p2">Edital</a><a href="/r/resultado.pdf">Resultado</a><a href="javascript:x()">x</a><a href="retificacao.pdf">1ª retificação</a>', 'https://fundo.example/p/');
  expect(d.text).toContain('Edital & Regras\nAté 5\ndias');
  expect(rulesLinks(d)).toEqual(['https://fundo.example/p/retificacao.pdf', 'https://fundo.example/a/edital-2027.pdf']);
  expect(isIn('Podem participar […] sem CNPJ', PAGE)).toBe(true);
  expect(isIn('sem CNPJ […] Podem participar', PAGE)).toBe(false);
});

test('an address inside the server is never opened', async () => {
  for (const ip of ['127.0.0.1', '10.1.2.3', '169.254.169.254', '172.20.0.1', '192.168.1.1', '100.64.0.1', '0.0.0.0', '::1', '::ffff:127.0.0.1', 'fd00::1', 'fe80::1', '64:ff9b::7f00:1', '2002:7f00:1::']) expect(isPublic(ip), ip).toBe(false);
  for (const ip of ['200.160.2.3', '2804:14c::1']) expect(isPublic(ip), ip).toBe(true);
  for (const u of ['http://127.0.0.1/', 'http://[::1]/', 'http://localhost/', 'http://2130706433/', 'file:///etc/passwd', 'http://user:x@example.com/', 'http://example.com:5432/']) await expect(get(u), u).rejects.toThrow();
});

test('one look: the search sees themes only, a page that does not open is named', async () => {
  const seen: unknown[] = [];
  const got = await look(sheets, [], '2026-12-31', { ...fakeSteps, search: async (brief, day) => { seen.push(brief); return fakeSteps.search(brief, day); } });
  expect(seen).toHaveLength(5);
  expect(seen[4]).toBe('Estes temas:\n- água da chuva, jardim de chuva, drenagem, saneamento comunitário\n- horta comunitária urbana, compostagem, viveiro');
  expect(JSON.stringify(seen)).not.toMatch(/Horta A|Rua B|Missão/);
  expect(got.findings[0].call.conditions).toHaveLength(2);
  // The three lists that are always opened do not open here, and are named too.
  expect(got.unread.map(u => u.title)).toContain('Fundo que não abre');
  expect(got.unread).toHaveLength(4);
  // More addresses than one look reads: the rest is named, not dropped.
  const few = await look(sheets, [], '2026-12-31', { ...fakeSteps, search: async () => [1, 2, 3, 4].map(i => ({ url: `https://fechado.example/${i}`, title: `n${i}`, funder: 'x' })) }, 5);
  expect(few.unread.filter(u => /^n\d/.test(u.title))).toHaveLength(4);
  await expect(look(sheets, [], '2026-12-31', { ...fakeSteps, search: async () => null })).rejects.toThrow('no search answered');
  // No rule found is not "no rules": it goes to the list of pages not read.
  const bare = await look(sheets, [], '2026-12-31', { ...fakeSteps, read: async (d, t) => ({ ...(await fakeSteps.read(d, t))!, conditions: [] }), sweep: async () => ({ missed: [], wrong: [] }) });
  expect([bare.findings.length, bare.unread.some(u => u.title === 'Edital Águas do Bairro')]).toEqual([0, true]);
  // Without the second reader of the rules, the call is not shown as if they were all there.
  const half = await look(sheets, [], '2026-12-31', { ...fakeSteps, sweep: async () => null });
  expect([half.findings.length, half.unread.length]).toEqual([0, 5]);
});
