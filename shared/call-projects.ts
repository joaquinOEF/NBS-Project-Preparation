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
import { getSolution } from './nbs-catalog';
import { matchOrgName, matchSolutionName, nameKey, suggestOrgName } from './network-solutions';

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
  /** How many projects the application says the programme will have, when it says so. */
  promised: z.object({ count: z.number(), ...sourced }).optional(),
  /** What the application says EVERY project has to show or prove before it is supported. */
  requirements: z.array(z.object({ text: z.string(), ...sourced })).optional(),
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

/** What a person asks of a project first, beyond its money: how long, for whom, what comes out of it, in which order. */
export const DETAIL_KINDS = ['prazo', 'pessoas', 'entrega', 'etapa'] as const;
export type DetailKind = typeof DETAIL_KINDS[number];
/** Pass 2b: the same project, read for its details. Separate, so that a failure here never costs the project. */
export const DetailsSchema = z.object({
  details: z.array(z.object({
    kind: z.enum(DETAIL_KINDS),
    text: z.string(),
    /** Months for 'prazo'; how many for 'pessoas'. */
    number: z.number().optional(),
    ...sourced,
  })),
});
export type RawDetails = z.infer<typeof DetailsSchema>;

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
  /** Changed or added by a coordinator: the value the files gave, or null for a part they do not have. */
  byCoordination?: { was: number | null; added?: boolean };
}

/** One thing the files say about a project, as short text beside its passage. */
export interface CallDetail { kind: DetailKind; text: string; number: number | null; source: Source }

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
  /** Absent on a reading made before 28 Dec 2026, or when that pass failed: not the same as "the files say nothing". */
  details?: CallDetail[];
  /** What the model returned that did not survive the check, in words a person can read. */
  dropped: string[];
  /** A project the reading missed, written by a coordinator: the organisation it is of. */
  addedFor?: string;
  /** Who a model thinks this is, when the string rules found nobody, and the reason a person reads before confirming. Never a match. */
  guess?: { memberId: string; reasonPt: string; reasonEn: string };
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
 * "143250", "143250.5" and "1,2 milhão" — the forms a Brazilian application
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

/** The file a passage is in — found, not believed. */
export function sourceIn(files: CallFileText[], v: { file: number; quote: string }): Source | null {
  const named = files[v.file];
  const f = named && quoteIn(v.quote, named.text) ? named : files.find(x => quoteIn(v.quote, x.text));
  return f ? { fileId: f.id, filename: f.filename, quote: v.quote.trim() } : null;
}

/** Every number a text states has to be in its passage. */
const numbersHold = (text: string, quote: string) => {
  const there = amountsIn(quote);
  return amountsIn(text).every(n => there.some(m => Math.abs(m - n) < 0.01));
};

/** The details whose passage is in a file and holds every number they state. The rest is left out. */
export function verifyDetails(raw: RawDetails, files: CallFileText[]): CallDetail[] {
  const out: CallDetail[] = [];
  for (const d of raw.details ?? []) {
    const text = d.text?.trim(); const source = text ? sourceIn(files, d) : null;
    if (!text || !source || !numbersHold(text, d.quote)) continue;
    const number = d.number != null && amountInQuote(d.number, d.quote) ? d.number : null;
    if (d.kind === 'prazo' && number == null) continue;
    if (!out.some(x => x.kind === d.kind && squash(x.text) === squash(text))) out.push({ kind: d.kind, text, number, source });
  }
  return out;
}

/** What the application says of all its projects, checked the same way. */
export function verifyProgramme(found: Found, files: CallFileText[]): Pick<CallReading, 'promised' | 'requirements'> {
  const p = found.promised, at = p && Number.isInteger(p.count) && p.count > 0 && amountInQuote(p.count, p.quote) ? sourceIn(files, p) : null;
  const requirements = (found.requirements ?? []).flatMap(r => { const source = r.text?.trim() ? sourceIn(files, r) : null; return source && numbersHold(r.text, r.quote) ? [{ text: r.text.trim(), source }] : []; });
  return { ...(at ? { promised: { count: p!.count, source: at } } : {}), ...(requirements.length ? { requirements } : {}) };
}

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
    const s = sourceIn(files, v);
    if (!s) dropped.push(`${what}: o trecho não está em nenhum arquivo — “${v.quote.slice(0, 90)}”`);
    return s;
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
  /** Only when no organisation matched: the one it probably is, for a person to confirm. Never lined up by itself. */
  likely: { memberId: string; orgName: string; solutionId: string | null; solutionLabel: string | null; sameArea: string | null; reason: { pt: string; en: string } | null } | null;
  /** The part that is the platform's solution, when there is one. */
  overlap: CallItem | null;
  /** The overlap's price against the platform's published range. Null when either is missing. */
  price: 'inside' | 'outside' | null;
  /** Asked for nature-based parts / for everything that has a price. */
  natureBased: number;
  /** Nature-based parts the files describe without a price of their own: named, never estimated. */
  natureBasedUnpriced: string[];
  /** Money for nature-based works the files do not name. Not in `natureBased`: it may pay for the very parts listed. */
  natureUnnamed: number;
  /** The nature-based parts, each once; and the names of the others, dearest first. */
  nature: CallItem[];
  others: string[];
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

/**
 * "Pequenas intervenções de implantação das SbN piloto": money for nature-based
 * works nobody named. It is shown, but it is not a nature-based PART — it may
 * pay for the very parts listed beside it.
 */
export const isGenericLine = (i: CallItem) =>
  !i.solutionId && !i.byCoordination?.added && /(interven|implanta)/i.test(i.name) && /(\bsbn\b|baseadas? na natureza)/i.test(i.name);

/** "Equipes de implantação e manutenção de SbN": wages, not works. */
const PAYS_PEOPLE = /\b(equipes?|agentes?|bolsas?|renda|pessoal|sal[áa]rios?|manuten[çc][ãa]o)\b/i;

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
  const once = lines.filter(it => it.source.fileId === sumFile || it.byCoordination?.added).filter((it, i, a) => a.findIndex(x => nameKey(x.name) === nameKey(it.name)) === i);
  const here = project.items.filter(it => !it.group && (!sumFile || it.source.fileId === sumFile || it.byCoordination?.added));
  const natural = here.filter(it => isNatureBased(it.kind) && !isGenericLine(it));
  // Each part once; a priced mention before an unpriced one.
  const nature = natural.filter((it, i, a) => i === a.findIndex(x => nameKey(x.name) === nameKey(it.name) && (it.amount == null || x.amount != null)))
    .filter(it => it.amount != null || !natural.some(x => x !== it && x.amount != null && nameKey(x.name) === nameKey(it.name)));
  const sounds = own ? null : platform.find(p => p.memberId === suggestOrgName(project.organisation.name, platform.map(x => ({ id: x.memberId, orgName: x.orgName })))) ?? null;
  const near = sounds ?? (own ? null : platform.find(p => p.memberId === project.guess?.memberId) ?? null);
  const where = squash(`${project.place?.value ?? ''} ${project.place?.source.quote ?? ''} ${project.summary}`);
  return {
    project, memberId, platform: own, relation, overlap, price,
    likely: near ? { memberId: near.memberId, orgName: near.orgName, solutionId: near.solutionId, solutionLabel: near.solutionLabel, sameArea: near.bairro && where.includes(squash(near.bairro)) ? near.bairro : null, reason: sounds || !project.guess ? null : { pt: project.guess.reasonPt, en: project.guess.reasonEn } } : null,
    natureBased: nature.reduce((s, i) => s + (i.amount ?? 0), 0),
    natureUnnamed: project.items.filter(i => !i.group && i.amount != null && isGenericLine(i) && !PAYS_PEOPLE.test(i.name)).filter((it, i, a) => a.findIndex(x => nameKey(x.name) === nameKey(it.name)) === i).reduce((s, i) => s + (i.amount ?? 0), 0),
    natureBasedUnpriced: nature.filter(i => i.amount == null).map(i => i.name),
    nature,
    others: here.filter(i => !isNatureBased(i.kind)).sort((a, b) => (b.amount ?? 0) - (a.amount ?? 0)).map(i => i.name).filter((n, i, a) => a.findIndex(x => nameKey(x) === nameKey(n)) === i),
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
  /** `memberId`: choosing it answers "who is this" with that organisation. */
  options: Array<{ id: string; label: string; then: string; suggested?: boolean; memberId?: string }>;
  /** `n`: its place in what the model wrote. An answer keeps these, so a point that is no longer shown does not shift the others. */
  ask: Array<{ point: string; source: Source | null; n: number }>;
  lined: Lined;
}

export type Lang = 'pt' | 'en';
/** An amount as the reader's language writes it: R$ 200.000 in Portuguese, R$ 200,000 in English. */
export const brl = (n: number, lang: Lang) => `R$ ${Math.round(n).toLocaleString(lang === 'en' ? 'en-US' : 'pt-BR')}`;
/** The platform's solution in the language of the screen. What the files or a model wrote stays as written. */
export const solutionName = (p: { solutionId: string | null; solutionLabel: string | null } | null | undefined, lang: Lang): string | null =>
  !p?.solutionLabel ? null : lang === 'en' ? (p.solutionId && getSolution(p.solutionId)?.en.label) || p.solutionLabel : p.solutionLabel;
/** "Is this one of ours under another name?" is what the "who is this" screen asks. As a point to ask the organisation it is the same question twice. */
const ASKS_WHO = /com outro nome|\bcadastr\w*[^.?]{0,40}\b(rede|plataforma)\b|entre as organiza[çc][õo]es da rede|\b(é|seria) (a mesma|o mesmo) (organiza|associa|coletivo|cooperativa|grupo)/i;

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
export function plainSummary(l: Lined, lang: Lang = 'pt'): string {
  const p = l.project; const org = l.platform?.orgName ?? p.organisation.name;
  const total = p.totals.length ? ` (${Array.from(new Set(p.totals.map(t => brl(t.amount, lang)))).join(lang === 'en' ? ' or ' : ' ou ')})` : '';
  if (lang === 'en') {
    const planned = solutionName(l.platform, 'en')?.toLowerCase();
    if (l.relation === 'overlap') return `${org} planned ${planned} on the platform. The application includes “${l.overlap!.name}” inside “${p.title}”${total}.`;
    if (l.relation === 'different') return `${org} planned ${planned} on the platform. In the application, the project is “${p.title}”${total}, without that solution.`;
    if (l.relation === 'file-only') return `${org} has no proposal on the platform yet. In the application, the project is “${p.title}”${total}.`;
    return `The application has “${p.title}”${total}, from ${p.organisation.name}, which matches no organisation of the network.`;
  }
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
export function reviewScreen(l: Lined, files: CallFileText[], words?: Words | null, callLabel = 'edital', lang: Lang = 'pt'): ReviewScreen {
  const say = (pt: string, en: string) => (lang === 'en' ? en : pt);
  const p = l.project;
  const ok = words && words.summary.trim() && !inventsNumber(words.summary, l);
  const summary = ok ? words!.summary.trim() : plainSummary(l, lang);
  const ask: ReviewScreen['ask'] = [];
  for (const [n, a] of Array.from((words?.ask ?? []).entries())) {
    if (!a.point?.trim() || inventsNumber(a.point, l) || ASKS_WHO.test(a.point)) continue;
    const f = files[a.file];
    // A point that rests on the file must quote it; one that rests on the platform (file < 0) carries no source.
    if (a.file >= 0) { if (!f || !quoteIn(a.quote, f.text)) continue; ask.push({ point: a.point.trim(), source: { fileId: f.id, filename: f.filename, quote: a.quote.trim() }, n }); }
    else ask.push({ point: a.point.trim(), source: null, n });
  }
  const base = { key: p.key, title: l.platform?.orgName ?? p.organisation.name, summary, ask: ask.slice(0, 4), lined: l };
  const rest = p.items.filter(i => i !== l.overlap).map(i => i.name);
  const some = `${rest.slice(0, 4).join(', ')}${rest.length > 4 ? '…' : ''}`;
  const restLine = rest.length ? say(` O que o projeto do ${callLabel} acrescenta (${some}) fica marcado como novo.`, ` What the ${callLabel} project adds (${some}) is marked as new.`) : '';
  const planned = solutionName(l.platform, lang);
  const OFF = { id: 'off', label: say('Tem algo errado', 'Something is wrong'), then: say('Corrija aqui mesmo, ou diga o quê. Sem correção, o projeto fica fora dos relatórios.', 'Correct it here, or say what. Until it is corrected, the project stays out of the reports.') };
  const ASK = { id: 'ask', label: say('Perguntar à organização antes', 'Ask the organisation first'), then: say('Fica em aberto até a resposta.', 'It stays open until they answer.') };

  if (l.relation === 'overlap') return {
    ...base, kind: 'same',
    question: say(`“${l.overlap!.name}”, no projeto do ${callLabel}, é o que ${base.title} planejou na plataforma (${planned?.toLowerCase()})?`,
      `Is “${l.overlap!.name}”, in the ${callLabel} project, what ${base.title} planned on the platform (${planned?.toLowerCase()})?`),
    options: [
      { id: 'same', label: say(`Sim, é o mesmo: ${l.overlap!.name}`, `Yes, it is the same: ${l.overlap!.name}`), then: say('Fica como um projeto só, com os dois valores lado a lado, contado uma vez.', 'It becomes one project, with both amounts side by side, counted once.') + restLine, suggested: true },
      { ...OFF, label: say('Não, ou tem algo errado', 'No, or something is wrong') },
    ],
  };
  // Who this is comes first and alone: what to ask the organisation is on the project's own screen, once somebody said whose it is.
  if (l.relation === 'unknown-org') {
    const outside = say('Fica como projeto da rede sem organização na plataforma.', 'It stays as a project of the network with no organisation on the platform.');
    const unsure = { id: 'unsure', label: say('Não sei', 'I do not know'), then: say('Fica sem correspondência, visível, até alguém saber.', 'It stays unmatched, and visible, until someone knows.') };
    if (l.likely) return {
      ...base, kind: 'who', ask: [],
      // The reason is what the person weighs: the platform suggests, it does not claim.
      summary: l.likely.reason
        ? say(`O ${callLabel} escreve “${p.organisation.name}”. Pode ser ${l.likely.orgName}. ${l.likely.reason.pt}`, `The ${callLabel} files say “${p.organisation.name}”. It may be ${l.likely.orgName}. ${l.likely.reason.en}`)
        : say(`O ${callLabel} escreve “${p.organisation.name}”. Na rede há ${l.likely.orgName}, com nome quase igual${l.likely.sameArea ? ` e no mesmo bairro (${l.likely.sameArea})` : ''}.`,
          `The ${callLabel} files say “${p.organisation.name}”. The network has ${l.likely.orgName}, with almost the same name${l.likely.sameArea ? ` and in the same neighbourhood (${l.likely.sameArea})` : ''}.`),
      question: say(`“${p.organisation.name}” é ${l.likely.orgName}?`, `Is “${p.organisation.name}” ${l.likely.orgName}?`),
      options: [
        { id: 'likely', memberId: l.likely.memberId, label: say(`Sim, é ${l.likely.orgName}`, `Yes, it is ${l.likely.orgName}`), then: say('O projeto passa a aparecer nela, e este nome não é perguntado de novo.', 'The project moves to it, and this name is not asked again.'), suggested: true },
        { id: 'member', label: say('É outra organização da rede', 'It is another organisation of the network'), then: say('Escolha qual.', 'Choose which one.') },
        { id: 'outside', label: say('Não é da rede', 'It is not in the network'), then: outside },
        unsure,
      ],
    };
    return {
      ...base, kind: 'who', ask: [],
      question: say(`${p.organisation.name} é uma organização da rede?`, `Is ${p.organisation.name} an organisation of the network?`),
      options: [
        { id: 'member', label: say('Sim, é uma organização da rede', 'Yes, it is an organisation of the network'), then: say('Escolha qual. O projeto passa a aparecer nela.', 'Choose which one. The project moves to it.') },
        { id: 'outside', label: say('Não, é outra organização', 'No, it is another organisation'), then: outside },
        unsure,
      ],
    };
  }
  return {
    ...base, kind: 'choose',
    question: (l.relation === 'different' && words?.question?.trim() && !inventsNumber(words.question, l)) ? words.question.trim()
      : planned ? say(`O que entra no portfólio de ${base.title}?`, `What goes into ${base.title}'s portfolio?`) : say(`O projeto do ${callLabel} entra no portfólio de ${base.title}?`, `Does the ${callLabel} project go into ${base.title}'s portfolio?`),
    options: planned ? [
      { id: 'both', label: say('Os dois, como dois projetos', 'Both, as two projects'), then: say('Cada um guarda a sua marca. Só o que é solução baseada na natureza conta como tal.', 'Each keeps its own tag. Only nature-based solutions count as such.'), suggested: true },
      { id: 'platform', label: say(`Só ${planned.toLowerCase()} (já na plataforma)`, `Only ${planned.toLowerCase()} (already on the platform)`), then: say(`O projeto do ${callLabel} fica guardado, fora do portfólio.`, `The ${callLabel} project is kept, outside the portfolio.`) },
      { id: 'file', label: say(`Só “${p.title}” (novo · ${callLabel})`, `Only “${p.title}” (new · ${callLabel})`), then: say('A proposta da plataforma continua lá, fora do portfólio.', 'The platform proposal stays there, outside the portfolio.') },
      ASK, OFF,
    ] : [
      { id: 'file', label: say('Sim', 'Yes'), then: say(`Aparece na organização, marcado como novo · ${callLabel}.`, `It appears under the organisation, marked as new · ${callLabel}.`), suggested: true },
      ASK, OFF,
    ],
  };
}

// ── a whole reading, as stored ───────────────────────────────────────────────

export interface CallReading {
  call: { name: string; funder: string; proponent: string };
  files: Array<{ id: string; filename: string }>;
  projects: CallProject[];
  promised?: { count: number; source: Source };
  requirements?: Array<{ text: string; source: Source }>;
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

export interface AnswerLike {
  choice: string; note?: string; memberId?: string | null; ask?: number[];
  /** What the reading said when this was answered (`factsOf`): another reading of other facts asks again. */
  facts?: string;
  /** `fix:<project>` — what a coordinator corrected. */
  fix?: Fix;
  /** `add:<id>` — a project the reading missed. */
  project?: AddedProject;
  /** `reply:<project>:<point>` — the question, with the organisation's answer in `note`. */
  point?: string; projectKey?: string;
  by?: string; at?: string;
}
export type Answers = Record<string, AnswerLike | undefined>;

// ── what a coordinator corrects, adds and records ────────────────────────────
// Kept beside the reading, never in it: the files still say what they say, and
// a new reading of the same facts keeps every correction.

export interface AddedPart { name: string; natureBased: boolean; amount: number | null; size?: string | null }
export interface Fix {
  /** One right total, replacing every total the files state. */
  total?: number | null;
  place?: string | null;
  /** By `partKey`: taken out, or given another amount. */
  parts?: Record<string, { out?: boolean; amount?: number | null }>;
  added?: AddedPart[];
}
export interface AddedProject { memberId: string; title: string; summary: string; place?: string | null; total?: number | null; parts: AddedPart[] }

const BY_COORDINATION: Source = { fileId: 'coordenacao', filename: 'informado pela coordenação', quote: '' };
/** A part is found again by its name and the amount the files give it, so a correction never lands on another part. */
export const partKey = (i: CallItem) => `${nameKey(i.name)}|${i.byCoordination && !i.byCoordination.added ? i.byCoordination.was ?? '' : i.amount ?? ''}`;

/** What a project's answer rests on. Other budget lines vary from one reading to the next and decide nothing, so they are left out. */
export function factsOf(p: CallProject): string {
  const nums = (xs: Array<number | null>) => Array.from(new Set(xs.filter((x): x is number => x != null))).sort((a, b) => a - b).join(',');
  const nb = p.items.filter(i => isNatureBased(i.kind) && !i.group && !isGenericLine(i));
  return [aliasKey(p.organisation.name), nums(p.totals.map(t => t.amount)), nums(nb.map(i => i.amount)), Array.from(new Set(nb.map(i => i.solutionId).filter(Boolean))).sort().join(',')].join('#');
}

const addedItem = (a: AddedPart): CallItem => ({
  name: a.name, technique: a.name, kind: a.natureBased ? 'sbn' : 'outro', group: false, amount: a.amount, size: a.size ?? null,
  solutionId: matchSolutionName(a.name).solutionId, source: BY_COORDINATION, byCoordination: { was: null, added: true },
});

export function applyFix(p: CallProject, fix: Fix | undefined): CallProject {
  if (!fix) return p;
  return {
    ...p,
    totals: fix.total ? [{ amount: fix.total, source: BY_COORDINATION }] : p.totals,
    place: fix.place?.trim() ? { value: fix.place.trim(), source: BY_COORDINATION } : p.place,
    items: [
      ...p.items.filter(i => !fix.parts?.[partKey(i)]?.out).map(i => {
        const f = fix.parts?.[partKey(i)];
        return f && f.amount !== undefined && f.amount !== i.amount ? { ...i, amount: f.amount, byCoordination: { was: i.amount } } : i;
      }),
      ...(fix.added ?? []).map(addedItem),
    ],
  };
}

/** The call's projects as the coordination left them: the reading, corrected, and the projects it missed. */
export function projectsOf(reading: CallProject[], answers: Answers): CallProject[] {
  const added = Object.entries(answers).filter(([k, a]) => k.startsWith('add:') && a?.choice === 'add' && a.project).map(([k, a]): CallProject => {
    const x = a!.project!;
    return {
      key: k, addedFor: x.memberId, organisation: { name: x.title, source: BY_COORDINATION }, legalId: null, title: x.title, summary: x.summary,
      place: x.place?.trim() ? { value: x.place.trim(), source: BY_COORDINATION } : null,
      totals: x.total ? [{ amount: x.total, source: BY_COORDINATION }] : [], items: x.parts.map(addedItem), land: null, cobenefits: [], dropped: [],
    };
  });
  return [...reading.map(p => applyFix(p, answers[`fix:${p.key}`]?.fix)), ...added];
}

/** An answer about facts that changed since is not an answer any more: the screen opens again. */
export function isStale(p: CallProject, reading: CallProject[], a: AnswerLike | undefined): boolean {
  const read = reading.find(x => x.key === p.key);
  return !!a?.facts && !!read && a.facts !== factsOf(read);
}
/**
 * A correction names its part as the files wrote it. When a new reading writes
 * the part another way the correction lands on nothing, and a part somebody
 * took out would quietly come back: that project is asked again.
 */
const landsOn = (p: CallProject, key: string) => p.items.some(i => partKey(i) === key);
export const lostFix = (read: CallProject | undefined, fix: Fix | undefined): string[] => !read || !fix?.parts ? [] : Object.keys(fix.parts).filter(k => !landsOn(read, k));

/**
 * A project is keyed by its organisation and title as written, and a title is
 * the model's wording: the same project can come back under another key. When an
 * organisation has exactly one project before and after, its answers follow it.
 */
export function carryAnswers<A extends AnswerLike>(before: CallProject[], after: CallProject[], answers: Record<string, A>): Record<string, A> {
  const only = (xs: CallProject[], p: CallProject) => { const m = xs.filter(x => aliasKey(x.organisation.name) === aliasKey(p.organisation.name)); return m.length === 1 ? m[0] : null; };
  const moved = new Map<string, string>();
  for (const p of before) {
    const now = only(before, p) && only(after, p);
    if (now && now.key !== p.key && !after.some(x => x.key === p.key)) moved.set(p.key, now.key);
  }
  if (!moved.size) return answers;
  return Object.fromEntries(Object.entries(answers).map(([k, a]) => {
    const [, prefix = '', rest] = /^(who:|fix:|reply:)?([\s\S]*)$/.exec(k)!;
    const from = prefix === 'reply:' ? a.projectKey ?? '' : rest;
    const to = moved.get(from);
    return to ? [`${prefix}${to}${rest.slice(from.length)}`, { ...a, ...(a.projectKey ? { projectKey: to } : {}) }] : [k, a];
  }));
}
export const replyKey = (projectKey: string, point: string) => `reply:${projectKey}:${nameKey(point).slice(0, 120)}`;
export interface Reply { projectKey: string; point: string; answer: string; by: string | null; at: string | null }
export const repliesFor = (projectKey: string, answers: Answers): Reply[] =>
  Object.entries(answers).filter(([k, a]) => k.startsWith('reply:') && a?.projectKey === projectKey && a.choice === 'reply' && a.point && a.note?.trim())
    .map(([, a]) => ({ projectKey, point: a!.point!, answer: a!.note!.trim(), by: a!.by ?? null, at: a!.at ?? null }));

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
  const to = project.addedFor || (said?.choice === 'member' && said.memberId) || (!said && aliases[aliasKey(project.organisation.name)]) || null;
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
  /** Money for nature-based works the files do not name. Not in `natureBased`: it may pay for the very parts listed. */
  natureUnnamed: number;
  /** The part that is the platform's solution, with its own price. */
  shared: { name: string; amount: number | null; price: 'inside' | 'outside' | null } | null;
  projectKey: string | null;
  /** Why a project of the call is not counted, and the screen that settles it. */
  pending: { why: Pending; key: string } | null;
}
export type Pending =
  /** Nobody said which organisation this is. */
  | 'who'
  /** Its screen has no answer. */
  | 'unanswered'
  /** The files changed since the answer. */
  | 'changed'
  /** Parked until the organisation answers. */
  | 'ask'
  /** Something is wrong, and nobody corrected it yet. */
  | 'off'
  /** Left out by a coordinator's choice, which can be changed. */
  | 'left-out'
  /** Said to be of an organisation outside the network. */
  | 'outside';
export interface OutcomeOrg {
  memberId: string | null;
  orgName: string;
  /** False for an organisation the call names that is not of the network (or not yet known to be). */
  inNetwork: boolean;
  rows: OutcomeRow[];
  /** `point` names the question (an answer is stored under it); `shown` is the same question in the reader's language. */
  ask: Array<{ point: string; shown?: string; source: Source | null; projectKey: string }>;
  /** Questions the organisation already answered, with the answer. */
  replies: Reply[];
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
  reading: CallProject[], platform: PlatformProposal[], answers: Answers,
  opts: { files?: CallFileText[]; words?: Record<string, Words>; callLabel?: string; aliases?: Aliases; lang?: Lang } = {},
): Outcome {
  const lang = opts.lang ?? 'pt';
  const fileChoice = answers.__file__?.choice;
  const projects = projectsOf(reading, answers);
  const byOrg = new Map<string, OutcomeOrg>();
  const org = (memberId: string | null, orgName: string, inNetwork: boolean) => {
    const k = memberId ?? `x:${aliasKey(orgName)}`;
    if (!byOrg.has(k)) byOrg.set(k, { memberId, orgName, inNetwork, rows: [], ask: [], replies: [] });
    return byOrg.get(k)!;
  };
  const platformRow = (p: PlatformProposal, state: RowState): OutcomeRow => ({
    title: solutionName(p, lang) ?? '', origin: 'platform', state, note: null,
    platform: p.budget ? { label: p.solutionLabel, ...p.budget } : { label: p.solutionLabel, low: 0, high: 0 },
    asked: null, natureBased: null, natureBasedUnpriced: [], natureUnnamed: 0, shared: null, projectKey: null, pending: null,
  });
  const touched = new Set<string>();

  for (const p of projects) {
    const l = lineUpKnown(p, platform, answers, opts.aliases);
    const stale = isStale(p, reading, answers[p.key]) || lostFix(reading.find(x => x.key === p.key), answers[`fix:${p.key}`]?.fix).length > 0;
    const a = stale ? undefined : answers[p.key];
    const who = answers[`who:${p.key}`];
    const o = org(l.memberId, l.platform?.orgName ?? p.organisation.name, !!l.memberId);
    const why: Pending = stale ? 'changed' : a?.choice === 'ask' ? 'ask' : a?.choice === 'off' ? 'off' : 'unanswered';
    const callRow = (state: RowState, origin: 'call' | 'both', pend: Pending | null = state === 'in' ? null : state === 'out' ? 'left-out' : why, key = p.key): OutcomeRow => ({
      pending: pend ? { why: pend, key } : null,
      title: p.title, origin, state, note: a?.choice === 'off' ? (a.note ?? null) : null,
      platform: origin === 'both' && l.platform ? { label: l.platform.solutionLabel, low: l.platform.budget?.low ?? 0, high: l.platform.budget?.high ?? 0 } : null,
      asked: askedOf(l, fileChoice), natureBased: l.priced > 0 ? l.natureBased : null, natureBasedUnpriced: l.natureBasedUnpriced, natureUnnamed: l.natureUnnamed,
      shared: l.overlap ? { name: l.overlap.name, amount: l.overlap.amount, price: l.price } : null,
      projectKey: p.key,
    });
    if (l.memberId) touched.add(l.memberId);

    if (p.addedFor) {
      if (l.relation === 'different') o.rows.push(platformRow(l.platform!, 'in'));
      o.rows.push(callRow('in', l.overlap ? 'both' : 'call'));
    } else if (l.relation === 'unknown-org') {
      // Said to be outside the network: a project of the call, on record. Unsure or unanswered: open.
      o.rows.push(callRow(who?.choice === 'outside' ? 'in' : 'open', 'call', who?.choice === 'outside' ? 'outside' : 'who', `who:${p.key}`));
    } else if (l.relation === 'overlap') {
      o.rows.push(callRow(a?.choice === 'same' ? 'in' : a?.choice === 'off' ? 'off' : 'open', 'both'));
    } else if (l.relation === 'different') {
      const c = a?.choice;
      o.rows.push(platformRow(l.platform!, c === 'file' ? 'out' : c === 'both' || c === 'platform' ? 'in' : 'open'));
      o.rows.push(callRow(c === 'platform' ? 'out' : c === 'both' || c === 'file' ? 'in' : c === 'off' ? 'off' : 'open', 'call'));
    } else {
      o.rows.push(callRow(a?.choice === 'file' ? 'in' : a?.choice === 'off' ? 'off' : 'open', 'call'));
    }

    // What was kept to ask the organisation: only from screens somebody answered.
    // The project's own screen decides. An older "who is this" answer carried the same points, and counts only until then:
    // added together, a point unticked on one screen came back from the other.
    const kept = answers[p.key]?.ask ?? who?.ask ?? [];
    const wanted: Array<{ point: string; shown?: string; source: Source | null }> = [];
    if ((answers[p.key] || who) && opts.files) {
      const screen = reviewScreen(l, opts.files, opts.words?.[p.key], opts.callLabel);
      for (const { n, ...q } of screen.ask) if (kept.includes(n)) wanted.push(q);
      if (a?.choice === 'ask') wanted.unshift({ point: screen.question, shown: reviewScreen(l, opts.files, opts.words?.[p.key], opts.callLabel, lang).question, source: null });
    }
    // A question that was answered leaves the list, and its answer stays — also when a later reading words it another way.
    for (const q of wanted) if (!answers[replyKey(p.key, q.point)]?.note?.trim() && !o.ask.some(x => x.point === q.point)) o.ask.push({ ...q, projectKey: p.key });
    o.replies.push(...repliesFor(p.key, answers));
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
