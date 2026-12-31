// ============================================================================
// THE PRE-PORTFOLIO — collective projects, suggested, then moved by hand
// ============================================================================
// The year-end deliverable (decided 13 Oct 2026): a pre-portfolio of the Rede's
// projects, validated by Vila Flores and the communities. Built on the
// coordinator side, as a board: a few preference questions, a SUGGESTED
// arrangement with a one-line reason per group, and cards the coordinator drags
// between projects (JVP, 14 Oct).
//
// ── Three layers, so a drag never waits on a model ──────────────────────────
//   1 · Per organisation, computed once: the pre-note's solution, budget,
//       risks, place and readiness (`portfolioOrg`), and — later — its links
//       to the city's plans (a model pass, cached per org).
//   2 · Per project, on every drop: pure arithmetic over its members
//       (`projectCard`) — members, places, risks covered, combined budget,
//       readiness (the slowest member sets it), plan links (the union).
//   3 · Per project, when the board settles: the narrative ("por que
//       juntas"), a model pass keyed by the member set, so moving a card back
//       finds the old text instantly.
// This file is layers 1 and 2 and the suggestion. No model in it.
// ============================================================================

import type { CallLine } from './call-context';
import { summariseTracts, combinedCensusLine, relevanceFor, type CensusAround, type WeightedTract } from './census';
import { getSolution, NBS_SOLUTIONS } from './nbs-catalog';
import { familiesOfWorries, type HazardKey } from './site-knowledge';
import { studyRequirement } from './w3-dossier';
import { approvalRequirement } from './nbs-approvals';
import { buildPrenote, prenoteInputFromSections, type Prenote, parseE4Solution } from './e4-prenote';
import type { PlanLink } from './plan-links';
import { parseVisit } from './e4-visit';
import { parseTests } from './w3-tests';
import type { AssessEvidence } from './portfolio-assessment';

type Lang = 'pt' | 'en';

export type Horizon = 'agora' | '2-6-meses' | '1-ano';
export const HORIZON_ORDER: Horizon[] = ['agora', '2-6-meses', '1-ano'];
export const HORIZON_LABEL: Record<Horizon, { pt: string; en: string }> = {
  agora: { pt: 'pronto pra começar', en: 'ready to start' },
  '2-6-meses': { pt: '2 a 6 meses', en: '2 to 6 months' },
  '1-ano': { pt: 'cerca de 1 ano', en: 'about 1 year' },
};
const HAZARD_LABEL: Record<HazardKey, { pt: string; en: string }> = {
  flood: { pt: 'água', en: 'water' },
  heat: { pt: 'calor', en: 'heat' },
  landslide: { pt: 'encosta', en: 'slope' },
};

export interface PortfolioPrefs {
  /** 0 = group only by theme, 1 = only by geography. */
  geoWeight: number;
  /** A framing theme set by the coordination (backlog #44), or null. */
  theme: HazardKey | null;
  /** May a project have a single organisation? (backlog #42: collective by default) */
  allowSingle: boolean;
}
export const DEFAULT_PREFS: PortfolioPrefs = { geoWeight: 0.5, theme: null, allowSingle: false };

export interface PortfolioOrg {
  memberId: string;
  orgName: string;
  bairro: string;
  /** Every neighbourhood on the record, when it lists more than one: the pin says which one the place is in. */
  bairros?: string[];
  lat?: number;
  lng?: number;
  families: HazardKey[];
  solutionId: string | null;
  solutionLabel: string | null;
  familiaId: string | null;
  budget: { low: number; high: number } | null;
  horizon: Horizon;
  /** Why that horizon, in a few words each. */
  horizonWhy: string[];
  /** Encontro 4 questions still open. */
  gaps: number;
  /** They said yes to this solution themselves. false = suggested by the visit or liked in the workshop, still to confirm. */
  confirmed?: boolean;
  /** A technical visit is on the record, whatever it suggested. */
  visited: boolean;
  /**
   * The size was measured at the technical visit. Otherwise it is the PILOT
   * size the organisation gave in Encontro 3 — "até 50 m², do tamanho de uma
   * sala" — and the estimate is that pilot's, which the page has to say: the
   * real cohort summed to R$ 200–331 mil for eight organisations because seven
   * of eight sizes were 40–160 m² and none had been measured.
   */
  sizeMeasured: boolean;
  /** The only size on record was said about another solution: this one has no size, and so no price, yet. */
  sizeOfAnother?: boolean;
  /**
   * What its pre-note total leaves out, by row: the works when they have no
   * price yet, a required study still to quote, the upkeep. The total sums only
   * rows with a published price (works at the ficha's reference, a study priced
   * in w3-studies) — never a percentage we chose — so what is outside is named.
   */
  outside?: Array<'obra' | 'estudos' | 'manutencao'>;
  /** Where its pre-note meets the city's plans — set by the server, current readings only. */
  planLinks?: PlanLink[];
  /** What funding applications ask for it, confirmed by the coordination (shared/call-context.ts): shown marked, never in the total. */
  calls?: CallLine[];
  /** A reading is missing or out of date and is being redone. */
  planLinksPending?: boolean;
  /**
   * Polder, basin and proposed corridor at the marked site, from the city's
   * maps (server/services/siteContext.ts) — set by the server. Two sites in the
   * same polder share a pumping station and a drainage problem regardless of
   * which bairro they are in.
   */
  places?: Partial<Record<'polder' | 'bacia' | 'corredor', string>>;
  /**
   * The 2022 Census tracts within ~300 m of the marked site, with their
   * figures (server/services/censusContext.ts) — set by the server, so the
   * board can count a combined project on every drop, each tract once.
   */
  censusTracts?: Record<string, WeightedTract>;
  /**
   * What this card stands for. Absent = one organisation alone. 'joint' = a
   * project whose joint proposal exists (shared/project-proposal.ts, J3 A):
   * ONE unit with the joint solution and budget; its members' own proposals
   * are kept as `background`, linked, and never summed. A project GROUPING —
   * several units in one column — is the board's group (`projectCard`).
   */
  unit?: PortfolioUnit;
  /**
   * What the assessment reads (shared/portfolio-assessment.ts) — set by the
   * server, and sent only to an account that may see the assessment.
   */
  evidence?: AssessEvidence;
}

/** The three kinds of card a board can hold: an org alone, a joint project, or (a column) a grouping of units. */
export type PortfolioUnit =
  | { kind: 'org' }
  | {
      kind: 'joint';
      projectId: string;
      title: string;
      memberIds: string[];
      orgNames: string[];
      /** Every member's point — the board map shows them all, not just the one the distances use. */
      points: Array<{ memberId: string; lat: number; lng: number; label: string }>;
      /** Each member's own proposal, as it stands — shown and linked, outside every sum. */
      background: Array<{ memberId: string; orgName: string; solutionLabel: string | null; budget: { low: number; high: number } | null }>;
    };

/** A record with a pin set — the joint unit's place for the board's distance arithmetic. */
function withPin(sections: unknown, lat: number, lng: number): unknown {
  const src = (sections ?? {}) as Record<string, any>;
  const site = src.intervention_site ?? { fields: {} };
  return { ...src, intervention_site: { ...site, fields: { ...(site.fields ?? {}), _site_lat: { value: String(lat) }, _site_lng: { value: String(lng) } } } };
}

/**
 * Layer 1 for a JOINT project (J3 A): one unit in place of its members. The
 * solution, budget, gaps and readiness are the joint proposal's; the place is
 * the first member with a pin (the board's distances need one point — the
 * census is the union, set by the server); the hazards are every member's.
 * Keyed by the first member's id, so a saved board keeps its columns.
 */
export function jointPortfolioUnit(args: {
  projectId: string;
  title: string;
  /** The members' own layer-1 cards, in the project's order. */
  members: PortfolioOrg[];
  /** The joint record (shared/project-proposal.ts jointSections). */
  sections: unknown;
  prenote: Prenote;
  lang?: Lang;
}): PortfolioOrg {
  const { members, prenote } = args;
  const lang = args.lang ?? 'pt';
  const pinned = members.find(m => m.lat != null && m.lng != null);
  const names = members.map(m => m.orgName);
  const base = portfolioOrg(members[0].memberId, names.join(' + '), pinned ? withPin(args.sections, pinned.lat!, pinned.lng!) : args.sections, lang);
  return {
    ...base,
    bairro: members.map(m => m.bairro).find(Boolean) ?? base.bairro,
    families: Array.from(new Set(members.flatMap(m => m.families))),
    solutionId: prenote.solution?.id ?? base.solutionId,
    solutionLabel: prenote.solution?.label ?? base.solutionLabel,
    budget: prenote.total,
    gaps: prenote.gaps.length,
    ...(pinned?.places ? { places: pinned.places } : {}),
    unit: {
      kind: 'joint',
      projectId: args.projectId,
      title: args.title,
      memberIds: members.map(m => m.memberId),
      orgNames: names,
      points: members.filter(m => m.lat != null && m.lng != null).map(m => ({ memberId: m.memberId, lat: m.lat!, lng: m.lng!, label: m.orgName })),
      background: members.map(m => ({ memberId: m.memberId, orgName: m.orgName, solutionLabel: m.solutionLabel, budget: m.budget })),
    },
  };
}

const num = (v: unknown) => { const n = Number(v); return Number.isFinite(n) && v !== '' && v != null ? n : undefined; };

/** Layer 1 — one organisation, from its record. */
export function portfolioOrg(memberId: string, orgName: string, sections: unknown, lang: Lang = 'pt'): PortfolioOrg {
  const input = prenoteInputFromSections(sections);
  const note: Prenote = buildPrenote(input, lang);
  const site = input.site;
  const pt = lang === 'pt';
  const why: string[] = [];
  let horizon: Horizon = 'agora';
  const later = (h: Horizon, reason: string) => {
    why.push(reason);
    if (HORIZON_ORDER.indexOf(h) > HORIZON_ORDER.indexOf(horizon)) horizon = h;
  };
  const sol = note.solution;
  // ⚠️ A size said about ANOTHER solution is not this one's: 1.200 m² of green
  // roof priced as rain gardens was most of a project's total (30 Dec 2026).
  const ownSize = !!sol && (() => {
    const e4 = parseE4Solution(input.type._e4_solution_json), visit = parseVisit(input.type._visit_json), tests = parseTests(input.type.solution_tests_json);
    // The place's size, read in a file that is about another solution, is that solution's until they confirm it.
    const from = (site.site_area_source ?? '').toLowerCase();
    const others = input.type._e4_size_ok !== 'yes' && from.includes('.') && !from.includes(sol.label.toLowerCase()) && NBS_SOLUTIONS.some(x => x.id !== sol.id && from.includes(x.pt.label.toLowerCase()));
    if (e4?.solutionId === sol.id && (e4.areaM2 || e4.units)) return !(others && e4.areaM2 === num(site.site_area_m2));
    if (visit?.solutionId === sol.id && (visit.areaM2 || visit.units)) return true;
    if (tests.some(t => t.solutionId === sol.id && (t.areaM2 || t.units))) return true;
    return !others && !tests.some(t => t.solutionId !== sol.id && t.areaM2);
  })();
  const lat = num(site._site_lat ?? site.site_lat);
  const lng = num(site._site_lng ?? site.site_lng);
  if (!sol) later('1-ano', pt ? 'sem solução escolhida' : 'no solution chosen');
  if (lat == null || lng == null) later('1-ano', pt ? 'sem lugar marcado' : 'no place marked');
  if (sol) {
    const study = studyRequirement(sol.id, site);
    const appr = approvalRequirement(sol.id, site.land_tenure);
    // A study and an approval usually run side by side, so together they are
    // still months, not a year. ⚠️ A first rule, for Robson to set: only a
    // missing solution or place says "a year".
    if (study && appr) later('2-6-meses', pt ? 'estudo técnico e autorização' : 'a technical study and an approval');
    else if (study) later('2-6-meses', pt ? 'estudo técnico' : 'a technical study');
    else if (appr) later('2-6-meses', pt ? `autorização (${appr.bodies.map(b => b.name).join(', ')})` : `approval (${appr.bodies.map(b => b.name).join(', ')})`);
    // Nothing is "ready to start" on land nobody has agreed they may use.
    if (!appr && site.land_tenure !== 'private-owned' && site.land_tenure !== 'formal-agreement') later('2-6-meses', pt ? 'acordo de uso do terreno' : 'an agreement to use the land');
    const build = input.type.construction_model;
    if (!build || build === 'indefinido') later('2-6-meses', pt ? 'quem executa ainda não definido' : 'who builds not decided');
  }
  return {
    memberId,
    orgName,
    bairro: (site.bairro ?? '').split(',')[0].trim(),
    ...((site.bairro ?? '').includes(',') ? { bairros: site.bairro!.split(',').map(x => x.trim()).filter(Boolean) } : {}),
    ...(lat != null && lng != null ? { lat, lng } : {}),
    families: familiesOfWorries((site.site_worry ?? '').split(',').map(s => s.trim()).filter(Boolean)),
    solutionId: sol?.id ?? null,
    solutionLabel: sol?.label ?? null,
    familiaId: sol ? getSolution(sol.id)?.familiaId ?? null : null,
    budget: ownSize ? note.total : null,
    ...(ownSize ? {} : { sizeOfAnother: true }),
    horizon,
    horizonWhy: why,
    gaps: note.gaps.length,
    confirmed: !!parseE4Solution(input.type._e4_solution_json) && input.type._e4_solution_pending !== 'yes',
    visited: !!parseVisit(input.type._visit_json),
    sizeMeasured: (() => { const v = parseVisit(input.type._visit_json); return !!v && !!(v.areaM2 || v.units) && v.solutionId === sol?.id; })(),
    outside: note.budget
      .filter(b => (b.kind === 'obra' || b.kind === 'estudos' || b.kind === 'manutencao') && b.low == null)
      .map(b => b.kind as 'obra' | 'estudos' | 'manutencao'),
  };
}

/** Kilometres between two points (haversine). */
export function km(a: { lat?: number; lng?: number }, b: { lat?: number; lng?: number }): number | null {
  if (a.lat == null || a.lng == null || b.lat == null || b.lng == null) return null;
  const R = 6371, rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat), dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/**
 * How far apart two organisations are, 0–1, under the coordination's weighting.
 * Geography: same bairro 0, otherwise distance saturating at 5 km (no place
 * = unknown, 0.7). Theme: a shared hazard 0, the same solution família 0.5,
 * nothing in common 1.
 */
export function distance(a: PortfolioOrg, b: PortfolioOrg, prefs: PortfolioPrefs): number {
  const d = km(a, b);
  const sameWater = (k: 'polder' | 'bacia') => !!a.places?.[k] && a.places[k] === b.places?.[k];
  const geo = (a.bairro && a.bairro === b.bairro) || sameWater('polder') ? 0
    : sameWater('bacia') ? Math.min(0.3, d == null ? 0.3 : d / 5)
    : d == null ? 0.7 : Math.min(d / 5, 1);
  const theme = a.families.some(f => b.families.includes(f)) ? 0 : a.familiaId && a.familiaId === b.familiaId ? 0.5 : 1;
  const w = Math.max(0, Math.min(1, prefs.geoWeight));
  return w * geo + (1 - w) * theme;
}

export interface SuggestedGroup {
  memberIds: string[];
  /** One line on why these belong together. */
  reason: string;
}

const MERGE_UNDER = 0.45;
const MAX_SIZE = 5;

function cluster(orgs: PortfolioOrg[], prefs: PortfolioPrefs): string[][] {
  let groups = orgs.map(o => [o]);
  const avg = (g: PortfolioOrg[], h: PortfolioOrg[]) => {
    let s = 0;
    for (const a of g) for (const b of h) s += distance(a, b, prefs);
    return s / (g.length * h.length);
  };
  for (;;) {
    let best: [number, number, number] | null = null;
    for (let i = 0; i < groups.length; i++) {
      for (let j = i + 1; j < groups.length; j++) {
        if (groups[i].length + groups[j].length > MAX_SIZE) continue;
        const d = avg(groups[i], groups[j]);
        if (d <= MERGE_UNDER && (!best || d < best[0])) best = [d, i, j];
      }
    }
    if (!best) break;
    const [, i, j] = best;
    groups = [...groups.filter((_, k) => k !== i && k !== j), [...groups[i], ...groups[j]]];
  }
  return groups.map(g => g.map(o => o.memberId));
}

/**
 * The arrangement the board opens on. Deterministic: the same organisations
 * and preferences always give the same suggestion. With a framing theme, the
 * organisations that answer it are grouped among themselves first.
 */
export function suggestGroups(orgs: PortfolioOrg[], prefs: PortfolioPrefs = DEFAULT_PREFS, lang: Lang = 'pt'): SuggestedGroup[] {
  const all = [...orgs].sort((a, b) => a.memberId.localeCompare(b.memberId));
  // ⚠️ A joint project is already a project — the organisations chose to work
  // together and closed ONE proposal. It opens as its own column, never folded
  // into a group with its neighbours (JVP, 10 Nov 2026). It can still be dragged.
  const joint = all.filter(o => o.unit?.kind === 'joint');
  const sorted = all.filter(o => o.unit?.kind !== 'joint');
  const parts = prefs.theme
    ? [sorted.filter(o => o.families.includes(prefs.theme!)), sorted.filter(o => !o.families.includes(prefs.theme!))]
    : [sorted];
  let groups = parts.flatMap(p => cluster(p, prefs));

  if (!prefs.allowSingle) {
    // Collective by default: a single organisation joins the nearest group
    // with room — or, if there is none, the nearest other single.
    const byId = new Map(sorted.map(o => [o.memberId, o]));
    const singles = groups.filter(g => g.length === 1);
    for (const [id] of singles) {
      if (!groups.some(g => g.length === 1 && g[0] === id)) continue;
      const me = byId.get(id)!;
      let best: { g: string[]; d: number } | null = null;
      for (const g of groups) {
        if (g.includes(id) || g.length >= MAX_SIZE) continue;
        const d = g.reduce((s, m) => s + distance(me, byId.get(m)!, prefs), 0) / g.length;
        if (!best || d < best.d) best = { g, d };
      }
      if (best) {
        groups = groups.filter(g => !(g.length === 1 && g[0] === id)).map(g => (g === best!.g ? [...g, id] : g));
      }
    }
  }
  const byId = new Map(all.map(o => [o.memberId, o]));
  return [...joint.map(o => [o.memberId]), ...groups]
    .map(ids => ({ memberIds: ids, reason: reasonFor(ids.map(i => byId.get(i)!), lang) }));
}

/** Said of a group the default "nobody alone" put together: no place, problem or solution in common on record. */
export const NOTHING_SHARED = { pt: 'Nenhum lugar, problema ou tipo de solução vale para todas', en: 'No place, problem or kind of solution holds for all of them' };
/** Why these organisations sit together — what they actually share. */
export function reasonFor(members: PortfolioOrg[], lang: Lang = 'pt'): string {
  const pt = lang === 'pt';
  if (members.length === 1) {
    const u = members[0].unit;
    if (u?.kind === 'joint') return pt ? `Projeto conjunto: ${u.orgNames.join(' + ')}` : `Joint project: ${u.orgNames.join(' + ')}`;
    return pt ? 'Projeto de uma organização só' : 'A single-organisation project';
  }
  const parts: string[] = [];
  const bairros = Array.from(new Set(members.map(m => m.bairro).filter(Boolean)));
  if (bairros.length === 1) parts.push(pt ? `mesmo bairro (${bairros[0]})` : `same neighbourhood (${bairros[0]})`);
  else {
    let max = 0;
    for (const a of members) for (const b of members) { const d = km(a, b); if (d != null) max = Math.max(max, d); }
    if (max > 0 && max <= 5) parts.push(pt ? `a até ${Math.ceil(max)} km umas das outras` : `within ${Math.ceil(max)} km of each other`);
  }
  // The city's own water geography, when every member's site is on it.
  const all = (k: 'polder' | 'bacia' | 'corredor') => {
    const v = members.map(m => m.places?.[k]);
    return v.every(x => x && x === v[0]) ? v[0]! : null;
  };
  const polder = all('polder'), bacia = all('bacia'), corredor = all('corredor');
  if (polder) parts.push(pt ? `o mesmo pôlder (${polder})` : `the same polder (${polder})`);
  else if (bacia) parts.push(pt ? `a mesma bacia (${bacia.replace(/^Arroio /, 'arroio ')})` : `the same basin (${bacia})`);
  if (corredor) parts.push(pt ? `o mesmo corredor ecológico proposto (${corredor})` : `the same proposed ecological corridor (${corredor})`);
  const shared = (['flood', 'heat', 'landslide'] as HazardKey[]).filter(h => members.every(m => m.families.includes(h)));
  if (shared.length) parts.push(pt ? `o mesmo problema (${shared.map(h => HAZARD_LABEL[h].pt).join(', ')})` : `the same problem (${shared.map(h => HAZARD_LABEL[h].en).join(', ')})`);
  const familias = Array.from(new Set(members.map(m => m.familiaId).filter(Boolean)));
  if (familias.length === 1 && members.every(m => m.familiaId)) parts.push(pt ? 'o mesmo tipo de solução' : 'the same kind of solution');
  if (!parts.length) return pt ? NOTHING_SHARED.pt : NOTHING_SHARED.en;
  const s = parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join(', ')} ${pt ? 'e' : 'and'} ${parts[parts.length - 1]}`;
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export interface ProjectCard {
  memberIds: string[];
  orgNames: string[];
  places: Array<{ memberId: string; lat: number; lng: number; label: string }>;
  risks: HazardKey[];
  riskLabels: string[];
  solutions: string[];
  budget: { low: number; high: number } | null;
  /** Organisations whose budget is not closed yet — the sum leaves them out. */
  unpriced: string[];
  /** Priced at the pilot size said in Encontro 3, not one measured at a visit. */
  pilotSized: string[];
  /** Per kind of cost, the organisations whose sum leaves it out. */
  outside: Partial<Record<'obra' | 'estudos' | 'manutencao', string[]>>;
  horizon: Horizon;
  horizonLabel: string;
  /** Who sets the horizon, and why. */
  slowest: { orgName: string; why: string[] } | null;
  gaps: number;
  unvisited: string[];
  reason: string;
  /** The union of the members' plan connections, each with the organisation it came from. */
  planLinks: Array<PlanLink & { orgName: string }>;
  /** Who lives around the project's places, 2022 Census, each tract once. Coordination view: with race (D3). */
  census: CensusAround | null;
  censusLine: { text: string; source: string } | null;
}

/**
 * What every pre-portfolio sum leaves out, said once: no published price at
 * community scale exists for the detailed design and the technical lead's work
 * (w3-studies: "sem referência de preço publicada"), nor for managing the
 * project and mobilising the community. Named, never estimated.
 */
export const ALWAYS_OUTSIDE_PT = ['projeto executivo e o trabalho do responsável técnico', 'gestão do projeto e mobilização da comunidade'];
export const OUTSIDE_LABEL_PT: Record<'obra' | 'estudos' | 'manutencao', string> = {
  obra: 'a obra ainda sem preço',
  estudos: 'estudos e licenças a cotar',
  manutencao: 'a manutenção',
};

/** Layer 2 — a project's card, from its members. Instant; no model. */
export function projectCard(memberIds: string[], orgs: PortfolioOrg[], lang: Lang = 'pt'): ProjectCard {
  const pt = lang === 'pt';
  const ms = memberIds.map(id => orgs.find(o => o.memberId === id)).filter((m): m is PortfolioOrg => !!m);
  const risks = (['flood', 'heat', 'landslide'] as HazardKey[]).filter(h => ms.some(m => m.families.includes(h)));
  const priced = ms.filter(m => m.budget);
  const slowest = [...ms].sort((a, b) => HORIZON_ORDER.indexOf(b.horizon) - HORIZON_ORDER.indexOf(a.horizon))[0];
  const horizon: Horizon = slowest?.horizon ?? 'agora';
  return {
    memberIds: ms.map(m => m.memberId),
    orgNames: ms.map(m => m.orgName),
    // A joint unit carries every member's point; an organisation, its own.
    places: ms.flatMap(m => (m.unit?.kind === 'joint' && m.unit.points?.length
      ? m.unit.points
      : m.lat != null && m.lng != null ? [{ memberId: m.memberId, lat: m.lat, lng: m.lng, label: m.orgName }] : [])),
    risks,
    riskLabels: risks.map(h => HAZARD_LABEL[h][lang]),
    solutions: Array.from(new Set(ms.map(m => m.solutionLabel).filter((x): x is string => !!x))),
    budget: priced.length ? { low: priced.reduce((s, m) => s + m.budget!.low, 0), high: priced.reduce((s, m) => s + m.budget!.high, 0) } : null,
    unpriced: ms.filter(m => !m.budget).map(m => m.orgName),
    pilotSized: ms.filter(m => m.budget && !m.sizeMeasured).map(m => m.orgName),
    outside: (['obra', 'estudos', 'manutencao'] as const).reduce((acc, k) => {
      const who = ms.filter(m => m.outside?.includes(k)).map(m => m.orgName);
      return who.length ? { ...acc, [k]: who } : acc;
    }, {} as Partial<Record<'obra' | 'estudos' | 'manutencao', string[]>>),
    horizon,
    horizonLabel: HORIZON_LABEL[horizon][lang],
    slowest: slowest && slowest.horizon !== 'agora' ? { orgName: slowest.orgName, why: slowest.horizonWhy } : null,
    gaps: ms.reduce((s, m) => s + m.gaps, 0),
    unvisited: ms.filter(m => !m.visited).map(m => m.orgName),
    reason: ms.length ? reasonFor(ms, lang) : (pt ? 'Projeto vazio' : 'Empty project'),
    planLinks: ms.flatMap(m => (m.planLinks ?? []).map(l => ({ ...l, orgName: m.orgName }))),
    ...projectCensus(ms, lang),
  };
}

/** The members' tracts merged by id — two circles that overlap count once. */
function projectCensus(ms: PortfolioOrg[], lang: Lang): { census: CensusAround | null; censusLine: { text: string; source: string } | null } {
  // A tract inside two members' circles: its shares add, capped at the whole tract
  // (exact when the circles don't overlap; at most a small over-count when they do).
  const merged: Record<string, WeightedTract> = {};
  for (const m of ms) for (const [id, t] of Object.entries(m.censusTracts ?? {})) {
    const prev = merged[id];
    merged[id] = prev ? { ...t, share: Math.min(1, (prev.share ?? 1) + (t.share ?? 1)) } : t;
  }
  const census = summariseTracts(merged);
  const places = ms.filter(m => m.censusTracts && Object.keys(m.censusTracts).length).length;
  // Trees when any member's solution acts on heat (D2).
  const heat = ms.some(m => relevanceFor(m.solutionId)?.heat);
  return { census, censusLine: combinedCensusLine(census, places, { lang, withRace: true, heat }) };
}

/** The key layer 3 caches a narrative under — the member set, order-free. */
export const memberSetKey = (memberIds: string[]) => [...memberIds].sort().join('|');
