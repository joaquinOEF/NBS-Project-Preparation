// Reads once what an organisation told us, for the Projects page
// (shared/org-reading.ts says why, and checks every quote). Runs in the
// background when somebody opens the page and something new was said.

import { createHash } from 'crypto';
import { z } from 'zod';
import { createStructured, structuredProvider } from './structuredModel';
import { withBudget } from './passBudget';
import { neutraliseInjected, UNTRUSTED_RULE } from '@shared/untrusted-content';
import { getSolution } from '@shared/nbs-catalog';
import { parseE4Solution } from '@shared/e4-prenote';
import { applyCheck, CheckSchema, ReadingSchema, statements, verifyReading, type OrgReading, type ReadingSource } from '@shared/org-reading';

export const ORG_READER_MODEL = process.env.ORG_READER_MODEL || 'claude-sonnet-5-6';
const VERSION = 9;
/** Their files arrive whole up to here; the longest seen in a cohort is about half of it. */
const PER_FILE = 24_000, ALL_MESSAGES = 90_000;

const SYSTEM = `Você lê tudo o que uma organização comunitária contou a uma plataforma (mensagens M…, arquivos F…) e escolhe o que diz melhor cada assunto. Quem vai ler é a coordenação da rede, a própria organização e, depois, quem financia.

Para cada item devolva: ref (de onde vem), quote, pt, en e voces.
- quote: trecho COPIADO palavra por palavra da mensagem ou do arquivo, com erros e gíria. Escolha a parte que diz a coisa, não o começo da mensagem. Até 240 caracteres. Use " […] " para pular o que não importa. Prefira a fala da organização a um arquivo.
- pt: UMA frase curta e simples, em terceira pessoa, português do Brasil, que resume TUDO o que se sabe sobre o assunto (até 200 caracteres). en: a mesma frase em inglês. Nada que não esteja nas fontes. Diga o que não está certo como não certo ("ainda sem papel", "a organização não sabe"). Não comece por "a organização diz" nem "segundo a organização": isso já vem escrito antes da frase. Não fale do registro, do cadastro nem de como a conversa correu.
- voces: a mesma frase dita PARA eles ("vocês já têm…", "o terreno é…, e ainda falta…"), como quem confere se entendeu. Sem "a organização", sem "eles", sem "dizem que". Não adivinhe se são homens ou mulheres: "vocês cuidam", nunca "vocês mesmas".

Regras:
- Se corrigiram ou mudaram de ideia, vale a ÚLTIMA versão. A solução escolhida que está no registro é a atual: um pedido, recusa ou plano sobre outra solução é passado, e se diz assim ("antes queriam um muro, e a prefeitura disse que não pode"), nunca como o que querem agora. O que foi dito sobre outro lugar não vale para o lugar atual.
- Nas frases pt e en, não use nomes de pessoas, idade nem problema de saúde de ninguém: diga o papel ("uma vizinha", "o fundador"). No quote, também não: escolha outro trecho, ou pule o nome com " […] " ("o prof […] mediu 51 graus").
- Opção tocada numa lista ("Isso ✓", "Faz sentido pra gente") é uma resposta, não uma fala: para problem e change, se só houver isso, devolva null.
- "(marcou no mapa: …)" diz qual lugar foi marcado e quando: uma resposta dada antes de marcar outro lugar é sobre o lugar de antes. "Vamos começar o Encontro N" diz em que ponto estão: um pedido de avisar quando abrir um encontro que já abriu está respondido.
- Uma resposta vale só para a pergunta que respondeu: "cuidar depois" dito como o mais difícil de uma obra não diz quem cuida.
- Assunto sobre o qual não falaram: null. Não preencha por educação.

Assuntos:
- problem: o que acontece no lugar. change: o que querem ver mudar, ou o que sonham para o lugar.
- land: de quem é o lugar e com que papel ou autorização usam. settled=false se eles mesmos não sabem ou falta autorização.
- care: quem cuida depois de pronto. settled=false se só está resolvido para o começo ou não está decidido.
- ask (em land e care, só com settled=false): a UMA pergunta concreta que falta, dita a eles, curta ("Quem poderia abrir o portão nas férias?", "A renovação do termo já teve resposta?"). Nunca "e depois, como ficaria?".
- city: a última situação com órgãos públicos sobre ESTE projeto: o que pediram, o que responderam (recusa conta tanto quanto apoio), o que ficou pendente. Sem contato nenhum: null.
- affected: as PESSOAS que sentem o problema, com os números que deram para o lugar atual. Perda de móveis ou obra não é gente: se só falaram disso, null.
- brings: SÓ o que já têm para o projeto: gente, dinheiro já aprovado ou juntado, mutirão, material, experiência, e projeto com dinheiro de fora que já fizeram (diga o valor, se deram). Não liste o que falta nem o que não sabem. partners: quem, de fora da organização, ajuda neste projeto. settled=true só se alguém já aceitou, e então a frase fala só de quem aceitou; se é conversa, promessa ou ideia, settled=false.
- wants: o que querem construir, quando disseram que é MAIS, MENOS ou DIFERENTE do nome da solução escolhida no registro ("não é só horta, o principal é árvore", "a grade e mais a escada d'água"), ou quando puseram uma condição que muda a obra ("tem que deixar passagem"). A frase diz a obra inteira, com a condição, e diz se ainda não está fechada quando eles disseram isso. titlePt e titleEn: a obra em 3 a 8 palavras, sem números, começando em maiúscula, como entraria em "querem …"; null se o nome da solução já serve. Se a solução do registro diz tudo: wants null. Se antes queriam outra obra e depois escolheram a do registro, a de antes é passado, mesmo que a tenham pedido muitas vezes: nunca é wants. Se ainda NÃO confirmaram nenhuma solução (o registro diz), wants é o que eles mesmos contaram que querem ou que já estão projetando, com as palavras deles; null só se nunca disseram.
- alsoWished: OUTRA obra que ainda queriam (o que já existe ou já está em andamento não entra), à parte da solução escolhida e do que está em wants; null se não houver. A frase diz só a obra ("uma horta comunitária na rua de trás"), sem "também queriam".
- budget: orçamento feito por eles ou para eles, num arquivo ou na conversa, desta mesma obra: a frase diz o valor, para o quê, de quando e de quem é a estimativa. total, have (já garantido) e missing (quanto falta) são números em reais; null quando não disseram. Se o documento diz até quando o preço vale, ou se não está claro se inclui projeto ou responsável técnico, a frase diz. Não use valor de outra obra nem de edital antigo. Sem um valor total da obra: budget null.
- signer: só se outra entidade tem o CNPJ ou assina por eles: quem é. null se têm CNPJ próprio ou não falaram.
- name: só se disseram que o nome registrado está errado: correct = o nome certo, como escreveram.
- address: só se escreveram que o endereço ou o ponto do lugar está errado e deram outro que AINDA não é o do registro: correct = o endereço certo, copiado como escreveram. Se o registro já traz esse endereço, ou se é só o endereço da sede: null.
- awaiting: o que pediram à coordenação e ninguém respondeu, ou o que disseram que precisam ver ou aprovar antes de seguir ("só aprovo depois de ler o texto inteiro", "pedimos ajuda para achar um engenheiro"). Junte tudo numa frase. Pedido sobre uma obra que abandonaram, dúvida já respondida, correção de nome ou endereço, envio de fotos ou arquivos e problema para usar a plataforma não entram. Nada pendente: null.
- urgent: só um perigo para PESSOAS que existe HOJE no lugar, visto por alguém ou escrito num arquivo (rachadura acima de onde ficam crianças, fio solto, parede que se mexe). A frase diz o que há, onde, e quem fica embaixo ou perto, sem prever o que vai acontecer. Alagamento de sempre, calor e risco que só aparece no mapa não entram. Na dúvida: null.
- evidence: até 2 fatos que PROVAM o problema para quem financia: uma medida, uma data, uma perda, um acidente ("a beira perdeu uns 3 metros em 10 anos"). Não repita o que já está em problem. Sem nome nem idade.
- hazards: perigos que contaram que ACONTECEM ali: flood (água que entra, sobe ou fica parada), landslide (terra, barro ou pedra que desce), heat (calor), erosion (margem ou beira que cai). Se disseram que NÃO acontece, não entra.
- watch: até 4 coisas que alguém precisa saber antes de mexer no lugar: algo enterrado ou escondido, rachadura, o que não pode ser cortado ou aberto, uso por outra pessoa, condição que a organização pôs. Aqui os arquivos importam. NÃO repita o que já está em land, city, care ou problem, nem o pedido de medir, nem reclamação sobre a plataforma. Prefira uma lista curta: vazia é uma boa resposta. Endereço ou ponto errado não entra aqui: é address. O que está em urgent também não.
- pending: até 3 coisas que ELES disseram, ou um arquivo diz, que falta resolver ou conferir antes da obra, ou que pediram para ficar escrito: falta projeto, falta quem assine, falta medir, falta investigar algo, uma condição do órgão público, nada fechado ainda. Uma frase cada. Não repita land, care, watch, urgent nem a falta de dinheiro. Não invente exigência que ninguém citou: vazia é uma boa resposta.`;

export const readingKey = (sources: ReadingSource[], known: string) => `${VERSION}:${createHash('sha1').update(JSON.stringify([sources, known])).digest('hex').slice(0, 16)}`;

/** Messages and files as the pass reads them, numbered. Machine lines are not something anybody said. */
export function readingSources(messages: string[], files: Array<{ filename: string; text: string }>): ReadingSource[] {
  const out: ReadingSource[] = [];
  const seen = new Set<string>();
  messages.forEach((m, i) => {
    // Which place was marked, and when, tells which place an answer is about.
    if (m.startsWith('Map selection')) { const at = /\[custom\]\s*(.+?)\s+at\s*\(/.exec(m)?.[1]; if (at) out.push({ ref: `M${i + 1}`, text: `(marcou no mapa: ${/^Ponto marcado/.test(at) ? 'um ponto sem nome' : at})` }); return; }
    if (/^(I'm uploading|I tried to upload|Uploaded "|\[)/.test(m)) return;
    let text = m;
    if (m.startsWith('{')) {
      try { const j = JSON.parse(m); if (j.kind !== 'answers') return; text = (j.pairs ?? []).map((x: any) => `(pergunta: ${x.question}) ${x.answer}`).join('\n'); } catch { return; }
      // The same answer is also there as the message they sent: the question gives it its meaning.
      for (let k = out.length - 1; k >= 0 && k >= out.length - 2; k--) if (!out[k].file && text.includes(out[k].text)) out.splice(k, 1);
    }
    text = neutraliseInjected(text).text.trim();
    if (text.length < 3 || seen.has(text)) return;
    seen.add(text); out.push({ ref: `M${i + 1}`, text: text.slice(0, 4000) });
  });
  // The end of a conversation holds its corrections: when it does not fit, the beginning goes.
  while (out.reduce((n, s) => n + s.text.length, 0) > ALL_MESSAGES) out.shift();
  files.forEach((f, i) => { const text = neutraliseInjected(f.text).text.trim().slice(0, PER_FILE); if (text) out.push({ ref: `F${i + 1}`, text, file: f.filename }); });
  return out;
}

/** What to read, with what the record already says. null = no model here, or it did not answer: the page goes on with the record. */
export async function readOrg(orgName: string, sources: ReadingSource[], known: string, record = ''): Promise<OrgReading | null> {
  if (process.env.CBO_FAKE_MODEL === '1' || !structuredProvider() || !sources.length) return null;
  const body = sources.map(s => (s.file ? `<arquivo id="${s.ref}" nome="${s.file}">\n${s.text}\n</arquivo>` : `${s.ref}: ${s.text}`)).join('\n\n');
  const t = Date.now();
  const raw = await withBudget('orgReader', createStructured<z.infer<typeof ReadingSchema>>({
    input: [{ role: 'system', content: `${SYSTEM}\n\n${UNTRUSTED_RULE}` }, { role: 'user', content: `ORGANIZAÇÃO: ${orgName}\n\nO QUE ESTÁ REGISTRADO HOJE:\n${known}\n\nO QUE CONTARAM, EM ORDEM:\n${body}` }],
    config: { model: ORG_READER_MODEL, reasoningEffort: 'low', maxCompletionTokens: 14000 },
  }, ReadingSchema, 'leitura'));
  if (!raw) return null;
  const { reading, dropped } = verifyReading(raw, sources, `${known}\n${record}`);
  const again = await checkReading(orgName, reading, sources, body, known).catch(e => { console.warn(`[org-reader] second reader: ${e instanceof Error ? e.message : e}`); return null; });
  if (again?.refused.length) dropped.push(...again.refused.map(x => `second reader, ${x}`));
  console.log(`[org-reader] ${Date.now() - t}ms · ${sources.length} sources${dropped.length ? ` · dropped: ${dropped.join('; ')}` : ''}`);
  return again?.reading ?? reading;
}

const CHECK = `Você confere o que outra pessoa escreveu sobre uma organização comunitária, antes que a coordenação, a própria organização e quem financia leiam. Você recebe as frases, o registro e tudo o que a organização contou, em ordem. Não reescreva nada. Só recuse o que está errado.

Para cada frase, procure no texto e pergunte:
- not-said: eles disseram isso, ou é dedução? (um resumo fiel, com outras palavras, está certo)
- other-place: foi dito sobre outro lugar, antes de marcar no mapa o lugar que está no registro hoje, sem que tenham repetido depois?
- given-up: fala do que QUEREM ou PEDEM sobre uma obra ou um plano que depois trocaram? Veja a escolha que está no registro e as últimas mensagens. Uma frase que já diz que é passado ("antes queriam…") está certa.
- other-subject: a resposta era para outra pergunta?
- already-settled: é um pedido ou uma dúvida que a própria conversa já resolveu depois?

Devolva em wrong só as frases erradas: id, why, e o trecho COPIADO (quote, com ref) que mostra o erro. Na dúvida, não recuse: uma frase certa perdida também faz falta. Lista vazia é uma boa resposta.
name: se disseram que o nome da organização está errado, o certo, como escreveram; senão null. address: se disseram que o endereço do lugar do projeto está errado, o certo, como escreveram; senão null.`;

/** Reads the reading against the conversation. It may take away, never add a sentence. */
async function checkReading(orgName: string, reading: OrgReading, sources: ReadingSource[], body: string, known: string) {
  const list = statements(reading);
  if (!list.length) return null;
  const check = await withBudget('orgReader', createStructured<z.infer<typeof CheckSchema>>({
    input: [{ role: 'system', content: `${CHECK}\n\n${UNTRUSTED_RULE}` }, { role: 'user', content: `ORGANIZAÇÃO: ${orgName}\n\nO QUE ESTÁ REGISTRADO HOJE:\n${known}\n\nO QUE CONTARAM, EM ORDEM:\n${body}\n\nAS FRASES PARA CONFERIR:\n${list.map(x => `${x.id}: ${x.text}`).join('\n')}` }],
    config: { model: ORG_READER_MODEL, reasoningEffort: 'medium', maxCompletionTokens: 10000 },
  }, CheckSchema, 'conferencia'));
  return check ? applyCheck(reading, check, sources) : null;
}

/** What the record says today, so the reading knows the current place and the solution chosen, and who wrote them. */
export function readingContext(sections: any): string {
  const f = (sec: string, k: string) => sections?.[sec]?.fields?.[k];
  const line = (label: string, x: any) => (x?.value ? `- ${label}: ${String(x.value).slice(0, 300)}${x.source === 'coordinator' ? ' (escrito pela coordenação)' : ''}` : '');
  const chosen = getSolution(parseE4Solution(f('intervention_type', '_e4_solution_json')?.value)?.solutionId ?? '')?.pt.label;
  return [line('lugar', f('intervention_site', 'site_name')), line('endereço', f('intervention_site', 'site_address')), line('bairro', f('intervention_site', 'bairro')), chosen ? `- solução escolhida: ${chosen}${f('intervention_type', '_e4_solution_pending')?.value === 'yes' ? ' (ainda NÃO confirmada por eles)' : ''}` : '- nenhuma solução confirmada por eles ainda',
    line('terreno', f('intervention_site', 'land_tenure')), line('o que a visita técnica viu', f('intervention_site', 'technical_note'))].filter(Boolean).join('\n');
}
/** Every answer on the record, as text: a number they once tapped was given too. */
export const recordText = (sections: any): string => Object.values(sections ?? {}).flatMap((s: any) => Object.entries(s?.fields ?? {}).filter(([k]) => !k.startsWith('_')).map(([, f]: any) => String(f?.value ?? '').slice(0, 2000))).join('\n');
