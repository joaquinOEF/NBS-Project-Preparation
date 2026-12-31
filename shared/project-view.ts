// ============================================================================
// ONE PROJECT, AS A COORDINATOR READS IT — who, why, where, money, next step
// ============================================================================
// docs/projects.md → "The Projects page". Every sentence here is built from the
// records by rules: no model, no score, no order of merit between projects.
//
//   · What people want is THEIR words, or what they chose; a solution the
//     technical visit indicated is said to be the visit's until they confirm it.
//   · What the place needs is an OFFICIAL reading with its source. When the
//     official map says "low" and the organisation is worried, both are said.
//   · Money asked for in an application is asked for, never granted.
//   · One next step: the first question nobody has answered yet, worded so it
//     can be sent as it is.
//   · The text for a funder or the city shows everything; the page says who has
//     not said yet that it may be shared, before anybody sends it.
//   · A size counts only for the work it was said about.
// ============================================================================

import type { HazardKey } from './site-knowledge';

export type Lang = 'pt' | 'en';
type Range = { low: number; high: number };

/** Whether an organisation is fine with its project being shown to funders and the city, as the coordination noted it. */
export interface OrgConsent { ok: boolean; by: string; at: string }
export type Consents = Record<string, OrgConsent>;

export interface OfficialReading {
  hazard: HazardKey;
  /** 0–4; 3 and up reads as high. */
  level: number;
  /** "Alta suscetibilidade a inundação" */
  text: string;
  /** The same, as one would say it to a neighbour. */
  plain: string;
  source: string;
}
export interface RiskSector {
  /** "enxurrada" */
  kind: string;
  /** "alto" */
  degree: string;
  metres: number;
  people: number | null;
  /** "maio de 2022" */
  when: string;
  source: string;
  geometry: unknown;
}

/** An answer the coordination noted on the project's page: what they said, who said it and when. The organisation's own record always wins. */
export interface NotedAnswer { answer: 'yes' | 'other' | 'said' | 'unsure'; words: string; who: string; about?: string; /** The solution of the catalogue they named instead. */ pick?: string; by: string; at: string }
export type NotedAnswers = Partial<Record<QuestionId, NotedAnswer>>;

export interface OrgFacts {
  memberId: string;
  orgName: string;
  bairro: string;
  /** First name of the person who answers for the organisation. */
  contact: string | null;
  /** The name on the platform's record, when they said another one is right. */
  nameOnRecord?: string;
  phase: number;
  lat?: number;
  lng?: number;
  siteName: string | null;
  /** What happens in the place, in their own words, cleaned of speech noise and cut at a sentence. */
  words: { text: string; notedByCoordination: boolean; /** Not their exact words: the assistant's summary of what they told. Never between quotation marks. */ retold?: boolean; /** The question it answers, when it reads oddly without it. */ asked?: string | null; /** The street it is about, when the place on record is another one. */ street?: string | null; /** In their language, while the page is read in the other one. */ original?: boolean } | null;
  /** What they want to see change, in their own words. */
  wish: { /** The place it was said about, when that is not the place on record now. */ street?: string | null; text: string; notedByCoordination: boolean; retold?: boolean; original?: boolean } | null;
  /** They said "not for us" to this solution in the workshop, before saying yes. */
  doubted?: boolean;
  solution: { id: string; label: string; by: 'visita' | 'organizacao' | 'coordenacao' | 'teste'; confirmed: boolean; /** They said it, and the coordination wrote it down. */ noted: boolean; /** What they want built, as they told it, with its conditions; `kind` is then the catalogue's closest name. */ wants?: string | null; wantsYou?: string | null; kind?: string; /** They compared it with something they know: the number is ours. */ band?: string | null; size: string | null; /** Who the size comes from. 'checked' = a file of theirs, and they confirmed it. */ sizeFrom: 'visit' | 'org' | 'file' | 'checked' | null; plain: string | null; /** The catalogue's own description, for a document. */ what: string | null } | null;
  /** Other solutions they said made sense, in the workshop, each with the size and price it was tried at. */
  liked: Array<{ id: string; label: string; band?: string | null; size: string | null; plain: string | null; what: string | null; budget: Range | null }>;
  /** What the technical visit suggested, when it is not what they chose. */
  visitSaid: string | null;
  /** A size they gave for something else: worth knowing, never this work's. */
  otherSize: { size: string; about: string; band?: string | null } | null;
  /** The neighbourhood on record, when the pin falls in another one. */
  pinIn: string | null;
  /** What they answered when asked to compare their place with the rest of the neighbourhood, where it was not "the same". Never an opinion on the reading at the point. */
  checks: Partial<Record<HazardKey, 'worse' | 'less'>>;
  /** What they want to see change, in the words of the options they picked. */
  changes: string[];
  cnpj: boolean | null;
  /** The platform's estimate: "2 a 6 meses", and why. null = nothing to say yet. */
  start: { label: string; why: string[] } | null;
  noted: NotedAnswers;
  /** null = no place on the map, so there is nothing to read. */
  official: OfficialReading[] | null;
  sectors: RiskSector[];
  worries: HazardKey[];
  budget: Range | null;
  outside: Array<'obra' | 'estudos' | 'manutencao'>;
  /** Where a funding application counts on them: their part, and what another of its files says instead. */
  calls: Array<{ label: string; title: string; asked: Range | null; /** Where the application says the work is. */ place?: string | null; elsewhere: number | null; /** What it asks for that the catalogue knows, with its size and amount there. */ parts: Array<{ solutionId: string; name: string; size: string | null; amount: number | null }> }>;
  tenure: { id: string; label: string; /** Read from what they told, not a coded answer. */ said?: boolean } | null;
  /** Land and care as they answered for another place, before the coordination moved it. */
  before?: string[] | null;
  /** The same answers one by one, to be shown with the question whether they hold for the place as it is now. */
  earlierSaid?: { land: string | null; care: string | null; people: string | null; change: string | null } | null;
  /** What is still to be solved before the work, as they or a file of theirs say. */
  pending?: string[];
  /** The number of an earlier workshop, when later they said the size changed and they do not know it yet. */
  droppedSize?: string | null;
  /** Whether the idea still holds after the coordination moved the place: nobody asked yet. */
  ideaOpen?: boolean;
  /** What the coordination wrote when it moved the place. */
  moveNote?: string | null;
  /** The same facts said to them, for the page that goes back. */
  you?: { landAsk?: string | null; careAsk?: string | null; land: string | null; care: string | null; people: string | null; city: string | null; watch: string[] };
  /** They wrote another address than the one on record: asked, never swapped in silence. */
  addressSaid?: string | null;
  /** Where it will be, as they answered it to the coordination. */
  placeSaid?: string | null;
  /** What they told us they want, while the solution on record is still somebody else's suggestion. */
  ownIdea?: { text: string; you: string } | null;
  /** What they are waiting for from the coordination, or want to see before they approve. */
  awaiting?: { text: string; you: string } | null;
  /** A danger to people that is there today, as they or a file describe it. */
  urgent?: { text: string; you: string; file: string | null } | null;
  /** Facts that show the problem: a measure, a date, a loss. */
  evidence?: string[];
  /** The nearest mapped area with the danger they told us about, a little further away: to check, never said to be theirs. */
  near?: (RiskSector & { hazard: HazardKey; sameStreet: boolean }) | null;
  /** A budget of their own for this work. */
  ownBudget?: { text: string; total: number | null; have: number | null; missing: number | null; file: string | null } | null;
  /** Who signs or holds the registration for them, when it is somebody else. */
  signer?: string | null;
  /** Where things stand with the city or another public body, a refusal as much as a yes. */
  city?: string | null;
  /** The same facts in the network's language, when the coordinator reads in another: messages are written from these. */
  inNet?: OrgFacts;
  /** Something else they also wished for, beside the solution chosen. */
  alsoWished?: string | null;
  /** What somebody must know before digging or writing the request, and the file it comes from. */
  watch?: Array<{ text: string; file: string | null }>;
  /** What they said about upkeep, when they also said it is not settled. */
  careSoFar?: string | null;
  /** The bank or shore is falling. */
  eroding?: boolean;
  /** Who is affected was written by the coordination. */
  peopleNoted?: boolean;
  care: { id: string; label: string } | null;
  people: string | null;
  partners: string | null;
  contribution: string | null;
  /** Asked, and they did not know: still open, never asked first. */
  unsure: QuestionId[];
  consent: OrgConsent | null;
}

export interface ProjectGroup {
  id: string;
  /** On the board, or created by hand. */
  from: 'board' | 'made';
  projectId?: string;
  title: string;
  /** The name is the platform's suggestion, nobody chose it yet. */
  suggested: boolean;
  memberIds: string[];
  why: string;
  /** The text about the group was written before what its organisations say now, so it is not shown. */
  oldText?: boolean;
  /** The record shows nothing these organisations share. */
  loose?: boolean;
  gains: string[];
  cautions: string[];
  /** The joint proposal the members closed, when they did: it replaces their own. */
  joint?: { label: string; budget: Range | null };
  plans: Array<{ orgName: string; title: string; passage: string }>;
  census: { text: string; source: string } | null;
}

export type QuestionId = 'solution' | 'confirm' | 'place' | 'land' | 'care' | 'people' | 'size' | 'consent' | 'ready';
/** Questions whose answer can be noted on the page. A place needs its point on the map. */
export const NOTABLE: QuestionId[] = ['solution', 'confirm', 'place', 'land', 'care', 'people', 'size'];
/** Which address is right can be written down; a place that is not on the map has to be put there. */
export const canNote = (q: QuestionId, o: Pick<OrgFacts, 'addressSaid'>) => NOTABLE.includes(q) && (q !== 'place' || !!o.addressSaid);
const ORDER: QuestionId[] = ['solution', 'confirm', 'place', 'land', 'care', 'people', 'size'];

const brl = (n: number, lang: Lang) => `R$ ${Math.round(n).toLocaleString(lang === 'pt' ? 'pt-BR' : 'en-US')}`;
export const money = (r: Range, lang: Lang) => (r.low === r.high ? brl(r.low, lang) : `${brl(r.low, lang)} ${lang === 'pt' ? 'a' : 'to'} ${brl(r.high, lang)}`);
/** Two amounts for one request: the files disagree, it is not a range. */
export const askedText = (r: Range, lang: Lang) => (r.low === r.high ? brl(r.low, lang) : `${brl(r.low, lang)} ${lang === 'pt' ? 'ou' : 'or'} ${brl(r.high, lang)}`);
const list = (xs: string[], lang: Lang) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} ${lang === 'pt' ? 'e' : 'and'} ${xs[xs.length - 1]}`);
const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);
/** After a colon: a sentence loses its capital only when it opens with an everyday word, so a name keeps its own. */
const after = (s: string) => (/^(os?|as?|um|uma|uns|umas|em|no|na|nos|nas|são|é|já|com|sem|quem|há|ainda|tê?m|contam|pediram|usam|desde|antes|depois|quase|dizem|também|só|segundo|ninguém|the|an|they|it|is|are|in|on|at|about|has|have|there|some|people|since|before|after|almost|only|nobody|according)\s/i.test(s) ? lower(s) : s);

/** The idea inside a sentence: the catalogue's name, or what they said, between quotes. */
const idea = (o: OrgFacts): string => (!o.solution ? '' : o.solution.id === 'outra' ? `“${o.solution.label}”` : lower(o.solution.label));
/** "jardins de chuva", "hortas urbanas": the name itself is plural. */
const plural = (label: string) => /^[A-Za-zÀ-ÿ]+s(\s|$)/.test(label);
/** Land the organisation neither owns nor holds an agreement for. */
export const LAND_OPEN = new Set([/* said of a place marked before */ 'earlier', 'public-informal', 'public-no-access', 'mixed']);

/** What this organisation has not answered yet, in the order it is worth asking. */
export function openQuestions(o: OrgFacts, joint = false): QuestionId[] {
  const open = new Set<QuestionId>();
  // A joint proposal is what they chose together: nobody is asked again what they want.
  if (!joint) {
    if (!o.solution) open.add('solution');
    else if (!o.solution.confirmed || o.ideaOpen) open.add('confirm');
  }
  if (o.lat == null || o.addressSaid) open.add('place');
  if (!o.tenure || LAND_OPEN.has(o.tenure.id)) open.add('land');
  if (!o.care) open.add('care');
  if (!o.people) open.add('people');
  if (!joint && o.solution && !o.solution.size) open.add('size');
  return ORDER.filter(q => open.has(q));
}

export interface NextStep { id: QuestionId; who: OrgFacts[] }
/** One next step for the project: the first open question, and everyone it is for. */
export function nextStep(orgs: OrgFacts[], joint = false): NextStep {
  const open = orgs.map(o => ({ o, qs: openQuestions(o, joint) }));
  for (const again of [false, true]) {
    for (const q of ORDER) {
      const who = open.filter(x => x.qs.includes(q) && x.o.unsure.includes(q) === again).map(x => x.o);
      if (who.length) return { id: q, who };
    }
  }
  const silent = orgs.filter(o => !mayShare(o));
  return silent.length ? { id: 'consent', who: silent } : { id: 'ready', who: [] };
}

/** The question, spoken to the organisation. */
export function questionText(q: QuestionId, o: OrgFacts, lang: Lang, /** The page already shows what we understood: only the question. */ short = false): string {
  const pt = lang === 'pt';
  const sol = idea(o);
  switch (q) {
    case 'solution': return pt ? 'Com o que vocês gostariam de começar?' : 'What would you like to start with?';
    case 'confirm':
      if (o.ideaOpen && o.solution?.confirmed) return pt ? `O lugar do projeto agora é ${o.siteName}. Ali a ideia ainda é ${sol}, ou é outra coisa?` : `The project’s place is now ${o.siteName}. Is the idea there still ${sol}, or something else?`;
      if (o.solution?.by === 'visita') return pt ? `Na visita, a equipe técnica indicou ${sol}. É isso que vocês querem, ou preferem começar por outra coisa?` : `At the visit, the technical team suggested ${sol}. Is that what you want, or would you rather start with something else?`;
      if (o.solution?.by === 'coordenacao') return pt ? `A coordenação anotou ${sol} como a ideia de vocês. É isso mesmo, ou preferem outra coisa?` : `The coordination noted ${sol} as your idea. Is that right, or would you prefer something else?`;
      return pt ? `No encontro, ${sol} ${plural(sol) ? 'fizeram' : 'fez'} sentido para vocês. É por aí que querem começar, ou preferem outra coisa?` : `In the workshop, ${sol} made sense to you. Is that where you want to start, or would you prefer something else?`;
    case 'place': if (o.addressSaid) return pt ? `Vocês escreveram que o endereço certo é ${o.addressSaid}, e no mapa o lugar está em ${o.siteName}. Onde vai ser o projeto?` : `You wrote that the right address is ${o.addressSaid}, and on the map the place is at ${o.siteName}. Where will the project be?`;
      return pt ? 'Onde seria? Pode ser um endereço ou um ponto de referência.' : 'Where would it be? An address or a landmark is enough.';
    case 'land': return o.before && !o.tenure
      ? (pt ? `Sobre a ${o.words?.street} vocês já contaram. E em ${o.siteName}: de quem é o terreno, e quem pode autorizar o uso?` : `You told us about ${o.words?.street}. And at ${o.siteName}: who owns the land, and who can authorise its use?`)
      : o.tenure?.said ? (pt ? `Sobre o terreno${short ? '' : `, entendemos: ${stop(o.you?.land ?? o.tenure.label)}`} ${o.you?.landAsk ?? 'Mudou alguma coisa, ou já existe algum papel novo?'}` : `About the land${short ? '' : `, we understood: ${stop(o.you?.land ?? o.tenure.label)}`} ${o.you?.landAsk ?? 'Has anything changed, or is there a new paper?'}`).replace(/^(Sobre o terreno|About the land) (?=\S)/, '$1: ')
      : o.tenure?.id === 'mixed'
      ? (pt ? 'De quem é o terreno? Se não tiverem certeza, quem poderia dizer?' : 'Who owns the land? If you are not sure, who could tell us?')
      : o.tenure
        ? /prefeitura/i.test(o.partners ?? '') && o.tenure.id !== 'public-no-access' ? (pt ? 'Vocês também contaram que têm parceria com a prefeitura. Existe algum papel dessa parceria, para o uso do lugar?' : 'You told us you work with the city. Is there any paper about that, for using the place?')
        : (pt ? 'O lugar é público. Já existe algum papel ou conversa com a prefeitura sobre o uso?' : 'The place is public. Is there any paper or conversation with the city about using it?')
        : (pt ? 'De quem é o terreno, e quem pode autorizar o uso?' : 'Who owns the land, and who can authorise its use?');
    case 'care': if (!o.careSoFar && heldBack(o, 'care', lang)) return heldBack(o, 'care', lang)!;
      return o.careSoFar ? (pt ? `Sobre quem cuida${short ? '' : `, entendemos: ${stop(o.you?.care ?? o.careSoFar)}`} ${o.you?.careAsk ?? 'O que ainda falta combinar?'}` : `About who looks after it${short ? '' : `, we understood: ${stop(o.you?.care ?? o.careSoFar)}`} ${o.you?.careAsk ?? 'What is still to be agreed?'}`).replace(/^(Sobre quem cuida|About who looks after it) (?=\S)/, '$1: ') : pt ? 'Depois de pronto, quem cuidaria?' : 'Once it is built, who would look after it?';
    case 'people': return heldBack(o, 'people', lang) ?? (pt ? 'Quem mais sente esse problema aí, e quantas famílias são, mais ou menos?' : 'Who is most affected by this problem there, and roughly how many families?');
    case 'size': return pt ? `Que tamanho teria${sol && o.solution!.id !== 'outra' ? ` (${sol})` : ''}, mais ou menos? Pode ser em passos, ou comparando com uma sala ou uma quadra.` : 'Roughly how big would it be? In steps, or compared with a room or a sports court.';
    case 'consent': return pt ? 'Podemos mostrar o projeto de vocês para quem financia e para a prefeitura? Se preferirem deixar algo de fora, é só dizer.' : 'May we show your project to funders and to the city? If you would rather leave something out, just say so.';
    default: return '';
  }
}

/** What the platform knows already, so nobody is asked as if they had said nothing. */
function recap(o: OrgFacts, lang: Lang): string {
  const pt = lang === 'pt';
  // What they want in their own terms comes before anybody's suggestion.
  if (o.ownIdea) return stop(o.ownIdea.you);
  const worry = o.worries.length ? list(o.worries.map(h => HAZARD[h].worry[lang]), lang) : '';
  if (o.solution?.confirmed) {
    const own = o.solution.id === 'outra', what = own ? (pt ? `disseram: ${idea(o)}` : `said: ${idea(o)}`) : pt ? `querem ${idea(o)}` : `want ${idea(o)}`;
    return worry ? (pt ? `Vocês contaram que se preocupam com ${worry} aí${own ? ', e' : ', e que'} ${what}.` : `You told us you worry about ${worry} there, and ${own ? 'you ' : 'that you '}${what}.`) : (pt ? `Vocês ${own ? '' : 'contaram que '}${what}.` : `You ${own ? '' : 'told us you '}${what}.`);
  }
  const liked = o.liked.length ? list(o.liked.map(l => lower(l.label)), lang) : '';
  if (worry && liked) return pt ? `Vocês contaram que se preocupam com ${worry}, e que ${liked} ${o.liked.length > 1 || plural(o.liked[0].label) ? 'fizeram' : 'fez'} sentido aí.` : `You told us you worry about ${worry}, and that ${liked} made sense there.`;
  if (worry) return pt ? `Vocês contaram que se preocupam com ${worry} aí.` : `You told us you worry about ${worry} there.`;
  return '';
}
/** A message ready to send. Always the network's language, whatever the coordinator reads. */
export function messageFor(q: QuestionId, about: OrgFacts, lang: Lang): string {
  const o = about.inNet ?? about;
  const pt = lang === 'pt';
  const hi = `${o.contact ? (pt ? `Oi, ${o.contact}!` : `Hi ${o.contact}!`) : (pt ? 'Oi, pessoal!' : 'Hi everyone!')} ${pt ? `Estamos preparando o projeto de vocês (${o.orgName}).` : `We are preparing your project (${o.orgName}).`}`;
  const what = q === 'confirm' && o.solution?.plain ? `${o.solution.label}: ${o.solution.plain}` : q === 'consent' ? (pt ? `O texto diz o nome de vocês, o lugar${o.solution ? `, a ideia (${idea(o)})` : ''} e o que vocês nos contaram.` : `The text gives your name, the place${o.solution ? `, the idea (${idea(o)})` : ''} and what you told us.`) : '';
  const danger = o.urgent ? (pt ? `Antes de tudo: ${told(stop(o.urgent.you))} A Defesa Civil já viu? Se a terra ou a parede se mexer, saiam e liguem 199.` : `Before anything else: ${told(stop(o.urgent.you))} Has Civil Defence seen it? If the ground or the wall moves, leave and call 199.`) : '';
  return [hi, danger, o.awaiting && !mayShare(o) ? `${pt ? 'Também lemos o que vocês esperam de nós' : 'We also read what you are waiting for from us'}: ${told(stop(o.awaiting.you))}` : '', [recap(o, lang), questionText(q, o, lang)].filter(Boolean).join(' '), what, pt ? 'Pode responder por aqui, por texto ou áudio. Se ainda não souberem, tudo bem.' : 'You can answer here, by text or voice. If you do not know yet, that is fine.'].filter(Boolean).join('\n\n');
}

export const placeText = (o: OrgFacts): string => o.placeSaid ?? [o.siteName, o.siteName?.includes(o.bairro) ? '' : o.bairro].filter(Boolean).join(', ');
export const mayShare = (o: OrgFacts): boolean => !!o.consent?.ok;
/** Who still has to say that the project may be shown. A reminder, never a lock. */
export const toAsk = (orgs: OrgFacts[]): OrgFacts[] => orgs.filter(o => !mayShare(o));

// ── What the place needs ─────────────────────────────────────────────────────
const HAZARD: Record<HazardKey, { pt: string; en: string; worry: { pt: string; en: string } }> = {
  flood: { pt: 'inundação', en: 'flooding', worry: { pt: 'a água', en: 'water' } },
  heat: { pt: 'calor', en: 'heat', worry: { pt: 'o calor', en: 'heat' } },
  landslide: { pt: 'deslizamento', en: 'landslides', worry: { pt: 'a encosta', en: 'the slope' } },
};
/** One line for the card: which official risks are high, and at how many of the places. */
export function needLine(orgs: OrgFacts[], lang: Lang): { text: string; hazard: HazardKey | null } {
  const pt = lang === 'pt';
  const placed = orgs.filter(o => o.official);
  if (!placed.length) return { text: pt ? 'Falta marcar o lugar no mapa' : 'No place on the map yet', hazard: null };
  const parts: string[] = [];
  let first: HazardKey | null = null;
  for (const h of ['flood', 'landslide', 'heat'] as HazardKey[]) {
    const n = placed.filter(o => o.official!.some(r => r.hazard === h && r.level >= 3)).length;
    if (!n) continue;
    first ??= h;
    const where = placed.length === 1 ? '' : n === placed.length ? (pt ? ` nos ${n} lugares` : (n === 2 ? ' at both places' : ` at all ${n} places`)) : pt ? ` em ${n} de ${placed.length} lugares` : ` at ${n} of ${placed.length} places`;
    parts.push(`${{ flood: pt ? 'pode inundar' : 'can flood', landslide: pt ? 'a terra pode deslizar' : 'the ground can slide', heat: pt ? 'calor forte previsto para 2050' : 'strong heat expected by 2050' }[h]}${where}`);
  }
  // Inside is not beside, and one organisation's risk area never hides another's.
  for (const inside of [true, false]) {
    const kinds = Array.from(new Set(placed.flatMap(o => o.sectors.filter(x => (x.metres === 0) === inside).map(x => x.kind))));
    if (kinds.length) { parts.push(pt ? `${inside ? 'dentro' : 'ao lado'} de área de risco de ${list(kinds, lang)}` : `${inside ? 'inside' : 'next to'} a mapped ${list(kinds, lang)} risk area`); first ??= 'flood'; }
  }
  if (parts.length) return { text: `${pt ? 'Nos mapas oficiais:' : 'On the official maps:'} ${parts.join('; ')}`, hazard: first };
  return { text: pt ? 'Nenhum mapa oficial marca nível alto aqui' : 'No official map marks a high level here', hazard: null };
}
/** Where what they live and what the official map says differ: said, so somebody looks at the place. */
export function mapDiffers(o: OrgFacts, lang: Lang): string[] {
  const pt = lang === 'pt';
  const out: string[] = [];
  for (const h of ['flood', 'landslide', 'heat'] as HazardKey[]) {
    const r = o.official?.find(x => x.hazard === h);
    if (!r) continue;
    const what = HAZARD[h].worry[lang];
    // The survey drew this danger close by: that is what to look at, not the level at one point.
    if (o.near?.hazard === h && r.level <= 1) { out.push(`${o.orgName}: ${after(nearText(o.near, lang))}. ${pt ? 'No ponto, o mapa de suscetibilidade marca nível baixo.' : 'At the point itself, the susceptibility map marks a low level.'}`); continue; }
    // They were asked about the neighbourhood's average. It only differs from the map when the two point opposite ways.
    if (o.checks[h] === 'worse' && r.level <= 1) out.push(pt ? `${o.orgName} disse que ali o problema com ${what} é maior que a média do bairro, e o mapa oficial marca nível baixo no ponto. Vale conferir no local.` : `${o.orgName} said the problem with ${what} is bigger there than the neighbourhood’s average, and the official map marks a low level at the point. Worth checking on site.`);
    else if (o.checks[h] === 'less' && r.level >= 3) out.push(pt ? `${o.orgName} disse que ali o problema com ${what} é menor que a média do bairro, e o mapa oficial marca nível alto no ponto. Vale conferir no local.` : `${o.orgName} said the problem with ${what} is smaller there than the neighbourhood’s average, and the official map marks a high level at the point. Worth checking on site.`);
    else if (o.checks[h] === 'less') continue;
    else if (o.worries.includes(h) && r.level <= 1 && !(h === 'flood' && o.sectors.length)) out.push(h === 'flood'
      ? (pt ? `${o.orgName} se preocupa com a água, e o mapa oficial de inundação marca nível baixo no ponto. Esse mapa é de rio e arroio que sobem, não de chuva que se acumula. Vale conferir no local.` : `${o.orgName} worries about water, and the official flood map marks a low level at the point. That map shows rivers and streams rising, not rain that gathers. Worth checking on site.`)
      : pt ? `${o.orgName} se preocupa com ${what}, e o mapa oficial marca nível baixo no ponto. Vale conferir no local.` : `${o.orgName} worries about ${what}, and the official map marks a low level at the point. Worth checking on site.`);
  }
  if (o.doubted && o.solution?.confirmed) out.push(pt ? `${o.orgName} disse no encontro que ${lower(o.solution.kind ?? o.solution.label)} não ${plural(o.solution.kind ?? o.solution.label) ? 'eram' : 'era'} para eles, e depois confirmou. Perguntem o que mudou.` : `${o.orgName} said in the workshop that ${lower(o.solution.kind ?? o.solution.label)} was not for them, and later confirmed it. Ask what changed.`);
  if (o.addressSaid) out.push(pt ? `${o.orgName} escreveu que o endereço certo é ${o.addressSaid}, e no mapa o lugar está em ${o.siteName}. Perguntem qual vale.` : `${o.orgName} wrote that the right address is ${o.addressSaid}, and on the map the place is at ${o.siteName}. Ask which one holds.`);
  if (o.nameOnRecord) out.push(pt ? `${o.orgName} disse que este é o nome certo. No cadastro ainda está “${o.nameOnRecord}”.` : `${o.orgName} said this is the right name. The record still says “${o.nameOnRecord}”.`);
  if (o.before) out.push(pt ? `${o.orgName}: o que está respondido vale para a ${o.words?.street} (${lower(o.before.join('; '))}).${o.moveNote ? ` A coordenação anotou, ao mudar o lugar: “${o.moveNote}…”.` : ''} Perguntem de novo para o lugar de agora.` : `${o.orgName}: land and care were answered for ${o.words?.street} (${lower(o.before.join('; '))}). ${o.moveNote ? `The coordination noted when moving the place: “${o.moveNote}…”. ` : ''}Ask again for the place as it is now.`);
  if (o.droppedSize) out.push(pt ? `${o.orgName} testou com ${o.droppedSize} no encontro, e depois disse que o tamanho mudou e ainda não sabe qual é.` : `${o.orgName} tested it with ${o.droppedSize} in the workshop, then said the size changed and they do not know it yet.`);
  if (o.pinIn) out.push(pt ? `${o.orgName}: o ponto no mapa cai no bairro ${o.pinIn}, e o registro diz ${o.bairro}. Perguntem qual é.` : `${o.orgName}: the point on the map falls in ${o.pinIn}, and the record says ${o.bairro}. Ask them which it is.`);
  if (!o.before && o.words?.street && o.siteName) out.push(pt ? `${o.orgName}: o que contaram é sobre a ${o.words.street}, e o ponto no mapa está em ${o.siteName}. Perguntem se vale para os dois.` : `${o.orgName}: what they told us is about ${o.words.street}, and the point on the map is at ${o.siteName}. Ask whether it holds for both.`);
  return out;
}
/** What somebody must know before a call, a visit or a request: from what they told and sent, shown under their name. What public bodies answered stays here, never in the text for a funder. */
export function goodToKnow(o: OrgFacts, lang: Lang): string[] {
  const pt = lang === 'pt';
  return [
    ...(o.watch ?? []).map(w => `${stop(w.text)}${w.file ? ` (${w.file})` : ''}`),
    ...(o.ownBudget ? [`${pt ? 'Orçamento deles' : 'Their own budget'}: ${after(stop(o.ownBudget.text))}${o.ownBudget.file ? ` (${o.ownBudget.file})` : ''}`] : []),
    ...(o.signer ? [`${pt ? 'Quem assina por eles' : 'Who signs for them'}: ${after(stop(o.signer))}`] : []),
    ...(o.city ? [`${pt ? 'Com o poder público' : 'With public bodies'}: ${after(stop(o.city))}`] : []),
    // Their yes is ticked, and something else they asked for may still be open.
    ...(o.awaiting && mayShare(o) ? [`${pt ? 'Tinham pedido' : 'They had asked'}: ${told(stop(o.awaiting.text))}`] : []),
    ...(o.alsoWished ? [`${pt ? 'Também queriam' : 'They also wanted'}: ${after(stop(o.alsoWished))}`] : []),
  ];
}
/** What we are not sure of about them, asked on the page that goes back to them. */
export function doubts(o: OrgFacts, lang: Lang): string[] {
  const pt = lang === 'pt';
  return [
    ...(o.addressSaid ? [questionText('place', o, lang)] : []),
    ...(o.words?.street && o.siteName ? [pt ? `O que vocês contaram é sobre a ${o.words.street}, e o lugar anotado é ${o.siteName}. Vale para os dois?` : `What you told us is about ${o.words.street}, and the place we have is ${o.siteName}. Does it hold for both?`] : []),
    ...(o.pinIn ? [pt ? `Anotamos ${o.bairro}, mas o ponto que marcamos no mapa cai em ${o.pinIn}. Onde é?` : `We noted ${o.bairro}, but the point we marked on the map falls in ${o.pinIn}. Where is it?`] : []),
  ];
}
/** Water or slope: on the official map, or in what they told us. Then the Civil Defence line goes with their page. */
export const inDanger = (o: OrgFacts): boolean => o.sectors.length > 0 || (o.official ?? []).some(r => r.hazard !== 'heat' && r.level >= 3) || o.worries.some(h => h !== 'heat') || !!o.eroding || [o.words, o.wish].some(w => !!w && (HAPPENS.flood.test(w.text) || HAPPENS.landslide.test(w.text)));
export const sectorText = (s: RiskSector, lang: Lang): string => {
  const pt = lang === 'pt';
  const where = s.metres === 0 ? (pt ? 'Dentro de' : 'Inside') : (pt ? 'A menos de 100 m de' : 'Less than 100 m from');
  const people = s.people ? (pt ? `, com cerca de ${s.people.toLocaleString('pt-BR')} pessoas` : `, with about ${s.people.toLocaleString('en-US')} people`) : '';
  return pt ? `${where} uma área de risco ${s.degree} de ${s.kind}${people}` : `${where} a ${s.degree}-risk ${s.kind} area${people}`;
};

/** A sentence about them, put after a colon. */
export const told = (x: string): string => x.replace(/^(?:Quer|Pe[dç]|Voc|Só |H[áa] |There |They |You |Want|Ask)/, m => m.charAt(0).toLowerCase() + m.slice(1));
/** "Sobre a rua X, vocês contaram: … Vale aqui também?" An answer about the first place is never "we do not know". */
export function heldBack(o: OrgFacts, q: 'land' | 'care' | 'people', lang: Lang): string | null {
  const was = o.earlierSaid?.[q], street = o.words?.street;
  if (!was) return null;
  return lang === 'pt' ? `${street ? `Sobre a ${street}` : 'Sobre o lugar de antes'}, vocês contaram: ${stop(lower(was))} Vale aqui também?` : `About ${street ?? 'the first place'}, you told us: ${stop(lower(was))} Does it hold here too?`;
}
/** What they liked or wished besides the idea on the page: theirs, so it is on their page and in the text too. */
export function alsoTheirs(o: OrgFacts, lang: Lang, you = false): string {
  const pt = lang === 'pt', parts: string[] = [];
  if (o.liked.length) parts.push(`${pt ? `Também fez sentido para ${you ? 'vocês' : 'a organização'}` : `This also made sense to ${you ? 'you' : 'the organisation'}`}: ${stop(list(o.liked.map(l => lower(l.label)), lang))}`);
  if (o.alsoWished) parts.push(`${pt ? `${you ? 'Vocês também' : 'Também'} queriam` : `${you ? 'You' : 'They'} also wanted`}: ${stop(after(o.alsoWished))}`);
  return parts.join(' ');
}
/** "Na mesma rua, a cerca de 380 m, há uma área de risco alto de deslizamento. Falta conferir…" */
export function nearText(n: NonNullable<OrgFacts['near']>, lang: Lang): string {
  const m = Math.round(n.metres / 10) * 10;
  return lang === 'pt' ? `${n.sameStreet ? 'Na mesma rua, a' : 'A'} cerca de ${m} m, há uma área de risco ${n.degree} de ${n.kind}. Falta conferir se este lugar tem o mesmo problema`
    : `${n.sameStreet ? 'On the same street, about' : 'About'} ${m} m away, there is a ${n.degree}-risk ${n.kind} area. Whether this place has the same problem is still to be checked`;
}
/** What the official maps say about their place, told to them: first the danger they spoke of, then the rest. */
export function found(o: OrgFacts, lang: Lang): Array<{ text: string; source: string }> {
  const pt = lang === 'pt', high = (o.official ?? []).filter(r => r.level >= 3).sort((a, b) => Number(o.worries.includes(b.hazard)) - Number(o.worries.includes(a.hazard)));
  const low = (o.official ?? []).filter(r => r.level <= 1 && o.worries.includes(r.hazard) && !(r.hazard === 'flood' && o.sectors.length));
  const said = (r: OfficialReading) => (r.hazard === 'flood' ? (pt ? 'O mapa oficial de inundação marca nível baixo no ponto. Ele mostra rio e arroio que sobem, não chuva que se acumula: vocês conhecem melhor' : 'The official flood map marks a low level at the point. It shows rivers and streams rising, not rain that gathers: you know the place better')
    : pt ? `Sobre ${HAZARD[r.hazard].worry.pt}, o mapa oficial marca nível baixo no ponto. Vocês conhecem o lugar melhor do que o mapa` : `On ${HAZARD[r.hazard].worry.en}, the official map marks a low level at the point. You know the place better than the map does`);
  return [...o.sectors.map(s => ({ text: sectorText(s, lang), source: `${s.source}, ${s.when}` })), ...(o.near ? [{ text: nearText(o.near, lang), source: `${o.near.source}, ${o.near.when}` }] : []),
    ...high.filter(r => o.worries.includes(r.hazard)).map(r => ({ text: r.plain, source: r.source })), ...low.map(r => ({ text: said(r), source: r.source })), ...high.filter(r => !o.worries.includes(r.hazard)).map(r => ({ text: r.plain, source: r.source }))];
}

// ── What people want ─────────────────────────────────────────────────────────
export function wantLine(g: Pick<ProjectGroup, 'joint'>, orgs: OrgFacts[], lang: Lang): string {
  const pt = lang === 'pt';
  if (g.joint) return pt ? `Escolheram juntas: ${lower(g.joint.label)}` : `Chose together: ${lower(g.joint.label)}`;
  const known = orgs.filter(o => o.solution);
  if (!known.length) return pt ? 'Ainda não escolheram por onde começar' : 'They have not chosen where to start';
  // What they confirmed is named first; how many still have to say yes is part of the line.
  const labels = Array.from(new Set([...known.filter(o => o.solution!.confirmed), ...known.filter(o => !o.solution!.confirmed)].map(idea)));
  const shown = labels.length > 2 ? `${labels.slice(0, 2).join(', ')} ${pt ? `e mais ${labels.length - 2}` : `and ${labels.length - 2} more`}` : list(labels, lang);
  const wait = orgs.filter(o => !o.solution?.confirmed || o.ideaOpen).length;
  const tail = !wait ? '' : orgs.length === 1 ? (pt ? ' (falta confirmar)' : ' (to confirm)') : wait === orgs.length ? (pt ? ' (falta confirmar com todas)' : ' (all still to confirm)') : pt ? ` (falta confirmar com ${wait} de ${orgs.length})` : ` (${wait} of ${orgs.length} still to confirm)`;
  return shown.charAt(0).toUpperCase() + shown.slice(1) + tail;
}
/** Where the solution came from, said beside it: about them, or to them. */
export function solutionBy(o: OrgFacts, lang: Lang, you = false): string {
  const s = o.solution;
  if (!s) return '';
  const pt = lang === 'pt';
  const by = pt ? (you ? 'por vocês' : 'por eles') : you ? 'by you' : 'by them';
  const said = o.noted.confirm ?? o.noted.solution;
  if (s.confirmed && s.noted) return `${pt ? `dito ${by}` : `said ${by}`}${said?.who ? ` (${said.who})` : ''}${pt ? ', anotado pela coordenação' : ', noted by the coordination'}`;
  if (s.confirmed) return s.by === 'visita' ? (pt ? `indicado na visita, confirmado ${by}` : `suggested at the visit, confirmed ${by}`) : s.by === 'coordenacao' ? (pt ? 'anotado pela coordenação' : 'noted by the coordination') : (pt ? `escolhido ${by}` : `chosen ${by}`);
  return s.by === 'visita' ? (pt ? 'indicado na visita, falta confirmar' : 'suggested at the visit, to confirm') : s.by === 'coordenacao' ? (pt ? 'anotado pela coordenação, falta confirmar' : 'noted by the coordination, to confirm') : (pt ? 'fez sentido no encontro, falta confirmar' : 'made sense in the workshop, to confirm');
}
/** "100 m², dito por eles, a medir" */
export function sizeText(o: OrgFacts, lang: Lang, you = false): string | null {
  const s = o.solution, pt = lang === 'pt';
  if (!s?.size) return null;
  // A count is a count: there is nothing to measure in "1 cisterna".
  if (!/m²/.test(s.size) && s.sizeFrom === 'org') return `${s.size} (${pt ? `dito por ${you ? 'vocês' : 'eles'}` : `said by ${you ? 'you' : 'them'}`})`;
  if (s.band) return pt ? `cerca de ${s.size} (${you ? 'vocês compararam' : 'eles compararam'}: ${s.band}; a medir)` : `about ${s.size} (${you ? 'you' : 'they'} compared it: ${s.band}; to measure)`;
  const from = s.sizeFrom === 'checked' ? (pt ? `lido em um arquivo, confirmado por ${you ? 'vocês' : 'eles'}` : `read in a file, confirmed by ${you ? 'you' : 'them'}`) : s.sizeFrom === 'visit' ? (pt ? 'medido na visita' : 'measured at the visit') : s.sizeFrom === 'file' ? (pt ? 'lido em um arquivo, a conferir' : 'read in a file, to check') : pt ? `dito por ${you ? 'vocês' : 'eles'}, a medir` : `said by ${you ? 'you' : 'them'}, to measure`;
  return `${s.size} (${from})`;
}

/** "You told us", for the page that goes back to them: their words, or at least what they chose and what worries them. */
export function toldUs(o: OrgFacts, lang: Lang): string {
  const pt = lang === 'pt';
  if (o.words || o.wish) return [o.words, o.wish].filter(Boolean).map(w => (w!.retold ? `${pt ? 'Em resumo' : 'In short'}: ${w!.text}` : `“${w!.text}”`)).join(pt ? ' E sobre o que mudariam: ' : ' And on what you would change: ');
  const parts: string[] = [];
  if (o.worries.length) parts.push(pt ? `Que se preocupam com ${list(o.worries.map(h => HAZARD[h].worry.pt), lang)}` : `That you worry about ${list(o.worries.map(h => HAZARD[h].worry.en), lang)}`);
  if (o.solution?.confirmed) parts.push(pt ? `${parts.length ? 'e que' : 'Que'} querem ${idea(o)}` : `${parts.length ? 'and that' : 'That'} you want ${idea(o)}`);
  return parts.length ? `${parts.join(', ')}. ${pt ? 'Falta ouvir de vocês, com as suas palavras, o que acontece aí.' : 'We still need to hear, in your own words, what happens there.'}` : pt ? 'Ainda não temos nas palavras de vocês o que acontece aí.' : 'We do not have it in your words yet.';
}

// ── Money ────────────────────────────────────────────────────────────────────
export interface MoneyFacts {
  /** The platform's estimate over the members whose work has a size and a price. */
  estimate: Range | null;
  priced: OrgFacts[];
  unpriced: string[];
  /** Applications that already count on these organisations. */
  asked: Array<{ orgName: string; label: string; title: string; asked: Range | null; elsewhere: number | null }>;
  /** Something they confirmed they want, priced, small, and not in an application already: a first request. */
  first: { orgName: string; name: string; price: Range; /** What is missing from a budget of their own. */ own?: boolean } | null;
  /** Budgets the organisations made themselves, with what they already have. */
  own: Array<{ orgName: string; total: number; have: number; missing: number }>;
  /** Each part's price, and whose it is. */
  lines: Array<{ orgName: string; price: Range; own: boolean }>;
  /** Part of what these organisations want is outside the catalogue's kind of work, so outside its price. */
  more: string[];
  outside: Array<'obra' | 'estudos' | 'manutencao'>;
}
/** Under this it is a purchase, not a request; over it, not a small one. */
const SMALL = { low: 3_000, high: 60_000 };
/** Their own quote for the work comes before a price list. */
const priceOf = (o: OrgFacts): Range | null => (o.ownBudget?.total ? { low: o.ownBudget.total, high: o.ownBudget.total } : o.budget);
export function moneyFacts(g: Pick<ProjectGroup, 'joint'>, orgs: OrgFacts[]): MoneyFacts {
  const priced = g.joint ? [] : orgs.filter(o => priceOf(o));
  const estimate = g.joint ? g.joint.budget
    : priced.length ? { low: priced.reduce((s, o) => s + priceOf(o)!.low, 0), high: priced.reduce((s, o) => s + priceOf(o)!.high, 0) } : null;
  const small = priced.filter(o => o.budget && o.solution?.confirmed && o.budget!.high >= SMALL.low && o.budget!.high <= SMALL.high && !o.calls.some(c => c.parts.some(p => p.solutionId === o.solution!.id)))
    .sort((a, b) => a.budget!.high - b.budget!.high)[0];
  // What they already budgeted and partly have is nearer to a yes than anything priced from a list.
  const own = g.joint ? [] : orgs.flatMap(o => (o.ownBudget?.total && o.ownBudget.have && o.ownBudget.missing ? [{ orgName: o.orgName, total: o.ownBudget.total, have: o.ownBudget.have, missing: o.ownBudget.missing }] : []));
  const near = own.filter(x => x.missing >= SMALL.low && x.missing <= SMALL.high).sort((a, b) => a.missing - b.missing)[0];
  return {
    own, lines: priced.map(o => ({ orgName: o.orgName, price: priceOf(o)!, own: !!o.ownBudget?.total })), more: priced.filter(o => o.solution?.kind && !o.ownBudget?.total).map(o => o.orgName),
    estimate, priced,
    unpriced: g.joint ? [] : orgs.filter(o => !priceOf(o)).map(o => o.orgName),
    asked: orgs.flatMap(o => o.calls.map(c => ({ orgName: o.orgName, label: c.label, title: c.title, asked: c.asked, elsewhere: c.elsewhere }))),
    first: near ? { orgName: near.orgName, name: orgs.find(o => o.orgName === near.orgName)?.solution?.label ?? '', price: { low: near.missing, high: near.missing }, own: true } : small ? { orgName: small.orgName, name: small.solution!.label, price: small.budget! } : null,
    outside: Array.from(new Set(orgs.flatMap(o => o.outside))),
  };
}
/** The same work, asked for already in an application: the two sizes and amounts side by side, for the coordination. */
export function sameWork(o: OrgFacts, lang: Lang): string[] {
  const pt = lang === 'pt';
  return o.calls.flatMap(c => {
    const same = c.parts.filter(p => p.solutionId === o.solution?.id);
    if (!same.length) return [];
    const there = same.map(p => [p.name, p.size, p.amount != null ? brl(p.amount, lang) : null].filter(Boolean).join(', ')).join('; ');
    const apart = c.place && o.siteName && !c.place.includes(o.siteName) && !o.siteName.includes(c.place) ? (pt ? ` O lugar é outro: lá, ${c.place}; aqui, ${o.siteName}.` : ` The place differs: there, ${c.place}; here, ${o.siteName}.`) : '';
    const price = priceOf(o), here = [o.solution!.size, price ? money(price, lang) : null].filter(Boolean).join(', ');
    return [pt ? `${o.orgName}: esta obra já está no pedido ao ${c.label} (${there}).${here ? ` Aqui: ${here}.` : ''}${apart} Vale conferir antes de pedir de novo.` : `${o.orgName}: this work is already in the ${c.label} application (${there}).${here ? ` Here: ${here}.` : ''}${apart} Check before asking again.`];
  });
}
export function moneyLine(m: MoneyFacts, orgs: number, lang: Lang): string {
  const pt = lang === 'pt';
  const labels = Array.from(new Set(m.asked.map(a => a.label)));
  const inCall = new Set(m.asked.map(a => a.orgName)).size;
  const asked = !labels.length ? '' : orgs === 1 ? (pt ? ` Está na candidatura ${list(labels, lang)}.` : ` It is in the ${list(labels, lang)} application.`)
    : pt ? ` ${inCall === 1 ? 'Uma já está' : `${inCall} já estão`} na candidatura ${list(labels, lang)}.` : ` ${inCall === 1 ? 'One is' : `${inCall} are`} already in the ${list(labels, lang)} application.`;
  const est = m.estimate ? `${pt ? 'Estimativa:' : 'Estimate:'} ${money(m.estimate, lang)}${m.unpriced.length ? (pt ? `, com ${m.priced.length} de ${orgs} partes` : `, with ${m.priced.length} of ${orgs} parts`) : ''}.` : (pt ? 'Ainda sem preço.' : 'No price yet.');
  return est + asked;
}

// ── The text for a funder or the city ────────────────────────────────────────
/** `gap` = nobody answered it yet. */
export interface Seg { kind: 'text' | 'gap'; text: string }
export interface DraftBlock { title: string; paras: Seg[][] }

const T = (text: string): Seg => ({ kind: 'text', text });
const G = (text: string): Seg => ({ kind: 'gap', text });
const stop = (s: string) => (/[.!?…]$/.test(s) ? s : `${s}.`);

/** A gap is bracketed wherever the text goes. */
export const outText = (x: Seg): string => (x.kind === 'text' ? x.text : `[${x.text}]`);
/** Who wrote it down is the coordination's business, not the reader's. */
const clean = (x: string) => stop(x.replace(/ \((anotado pela coordenação|noted by the coordination)\)$/, ''));

/** A plan's passage goes to a funder only when it names the kind of work: nearness of subject is our reading, not the plan's. */
export function speaksOf(passage: string, label: string): boolean {
  const flat = (x: string) => x.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const name = flat(label), text = flat(passage);
  // "chuva" alone is any drainage paragraph: the pair of words is the solution.
  if (name.includes('chuva')) return name.includes('jardin') ? /jardi(m|ns) de chuva/.test(text) : text.includes('agua da chuva') || text.includes('cisterna');
  const words = name.split(/[^a-z]+/).filter(w => w.length > 4 && !/^(urban|comunit|natural|public)/.test(w));
  return words.some(w => text.includes(w.slice(0, 7).replace(/s$/, '')));
}
export function draftFor(g: ProjectGroup, orgs: OrgFacts[], lang: Lang): DraftBlock[] {
  const pt = lang === 'pt';
  const m = moneyFacts(g, orgs);
  const blocks: DraftBlock[] = [];
  blocks.push({ title: pt ? 'Quem propõe' : 'Who proposes it', paras: [
    orgs.flatMap((o, i) => [...(i ? [T(i === orgs.length - 1 ? (pt ? ' e ' : ' and ') : ', ')] : []), T(`${o.orgName}${o.cnpj ? (pt ? ' (tem CNPJ)' : ' (registered, CNPJ)') : o.signer ? ` (${after(o.signer.replace(/\.$/, ''))})` : ''}`)]),
    [G(pt ? 'quem assina o pedido e responde pelo dinheiro' : 'who signs the request and answers for the money')],
  ] });
  for (const [i, o] of Array.from(orgs.entries())) {
    const n = orgs.length > 1 ? (pt ? `Parte ${i + 1} de ${orgs.length}: ` : `Part ${i + 1} of ${orgs.length}: `) : '';
    const heading = pt ? 'o que as pessoas querem, e por que aqui' : 'what people want, and why here';
    const paras: Seg[][] = [];
    const cite = (w: { text: string; original?: boolean; retold?: boolean }) => `${w.retold ? `${pt ? 'Segundo a organização, em resumo' : 'As the organisation told us, in short'}: ${w.text}` : `“${w.text}”`}${w.original ? ' (original, in Portuguese)' : ''}`;
    paras.push(o.words ? [T(`${o.words.asked ? `${o.words.asked} ` : ''}${cite(o.words)}${o.words.street ? (pt ? ` (sobre a ${o.words.street})` : ` (about ${o.words.street})`) : ''}`)] : [G(pt ? 'uma frase deles: o que acontece aí' : 'a sentence of theirs: what happens there')]);
    if (o.wish) paras.push([T(`${pt ? (o.wish.retold ? 'O que querem mudar' : 'O que querem mudar, nas palavras deles') : o.wish.retold ? 'What they want to change' : 'What they want to change, in their words'}: ${cite(o.wish)}${o.wish.street ? (pt ? ` (sobre a ${o.wish.street})` : ` (about ${o.wish.street})`) : ''}`)]);
    if (o.evidence?.length) paras.push([T(`${pt ? 'O que mostra o problema, segundo a organização' : 'What shows the problem, as the organisation told us'}: ${o.evidence.map((e, i) => (i ? stop(e) : after(stop(e)))).join(' ')}`)]);
    if (o.ownIdea) paras.push([T(`${pt ? 'O que a organização contou' : 'What the organisation told us'}: ${told(stop(o.ownIdea.text))}`)]);
    if (o.solution) {
      const from = o.solution.sizeFrom === 'checked' ? (pt ? 'de documento da organização, confirmado por ela' : 'from a document of the organisation, confirmed by it') : o.solution.sizeFrom === 'visit' ? (pt ? 'medido na visita técnica' : 'measured at the technical visit') : o.solution.sizeFrom === 'file' ? (pt ? 'lido em documento, a conferir' : 'read in a document, to be checked') : pt ? 'informado pela organização' : 'as stated by the organisation';
      paras.push([T(`${o.solution.confirmed ? (pt ? 'O que querem fazer' : 'What they want to do') : (pt ? 'Ideia em conversa' : 'Idea being discussed')}: ${stop(idea(o) + (o.solution.size ? `, ${o.solution.band ? (pt ? 'cerca de ' : 'about ') : ''}${o.solution.size} (${o.solution.band ? (pt ? 'por comparação, a medir' : 'by comparison, to measure') : from})` : ''))}${o.solution.wants ? ` ${stop(o.solution.wants)}` : ''}${o.solution.kind ? ` ${pt ? 'No catálogo de soluções, o tipo mais próximo é' : 'The closest kind in the catalogue of solutions is'} ${stop(lower(o.solution.kind))}` : o.solution.what ? ` ${stop(o.solution.what)}` : ''}`),
        ...(o.solution.size || g.joint ? [] : [T(' '), G(pt ? 'o tamanho' : 'the size')]), ...(o.solution.confirmed ? [] : [T(' '), G(pt ? 'a confirmação deles' : 'their confirmation')]), ...(o.ideaOpen ? [T(' '), G(pt ? 'se a ideia vale para o lugar de agora' : 'whether the idea holds for the place as it is now')] : [])]);
    } else paras.push([G(pt ? 'o que querem fazer primeiro' : 'what they want to do first')]);
    if (o.changes.length || !o.wish) paras.push(o.changes.length ? [T(`${pt ? 'O que deve mudar' : 'What should change'}: ${stop(list(o.changes.map(lower), lang))}`)] : [G(pt ? 'o que deve mudar quando estiver pronto' : 'what should change once it is built')]);
    const bring = [o.contribution && `${pt ? 'O que já trazem' : 'What they already bring'}: ${stop(lower(o.contribution))}`, o.partners && `${pt ? 'Parceiros, segundo a organização' : 'Partners, as the organisation told us'}: ${stop(after(o.partners))}`].filter((x): x is string => !!x);
    if (bring.length) paras.push([T(bring.join(' '))]);
    const more = alsoTheirs(o, lang);
    if (more) paras.push([T(more)]);
    const was = o.earlierSaid && [o.earlierSaid.land, o.earlierSaid.care && `${pt ? 'quem cuidaria' : 'who would look after it'}: ${lower(o.earlierSaid.care)}`, o.earlierSaid.people, o.earlierSaid.change && `${pt ? 'o que deve mudar' : 'what should change'}: ${lower(o.earlierSaid.change)}`].filter((x): x is string => !!x);
    if (was?.length) paras.push([T(`${pt ? `Sobre ${o.words?.street ? `a ${o.words.street}` : 'o lugar de antes'}, a organização contou` : `About ${o.words?.street ?? 'the first place'}, the organisation told us`}: ${stop(was.map(x => clean(lower(x)).replace(/\.$/, '')).join('; '))} `), G(pt ? 'se isso vale para o lugar de agora' : 'whether this holds for the place as it is now')]);
    // Cautions they gave are part of an honest request: found later, they would cost more.
    const first = [...(o.urgent ? [o.urgent.text] : []), ...(o.pending ?? []), ...(o.watch ?? []).map(w => w.text)];
    if (first.length) paras.push([T(`${pt ? 'O que ainda precisa ser resolvido ou conferido antes da obra' : 'What is still to be solved or checked before the work'}: ${first.map((x, i) => (i ? stop(x) : after(stop(x)))).join(' ')}`)]);
    if (o.lat == null) paras.push([G(pt ? 'o lugar' : 'the place')]);
    else {
      const high = (o.official ?? []).filter(r => r.level >= 3);
      const where = placeText(o);
      const why = [...o.sectors.map(s => `${sectorText(s, lang)} (${s.source}, ${s.when})`), ...(o.near ? [`${nearText(o.near, lang)} (${o.near.source}, ${o.near.when})`] : []), ...high.map(r => `${r.text} (${r.source})`)];
      paras.push([T(`${pt ? 'Lugar' : 'Place'}: ${where}. ${why.length ? `${why.join('. ')}.` : (pt ? 'Nenhum mapa oficial marca nível alto no ponto.' : 'No official map marks a high level at the point.')}`), ...(o.pinIn ? [T(' '), G(pt ? 'confirmar o bairro' : 'the neighbourhood, to confirm')] : []), ...(o.addressSaid ? [T(' '), G(pt ? `confirmar o endereço: a organização escreveu ${o.addressSaid}` : `the address, to confirm: the organisation wrote ${o.addressSaid}`)] : [])]);
    }
    paras.push(o.people ? [T(`${pt ? (o.peopleNoted ? 'Quem é atingido, anotado pela coordenação' : 'Quem é atingido, segundo a organização') : o.peopleNoted ? 'Who is affected, noted by the coordination' : 'Who is affected, as the organisation told us'}: ${after(clean(o.people.replace(/, segundo a organização\.?$/i, '')))}`)] : [G(pt ? 'quem é atingido e quantas famílias' : 'who is affected and how many families')]);
    paras.push([
      o.tenure ? T(`${pt ? 'Terreno, segundo a organização' : 'Land, as the organisation told us'}: ${clean(lower(o.tenure.label))}`) : G(pt ? 'de quem é o terreno' : 'who owns the land'), T(' '),
      o.care ? T(`${pt ? 'Quem cuida depois, segundo a organização' : 'Who looks after it, as the organisation told us'}: ${clean(lower(o.care.label))}`) : T(o.careSoFar ? `${pt ? 'Quem cuida, segundo a organização' : 'Who looks after it, as the organisation told us'}: ${stop(after(o.careSoFar))} ` : ''), ...(o.care ? [] : [G(pt ? 'quem cuida depois de pronto' : 'who looks after it once built')]),
    ]);
    paras.push(o.start && o.solution?.confirmed && !o.ideaOpen ? [T(`${pt ? 'Prazo para começar, estimado pela plataforma' : 'Time to start, as the platform estimates it'}: ${lower(o.start.label)}${o.start.why.length ? ` (${pt ? 'depende de' : 'depends on'}: ${o.start.why.join('; ')})` : ''}.`)] : [G(pt ? 'quando pode começar' : 'when it can start')]);
    // Only what a plan itself says, where it can be looked up: never our reading of why it fits, which outlives what it was written about.
    const plan = o.solution && g.plans.find(l => l.orgName === o.orgName && /p\. ?\d+$/.test(l.title) && speaksOf(l.passage, o.solution!.label));
    if (plan) paras.push([T(`${pt ? 'Nos planos da cidade' : 'In the city’s plans'}: “${plan.passage.length > 260 ? `${plan.passage.slice(0, 260).replace(/\s+\S*$/, '')} […]` : plan.passage}” (${plan.title})`)]);
    if (orgs.length === 1 && g.census) paras.push([T(`${pt ? 'Ao redor do lugar' : 'Around the place'}: ${stop(g.census.text)} (${g.census.source.replace(/ \((.*)\)$/, ', $1')})`)]);
    blocks.push({ title: n ? n + o.orgName : heading.charAt(0).toUpperCase() + heading.slice(1), paras });
  }
  if (orgs.length > 1 && g.census) blocks.push({ title: pt ? 'Quem vive ao redor' : 'Who lives around', paras: [[T(`${stop(g.census.text)} (${g.census.source.replace(/ \((.*)\)$/, ', $1')})`)]] });
  const cost: Seg[][] = [];
  if (m.estimate) {
    cost.push([T(`${m.lines.every(l => l.own) && m.lines.length ? (pt ? 'Orçamento da organização' : 'The organisation’s own budget') : m.lines.some(l => l.own) ? (pt ? 'Estimativa a partir de preços publicados e do orçamento que as organizações já têm' : 'Estimate from published prices and from the budgets the organisations already have') : pt ? 'Estimativa a partir de preços publicados' : 'Estimate from published prices'}: ${money(m.estimate, lang)}.${m.lines.length > 1 ? ` ${pt ? 'Por parte' : 'By part'}: ${m.lines.map(l => `${l.orgName}, ${money(l.price, lang)}`).join('; ')}.` : ''}`), ...(m.unpriced.length ? [T(' '), G(pt ? `o preço de ${m.unpriced.length === 1 ? 'uma parte' : `${m.unpriced.length} partes`}` : `the price of ${m.unpriced.length === 1 ? 'one part' : `${m.unpriced.length} parts`}`)] : [])]);
    if (m.more.length) cost.push([T(pt ? `A estimativa cobre só o tipo de obra do catálogo; o que ${list(m.more, lang)} ${m.more.length > 1 ? 'querem' : 'quer'} além disso ainda não tem preço.` : `The estimate covers only the catalogue’s kind of work; what ${list(m.more, lang)} want beyond it has no price yet.`)]);
    cost.push([T(pt ? 'Não inclui o projeto executivo, a gestão do projeto nem a mobilização da comunidade.' : 'It does not include the detailed design, project management or community mobilisation.')]);
  } else cost.push([G(pt ? 'quanto custa' : 'what it costs')]);
  // Their own sentence keeps what makes the number fragile: one supplier, a date, no source for the rest.
  for (const b of m.own) { const text = orgs.find(o => o.orgName === b.orgName)?.ownBudget?.text; if (text) cost.push([T(`${pt ? 'Orçamento da organização' : 'The organisation’s own budget'} (${b.orgName}): ${after(stop(text))} ${pt ? `Já garantidos: ${money({ low: b.have, high: b.have }, lang)}. Faltam: ${money({ low: b.missing, high: b.missing }, lang)}.` : `Already secured: ${money({ low: b.have, high: b.have }, lang)}. Still missing: ${money({ low: b.missing, high: b.missing }, lang)}.`}`)]); }
  cost.push([G(pt ? 'quanto pedimos a este financiador, e para qual parte' : 'how much we ask of this funder, and for which part')]);
  blocks.push({ title: pt ? 'Quanto custa, e o que pedimos' : 'What it costs, and what we ask for', paras: cost });
  return blocks;
}
export const gapCount = (blocks: DraftBlock[]): number => blocks.reduce((n, b) => n + b.paras.flat().filter(x => x.kind === 'gap').length, 0);
export const draftText = (title: string, blocks: DraftBlock[]) => [title, ...blocks.map(b => `${b.title}\n${b.paras.map(p => p.map(outText).join('')).join('\n')}`)].join('\n\n');

// ── Their words ──────────────────────────────────────────────────────────────
const HAPPENS: Record<HazardKey, RegExp> = {
  flood: /alaga|inunda|enchente|transbord|enxurrad|quando (chove|dá)|invadid[ao]s? pela água|água de cima|flood|when it rains/i,
  heat: /calor|sem sombra|falta de sombra|sol forte|abafad|\bheat|no shade/i,
  landslide: /desliza|desmoron|barranco|eros[ãa]o|(terra|barro|pedra).{0,20}desce|landslide|slope/i,
};
const WISH = /a ideia (é|seria)|queremos|queríamos|quer(ia|em) (fazer|ter)|gostar[ií]a|sonh[ao]|we want|would like|the idea/i;
/**
 * The passage of what they said that tells what happens there and what they
 * want: whole sentences that follow each other, with […] where the rest was.
 * Never the opening lines just because they come first.
 */
export function excerpt(text: string, worries: HazardKey[], max = 360): string {
  const all = (text.replace(/\s+/g, ' ').trim().match(/[^.!?]+(?:[.!?]+|$)/g) ?? []).map(x => x.trim()).filter(Boolean);
  if (all.join(' ').length <= max) return all.join(' ');
  const score = all.map(x => (['flood', 'heat', 'landslide'] as const).reduce((n, h) => n + (HAPPENS[h].test(x) ? (worries.includes(h) ? 4 : 2) : 0), 0) + (WISH.test(x) ? 6 : 0));
  let best = { from: 0, to: 0, s: -Infinity };
  for (let from = 0; from < all.length; from++) {
    let len = 0, sum = 0;
    for (let to = from; to < all.length; to++) {
      len += all[to].length + 1; sum += score[to];
      if (len > max && to > from) break;
      const s = sum - len / 90;
      if (s > best.s) best = { from, to, s };
    }
  }
  const body = all.slice(best.from, best.to + 1).join(' ');
  const cut = body.length > max ? `${body.slice(0, max).replace(/\s+\S*$/, '')} […]` : body;
  return `${best.from > 0 ? '[…] ' : ''}${cut}${best.to < all.length - 1 && cut === body ? ' […]' : ''}`;
}

/** What the coordination noted on the page, laid over the record: only where the record still has no answer. */
export function withNoted(o: OrgFacts, noted: NotedAnswers, lang: Lang): OrgFacts {
  const x: OrgFacts = { ...o, noted, unsure: [...o.unsure] };
  const own = lang === 'pt' ? 'anotado pela coordenação' : 'noted by the coordination';
  const free = (words: string) => ({ id: 'outra', label: words, by: 'organizacao' as const, confirmed: true, noted: true, size: null, sizeFrom: null, plain: null, what: null });
  /** One of the solutions they already liked, by name: its size and price come with it. The words they used stay with the coordination. */
  const named = (a: NotedAnswer) => o.liked.find(l => l.id === a.pick) ?? o.liked.find(l => a.words.toLowerCase().includes(l.label.toLowerCase()));
  const take = (a: NotedAnswer) => {
    const l = named(a);
    if (x.solution?.by === 'visita') x.visitSaid = x.solution.id === l?.id ? null : x.solution.label;
    x.solution = l ? { id: l.id, label: l.label, by: 'organizacao', confirmed: true, noted: true, size: l.size, band: l.band, sizeFrom: l.size ? 'org' : null, plain: l.plain, what: l.what } : free(a.words);
    x.budget = l?.budget ?? null; x.otherSize = null; x.ownBudget = null; x.ownIdea = null; x.pending = []; if (l) x.liked = x.liked.filter(y => y.id !== l.id); x.start = null; x.changes = [];
  };
  for (const [q, a] of Object.entries(noted) as Array<[QuestionId, NotedAnswer]>) {
    if (a.answer === 'unsure') { x.unsure.push(q); continue; }
    if (q === 'confirm' && x.solution && (!x.solution.confirmed || x.ideaOpen) && a.about === x.solution.id) {
      x.ideaOpen = false;
      if (a.answer === 'yes') x.solution = { ...x.solution, confirmed: true, noted: true };
      else if (a.words || a.pick) take(a);
    }
    // They can change their mind after a yes: said for the idea on record today, never for a later one.
    if (q === 'solution' && (a.words || a.pick) && (!o.solution || a.about === o.solution.id)) { x.ideaOpen = false; take(a); }
    if (q === 'size' && x.solution && !x.solution.size && a.words && a.about === x.solution.id) x.solution = { ...x.solution, size: a.words, sizeFrom: 'org' };
    if (q === 'place' && a.words && o.addressSaid) {
      x.addressSaid = null; x.placeSaid = `${a.words} (${own})`;
      // The maps were read at the old point: they say nothing about the new address until the point is moved.
      if (!o.siteName || !a.words.toLowerCase().includes(o.siteName.toLowerCase())) { x.official = null; x.sectors = []; x.near = null; }
    }
    if (q === 'land' && a.words) x.tenure = { id: `noted:${x.tenure?.id ?? ''}:${a.words}`, label: `${x.tenure ? `${x.tenure.label}. ` : ''}${a.words} (${own})` };
    if (q === 'care' && !x.care && a.words) x.care = { id: `noted:${a.words}`, label: `${x.careSoFar ? `${stop(x.careSoFar)} ` : ''}${a.words} (${own})` };
    if (q === 'people' && !x.people && a.words) x.people = `${a.words} (${own})`;
    // Their page says it back: what we had understood, then what they answered.
    if (x.you && a.words && (q === 'land' || q === 'care' || q === 'people')) x.you = { ...x.you, ...(q === 'people' ? {} : { [`${q}Ask`]: null }), [q]: `${x.you[q] ? `${stop(x.you[q]!)} ` : ''}${lang === 'pt' ? 'Depois vocês contaram' : 'Then you told us'}: ${a.words}` };
  }
  return x;
}

/** Which drawing a project gets: the kind of work most of its members want. */
export type Scene = 'rain' | 'roof' | 'garden' | 'kitchen' | 'trees' | 'slope' | 'people';
const SCENE: Array<[RegExp, Scene]> = [
  [/cozinha|compostagem|alimentar/, 'kitchen'], [/horta/, 'garden'], [/captacao|teto|escola/, 'roof'],
  [/barraginha|terracos|escada|grampeado|geocel|muro|grade/, 'slope'],
  [/jardins|biovalet|canteiro|bacia|pavimento|wetland|umidas|filtrante/, 'rain'], [/parque|floresta|corredor|reflor/, 'trees'],
];
export const sceneOf = (solutionId: string | null | undefined): Scene => (solutionId ? SCENE.find(([re]) => re.test(solutionId))?.[1] ?? 'people' : 'people');
export function sceneFor(orgs: OrgFacts[]): Scene {
  const n = new Map<Scene, number>();
  for (const o of orgs) { const s = sceneOf(o.solution?.id); if (s !== 'people') n.set(s, (n.get(s) ?? 0) + 1); }
  return Array.from(n.entries()).sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'people';
}

/** A name the platform may suggest: only what they said yes to. Otherwise where it is, which is true whatever they decide. */
export function suggestedName(orgs: OrgFacts[], lang: Lang): string {
  const ideas = Array.from(new Set(orgs.filter(o => o.solution && o.solution.id !== 'outra' && !o.ideaOpen).map(o => o.solution!.label)));
  // Several organisations: the name is the place, so a yes never renames the project under the coordinator's hands.
  if (orgs.length === 1 && ideas.length && orgs.every(o => o.solution?.confirmed && o.solution.id !== 'outra' && !o.ideaOpen)) return ideas[0];
  const where = Array.from(new Set(orgs.map(o => o.bairro).filter(Boolean)));
  return where.length ? `${lang === 'pt' ? 'Projeto em' : 'Project in'} ${where.length > 3 ? `${where.slice(0, 2).join(', ')} ${lang === 'pt' ? `e mais ${where.length - 2} bairros` : `and ${where.length - 2} more neighbourhoods`}` : list(where, lang)}` : list(orgs.map(o => o.orgName), lang);
}
