// ============================================================================
// FIND OPPORTUNITIES — other money for what the groups already want
// ============================================================================
// docs/opportunities.md. A model searches, reads and suggests; this file
// decides. Nothing here calls a model or opens a page.
//
//  · What is searched for on the web is a theme from the list below and the
//    city, never a sentence of a group's: a name cannot leave by accident.
//  · The platform opens the funder's page itself, so every quote, date and
//    e-mail is checked against the text of the page, not against a model.
//  · A rule we cannot answer from the record is a question, never a "yes".
//  · A person decides. Nothing is sent and no group is entered for anything.
// ============================================================================
import { z } from 'zod';

type Lang = 'pt' | 'en';

export const THEMES = {
  cozinha: { pt: 'cozinha comunitária ou solidária', en: 'community kitchens' },
  horta: { pt: 'horta comunitária urbana, compostagem, viveiro', en: 'community gardens and composting' },
  agua: { pt: 'água da chuva, jardim de chuva, drenagem, saneamento comunitário', en: 'rainwater, drainage and sanitation' },
  encosta: { pt: 'contenção de encosta, recuperação de margem, erosão, risco de desastre', en: 'slopes, river banks and disaster risk' },
  verde: { pt: 'arborização, praças e parques naturalizados, sombra contra o calor', en: 'trees, green squares and shade' },
  reciclagem: { pt: 'catadores e reciclagem, equipamento e galpão', en: 'recyclers and recycling' },
  escola: { pt: 'escola ou creche comunitária, pátio verde, crianças', en: 'schools, nurseries and children' },
  cultura: { pt: 'cultura comunitária, biblioteca, ponto de cultura', en: 'community culture and libraries' },
  moradia: { pt: 'moradia popular, cooperativa habitacional, regularização', en: 'housing' },
  institucional: { pt: 'fortalecimento de organizações de base, equipe, aluguel, formalização', en: 'strengthening grassroots groups' },
  clima: { pt: 'adaptação climática e soluções baseadas na natureza em periferias', en: 'climate adaptation in low-income areas' },
} as const;
export type Theme = keyof typeof THEMES;
export const THEME_IDS = Object.keys(THEMES) as [Theme, ...Theme[]];

/** What is true of every group because of the city. The biome decides some calls and is easy to assume wrong. */
export const CITY_FACTS = [
  { id: 'C1', text: 'O trabalho é em Porto Alegre, Rio Grande do Sul, área urbana.' },
  { id: 'C2', text: 'Bioma oficial de Porto Alegre: Pampa (IBGE, bioma predominante por município, 2024). Não é Mata Atlântica.' },
];

// ---- what the model returns ------------------------------------------------

export const ThemesSchema = z.object({ groups: z.array(z.object({ org: z.string(), themes: z.array(z.enum(THEME_IDS)) })) });
export const LeadsSchema = z.object({ leads: z.array(z.object({ url: z.string(), title: z.string(), funder: z.string() })) });

const Said = z.object({ pt: z.string(), en: z.string(), quote: z.string() });
/** What is noted of a call beside its rules, each with its passage. */
export const SAID = ['rolling', 'amount', 'places', 'paysFor', 'notFor', 'how', 'brings', 'payout', 'again', 'help', 'unseen', 'about'] as const;
export const TOPICS = ['cnpj', 'years', 'territory', 'budget', 'theme', 'who', 'accounts', 'papers', 'other'] as const;
export const CallSchema = z.object({
  /** open_call: money or a prize to apply for. recognition: a register or certificate, no money. other: news, a list, a company's page. */
  kind: z.enum(['open_call', 'recognition', 'other']),
  /** The page of whoever gives the money, not a site that tells of it. */
  own: z.boolean(),
  /** When it is not: the funder's page or rules, as linked from here. */
  ownUrl: z.string().nullish(),
  /** A funder's list of calls: the ones on it that are open or yearly, by their links. */
  listed: z.array(z.string()).nullish(),
  title: z.string(), funder: z.string(),
  closes: z.object({ date: z.string(), time: z.string().nullish(), quote: z.string() }).nullish(),
  opens: z.object({ date: z.string(), quote: z.string() }).nullish(),
  /** No closing date because it receives requests all year. */
  rolling: Said.nullish(),
  amount: Said.nullish(), places: Said.nullish(), paysFor: Said.nullish(), notFor: Said.nullish(), how: Said.nullish(),
  /** What the group has to raise, put in or risk. Said before what it pays. */
  brings: Said.nullish(),
  /** When the money arrives, if not all at the start. */
  payout: Said.nullish(),
  /** Another round already announced. */
  again: Said.nullish(),
  /** Help the funder offers to apply: a partner for groups without registration, a question session. */
  help: Said.nullish(),
  /** Something the rules announce and the text we got does not have: a table that is a picture. */
  unseen: Said.nullish(),
  /** The subjects the funder itself lists. */
  about: Said.nullish(),
  /** When the page was published, if it says. */
  published: z.object({ date: z.string(), quote: z.string() }).nullish(),
  contact: z.string().nullish(),
  conditions: z.array(Said.extend({ kind: z.enum(['must', 'excludes']), topic: z.enum(TOPICS), /** Asked to a group, in Portuguese: "Vocês têm CNPJ há pelo menos dois anos?" */ ask: z.string() })),
});
export type RawCall = z.infer<typeof CallSchema>;
export const SweepSchema = z.object({
  /** Conditions among the sentences the first reading did not use. */
  missed: CallSchema.shape.conditions,
  /** Conditions and facts already written that the page does not support. */
  wrong: z.array(z.object({ id: z.string(), why: z.string() })),
});
export const MatchSchema = z.object({
  /** Rules the city decides: one answer for everybody, given once. Answered group by group, the same rule came out both ways (31 Dec 2026). */
  everyone: z.array(z.object({ condition: z.string(), state: z.enum(['ok', 'fails']), fact: z.string() })).nullish(),
  /** Rules any neighbourhood association meets by being one ("not a government body"): nobody is asked about them. */
  evident: z.array(z.string()).nullish(),
  /** Only the groups it may suit. */
  groups: z.array(z.object({
  org: z.string(), fits: z.boolean(),
  /** The fact it rests on, by id. */
  fact: z.string().nullish(),
  why: z.object({ pt: z.string(), en: z.string() }).nullish(),
  /** Only what a fact answers: the rest is a question. */
  answers: z.array(z.object({ condition: z.string(), state: z.enum(['ok', 'fails', 'ask']), fact: z.string().nullish() })),
  /** Up to three open rules that could most easily be a no for THIS group, the likeliest first. */
  first: z.array(z.string()).nullish(),
  /** Something they already asked another funder for that this one would pay too, by fact id. */
  clash: z.string().nullish(),
})) });
export const MatchCheckSchema = z.object({ wrong: z.array(z.object({ org: z.string(), condition: z.string().nullish(), why: z.string() })) });

// ---- what is kept ----------------------------------------------------------

export interface Both { pt: string; en: string; quote: string }
export interface Condition extends Both { id: string; kind: 'must' | 'excludes'; topic: (typeof TOPICS)[number]; ask: string }
export interface Call extends Record<(typeof SAID)[number], Both | null> {
  id: string; url: string; title: string; funder: string; kind: 'open_call' | 'recognition';
  closes: { date: string; time: string | null; quote: string } | null;
  opens: { date: string; quote: string } | null;
  published: string | null;
  contact: string | null; conditions: Condition[];
  /** Files with the rules that would not open: "we did not read everything". */
  unopened: string[];
  /** A later date found beside words about the deadline. Shown, and never settled by us. */
  dateDoubt: string | null;
  readAt: string;
}
export interface Answer { condition: string; state: 'ok' | 'fails' | 'ask'; fact: string | null }
export interface Match { memberId: string; orgName: string; fits: boolean; why: { pt: string; en: string } | null; fact: string | null; answers: Answer[]; clash: string | null; first?: string[] }
export interface Finding { call: Call; matches: Match[]; /** The rule that keeps every group out, by id. */ out?: string | null }
export interface Decision { is: 'going' | 'aside'; by: string; at: string }
export interface StoredLook {
  version: number; at: string; themes: Theme[]; findings: Finding[];
  /** Pages of a funder that would not open: the coordination can look by hand. */
  unread: Array<{ title: string; url: string }>;
  pages: number;
}
export interface OrgSheet { memberId: string; orgName: string; facts: Array<{ id: string; text: string }> }

// ---- the text of a page ----------------------------------------------------

/** One document of a funder: the page, or a file with the rules linked from it. */
export interface PageDoc { url: string; text: string; links: Array<{ url: string; text: string }> }

const ENT: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '-', mdash: '-', ldquo: '"', rdquo: '"', lsquo: "'", rsquo: "'", hellip: '...', ordm: 'º', ordf: 'ª', ccedil: 'ç', atilde: 'ã', otilde: 'õ', aacute: 'á', eacute: 'é', iacute: 'í', oacute: 'ó', uacute: 'ú', acirc: 'â', ecirc: 'ê', ocirc: 'ô', agrave: 'à' };
const decode = (s: string) => s.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (all, e: string) => {
  if (e[0] !== '#') { const c = ENT[e.toLowerCase()]; return c === undefined ? all : e[0] !== e[0].toLowerCase() ? c.toUpperCase() : c; }
  const n = /^#x/i.test(e) ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
  return n > 0 && n < 0x110000 ? String.fromCodePoint(n) : ' ';
});
export function readHtml(html: string, base: string): PageDoc {
  const body = html.replace(/<!--[\s\S]*?-->/g, ' ').replace(/<(script|style|noscript|svg|template)\b[\s\S]*?<\/\1\s*>/gi, ' ');
  const links: PageDoc['links'] = [];
  for (const m of Array.from(body.matchAll(/<a\b[^>]*?href\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a\s*>/gi))) {
    try { const u = new URL(decode(m[1]), base); if (/^https?:$/.test(u.protocol)) { u.hash = ''; links.push({ url: u.href, text: decode(m[2].replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim() }); } } catch { /* not an address */ }
  }
  const text = decode(body.replace(/<(br|\/p|\/div|\/li|\/h[1-6]|\/tr|\/td|\/section)\b[^>]*>/gi, '\n').replace(/<[^>]+>/g, ' '))
    .replace(/[\u200b\u00ad\ufeff]/g, '').replace(/[^\S\n]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/\n{2,}/g, '\n').trim();
  return { url: base, text, links };
}
/** Files that hold the rules or change a date: the page and its rules can say different things. */
export function rulesLinks(doc: PageDoc, max = 4): string[] {
  const score = (l: { url: string; text: string }) => {
    const s = plain(`${l.text} ${decodeURIComponent(l.url.replace(/%(?![0-9a-f]{2})/gi, '%25')).split('/').pop()}`);
    if (!/\.(pdf|docx?)(\?|$)/i.test(l.url) && !/(baix|download|integra)/.test(s)) return 0;
    return (/retific|prorrog|errata/.test(s) ? 4 : 0) + (/edital|regulament|chamada|chamamento/.test(s) ? 3 : 0) + (/criteri|manual|perguntas|faq|formulario|orienta/.test(s) ? 1 : 0) - (/resultado|selecionad|privacidade|relatorio/.test(s) ? 5 : 0);
  };
  return Array.from(new Map(doc.links.map(l => [l.url, score(l)] as const)).entries()).filter(([u, n]) => n > 0 && u !== doc.url).sort((a, b) => b[1] - a[1]).slice(0, max).map(([u]) => u);
}

export const plain = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
/** The quote is in the text, word for word; "[…]" may skip a part, in order. */
export function isIn(quote: string, text: string): boolean {
  const parts = quote.split(/\[?(?:…|\.\.\.)\]?/).map(plain).filter(p => p.length > 2), t = ` ${plain(text)} `;
  let from = 0;
  return parts.length > 0 && parts.join('').length >= 8 && parts.every(p => { const at = t.indexOf(` ${p} `, from); if (at < 0) return false; from = at + p.length; return true; });
}

const MONTHS = ['janeiro', 'fevereiro', 'marco', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const iso = (y: number, m: number, d: number) => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
export const isDay = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s)) && new Date(s).toISOString().slice(0, 10) === s;
/** Every date written in a text. A day and month without a year takes `year`, when one is given. */
export function datesIn(text: string, year?: number): string[] {
  const t = text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(), out: string[] = [];
  const add = (y: string | undefined, m: number, d: string) => { const yy = y ? (y.length === 2 ? 2000 + +y : +y) : year; if (yy && m > 0) { const s = iso(yy, m, +d); if (isDay(s)) out.push(s); } };
  for (const m of Array.from(t.matchAll(/\b(\d{1,2})\s*\/\s*(\d{1,2})(?:\s*\/\s*(\d{4}|\d{2}))?\b/g))) if (+m[2] <= 12) add(m[3], +m[2], m[1]);
  // With dots only when the year is there: "8.2" is a section of the rules.
  for (const m of Array.from(t.matchAll(/\b(\d{1,2})\.(\d{1,2})\.(\d{4})\b/g))) if (+m[2] <= 12) add(m[3], +m[2], m[1]);
  for (const m of Array.from(t.matchAll(/\b(\d{1,2})[ºo°]?\s*(?:de\s+)?(janeiro|fevereiro|marco|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro)(?:\s*(?:de\s+)?(\d{4}))?\b/g))) add(m[3], MONTHS.indexOf(m[2]) + 1, m[1]);
  for (const m of Array.from(t.matchAll(/\b(january|february|march|april|may|june|july|august|september|october|november|december)\s+(\d{1,2})(?:st|nd|rd|th)?(?:,?\s*(\d{4}))?\b/g))) add(m[3], ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'].indexOf(m[1]) + 1, m[2]);
  for (const m of Array.from(t.matchAll(/\b(\d{4})-(\d{2})-(\d{2})\b/g))) add(m[1], +m[2], m[3]);
  return Array.from(new Set(out));
}
const sentences = (text: string) => text.split(/\n+|(?<=[.;!?])\s+(?=[A-ZÀ-Ú0-9•-])/).map(s => s.trim()).filter(Boolean);
/** A date beside words about the deadline, later than the one that was read: an extension, or two pages that disagree. */
export function laterDeadline(text: string, date: string): string | null {
  const s = sentences(text).filter(x => x.length < 500 && /prorrog|encerra|inscri[cç][oõ]es|submiss|prazo (final|para)|at[eé] (o dia|as|às|\d)|deadline|closes/i.test(x) && !/resultado|divulga|execu[cç][aã]o|vig[eê]ncia|presta[cç][aã]o/i.test(x));
  const later = s.flatMap(x => datesIn(x, +date.slice(0, 4))).filter(d => d > date && Date.parse(d) - Date.parse(date) < 200 * 86_400_000).sort();
  return later.pop() ?? null;
}

/** Sentences that bind whoever applies. A rule can be on the page and not in the file, or the other way round. */
/** Where the page speaks of dates, and the words around each passage used: what the second reader needs, without paying for the page twice. */
export function around(text: string, quotes: string[], reach = 260): string[] {
  const flat = text.replace(/\s+/g, ' '), low2 = flat.toLowerCase(), out: string[] = [];
  for (const q of quotes) {
    const start = q.replace(/\s+/g, ' ').toLowerCase().split(/\[?(?:…|\.\.\.)\]?/)[0].trim().slice(0, 40), at = start ? low2.indexOf(start) : -1;
    if (at >= 0) out.push(flat.slice(Math.max(0, at - reach), at + q.length + reach));
  }
  const dated = sentences(text).filter(s => s.length < 400 && (datesIn(s, 2000).length > 0 || /prorrog|retific/i.test(s))).slice(0, 40);
  return Array.from(new Set([...out, ...dated]));
}

const BINDS = /n[aã]o (ser[aã]o|ser[aá]|poder[aã]o?|podem|pode|s[aã]o|apoia|financia|[eé] permitid)|vedad|obrigat[oó]ri|eliminat[oó]ri|desclassific|inabilit|somente|apenas|exclusivamente|no m[ií]nimo|pelo menos|dever[aá]|devem|deve |precisa|[eé] necess[aá]rio|requisito|exig|podem participar|quem pode|impedid|must|only|eligib|not (be )?(accept|fund|eligible)/i;
export function unusedRules(text: string, used: string[], max = 60): string[] {
  const u = used.map(plain).filter(Boolean), out: string[] = [];
  for (const s of sentences(text)) {
    if (s.length < 25 || s.length > 700 || !BINDS.test(s)) continue;
    const p = plain(s);
    if (u.some(q => q.includes(p) || p.includes(q) || q.split(/ (?=.)/).length > 6 && p.includes(q.split(' ').slice(0, 7).join(' '))) || out.some(x => plain(x) === p)) continue;
    out.push(s);
  }
  return out.slice(0, max);
}

const hash = (s: string) => { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0; return h.toString(36); };
export const callId = (url: string) => `c${hash(url.replace(/^https?:\/\/(www\.)?/, '').replace(/\/+$/, ''))}`;
const cut = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).replace(/\s+\S*$/, '')}…` : s);

/** What the model read, against the page. A sentence without its passage is not kept; a date that is not written there is not a date. */
export function verifyCall(raw: RawCall, docs: PageDoc[], unopened: string[], today: string): { call: Call | null; dropped: string[] } {
  const text = docs.map(d => d.text).join('\n'), dropped: string[] = [];
  const known = (x: { pt: string; en: string; quote: string } | null | undefined, name: string): Both | null => {
    if (!x) return null;
    if (!isIn(x.quote, text)) { dropped.push(`${name}: not on the page`); return null; }
    const nums = (s: string) => s.match(/\d+(?:[.,]\d+)*/g) ?? [], given = new Set(nums(text).flatMap(n => [n, n.replace(/[.,]00$/, '')]).map(n => n.replace(/[.,]/g, '')));
    // "R$ 100 mil" is 100.000 in Portuguese and 100,000 in English.
    for (const x of Array.from(text.matchAll(/(\d+(?:[.,]\d+)?)\s*(mil(?!h)|milh)/gi))) given.add(String(Math.round(Number(x[1].replace(',', '.')) * (x[2].length > 3 ? 1e6 : 1e3))));
    const words = (s: string) => s.replace(/(\d+(?:[.,]\d+)?)\s*(mil(?!h)|milh\w*)/gi, (all, n: string, w: string) => { const v = String(Math.round(Number(n.replace(',', '.')) * (w.length > 3 ? 1e6 : 1e3))); return given.has(v) ? v : all; });
    const bad = nums(`${words(x.pt)} ${x.en}`).filter(n => n.length > 1 && !given.has(n.replace(/[.,]/g, '')) && !given.has(n.replace(/[.,]/g, '') + '00'));
    if (bad.length) { dropped.push(`${name}: a number the page does not give (${bad.join(', ')})`); return null; }
    return { pt: x.pt.trim(), en: x.en.trim(), quote: cut(x.quote.trim(), 500) };
  };
  const day = (x: { date: string; quote: string; time?: string | null } | null | undefined, name: string) => {
    if (!x) return null;
    if (!isDay(x.date) || !isIn(x.quote, text)) { dropped.push(`${name}: not on the page`); return null; }
    if (!datesIn(x.quote, +x.date.slice(0, 4)).includes(x.date)) { dropped.push(`${name}: ${x.date} is not in its own passage`); return null; }
    // The year must be written somewhere near a date: an old edition's page looks open otherwise.
    if (!datesIn(x.quote).includes(x.date) && !text.includes(x.date.slice(0, 4))) { dropped.push(`${name}: no year on the page`); return null; }
    return x;
  };
  if (raw.kind === 'other' || !raw.own || !raw.title.trim()) return { call: null, dropped: [raw.own ? 'not a call' : 'not the funder’s own page'] };
  const closes = day(raw.closes, 'closes'), opens = day(raw.opens, 'opens');
  const mail = raw.contact?.match(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/)?.[0];
  const conditions = raw.conditions.map((c, i) => ({ c, s: known(c, `condition ${i + 1}`) })).filter(x => x.s).map((x, i) => ({ id: `R${i + 1}`, kind: x.c.kind, topic: x.c.topic, ask: x.c.ask.trim(), ...x.s! }));
  return { dropped, call: {
    id: callId(docs[0].url), url: docs[0].url, title: cut(raw.title.trim(), 140), funder: cut(raw.funder.trim(), 90), kind: raw.kind,
    closes: closes ? { date: closes.date, time: closes.time && isIn(closes.quote, text) && /\d/.test(closes.time) && plain(text).includes(plain(closes.time).split(' ')[0]) ? closes.time : null, quote: closes.quote } : null,
    opens: opens ? { date: opens.date, quote: opens.quote } : null,
    ...(Object.fromEntries(SAID.map(k => [k, known(raw[k], k)])) as Record<(typeof SAID)[number], Both | null>), published: day(raw.published, 'published')?.date ?? null,
    contact: mail && text.toLowerCase().includes(mail.toLowerCase()) ? mail.toLowerCase() : null,
    conditions, unopened, dateDoubt: closes ? laterDeadline(text, closes.date) : null, readAt: today,
  } };
}
/** The second reading of the page: adds rules that were missed (each with its passage), takes away what the page does not say. */
export function applySweep(call: Call, sweep: z.infer<typeof SweepSchema>, docs: PageDoc[]): Call {
  const text = docs.map(d => d.text).join('\n'), wrong = new Set(sweep.wrong.map(w => w.id));
  const kept = call.conditions.filter(c => !wrong.has(c.id)), seen = kept.map(c => plain(c.quote));
  const more = sweep.missed.filter(m => isIn(m.quote, text) && !seen.some(q => q.includes(plain(m.quote)) || plain(m.quote).includes(q)));
  let n = call.conditions.length;
  const out: Call = { ...call, conditions: [...kept, ...more.map(m => ({ id: `R${++n}`, kind: m.kind, topic: m.topic, ask: m.ask.trim(), pt: m.pt.trim(), en: m.en.trim(), quote: cut(m.quote.trim(), 500) }))] };
  for (const k of SAID) if (wrong.has(k)) out[k] = null;
  if (wrong.has('closes')) out.closes = null;
  return out;
}

/** The rule that keeps the whole network out, when the city decides it. */
export function keptOut(raw: z.infer<typeof MatchSchema>, call: Call): string | null {
  return (raw.everyone ?? []).find(e => e.state === 'fails' && CITY_FACTS.some(f => f.id === e.fact) && call.conditions.some(c => c.id === e.condition))?.condition ?? null;
}
/** What the model answered for each group. A yes or a no without a fact of theirs behind it is a question; a rule left out is a question. */
export function verifyMatches(raw: z.infer<typeof MatchSchema>, call: Call, sheets: OrgSheet[]): Match[] {
  const city = new Map((raw.everyone ?? []).filter(e => CITY_FACTS.some(f => f.id === e.fact)).map(e => [e.condition, { state: e.state, fact: CITY_FACTS.find(f => f.id === e.fact)!.text }] as const));
  // A rule about territory, money, registration or accounts is never evident, whatever the model says.
  const evident = new Set((raw.evident ?? []).filter(id => call.conditions.some(c => c.id === id && ['who', 'other', 'theme'].includes(c.topic))));
  return sheets.map((o, i) => {
    const m = raw.groups.find(g => g.org === `O${i + 1}`), facts = new Map([...CITY_FACTS, ...o.facts].map(f => [f.id, f.text] as const));
    const fact = m?.fact && facts.get(m.fact) || null;
    const answers = call.conditions.map((c): Answer => {
      const a = m?.answers.find(x => x.condition === c.id), f = a?.fact ? facts.get(a.fact) ?? null : null;
      const own = !!f && !CITY_FACTS.some(x => x.text === f), all = city.get(c.id);
      // The city answers for everybody, unless this group told of work somewhere else.
      if (all && !(own && a!.state !== 'ask')) return { condition: c.id, ...all };
      if (evident.has(c.id) && a?.state !== 'fails') return { condition: c.id, state: 'ok', fact: null };
      return a && a.state !== 'ask' && f ? { condition: c.id, state: a.state, fact: f } : { condition: c.id, state: 'ask', fact: null };
    });
    return { memberId: o.memberId, orgName: o.orgName, fits: !!m?.fits && !!fact, why: fact ? m?.why ?? null : null, fact, answers, clash: m?.clash ? facts.get(m.clash) ?? null : null, first: (m?.first ?? []).slice(0, 3) };
  });
}
/** The second reader of the matches. It may only turn an answer into a question, or a match into none. */
export function applyMatchCheck(matches: Match[], check: z.infer<typeof MatchCheckSchema>): Match[] {
  return matches.map((m, i) => {
    const w = check.wrong.filter(x => x.org === `O${i + 1}`);
    if (!w.length) return m;
    const ids = new Set(w.map(x => x.condition).filter(Boolean));
    return { ...m, ...(w.some(x => !x.condition) ? { fits: false } : {}), answers: m.answers.map(a => (ids.has(a.condition) && a.fact && !CITY_FACTS.some(f => f.text === a.fact) ? { ...a, state: 'ask' as const, fact: null } : a)) };
  });
}

// ---- what the page shows ---------------------------------------------------

export type Shelf = 'now' | 'door' | 'later' | 'closed';
/** Where a call stands on the day it is looked at: yesterday's "open" closes by itself. */
export function shelfOf(c: Call, today: string): Shelf {
  const last = c.dateDoubt && c.dateDoubt > (c.closes?.date ?? '') ? c.dateDoubt : c.closes?.date;
  if (last && last < today) return 'closed';
  if (c.opens && c.opens.date > today) return 'later';
  if (c.kind === 'recognition') return 'door';
  // No date and no word that it receives requests all year: we do not know that it is open.
  return last || c.rolling ? 'now' : 'closed';
}
/** Linked to the call and no rule fails: whoever is here has questions and a message, however weak the link. Code decides it, not the model. */
export const canTry = (m: Match) => (m.fits || !!m.why) && !m.answers.some(a => a.state === 'fails');
export const daysLeft = (date: string, today: string) => Math.round((Date.parse(date) - Date.parse(today)) / 86_400_000);

export interface OpportunityGroup { memberId: string; orgName: string; why: string; /** A link we trust less. A label and nothing more: it has the same questions and message. */ weaker: boolean; ask: string[]; clash: string | null; message: string }
export interface OpportunityCard {
  id: string; url: string; title: string; funder: string; shelf: Shelf; door: boolean; closes: string | null; when: string; daysLeft: number | null; dateDoubt: string | null;
  amount: string | null; places: string | null; paysFor: string | null; notFor: string | null; how: string | null; brings: string | null; payout: string | null; again: string | null; help: string | null; unseen: string | null; contact: string | null;
  groups: OpportunityGroup[]; /** Linked, but a rule keeps them out by themselves: which one. */ cannot: Array<{ orgName: string; why: string }>; rules: Array<{ text: string; quote: string }>; unopened: string[]; decision: Decision | null; readAt: string;
}
export interface OpportunitiesView {
  at: string | null; running: boolean; failed: boolean; stale: boolean; pages: number;
  now: OpportunityCard[]; more: OpportunityCard[]; doors: OpportunityCard[]; later: OpportunityCard[]; aside: OpportunityCard[];
  no: Array<{ id: string; title: string; url: string; why: string }>; unread: Array<{ title: string; url: string }>;
}
const stop = (s: string) => (/[.!?…]$/.test(s.trim()) ? s.trim() : `${s.trim()}.`);
const low = (s: string) => (/^[A-ZÀ-Ú][a-zà-ú]/.test(s) ? s[0].toLowerCase() + s.slice(1) : s);
/** The label already says "pays": "Paga: Paga a equipe" is how it came out. */
const unpaid = (s: string) => s.trim().replace(/^((ele )?pagam?|(it )?pays( for)?):? /i, '');
const up = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
export const dayText = (d: string, lang: Lang) => new Date(`${d}T12:00:00Z`).toLocaleDateString(lang === 'pt' ? 'pt-BR' : 'en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

/** First the rules likeliest to be a no for this group, as the matching said; then by what most often decides. */
const WEIGHT: Record<Condition['topic'], number> = { territory: 0, theme: 1, cnpj: 2, years: 3, budget: 4, accounts: 5, papers: 6, other: 7, who: 8 };
export function questionsFor(c: Call, m: Match): string[] {
  const open = new Set(m.answers.filter(a => a.state === 'ask').map(a => a.condition));
  const at = (id: string) => { const i = m.first?.indexOf(id) ?? -1; return i < 0 ? 9 : i; };
  return c.conditions.filter(x => open.has(x.id) && x.ask).sort((a, b) => at(a.id) - at(b.id) || WEIGHT[a.topic] - WEIGHT[b.topic] || (a.kind === b.kind ? 0 : a.kind === 'excludes' ? 1 : -1)).map(x => x.ask);
}
/** Ready to send, in the network's Portuguese. It asks; it never says they will get it. */
const firstOf = (x: string) => x.split(/(?<=[.!?])\s+(?=[A-ZÀ-Ú])/)[0];
export function messageTo(c: Call, m: Match): string {
  const q = questionsFor(c, m).slice(0, 3), door = c.kind === 'recognition', from = c.funder.split(/, | com | – | \(/)[0];
  const until = c.closes ? `As inscrições vão até ${dayText(c.closes.date, 'pt')}${c.closes.time ? `, ${c.closes.time}` : ''}.` : c.rolling ? 'Recebe pedidos o ano todo.' : `A página não diz até quando recebe inscrições${c.published ? `, e é de ${dayText(c.published, 'pt')}` : ''}.`;
  return [`Oi! Encontramos um ${door ? 'cadastro' : 'edital'} que talvez sirva para vocês: ${c.title} (${from}).`,
    // What it costs them comes before what it gives, and never shortened: the sentence cut could be the one that says what they lose.
    c.brings ? `Antes de tudo, o grupo precisa: ${stop(low(c.brings.pt))}` : '',
    [c.paysFor && `${door ? 'Para que serve' : 'O que paga'}: ${stop(low(door ? unpaid(c.paysFor.pt) : firstOf(unpaid(c.paysFor.pt))))}`, door && 'É um cadastro: ele não dá dinheiro na hora.', !c.brings && c.amount && `Valor: ${stop(low(firstOf(c.amount.pt)))}`, c.payout && `Quando o dinheiro chega: ${stop(low(c.payout.pt))}`, c.help && `Ajuda para se inscrever: ${stop(low(firstOf(c.help.pt)))}`].filter(Boolean).join('\n'),
    // The next round beside the deadline: whoever cannot make this one has not lost it.
    [until, c.again && `Haverá outra rodada: ${stop(low(firstOf(c.again.pt)))}`].filter(Boolean).join(' '),
    q.length ? `Antes de vocês gastarem tempo com isso, precisamos saber:\n${q.map(x => `• ${x}`).join('\n')}` : '',
    'Faz sentido para vocês? Se não fizer, tudo bem.', c.url].filter(Boolean).join('\n\n');
}

export function opportunitiesView(look: StoredLook | null | undefined, decisions: Record<string, Decision>, today: string, lang: Lang, state: { running: boolean; failed: boolean }): OpportunitiesView {
  const view: OpportunitiesView = { at: look?.at ?? null, ...state, stale: !!look && daysLeft(today, look.at.slice(0, 10)) > 30, pages: look?.pages ?? 0, now: [], more: [], doors: [], later: [], aside: [], no: [], unread: look?.unread ?? [] };
  for (const { call: c, matches, out } of look?.findings ?? []) {
    const shelf = shelfOf(c, today), can = matches.filter(canTry).sort((a, b) => Number(b.fits) - Number(a.fits)), decision = decisions[c.id] ?? null;
    // Only weak links to something already closed: nothing to do with it.
    if (!can.length || (shelf === 'closed' && !can[0].fits)) {
      const rule = c.conditions.find(r => r.id === out);
      if (shelf !== 'closed') view.no.push({ id: c.id, title: c.title, url: c.url, why: rule ? stop(rule[lang]) : lang === 'pt' ? 'Não achamos ligação com o que as organizações contaram que querem.' : 'We found no link with what the groups told us they want.' });
      continue;
    }
    const s = (x: Both | null) => (x ? stop(x[lang]) : null), last = c.closes?.date ?? null, pt = lang === 'pt';
    const card: OpportunityCard = {
      id: c.id, url: c.url, title: c.title, funder: c.funder, shelf, door: c.kind === 'recognition', closes: last, daysLeft: last && last >= today ? daysLeft(last, today) : null, dateDoubt: c.dateDoubt ? dayText(c.dateDoubt, lang) : null,
      when: shelf === 'closed' ? (last ? (pt ? `Fechou em ${dayText(last, lang)}` : `Closed on ${dayText(last, lang)}`) : pt ? 'A página não diz se está aberto' : 'The page does not say whether it is open')
        : shelf === 'later' ? (pt ? `Abre em ${dayText(c.opens!.date, lang)}` : `Opens on ${dayText(c.opens!.date, lang)}`)
          : last ? `${pt ? 'Até' : 'Until'} ${dayText(last, lang)}${c.closes!.time ? `, ${c.closes!.time}` : ''}`
            // Said only when the page says it. It was written here for every call without a date (31 Dec 2026).
            : c.rolling ? (pt ? 'Recebe pedidos o ano todo' : 'Open all year')
              : (pt ? 'A página não diz até quando' : 'The page does not say until when') + (c.published ? (pt ? `, e é de ${dayText(c.published, lang)}` : `, and is from ${dayText(c.published, lang)}`) : ''),
      amount: s(c.amount), places: s(c.places), paysFor: c.paysFor && stop(up(unpaid(c.paysFor[lang]))), notFor: s(c.notFor), how: s(c.how), brings: s(c.brings), payout: s(c.payout), again: s(c.again), help: s(c.help), unseen: s(c.unseen), contact: c.contact,
      groups: can.map(m => ({ memberId: m.memberId, orgName: m.orgName, why: m.why ? stop(m.why[lang]) : '', weaker: !m.fits, ask: questionsFor(c, m), clash: m.clash, message: messageTo(c, m) })),
      cannot: matches.filter(m => m.why && !canTry(m)).map(m => ({ orgName: m.orgName, why: stop(c.conditions.find(r => m.answers.some(a => a.condition === r.id && a.state === 'fails'))![lang]) })),
      rules: c.conditions.map(r => ({ text: stop(r[lang]), quote: r.quote })), unopened: c.unopened, decision, readAt: c.readAt,
    };
    if (decision?.is === 'aside') view.aside.push(card);
    else if (shelf === 'now') view.now.push(card);
    else if (shelf === 'door') view.doors.push(card);
    else view.later.push(card);
  }
  // By date and nothing else: we do not say which one is best. What the coordination chose stays on top.
  const byDate = (a: OpportunityCard, b: OpportunityCard) => Number(b.decision?.is === 'going') - Number(a.decision?.is === 'going') || (a.closes ?? '9999').localeCompare(b.closes ?? '9999') || a.title.localeCompare(b.title);
  for (const k of ['now', 'doors', 'later', 'aside'] as const) view[k].sort(byDate);
  // At most three in front, and none there on weak links alone.
  const front = view.now.filter(c => c.groups.some(g => !g.weaker)).slice(0, 3);
  view.more = view.now.filter(c => !front.includes(c)); view.now = front;
  return view;
}
