// ============================================================================
// WHAT A GROUP OF PROJECTS HAS, AND WHAT IT STILL NEEDS
// ============================================================================
// The step between "these organisations fit together" and "this can be put in
// front of the city or a funder" (docs/portfolio-assessment.md, 16 Dec 2026).
// Six criteria — risk reduction, readiness, municipal fit, cost, type of
// capital, fundability — and an ordered list of what to do next.
//
// ── Rules ───────────────────────────────────────────────────────────────────
//   · No model in this file. The same facts always give the same reading.
//   · It describes the EVIDENCE, never the community: what is there, what is
//     missing, and what nobody has recorded yet — three different things. No
//     score, and nothing is called a failure.
//   · One calculation for both places it shows: the synergy report's programme
//     lines and the pre-portfolio's groups.
//   · Hazard is the OFFICIAL class at the marked site (server/services/
//     sgbPointHazard.ts) — never a neighbourhood average, never our own index.
//   · Money is the pre-note's published-price estimate, as `projectCard` sums it.
//   · A priority closes when the fact changes. There is no box to tick.
//
// ⚠️ DRAFT RULES, awaiting the finance review: the destinations' requirements,
// the size limits and the type of capital (`REQUIREMENTS_REVIEWED`).
// ============================================================================

import { projectCard, type PortfolioOrg } from './preportfolio';
import { strengthOf } from './solution-strengths';
import { estimateRetentionM3, NBS_EVENT_SCALE } from './nbs-performance';
import { studyRequirement } from './w3-dossier';
import { approvalRequirement } from './nbs-approvals';
import { prenoteInputFromSections, prenoteSolution } from './e4-prenote';
import { resolveOrgProfileOptionId } from './cbo-field-catalog';
import type { HazardKey } from './site-knowledge';

type Lang = 'pt' | 'en';

/** Who may see it. 'oef' = admin accounts only, until the rules are reviewed; then 'coordination'. */
export const ASSESSMENT_AUDIENCE: 'oef' | 'coordination' = 'oef';
export const maySeeAssessment = (isAdmin: boolean): boolean => isAdmin || (ASSESSMENT_AUDIENCE as string) === 'coordination';
export const REQUIREMENTS_REVIEWED = false;

// ── The evidence ─────────────────────────────────────────────────────────────

/** Facts the board's card does not carry. Attached by the server, only for those who may see the assessment. */
export interface AssessEvidence {
  /** Official class at the marked site, 0–4; ≥ 3 is high. Null = no place marked. */
  hazards: Array<{ hazard: HazardKey; level: number; source: string }> | null;
  areaM2: number | null;
  units: number | null;
  /** A study the solution's ficha asks for and the record does not show as done. */
  study: { pt: string; en: string } | null;
  /** Who has to authorise it on this land. Empty = nobody. Null = cannot tell yet. */
  approvals: string[] | null;
  cnpj: 'yes' | 'no' | null;
  funded: 'yes' | 'no' | null;
  /** Has managed a project above R$ 200 mil. */
  largeBudget: 'yes' | 'no' | null;
  maintainer: 'yes' | 'no' | null;
  /** Accepted the data-use term in force. Null = not looked up. */
  consent: 'yes' | 'no' | null;
  /** Recorded by the coordination (`withRecords`). Absent = nothing recorded. */
  permit?: 'requested' | 'given';
  /** Confirmed projects of funding applications (shared/call-context.ts). Said beside the reading, never counted in it. */
  calls?: CallEvidence[];
}
/** One project of an application: requested, never granted. */
export interface CallEvidence {
  label: string;
  orgName: string;
  asked: { low: number; high: number } | null;
  nature: Array<{ name: string; solutionId: string | null }>;
  noLandDocument: boolean;
}

// ── What the coordination records by hand ────────────────────────────────────
// Facts that happen outside the platform. Each one closes a step; emptying it
// opens the step again.

export interface ProjectRecord {
  permit?: 'requested' | 'given';
  /** Who looks after it once it is built. */
  upkeep?: string;
}
/** A joint project has its own record: a permission one member got alone is not the group's. */
export const recordKey = (u: PortfolioOrg): string => (u.unit?.kind === 'joint' ? `project:${u.unit.projectId}` : u.memberId);
export function cleanRecords(raw: unknown): Record<string, ProjectRecord> {
  const out: Record<string, ProjectRecord> = {};
  for (const [k, v] of Object.entries((raw && typeof raw === 'object' ? raw : {}) as Record<string, any>).slice(0, 200)) {
    const permit = v?.permit === 'requested' || v?.permit === 'given' ? v.permit : undefined;
    const upkeep = String(v?.upkeep ?? '').trim().slice(0, 200);
    if (permit || upkeep) out[k.slice(0, 80)] = { ...(permit ? { permit } : {}), ...(upkeep ? { upkeep } : {}) };
  }
  return out;
}
export function withRecords(orgs: PortfolioOrg[], records: Record<string, ProjectRecord> | null | undefined): PortfolioOrg[] {
  return orgs.map(u => {
    const r = records?.[recordKey(u)];
    if (!r || !u.evidence) return u;
    return { ...u, evidence: { ...u.evidence, ...(r.permit ? { permit: r.permit } : {}), ...(r.upkeep?.trim() ? { maintainer: 'yes' as const } : {}) } };
  });
}

const field = (sections: unknown, sec: string, k: string): string =>
  String((sections as any)?.[sec]?.fields?.[k]?.value ?? '').trim();
/**
 * ⚠️ A profile answer is stored as the LABEL that was tapped ("Sim, temos
 * CNPJ") and, in older records, as its id. Comparing with the id alone read
 * every CNPJ in the network as "not recorded". The catalogue resolves both;
 * "não temos certeza" is neither yes nor no, so it stays unknown.
 */
const answer = (sections: unknown, f: string): string | null => resolveOrgProfileOptionId(f, field(sections, 'org_profile', f));
const yesNo = (id: string | null): 'yes' | 'no' | null => (id === 'yes' || id === 'no' ? id : null);

/** The evidence of one record. The hazards come from the server, which holds the maps; so does consent, added later (`withConsent`). */
export function evidenceFrom(
  sections: unknown,
  hazards: AssessEvidence['hazards'],
): AssessEvidence {
  const input = prenoteInputFromSections(sections);
  const sol = prenoteSolution(input);
  const study = sol ? studyRequirement(sol.id, input.site) : null;
  const tenure = field(sections, 'intervention_site', 'land_tenure');
  const funded = yesNo(answer(sections, 'funding_history'));
  const biggest = answer(sections, 'biggest_project_budget');
  const maintains = field(sections, 'operations_sustain', 'who_maintains') || (input.ops?.who_maintains ?? '');
  return {
    hazards,
    areaM2: sol?.areaM2 ?? null,
    units: sol?.units ?? null,
    study: study ? { pt: study.pt, en: study.en } : null,
    approvals: sol && tenure ? (approvalRequirement(sol.id, tenure)?.bodies ?? []).map(b => b.name) : null,
    cnpj: yesNo(answer(sections, 'has_cnpj')),
    funded,
    largeBudget: biggest ? (biggest === 'gt-200k' ? 'yes' : 'no') : funded === 'no' ? 'no' : null,
    maintainer: maintains ? (maintains === 'indefinido' ? 'no' : 'yes') : null,
    consent: null,
  };
}

/**
 * A joint project is one unit. Its place is every member's place; what an
 * ORGANISATION brings (a CNPJ, a track record) is there when any member has
 * it, because one of them can receive for all.
 */
export function jointEvidence(joint: AssessEvidence, members: AssessEvidence[]): AssessEvidence {
  const any = (k: 'cnpj' | 'funded' | 'largeBudget'): 'yes' | 'no' | null =>
    members.some(m => m[k] === 'yes') ? 'yes' : members.some(m => m[k] === null) ? null : 'no';
  const placed = members.filter(m => m.hazards);
  const worst = new Map<HazardKey, { hazard: HazardKey; level: number; source: string }>();
  for (const h of placed.flatMap(m => m.hazards!)) if ((worst.get(h.hazard)?.level ?? -1) < h.level) worst.set(h.hazard, h);
  return {
    ...joint,
    hazards: placed.length ? Array.from(worst.values()) : null,
    cnpj: any('cnpj'), funded: any('funded'), largeBudget: any('largeBudget'),
  };
}

/** Every organisation behind the unit has to have accepted the term. `accepted` = member ids that did. */
export function withConsent(u: PortfolioOrg, accepted: Set<string>): PortfolioOrg {
  if (!u.evidence) return u;
  const ids = u.unit?.kind === 'joint' ? u.unit.memberIds : [u.memberId];
  return { ...u, evidence: { ...u.evidence, consent: ids.every(id => accepted.has(id)) ? 'yes' : 'no' } };
}

// ── The destination: ready FOR WHAT ──────────────────────────────────────────

export type DestinationId = 'prefeitura' | 'financiador-maior' | 'doacao-pequena';
export type PriorityId =
  | 'solucao' | 'lugar' | 'risco' | 'escala' | 'recorte' | 'tamanho' | 'preco' | 'medicao' | 'estudo'
  | 'planos' | 'contato' | 'autorizacao' | 'resposta' | 'cnpj' | 'historico' | 'manutencao' | 'consentimento';

export interface Destination {
  id: DestinationId;
  label: Record<Lang, string>;
  /** Project size it works with, in reais, with the source of the figure. Null = nobody has told us. */
  size: { min?: number; maxPerOrg?: number; source: Record<Lang, string> } | null;
  needs: PriorityId[];
}

const BASICS: PriorityId[] = ['solucao', 'lugar', 'tamanho', 'preco', 'consentimento'];
export const DESTINATIONS: Destination[] = [
  {
    id: 'prefeitura',
    label: { pt: 'Prefeitura', en: 'City government' },
    size: null,
    needs: [...BASICS, 'risco', 'estudo', 'planos', 'contato', 'autorizacao', 'resposta', 'manutencao'],
  },
  {
    id: 'financiador-maior',
    label: { pt: 'Financiador maior', en: 'Larger funder' },
    // shared/funding-sources.ts → fnma-fundo-clima: the one per-project range in the Rede's funding material.
    size: { min: 400_000, source: { pt: 'última chamada do FNMA / Fundo Clima: R$ 400 mil a 800 mil por projeto', en: 'last FNMA / Fundo Clima call: R$ 400,000 to 800,000 per project' } },
    needs: [...BASICS, 'risco', 'escala', 'medicao', 'estudo', 'autorizacao', 'resposta', 'cnpj', 'historico', 'manutencao'],
  },
  {
    id: 'doacao-pequena',
    label: { pt: 'Doação pequena', en: 'Small grant' },
    // shared/funding-sources.ts → fundo-casa.
    size: { maxPerOrg: 40_000, source: { pt: 'Fundo Casa, chamada do RS em 2024: até R$ 40 mil por organização', en: 'Fundo Casa, 2024 RS call: up to R$ 40,000 per organisation' } },
    needs: [...BASICS, 'recorte', 'manutencao'],
  },
];
export const destinationOf = (id: unknown): Destination | null => DESTINATIONS.find(d => d.id === id) ?? null;

// ── The reading ──────────────────────────────────────────────────────────────

/** 'tem' all of it · 'parte' some · 'falta' none · 'sem-registro' nobody recorded it. */
export type EvidenceState = 'tem' | 'parte' | 'falta' | 'sem-registro';
export const STATE_LABEL: Record<EvidenceState, Record<Lang, string>> = {
  tem: { pt: 'tem', en: 'in place' },
  parte: { pt: 'em parte', en: 'partly' },
  falta: { pt: 'falta', en: 'missing' },
  'sem-registro': { pt: 'sem registro', en: 'not recorded' },
};

export interface Measure {
  id: string;
  label: string;
  have: number;
  of: number;
  state: EvidenceState;
  /** Who does not have it, by name. */
  missing: string[];
  /** Whose record does not say. Never counted as missing. */
  unknown: string[];
}

export type CriterionId = 'risco' | 'prontidao' | 'municipio' | 'custo' | 'capital' | 'financiavel';
export interface Criterion {
  id: CriterionId;
  label: string;
  /** Null when the criterion is a description, not something to have or lack. */
  state: EvidenceState | null;
  headline: string;
  measures: Measure[];
  notes: string[];
  /**
   * What would be different with the funding applications. A second line: it
   * never changes the state, the counts or the next steps, because a request
   * is not a project on the platform and not money received.
   */
  withCalls: string[];
}

export interface Priority {
  id: PriorityId;
  criterion: CriterionId;
  /** The fact, with names. */
  gap: string;
  /** What to do about it. */
  action: string;
  /** Who can do it. */
  who: string;
  /** The chosen destination asks for this. True for all when none is chosen. */
  needed: boolean;
}

export interface GroupAssessment {
  orgNames: string[];
  destination: Destination | null;
  criteria: Criterion[];
  priorities: Priority[];
}

const CRITERION_LABEL: Record<CriterionId, Record<Lang, string>> = {
  risco: { pt: 'Redução de risco', en: 'Risk reduction' },
  prontidao: { pt: 'Prontidão do projeto', en: 'Project readiness' },
  municipio: { pt: 'Encaixe com o município', en: 'Municipal fit' },
  custo: { pt: 'Faixa de custo', en: 'Cost range' },
  capital: { pt: 'Tipo de recurso', en: 'Type of capital' },
  financiavel: { pt: 'Condições para receber', en: 'Fundability' },
};
const HAZARD: Record<HazardKey, Record<Lang, string>> = {
  flood: { pt: 'inundação', en: 'flood' },
  heat: { pt: 'calor', en: 'heat' },
  landslide: { pt: 'deslizamento', en: 'landslide' },
};

const HIGH = 3;
/** Below this a grant is small (the second band of `biggest_project_budget`). Draft, see the header. */
const SMALL_GRANT_BRL = 50_000;

const reais = (n: number, lang: Lang) => `R$ ${Math.round(n).toLocaleString(lang === 'pt' ? 'pt-BR' : 'en-US')}`;
const list = (names: string[], lang: Lang) =>
  names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} ${lang === 'pt' ? 'e' : 'and'} ${names[names.length - 1]}`;
const lowerFirst = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);
const upperFirst = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

function stateOf(have: number, of: number, unknown: number): EvidenceState {
  if (have === of) return 'tem';
  if (have > 0) return 'parte';
  return unknown === of ? 'sem-registro' : 'falta';
}
function measure(id: string, label: string, units: PortfolioOrg[], read: (u: PortfolioOrg) => 'yes' | 'no' | null): Measure {
  const answers = units.map(u => ({ name: u.orgName, a: read(u) }));
  const missing = answers.filter(x => x.a === 'no').map(x => x.name);
  const unknown = answers.filter(x => x.a === null).map(x => x.name);
  const have = answers.length - missing.length - unknown.length;
  return { id, label, have, of: units.length, state: stateOf(have, units.length, unknown.length), missing, unknown };
}
/** A criterion from its measures. One with nothing to measure says nothing. */
function together(ms: Measure[]): EvidenceState | null {
  const on = ms.filter(m => m.of > 0);
  if (!on.length) return null;
  if (on.every(m => m.state === 'tem')) return 'tem';
  if (on.every(m => m.state === 'sem-registro')) return 'sem-registro';
  return on.every(m => m.state === 'falta' || m.state === 'sem-registro') ? 'falta' : 'parte';
}

const highAt = (u: PortfolioOrg): HazardKey[] => (u.evidence?.hazards ?? []).filter(h => h.level >= HIGH).map(h => h.hazard);

export function assessGroup(memberIds: string[], orgs: PortfolioOrg[], opts: { destination?: DestinationId | null; receiver?: string | null; cityContact?: string | null; lang?: Lang } = {}): GroupAssessment {
  const lang = opts.lang ?? 'pt';
  const t = (pt: string, en: string) => (lang === 'pt' ? pt : en);
  const units = memberIds.map(id => orgs.find(o => o.memberId === id)).filter((u): u is PortfolioOrg => !!u);
  const card = projectCard(memberIds, orgs, lang);
  const destination = destinationOf(opts.destination);
  const n = units.length;
  const solved = units.filter(u => u.solutionId);
  const ev = (u: PortfolioOrg) => u.evidence;

  // ── 1 · Risk reduction ─────────────────────────────────────────────────────
  // Only sites with a high official class are asked the question: a project on
  // a low-hazard site is not "failing" to reduce a risk it does not have.
  const atRisk = units.filter(u => highAt(u).length);
  const strong = measure('forte', t('Solução forte para um risco alto do lugar', 'Solution rated strong for a high risk at the site'), atRisk,
    u => (!u.solutionId ? null : highAt(u).some(h => strengthOf(u.solutionId, h) === 'forte') ? 'yes' : 'no'));
  const calm = units.filter(u => ev(u)?.hazards?.length && !highAt(u).length).map(u => u.orgName);
  const noReading = units.filter(u => !ev(u)?.hazards?.length).map(u => u.orgName);
  const water = solved.flatMap(u => {
    const r = ev(u)?.areaM2 ? estimateRetentionM3(u.solutionId!, ev(u)!.areaM2!) : null;
    return r ? [{ name: u.orgName, ...r }] : [];
  });
  const riskNotes: string[] = [];
  if (calm.length) riskNotes.push(t(`Sem risco alto no mapa oficial, no lugar marcado: ${list(calm, lang)}.`, `No high risk on the official map at the marked site: ${list(calm, lang)}.`));
  if (noReading.length) riskNotes.push(t(`Sem leitura do mapa oficial no lugar: ${list(noReading, lang)}.`, `No official map reading at the site: ${list(noReading, lang)}.`));
  if (water.length) {
    const lo = Math.round(water.reduce((s, w) => s + w.min, 0)), hi = Math.round(water.reduce((s, w) => s + w.max, 0));
    const ref = NBS_EVENT_SCALE.find(e => e.id === 'microbasin')!;
    const pct = (hi / ref.volumeM3) * 100;
    const share = pct < 0.1 ? t('menos de 0,1%', 'under 0.1%') : t(`até ${pct.toFixed(1).replace('.', ',')}%`, `up to ${pct.toFixed(1)}%`);
    const fmt = (x: number) => x.toLocaleString(lang === 'pt' ? 'pt-BR' : 'en-US');
    riskNotes.push(t(
      `Água retida por chuva: ${fmt(lo)} a ${fmt(hi)} m³ (${list(water.map(w => w.name), lang)}), ${share} de um alagamento de microbacia. Ordem de grandeza: o volume de referência é um exemplo do Sarandi.`,
      `Water held per rain event: ${fmt(lo)} to ${fmt(hi)} m³ (${list(water.map(w => w.name), lang)}), ${share} of a micro-basin flood. Order of magnitude only: the reference volume is an example from Sarandi.`));
  }
  const risco: Omit<Criterion, 'withCalls'> = {
    id: 'risco', label: CRITERION_LABEL.risco[lang], state: together([strong]), measures: atRisk.length ? [strong] : [], notes: riskNotes,
    headline: atRisk.length
      ? t(`${strong.have} de ${strong.of} ${strong.of === 1 ? 'lugar' : 'lugares'} de risco alto com solução forte`, `${strong.have} of ${strong.of} high-risk ${strong.of === 1 ? 'site has' : 'sites have'} a strong solution`)
      : calm.length ? t('nenhum lugar com risco alto no mapa oficial', 'no site with a high risk on the official map') : t('ainda sem leitura do lugar', 'no site reading yet'),
  };

  // ── 2 · Readiness ──────────────────────────────────────────────────────────
  const solution = measure('solucao', t('Solução escolhida', 'Solution chosen'), units, u => (u.solutionId ? 'yes' : 'no'));
  const place = measure('lugar', t('Lugar marcado', 'Place marked'), units, u => (u.lat != null && u.lng != null ? 'yes' : 'no'));
  const sized = measure('tamanho', t('Tamanho definido', 'Size defined'), solved, u => (ev(u)?.areaM2 || ev(u)?.units ? 'yes' : 'no'));
  const priced = measure('preco', t('Com estimativa de custo', 'With a cost estimate'), solved, u => (u.budget ? 'yes' : 'no'));
  const visited = measure('visita', t('Tamanho medido na visita técnica', 'Size measured at the technical visit'), solved, u => (u.sizeMeasured ? 'yes' : 'no'));
  const needStudy = solved.filter(u => ev(u)?.study);
  const prontidao: Omit<Criterion, 'withCalls'> = {
    id: 'prontidao', label: CRITERION_LABEL.prontidao[lang], measures: [solution, place, sized, priced, visited], notes: [
      t(`Prazo para começar: ${card.horizonLabel}.`, `Time to start: ${card.horizonLabel}.`),
      ...(needStudy.length ? [t(`Estudo técnico a fazer: ${needStudy.map(u => `${u.orgName} (${ev(u)!.study!.pt})`).join(', ')}.`, `Technical study to do: ${needStudy.map(u => `${u.orgName} (${ev(u)!.study!.en})`).join(', ')}.`)] : []),
    ],
    state: needStudy.length && together([solution, place, sized, priced, visited]) === 'tem' ? 'parte' : together([solution, place, sized, priced, visited]),
    headline: t(`${sized.have} de ${n} com tamanho, ${visited.have} de ${n} medidos na visita, ${priced.have} de ${n} com custo`, `${sized.have} of ${n} sized, ${visited.have} of ${n} measured on site, ${priced.have} of ${n} costed`),
  };

  // ── 3 · Municipal fit ──────────────────────────────────────────────────────
  const plans = measure('planos', t('Ligada a um plano da cidade', 'Linked to a city plan'), solved, u => (u.planLinks === undefined ? null : u.planLinks.length ? 'yes' : 'no'));
  const toApprove = solved.filter(u => ev(u)?.approvals?.length);
  // Nothing recorded is "not recorded"; only a request still waiting is "missing".
  const permit = measure('autorizacao', t('Autorização dada', 'Authorisation given'), toApprove, u => (ev(u)!.permit === 'given' ? 'yes' : ev(u)!.permit === 'requested' ? 'no' : null));
  const contact = opts.cityContact?.trim() || null;
  const municipio: Omit<Criterion, 'withCalls'> = {
    id: 'municipio', label: CRITERION_LABEL.municipio[lang], measures: [plans, permit].filter(m => m.of),
    notes: contact ? [t(`Contato na prefeitura: ${contact}.`, `Contact in the city: ${contact}.`)] : [],
    state: together([plans, permit]),
    headline: [
      solved.length ? t(`${plans.have} de ${solved.length} ligadas a planos da cidade`, `${plans.have} of ${solved.length} linked to city plans`) : t('ainda sem solução para ligar aos planos', 'no solution to link to plans yet'),
      ...(toApprove.length ? [t(`${toApprove.length} ${toApprove.length === 1 ? 'precisa' : 'precisam'} de autorização`, `${toApprove.length} ${toApprove.length === 1 ? 'needs' : 'need'} an authorisation`)] : []),
    ].join(', '),
  };

  // ── 4 · Cost range ─────────────────────────────────────────────────────────
  const money = card.budget;
  const floor = destination?.size?.min;
  const perOrg = destination?.size?.maxPerOrg;
  const above = perOrg ? units.filter(u => u.budget && u.budget.low > perOrg) : [];
  const short = !!floor && (!money || money.high < floor);
  const custo: Omit<Criterion, 'withCalls'> = {
    id: 'custo', label: CRITERION_LABEL.custo[lang], measures: [],
    state: !destination?.size || !money ? null : floor ? (money.low >= floor ? 'tem' : money.high >= floor ? 'parte' : 'falta') : above.length ? 'parte' : 'tem',
    headline: money ? t(`${reais(money.low, lang)} a ${reais(money.high, lang)}`, `${reais(money.low, lang)} to ${reais(money.high, lang)}`) : t('ainda sem estimativa', 'no estimate yet'),
    notes: [
      ...(card.unpriced.length && money ? [t(`Fora da soma, sem valor: ${list(card.unpriced, lang)}.`, `Outside the sum, no figure: ${list(card.unpriced, lang)}.`)] : []),
      ...(destination?.size ? [t(`Referência para este destino: ${destination.size.source.pt}.`, `Reference for this destination: ${destination.size.source.en}.`)]
        : destination ? [t('O tamanho de projeto que interessa a este destino ainda precisa ser definido.', 'The project size that suits this destination still has to be defined.')] : []),
    ],
  };

  // ── 5 · Type of capital ────────────────────────────────────────────────────
  const small = units.filter(u => u.budget && u.budget.high < SMALL_GRANT_BRL).map(u => u.orgName);
  const larger = units.filter(u => u.budget && u.budget.high >= SMALL_GRANT_BRL).map(u => u.orgName);
  const assist = units.filter(u => !u.budget).map(u => u.orgName);
  const kinds = [
    ...(larger.length ? [{ k: t('doação maior ou obra da prefeitura', 'a larger grant or city works'), who: larger }] : []),
    ...(small.length ? [{ k: t('doação pequena', 'a small grant'), who: small }] : []),
    ...(assist.length ? [{ k: t('apoio técnico para fechar a proposta', 'technical help to finish the proposal'), who: assist }] : []),
  ];
  const capital: Omit<Criterion, 'withCalls'> = {
    id: 'capital', label: CRITERION_LABEL.capital[lang], state: null, measures: [],
    headline: kinds.map(k => k.k).join('; '),
    notes: [...kinds.map(k => `${upperFirst(k.k)}: ${list(k.who, lang)}.`),
      t('Nenhum projeto com receita registrada, então empréstimo não entra.', 'No project has revenue on record, so loans are not considered.')],
  };

  // ── 6 · Fundability ────────────────────────────────────────────────────────
  const cnpj = measure('cnpj', 'CNPJ', units, u => ev(u)?.cnpj ?? null);
  const funded = measure('financiada', t('Já recebeu financiamento', 'Has received funding'), units, u => ev(u)?.funded ?? null);
  const large = measure('historico', t('Já geriu mais de R$ 200 mil', 'Has managed over R$ 200,000'), units, u => ev(u)?.largeBudget ?? null);
  const upkeep = measure('manutencao', t('Quem cuida depois está definido', 'Upkeep has someone responsible'), units, u => ev(u)?.maintainer ?? null);
  const consent = measure('consentimento', t('Aceitou o termo de uso de dados', 'Accepted the data-use term'), units, u => ev(u)?.consent ?? null);
  // Who receives for the group. A unit that has left the group no longer does.
  const partner = opts.receiver?.startsWith('ext:') ? opts.receiver.slice(4).trim() : '';
  const receiverUnit = units.find(u => u.memberId === opts.receiver);
  const receiver = partner || receiverUnit?.orgName || null;
  const received = !!partner || receiverUnit?.evidence?.cnpj === 'yes';
  const financiavel: Omit<Criterion, 'withCalls'> = {
    id: 'financiavel', label: CRITERION_LABEL.financiavel[lang], measures: [cnpj, funded, large, upkeep, consent],
    notes: receiver ? [t(`Recebe pelo grupo: ${receiver}.`, `Receives for the group: ${receiver}.`)] : [],
    state: together([cnpj, funded, large, upkeep, consent]),
    headline: t(`${cnpj.have} de ${n} com CNPJ, ${large.have} de ${n} já geriram mais de R$ 200 mil`, `${cnpj.have} of ${n} with a CNPJ, ${large.have} of ${n} have managed over R$ 200,000`),
  };

  // ── What to do next ────────────────────────────────────────────────────────
  // In the order the finance reading gave them: risk, scale, numbers, stage,
  // land and permits, receiving the money, upkeep, consent. What the chosen
  // destination asks for comes first, in that same order.
  const out: Array<Omit<Priority, 'needed'>> = [];
  const COORD = t('a coordenação', 'the coordination');
  // "Who" names them, unless it is everybody: five names twice in one step is a wall.
  const whom = (names: string[]) => (n > 2 && names.length === n ? t('todas as organizações', 'all the organisations') : list(units.map(u => u.orgName).filter(x => names.includes(x)), lang));
  const withCoord = (names: string[]) => t(`${COORD} com ${whom(names)}`, `${COORD} with ${whom(names)}`);
  const TECH = t('apoio técnico', 'technical support');
  const withTech = (names: string[]) => t(`${TECH} com ${whom(names)}`, `${TECH} with ${whom(names)}`);
  const add = (p: Omit<Priority, 'needed'>) => { out.push(p); };
  const open = (m: Measure) => [...m.missing, ...m.unknown];

  const weak = atRisk.filter(u => u.solutionId && strong.missing.includes(u.orgName));
  if (weak.length) add({
    id: 'risco', criterion: 'risco',
    gap: t(
      `Solução sem efeito forte sobre o risco alto do lugar: ${weak.map(u => `${u.orgName} (${lowerFirst(u.solutionLabel ?? '')}; risco alto de ${list(highAt(u).map(h => HAZARD[h].pt), lang)})`).join(', ')}.`,
      `Solution without a strong effect on the site's high risk: ${weak.map(u => `${u.orgName} (${lowerFirst(u.solutionLabel ?? '')}; high ${list(highAt(u).map(h => HAZARD[h].en), lang)} risk)`).join(', ')}.`),
    action: t('Rever com o apoio técnico: combinar com uma solução forte para esse risco, trocar, ou apresentar o projeto pelos outros benefícios que ele traz.', 'Review with technical support: combine it with a solution that is strong for that risk, change it, or present the project for its other benefits.'),
    who: withTech(weak.map(u => u.orgName)),
  });
  if (short && money) add({
    id: 'escala', criterion: 'custo',
    gap: t(`O grupo soma até ${reais(money.high, lang)}; a referência deste destino começa em ${reais(floor!, lang)}.`, `The group adds up to ${reais(money.high, lang)} at most; this destination's reference starts at ${reais(floor!, lang)}.`),
    action: t(`Juntar outros lugares ou ampliar os atuais. Faltam pelo menos ${reais(floor! - money.high, lang)}.`, `Add other sites or enlarge the current ones. At least ${reais(floor! - money.high, lang)} more is needed.`),
    who: COORD,
  });
  if (above.length) add({
    id: 'recorte', criterion: 'custo',
    gap: t(`Acima de ${reais(perOrg!, lang)} por organização: ${list(above.map(u => u.orgName), lang)}.`, `Above ${reais(perOrg!, lang)} per organisation: ${list(above.map(u => u.orgName), lang)}.`),
    action: t('Separar uma primeira etapa que caiba nesse valor e funcione sozinha.', 'Set apart a first stage that fits this amount and works on its own.'),
    who: withCoord(above.map(u => u.orgName)),
  });
  if (solution.missing.length) add({
    id: 'solucao', criterion: 'prontidao',
    gap: t(`Sem solução escolhida: ${list(solution.missing, lang)}.`, `No solution chosen: ${list(solution.missing, lang)}.`),
    action: t('Fechar a solução com a organização no Encontro 4.', 'Settle the solution with the organisation in Encontro 4.'),
    who: withCoord(solution.missing),
  });
  if (place.missing.length) add({
    id: 'lugar', criterion: 'prontidao',
    gap: t(`Sem lugar marcado: ${list(place.missing, lang)}.`, `No place marked: ${list(place.missing, lang)}.`),
    action: t('Marcar o lugar no mapa.', 'Mark the place on the map.'),
    who: list(place.missing, lang),
  });
  if (sized.missing.length) add({
    id: 'tamanho', criterion: 'prontidao',
    gap: t(`Sem tamanho: ${list(sized.missing, lang)}.`, `No size: ${list(sized.missing, lang)}.`),
    action: t('Definir a área ou a quantidade. Sem isso não há custo nem efeito estimado.', 'Define the area or the quantity. Without it there is no cost and no estimated effect.'),
    who: withTech(sized.missing),
  });
  const onlyPrice = priced.missing.filter(x => !sized.missing.includes(x));
  if (onlyPrice.length) add({
    id: 'preco', criterion: 'custo',
    gap: t(`Com tamanho, mas sem preço de referência: ${list(onlyPrice, lang)}.`, `Sized, but with no reference price: ${list(onlyPrice, lang)}.`),
    action: t('Pedir um orçamento local.', 'Ask for a local quote.'),
    who: withCoord(onlyPrice),
  });
  const stated = visited.missing.filter(x => !sized.missing.includes(x));
  if (stated.length) add({
    id: 'medicao', criterion: 'prontidao',
    gap: t(`Tamanho informado, ainda não medido: ${list(stated, lang)}.`, `Size stated, not measured yet: ${list(stated, lang)}.`),
    action: t('Medir no local e registrar na visita técnica.', 'Measure on site and record it in the technical visit.'),
    who: TECH,
  });
  if (needStudy.length) add({
    id: 'estudo', criterion: 'prontidao',
    gap: t(`Estudo técnico a fazer: ${needStudy.map(u => `${u.orgName} (${ev(u)!.study!.pt})`).join(', ')}.`, `Technical study to do: ${needStudy.map(u => `${u.orgName} (${ev(u)!.study!.en})`).join(', ')}.`),
    action: needStudy.length > 1 ? t('Contratar junto para o grupo e guardar o resultado no registro de cada uma.', 'Commission it together for the group and keep the result in each record.') : t('Contratar e guardar o resultado no registro.', 'Commission it and keep the result in the record.'),
    who: t(`${COORD} com ${TECH}`, `${COORD} with ${TECH}`),
  });
  if (plans.missing.length) add({
    id: 'planos', criterion: 'municipio',
    gap: t(`Sem ligação encontrada com os planos da cidade: ${list(plans.missing, lang)}.`, `No link found with the city's plans: ${list(plans.missing, lang)}.`),
    action: t('Perguntar à secretaria em qual prioridade o projeto pode entrar.', 'Ask the city department which priority the project could fall under.'),
    who: COORD,
  });
  // Asked only where it can be recorded: a board group, never a line of the report (undefined).
  if (opts.cityContact !== undefined && !contact && (toApprove.length || destination?.id === 'prefeitura')) add({
    id: 'contato', criterion: 'municipio',
    gap: t('Sem contato na prefeitura registrado para este grupo.', 'No contact in the city on record for this group.'),
    action: t('Definir com quem falar na prefeitura e registrar aqui.', 'Find who to talk to in the city and record it here.'),
    who: COORD,
  });
  const toAsk = toApprove.filter(u => !ev(u)!.permit);
  const waiting = toApprove.filter(u => ev(u)!.permit === 'requested').map(u => u.orgName);
  if (toAsk.length) {
    const bodies = Array.from(new Set(toAsk.flatMap(u => ev(u)!.approvals!)));
    add({
      id: 'autorizacao', criterion: 'municipio',
      gap: t(`${toAsk.length > 1 ? 'Precisam' : 'Precisa'} de autorização, sem pedido registrado: ${list(toAsk.map(u => u.orgName), lang)}.`, `${toAsk.length > 1 ? 'Need' : 'Needs'} an authorisation, no request on record: ${list(toAsk.map(u => u.orgName), lang)}.`),
      action: t(`${toAsk.length > 1 ? 'Levar os pedidos juntos a' : 'Fazer o pedido a'}: ${list(bodies, lang)}.`, `${toAsk.length > 1 ? 'Take the requests together to' : 'Make the request to'}: ${list(bodies, lang)}.`),
      who: withCoord(toAsk.map(u => u.orgName)),
    });
  }
  if (waiting.length) add({
    id: 'resposta', criterion: 'municipio',
    gap: t(`Pedido de autorização feito, sem resposta registrada: ${list(waiting, lang)}.`, `Authorisation requested, no answer on record: ${list(waiting, lang)}.`),
    action: t('Acompanhar a resposta e registrar quando sair.', 'Follow up and record the answer when it comes.'),
    who: COORD,
  });
  if (!received && (cnpj.missing.length || cnpj.unknown.length)) {
    const holders = units.filter(u => ev(u)?.cnpj === 'yes').map(u => u.orgName);
    add({
      id: 'cnpj', criterion: 'financiavel',
      gap: [
        ...(receiver ? [t(`Definida para receber, sem CNPJ registrado: ${receiver}.`, `Named to receive, with no CNPJ on record: ${receiver}.`)] : []),
        ...(cnpj.missing.length ? [t(`Sem CNPJ: ${list(cnpj.missing, lang)}.`, `No CNPJ: ${list(cnpj.missing, lang)}.`)] : []),
        ...(cnpj.unknown.length ? [t(`CNPJ não informado: ${list(cnpj.unknown, lang)}.`, `CNPJ not stated: ${list(cnpj.unknown, lang)}.`)] : []),
      ].join(' '),
      action: !cnpj.missing.length ? t('Perguntar se tem CNPJ.', 'Ask whether it has a CNPJ.')
        : holders.length ? t(`Combinar quem recebe o recurso pelo grupo. Com CNPJ: ${list(holders, lang)}.`, `Agree who receives the funds for the group. With a CNPJ: ${list(holders, lang)}.`)
        : t('Encontrar uma organização parceira com CNPJ para receber o recurso.', 'Find a partner organisation with a CNPJ to receive the funds.'),
      who: COORD,
    });
  }
  if (!large.have && !received) add({
    id: 'historico', criterion: 'financiavel',
    gap: t('Nenhuma organização do grupo tem registro de ter gerido mais de R$ 200 mil.', 'No organisation in the group has a record of managing over R$ 200,000.'),
    action: t('Definir quem administra o recurso e com que apoio.', 'Decide who manages the funds and with what support.'),
    who: COORD,
  });
  if (open(upkeep).length) add({
    id: 'manutencao', criterion: 'financiavel',
    gap: t(`Sem definição de quem cuida depois: ${whom(open(upkeep))}.`, `Nobody named for upkeep: ${whom(open(upkeep))}.`),
    action: t('Combinar quem cuida, com que frequência e com que recurso.', 'Agree who looks after it, how often and with what money.'),
    who: withCoord(open(upkeep)),
  });
  if (consent.missing.length) add({
    id: 'consentimento', criterion: 'financiavel',
    gap: t(`Ainda sem aceite do termo de uso de dados: ${whom(consent.missing)}.`, `Data-use term not accepted yet: ${whom(consent.missing)}.`),
    action: t('Pedir o aceite antes de mostrar o projeto fora da Rede.', 'Ask for it before showing the project outside the network.'),
    who: withCoord(consent.missing),
  });

  // ── With the applications: a line beside each criterion, outside every count ──
  const calls = units.flatMap(u => (ev(u)?.calls ?? []).map(c => ({ u, c })));
  const said: Partial<Record<CriterionId, string[]>> = {};
  for (const label of Array.from(new Set(calls.map(x => x.c.label)))) {
    const own = calls.filter(x => x.c.label === label);
    const per = t(`Com a candidatura ${label}`, `With the ${label} application`);
    const say = (id: CriterionId, pt: string, en: string) => { (said[id] ??= []).push(`${per}: ${t(pt, en)}`); };
    const helps = own.flatMap(({ u, c }) => {
      if (!open(strong).includes(u.orgName)) return [];
      const hit = c.nature.flatMap(p => highAt(u).filter(h => p.solutionId && strengthOf(p.solutionId, h) === 'forte').map(h => ({ p, h })))[0];
      return hit ? [{ org: c.orgName, part: lowerFirst(hit.p.name), h: hit.h }] : [];
    });
    if (helps.length) say('risco',
      `${helps.map(x => `${x.org} inclui ${x.part}, solução forte para ${HAZARD[x.h].pt}`).join('; ')}.`,
      `${helps.map(x => `${x.org} includes ${x.part}, rated strong for ${HAZARD[x.h].en}`).join('; ')}.`);
    const chosen = own.filter(x => !x.u.solutionId && x.c.nature.length);
    if (chosen.length) say('prontidao',
      `${chosen.map(x => `${x.c.orgName} propõe ${lowerFirst(x.c.nature[0].name)}`).join('; ')}. Na plataforma ainda não há solução escolhida.`,
      `${chosen.map(x => `${x.c.orgName} proposes ${lowerFirst(x.c.nature[0].name)}`).join('; ')}. No solution is chosen on the platform yet.`);
    const land = Array.from(new Set(own.filter(x => x.c.noLandDocument).map(x => x.c.orgName)));
    if (land.length) say('municipio', `sem documento de uso do terreno apresentado: ${list(land, lang)}.`, `no land-use document presented: ${list(land, lang)}.`);
    const asked = own.filter(x => x.c.asked);
    if (asked.length) {
      const sum = (a: { low: number; high: number }) => (a.low === a.high ? reais(a.low, lang) : `${reais(a.low, lang)} ${t('a', 'to')} ${reais(a.high, lang)}`);
      say('custo',
        `${asked.map(x => `${x.c.orgName} pede ${sum(x.c.asked!)}`).join('; ')}. Pedido, ainda não aprovado, fora da soma.`,
        `${asked.map(x => `${x.c.orgName} requests ${sum(x.c.asked!)}`).join('; ')}. Requested, not approved, outside the sum.`);
    }
  }

  const priorities = out.map(p => ({ ...p, needed: !destination || destination.needs.includes(p.id) }));
  return {
    orgNames: units.map(u => u.orgName),
    destination,
    criteria: [risco, prontidao, municipio, custo, capital, financiavel].map(c => ({ ...c, headline: upperFirst(c.headline), withCalls: said[c.id] ?? [] })),
    priorities: [...priorities.filter(p => p.needed), ...priorities.filter(p => !p.needed)],
  };
}

/**
 * The units behind a list of organisation names — a programme line of the
 * synergy report. A joint project stands for its members, once.
 */
export function unitsForNames(names: string[], orgs: PortfolioOrg[]): { ids: string[]; unknown: string[] } {
  const key = (s: string) => s.trim().toLowerCase();
  const ids: string[] = [], unknown: string[] = [];
  for (const name of names) {
    const u = orgs.find(o => key(o.orgName) === key(name)) ?? orgs.find(o => o.unit?.kind === 'joint' && o.unit.orgNames.some(x => key(x) === key(name)));
    if (!u) unknown.push(name);
    else if (!ids.includes(u.memberId)) ids.push(u.memberId);
  }
  return { ids, unknown };
}
