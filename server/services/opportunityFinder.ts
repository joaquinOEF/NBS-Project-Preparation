// Find opportunities: the steps that ask a model. docs/opportunities.md.
//
//   themes   sees what each group told us      → themes from a fixed list
//   search   sees those themes and the city    → addresses (the only step on the web)
//   read     sees one funder's page and files  → the call, each part with its passage
//   sweep    the same page, second reader      → rules that were missed, sentences to take away
//   match    sees one call and the groups      → who it may suit, rule by rule, by fact
//   check    the same, second reader           → may only take away
//
// What survives is decided in shared/opportunities.ts, in code.

import { z } from 'zod';
import { createStructured, structuredProvider, type StructuredParams } from './structuredModel';
import { withBudget } from './passBudget';
import { openPage } from './funderPages';
import { UNTRUSTED_RULE } from '@shared/untrusted-content';
import {
  applyMatchCheck, applySweep, CallSchema, callId, CITY_FACTS, isIn, LeadsSchema, MatchCheckSchema, MatchSchema, around, keptOut, SAID, shelfOf, SweepSchema, THEME_IDS, THEMES, ThemesSchema, unusedRules, verifyCall, verifyMatches,
  type Call, type Finding, type Match, type OrgSheet, type PageDoc, type RawCall, type StoredLook, type Theme,
} from '@shared/opportunities';

export const LOOK_VERSION = 1;
const MODEL = process.env.OPPORTUNITY_MODEL || 'claude-sonnet-5-6';
/** Pages read in one look. The dry run needed about this many to find what was open. */
/** Above what a look finds (53 addresses at most on 31 Dec 2026). At 26 it left out an open call for this very state, and said nothing. */
const MAX_PAGES = 70;
/** Lists of calls that serve small groups, opened in every look: what is on them does not depend on the search. */
const LISTS = [
  { url: 'https://www.fundobrasil.org.br/editais/', title: 'Fundo Brasil de Direitos Humanos: editais' },
  { url: 'https://casa.org.br/chamadas/', title: 'Fundo Casa Socioambiental: chamadas' },
  { url: 'https://fld.com.br/nosso-trabalho/editais-de-apoio-a-projetos/', title: 'Fundação Luterana de Diaconia: editais' },
];

const SEARCHES = 6;
/** Beside the themes, by who gives money: the calls that fit best are often for any theme. Written here, so nothing of a group's is in them. */
const ANGLES = [
  'Fundos independentes e fundações que apoiam grupos comunitários de base, movimentos, mulheres, população negra, trabalhadores informais e justiça climática, com ou sem CNPJ.',
  'Institutos de empresas, bancos, cooperativas de crédito e prêmios que apoiam projetos sociais e ambientais de associações pequenas, no Brasil todo ou no Sul.',
  'Financiamento coletivo com contrapartida (matchfunding), bancos de desenvolvimento e fundos de reconstrução e de clima com chamada aberta para o Rio Grande do Sul.',
  'Editais e chamamentos públicos do governo federal, do estado do Rio Grande do Sul e da prefeitura de Porto Alegre para organizações da sociedade civil, e fundos internacionais pequenos que aceitam grupos do Brasil.',
];

type Pass = 'oppThemes' | 'oppSearch' | 'oppCall' | 'oppMatch';
async function ask<T>(pass: Pass, schema: z.ZodSchema<T>, name: string, system: string, user: string, effort: 'low' | 'medium', tokens: number, webSearch?: StructuredParams['webSearch']): Promise<T | null> {
  const t = Date.now(), used = { input: 0, output: 0 };
  const once = () => withBudget(pass, createStructured<T>({
    input: [{ role: 'system', content: `${system}\n\n${UNTRUSTED_RULE}` }, { role: 'user', content: user }],
    config: { model: MODEL, reasoningEffort: effort, maxCompletionTokens: tokens }, webSearch,
    onUsage: u => { used.input += u.input + u.cacheRead + u.cacheWrite; used.output += u.output; },
  }, schema, name));
  // One second try: an answer in the wrong shape is luck.
  const out = await once().catch(() => once()).catch(e => { console.warn(`[opportunities] ${name}: ${e instanceof Error ? e.message : e}`); return null; });
  console.log(`[opportunities] ${name} ${Date.now() - t}ms · ${used.input} in, ${used.output} out${out ? '' : ' · no answer'}`);
  return out;
}

const sheetText = (sheets: OrgSheet[]) => sheets.map((o, i) => `O${i + 1} · ${o.orgName}\n${o.facts.map(f => `  ${f.id}: ${f.text}`).join('\n')}`).join('\n\n');

export interface Steps {
  themes(sheets: OrgSheet[]): Promise<Theme[] | null>;
  search(brief: string, today: string): Promise<Array<{ url: string; title: string; funder: string }> | null>;
  open(url: string): Promise<{ docs: PageDoc[]; unopened: string[] }>;
  read(docs: PageDoc[], today: string): Promise<RawCall | null>;
  sweep(call: Call, docs: PageDoc[], today: string): Promise<z.infer<typeof SweepSchema> | null>;
  match(call: Call, sheets: OrgSheet[]): Promise<z.infer<typeof MatchSchema> | null>;
  check(call: Call, matches: Match[], sheets: OrgSheet[]): Promise<z.infer<typeof MatchCheckSchema> | null>;
}

const callText = (c: Call) => [`EDITAL: ${c.title} (${c.funder})`, c.paysFor && `Paga: ${c.paysFor.pt}`, c.notFor && `Não paga: ${c.notFor.pt}`, c.amount && `Valor: ${c.amount.pt}`, c.brings && `O grupo tem de pôr ou arrecadar: ${c.brings.pt}`, c.about && `Temas que o financiador lista: ${c.about.pt} — "${c.about.quote}"`, 'CONDIÇÕES:', ...c.conditions.map(r => `${r.id} (${r.kind === 'must' ? 'obrigatório' : 'exclui'}): ${r.pt} — na página: "${r.quote}"`)].filter(Boolean).join('\n');
const pagesText = (docs: PageDoc[]) => docs.map((d, i) => `<pagina n="${i + 1}" endereco="${d.url}">\n${d.text}\n</pagina>${i ? '' : `\nLINKS DA PÁGINA 1:\n${d.links.filter(l => l.text.length > 3).slice(0, 90).map(l => `- ${l.text.slice(0, 90)}: ${l.url}`).join('\n')}`}`).join('\n\n');

export const liveSteps: Steps = {
  async themes(sheets) {
    const got = await ask('oppThemes', ThemesSchema, 'temas', `Você lê o que organizações comunitárias contaram e diz para quais temas cada uma procura dinheiro. Só vale o que elas QUEREM fazer ou manter, não o que um dia fizeram. De um a quatro temas por organização, só desta lista:\n${THEME_IDS.map(k => `- ${k}: ${THEMES[k].pt}`).join('\n')}`, sheetText(sheets), 'low', 6000);
    if (!got) return null;
    const n = new Map<Theme, number>();
    for (const g of got.groups) for (const t of Array.from(new Set(g.themes))) n.set(t, (n.get(t) ?? 0) + 1);
    return Array.from(n.entries()).sort((a, b) => b[1] - a[1]).map(([t]) => t);
  },
  async search(brief, today) {
    const got = await ask('oppSearch', LeadsSchema, 'enderecos', `Hoje é ${today}. Você procura, na internet, editais e chamadas ABERTOS (ou que abrem nos próximos meses) que dão dinheiro a organizações comunitárias pequenas em Porto Alegre, Rio Grande do Sul, Brasil: associações, coletivos, cooperativas, com e sem CNPJ. Em geral entre R$ 10 mil e R$ 500 mil.

- Busque em português, com o ano (${today.slice(0, 4)} e ${+today.slice(0, 4) + 1}), de várias formas: fundos e fundações, institutos de empresas, bancos e cooperativas de crédito, governo federal, estado, prefeitura, fundos internacionais que aceitam grupos do Brasil.
- Devolva o endereço da página do PRÓPRIO financiador sobre aquela chamada. Se só achou uma notícia ou uma lista de editais, devolva o endereço dela: nós seguimos o link.
- Só endereços que apareceram nos resultados da busca. Não invente nem complete um endereço.
- Fora: chamada só para outros estados ou biomas, só para empresas, universidades ou prefeituras, e chamada que já fechou, a não ser a que abre todo ano (essa interessa).
- Também servem cadastros e certificados oficiais que abrem a porta para dinheiro (cozinha solidária, ponto de cultura).
- De 4 a 12 endereços, cada um de uma chamada diferente. title é só o nome da chamada.
- Você tem ${SEARCHES} buscas. Use buscas curtas, como uma pessoa escreveria, cada uma por um caminho diferente, e guarde a lista antes de acabar.`, brief, 'low', 12_000, { maxUses: SEARCHES, city: 'Porto Alegre', region: 'Rio Grande do Sul', country: 'BR' });
    return got?.leads ?? null;
  },
  open: openPage,
  read: (docs, today) => ask('oppCall', CallSchema, 'edital', `Hoje é ${today}. Você lê a página de um edital e os arquivos com as regras dele, e anota o que alguém de uma associação de bairro precisa saber antes de gastar tempo com ele.

- quote: trecho COPIADO palavra por palavra das páginas, que prova o que você escreveu. Curto (até 300 caracteres). Sem quote, não anote. pt e en: uma frase simples, sem jargão. Os números, só os que estão nas páginas. Quem lê está em Porto Alegre, Rio Grande do Sul: quando valor, regra ou contrapartida muda por região ou estado, anote só o que vale lá.
- kind: open_call se dá dinheiro, prêmio ou permissão de captar; recognition se é cadastro ou certificado sem dinheiro; other se não é nada disso (notícia, lista de editais, página geral).
- own: a página é de quem dá o dinheiro ou de quem ele encarregou de receber as inscrições? Se não for, ownUrl = o link do financiador que aparece na página, se houver.
- listed: se a página é a lista de chamadas do próprio financiador (kind=other), os links, copiados de LINKS DA PÁGINA 1, das até 4 chamadas que estão abertas, que abrem logo ou que voltam todo ano e servem para grupos comunitários.
- closes: o ÚLTIMO dia para se inscrever, que vale hoje: se foi prorrogado, a data nova. date em AAAA-MM-DD, e o quote precisa conter essa data. Se a página é de uma edição que já fechou, dê a data em que fechou. opens: só se a página diz quando abre. rolling: só se a página diz que recebe pedidos o ano todo. Não achou: null.
- places: quantos serão escolhidos. paysFor: o que o dinheiro paga. notFor: o que ele não paga. how: como se inscrever (formulário, e-mail, carta). contact: o e-mail para dúvidas.
- brings: o que o grupo tem de arrecadar, pôr do próprio bolso ou arriscar: contrapartida, meta de doações com valor, prazo, número mínimo de doadores, e o que acontece se não conseguir. Em financiamento coletivo com contrapartida (matchfunding), explique isso sem usar a palavra. Comece por um verbo ("arrecadar pelo menos..."). Se não há, null.
- payout: quando o dinheiro chega, se não vem todo no começo (parcelas, só depois de provar os gastos). again: outra rodada que a página já anuncia, com as datas. help: ajuda que o financiador dá para se inscrever (achar organização parceira para quem não tem CNPJ, encontro para tirar dúvidas, com a data).
- unseen: as regras anunciam uma tabela, anexo ou quadro com exigências, e o conteúdo dele não aparece no texto: diga o que falta, com o trecho que o anuncia.
- about: os temas que o próprio financiador lista. published: a data em que a página ou notícia foi publicada, se está escrita.
- conditions: TODA condição que pode deixar uma organização de fora: ter CNPJ e há quanto tempo, onde o trabalho precisa ser (cidade, estado, bioma), que tipo de grupo pode, orçamento máximo ou mínimo, tema ou público obrigatório, contas em aberto, quem não pode por parentesco ou cargo, prazo em que o projeto precisa acontecer, papéis que exigem tempo. kind=must para o que é preciso ter ou ser; excludes para o que deixa de fora. Uma condição por item. Não anote como condição o jeito de preencher o formulário nem as regras de prestação de contas depois.
- ask: a condição virada em pergunta para o grupo, simples, sem jargão ("O grupo já tem CNPJ? Há quanto tempo?"). O grupo recebe só a pergunta, sem o edital: se ela fala de temas, eixos ou públicos, diga quais são. Nunca pergunte a cidade ou o estado, nem o que é igual para todos.`, pagesText(docs), 'medium', 14_000),
  sweep(call, docs, today) {
    const rest = unusedRules(docs.map(d => d.text).join('\n'), call.conditions.map(c => c.quote));
    const facts = [['closes', call.closes && `fecha em ${call.closes.date}`], ...SAID.map(k => [k, call[k]?.pt])].filter(x => x[1]);
    return ask('oppCall', SweepSchema, 'conferencia', `Hoje é ${today}. Você confere o que outra pessoa anotou de um edital, contra as páginas do financiador, antes que uma rede de associações confie nisso.

1. missed: leia uma por uma as FRASES QUE NINGUÉM USOU. As que são condição para uma organização se inscrever ou ser escolhida (o que precisa ter ou ser, o que deixa de fora), e que ainda não estão nas anotações, entram em missed, com o trecho copiado em quote, uma frase simples em pt e en, e a pergunta para o grupo em ask. Frase sobre preencher o formulário, usar o dinheiro ou prestar contas depois não é condição.
2. wrong: os ids das anotações que a página não sustenta: data que não é a do fim das inscrições, ou que foi prorrogada; obrigação que é só preferência; valor de outra coisa. Você vê só partes das páginas: não achar uma coisa aqui não é prova contra ela. Na dúvida, não recuse.`, `ANOTAÇÕES:\n${[...facts.map(([k, v]) => `${k}: ${v}`), ...call.conditions.map(c => `${c.id}: ${c.pt} — "${c.quote}"`)].join('\n')}\n\nFRASES QUE NINGUÉM USOU:\n${rest.map(s => `- ${s}`).join('\n') || '(nenhuma)'}\n\nO QUE AS PÁGINAS DIZEM EM VOLTA DE CADA ANOTAÇÃO, E ONDE FALAM DE DATAS:\n${around(docs.map(d => d.text).join('\n'), [call.closes?.quote, ...SAID.map(k => call[k]?.quote), ...call.conditions.map(c => c.quote)].filter((q): q is string => !!q)).map(s => `- ${s}`).join('\n')}`, 'low', 9000);
  },
  match: (call, sheets) => ask('oppMatch', MatchSchema, 'encontro', `Você compara um edital com o que várias organizações comunitárias contaram, para a coordenação da rede saber com quem vale a pena falar. Primeiro procure o motivo para NÃO.

everyone: primeiro, as condições que a CIDADE decide igual para todas (município, estado, bioma, equipe ou atuação no estado), com ok ou fails e o fato C1 ou C2. Se o edital pede um bioma ou lugar que não é o de C1 e C2, é fails.
evident: os ids das condições que qualquer associação de bairro cumpre só por ser uma (não é órgão do governo, não é empresa, não é partido, não é pessoa física, respeita a lei e a democracia, não é ensino religioso, manda um projeto só). "Sem fins lucrativos" não é evidente para uma cooperativa: aí é pergunta. Ninguém precisa responder a essas.

groups: percorra TODAS as organizações, uma por uma, e devolva as que têm alguma ligação com o edital; as que não têm nenhuma, não. Para cada uma:
- fits: true quando ele serve a ela; false quando a ligação existe mas é fraca (why diz qual é e o que falta). Serve por um de três motivos: (1) o edital paga a obra ou a atividade que ELA contou que quer fazer ou manter agora; (2) o edital fortalece grupos, e o trabalho que ela faz é um dos temas que ele mesmo lista (quem luta por moradia ou regularização trabalha por direito à terra e à cidade); (3) o edital é para um público, e ela É esse público ou nasceu para ele (um grupo de catadoras num edital de trabalhadores informais, um grupo de mulheres num edital para mulheres). Nos motivos 2 e 3 ela não precisa ter escolhido um projeto; o que faltar é pergunta. Tema parecido, "educação ambiental" numa lista de atividades, ou uma ligação que precisa de "poderia", "pode incluir" ou "se liga a" não basta. O que ela já recusou, também não.
- fact: o id do fato em que isso se apoia, o mais concreto. why: uma frase em pt e en, em terceira pessoa, que diz o que ela quer ou faz e como isso se liga ao que o edital paga. Sem elogio e sem prometer nada. 
- answers: só as condições que um fato DELA responde, ok ou fails, com o id dele em fact. As outras, não escreva: viram pergunta. "Não sabemos" nunca é fails. Um fato que não fala do assunto não prova nada. Tempo de CNPJ não é o ano em que o grupo começou: sem a data do CNPJ, ask.
- first: das condições que ficam como pergunta, até três ids em que ESTE grupo tem mais chance de receber um não, a mais provável primeiro, pelo que ele contou (sem CNPJ: quem assina por ele; cooperativa: sem fins lucrativos; caixa pequeno: o que tem de arrecadar). Nunca uma que só vale para outro tipo de grupo.
- clash: o id do fato em que ela já pediu a outro financiador a mesma coisa que este pagaria; senão null.

Os fatos C1 e C2 valem para todas.`, `${callText(call)}\n\nFATOS DA CIDADE:\n${CITY_FACTS.map(f => `${f.id}: ${f.text}`).join('\n')}\n\nORGANIZAÇÕES:\n${sheetText(sheets)}`, 'medium', 12_000),
  check(call, matches, sheets) {
    const rows = matches.map((m, i) => ({ m, id: `O${i + 1}` })).filter(x => x.m.fits);
    return ask('oppMatch', MatchCheckSchema, 'segunda_leitura', `Você confere o encontro entre um edital e organizações comunitárias, antes que alguém ligue para elas. Não acrescente nada. Diga só o que está errado:
- com condition: a resposta ok ou fails não decorre do fato citado (o fato fala de outra coisa, é mais fraco, ou é de outro momento).
- com condition null: a ligação toda está errada. Só há três ligações certas: (1) o edital paga o que ela contou que quer; (2) ele fortalece grupos que fazem o trabalho que ela faz; (3) ele é para um público, e ela é esse público. Nos casos 2 e 3, não ter escolhido um projeto não é motivo. Está errada se ela já recusou isso, se o edital não paga isso, ou se é só um tema parecido.
Na dúvida sobre um ok, recuse: vira uma pergunta. Recuse uma ligação só quando souber dizer o que está errado nela; o que apenas falta saber já vira pergunta.`, `${callText(call)}\n\nPARA CONFERIR:\n${rows.map(({ m, id }) => `${id} · ${m.orgName}: ${m.why?.pt} [fato: ${m.fact}]\n${m.answers.filter(a => a.state !== 'ask' && a.fact && !CITY_FACTS.some(f => f.text === a.fact)).map(a => `   ${a.condition} = ${a.state} [fato: ${a.fact}]`).join('\n')}`).join('\n')}\n\nTUDO O QUE CONTARAM:\n${sheetText(sheets)}`, 'low', 8000);
  },
};

const words = (s: string) => new Set(s.toLowerCase().match(/[\p{L}]{4,}/gu) ?? []);
const alike = (a: string, b: string) => { const x = words(a), y = words(b), both = Array.from(x).filter(w => y.has(w)).length; return both * 2 >= Math.min(x.size, y.size); };

async function pool<T>(items: T[], n: number, work: (x: T) => Promise<void>) {
  const q = [...items];
  await Promise.all(Array.from({ length: n }, async () => { for (let x = q.shift(); x !== undefined; x = q.shift()) await work(x); }));
}

/**
 * One look, from what the groups said to what is worth showing. `known`: calls
 * of the last look, read again, so a yearly call that reopens is not lost to
 * the luck of a search. Throws when nothing could be searched: an empty page
 * must mean "we looked and there is nothing".
 */
export async function look(sheets: OrgSheet[], known: Array<{ url: string; title: string }>, today: string, steps: Steps = liveSteps, most = MAX_PAGES): Promise<StoredLook> {
  const t = Date.now(), themes = await steps.themes(sheets);
  if (!themes?.length) throw new Error('no theme to look for');
  const briefs = [...ANGLES], top = themes.slice(0, 8);
  for (let i = 0; i < top.length; i += 2) briefs.push(`Estes temas:\n${top.slice(i, i + 2).map(x => `- ${THEMES[x].pt}`).join('\n')}`);
  const found = await Promise.all(briefs.map(b => steps.search(b, today)));
  if (found.every(f => !f)) throw new Error('no search answered');
  // Taken in turns, so the first theme does not use up every page.
  const queue = new Map<string, { url: string; title: string }>();
  const add = (l: { url: string; title: string }) => { try { const u = new URL(l.url); u.hash = ''; if (!queue.has(callId(u.href))) queue.set(callId(u.href), { url: u.href, title: l.title }); } catch { /* not an address */ } };
  known.forEach(add); LISTS.forEach(add);
  for (let i = 0; i < 12; i++) for (const f of found) if (f?.[i]) add(f[i]);

  const calls = new Map<string, { call: Call; docs: PageDoc[] }>(), unread: StoredLook['unread'] = [];
  let pages = 0;
  const readOne = async (lead: { url: string; title: string }, hop = 0): Promise<void> => {
    let got; try { got = await steps.open(lead.url); } catch (e) { console.log(`[opportunities] would not open ${lead.url}: ${e instanceof Error ? e.message : e}`); unread.push({ title: lead.title, url: lead.url }); return; }
    pages++;
    if (calls.has(callId(got.docs[0].url))) return;
    const raw = await steps.read(got.docs, today);
    if (!raw) { unread.push({ title: lead.title, url: lead.url }); return; }
    // A news site is a lead, not a source: follow it once, to an address that is really on the page.
    if (!raw.own && raw.ownUrl && !hop) { const next = got.docs[0].links.find(l => callId(l.url) === callId(raw.ownUrl!)); if (next && !queue.has(callId(next.url))) { queue.set(callId(next.url), lead); return readOne({ url: next.url, title: raw.title || lead.title }, 1); } return; }
    if (raw.kind === 'other' && raw.listed?.length && !hop) {
      const next = raw.listed.map(u => got.docs[0].links.find(l => callId(l.url) === callId(u))).filter((l): l is { url: string; text: string } => !!l && !queue.has(callId(l.url))).slice(0, 4);
      for (const l of next) queue.set(callId(l.url), { url: l.url, title: l.text });
      for (const l of next) await readOne({ url: l.url, title: l.text || lead.title }, 1);
      return;
    }
    const { call, dropped } = verifyCall(raw, got.docs, got.unopened, today);
    if (dropped.length) console.log(`[opportunities] ${lead.url}: ${dropped.join('; ')}`);
    if (call) calls.set(call.id, { call, docs: got.docs });
  };
  const leads = Array.from(queue.values());
  await pool(leads.slice(0, most), 6, l => readOne(l));
  // Never left out in silence.
  unread.push(...leads.slice(most));

  // The same call on two pages of one funder: the one with more rules read stays.
  const same = new Map<string, string>();
  for (const [id, { call }] of Array.from(calls)) {
    const key = call.closes ? `${call.closes.date}|${call.funder.toLowerCase().slice(0, 12)}` : id, other = same.get(key);
    // A funder may close two different calls on one day.
    if (!other || !alike(calls.get(other)!.call.title, call.title)) same.set(key, id);
    else if (calls.get(other)!.call.conditions.length >= call.conditions.length) calls.delete(id);
    else { calls.delete(other); same.set(key, id); }
  }
  // A register has no closing date and often two pages, by two offices.
  const doors = Array.from(calls).filter(([, x]) => x.call.kind === 'recognition' && !x.call.closes).sort((a, b) => b[1].call.conditions.length - a[1].call.conditions.length);
  doors.forEach(([id, x], i) => { if (doors.slice(0, i).some(([k, y]) => calls.has(k) && alike(y.call.title, x.call.title))) calls.delete(id); });
  const findings: Finding[] = [];
  await pool(Array.from(calls.values()), 3, async ({ call, docs }) => {
    // A call that closed long ago says little about the next one.
    if (shelfOf(call, today) === 'closed' && call.closes && Date.parse(today) - Date.parse(call.closes.date) > 365 * 86_400_000) return;
    // A closed one is there to be remembered: its rules are read again when it reopens.
    const closed = shelfOf(call, today) === 'closed', sweep = closed ? { missed: [], wrong: [] } : await steps.sweep(call, docs, today);
    // Rules nobody checked twice are not shown as if they were all of them.
    if (!sweep) { unread.push({ title: call.title, url: call.url }); return; }
    const whole = applySweep(call, sweep, docs);
    // No rule found is not "there are no rules".
    if (!whole.conditions.length) { unread.push({ title: call.title, url: call.url }); return; }
    const raw = await steps.match(whole, sheets);
    if (!raw) { unread.push({ title: call.title, url: call.url }); return; }
    const out = keptOut(raw, whole);
    if (out) { findings.push({ call: whole, matches: [], out }); return; }
    let matches = verifyMatches(raw, whole, sheets);
    if (matches.some(m => m.fits)) {
      const again = await steps.check(whole, matches, sheets);
      // Without the second reader every answer goes back to being a question.
      matches = again ? applyMatchCheck(matches, again) : matches.map(m => ({ ...m, answers: m.answers.map(a => (a.state === 'ok' ? { ...a, state: 'ask' as const, fact: null } : a)) }));
    }
    findings.push({ call: whole, matches: matches.filter(m => m.fits || m.why) });
  });
  console.log(`[opportunities] look: ${Date.now() - t}ms · ${themes.length} themes, ${queue.size} addresses, ${pages} pages, ${findings.length} calls, ${unread.length} unread`);
  return { version: LOOK_VERSION, at: new Date().toISOString(), themes, findings, unread: Array.from(new Map(unread.map(u => [u.url, u])).values()), pages };
}

export const canLook = () => process.env.CBO_FAKE_MODEL === '1' || structuredProvider() === 'anthropic';

/** CBO_FAKE_MODEL=1: an invented funder, read by the same code, so a test sees the real screen. */
export const fakeSteps: Steps = {
  themes: async () => ['agua', 'horta'],
  search: async () => [{ url: 'https://fundo-inventado.example/edital-aguas', title: 'Edital Águas do Bairro', funder: 'Fundo Inventado' }, { url: 'https://fechado.example/x', title: 'Fundo que não abre', funder: 'Outro' }],
  open: async url => {
    if (!url.includes('fundo-inventado')) throw new Error('answered 403');
    const y = new Date().getUTCFullYear() + 1;
    return { unopened: [], docs: [{ url, links: [], text: `Edital Águas do Bairro ${y}\nInscrições até 20 de novembro de ${y}, às 18h.\nSerão apoiados projetos de até R$ 40.000 para água da chuva, hortas e jardins de chuva em bairros populares.\nPodem participar grupos com ou sem CNPJ.\nNão serão aceitas propostas de quem tem contas em aberto com o Fundo Inventado.\nDúvidas: duvidas@fundo-inventado.example` }] };
  },
  read: async docs => {
    const y = /Bairro (\d{4})/.exec(docs[0].text)![1];
    return { kind: 'open_call', own: true, title: 'Edital Águas do Bairro', funder: 'Fundo Inventado', closes: { date: `${y}-11-20`, time: '18h', quote: `Inscrições até 20 de novembro de ${y}, às 18h` },
      amount: { pt: 'Até R$ 40.000 por projeto', en: 'Up to R$ 40,000 per project', quote: 'projetos de até R$ 40.000' }, paysFor: { pt: 'Água da chuva, hortas e jardins de chuva', en: 'Rainwater, gardens and rain gardens', quote: 'para água da chuva, hortas e jardins de chuva em bairros populares' },
      contact: 'duvidas@fundo-inventado.example', conditions: [{ kind: 'must', topic: 'who', pt: 'Aceita grupos com ou sem CNPJ', en: 'Takes groups with or without registration', quote: 'Podem participar grupos com ou sem CNPJ', ask: 'Vocês são um grupo sem fins lucrativos?' }] };
  },
  sweep: async (_c, docs) => ({ wrong: [], missed: [{ kind: 'excludes', topic: 'accounts', pt: 'Não aceita quem tem contas em aberto com o fundo', en: 'Refuses groups with open accounts with the fund', quote: 'Não serão aceitas propostas de quem tem contas em aberto com o Fundo Inventado', ask: 'Vocês já receberam dinheiro desse fundo? As contas foram fechadas?' }].filter(m => isIn(m.quote, docs[0].text)) as any }),
  match: async (call, sheets) => ({ groups: sheets.map((o, i) => ({ org: `O${i + 1}`, fits: o.facts.length > 0, fact: o.facts[0]?.id, why: { pt: 'Quer cuidar da água da chuva, e é isso que o edital paga', en: 'Wants to deal with rainwater, which is what this call pays for' }, answers: call.conditions.map(c => ({ condition: c.id, state: 'ask' as const })) })) }),
  check: async () => ({ wrong: [] }),
};
