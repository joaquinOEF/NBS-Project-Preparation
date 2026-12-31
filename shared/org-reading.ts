// ============================================================================
// WHAT AN ORGANISATION TOLD US, READ ONCE
// ============================================================================
// People do not answer in fields. They tell a story about a parade and the mud
// is in its last sentence; they paste a numbered letter; they answer in two
// words. String rules read nine organisations well and failed on five they had
// never met (30 Dec 2026), so one short model pass reads everything instead.
//
// The model chooses, this file checks. A quote stays only if it is in the
// message or the file it is said to come from. A summary stays only if every
// number in it was given to the model, and it is never shown between
// quotation marks.
// ============================================================================
import { z } from 'zod';

const Item = z.object({
  /** Which message (M12) or file (F1) it comes from. */
  ref: z.string(),
  /** Copied from there, word for word; " […] " where something was left out. */
  quote: z.string(),
  /** One plain sentence about it, third person. */
  pt: z.string(),
  en: z.string(),
  /** The Portuguese sentence, said TO them: "vocês…". For the page that goes back to the group. */
  voces: z.string().optional(),
});
/** settled: false = they said themselves that it is not decided. Left out = not decided: one missing word must not cost the whole reading. */
const Settled = Item.extend({ settled: z.boolean().optional(), /** The one question still open, asked to them. */ ask: z.string().nullish() });
export const ReadingSchema = z.object({
  problem: Item.nullable(), change: Item.nullable(),
  land: Settled.nullable(), care: Settled.nullable(),
  city: Item.nullable(), affected: Item.nullable(), brings: Item.nullable(), partners: Settled.nullable(),
  alsoWished: Item.nullable(),
  /** They said the name on record is wrong, and gave the right one. */
  name: z.object({ ref: z.string(), quote: z.string(), correct: z.string() }).nullish(),
  /** What they want built, when it is more, less or other than the solution's name in the catalogue, or has a condition. */
  wants: Item.extend({ titlePt: z.string().nullish(), titleEn: z.string().nullish() }).nullish(),
  /** A budget of their own, in a file or in what they said. */
  budget: Item.extend({ total: z.number().nullish(), have: z.number().nullish(), missing: z.number().nullish() }).nullish(),
  /** Somebody else signs or holds the registration for them. */
  signer: Item.nullish(),
  /** They said the place's address on record is wrong, and gave the right one. */
  address: z.object({ ref: z.string(), quote: z.string(), correct: z.string() }).nullish(),
  /** What they asked the coordination for, or want to see before they approve, and nobody has answered. */
  awaiting: Item.nullish(),
  /** A danger to people that is there today. */
  urgent: Item.nullish(),
  /** What proves the problem: a measure, a date, a loss. */
  evidence: z.array(Item).nullish(),
  hazards: z.array(Item.extend({ kind: z.enum(['flood', 'landslide', 'heat', 'erosion']) })),
  watch: z.array(Item),
  /** What they say is still to be solved or checked before the work, or asked to have written down. */
  pending: z.array(Item).nullish(),
});
export type RawReading = z.infer<typeof ReadingSchema>;
export interface ReadItem { ref: string; quote: string | null; pt: string | null; en: string | null; /** Said to them. */ voces?: string | null; settled?: boolean; ask?: string | null; /** The file it comes from. */ file?: string }
export interface OrgReading {
  problem: ReadItem | null; change: ReadItem | null; land: ReadItem | null; care: ReadItem | null; city: ReadItem | null;
  affected: ReadItem | null; brings: ReadItem | null; partners: ReadItem | null; alsoWished: ReadItem | null;
  name?: string | null; signer?: ReadItem | null; address?: string | null; awaiting?: ReadItem | null; urgent?: ReadItem | null; evidence?: ReadItem[]; pending?: ReadItem[];
  wants?: (ReadItem & { titlePt: string | null; titleEn: string | null }) | null;
  budget?: (ReadItem & { total: number | null; have: number | null; missing: number | null }) | null;
  hazards: Array<'flood' | 'landslide' | 'heat' | 'erosion'>; watch: ReadItem[];
  /** What the second reader refused about land or care: the record's own answer is a question again. */
  reopened?: Array<'land' | 'care'>;
}
export interface ReadingSource { ref: string; text: string; /** A file's name; absent for a message. */ file?: string }
export interface StoredReading { key: string; at: string; reading: OrgReading }

const bare = (x: string) => x.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const digits = (m: string) => Number(m.replace(/[.,](?=\d{3}(?!\d))/g, '').replace(',', '.'));
const numbers = (x: string) => Array.from(x.matchAll(/(\d+(?:[.,]\d+)*)(\s*mil\b|k\b)?/g)).flatMap(m => { const n = digits(m[1]); return m[2] ? [String(n * 1000)] : [String(n)]; });

const UNITS: Record<string, number> = { um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9, dez: 10, onze: 11, doze: 12, treze: 13, quatorze: 14, catorze: 14, quinze: 15, dezesseis: 16, dezessete: 17, dezoito: 18, dezenove: 19, vinte: 20, trinta: 30, quarenta: 40, cinquenta: 50, sessenta: 60, setenta: 70, oitenta: 80, noventa: 90, cem: 100, cento: 100, duzentos: 200, duzentas: 200, trezentos: 300, trezentas: 300, quatrocentos: 400, quatrocentas: 400, quinhentos: 500, quinhentas: 500 };
/** Numbers written in words are theirs too: "vinte e cinco metros", "mil e duzentos", "trinta mil". Every run and every word in it. */
export function spelled(x: string): string[] {
  const out = new Set<string>();
  let sum = 0, on = false;
  const flush = () => { if (on) out.add(String(sum)); sum = 0; on = false; };
  for (const w of bare(x).split(' ')) {
    if (w in UNITS) { sum += UNITS[w]; on = true; out.add(String(UNITS[w])); } else if (w === 'mil') { sum = (sum || 1) * 1000; on = true; out.add(String(sum)); } else if (w !== 'e') flush();
  }
  flush();
  return Array.from(out);
}

/** Keeps what can be found, drops the rest, and says how much was dropped. */
export function verifyReading(raw: RawReading, sources: ReadingSource[], known = ''): { reading: OrgReading; dropped: string[] } {
  const by = new Map(sources.map(s => [s.ref, s])), dropped: string[] = [];
  const all = `${sources.map(s => s.text).join('\n')}\n${known}`, given = new Set([...numbers(all), ...spelled(all)]);
  // "R$ 10-50 mil" is ten thousand to fifty thousand, and R$ 31.273,07 may be said as R$ 31.273.
  for (const m of Array.from(all.matchAll(/(\d+)\s*(?:-|–|a|e|to)\s*(?:R\$\s*)?(\d+)\s*(?:mil\b|k\b)/gi))) for (const n of [m[1], m[2]]) { given.add(n); given.add(String(Number(n) * 1000)); }
  for (const n of Array.from(given)) if (n.includes('.')) { given.add(String(Math.round(Number(n)))); given.add(String(Math.floor(Number(n)))); }
  const item = (x: z.infer<typeof Item> | null, name: string): ReadItem | null => {
    // "null" written as a word is still nothing.
    if (!x || /^\W*(null|none|nenhum[ao]?)?\W*$/i.test(x.pt)) return null;
    const src = by.get(x.ref.trim());
    if (!src) { dropped.push(`${name}: no source ${x.ref}`); return null; }
    const text = bare(src.text), parts = x.quote.split(/\[(?:…|\.\.\.)\]/).map(bare).filter(Boolean);
    let from = 0;
    const real = parts.length > 0 && parts.every(p => { const at = text.indexOf(p, from); if (at < 0) return false; from = at + p.length; return true; });
    if (!real) { dropped.push(`${name}: not their words`); return null; }
    const proven = (s: string) => s.trim() && numbers(s).every(n => given.has(n)) ? s.trim() : null;
    const pt = proven(x.pt), en = proven(x.en);
    if (!pt || !en) dropped.push(`${name}: a number nobody gave (${numbers(`${x.pt} ${x.en}`).filter(n => !given.has(n)).join(', ')})`);
    const voces = pt && en && x.voces ? proven(x.voces) : null;
    return { ref: src.ref, quote: x.quote.trim(), ...(voces ? { voces } : {}), pt: pt && en ? pt : null, en: pt && en ? en : null, ...('settled' in x ? { settled: !!(x as { settled?: boolean }).settled } : {}), ...('ask' in x && (x as { ask?: string }).ask ? { ask: proven((x as { ask: string }).ask) } : {}), ...(src.file ? { file: src.file } : {}) };
  };
  /** A correction counts only as they typed it, in a message of theirs. */
  const corrected = (x: { ref: string; correct: string } | null | undefined, what: string): string | null => {
    const from = x && by.get(x.ref.trim()), ok = !!from && !from.file && x!.correct.trim().length > 2 && bare(from.text).includes(bare(x!.correct));
    if (x && !ok) dropped.push(`${what}: not their words`);
    return ok ? x!.correct.trim() : null;
  };
  const name = corrected(raw.name, 'name'), address = corrected(raw.address, 'address');
  const wanted = item(raw.wants ?? null, 'wants'), money = item(raw.budget ?? null, 'budget');
  const amount = (n: number | null | undefined) => (n && n > 0 && given.has(String(n)) ? n : null);
  const title = (t: string | null | undefined) => (t?.trim() && numbers(t).every(n => given.has(n)) && t.trim().length <= 90 ? t.trim() : null);
  const watch = raw.watch.slice(0, 5).map((w, i) => item(w, `watch ${i + 1}`)).filter((x): x is ReadItem => !!x);
  return { dropped, reading: {
    problem: item(raw.problem, 'problem'), change: item(raw.change, 'change'), land: item(raw.land, 'land'), care: item(raw.care, 'care'), city: item(raw.city, 'city'),
    affected: item(raw.affected, 'affected'), brings: item(raw.brings, 'brings'), partners: item(raw.partners, 'partners'), alsoWished: item(raw.alsoWished, 'alsoWished'),
    address, awaiting: item(raw.awaiting ?? null, 'awaiting'), urgent: item(raw.urgent ?? null, 'urgent'),
    evidence: (raw.evidence ?? []).slice(0, 2).map((e, i) => item(e, `evidence ${i + 1}`)).filter((x): x is ReadItem => !!x?.pt),
    pending: (raw.pending ?? []).slice(0, 3).map((e, i) => item(e, `pending ${i + 1}`)).filter((x): x is ReadItem => !!x?.pt),
    name, signer: item(raw.signer ?? null, 'signer'),
    wants: wanted?.pt ? { ...wanted, titlePt: title(raw.wants!.titlePt), titleEn: title(raw.wants!.titleEn) } : null,
    budget: money?.pt ? { ...money, total: amount(raw.budget!.total), have: amount(raw.budget!.have), missing: amount(raw.budget!.missing) } : null,
    hazards: Array.from(new Set(raw.hazards.filter(h => item(h, h.kind)).map(h => h.kind))), watch,
  } };
}

/**
 * Another work they had tried or asked for before choosing is the past, however
 * often they asked for it: it never takes the place of the choice.
 */
export function abandonedWish(wish: Pick<ReadItem, 'pt'> & { titlePt?: string | null }, chosen: string, tried: string[], /** A request names the old work in short: "quanto custa o muro". */ short = false): boolean {
  const words = (x: string) => bare(x).split(' ').filter(w => w.length > 3), says = new Set(words(`${wish.titlePt ?? ''} ${wish.pt ?? ''}`));
  return !words(chosen).some(w => says.has(w)) && tried.some(t => words(t).length > 0 && (short ? words(t).slice(0, 1) : words(t)).every(w => says.has(w)));
}

// ── The second reader ────────────────────────────────────────────────────────
// The mistakes that hurt were never a wrong word: a true sentence about another
// place, about a plan they had given up, or an answer to another question. A
// second pass gets every sentence with the conversation and may only refuse.
export const CheckSchema = z.object({
  wrong: z.array(z.object({ id: z.string(), why: z.enum(['not-said', 'other-place', 'given-up', 'other-subject', 'already-settled']), quote: z.string(), ref: z.string() })),
  name: z.object({ ref: z.string(), correct: z.string() }).nullish(),
  address: z.object({ ref: z.string(), correct: z.string() }).nullish(),
});
const LISTS = ['evidence', 'watch', 'pending'] as const;
const isItem = (x: unknown): x is ReadItem => !!x && typeof x === 'object' && 'pt' in (x as object);
/** Every sentence of a reading, by an id the second reader can answer with. */
export function statements(r: OrgReading): Array<{ id: string; text: string }> {
  const out: Array<{ id: string; text: string }> = [];
  for (const [k, v] of Object.entries(r)) {
    if (isItem(v) && (v.pt || v.quote)) out.push({ id: k, text: v.pt ?? `“${v.quote}”` });
    else if ((LISTS as readonly string[]).includes(k)) (v as ReadItem[]).forEach((x, i) => { if (x.pt) out.push({ id: `${k}.${i}`, text: x.pt }); });
  }
  return out;
}
/** Takes out what was refused. A refusal counts only with words that are really in the conversation. */
export function applyCheck(r: OrgReading, check: z.infer<typeof CheckSchema>, sources: ReadingSource[]): { reading: OrgReading; refused: string[] } {
  const by = new Map(sources.map(s => [s.ref, bare(s.text)])), refused: string[] = [], out = { ...r } as Record<string, unknown> & OrgReading;
  const real = check.wrong.filter(w => {
    const text = by.get(w.ref.trim()), parts = w.quote.split(/\[?(?:…|\.{3})\]?/).map(bare).filter(Boolean);
    return w.why === 'not-said' || (!!text && parts.length > 0 && parts.every(p => text.includes(p)));
  });
  for (const w of real) {
    const [k, i] = w.id.split('.');
    if (i !== undefined) continue;
    if (!isItem(out[k])) continue;
    out[k] = null; refused.push(`${k}: ${w.why}`);
    if ((k === 'land' || k === 'care') && w.why !== 'not-said') out.reopened = [...(out.reopened ?? []), k];
  }
  for (const k of LISTS) {
    const no = new Set(real.filter(w => w.id.startsWith(`${k}.`)).map(w => Number(w.id.split('.')[1])));
    if (no.size) { out[k] = (r[k] ?? []).filter((_, i) => !no.has(i)); refused.push(`${k}: ${no.size}`); }
  }
  for (const k of ['name', 'address'] as const) {
    const c = check[k], from = c && sources.find(x => x.ref === c.ref.trim());
    if (!out[k] && c && from && !from.file && c.correct.trim().length > 2 && bare(from.text).includes(bare(c.correct))) { out[k] = c.correct.trim(); refused.push(`${k}: added`); }
  }
  return { reading: out, refused };
}

/** "O nome correto é…", "endereço correto:…": said outright, so no reading may miss it. The last one holds. */
export function saidCorrections(said: string[], orgName: string): { name: string | null; address: string | null } {
  const words = (x: string) => new Set(bare(x).split(' ').filter(w => w.length > 3 || /^\d+$/.test(w))), known = words(orgName);
  let name: string | null = null, address: string | null = null;
  for (const m of said) {
    if (m.startsWith('{')) continue;
    const n = /\bnome\s+(?:correto|certo)(?:\s+d[aoe]\s+[^.\n]{0,40}?)?\s*(?:é|e|:)\s*(?:[ao]\s+)?([^.;\n]{4,120})/i.exec(m)?.[1]?.trim();
    // A name for something else (a square, a person) shares nothing with theirs.
    if (n && Array.from(words(n)).filter(w => known.has(w)).length >= Math.min(2, known.size)) name = n;
    const a = /\bendere[çc]o\s+(?:correto|certo)\s*(?:é|e\s|:)?\s*([^;\n]{6,120})/i.exec(m)?.[1]?.trim();
    if (a && /\d/.test(a)) address = a.replace(/[.\s]+$/, '');
  }
  return { name, address };
}

/** Whether they spoke of the land before marking the place that is on record now, having marked another one first. */
export function landBeforePlace(said: string[], siteName: string | null | undefined): boolean {
  if (!siteName) return false;
  const marks = said.map((m, i) => ({ i, name: m.startsWith('Map selection') ? /\[custom\]\s*(.+?)\s+at\s*\(/.exec(m)?.[1] ?? null : undefined })).filter(x => x.name !== undefined);
  const now = marks.filter(x => x.name && bare(x.name) === bare(siteName)).pop(), land = said.findIndex(m => /acesso a esse espaço hoje/i.test(m));
  return !!now && land >= 0 && land < now.i && marks.some(x => x.i < land);
}
