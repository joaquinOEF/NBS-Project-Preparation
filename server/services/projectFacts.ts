// What the Projects page knows about one organisation (shared/project-view.ts),
// read from its record, its pre-note, the official maps and the confirmed
// applications. No model, nothing written.

import { AREA_BANDS } from '@shared/w3-gap-questions';
import type { PortfolioOrg } from '@shared/preportfolio';
import type { Prenote } from '@shared/e4-prenote';
import { cboDisplayValue } from '@shared/cbo-field-catalog';
import { readableSpeech } from '@shared/readable-speech';
import { parseTests } from '@shared/w3-tests';
import { getSolution } from '@shared/nbs-catalog';
import { INDICATORS } from '@shared/e4-indicators';
import { HORIZON_LABEL } from '@shared/preportfolio';
import { SOLUTION_PLAIN } from '@shared/solution-plain';
import { hasCnpj } from '@shared/org-answers';
import type { CallNote } from '@shared/call-context';
import { budgetLineFor, SOLUTION_COSTS, type BuildModel } from '@shared/w3-sizing';
import { parseDig } from '@shared/w3-dig';
import { parseVisit } from '@shared/e4-visit';
import { excerpt, withNoted, type Lang, type NotedAnswers, type OfficialReading, type OrgConsent, type OrgFacts, type QuestionId, type RiskSector } from '@shared/project-view';
import { hazardAtPin, riskSectorsNear } from './sgbPointHazard';
import { bairroAt } from './gisExport';
import { abandonedWish, landBeforePlace, saidCorrections } from '@shared/org-reading';
import type { OrgReading, ReadItem } from '@shared/org-reading';

type Rec = Record<string, string | undefined>;
const rec = (sections: any, id: string): Rec => Object.fromEntries(Object.entries((sections?.[id]?.fields ?? {}) as Record<string, { value?: unknown }>).map(([k, v]) => [k, v?.value == null ? undefined : String(v.value).trim()]));
/** 'user' = the organisation; 'coordinator' = the coordination wrote down what it said. */
const sourceOf = (sections: any, id: string, field: string): string => String(sections?.[id]?.fields?.[field]?.source ?? '');
const UNSURE = /^(indefinido|n[ãa]o (sei|sabemos)|ainda n[ãa]o sabemos|not sure|n[ãa]o temos certeza|don'?t know)\b/i;

const WATER = { pt: 'Serviço Geológico do Brasil, suscetibilidade a inundação', en: 'Geological Survey of Brazil, flood susceptibility' };
const SLOPE = { pt: 'Serviço Geológico do Brasil, suscetibilidade a deslizamento', en: 'Geological Survey of Brazil, landslide susceptibility' };
const HEAT = { pt: 'Plano de Ação Climática de Porto Alegre, calor em 2050', en: 'Porto Alegre Climate Action Plan, heat in 2050' };
const CITY = { pt: 'Prefeitura de Porto Alegre (SMAMUS), cotas de inundação', en: 'City of Porto Alegre (SMAMUS), flood levels' };
export function officialReadings(lat: number, lng: number, lang: Lang): OfficialReading[] {
  const pt = lang === 'pt';
  return hazardAtPin(lat, lng).map(h => {
    const word = pt ? h.pt : h.en;
    const cap = word.charAt(0).toUpperCase() + word.slice(1);
    if (h.hazard === 'heat') return { hazard: h.hazard, level: h.level, text: pt ? `Ameaça de calor ${word === 'alta' || word === 'alto' ? 'alta' : word}` : `${cap} heat hazard`, plain: pt ? 'O plano da cidade prevê calor forte aqui em 2050' : 'The city’s plan expects strong heat here by 2050', source: HEAT[lang] };
    if (h.hazard === 'landslide') return { hazard: h.hazard, level: h.level, text: pt ? `${cap} suscetibilidade a deslizamento` : `${cap} landslide susceptibility`, plain: pt ? 'O mapa oficial diz que aqui a terra pode deslizar com facilidade' : 'The official map says the ground can slide easily here', source: SLOPE[lang] };
    // The two levels that come from somewhere else than the susceptibility map say so.
    if (h.source === 'SMAMUS') return { hazard: h.hazard, level: h.level, text: pt ? 'A cheia de maio de 2024 chegou aqui' : 'The May 2024 flood reached here', plain: pt ? 'A cheia de maio de 2024 chegou até aqui' : 'The May 2024 flood came this far', source: CITY[lang] };
    if (h.level === 2 && h.notePt) return { hazard: h.hazard, level: h.level, text: pt ? 'Perto de uma área de risco mapeada' : 'Near a mapped risk area', plain: pt ? 'Há uma área de risco mapeada aqui perto' : 'There is a mapped risk area nearby', source: pt ? 'Serviço Geológico do Brasil, setores de risco' : 'Geological Survey of Brazil, risk sectors' };
    return { hazard: h.hazard, level: h.level, text: pt ? `${cap} suscetibilidade a inundação` : `${cap} flood susceptibility`, plain: pt ? 'O mapa oficial diz que aqui a água pode subir com facilidade' : 'The official map says water can rise easily here', source: WATER[lang] };
  });
}
const KIND_EN: Record<string, string> = { Enxurrada: 'flash flood', 'Inundação': 'flood', Deslizamento: 'landslide', Queda: 'rockfall', 'Corrida de massa': 'debris flow' };
const DEGREE_EN: Record<string, string> = { 'Muito alto': 'very high', Alto: 'high', 'Médio': 'medium', Baixo: 'low' };
/** A little further away, the nearest mapped area with the danger they told us about: worth checking, never said to be theirs. */
export function sectorNearby(lat: number, lng: number, worries: string[], address: string, lang: Lang): (RiskSector & { hazard: 'flood' | 'landslide'; sameStreet: boolean }) | null {
  const family = (tipo: string) => (/desliza|queda|corrida|rastejo|eros/i.test(tipo) ? 'landslide' as const : 'flood' as const);
  const all = riskSectorsNear(lat, lng, 500), close = new Set(all.filter(s => s.metres <= 100).map(s => family(s.tipo)));
  const at = officialReadings(lat, lng, lang) ?? [];
  // Where the point itself is already marked high, a mapped area further away adds nothing.
  const s = all.find(x => x.metres > 100 && !at.some(r => r.hazard === family(x.tipo) && r.level >= 3) && worries.includes(family(x.tipo)) && !close.has(family(x.tipo)));
  if (!s) return null;
  const flat = (x: string) => x.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const street = /\b(?:rua|av\.?|avenida|beco|travessa|estrada)\s+([^,\d-]+)/i.exec(flat(address))?.[1]?.trim();
  return { ...toSector(s, lang), hazard: family(s.tipo), sameStreet: !!street && street.length > 4 && flat(s.streets).includes(street) };
}
export const sectorsAt = (lat: number, lng: number, lang: Lang): RiskSector[] => riskSectorsNear(lat, lng).map(s => toSector(s, lang));
function toSector(s: ReturnType<typeof riskSectorsNear>[number], lang: Lang): RiskSector {
  const pt = lang === 'pt';
  return {
    kind: pt ? s.tipo.toLowerCase() : KIND_EN[s.tipo] ?? s.tipo, degree: pt ? s.grau.toLowerCase() : DEGREE_EN[s.grau] ?? s.grau,
    metres: s.metres, people: s.people, geometry: s.geometry,
    when: s.surveyedAt ? new Date(s.surveyedAt).toLocaleDateString(pt ? 'pt-BR' : 'en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' }) : '',
    source: pt ? 'Serviço Geológico do Brasil, áreas de risco' : 'Geological Survey of Brazil, risk areas',
  };
}

const same = (a: string, b: string) => a.localeCompare(b, 'pt', { sensitivity: 'base' }) === 0;
/** The record can list several neighbourhoods ("Navegantes, Farrapos"): the one the pin is in is the place's. */
export function bairroOf(org: Pick<PortfolioOrg, 'bairro' | 'bairros' | 'lat' | 'lng'>): string {
  const at = org.lat != null && org.lng != null && org.bairros?.length ? bairroAt(org.lat, org.lng) : '';
  return org.bairros?.find(x => same(x, at)) ?? org.bairro;
}
/**
 * The street their account names, when the place on record is another one: a
 * place moved after the story was told must not borrow what was said about the
 * first. null = no street named, or one of them is the place.
 */
export function otherStreet(story: string, place: string): string | null {
  const plain = (x: string) => x.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const named = Array.from(story.matchAll(/\b(rua|avenida|travessa|beco|estrada|praça)\s+((?:(?:d[aeo]s?|[A-ZÀ-Ý][\wÀ-ÿ]*)\s*){1,5})/gi)).map(x => ({ kind: x[1].toLowerCase(), name: x[2].trim().split(/\s+/).filter((w, i, all) => /^[A-ZÀ-Ý]/.test(w) || (/^d[aeo]s?$/.test(w) && i < all.length - 1)).join(' ') })).filter(x => /[A-ZÀ-Ý]/.test(x.name));
  if (!named.length || !/\b(rua|avenida|av\.|travessa|beco|estrada|praça)\b/i.test(place)) return null;
  const at = plain(place);
  return named.some(x => plain(x.name).split(' ').some(w => w.length > 3 && at.includes(w))) ? null : `${named[0].kind} ${named[0].name}`;
}

const bare = (x: string) => x.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
/** An option they tapped answers a question; it is not a sentence of theirs, and is never shown between quotation marks. */
export function spoken(x: ReadItem | null, messages: string[]): ReadItem | null {
  if (!x?.quote) return x;
  const q = x.quote.trim();
  if (/[✓✔]/.test(q)) return null;
  // Options are short, start with a capital and are the whole answer; people typing rarely are all three.
  const whole = /^[A-ZÀ-Ý]/.test(q) && !/[.!?]$/.test(q) && q.split(/\s+/).length <= 6 && messages.some(m => { try { return m.startsWith('{') && (JSON.parse(m).pairs ?? []).some((a: any) => String(a.answer).trim() === q); } catch { return false; } });
  return whole ? null : x;
}
const lowerFirst = (x: string) => x.charAt(0).toLowerCase() + x.slice(1);
/**
 * Quotation marks promise the exact words. An account on the record can have been
 * tidied by the assistant, so it is a quote only when its sentences are in the
 * messages they sent; otherwise the page says it is a summary.
 */
export function saidSo(text: string, messages: string[]): boolean {
  const all = messages.map(bare).join(' | ');
  const parts = text.split(/(?<=[.!?])\s+|\n+/).map(bare).filter(x => x.length > 12);
  return (parts.length ? parts : [bare(text)]).every(x => !!x && all.includes(x));
}

export function orgFacts(input: { /** The messages the organisation sent. */ said: string[]; /** What the reading pass found in them (server/services/orgReader.ts); null until it has run. */ reading?: OrgReading | null; org: PortfolioOrg; sections: unknown; prenote: Prenote | undefined; calls: CallNote[]; /** `callId|memberId` → what another file of the same application adds up to. */ elsewhere?: Map<string, number>; consent: OrgConsent | null; noted?: NotedAnswers; phase: number; lang: Lang; /** The network's language: the one their words are in. */ net: Lang }): OrgFacts {
  const { org, prenote, lang } = input;
  const pt = lang === 'pt';
  const site = rec(input.sections, 'intervention_site'), type = rec(input.sections, 'intervention_type');
  const ops = { ...rec(input.sections, 'impact_monitoring'), ...rec(input.sections, 'operations_sustain') }, prof = rec(input.sections, 'org_profile');
  const unsure: QuestionId[] = [];
  /** An answer, or null with "they were asked and did not know" kept. */
  const answer = (v: string | undefined, q: QuestionId) => { if (!v) return null; if (UNSURE.test(v)) { unsure.push(q); return null; } return v; };
  const sol = prenote?.solution ?? null;
  const cost = sol ? SOLUTION_COSTS[sol.id] : undefined;
  const size = !sol ? null : sol.areaM2 ? `${sol.areaM2.toLocaleString(pt ? 'pt-BR' : 'en-US')} m²`
    : sol.units ? `${sol.units} ${sol.units === 1 ? (pt ? cost?.unitPt : cost?.unitEn) ?? '' : (pt ? cost?.unitPluralPt : cost?.unitPluralEn) ?? ''}`.trim() : null;
  const visit = parseVisit(type._visit_json), tests = parseTests(type.solution_tests_json);
  const named = (id: string) => (pt ? getSolution(id)?.pt.label : getSolution(id)?.en.label) ?? lowerFirst(id).replace(/-/g, ' ').replace(/^./, c => c.toUpperCase());
  // "About the size of a room": the number is ours, and says so.
  const compared = (n: number) => { const c = AREA_BANDS.find(x => x.m2 === n); return !!c && input.said.some(m => m.includes(c.pt) || m.includes(c.en)); };
  const like = (n?: number) => (n && compared(n) ? lowerFirst(AREA_BANDS.find(x => x.m2 === n)![lang]) : null);
  const m2 = (n: number) => `${n.toLocaleString(pt ? 'pt-BR' : 'en-US')} m²`;
  const whatIs = (id: string) => (pt ? getSolution(id)?.pt.whatItIs : getSolution(id)?.en.whatItIs) ?? null;
  const units = (id: string, n?: number) => { const c = SOLUTION_COSTS[id]; return n ? `${n} ${n === 1 ? (pt ? c?.unitPt : c?.unitEn) ?? '' : (pt ? c?.unitPluralPt : c?.unitPluralEn) ?? ''}`.trim() : null; };
  const own = !org.sizeOfAnother;
  const sizeFrom = !size || !own ? null : org.sizeMeasured ? 'visit' as const : tests.some(t => t.solutionId === sol!.id && (t.areaM2 || t.units)) || (type._e4_solution_json && type._e4_size_ok === 'yes') ? 'org' as const : /\.(pdf|docx?|xlsx?)|medid[ao] em/i.test(site.site_area_source ?? '') ? 'file' as const : 'org' as const;
  // Read in a file of theirs, and they said yes to it: both are worth saying.
  const fromFile = /\.(pdf|docx?|xlsx?)|medid[ao] em/i.test(site.site_area_source ?? '') && !!sol?.areaM2 && Number(site.site_area_m2) === sol.areaM2;
  const sized = tests.find(t => t.solutionId !== sol?.id && t.areaM2);
  const checks: OrgFacts['checks'] = {};
  try { for (const [h, a] of Object.entries(JSON.parse(site._hazard_check_json || '{}'))) if (a === 'worse' || a === 'less') checks[h as 'flood'] = a; } catch { /* an unreadable answer is no answer */ }
  // A quote the reading chose is already the part that says it: shown letter by letter.
  const quote = (x: string) => (x === read?.problem?.quote || x === read?.change?.quote ? x : excerpt(readableSpeech(x), org.families));
  const read = input.reading ? { ...input.reading, problem: spoken(input.reading.problem, input.said), change: spoken(input.reading.change, input.said) } : null;
  const line = (x: ReadItem | null | undefined): string | null => (x && x.pt !== 'null' ? (pt ? x.pt : x.en) : null);
  const toYou = (x: ReadItem | null | undefined): string | null => (x ? (pt ? (x.voces ?? x.pt ?? '').replace(/(voc[êe]s) mesm[oa]s/gi, '$1') || null : x.en) : null); // nobody told us who they are: "vocês", never "vocês mesmas"
  const change = (sourceOf(input.sections, 'intervention_type', '_e4_changes_words') !== 'coordinator' && read?.change?.quote) || (type._e4_changes_words ?? '').split('\n').map(x => x.trim()).filter(Boolean)[0];
  // An account somebody else wrote down ("Conforme contado por…") is not a quote of theirs.
  const byCoordination = sourceOf(input.sections, 'intervention_site', 'site_story') === 'coordinator';
  // What the coordination wrote down is theirs to correct: a reading of the chat never replaces it.
  const account = (!byCoordination && read?.problem?.quote) || site.site_story;
  const story = account && !/^(conforme|segundo|de acordo com|relato de)\b/i.test(account) ? account : undefined;
  // No account of the place: what they wrote when asked further on is theirs too. Nobody is asked to tell a flood twice.
  const told = story ? null : [type.detail_answer, type.justification_why_here].find(x => (x ?? '').length >= 60) ?? null;
  const dug = story || told ? null : parseDig(type.dig_json).find(d => d.feeds === 'problema' && (d.answer ?? '').trim().length >= 40) ?? null;
  const askedAs = dug ? ((pt ? dug.askPt : dug.askEn).match(/[^.!?]+\?/g) ?? []).pop()?.trim() ?? null : null;
  const place = story ?? told ?? dug?.answer?.trim();
  const street = story ? otherStreet(`${story} ${site.site_story ?? ''}`, `${site.site_name ?? ''} ${site.site_address ?? ''}`) : null;
  // The coordination moved the place after they answered: what they said about the first is not a fact about the second.
  const moved = !!street && sourceOf(input.sections, 'intervention_site', 'site_name') === 'coordinator';
  const by = (sec: string, k: string) => sourceOf(input.sections, sec, k) === 'coordinator';
  // Said outright, or dated by the map: code sees to it, whatever the reading caught.
  const corrected = saidCorrections(input.said, org.orgName), orgName = read?.name || corrected.name || org.orgName;
  const earlier = !by('intervention_site', 'land_tenure') && (landBeforePlace(input.said, site.site_name) || !!read?.reopened?.includes('land'));
  const landRead = by('intervention_site', 'land_tenure') ? null : line(read?.land), careRead = by('operations_sustain', 'who_maintains') || by('impact_monitoring', 'who_maintains') ? null : read?.care ?? null;
  // They chose from a catalogue and said what is different: their description is the project, the catalogue's name is the closest kind.
  const chosen = !!sol && sol.id !== 'outra' && !!type._e4_solution_json && type._e4_solution_pending !== 'yes' && !moved && sourceOf(input.sections, 'intervention_type', '_e4_solution_json') !== 'coordinator';
  /** Before they say yes to anything: what they told us they want, beside what the visit suggested. */
  const unsaid = !type._e4_solution_json || type._e4_solution_pending === 'yes' ? read?.wants ?? null : null;
  const label = (id: string) => getSolution(id)?.pt.label ?? id;
  const given = tests.filter(t => t.solutionId !== sol?.id).map(t => label(t.solutionId)), stale = (w: ReadItem, short = false) => !!sol && abandonedWish(w, label(sol.id), given, short);
  const wants = chosen && read?.wants && !stale(read.wants) ? read.wants : null, wantsTitle = wants ? (pt ? wants.titlePt : wants.titleEn) : null;
  const pinned = org.lat != null && org.lng != null;
  const wroteFor = by('intervention_site', 'beneficiaries_note') && /segundo a organiza/i.test(site.beneficiaries_note ?? '');
  // Credited to them by the coordination while it moved the place: they never said it of the new one.
  const peopleMoved = moved && (wroteFor || !by('intervention_site', 'beneficiaries_note'));
  const people = peopleMoved ? null : (by('intervention_site', 'beneficiaries_note') ? null : read ? line(read.affected) : null) ?? (read && !by('intervention_site', 'beneficiaries_note') ? null : answer(site.beneficiaries_note, 'people')), care = answer(ops.who_maintains, 'care');
  if (landRead ? read!.land!.settled === false : site.land_tenure === 'mixed' || earlier) unsure.push('land');
  const listed = (site.bairro ?? '').split(',').map(x => x.trim()).filter(Boolean), at = pinned ? bairroAt(org.lat!, org.lng!) : '';
  // The address they wrote, unless the record has it. The same street with its number is the record's own place, said better.
  const onRecord = `${site.site_name ?? ''} ${site.site_address ?? ''}`.toLowerCase(), wrote = (read?.address ?? corrected.address)?.replace(/,(?=\S)/g, ', ').replace(/\s+/g, ' ').trim() ?? null;
  const address = !wrote || wrote.split(' ').map(w => w.toLowerCase().replace(/[.,]+$/, '')).filter(w => w.length > 3 || /^\d+$/.test(w)).every(w => onRecord.includes(w)) ? null
    : wrote === wrote.toUpperCase() ? wrote.toLowerCase().replace(/(^|\s)(?!d[aeo]s?\s|n[ao]s?\s|e\s)(\S)/g, (_, a, b) => a + b.toUpperCase()) : wrote;
  const fuller = !!address && !!site.site_name && address.toLowerCase().startsWith(site.site_name.toLowerCase());
  let moveNote: string | null = null;
  try { moveNote = moved ? /\((.+?)\)?$/.exec(String(JSON.parse(site._coord_answers_json || '{}').by ?? ''))?.[1] ?? null : null; } catch { /* no note */ }
  const facts: OrgFacts = {
    moveNote,
    addressSaid: address && !fuller ? address : null,
    ownIdea: unsaid ? { text: line(unsaid)!, you: toYou(unsaid)! } : null,
    awaiting: read?.awaiting && !(chosen && stale(read.awaiting, true)) && line(read.awaiting) ? { text: line(read.awaiting)!, you: toYou(read.awaiting)! } : null,
    urgent: read?.urgent && !moved && line(read.urgent) ? { text: line(read.urgent)!, you: toYou(read.urgent)!, file: read.urgent.file ?? null } : null,
    pending: moved ? [] : (read?.pending ?? []).map(line).filter((x): x is string => !!x),
    evidence: moved ? [] : (read?.evidence ?? []).map(line).filter((x): x is string => !!x),
    near: pinned && read ? sectorNearby(org.lat!, org.lng!, read.hazards, `${site.site_name ?? ''}, ${site.site_address ?? ''}`, lang) : null,
    memberId: org.memberId, orgName, ...(orgName !== org.orgName ? { nameOnRecord: org.orgName } : {}), bairro: bairroOf({ ...org, bairros: listed }), pinIn: at && listed.length && !listed.some(x => same(x, at)) ? at : null,
    checks, cnpj: prof.has_cnpj ? hasCnpj(prof.has_cnpj) : null,
    start: sol ? { label: HORIZON_LABEL[org.horizon][lang], why: org.horizonWhy } : null, noted: input.noted ?? {},
    liked: tests.filter(t => t.reaction === 'faz-sentido' && t.solutionId !== sol?.id && !!getSolution(t.solutionId)).slice(0, 3).map(t => {
      const byUnit = SOLUTION_COSTS[t.solutionId]?.basis === 'unit', line = (byUnit ? t.units : t.areaM2) ? budgetLineFor(t.solutionId, byUnit ? undefined : t.areaM2, t.units || undefined, type.construction_model as BuildModel | undefined) : null;
      return { id: t.solutionId, label: named(t.solutionId), band: byUnit ? null : like(t.areaM2), size: byUnit ? units(t.solutionId, t.units) : t.areaM2 ? m2(t.areaM2) : null, plain: SOLUTION_PLAIN[t.solutionId]?.[lang] ?? null, what: whatIs(t.solutionId), budget: line?.lowBrl != null && line.highBrl != null ? { low: line.lowBrl, high: line.highBrl } : null };
    }),
    visitSaid: visit && visit.solutionId !== sol?.id ? named(visit.solutionId) : null,
    otherSize: sol && !own ? (sized ? { size: m2(sized.areaM2!), band: like(sized.areaM2), about: named(sized.solutionId) } : site.site_area_m2 ? { size: m2(Number(site.site_area_m2)), about: (/([^/\\]+?)\.(?:pdf|docx?|xlsx?)/i.exec(site.site_area_source ?? '')?.[1] ?? '').split(' - ').pop() || (pt ? 'o lugar todo' : 'the whole place') } : null) : null,
    // "All of these" after being asked again and again is not a goal of theirs.
    changes: ((x: string[]) => (x.length > 3 || moved ? [] : x))((type._e4_changes ?? '').split(',').filter(x => INDICATORS[x.trim()])).map(id => INDICATORS[id.trim()]).filter(Boolean).flatMap(i => (i[lang].change ?? i[lang].label).split(' / ')), phase: input.phase,
    contact: (prof.contact_name ?? '').split(/\s+/)[0] || null,
    ...(pinned ? { lat: org.lat, lng: org.lng } : {}),
    siteName: fuller ? address : site.site_name || null,
    words: place ? { text: quote(place), street, original: input.net !== lang, asked: askedAs, retold: !byCoordination && !(read?.problem?.quote && story === read.problem.quote) && !saidSo(place, input.said), notedByCoordination: !!story && sourceOf(input.sections, 'intervention_site', 'site_story') === 'coordinator' } : null,
    wish: change ? { street: moved ? street : null, text: quote(change), retold: sourceOf(input.sections, 'intervention_type', '_e4_changes_words') !== 'coordinator' && change !== read?.change?.quote && !saidSo(change, input.said), original: input.net !== lang, notedByCoordination: sourceOf(input.sections, 'intervention_type', '_e4_changes_words') === 'coordinator' } : null,
    doubted: !!sol && tests.some(t => t.solutionId === sol.id && t.reaction === 'nao-e-pra-gente'),
    solution: sol ? { id: sol.id, label: wantsTitle ?? sol.label, ...(wants ? { wants: line(wants), wantsYou: toYou(wants), ...(wantsTitle ? { kind: sol.label } : {}) } : {}), by: sol.source, confirmed: !!type._e4_solution_json && type._e4_solution_pending !== 'yes', noted: sourceOf(input.sections, 'intervention_type', '_e4_solution_json') === 'coordinator' || prenote!.byCoordination.includes('solution'), size: own ? size : null, band: own && sizeFrom === 'org' ? like(sol.areaM2) : null, sizeFrom: sizeFrom === 'org' && fromFile && type._e4_size_ok === 'yes' ? 'checked' : sizeFrom, plain: SOLUTION_PLAIN[sol.id]?.[lang] ?? null, what: whatIs(sol.id) } : null,
    official: pinned ? officialReadings(org.lat!, org.lng!, lang) : null,
    sectors: pinned ? sectorsAt(org.lat!, org.lng!, lang) : [],
    worries: read ? read.hazards.filter((h): h is 'flood' | 'landslide' | 'heat' => h !== 'erosion') : org.families, eroding: !!read?.hazards.includes('erosion'), budget: org.budget, outside: org.outside ?? [],
    calls: input.calls.map(c => ({ label: c.label, title: c.title, place: c.place, asked: c.asked, elsewhere: input.elsewhere?.get(`${c.callId}|${c.memberId}`) ?? null, parts: [...(c.shared ? [c.shared] : []), ...c.nature].flatMap(p => (p.solutionId ? [{ solutionId: p.solutionId, name: p.name, size: p.size, amount: p.amount }] : [])) })),
    ...(() => {
      const coded = site.land_tenure ? TENURE[site.land_tenure]?.[lang] ?? cboDisplayValue('intervention_site', 'land_tenure', site.land_tenure, lang) : null;
      const when = earlier && !moved && site.site_name ? (pt ? ` Isso foi dito antes de marcar ${site.site_name} no mapa.` : ` This was said before ${site.site_name} was marked on the map.`) : '';
      const youLand = landRead ? `${toYou(read?.land)}${when}` : coded && pt ? `${({ mixed: 'Misto, ou vocês não têm certeza', 'private-owned': 'De vocês' } as Record<string, string>)[site.land_tenure!] ?? coded}${when && `.${when}`}` : null, youCare = toYou(careRead);
      const tenure = landRead ? { id: when ? 'earlier' : site.land_tenure || 'said', label: `${landRead}${when}`, said: true } : coded ? (when ? { id: 'earlier', label: `${coded}.${when}`, said: true } : { id: site.land_tenure!, label: coded }) : null;
      const theirs = line(careRead), undecided = !!theirs && careRead!.settled === false;
      const looks = undecided ? null : theirs ? { id: care || 'said', label: theirs } : care ? { id: care, label: CARE[care]?.[lang] ?? cboDisplayValue('operations_sustain', 'who_maintains', care, lang) } : null;
      const landMoved = moved && !by('intervention_site', 'land_tenure'), careMoved = moved && !by('operations_sustain', 'who_maintains') && !by('impact_monitoring', 'who_maintains');
      // What they answered about the first place is not lost: it is shown with the question whether it holds here.
      const careWas = careMoved ? looks?.label ?? theirs ?? null : null, peopleWas = peopleMoved ? (clean => (clean ? clean.replace(/, segundo a organiza[çc][ãa]o\.?$/i, '') : null))(answer(site.beneficiaries_note, 'people')) : null;
      const changeWas = moved ? line(read?.change) ?? ((type._e4_changes ?? '').split(',').map(x => INDICATORS[x.trim()]).filter(Boolean).slice(0, 3).map(x => (x[lang].change ?? x[lang].label).split(' / ')[0]).join('; ') || null) : null;
      const earlierSaid = moved ? { land: landMoved ? tenure?.label ?? null : null, care: careWas, people: peopleWas, change: changeWas } : null;
      const before = [landMoved ? tenure?.label : null, careWas ? `${pt ? 'quem cuidaria' : 'who would look after it'}: ${careWas.charAt(0).toLowerCase()}${careWas.slice(1)}` : null, peopleWas].filter((x): x is string => !!x);
      return { earlierSaid, ideaOpen: moved && !!sol, you: { landAsk: when ? (pt ? 'Vale também para esse lugar?' : 'Does it hold for this place too?') : pt && !landMoved ? read?.land?.ask ?? null : null, careAsk: pt && !careMoved ? read?.care?.ask ?? null : null, land: landMoved ? null : youLand, care: careMoved ? null : youCare, people: people && people === line(read?.affected) ? toYou(read?.affected) : null, city: moved ? null : toYou(read?.city), watch: (moved ? [] : read?.watch ?? []).map(toYou).filter((x): x is string => !!x) }, tenure: landMoved ? null : tenure, care: careMoved ? null : looks, careSoFar: undecided && !careMoved ? theirs : null, before: before.length ? before : null };
    })(),
    people, partners: read && !by('intervention_type', 'e4_partners') ? (read.partners?.settled ? line(read.partners) : null) : /^ningu[ée]m/i.test(type.e4_partners ?? '') ? null : answer(type.e4_partners, 'ready'),
    city: moved ? null : line(read?.city), alsoWished: line(read?.alsoWished),
    ownBudget: read?.budget?.total && !moved ? { text: line(read.budget)!, total: read.budget.total, have: read.budget.have, missing: read.budget.missing, file: read.budget.file ?? null } : null, signer: line(read?.signer),
    // What to look out for was said of the place before it moved.
    watch: (moved ? [] : read?.watch ?? []).flatMap(w => { const text = line(w); return text ? [{ text, file: w.file ?? null }] : []; }), peopleNoted: by('intervention_site', 'beneficiaries_note'),
    contribution: (read && !moved && !by('intervention_type', 'e4_contribution') ? line(read.brings) : null) ?? answer(moved ? (type.e4_contribution ?? '').split(/;\s*/).filter(x => !/terreno|land/i.test(x)).join('; ') || undefined : type.e4_contribution, 'ready'),
    droppedSize: sol && !size ? (t => (t?.units ? units(sol.id, t.units) : t?.areaM2 ? m2(t.areaM2) : null))(type._e4_size_ok === 'yes' ? tests.find(t => t.solutionId === sol.id) : undefined) : null,
    unsure, consent: input.consent,
  };
  return withNoted(facts, facts.noted, lang);
}
// The chips answer a question ("Sim, somos donas do terreno"); on a page the same fact is a statement.
const TENURE: Record<string, { pt: string; en: string }> = {
  'private-owned': { pt: 'Da organização', en: 'Owned by the organisation' }, 'formal-agreement': { pt: 'Com acordo formal de uso', en: 'With a formal agreement' },
  'public-informal': { pt: 'Público, usado sem acordo formal', en: 'Public, used without a formal agreement' }, 'public-no-access': { pt: 'Público, sem acesso garantido', en: 'Public, access not guaranteed' },
  mixed: { pt: 'Misto, ou não sabem ao certo', en: 'Mixed, or they are not sure' },
};
const CARE: Record<string, { pt: string; en: string }> = {
  nos: { pt: 'A própria organização', en: 'The organisation itself' }, voluntarios: { pt: 'Voluntários da comunidade', en: 'Community volunteers' },
  'parceria-prefeitura': { pt: 'Em parceria com a prefeitura', en: 'In partnership with the city' }, contratada: { pt: 'Uma empresa contratada', en: 'A hired contractor' },
};

/** The city's documents arrive under their file names. Read aloud, a plan has a name; the volume and the page stay, so it can be found. */
const PLAN_NAMES: Array<[RegExp, string]> = [
  [/ARVC/, 'Análise de Riscos e Vulnerabilidades Climáticas de Porto Alegre'],
  [/^P6 – Apêndice A/, 'Plano de Ação Climática de Porto Alegre, apêndice A'],
  [/PLAC/, 'Plano de Ação Climática de Porto Alegre'],
  [/^PMSB 2015/, 'Plano Municipal de Saneamento Básico, 2015'],
  [/^PDUS 2025 Minuta/, 'Minuta do Plano Diretor, 2025'],
  [/^PDUS 2025/, 'Revisão do Plano Diretor, relatório final, 2025'],
  [/SGB setorizacao/i, 'Setorização de risco do Serviço Geológico do Brasil, 2022'],
  [/^RegeneraDiluvio/, 'Estudo de impacto ambiental do Regenera Dilúvio'],
  [/^BancoMundial/, 'Banco Mundial, regeneração do Centro de Porto Alegre, 2023'],
];
export function planName(title: string): string {
  const name = PLAN_NAMES.find(([re]) => re.test(title))?.[1];
  if (!name) return title;
  const vol = title.match(/\bVol ?(\d+)/i)?.[1], at = title.match(/p\. ?(\d+)$/);
  // A "page" that is the document's own year is not a page.
  const page = at && !title.slice(0, at.index).includes(at[1]) ? at[0] : null;
  return [name, vol ? `vol. ${vol}` : '', page ?? ''].filter(Boolean).join(', ');
}
