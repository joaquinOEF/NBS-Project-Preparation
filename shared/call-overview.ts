// ============================================================================
// AN APPLICATION AT A GLANCE (docs/call-files.md → "The overview")
// ============================================================================
// What a coordinator gets the moment the files are read, before answering
// anything: every project on one page, and where the files disagree with each
// other or with what the organisation did on the platform.
//
// It states what is written and where. It does not say which value is right,
// who should settle it or in what order to work: that is the coordination's,
// and all of it can be downloaded and used elsewhere.
//
// Pure: the stored reading, the platform as it stands and the answers given.
// ============================================================================

import {
  amountsIn, brl, contradictionsOf, isNatureBased, isGenericLine, lineUpKnown, outcomeOf, projectsOf, reviewScreen, solutionName, squash,
  type Aliases, type Answers, type CallDetail, type CallFileText, type CallItem, type CallProject, type CallReading, type Lang, type Pending,
  type PlatformProposal, type Reply, type RowState, type Source, type Words, COBENEFIT_PT, type Cobenefit,
} from './call-projects';
import { landOf } from './call-context';
import { matchOrgName } from './network-solutions';

export interface FileMoney {
  fileId: string; filename: string; amount: number;
  /** 'stated' = the file writes this total. 'summed' = nobody wrote it: the lines of the file that name the organisation add up to it. */
  how: 'stated' | 'summed';
  lines: number;
  /** 'summed' only: the organisation as that file writes it. */
  name?: string;
  source: Source | null;
}
export interface OverviewPart { name: string; amount: number | null; size: string | null; nature: boolean; source: Source | null }
export interface PlatformFacts {
  solution: string | null; budget: { low: number; high: number } | null; bairro: string | null; place: string | null;
  /** 0–4, official sources, at the marked place. */
  hazards: Array<{ hazard: string; level: number; source: string }>;
  /** What the organisation said or tried on the platform, and the technical visit. The label is in the reader's language, the text stays as recorded. */
  said: Array<{ label: string; text: string }>;
  /** Whose the land is, as the organisation answered on the platform. */
  tenure?: string | null;
  plans: Array<{ title: string; connection: string }>;
}
export interface OverviewProject {
  key: string; title: string; summary: string;
  organisation: string; writtenAs: string; memberId: string | null;
  /** The organisation of the network it probably is, when nobody said so yet. */
  likely: string | null;
  place: { value: string; source: Source } | null;
  asked: { low: number; high: number } | null;
  money: FileMoney[];
  /** Files that give money to other projects and where this one was not found. */
  notIn: string[];
  /** Null = this reading did not look for them (made before the platform did, or that step failed). */
  details: CallDetail[] | null;
  parts: OverviewPart[];
  land: { value: string; source: Source; documented: boolean } | null;
  cobenefits: string[];
  /** What the files leave open or say differently, one line each. */
  points: Array<{ text: string; source: Source | null }>;
  replies: Reply[];
  platform: PlatformFacts | null;
  state: RowState; why: Pending | null; reviewKey: string;
  corrected: boolean;
}
export interface Finding { id: 'money' | 'missing' | 'totals' | 'land'; text: string; keys: string[]; files: string[] }
export interface CallOverview {
  label: string; funder: string; files: string[]; readAt: string;
  asked: { low: number; high: number } | null;
  promised: { count: number; source: Source } | null;
  requirements: Array<{ text: string; source: Source }>;
  findings: Finding[];
  projects: OverviewProject[];
  /** On the platform and not in this application. */
  others: Array<{ memberId: string; orgName: string; bairro: string | null; solution: string | null; budget: { low: number; high: number } | null }>;
  /** False when this reading is older than the details pass: reading again brings them. */
  detailed: boolean;
}

const COBENEFIT_EN: Record<Cobenefit, string> = { 'empregos-verdes': 'green jobs', 'educacao-climatica': 'climate education', renda: 'income', alimentacao: 'food', residuos: 'waste and recycling', agua: 'water' };

/** "inundação alta" — the class at the marked place, never a score of ours. */
export function hazardWords(h: { hazard: string; level: number }, lang: Lang): string {
  const name = ({ flood: ['inundação', 'river flood'], heat: ['calor', 'heat'], landslide: ['deslizamento', 'landslide'] } as Record<string, [string, string]>)[h.hazard] ?? [h.hazard, h.hazard];
  const level = ([['sem ameaça mapeada', 'none mapped'], ['baixo', 'low'], ['médio', 'medium'], ['alto', 'high'], ['muito alto', 'very high']] as Array<[string, string]>)[h.level];
  const n = lang === 'en' ? 1 : 0;
  return `${name[n]}: ${level?.[n] ?? '—'}`;
}
/** "R$ 500.000 a R$ 541.020" */
export const amountRange = (r: { low: number; high: number } | null | undefined, lang: Lang): string =>
  !r || (!r.low && !r.high) ? '—' : r.low === r.high ? brl(r.low, lang) : `${brl(r.low, lang)} ${lang === 'en' ? 'to' : 'a'} ${brl(r.high, lang)}`;
export const DETAIL_LABEL: Record<CallDetail['kind'], [string, string]> = { prazo: ['Prazo', 'How long'], pessoas: ['Pessoas', 'People'], entrega: ['O que vai entregar', 'What it will deliver'], etapa: ['Etapas', 'Steps'] };

// ── money a file sets aside for an organisation, line by line ────────────────

/**
 * A budget often splits a line between organisations — "4 selecionadas:
 * R$ 30.000 (Associação A R$ 10.000; Coletivo B R$ 20.000)" — and never writes
 * what each one gets in all. This adds it up, from the part of the file (a
 * sheet of a workbook) that names the organisation most often, so a budget
 * repeated in a second sheet is not counted twice.
 */
export interface NamedMoney { amount: number; lines: number; first: string; name: string }
export function namedMoney(file: CallFileText, names: Array<{ id: string; orgName: string }>): Map<string, NamedMoney> {
  const best = new Map<string, NamedMoney>();
  for (const part of file.text.split(/^(?=##? )/m)) {
    const here = new Map<string, NamedMoney>();
    for (const line of part.split('\n')) {
      const seen = new Set<string>();
      for (const m of Array.from(line.matchAll(/(?:^|[(;|:,])\s*([^();|:,]{3,80}?)\s+R\$\s*(\d{1,3}(?:\.\d{3})+|\d+)(?:,\d{1,2})?(?=\s*(?:[);|]|,\s|$))/g))) {
        const id = matchOrgName(m[1], names);
        const name = names.find(n => n.id === id)?.orgName;
        // "equipe de apoio à Associação A R$ 5.000" is not a line that gives A its share.
        if (!id || !name || m[1].trim().length > name.length + 12) continue;
        const said = `${id}|${squash(m[1])}|${m[2]}`;
        if (seen.has(said)) continue; // the same split copied in two cells of one line
        seen.add(said);
        const x = here.get(id) ?? { amount: 0, lines: 0, name: m[1].trim(), first: m[0].replace(/^[(;|:,\s]+/, '') };
        here.set(id, { ...x, amount: x.amount + Number(m[2].replace(/\./g, '')), lines: x.lines + 1 });
      }
    }
    for (const [id, x] of Array.from(here)) if ((best.get(id)?.lines ?? 0) < x.lines) best.set(id, x);
  }
  return best;
}

const SHEET = /\.(xlsx?|csv|tsv|ods)$/i;
/** "na planilha" when there is one spreadsheet among the files, "no documento" when there is one text; else the file's own name. */
export function fileWords(files: string[], lang: Lang) {
  const kinds = files.map(f => SHEET.test(f)), en = lang === 'en';
  const the = (f: string) => { const k = SHEET.test(f); return files.length > 1 && kinds.filter(x => x === k).length === 1 ? (k ? (en ? 'the spreadsheet' : 'a planilha') : (en ? 'the document' : 'o documento')) : `“${f}”`; };
  return { the, in: (f: string) => { const t = the(f); return en ? `in ${t}` : t === 'a planilha' ? 'na planilha' : t === 'o documento' ? 'no documento' : `em ${t}`; } };
}
const near = (a: number, b: number) => Math.abs(a - b) / Math.max(a, b, 1) <= 0.02;
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const list = (xs: string[], lang: Lang) => xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} ${lang === 'en' ? 'and' : 'e'} ${xs[xs.length - 1]}`;

export interface OverviewInput {
  label: string; reading: CallReading; files: CallFileText[]; platform: PlatformProposal[]; answers: Answers;
  words?: Record<string, Words>; aliases?: Aliases; lang?: Lang;
  /** What the platform knows of each organisation, by member id. */
  facts?: Record<string, Omit<PlatformFacts, 'solution' | 'budget' | 'bairro' | 'place'>>;
}

export function callOverview(i: OverviewInput): CallOverview {
  const lang = i.lang ?? 'pt', say = (pt: string, en: string) => (lang === 'en' ? en : pt);
  const aliases = i.aliases ?? {}, at = fileWords(i.files.map(f => f.filename), lang);
  const all = projectsOf(i.reading.projects, i.answers);
  const lined = all.map(p => lineUpKnown(p, i.platform, i.answers, aliases));
  const outcome = outcomeOf(i.reading.projects, i.platform, i.answers, { files: i.files, words: i.words, callLabel: i.label, aliases, lang });
  const rowOf = new Map(outcome.orgs.flatMap(o => o.rows.filter(r => r.projectKey).map(r => [r.projectKey!, { row: r, org: o }] as const)));
  // The likely organisation's name counts for FINDING money in a file, never for saying who a project is of.
  const namesOf = (n: number) => Array.from(new Set([all[n].organisation.name, lined[n].platform?.orgName, lined[n].likely?.orgName].filter((x): x is string => !!x)));
  const known = all.flatMap((p, n) => namesOf(n).map((orgName, j) => ({ id: `${n}:${j}`, orgName })));
  const split = i.files.map(f => {
    const byProject = new Map<number, NamedMoney>();
    // One project's names are looked for apart from each other: "Casa Azul" and "Kasa Azul" would tie and match nobody.
    for (const j of [0, 1, 2]) for (const [id, x] of Array.from(namedMoney(f, known.filter(k => k.id.endsWith(`:${j}`))))) {
      const n = Number(id.split(':')[0]);
      // Two projects of one organisation share its lines: the file does not say which is whose.
      if (all.filter((_, m) => namesOf(m).some(a => namesOf(n).includes(a))).length > 1) continue;
      if ((byProject.get(n)?.lines ?? 0) < x.lines) byProject.set(n, x);
    }
    return byProject;
  });

  const moneyOf = (p: CallProject, n: number): FileMoney[] => i.files.flatMap((f, fi): FileMoney[] => {
    const stated = p.totals.filter(t => t.source.fileId === f.id);
    if (stated.length) return stated.map(t => ({ fileId: f.id, filename: f.filename, amount: t.amount, how: 'stated' as const, lines: 1, source: t.source }));
    const s = split[fi].get(n);
    // One line that names an organisation is a line, not a total.
    return s && s.lines > 1 ? [{ fileId: f.id, filename: f.filename, amount: s.amount, how: 'summed' as const, lines: s.lines, name: s.name, source: { fileId: f.id, filename: f.filename, quote: s.first } }] : [];
  }).concat(p.totals.filter(t => !i.files.some(f => f.id === t.source.fileId)).map(t => ({ fileId: t.source.fileId, filename: t.source.filename, amount: t.amount, how: 'stated' as const, lines: 1, source: null })));

  const money = all.map(moneyOf);
  const mentions = (f: CallFileText, n: number) => {
    const text = squash(f.text);
    return namesOf(n).some(x => text.includes(squash(x))) || all[n].items.some(it => it.source.fileId === f.id) || all[n].totals.some(t => t.source.fileId === f.id) || all[n].organisation.source.fileId === f.id;
  };
  const read = new Set(i.reading.projects.map(p => p.key));
  const notIn = all.map((p, n) => !read.has(p.key) ? [] : i.files.filter((f, fi) =>
    // Only a file that gives money to most of the others: a letter that names two of them leaves nobody out.
    all.filter((_, m) => m !== n && (split[fi].get(m) || all[m].totals.some(t => t.source.fileId === f.id))).length >= Math.max(2, Math.ceil((all.length - 1) / 2)) && !mentions(f, n)).map(f => f.filename));

  const projects = all.map((p, n): OverviewProject => {
    const l = lined[n], r = rowOf.get(p.key), own = l.platform, f = l.memberId ? i.facts?.[l.memberId] : undefined;
    const land = p.land ? { ...p.land, documented: landOf(`${p.land.value} ${p.land.source.quote}`)?.documented ?? false } : null;
    const months = Array.from(new Set((p.details ?? []).filter(d => d.kind === 'prazo').map(d => d.number)));
    const points: OverviewProject['points'] = [];
    // The amounts each point sets against each other, as numbers: a sentence writes them in the reader's language.
    const against: number[][] = contradictionsOf(p).map(c => c.values.map(v => v.amount));
    for (const c of contradictionsOf(p)) points.push({ text: `${c.what === 'total' ? say('O total aparece com valores diferentes', 'The total is written with different amounts') : say(`“${c.what}” aparece com valores diferentes`, `“${c.what}” is written with different amounts`)}: ${list(c.values.map(v => brl(v.amount, lang)), lang)}.`, source: c.values[1].source });
    for (const m of money[n].filter(x => x.how === 'summed')) {
      const other = money[n].filter(x => x.how === 'stated');
      if (other.length && !other.some(x => near(x.amount, m.amount))) points.push({ text: cap(say(`${at.in(m.filename)}, as ${m.lines} linhas que citam “${m.name}” somam ${brl(m.amount, lang)}.`, `${at.in(m.filename)}, the ${m.lines} lines that name “${m.name}” add up to ${brl(m.amount, lang)}.`)), source: m.source });
    }
    for (const x of notIn[n]) points.push({ text: say(`Não encontramos esta organização ${at.in(x)}, que traz valores das outras.`, `We did not find this organisation ${at.in(x)}, which gives amounts for the others.`), source: null });
    if (months.length > 1) points.push({ text: say(`O prazo aparece com durações diferentes: ${list(months.map(String), lang)} meses.`, `The duration is written differently: ${list(months.map(String), lang)} months.`), source: (p.details ?? []).filter(d => d.kind === 'prazo')[1].source });
    // What the organisation already answered here often settles what its application leaves open.
    const told = f?.tenure ? say(` Na plataforma, a organização respondeu: “${f.tenure}”.`, ` On the platform, the organisation answered: “${f.tenure}”.`) : '';
    if (!land) { if (read.has(p.key)) points.push({ text: say('Os arquivos não dizem de quem é o terreno.', 'The files do not say whose land it is.') + told, source: null }); }
    else if (!land.documented) points.push({ text: say('Não há documento de uso do terreno nos arquivos.', 'There is no document for the use of the land in the files.') + told, source: land.source });
    if (!p.items.some(it => it.amount != null)) points.push({ text: say('Os arquivos não detalham o orçamento deste projeto.', 'The files give no budget lines for this project.'), source: null });
    // What only the organisation can answer, as the reading wrote it. A point about its land says again what is above.
    for (const a of reviewScreen(l, i.files, i.words?.[p.key], i.label, lang).ask) {
      if (land?.documented === false && /terreno|im[óo]vel|cess[ãa]o|autoriza/i.test(a.point)) continue;
      // The same two amounts, already set against each other above.
      const said = amountsIn(a.point).filter(x => x >= 100);
      if (said.length > 1 && against.some(q => said.every(x => q.includes(x)))) continue;
      against.push(said);
      points.push({ text: a.point, source: a.source });
    }
    const replied = new Set((r?.org.replies ?? []).filter(q => q.projectKey === p.key).map(q => squash(q.point)));
    const seen = new Set<string>();
    const parts = p.items.filter(it => !it.group).filter(it => { const k = `${squash(it.name)}|${it.amount ?? ''}`; return !seen.has(k) && !!seen.add(k); });
    const nature = (it: CallItem) => isNatureBased(it.kind) && !isGenericLine(it);
    return {
      key: p.key, title: p.title, summary: Object.values(i.answers[`fix:${p.key}`]?.fix?.parts ?? {}).some(x => x.out) ? '' : p.summary,
      organisation: own?.orgName ?? p.organisation.name, writtenAs: p.organisation.name, memberId: l.memberId, likely: l.likely?.orgName ?? null,
      place: p.place, asked: r?.row.asked ?? null, money: money[n], notIn: notIn[n], details: p.details ?? null,
      parts: parts.map(it => ({ name: it.name, amount: it.amount, size: it.size, nature: nature(it), source: it.source.quote ? it.source : null }))
        .sort((a, b) => Number(b.nature) - Number(a.nature) || (b.amount ?? 0) - (a.amount ?? 0)),
      land, cobenefits: p.cobenefits.map(c => (lang === 'en' ? COBENEFIT_EN : COBENEFIT_PT)[c.tag]),
      points: points.filter(q => !replied.has(squash(q.text))),
      replies: (r?.org.replies ?? []).filter(q => q.projectKey === p.key),
      platform: own ? { solution: solutionName(own, lang), budget: own.budget, bairro: own.bairro ?? null, place: own.place ?? null, hazards: f?.hazards ?? [], said: f?.said ?? [], tenure: f?.tenure ?? null, plans: f?.plans ?? [] } : null,
      state: r?.row.state ?? 'open', why: r?.row.pending?.why ?? null, reviewKey: r?.row.pending?.key ?? p.key,
      corrected: !!p.addedFor || !!i.answers[`fix:${p.key}`]?.fix,
    };
  });

  // ── what stands out, across projects ──
  const findings: Finding[] = [];
  const apart = projects.flatMap(p => p.money.filter(m => m.how === 'summed').flatMap(m => {
    const said = p.money.filter(x => x.how === 'stated').map(x => x.amount);
    return said.length && !said.some(x => near(x, m.amount)) ? [{ p, m, said }] : [];
  }));
  for (const file of Array.from(new Set(apart.map(x => x.m.filename)))) {
    const here = apart.filter(x => x.m.filename === file);
    const diff = here.map(({ m, said }) => ({ low: m.amount - Math.max(...said), high: m.amount - Math.min(...said) }));
    const low = diff.reduce((s, d) => s + d.low, 0), high = diff.reduce((s, d) => s + d.high, 0), sameSign = diff.every(d => d.low > 0) || diff.every(d => d.high < 0);
    const size = low === high ? brl(Math.abs(low), lang) : `${brl(Math.min(Math.abs(low), Math.abs(high)), lang)} ${say('a', 'to')} ${brl(Math.max(Math.abs(low), Math.abs(high)), lang)}`;
    const each = here.map(({ p, m, said }) => say(`${p.organisation} pede ${list(Array.from(new Set(said)).map(x => brl(x, lang)), lang).replace(' e ', ' ou ')} e tem ${brl(m.amount, lang)} ${at.in(file)}`, `${p.organisation} asks for ${list(Array.from(new Set(said)).map(x => brl(x, lang)), lang).replace(' and ', ' or ')} and has ${brl(m.amount, lang)} ${at.in(file)}`));
    findings.push({ id: 'money', keys: here.map(x => x.p.key), files: [file, ...Array.from(new Set(here.flatMap(x => x.p.money.filter(m => m.how === 'stated').map(m => m.filename))))],
      text: `${each.join('; ')}.${here.length > 1 && sameSign ? ` ${say(`Somando, são ${size} a ${low > 0 ? 'mais' : 'menos'} do que os projetos pedem.`, `Together that is ${size} ${low > 0 ? 'more' : 'less'} than the projects ask for.`)}` : ''}` });
  }
  for (const file of i.files.map(f => f.filename)) {
    const out = projects.filter(p => p.notIn.includes(file));
    if (out.length) findings.push({ id: 'missing', keys: out.map(p => p.key), files: [file], text: say(`Não encontramos ${list(out.map(p => p.organisation), lang)} ${at.in(file)}, que traz valores das outras organizações.`, `We did not find ${list(out.map(p => p.organisation), lang)} ${at.in(file)}, which gives amounts for the other organisations.`) });
  }
  const twice = projects.filter(p => new Set(p.money.filter(m => m.how === 'stated').map(m => m.amount)).size > 1);
  if (twice.length) findings.push({ id: 'totals', keys: twice.map(p => p.key), files: Array.from(new Set(twice.flatMap(p => p.money.map(m => m.filename)))),
    text: `${say('O mesmo projeto aparece com mais de um total', 'The same project is written with more than one total')}: ${twice.map(p => `${p.organisation} (${list(Array.from(new Set(p.money.filter(m => m.how === 'stated').map(m => m.amount))).sort((a, b) => a - b).map(x => brl(x, lang)), lang)})`).join('; ')}.` });
  const noDoc = projects.filter(p => read.has(p.key) && !p.land?.documented);
  if (noDoc.length) findings.push({ id: 'land', keys: noDoc.map(p => p.key), files: [], text: noDoc.length === projects.length && projects.length > 1 ? say(
    'Nenhum dos projetos traz, nos arquivos, um documento de uso do terreno.', 'None of the projects has a document for the use of its land in the files.') : say(
    `Em ${noDoc.length} de ${projects.length} projetos, os arquivos não trazem documento de uso do terreno: ${list(noDoc.map(p => p.organisation), lang)}.`,
    `For ${noDoc.length} of ${projects.length} projects, the files hold no document for the use of the land: ${list(noDoc.map(p => p.organisation), lang)}.`) });

  const priced = projects.filter(p => p.asked);
  // One that a project probably belongs to is not "left out": the project says so, and a person settles it.
  const mine = new Set(lined.flatMap(l => [l.memberId, l.likely?.memberId]).filter(Boolean));
  return {
    label: i.label, funder: i.reading.call.funder, files: i.files.map(f => f.filename), readAt: i.reading.at,
    asked: priced.length ? { low: priced.reduce((s, p) => s + p.asked!.low, 0), high: priced.reduce((s, p) => s + p.asked!.high, 0) } : null,
    promised: i.reading.promised ?? null, requirements: i.reading.requirements ?? [],
    findings, projects,
    others: i.platform.filter(p => !mine.has(p.memberId)).map(p => ({ memberId: p.memberId, orgName: p.orgName, bairro: p.bairro ?? null, solution: solutionName(p, lang), budget: p.budget })),
    detailed: i.reading.projects.some(p => p.details),
  };
}
