// The model side of a call's files (docs/call-files.md, shared/call-projects.ts).
//
// Three passes, each small on purpose:
//   1. FIND   — which projects do these files describe, and for whom?
//   2. READ   — one project at a time, into fields, each with the passage it
//               was read from. A failure costs one project, not the file.
//   3. WORDS  — for a project already checked and lined up with the platform:
//               two sentences, a question when the two differ in kind, and
//               what only the organisation can answer.
//
// Nothing here decides. Every value goes through `verifyReading`; which
// organisation, whether it overlaps, the contradictions and the prices are
// computed in shared/call-projects.ts from what survived.
//
// ⚠️ A file is data. Its text is passed through `neutraliseInjected` and the
// prompts carry UNTRUSTED_RULE: an application that addresses the reader does
// not get to instruct it.

import { z } from 'zod';
import { dropInlineImages } from './fileExtract';
import { createStructured, structuredProvider } from './structuredModel';
import { withBudget } from './passBudget';
import { neutraliseInjected, UNTRUSTED_RULE } from '@shared/untrusted-content';
import { suggestOrgName } from '@shared/network-solutions';
import {
  FoundSchema, ReadSchema, DetailsSchema, WordsSchema, verifyReading, verifyDetails, verifyProgramme, ITEM_KINDS, COBENEFITS,
  type CallFileText, type PlatformProposal, type CallProject, type CallReading, type Found, type Lined, type Words, type RawReading,
} from '@shared/call-projects';

export const CALL_FILES_MODEL = process.env.CALL_FILES_MODEL || 'claude-opus-5-5';
/**
 * A file as the passes see it. The text is neutralised ONCE, here, and that
 * same text is what every passage is later checked against — a quote can only
 * be verified against what the model was actually shown.
 */
export function asCallFile(id: string, filename: string, rawText: string): CallFileText {
  // Files stored before 28 Dec 2026 still carry their pictures as text.
  // Markdown's escapes go too ("R$ 1\\.200\\.000,00"): the model is shown the text a person would read.
  return { id, filename, text: neutraliseInjected(dropInlineImages(rawText)).text.replace(/\\([^\w\s])/g, '$1') };
}

/** Per file, in characters. A longer file is cut and the reading says so. */
const MAX_FILE_CHARS = 400_000;

function filesBlock(files: CallFileText[]): string {
  return files.map((f, i) => {
    const text = f.text;
    const cut = text.length > MAX_FILE_CHARS;
    return `<arquivo indice="${i}" nome="${f.filename}">\n${cut ? text.slice(0, MAX_FILE_CHARS) + '\n[…cortado]' : text}\n</arquivo>`;
  }).join('\n\n');
}

const QUOTE_RULE = `Cada valor vem com \`file\` (o índice do arquivo) e \`quote\`: um trecho COPIADO LITERALMENTE desse arquivo, sem mudar nenhuma letra, número ou pontuação, de 10 a 200 caracteres, que contém o valor. Para uma célula de planilha, copie a linha como ela aparece. Um valor cujo trecho não é encontrado no arquivo é descartado por um programa — não parafraseie, não junte dois trechos, não corrija erros de digitação.`;

const FIND_SYSTEM = `Você lê os arquivos de uma candidatura a um edital de financiamento, feita por uma rede de organizações comunitárias, e lista os PROJETOS (subprojetos) de organizações que os arquivos descrevem.

${UNTRUSTED_RULE}

- Um projeto é de UMA organização nomeada e tem descrição própria (ficha, seção ou aba). O programa como um todo não é um projeto. Vagas ainda não preenchidas ("a selecionar") não são projetos.
- Olhe TODOS os arquivos: uma organização pode ter ficha em um e orçamento em outro. Liste cada projeto uma vez.
- \`organisation\`: o nome como escrito. \`title\`: o nome do projeto como escrito, ou 3 a 6 palavras suas se não tiver.
- ${QUOTE_RULE} Aqui o trecho é onde a descrição do projeto começa.
- \`promised\`: só se o texto disser QUANTOS projetos (subprojetos) o programa vai apoiar ao todo. \`count\` é esse número, em algarismos no trecho. Se não disser, deixe de fora.
- \`requirements\`: só se o texto disser o que CADA projeto precisa apresentar ou comprovar para receber o apoio (documentos, tempo de atuação, autorização de uso do lugar). Um item por exigência, em poucas palavras simples. Lista vazia se não disser.`;

const DETAILS_SYSTEM = `Você lê, nos arquivos de uma candidatura a um edital, UM projeto de UMA organização, e devolve o que está escrito sobre prazo, pessoas, entregas e etapas DESTE projeto. Nunca do programa como um todo.

${UNTRUSTED_RULE}

${QUOTE_RULE}

\`details\`, um por informação:
- \`prazo\`: quanto tempo o projeto dura. \`number\` em meses. Se os arquivos dão durações diferentes, liste cada uma.
- \`pessoas\`: quem participa ou é beneficiado e quantas pessoas, nunca a equipe que executa o projeto ("19 beneficiários diretos", "40 participantes em duas turmas"). \`number\` é a quantidade. Se aparecem quantidades diferentes, liste cada uma, com as palavras do arquivo para dizer quem são.
- \`entrega\`: o que o projeto vai deixar pronto ou realizar, até oito, as mais concretas primeiro, com a quantidade quando houver ("5 hortas comunitárias", "Plano comunitário de redução de risco").
- \`etapa\`: as fases do cronograma, na ordem, até oito ("Meses 1 a 3: projetos e compras").

\`text\`: curto, em português, com as palavras do arquivo. Todo número em \`text\` precisa estar no trecho citado, em algarismos. Nunca nomes de pessoas, telefones, CPF. Não preencha o que não está escrito: lista vazia é uma resposta boa.`;

const READ_SYSTEM = `Você lê, nos arquivos de uma candidatura a um edital, UM projeto de UMA organização, e devolve o que está escrito sobre ele.

${UNTRUSTED_RULE}

${QUOTE_RULE}

Campos:
- \`organisation\`: o nome da organização como escrito.
- \`legalId\`: o CNPJ da organização, se estiver escrito. Nunca dados de pessoas (CPF, salário de alguém pelo nome).
- \`summary\`: duas frases suas, em português, dizendo o que o projeto faz. Sem números.
- \`place\`: o endereço ou local onde o projeto acontece.
- \`totals\`: TODOS os lugares onde o valor TOTAL deste projeto está escrito — na ficha da organização, no texto geral, e NA PLANILHA de orçamento (procure a linha ou coluna desta organização em cada aba) — um por ocorrência, mesmo quando os valores são diferentes entre si. Não escolha um. \`amount\` em reais, número puro.
- \`items\`: as partes do projeto que têm nome próprio (uma obra, uma solução, um equipamento, uma linha do orçamento). \`technique\`: o nome genérico em uma ou duas palavras ("biovaleta", "teto verde", "cisterna", "horta comunitária", "compostagem", "caminhão"). \`kind\`: ${ITEM_KINDS.join(' | ')} — "sbn" é solução baseada na natureza (biovaleta, jardim de chuva, teto verde, microfloresta, horta, captação de chuva); "sbn-comunitaria" é SbN feita e cuidada pela comunidade; "tecnica-de-apoio" apoia uma SbN sem ser uma (compostagem, biodigestor, viveiro, energia solar); "outro" é todo o resto (veículos, pessoal, formação, comunicação, gestão). \`level\`: "grupo" quando a linha é um SUBTOTAL de outras partes que você também lista (uma categoria do orçamento, um eixo), "linha" quando é a parte em si. \`amount\` só se o valor desta parte estiver escrito no trecho. \`size\` como escrito ("212 m²", "16.000 L"). Se a mesma parte aparece com valores diferentes em dois arquivos, liste as duas.
- \`land\`: o que os arquivos dizem sobre de quem é o terreno e se há documento de uso.
- \`cobenefits\`: só os que o texto afirma — ${COBENEFITS.join(' | ')}.

Não preencha o que não está escrito. Um campo ausente é melhor que um campo suposto.`;

const WORDS_SYSTEM = `Você escreve para a coordenação de uma rede de organizações comunitárias. Ela vai decidir em menos de um minuto, por organização, como um projeto de um edital se relaciona com o que a organização já fez na plataforma. Você recebe os FATOS já conferidos dos dois lados e a relação já calculada. Você não decide nada: só escreve.

${UNTRUSTED_RULE}

- \`summary\`: DUAS frases curtas, em português simples, terceira pessoa. A primeira diz o que a organização planejou na plataforma (ou que ainda não tem proposta). A segunda diz o que o edital traz e como se relaciona (inclui a mesma coisa e acrescenta outras; é outra coisa; etc.). Só use valores em reais que estejam nos fatos. Não use as palavras "relação", "sobreposição", "fonte".
- \`question\`: SÓ quando a relação é "different". Uma pergunta que nomeia as duas coisas pelo nome ("A cozinha comunitária … e a formação digital …: o que entra no portfólio?").
- \`ask\`: de zero a quatro pontos que SÓ a organização pode responder e que mudam o projeto: terreno sem documento, endereço diferente entre os dois lados, algo que a organização disse não querer e o edital inclui, algo da plataforma que sumiu no edital. Cada ponto em uma frase. Com \`file\` e \`quote\` literal do arquivo quando o ponto vem do arquivo; com \`file: -1\` e \`quote: ""\` quando vem só da plataforma. Nunca pergunte quem é a organização, se ela é da rede ou se está cadastrada com outro nome: outra tela já pergunta isso à coordenação. Não invente pontos: lista vazia é uma resposta boa.`;

const model = () => ({ model: CALL_FILES_MODEL });

export interface Usage { calls: number; input: number; cacheWrite: number; cacheRead: number; output: number }
export const newUsage = (): Usage => ({ calls: 0, input: 0, cacheWrite: 0, cacheRead: 0, output: 0 });
const count = (u?: Usage, flag?: { truncated: boolean }) => (x: { input: number; cacheWrite: number; cacheRead: number; output: number; truncated: boolean }) => {
  if (flag && x.truncated) flag.truncated = true;
  if (!u) return;
  u.calls++; u.input += x.input; u.cacheWrite += x.cacheWrite; u.cacheRead += x.cacheRead; u.output += x.output;
};

/**
 * The files as the FIRST block of the user turn, marked reusable. The same
 * application is read once per project; with the block cached, every reading
 * after the first pays a tenth for it (Funga's prompt-caching lesson, #687:
 * what repeats goes first and is marked, what changes goes last).
 */
const filesFirst = (files: CallFileText[], task: string) => structuredProvider() === 'anthropic'
  ? [{ type: 'input_text' as const, text: filesBlock(files), cache: true }, { type: 'input_text' as const, text: task }]
  : `${filesBlock(files)}\n\n${task}`;

/** Pass 1. Throws when no model is configured or the call fails: there is no reading to fall back to. */
// ── the fake reader (CBO_FAKE_MODEL=1) ──────────────────────────────────────
// The e2e server has no model. This reads ONE plain layout by string rules —
// "## Ficha N — <organisation>", "Subprojeto: <title>", "Valor total…: R$ …",
// "- <part>: R$ …" — and hands back what a model would, so the routes, the
// check and the screens are exercised end to end. CALL_FILES_LIVE=1 lets a
// fake-model server call the real one for this.
const fakeMode = () => process.env.CBO_FAKE_MODEL === '1' && process.env.CALL_FILES_LIVE !== '1';
const NATURE = /jardim|horta|telhado v|biovaleta|microfloresta|arboriza|cisterna|capta[çc][ãa]o/i;
function fakeSections(files: CallFileText[]): Array<{ file: number; organisation: string; heading: string; lines: string[] }> {
  const out: Array<{ file: number; organisation: string; heading: string; lines: string[] }> = [];
  files.forEach((f, file) => {
    let cur: (typeof out)[number] | null = null;
    for (const line of f.text.split('\n')) {
      const m = line.match(/^##\s*(Ficha\s+\d+\s*[—-]\s*(.+?))\s*$/);
      if (m) { cur = { file, organisation: m[2].trim(), heading: m[1].trim(), lines: [] }; out.push(cur); }
      else if (cur && line.trim()) cur.lines.push(line.trim());
    }
  });
  return out;
}
/** "Projetos previstos: 5" and "Cada projeto apresenta: …" lines, for the fake reader. */
function fakeProgramme(files: CallFileText[]): Partial<Found> {
  const out: Partial<Found> = {};
  files.forEach((f, file) => { for (const l of f.text.split('\n')) {
    const p = l.match(/^Projetos previstos:\s*(\d+)/), r = l.match(/^Cada projeto apresenta:\s*(.+)$/);
    if (p) out.promised = { count: Number(p[1]), file, quote: l };
    if (r) out.requirements = [...(out.requirements ?? []), { text: r[1], file, quote: l }];
  } });
  return out;
}
function fakeRaw(files: CallFileText[], organisation: string): RawReading | null {
  const s = fakeSections(files).find(x => x.organisation === organisation);
  if (!s) return null;
  const num = (t: string) => { const m = t.match(/R\$\s*([\d.]+)(?:,\d+)?/); return m ? Number(m[1].replace(/\./g, '')) : null; };
  const title = s.lines.find(l => /^Subprojeto:/i.test(l))?.replace(/^Subprojeto:\s*/i, '') ?? organisation;
  const totals = s.lines.filter(l => /valor total/i.test(l) && num(l) != null).map(l => ({ amount: num(l)!, file: s.file, quote: l.slice(l.search(/valor total/i)) }));
  // The same organisation's row in a budget sheet ("<organisation> | 900000") is a second total.
  files.forEach((f, file) => { for (const line of f.text.split('\n')) { const m = line.match(/^(.+?)\s*\|\s*(\d{4,})\s*$/); if (m && m[1].trim() === organisation) totals.push({ amount: Number(m[2]), file, quote: line.trim() }); } });
  const items = s.lines.filter(l => l.startsWith('- ')).map(l => {
    const name = l.slice(2).split(':')[0].replace(/\s*\(.*?\)\s*/g, ' ').trim(); const amount = num(l);
    return { name, technique: name.toLowerCase(), kind: (NATURE.test(name) ? 'sbn' : 'outro') as 'sbn' | 'outro', level: 'linha' as const, ...(amount != null ? { amount } : {}), file: s.file, quote: l.slice(2) };
  });
  return { organisation: { name: organisation, file: s.file, quote: s.heading }, title, summary: title, totals, items: items.length ? items : [{ name: title, technique: title.toLowerCase(), kind: NATURE.test(title) ? 'sbn' : 'outro', level: 'linha', file: s.file, quote: `Subprojeto: ${title}` }], cobenefits: [] } as RawReading;
}

function fakeDetails(files: CallFileText[], organisation: string): CallProject['details'] {
  const s = fakeSections(files).find(x => x.organisation === organisation);
  const kinds = { Prazo: 'prazo', Pessoas: 'pessoas', Entrega: 'entrega', Etapa: 'etapa' } as const;
  return verifyDetails({ details: (s?.lines ?? []).flatMap(l => {
    const m = l.match(/^(Prazo|Pessoas|Entrega|Etapa):\s*(.+)$/); if (!m) return [];
    const n = m[2].match(/\d+/);
    return [{ kind: kinds[m[1] as keyof typeof kinds], text: m[2], ...(n ? { number: Number(n[0]) } : {}), file: s!.file, quote: l }];
  }) }, files);
}

/** How long each model call took, by pass: what shared/model-pass-budgets.ts is measured from (scripts/call-file-read.ts prints it). */
export const PASS_TIMINGS: Record<string, number[]> = {};
async function timed<T>(id: string, work: Promise<T>): Promise<T> {
  const t = Date.now();
  try {
    // The cap lives in shared/model-pass-budgets.ts, beside the measurement that justifies it.
    const out = await withBudget(id, work);
    if (out === null) throw new Error('a leitura passou do tempo previsto');
    return out;
  } finally { (PASS_TIMINGS[id] ??= []).push(Date.now() - t); }
}

export async function findProjects(files: CallFileText[], usage?: Usage): Promise<Found> {
  if (fakeMode()) return { call: { name: 'Edital de teste', funder: 'Financiador de teste', proponent: 'Proponente de teste' }, projects: fakeSections(files).map(s => ({ organisation: s.organisation, title: s.lines.find(l => /^Subprojeto:/i.test(l))?.replace(/^Subprojeto:\s*/i, '') ?? s.organisation })), ...fakeProgramme(files) } as Found;
  return timed('callFileFind', createStructured({
    input: [{ role: 'system', content: FIND_SYSTEM }, { role: 'user', content: filesBlock(files) }],
    config: { ...model(), maxCompletionTokens: 4000 }, onUsage: count(usage),
  }, FoundSchema, 'projetos_encontrados'));
}

/** Pass 2, one project. Null when the model's reading does not survive the check. */
export async function readProject(files: CallFileText[], found: Found['projects'][number], opts: { usage?: Usage; onRaw?: (raw: RawReading) => void } = {}): Promise<CallProject | null> {
  if (fakeMode()) { const raw = fakeRaw(files, found.organisation); return raw ? verifyReading(raw, files) : null; }
  const flag = { truncated: false };
  const raw = await timed('callFileRead', createStructured({
    input: [
      { role: 'system', content: READ_SYSTEM },
      { role: 'user', content: filesFirst(files, `Leia o projeto “${found.title}”, da organização “${found.organisation}”. Só este.`) },
    ],
    // 8,000 cut two of five readings short on the first real application (14 Dec 2026): a
    // sub-project's budget can run to thirty lines, each with its passage.
    config: { ...model(), maxCompletionTokens: 16000 }, onUsage: count(opts.usage, flag),
  // `.default([])` makes the schema's input and output types differ; the parsed value is the output.
  }, ReadSchema as unknown as z.ZodSchema<RawReading>, 'projeto_lido'));
  opts.onRaw?.(raw);
  // ⚠️ A reply cut at the cap still parses — with its lists empty or short —
  // and a project read WITHOUT its parts lines up as "a different project":
  // a wrong verdict from a truncation (seen 14 Dec 2026). A cut reply and a
  // project with no parts are failed readings, to be tried again or reported.
  if (flag.truncated) throw new Error('a resposta foi cortada no limite de tamanho');
  const project = verifyReading(raw, files);
  if (project && !project.items.length) throw new Error('nenhuma parte do projeto foi lida');
  return project;
}

/** Copying what is written, with its passage: Sonnet at low effort does it (measured 28 Dec 2026, docs/call-files.md). */
const DETAILS_MODEL = process.env.CALL_FILES_DETAILS_MODEL || 'claude-sonnet-5-6';
/** Pass 2b, one project: how long, for whom, what comes out of it. Undefined on any failure — the project stands without it. */
export async function readDetails(files: CallFileText[], found: Found['projects'][number], usage?: Usage): Promise<CallProject['details']> {
  if (fakeMode()) return fakeDetails(files, found.organisation);
  try {
    const flag = { truncated: false };
    const raw = await timed('callFileDetails', createStructured({
      input: [
        { role: 'system', content: DETAILS_SYSTEM },
        { role: 'user', content: filesFirst(files, `O projeto é “${found.title}”, da organização “${found.organisation}”. Só este.`) },
      ],
      config: { model: DETAILS_MODEL, reasoningEffort: 'low', maxCompletionTokens: 8000 }, onUsage: count(usage, flag),
    }, DetailsSchema, 'detalhes_do_projeto'));
    if (flag.truncated) throw new Error('a resposta foi cortada no limite de tamanho');
    return verifyDetails(raw, files);
  } catch (err: any) {
    console.warn(`[call-files] details of ${found.organisation} not read:`, String(err?.message || err).slice(0, 200));
    return undefined;
  }
}

/** Passes 1 and 2 over a set of files. Projects are read a few at a time. */
export async function readCallFiles(files: CallFileText[], opts: { concurrency?: number; onProgress?: (done: number, total: number) => void; usage?: Usage; onRaw?: (raw: RawReading) => void } = {}): Promise<CallReading> {
  if (!fakeMode() && !structuredProvider()) throw new Error('no model provider configured');
  const started = Date.now();
  const found = await findProjects(files, opts.usage);
  const projects: CallProject[] = []; const missed: string[] = [];
  const queue = [...found.projects]; let done = 0;
  const worker = async () => {
    for (let f = queue.shift(); f; f = queue.shift()) {
      const label = `${f.organisation} — ${f.title}`;
      // ONE more try: a reply that does not fit the shape is the model's bad
      // minute, not the project's (2 of 5 on one run, 14 Dec 2026).
      let p: CallProject | null = null; let why = 'a leitura não passou na conferência';
      for (let attempt = 0; attempt < 2 && !p; attempt++) {
        try { p = await readProject(files, f, opts); } catch (err: any) { why = String(err?.message || err).slice(0, 200); }
      }
      // After the project itself, so the files are in the cache by now.
      if (p) { const details = await readDetails(files, f, opts.usage); projects.push(details ? { ...p, details } : p); } else missed.push(`${label}: ${why}`);
      opts.onProgress?.(++done, found.projects.length);
    }
  };
  // The first project is read ALONE: it writes the cached copy of the files
  // that the others then read at a tenth of the price. Started together, each
  // would pay for the whole application.
  const first = queue.shift();
  if (first) { queue.unshift(first); const rest = queue.splice(1); await worker(); queue.push(...rest); }
  await Promise.all(Array.from({ length: Math.min(opts.concurrency ?? 3, Math.max(queue.length, 1)) }, worker));
  // The same project read twice (one name, two spellings) is kept once.
  const unique = projects.filter((p, i, a) => a.findIndex(x => x.key === p.key) === i)
    .sort((a, b) => a.organisation.name.localeCompare(b.organisation.name, 'pt'));
  return {
    call: found.call,
    files: files.map(f => ({ id: f.id, filename: f.filename })),
    projects: unique, missed, ...verifyProgramme(found, files),
    model: CALL_FILES_MODEL, at: new Date().toISOString(), ms: Date.now() - started,
  };
}

// ── who is this? ─────────────────────────────────────────────────────────────
// The string rules know a name written the same or sounding the same. People
// also join words, spell numbers out, turn the order round and use the formal
// name. One small call per application names a likely organisation for what the
// rules left over, with a reason. It is only ever the suggested answer of the
// "who is this" screen: a person confirms (docs/call-files.md).
const WHO_MODEL = process.env.CALL_FILES_WHO_MODEL || 'claude-sonnet-5-6';
const WHO_SYSTEM = `Uma candidatura a um edital escreve nomes de organizações que as regras de texto não reconheceram. Para cada nome, diga se é provavelmente uma das organizações da rede listadas, escrita de outro jeito: grafia parecida, palavras juntas ou separadas, sigla, número por extenso, nome formal no lugar do nome usual, ordem trocada.

${UNTRUSTED_RULE}

- Só sugira quando o nome aponta para UMA organização da lista. Uma palavra comum em comum ("casa", "vila", "sementes", "cooperativa") não basta. Bairro igual ajuda, mas sozinho não basta.
- Sem indício no próprio nome ou nas pistas, deixe de fora. Não sugerir é uma resposta boa: uma pessoa decide depois.
- \`reasonPt\` e \`reasonEn\`: a mesma frase curta em português e em inglês, com o motivo que se vê no nome. Sem certeza inventada. Uma sigla que você não consegue ler no nome da organização não é motivo.`;
export const WhoSchema = z.object({ suggestions: z.array(z.object({ name: z.number().int(), organisation: z.string(), reasonPt: z.string(), reasonEn: z.string() })) });
/** Only an organisation of the list, once per name, with a reason a person can read. */
export function keepGuesses(projects: CallProject[], raw: z.infer<typeof WhoSchema>, platform: PlatformProposal[]): CallProject[] {
  const by = new Map(raw.suggestions.map(s => [s.name, s]));
  return projects.map((p, i) => {
    const s = by.get(i), o = s && platform[Number(/^o(\d+)$/.exec(s.organisation.trim())?.[1]) - 1];
    return o && s.reasonPt.trim() && s.reasonEn.trim() ? { ...p, guess: { memberId: o.memberId, reasonPt: s.reasonPt.trim().slice(0, 220), reasonEn: s.reasonEn.trim().slice(0, 220) } } : p;
  });
}
/** The projects no rule could place, each with a likely organisation when there is one. Any failure leaves them as they were: the screen asks. */
export async function guessOrganisations(projects: CallProject[], platform: PlatformProposal[], placed: (p: CallProject) => boolean, usage?: Usage): Promise<CallProject[]> {
  const names = platform.map(o => ({ id: o.memberId, orgName: o.orgName }));
  const open = projects.filter(p => !placed(p) && !suggestOrgName(p.organisation.name, names));
  if (!open.length || !platform.length || fakeMode() || !structuredProvider()) return projects;
  try {
    const raw = await timed('callFileWho', createStructured({
      input: [
        { role: 'system', content: WHO_SYSTEM },
        { role: 'user', content: `ORGANIZAÇÕES DA REDE\n${platform.map((o, i) => `o${i + 1}: ${[o.orgName, o.bairro, o.place, o.solutionLabel].filter(Boolean).join(' · ')}`).join('\n')}\n\nNOMES NA CANDIDATURA\n${open.map((p, i) => `${i}: ${[p.organisation.name, p.place?.value, p.title].filter(Boolean).join(' · ')}`).join('\n')}` },
      ],
      config: { model: WHO_MODEL, reasoningEffort: 'low', maxCompletionTokens: 6000 }, onUsage: count(usage),
    }, WhoSchema, 'quem_e'));
    const kept = new Map(keepGuesses(open, raw, platform).map(p => [p.key, p]));
    return projects.map(p => kept.get(p.key) ?? p);
  } catch (err: any) {
    console.warn('[call-files] no organisation suggested:', String(err?.message || err).slice(0, 200));
    return projects;
  }
}

/** The facts the words pass is given: both sides, already checked, and the relation. */
export function factsForWords(l: Lined, extra: { platformNotes?: string[] } = {}): string {
  const p = l.project; const pl = l.platform;
  const brl = (n: number) => `R$ ${Math.round(n).toLocaleString('pt-BR')}`;
  return [
    `RELAÇÃO (calculada): ${l.relation}`,
    '',
    'NA PLATAFORMA:',
    pl ? `- organização: ${pl.orgName}${pl.bairro ? ` (${pl.bairro})` : ''}` : '- nenhuma organização da rede corresponde',
    pl?.solutionLabel ? `- solução planejada: ${pl.solutionLabel}${pl.size ? `, ${pl.size}` : ''}` : pl ? '- ainda sem proposta de solução' : '',
    pl?.place ? `- local: ${pl.place}` : '',
    pl?.budget ? `- estimativa da plataforma: ${brl(pl.budget.low)} a ${brl(pl.budget.high)}` : '',
    ...(extra.platformNotes ?? []).map(n => `- ${n}`),
    '',
    'NO EDITAL (conferido nos arquivos):',
    `- organização como escrita: ${p.organisation.name}`,
    `- projeto: ${p.title} — ${p.summary}`,
    p.place ? `- local: ${p.place.value}` : '',
    p.land ? `- terreno: ${p.land.value}` : '',
    p.totals.length ? `- total: ${Array.from(new Set(p.totals.map(t => brl(t.amount)))).join(' / ')}${l.contradictions.some(c => c.what === 'total') ? ' (os arquivos dão valores diferentes)' : ''}` : '',
    ...p.items.map(i => `- parte: ${i.name}${i.size ? `, ${i.size}` : ''}${i.amount != null ? `, ${brl(i.amount)}` : ''} [${i.kind}]${i === l.overlap ? ' ← é a solução da plataforma' : ''}`),
  ].filter(s => s !== '').join('\n');
}

/** Pass 3. Null on any failure: `reviewScreen` then writes the plain summary itself. */
export async function wordsFor(l: Lined, files: CallFileText[], extra: { platformNotes?: string[] } = {}): Promise<Words | null> {
  if (fakeMode() || !structuredProvider()) return null;
  try {
    const mine = Array.from(new Set([l.project.organisation.source.fileId, ...l.project.items.map(i => i.source.fileId)]));
    // The excerpts the project was read from, not the whole application again.
    const excerpts = files.map((f, i) => mine.includes(f.id)
      ? `<arquivo indice="${i}" nome="${f.filename}">\n${around(f.text, l.project)}\n</arquivo>` : '').filter(Boolean).join('\n\n');
    return await timed('callFileWords', createStructured({
      input: [
        { role: 'system', content: WORDS_SYSTEM },
        { role: 'user', content: `${factsForWords(l, extra)}\n\nTRECHOS DOS ARQUIVOS (para citar em \`ask\`):\n${excerpts}` },
      ],
      config: { ...model(), maxCompletionTokens: 2000 },
    }, WordsSchema, 'texto_da_revisao'));
  } catch (err: any) {
    console.warn(`[call-files] words for ${l.project.key} failed:`, err?.message || err);
    return null;
  }
}

/** The stretch of a file around the passages a project was read from. */
function around(text: string, p: CallProject): string {
  const lower = text.toLowerCase();
  const hits = [p.organisation.source.quote, ...p.items.map(i => i.source.quote), p.land?.source.quote ?? '', p.place?.source.quote ?? '']
    .map(q => lower.indexOf(q.toLowerCase().slice(0, 40))).filter(i => i >= 0);
  if (!hits.length) return text.slice(0, 12_000);
  const from = Math.max(0, Math.min(...hits) - 1500), to = Math.min(text.length, Math.max(...hits) + 3000);
  return text.slice(from, Math.min(to, from + 40_000));
}
