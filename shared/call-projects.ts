// ============================================================================
// PROJECTS THAT COME FROM A CALL'S FILES (docs/call-files.md)
// ============================================================================
// A network applies to a funding call and the application describes projects
// of its organisations — larger, wider, sometimes different from what each
// organisation worked out on the platform. The coordination adds the files;
// the platform READS them into projects, lines them up with what it already
// has per organisation, and asks a person only what a person has to answer.
//
// The rule is the product's: the platform proposes, a person confirms, a
// function decides.
//
//   · A model reads (server/services/callFileReader.ts). Everything it returns
//     carries the passage it was read from, copied literally.
//   · THIS file checks it. A value whose passage is not in the file's text is
//     dropped; an amount that is not written in its own passage is dropped;
//     which organisation a project belongs to, whether a project overlaps the
//     organisation's proposal, where the application disagrees with itself and
//     whether a price falls outside the platform's range are all computed here,
//     from the checked values — never taken from the model.
//   · Nothing is used anywhere before a coordinator has answered the review.
//
// Pure: no I/O, no model. Tests use an invented call with invented
// organisations (the repository is public).
// ============================================================================

import { z } from 'zod';
import { matchOrgName, matchSolutionName, nameKey } from './network-solutions';

// ── what a project's parts can be ────────────────────────────────────────────

/** The kind of one part of a project. Only the first two count as nature-based. */
export const ITEM_KINDS = ['sbn', 'sbn-comunitaria', 'tecnica-de-apoio', 'outro'] as const;
export type ItemKind = typeof ITEM_KINDS[number];
export const ITEM_KIND_PT: Record<ItemKind, string> = {
  sbn: 'solução baseada na natureza',
  'sbn-comunitaria': 'SbN comunitária',
  'tecnica-de-apoio': 'técnica de apoio',
  outro: 'outro',
};
export const isNatureBased = (k: ItemKind) => k === 'sbn' || k === 'sbn-comunitaria';

export const COBENEFITS = ['empregos-verdes', 'educacao-climatica', 'renda', 'alimentacao', 'residuos', 'agua'] as const;
export type Cobenefit = typeof COBENEFITS[number];
export const COBENEFIT_PT: Record<Cobenefit, string> = {
  'empregos-verdes': 'empregos verdes',
  'educacao-climatica': 'educação climática',
  renda: 'geração de renda',
  alimentacao: 'alimentação',
  residuos: 'resíduos e reciclagem',
  agua: 'água',
};

// ── what the model is asked for ──────────────────────────────────────────────

/** A value with where it was read: the file (by position) and a literal passage. */
const sourced = { file: z.number(), quote: z.string() };

/** Pass 1: which projects the files describe. */
export const FoundSchema = z.object({
  call: z.object({
    name: z.string(),
    funder: z.string(),
    proponent: z.string(),
  }),
  projects: z.array(z.object({
    organisation: z.string(),
    title: z.string(),
    /** Where its description starts, so the second pass knows what to read. */
    ...sourced,
  })),
});
export type Found = z.infer<typeof FoundSchema>;

/** Pass 2: one project, read into fields. */
export const ReadSchema = z.object({
  organisation: z.object({ name: z.string(), ...sourced }),
  legalId: z.object({ value: z.string(), ...sourced }).optional(),
  title: z.string(),
  /** Two sentences in the model's words. Shown as a description, never as a fact. */
  summary: z.string(),
  place: z.object({ value: z.string(), ...sourced }).optional(),
  /** EVERY place where the total of THIS project is written, even when they differ. */
  totals: z.array(z.object({ amount: z.number(), ...sourced })).default([]),
  items: z.array(z.object({
    name: z.string(),
    /** The generic name of the technique, one or two words ("biovaleta"). */
    technique: z.string(),
    kind: z.enum(ITEM_KINDS),
    /** 'grupo' = a subtotal of other parts listed here; 'linha' = a part on its own. */
    level: z.enum(['linha', 'grupo']).default('linha'),
    amount: z.number().optional(),
    size: z.string().optional(),
    ...sourced,
  })).default([]),
  land: z.object({ value: z.string(), ...sourced }).optional(),
  cobenefits: z.array(z.object({ tag: z.enum(COBENEFITS), ...sourced })).default([]),
});
export type RawReading = z.infer<typeof ReadSchema>;

// ── what is kept after checking ──────────────────────────────────────────────

export interface CallFileText { id: string; filename: string; text: string }
export interface Source { fileId: string; filename: string; quote: string }

export interface CallItem {
  name: string;
  technique: string;
  kind: ItemKind;
  /** A subtotal of other parts. Shown, never summed. */
  group: boolean;
  amount: number | null;
  size: string | null;
  /** The catalogue solution its technique is, by the same string rules as the network files. */
  solutionId: string | null;
  source: Source;
}

export interface CallProject {
  /** Stable across readings of the same file: the organisation and title as written. */
  key: string;
  organisation: { name: string; source: Source };
  legalId: { value: string; source: Source } | null;
  title: string;
  summary: string;
  place: { value: string; source: Source } | null;
  totals: Array<{ amount: number; source: Source }>;
  items: CallItem[];
  land: { value: string; source: Source } | null;
  cobenefits: Array<{ tag: Cobenefit; source: Source }>;
  /** What the model returned that did not survive the check, in words a person can read. */
  dropped: string[];
}

// ── checking a reading ───────────────────────────────────────────────────────

/** Text as compared: case, accents of quoting, markdown marks and spacing do not count. */
export const squash = (s: string) => s.toLowerCase()
  // A Word file read as markdown escapes its punctuation ("1\\.200", "\\(212 m²\\)")
  // and the model copies a passage with or without the escapes: they are not text.
  .replace(/\\/g, '')
  .replace(/[“”"'‘’*_`|]/g, ' ')
  .replace(/[‐-―]/g, '-')
  .replace(/\s+/g, ' ')
  .trim();

const MIN_QUOTE = 6;

/** Is this passage really in this text? */
export function quoteIn(quote: string, text: string): boolean {
  const q = squash(quote.replace(/^(\.{3}|…)|(\.{3}|…)$/g, ''));
  return q.length >= MIN_QUOTE && squash(text).includes(q);
}

/**
 * The amounts written in a passage. Reads "R$ 1.200.000,00", "1.200.000",
 * "179776", "179776.5" and "1,2 milhão" — the forms a Brazilian application
 * and a spreadsheet's cells take.
 */
export function amountsIn(passage: string): number[] {
  const out: number[] = [];
  const re = /(\d{1,3}(?:\.\d{3})+(?:,\d+)?|\d+(?:[.,]\d+)?)(\s*(?:milh[õo]es|milh[ãa]o|mi\b|mil\b))?/gi;
  // A Word file read as markdown escapes its dots: “R$ 1\\.200\\.000,00”.
  for (const m of Array.from(passage.replace(/\\/g, '').matchAll(re))) {
    let n: number;
    const raw = m[1];
    if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(raw)) n = Number(raw.replace(/\./g, '').replace(',', '.'));
    else n = Number(raw.replace(',', '.'));
    if (!Number.isFinite(n)) continue;
    const unit = (m[2] ?? '').trim().toLowerCase();
    if (unit.startsWith('milh') || unit === 'mi') n *= 1_000_000;
    else if (unit === 'mil') n *= 1_000;
    out.push(n);
  }
  return out;
}

/** An amount stands only when its own passage states it (to the real). */
export const amountInQuote = (amount: number, quote: string) => amountsIn(quote).some(n => Math.abs(n - amount) < 1);

/**
 * A model's reading of one project, checked against the files it read.
 * Whatever cannot be found where the model says it is, is dropped and named.
 */
export function verifyReading(raw: RawReading, files: CallFileText[]): CallProject | null {
  const dropped: string[] = [];
  const src = (v: { file: number; quote: string }, what: string): Source | null => {
    // WHICH file a passage is in is found, not believed: with two files in
    // front of it the model names the wrong one about one time in ten (measured
    // 14 Dec 2026), and the passage is the evidence either way.
    const named = files[v.file];
    const f = named && quoteIn(v.quote, named.text) ? named : files.find(x => quoteIn(v.quote, x.text));
    if (!f) { dropped.push(`${what}: o trecho não está em nenhum arquivo — “${v.quote.slice(0, 90)}”`); return null; }
    return { fileId: f.id, filename: f.filename, quote: v.quote.trim() };
  };

  const orgSrc = src(raw.organisation, 'organização');
  // A project whose organisation cannot be found in the files is not a project of these files.
  if (!orgSrc || !raw.organisation.name.trim()) return null;

  const one = (v: { value: string; file: number; quote: string } | undefined, what: string) => {
    if (!v || !v.value?.trim()) return null;
    const s = src(v, what);
    return s ? { value: v.value.trim(), source: s } : null;
  };

  const totals: CallProject['totals'] = [];
  for (const t of raw.totals ?? []) {
    const s = src(t, `total ${t.amount}`);
    if (!s) continue;
    if (!amountInQuote(t.amount, t.quote)) { dropped.push(`total ${t.amount}: o valor não está escrito no trecho — “${t.quote.slice(0, 90)}”`); continue; }
    if (!totals.some(x => x.amount === t.amount && x.source.fileId === s.fileId)) totals.push({ amount: t.amount, source: s });
  }

  const items: CallItem[] = [];
  for (const it of raw.items ?? []) {
    if (!it.name?.trim()) continue;
    const s = src(it, `item “${it.name}”`);
    if (!s) continue;
    let amount: number | null = typeof it.amount === 'number' && it.amount > 0 ? it.amount : null;
    if (amount != null && !amountInQuote(amount, it.quote)) { dropped.push(`item “${it.name}”: o valor ${amount} não está escrito no trecho`); amount = null; }
    const technique = (it.technique || it.name).trim();
    const solutionId = matchSolutionName(technique).solutionId ?? matchSolutionName(it.name).solutionId;
    items.push({ name: it.name.trim(), technique, kind: it.kind, group: it.level === 'grupo', amount, size: it.size?.trim() || null, solutionId, source: s });
  }

  const cobenefits: CallProject['cobenefits'] = [];
  for (const c of raw.cobenefits ?? []) {
    if (cobenefits.some(x => x.tag === c.tag)) continue;
    const s = src(c, `cobenefício ${c.tag}`);
    if (s) cobenefits.push({ tag: c.tag, source: s });
  }

  return {
    key: nameKey(`${raw.organisation.name} ${raw.title}`),
    organisation: { name: raw.organisation.name.trim(), source: orgSrc },
    legalId: one(raw.legalId, 'CNPJ'),
    title: raw.title.trim(),
    summary: raw.summary.trim(),
    place: one(raw.place, 'endereço'),
    totals, items,
    land: one(raw.land, 'terreno'),
    cobenefits, dropped,
  };
}

// ── lining a project up with the platform ────────────────────────────────────

/** What the platform holds for one organisation — the fields of `PortfolioOrg` this needs. */
export interface PlatformProposal {
  memberId: string;
  orgName: string;
  bairro?: string | null;
  place?: string | null;
  solutionId: string | null;
  solutionLabel: string | null;
  budget: { low: number; high: number } | null;
  size?: string | null;
}

export type Relation =
  /** A part of the call's project is the solution the organisation worked out on the platform. */
  | 'overlap'
  /** The organisation is known, has a proposal, and the call's project has none of it. */
  | 'different'
  /** The organisation is known but has no proposal on the platform yet. */
  | 'file-only'
  /** No organisation of the network could be matched. Never guessed. */
  | 'unknown-org';

export interface Contradiction { what: string; values: Array<{ amount: number; source: Source }> }

export interface Lined {
  project: CallProject;
  memberId: string | null;
  platform: PlatformProposal | null;
  relation: Relation;
  /** The part that is the platform's solution, when there is one. */
  overlap: CallItem | null;
  /** The overlap's price against the platform's published range. Null when either is missing. */
  price: 'inside' | 'outside' | null;
  /** Asked for nature-based parts / for everything that has a price. */
  natureBased: number;
  /** Nature-based parts the files describe without a price of their own: named, never estimated. */
  natureBasedUnpriced: string[];
  priced: number;
  contradictions: Contradiction[];
}

/** Where a project states its own total more than once, differently. */
export function contradictionsOf(p: CallProject): Contradiction[] {
  const out: Contradiction[] = [];
  const distinct = p.totals.filter((t, i, a) => a.findIndex(x => x.amount === t.amount) === i);
  if (distinct.length > 1) out.push({ what: 'total', values: distinct });
  // The same part priced differently in two places.
  const byName = new Map<string, CallItem[]>();
  for (const it of p.items) if (it.amount != null && !it.group) byName.set(nameKey(it.name), [...(byName.get(nameKey(it.name)) ?? []), it]);
  for (const group of Array.from(byName.values())) {
    const d = group.filter((t, i, a) => a.findIndex(x => x.amount === t.amount) === i);
    if (d.length > 1) out.push({ what: group[0].name, values: d.map(x => ({ amount: x.amount!, source: x.source })) });
  }
  return out;
}

export function lineUp(project: CallProject, platform: PlatformProposal[]): Lined {
  const memberId = matchOrgName(project.organisation.name, platform.map(p => ({ id: p.memberId, orgName: p.orgName })));
  const own = memberId ? platform.find(p => p.memberId === memberId) ?? null : null;
  const same = own?.solutionId ? project.items.filter(i => i.solutionId === own.solutionId) : [];
  // The part itself before a group that carries its name; a priced one before an unpriced one.
  const overlap = same.find(i => !i.group && i.amount != null) ?? same.find(i => !i.group) ?? same[0] ?? null;
  const relation: Relation = !own ? 'unknown-org' : !own.solutionId ? 'file-only' : overlap ? 'overlap' : 'different';
  const price = overlap?.amount != null && own?.budget
    ? (overlap.amount >= own.budget.low && overlap.amount <= own.budget.high ? 'inside' : 'outside')
    : null;
  // An application prices a project twice — in its own sheet and in the
  // budget workbook, cut differently — so parts are summed from ONE file: the
  // one that holds the overlap, else the one with the most priced parts.
  const lines = project.items.filter(it => it.amount != null && !it.group);
  const perFile = new Map<string, number>();
  for (const it of lines) perFile.set(it.source.fileId, (perFile.get(it.source.fileId) ?? 0) + 1);
  const sumFile = overlap?.amount != null ? overlap.source.fileId : Array.from(perFile.entries()).sort((a, b) => b[1] - a[1])[0]?.[0];
  const once = lines.filter(it => it.source.fileId === sumFile).filter((it, i, a) => a.findIndex(x => nameKey(x.name) === nameKey(it.name)) === i);
  return {
    project, memberId, platform: own, relation, overlap, price,
    natureBased: once.filter(i => isNatureBased(i.kind)).reduce((s, i) => s + i.amount!, 0),
    natureBasedUnpriced: project.items.filter(it => it.amount == null && !it.group && isNatureBased(it.kind) && (!sumFile || it.source.fileId === sumFile))
      .map(it => it.name).filter((n, i, a) => a.findIndex(x => nameKey(x) === nameKey(n)) === i),
    priced: once.reduce((s, i) => s + i.amount!, 0),
    contradictions: contradictionsOf(project),
  };
}

// ── the review a coordinator answers ─────────────────────────────────────────

/** What the model adds on top of a lined-up project: words, never facts. */
export const WordsSchema = z.object({
  /** Two sentences a coordinator reads to recognise the organisation's situation. */
  summary: z.string(),
  /** Only when the relation is 'different': the question, naming both things. */
  question: z.string().optional(),
  /** What only the organisation can answer, each resting on something the file or the platform says. */
  ask: z.array(z.object({ point: z.string(), ...sourced })),
});
export type Words = z.infer<typeof WordsSchema>;

export interface ReviewScreen {
  key: string;
  kind: 'same' | 'choose' | 'who' ;
  title: string;
  summary: string;
  question: string;
  options: Array<{ id: string; label: string; then: string; suggested?: boolean }>;
  ask: Array<{ point: string; source: Source | null }>;
  lined: Lined;
}

const brl = (n: number) => `R$ ${Math.round(n).toLocaleString('pt-BR')}`;

/** Every number a summary may contain: only ones the checked reading or the platform holds. */
export function knownNumbers(l: Lined): number[] {
  const p = l.project;
  return [
    ...p.totals.map(t => t.amount), ...p.items.map(i => i.amount ?? NaN),
    ...p.items.flatMap(i => amountsIn(i.size ?? '')), ...p.items.flatMap(i => amountsIn(i.name)),
    ...(l.platform?.budget ? [l.platform.budget.low, l.platform.budget.high] : []),
    ...amountsIn(l.platform?.size ?? ''), l.natureBased, l.priced,
  ].filter(Number.isFinite);
}

/** A sentence that states an amount nobody read is not shown. Small counts ("5 escolas") pass. */
export function inventsNumber(text: string, l: Lined): boolean {
  const known = knownNumbers(l);
  return amountsIn(text).some(n => n >= 1000 && !known.some(k => Math.abs(k - n) / Math.max(k, 1) < 0.06));
}

/** The summary when the model's is missing or fails the check: plain, from the facts alone. */
export function plainSummary(l: Lined): string {
  const p = l.project; const org = l.platform?.orgName ?? p.organisation.name;
  const total = p.totals.length ? ` (${Array.from(new Set(p.totals.map(t => brl(t.amount)))).join(' ou ')})` : '';
  if (l.relation === 'overlap') return `${org} planejou ${l.platform!.solutionLabel?.toLowerCase()} na plataforma. O edital inclui “${l.overlap!.name}” dentro de “${p.title}”${total}.`;
  if (l.relation === 'different') return `${org} planejou ${l.platform!.solutionLabel?.toLowerCase()} na plataforma. No edital, o projeto é “${p.title}”${total}, sem essa solução.`;
  if (l.relation === 'file-only') return `${org} ainda não tem proposta na plataforma. No edital, o projeto é “${p.title}”${total}.`;
  return `O edital traz “${p.title}”${total}, de ${p.organisation.name}, que não corresponde a nenhuma organização da rede.`;
}

/**
 * One screen per project: what a coordinator reads and the one thing to answer.
 * `words` is the model's wording; it is replaced by the plain one when absent,
 * or when it states an amount that is not in the checked reading.
 */
export function reviewScreen(l: Lined, files: CallFileText[], words?: Words | null, callLabel = 'edital'): ReviewScreen {
  const p = l.project;
  const ok = words && words.summary.trim() && !inventsNumber(words.summary, l);
  const summary = ok ? words!.summary.trim() : plainSummary(l);
  const ask: ReviewScreen['ask'] = [];
  for (const a of words?.ask ?? []) {
    if (!a.point?.trim() || inventsNumber(a.point, l)) continue;
    const f = files[a.file];
    // A point that rests on the file must quote it; one that rests on the platform (file < 0) carries no source.
    if (a.file >= 0) { if (!f || !quoteIn(a.quote, f.text)) continue; ask.push({ point: a.point.trim(), source: { fileId: f.id, filename: f.filename, quote: a.quote.trim() } }); }
    else ask.push({ point: a.point.trim(), source: null });
  }
  const base = { key: p.key, title: l.platform?.orgName ?? p.organisation.name, summary, ask: ask.slice(0, 4), lined: l };
  const rest = p.items.filter(i => i !== l.overlap).map(i => i.name);
  const restLine = rest.length ? ` O que o projeto do ${callLabel} acrescenta (${rest.slice(0, 4).join(', ')}${rest.length > 4 ? '…' : ''}) fica marcado como novo.` : '';

  if (l.relation === 'overlap') return {
    ...base, kind: 'same',
    question: `“${l.overlap!.name}”, no projeto do ${callLabel}, é o que ${base.title} planejou na plataforma (${l.platform!.solutionLabel?.toLowerCase()})?`,
    options: [
      { id: 'same', label: `Sim, é o mesmo: ${l.overlap!.name}`, then: `Fica como um projeto só, com os dois valores lado a lado, contado uma vez.${restLine}`, suggested: true },
      { id: 'off', label: 'Não, ou tem algo errado', then: 'Diga o quê em poucas palavras. Nada é salvo para esta organização por enquanto.' },
    ],
  };
  if (l.relation === 'unknown-org') return {
    ...base, kind: 'who',
    question: `${p.organisation.name} é uma organização da rede?`,
    options: [
      { id: 'member', label: 'Sim, é uma organização da rede', then: 'Escolha qual. O projeto passa a aparecer nela.' },
      { id: 'outside', label: 'Não, é outra organização', then: 'Fica como projeto da rede sem organização na plataforma.' },
      { id: 'unsure', label: 'Não sei', then: 'Fica sem correspondência, visível, até alguém saber.' },
    ],
  };
  const platformThing = l.platform?.solutionLabel ?? null;
  return {
    ...base, kind: 'choose',
    question: (l.relation === 'different' && words?.question?.trim() && !inventsNumber(words.question, l)) ? words.question.trim()
      : platformThing ? `O que entra no portfólio de ${base.title}?` : `O projeto do ${callLabel} entra no portfólio de ${base.title}?`,
    options: platformThing ? [
      { id: 'both', label: 'Os dois, como dois projetos', then: 'Cada um guarda a sua marca. Só o que é solução baseada na natureza conta como tal.', suggested: true },
      { id: 'platform', label: `Só ${platformThing.toLowerCase()} (já na plataforma)`, then: `O projeto do ${callLabel} fica guardado, fora do portfólio.` },
      { id: 'file', label: `Só “${p.title}” (novo · ${callLabel})`, then: 'A proposta da plataforma continua lá, fora do portfólio.' },
      { id: 'ask', label: 'Perguntar à organização antes', then: 'Fica em aberto até a resposta.' },
    ] : [
      { id: 'file', label: 'Sim', then: `Aparece na organização, marcado como novo · ${callLabel}.`, suggested: true },
      { id: 'ask', label: 'Perguntar à organização antes', then: 'Fica em aberto até a resposta.' },
    ],
  };
}

// ── a whole reading, as stored ───────────────────────────────────────────────

export interface CallReading {
  call: { name: string; funder: string; proponent: string };
  files: Array<{ id: string; filename: string }>;
  projects: CallProject[];
  /** Projects the first pass named that could not be read or did not survive the check. */
  missed: string[];
  model: string;
  at: string;
  ms: number;
}

// ── after the review: what the answers add up to ─────────────────────────────
// Pure: the stored reading, the platform as it stands and the answers given.
// Nothing here is written anywhere — the outcome is rebuilt on every read, so
// removing a call removes all of it and a changed answer changes it at once.

export interface AnswerLike { choice: string; note?: string; memberId?: string | null; ask?: number[] }
export type Answers = Record<string, AnswerLike | undefined>;

/** A name a coordinator said belongs to an organisation of the network: remembered for every later call. */
export type Aliases = Record<string, string>;
export const aliasKey = (name: string) => nameKey(name);

/** The names answered in "who is this", from every call of the network. */
export function aliasesFrom(calls: Array<{ projects: CallProject[]; answers: Answers }>): Aliases {
  const out: Aliases = {};
  for (const c of calls) for (const p of c.projects) {
    const a = c.answers[`who:${p.key}`];
    if (a?.choice === 'member' && a.memberId) out[aliasKey(p.organisation.name)] = a.memberId;
  }
  return out;
}

/** Line a project up, after what people said about who it belongs to. A name is never guessed; it is matched or it was answered. */
export function lineUpKnown(project: CallProject, platform: PlatformProposal[], answers: Answers = {}, aliases: Aliases = {}): Lined {
  const said = answers[`who:${project.key}`];
  const to = (said?.choice === 'member' && said.memberId) || (!said && aliases[aliasKey(project.organisation.name)]) || null;
  const own = to ? platform.find(p => p.memberId === to) : null;
  return own ? lineUp({ ...project, organisation: { ...project.organisation, name: own.orgName } }, platform) : lineUp(project, platform);
}

export type RowState =
  /** Confirmed by a coordinator (or untouched by the call): counted. */
  | 'in'
  /** Kept on record, outside the portfolio by a coordinator's choice. */
  | 'out'
  /** Not answered yet, or parked for the organisation: shown, not counted. */
  | 'open'
  /** A coordinator said the reading is wrong: shown with the note, not counted. */
  | 'off';

export interface OutcomeRow {
  title: string;
  origin: 'platform' | 'call' | 'both';
  state: RowState;
  note: string | null;
  /** The platform's estimate, when the row has a platform side. */
  platform: { label: string | null; low: number; high: number } | null;
  /** What the call's project asks for: one value, or the range its own files give. */
  asked: { low: number; high: number } | null;
  /** Of what is asked, the nature-based parts. */
  natureBased: number | null;
  /** Nature-based parts with no price in the files. */
  natureBasedUnpriced: string[];
  /** The part that is the platform's solution, with its own price. */
  shared: { name: string; amount: number | null; price: 'inside' | 'outside' | null } | null;
  projectKey: string | null;
}
export interface OutcomeOrg {
  memberId: string | null;
  orgName: string;
  /** False for an organisation the call names that is not of the network (or not yet known to be). */
  inNetwork: boolean;
  rows: OutcomeRow[];
  ask: Array<{ point: string; source: Source | null }>;
}
export interface Outcome {
  orgs: OutcomeOrg[];
  /** Counted rows only. The two origins are never added to each other: a shared part is inside both. */
  totals: { platform: { low: number; high: number; n: number }; asked: { low: number; high: number; n: number }; natureBased: number };
  open: number;
  off: number;
  asks: number;
}

/** What a project asks for, by the answer given about the application's own contradictions. */
export function askedOf(l: Lined, fileChoice: string | undefined): { low: number; high: number } | null {
  const totals = l.project.totals.map(t => t.amount);
  if (!totals.length) return l.priced > 0 ? { low: l.priced, high: l.priced } : null;
  const low = Math.min(...totals), high = Math.max(...totals);
  return fileChoice === 'high' ? { low: high, high } : fileChoice === 'low' ? { low, high: low } : { low, high };
}

export function outcomeOf(
  projects: CallProject[], platform: PlatformProposal[], answers: Answers,
  opts: { files?: CallFileText[]; words?: Record<string, Words>; callLabel?: string; aliases?: Aliases } = {},
): Outcome {
  const fileChoice = answers.__file__?.choice;
  const byOrg = new Map<string, OutcomeOrg>();
  const org = (memberId: string | null, orgName: string, inNetwork: boolean) => {
    const k = memberId ?? `x:${aliasKey(orgName)}`;
    if (!byOrg.has(k)) byOrg.set(k, { memberId, orgName, inNetwork, rows: [], ask: [] });
    return byOrg.get(k)!;
  };
  const platformRow = (p: PlatformProposal, state: RowState): OutcomeRow => ({
    title: p.solutionLabel ?? '', origin: 'platform', state, note: null,
    platform: p.budget ? { label: p.solutionLabel, ...p.budget } : { label: p.solutionLabel, low: 0, high: 0 },
    asked: null, natureBased: null, natureBasedUnpriced: [], shared: null, projectKey: null,
  });
  const touched = new Set<string>();

  for (const p of projects) {
    const l = lineUpKnown(p, platform, answers, opts.aliases);
    const a = answers[p.key];
    const who = answers[`who:${p.key}`];
    const o = org(l.memberId, l.platform?.orgName ?? p.organisation.name, !!l.memberId);
    const callRow = (state: RowState, origin: 'call' | 'both'): OutcomeRow => ({
      title: p.title, origin, state, note: a?.choice === 'off' ? (a.note ?? null) : null,
      platform: origin === 'both' && l.platform ? { label: l.platform.solutionLabel, low: l.platform.budget?.low ?? 0, high: l.platform.budget?.high ?? 0 } : null,
      asked: askedOf(l, fileChoice), natureBased: l.priced > 0 ? l.natureBased : null, natureBasedUnpriced: l.natureBasedUnpriced,
      shared: l.overlap ? { name: l.overlap.name, amount: l.overlap.amount, price: l.price } : null,
      projectKey: p.key,
    });
    if (l.memberId) touched.add(l.memberId);

    if (l.relation === 'unknown-org') {
      // Said to be outside the network: a project of the call, on record. Unsure or unanswered: open.
      o.rows.push(callRow(who?.choice === 'outside' ? 'in' : 'open', 'call'));
    } else if (l.relation === 'overlap') {
      o.rows.push(callRow(a?.choice === 'same' ? 'in' : a?.choice === 'off' ? 'off' : 'open', 'both'));
    } else if (l.relation === 'different') {
      const c = a?.choice;
      o.rows.push(platformRow(l.platform!, c === 'file' ? 'out' : c === 'both' || c === 'platform' ? 'in' : 'open'));
      o.rows.push(callRow(c === 'platform' ? 'out' : c === 'both' || c === 'file' ? 'in' : 'open', 'call'));
    } else {
      o.rows.push(callRow(a?.choice === 'file' ? 'in' : 'open', 'call'));
    }

    // What was kept to ask the organisation: only from screens somebody answered.
    const kept = [answers[p.key], who].filter(Boolean) as AnswerLike[];
    if (kept.length && opts.files) {
      const screen = reviewScreen(l, opts.files, opts.words?.[p.key], opts.callLabel);
      const idx = new Set(kept.flatMap(k => k.ask ?? []));
      screen.ask.forEach((q, i) => { if (idx.has(i) && !o.ask.some(x => x.point === q.point)) o.ask.push(q); });
      if (a?.choice === 'ask') o.ask.unshift({ point: screen.question, source: null });
    }
  }
  // Organisations the call does not mention keep what they have.
  for (const p of platform) if (!touched.has(p.memberId) && p.solutionId) org(p.memberId, p.orgName, true).rows.push(platformRow(p, 'in'));

  const rows = Array.from(byOrg.values()).flatMap(o => o.rows);
  const counted = rows.filter(r => r.state === 'in');
  const withPlatform = counted.filter(r => r.platform && r.platform.high > 0), withAsked = counted.filter(r => r.asked);
  return {
    orgs: Array.from(byOrg.values()).sort((x, y) => Number(y.rows.some(r => r.origin !== 'platform')) - Number(x.rows.some(r => r.origin !== 'platform')) || x.orgName.localeCompare(y.orgName)),
    totals: {
      platform: { low: withPlatform.reduce((s, r) => s + r.platform!.low, 0), high: withPlatform.reduce((s, r) => s + r.platform!.high, 0), n: withPlatform.length },
      asked: { low: withAsked.reduce((s, r) => s + r.asked!.low, 0), high: withAsked.reduce((s, r) => s + r.asked!.high, 0), n: withAsked.length },
      natureBased: withAsked.reduce((s, r) => s + (r.natureBased ?? 0), 0),
    },
    open: rows.filter(r => r.state === 'open').length,
    off: rows.filter(r => r.state === 'off').length,
    asks: Array.from(byOrg.values()).reduce((s, o) => s + o.ask.length, 0),
  };
}
