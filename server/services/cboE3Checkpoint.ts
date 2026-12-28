// ============================================================================
// E3 linear flow — server-templated checkpoints
// ============================================================================
// Encontro 3 turns a chosen site into a scoped project. Same architecture as
// E2 (see serveE2Checkpoint in cboAgent.ts): every stage boundary is a
// deterministic template, and the step is DERIVED from the saved fields rather
// than counted — so resume, park-and-return, and a session someone abandons
// halfway through all come free, and no beat can be skipped by a model that
// forgot where it was.
//
// The difference from E2 is what the workshop OWES at the end. W2 could close
// honestly on "we know where you want to work". W3 cannot close on a feeling:
// it has to hand back a project someone can act on — a solution, an area, a
// price range, an approving body, a maintenance answer, and a plain statement
// of what is still blocking it. All of that is computed in shared/w3-dossier.ts
// and shared/w3-sizing.ts, from the answers below plus what the fichas already
// say, with no model in the path. This file is the conversation that collects
// the missing half.
//
// ── Capacity ────────────────────────────────────────────────────────────────
// Organisations arrive at W3 in very different states — one has run financed
// projects and described its site in detail, another has never marked a place
// on a map. The dossier grades that (exploratory / emerging / established) and
// it changes two things only: who is proposed as the owner of each item, and
// what W3 claims to have produced. It never changes what is offered. An
// exploratory organisation leaves with a site visit to arrange rather than a
// project with a hole in it, which is more use to them and to the portfolio
// than a thin dossier that looks scoped.
// ============================================================================

import { wasFunded } from '@shared/org-answers';
import { isUploadNotice, moreUploadsComing, uploadBatchOf, uploadedFilename } from '@shared/cbo-upload-notices';
import { collapseRepeatedAnswer } from '@shared/cbo-chip-answers';
import { withPendingQuestion, reemitPending } from './pendingQuestion';
import { CRITERIA, MAX_CRITERIA, parseCriteria, criteriaSentence, WHO, HARDEST, hardestOptions, type CriterionId, type WhoId, type HardestId } from '@shared/w3-criteria';
import { parseDocumentNotes, parseDocumentMeasures, studyProposal, DOCUMENT_NOTES_FIELD, CONVERSATION_SOURCE, type DocumentMeasure } from '@shared/w3-document-notes';
import { studyRequirement as studyStillNeeded, studiesDone, COMPLETABLE_STUDIES, STUDIES_DONE_FIELD } from '@shared/w3-dossier';
import { sizeDoubt, orderMeasuresFor, measureFits, type SizeDoubt } from '@shared/w3-size-check';
import { PENDING_FIELD, parsePending } from '@shared/pending-question';
import type { CboState } from '@shared/cbo-schema';
import { buildDossier, portfolioState, type W3Input } from '@shared/w3-dossier';
import { buildRoadmap, type RoadmapObservation } from '@shared/w3-roadmap';
import { eligibleQuestions, getW3Question, type QuestionContext } from '@shared/w3-questions';
import type { W3Advice } from './w3Advisor';
import { mergeShortlist, topShortlist, visibleShelf, reserveFocusSeats } from '@shared/w3-solutions';
import { budgetLineFor, roundAreaM2, SOLUTION_COSTS, type BuildModel } from '@shared/w3-sizing';
import { NBS_SCALE_HONESTY } from '@shared/nbs-performance';
import {
  parseTests, serializeTests, upsertTest, testedIds, likedIds, testOf, seedTestsFromChosen,
  REACTION, type SolutionTest, type TestReaction,
} from '@shared/w3-tests';
import { buildSolutionTest, firstSentence } from '@shared/w3-solution-test';
import { portfolioTakeaway, buildComparison } from '@shared/w3-comparison';
import { WORRY_SUBTYPES, solutionPhotoPromptsFor, PHOTO_REASSURANCE } from '@shared/site-knowledge';
import { siteInSentence, siteLabel } from '@shared/site-name';
import { GAP_RETRIES, areaBandFor, ROUGH_AREA_SOURCE, CANNOT_GUESS } from '@shared/w3-gap-questions';
import { parseSpokenArea, SPOKEN_AREA_SOURCE } from '@shared/w3-area-speech';
import { detailQuestionFor } from '@shared/w3-detail-questions';
import { parseDig, pendingDig, type DigPairing } from '@shared/w3-dig';
import { getSolution, SOLUTION_MECHANISMS } from '@shared/nbs-catalog';
import { recordedSolutionIds, testsOf } from '@shared/recorded-solutions';
import { getSolutionFicha } from '@shared/nbs-solution-fichas';
import { E3_QUESTIONNAIRE, allowedOptionIds, checkOptionRule, askCopyFor, sectionsFieldReader } from '@shared/cbo-questionnaire';
import { scoreW3Maturity } from '@shared/w3-maturity';
import type { MaturityScore } from '@shared/cbo-schema';
import { cboFieldEnumOptions } from '@shared/cbo-field-catalog';
import { resolveOpenMapParams } from '@shared/cbo-map-presets';

type EventPusher = (event: any) => void;

/** Everything the engine needs from cboAgent, passed in rather than imported —
 *  cboAgent already imports this module, so the arrow only points one way. */
export interface E3Deps {
  /** Persist fields into a section, emitting field_update and saving state. */
  writeFields(sectionId: string, fields: Record<string, string>): void;
  /** Instrumentation: one row per beat, so drop-off is a GROUP BY. */
  recordCheckpoint(step: string): void;
  /** Chip-label normalisation, shared with E2 so the two match identically. */
  normChip(s: string): string;
  /**
   * Persist the encontro's maturity scores and tell the client.
   *
   * Optional so the simulation harness — which has no state store — runs
   * unchanged. In the server it is wired to the same path the score_maturity
   * tool uses, so the coordinator's roster sees these exactly as it sees E1's.
   */
  recordMaturity?(scores: MaturityScore[]): void;
  /**
   * Kick off the advisor pass and persist whatever it returns.
   *
   * Fire-and-forget by design, and fired at the one moment the organisation is
   * guaranteed to be busy: the instant they open the footprint map. They then
   * spend thirty to sixty seconds tracing a shape, which is longer than the
   * call takes — so the drafts are waiting by the time the next beat needs
   * them, and nothing ever waits on the model. A session where it fails, times
   * out or was never configured runs exactly as it does today.
   */
  /**
   * Walk the old detailing tail after the comparison. OFF in the product since
   * 2026-09-21 (JVP: "w3 should stop once they chose the ones they want to
   * compare… leave project detailing for w4 in which it is project based and
   * not cbo based"). The beats are kept — they are Encontro 4's raw material —
   * and the simulations that exercise them pass `true`.
   */
  tailEnabled?: boolean;
  /**
   * Skip the deliberation beats (the criteria question before the shelf, the two
   * questions each test asks). For the simulations and the specs that are about
   * something else; the product, the fuzzer and the deliberation spec run without it.
   * Per session: `_quick_tests: 'yes'`.
   */
  quickTests?: boolean;
  startAdvisor?(): void;
  /**
   * Read their files for what they say about each solution (w3DocumentReader).
   * Fire-and-forget and idempotent per set of files: calling it again with the
   * same files does nothing, with a new file it reads again.
   */
  startDocumentReader?(): void;
  documentReaderBusy?(): boolean;
  /** Bounded wait, used once: before a test card, so it carries what their files say. */
  awaitDocumentReader?(): Promise<void>;
  /**
   * Write the concept note's authored sections, once, at the close.
   *
   * Fire-and-forget for the same reason as the advisor: the organisation is
   * reading its closing card while it runs, and nothing waits on it. A session
   * where it fails, times out or was never configured downloads the
   * deterministic document, which is whole rather than degraded.
   */
  startConceptNote?(): void;
  /**
   * Write the questions THIS organisation should be asked, from what it has
   * shared — and, once they are answered, follow up on what opened.
   *
   * ⚠️ Fire-and-forget, like every other pass here, and fired five beats before
   * anything consumes it. Round 1 starts when the baseline is written (the
   * richest input the record will ever hold) and is read at the dig beat, after
   * money; round 2 starts the moment the last round-1 answer lands and is read
   * after the second-solution beat. Nothing waits: a round that has not arrived
   * falls back to the bank of eight, which is exactly today's behaviour.
   */
  startDig?(round: 1 | 2): void;
  /** Round 1 is being written right now. */
  digBusy?(): boolean;
  /** Bounded wait for it — used once, before the comparison. */
  awaitDig?(): Promise<void>;
  /**
   * Resolve once the advisor pass has settled, or after a short cap.
   *
   * Only the solution beat awaits it, because that is the only beat whose
   * output would be materially worse without it. Everything else reads whatever
   * happens to be there.
   */
  awaitAdvisor?(): Promise<void>;
  /** What is already in the organisation's drawer — so the material beat says
   *  "vocês já mandaram 3 arquivos" instead of asking blind. */
  docsBrief?(): Promise<{ count: number; images: number; names: string[] }>;
}

/** The chips E3 speaks, in one table — same rationale as E2C. */
const E3C = {
  confirmar: { pt: 'É isso ✓', en: "That's it ✓" },
  mudou: { pt: 'Mudou alguma coisa', en: 'Something changed' },
  verTodas: { pt: 'Ver todas as soluções', en: 'See all the solutions' },
  desenhar: { pt: 'Desenhar no mapa', en: 'Draw it on the map' },
  naoSeiTamanho: { pt: 'Ainda não sei o tamanho', en: "I don't know the size yet" },
  naoSeiQuantas: { pt: 'Ainda não sei quantas', en: "I don't know how many yet" },
  areaConfere: { pt: 'Confere ✓', en: 'That is right ✓' },
  fecharE3: { pt: 'Fechar o Encontro 3 ✓', en: 'Close Encontro 3 ✓' },
  podeFechar: { pt: 'Pode fechar ✓', en: 'Close it ✓' },
  criteriosPronto: { pt: 'Pronto, é isso', en: 'That is it' },
  criteriosPular: { pt: 'Prefiro não escolher agora', en: 'I would rather not choose now' },
  outraCoisaPega: { pt: '✍️ Outra coisa', en: '✍️ Something else' },
  estudoFeito: { pt: 'Sim, já temos esse estudo', en: 'Yes, we already have that study' },
  estudoFalta: { pt: 'Ainda não temos', en: 'We do not have it yet' },
  redesenhar: { pt: 'Quero desenhar de novo', en: 'I want to draw it again' },
  tamanhoConfirma: { pt: 'Sim, é isso mesmo', en: 'Yes, that is right' },
  mesmoTamanho: { pt: 'Sim, o mesmo tamanho', en: 'Yes, the same size' },
  outroTamanho: { pt: 'Outro tamanho', en: 'A different size' },
  pular: { pt: 'Prefiro pular', en: "I'd rather skip" },
  verDossie: { pt: 'Ver o resumo do projeto', en: 'See the project summary' },
  // An organisation with no pin used to be offered "Desenhar no mapa", which
  // bailed with an apology and handed the turn to the model — a dead end in
  // exactly the scenario the workshop most needs to handle well.
  marcarAgora: { pt: 'Marcar o lugar agora', en: 'Mark the place now' },
  seguirSemLugar: { pt: 'Seguir sem o lugar', en: 'Carry on without it' },
  // ── The loop (COUGAR meeting 2026-09-10, Ana 2026-09-15) ──────────────────
  // "Qual vocês querem testar primeiro?" — Robson's wording. A test is one
  // solution's card (what it needs, what blocks it, what it does, what it costs)
  // and one reaction; then back to the shelf or on to the comparison. The
  // reaction chips live in shared/w3-tests.ts (REACTION) because the same value
  // has a written form on the page.
  // The door (COUGAR biweekly 2026-09-15): before testing, what is missing —
  // site photos, what Robson's visit left, documents. Uploads go through the
  // ordinary chat picker; the advisor starts only after this answer, so the
  // shelf reads what arrives here instead of what was there a minute earlier.
  mandarAgora: { pt: '📎 Mandar agora', en: '📎 Send now' },
  jaMandamos: { pt: 'Já mandamos tudo', en: 'We already sent everything' },
  seguirSemMaterial: { pt: 'Seguir sem', en: 'Carry on without' },
  prontoSeguir: { pt: 'Pronto, pode seguir', en: "Done, let's continue" },
  mandarMais: { pt: '📎 Mandar mais', en: '📎 Send more' },
  testarOutra: { pt: 'Testar outra solução', en: 'Test another solution' },
  verComparacao: { pt: 'Ver a comparação', en: 'See the comparison' },
  detalharAgora: { pt: 'Detalhar agora', en: 'Go into detail now' },
  deixarPraDepois: { pt: 'Deixar pra depois', en: 'Leave it for later' },
  testarMaisUma: { pt: 'Testar mais uma', en: 'Test one more' },
  // ⚠️ Kept for sessions parked at the OLD second-solution ask. A card that is
  // still on somebody's screen sends these labels, and dropping them hands the
  // turn to the model at the last beat of the workshop.
  outraSolucao: { pt: 'Levar mais uma solução', en: 'Take one more solution' },
  soEssa: { pt: 'Só essa por enquanto', en: 'Just this one for now' },
  // ⚠️ Likewise the old impact beat's answers. The figure now sits on the test
  // card and the reaction is about the solution, but a session parked at "o
  // que vocês acham desse número?" still answers with these.
  fazSentido: { pt: 'Faz sentido', en: 'That makes sense' },
  pareceMuito: { pt: 'Parece muito', en: 'Sounds like a lot' },
  parecePouco: { pt: 'Parece pouco', en: 'Sounds like little' },
  serve: { pt: 'Serve, é isso mesmo', en: "That works, that's it" },
  escreverZero: { pt: 'Prefiro escrever do zero', en: "I'd rather write it fresh" },
  // ⚠️ The agent's own sentence offers to "confirmar, COMPLETAR ou escrever de
  // outro jeito" and the chips offered no way to complete: take the paragraph
  // whole, or retype it. An organisation wanting to add one sentence to a good
  // paragraph took it unchanged and lost the detail. (backlog #37)
  completar: { pt: 'Quero completar', en: 'I want to add to it' },
  // The two that reach the composer instead of answering. Every open beat used
  // to offer exactly one thing to tap — "Prefiro pular". (backlog #36)
  escrever: { pt: '✍️ Quero escrever', en: '✍️ I want to write' },
  gravar: { pt: '🎤 Quero gravar um áudio', en: '🎤 I want to record a voice note' },
  // ⚠️ The size beat offered two roads — trace it, or record that nobody knows
  // — and an organisation that knows its yard is "uns trinta por vinte" had to
  // take the second. A size said out loud is not a measurement, and it is not
  // nothing either: it is recorded with its provenance and priced with the same
  // caveat as a comparison. See shared/w3-area-speech.ts. (JVP, 2026-09-07)
  dizerTamanho: { pt: '✍️ Escrever o tamanho', en: '✍️ Write the size' },
  falarTamanho: { pt: '🎤 Falar o tamanho', en: '🎤 Say the size out loud' },
} as const;

/**
 * The message the "Começar Encontro 3" button sends, in both languages.
 * Deliberately narrow — see the gate at the entry beat for why anything looser
 * swallows the other phase-3 surface.
 */
const E3_ENTRY = /^\s*(vamos come[çc]ar o encontro 3|let'?s start encontro 3)\b/i;
/**
 * What the client sends when an organisation comes back to a workshop it left
 * open — the entry line again, or the resume chip. ⚠️ Neither was handled once
 * `_e3_opened` was set: both fell through to the model, so an organisation
 * that parked at the comparison and came back the next day got a free
 * conversation instead of its own next beat.
 */
const E3_RESUME = /^\s*(continuar da fase 3|continue from phase 3|continuar|continue)\.?\s*$/i;
const E3_RESUME_CARD = /^\s*(continuar da fase 3|continue from phase 3)\.?\s*$/i;
// ⚠️ The resume card sends "Continuar da Fase 3." — WITH the full stop. The
// old pattern ended right after the number, so the line fell to the model
// ("Como deseja prosseguir?") instead of the encontro's own question
// (screenshots of a skipped org's first open, 22 Oct 2026).

/**
 * The traced ring, as [lat, lng] pairs, out of the map payload's `[footprint]`
 * line. Absent on every other map session — E2 pins nothing to trace.
 */
export function footprintRing(payload: string): Array<[number, number]> {
  const line = /^- \[footprint\] (.+)$/m.exec(payload);
  if (!line) return [];
  const pts = line[1]
    .trim()
    .split(/\s+/)
    .map(pair => pair.split(',').map(Number))
    .filter(([lat, lng]) => Number.isFinite(lat) && Number.isFinite(lng))
    .map(([lat, lng]) => [lat, lng] as [number, number]);
  return pts.length >= 3 ? pts : [];
}

const SITE = 'intervention_site';
const TYPE = 'intervention_type';
const IMPACT = 'impact_monitoring';
const OPS = 'operations_sustain';

/**
 * Serve one E3 beat, or return false to let the model take the turn.
 *
 * Returns true when it has fully handled the turn (and pushed a `done`).
 */
/**
 * The door every caller uses. The question this encontro last asked is on the
 * record, the incoming message is read against it BEFORE any handler runs, and
 * an answer that matches an option can never be handed to the model — see
 * shared/pending-question.ts for the contract and what it cost not to have it.
 */
export async function serveE3Checkpoint(
  cboId: string,
  userMessage: string,
  state: CboState,
  pushEvent: EventPusher,
  lang: string,
  turnKind: string | undefined,
  deps: E3Deps,
): Promise<boolean> {
  if (state.phase !== 3) return false;
  return withPendingQuestion({
    label: 'e3', cboId, state, sectionId: TYPE, userMessage, turnKind, lang, pushEvent,
    writeFields: (sectionId, fields) => deps.writeFields(sectionId, fields),
    isControlLine: raw => E3_ENTRY.test(raw) || E3_RESUME.test(raw),
    inner: (msg, kind, push) => serveE3Inner(cboId, msg, state, push, lang, kind, deps),
  });
}

async function serveE3Inner(
  cboId: string,
  userMessage: string,
  state: CboState,
  pushEvent: EventPusher,
  lang: string,
  turnKind: string | undefined,
  deps: E3Deps,
): Promise<boolean> {
  if (state.phase !== 3) return false;
  const isPt = lang === 'pt';
  const raw = collapseRepeatedAnswer(userMessage.split('\n[LANGUAGE:')[0].trim());

  const fieldsOf = (sectionId: string) =>
    ((state.sections as any)[sectionId]?.fields ?? {}) as Record<string, { value?: unknown }>;
  const read = (sectionId: string) => (k: string) =>
    String(fieldsOf(sectionId)[k]?.value ?? '').trim();
  const site = read(SITE);
  const type = read(TYPE);
  const impact = read(IMPACT);
  const ops = read(OPS);

  const siteName = site('site_name');
  const bairro = site('bairro');
  const worry = site('site_worry');
  // W2 stores the coordinates under the private names; the dossier accepts both.
  const hasSitePin = !!site('_site_lat') && !!site('_site_lng');
  const chosen = type('chosen_solutions')
    ? type('chosen_solutions').split(',').map(s => s.trim()).filter(Boolean)
    : [];
  const areaM2 = Number(site('site_area_m2')) || 0;

  const say = (pt: string, en: string) =>
    pushEvent({ type: 'chat', content: isPt ? pt : en, role: 'assistant' } as any);

  const ask = (
    qPt: string,
    qEn: string,
    // `action` reaches the composer instead of (or as well as) answering:
    // 'write' focuses the input, 'record' starts the recorder,
    // 'write_then_answer' does both. See the QuestionCard in cbo-profile.tsx.
    // `handoff` marks an option whose answer is DELIBERATELY the model's
    // ("Mudou alguma coisa" → a conversation that repairs the record). Without
    // it, an option nobody handles is a bug (shared/pending-question.ts).
    opts: Array<{ pt: string; en: string; dPt?: string; dEn?: string; action?: string; handoff?: boolean }>,
    // Which field this question fills — recorded with the pending question, so
    // an answer to a RE-ASKED question is accepted even though the field is
    // already set (shared/pending-question.ts).
    forField?: string,
  ) =>
    pushEvent({
      type: 'ask_user',
      ...(forField ? { forField } : {}),
      question: isPt ? qPt : qEn,
      options: opts.map(o => ({
        label: isPt ? o.pt : o.en,
        description: isPt ? (o.dPt ?? '') : (o.dEn ?? ''),
        ...(o.action ? { action: o.action } : {}),
        ...(o.handoff ? { handoff: true } : {}),
      })),
    } as any);

  const finish = (detail: string): true => {
    pushEvent({ type: 'done', summary: `E3 checkpoint (${detail})` } as any);
    console.log(`[cbo] timing for ${cboId}: model=template rounds=0 first_event=0ms total=0ms kind=system detail=e3-${detail}`);
    deps.recordCheckpoint(detail);
    return true;
  };

  /**
   * The solutions and the area AS THEY STAND, not as they stood when the turn
   * began.
   *
   * `chosen` and `areaM2` above are a snapshot taken at the top of this
   * function, and several beats write before they read: confirmSolution appends
   * a second solution and closes in the same turn. Reading the snapshot there
   * built the dossier from the previous list — an organisation that added a
   * bioswale beside its garden got a closing card showing only the garden,
   * which is precisely the case the four-state verdict exists to handle.
   */
  /** The type section as plain strings — what the every-era readers take. */
  const typeRecord = (): Record<string, string> =>
    Object.fromEntries(Object.entries(fieldsOf(TYPE)).map(([k, v]) => [k, String(v?.value ?? '')]));
  // Every era of record (shared/recorded-solutions.ts): `chosen_solutions`
  // first — derived from the reactions since the loop, so identical for every
  // record the loop wrote — else the first era's NAMES in `solution_types`.
  const liveSolutions = () => recordedSolutionIds(typeRecord());
  const liveArea = () => Number(read(SITE)('site_area_m2')) || 0;
  /** The dig, read live: the pass lands mid-session and the beat must see it. */
  const liveDig = () => parseDig(read(TYPE)('dig_json'));
  const livePairing = (): DigPairing | null => {
    try {
      const v = read(TYPE)('dig_pairing_json');
      return v ? (JSON.parse(v) as DigPairing) : null;
    } catch {
      return null;
    }
  };
  const liveUnits = () => Number(read(TYPE)('intervention_units')) || 0;
  const liveBuild = () => (read(TYPE)('construction_model') || undefined) as BuildModel | undefined;

  /**
   * The tests, read live — written mid-turn by the beats below.
   *
   * `ensureTests` is the bridge: a session from before the loop existed holds
   * a `chosen_solutions` and no tests. It is called at the top of every beat
   * that reads tests, NOT only at the entry, because the board's Fechar/reopen
   * sets `phase` and clears nothing — so such a session never passes through
   * openW3 again.
   */
  const liveTests = (): SolutionTest[] => parseTests(read(TYPE)('solution_tests_json'));
  const writeTests = (tests: SolutionTest[]) => {
    // `chosen_solutions` is derived from the reactions, every time, so nothing
    // downstream has to learn a second field. See shared/w3-tests.ts.
    deps.writeFields(TYPE, { solution_tests_json: serializeTests(tests), chosen_solutions: likedIds(tests).join(',') });
  };
  const ensureTests = (): SolutionTest[] => {
    const have = liveTests();
    if (have.length) return have;
    const chosenIds = read(TYPE)('chosen_solutions').split(',').map(v => v.trim()).filter(Boolean);
    if (chosenIds.length) {
      const seeded = seedTestsFromChosen(have, chosenIds);
      if (seeded.length) deps.writeFields(TYPE, { solution_tests_json: serializeTests(seeded) });
      return seeded;
    }
    // ⚠️ The FIRST era: names in `solution_types`, no ids, no tests (Conceito
    // Arte, prod 11 Nov 2026). Read with the same reader E4 and the board use —
    // reading only the two later eras sent her "Fechar o Encontro 3 ✓" to the
    // test shelf. Read, not written: the board tells the eras apart by whether
    // `solution_tests_json` exists (cohortRoutes `firstEra`), so a seed stored
    // here would rewrite her history as tests she never took.
    return testsOf(typeRecord());
  };
  /** The solution whose card is being built or reacted to right now. */
  const openTest = () => read(TYPE)('_test_open');

  /** Whatever the advisor returned, if it finished. Never required. */
  const readAdvice = (): W3Advice | null => {
    try {
      const raw = read(TYPE)('_advice_json');
      return raw ? (JSON.parse(raw) as W3Advice) : null;
    } catch {
      return null;
    }
  };
  const advice = readAdvice();

  const questionCtx = (): QuestionContext => {
    const sols = liveSolutions();
    return {
      solutions: sols,
      familias: sols.map(id => getSolution(id)?.familiaId).filter(Boolean) as string[],
      tenure: site('land_tenure'),
      currentUse: site('current_use'),
      siteName: siteName,
      worry: site('site_worry'),
      areaM2: liveArea(),
      siteStory: site('site_story'),
      hasFundingHistory: wasFunded({
        prior_project_scale: (state.sections as any).org_profile?.fields?.prior_project_scale?.value,
        funding_history: (state.sections as any).org_profile?.fields?.funding_history?.value,
      }),
      needsStudy: false,
    };
  };

  const w3Input = (): W3Input => ({
    site: Object.fromEntries(
      Object.entries(fieldsOf(SITE)).map(([k, v]) => [k, String(v?.value ?? '')]),
    ),
    org: Object.fromEntries(
      Object.entries(fieldsOf('org_profile')).map(([k, v]) => [k, String(v?.value ?? '')]),
    ),
    solutions: liveSolutions(),
    ...(liveArea() ? { areaM2: liveArea() } : {}),
    w3: {
      ...Object.fromEntries(Object.entries(fieldsOf(TYPE)).map(([k, v]) => [k, String(v?.value ?? '')])),
      ...Object.fromEntries(Object.entries(fieldsOf(IMPACT)).map(([k, v]) => [k, String(v?.value ?? '')])),
      ...Object.fromEntries(Object.entries(fieldsOf(OPS)).map(([k, v]) => [k, String(v?.value ?? '')])),
    },
  });

  // ── Enum chips, from the manifest ──────────────────────────────────────────
  // The option list is whatever the catalog holds MINUS whatever the stored W2
  // answer excludes — so a city maintenance partnership is simply not offered
  // on land the organisation owns, rather than offered and then rejected on the
  // write. The rule itself lives in shared/cbo-questionnaire.ts.
  const manifestRead = sectionsFieldReader(state.sections as any, OPS);
  const enumChips = (sectionId: string, field: string) => {
    const all = cboFieldEnumOptions(sectionId, field) ?? [];
    const allowed = sectionId === OPS ? allowedOptionIds(E3_QUESTIONNAIRE, field, manifestRead) : null;
    const kept = allowed ? all.filter(o => allowed.includes(o.id)) : all;
    return kept.length >= 2 ? kept : all;
  };
  const askEnum = (sectionId: string, field: string, qPt: string, qEn: string): true => {
    const copy = askCopyFor(E3_QUESTIONNAIRE, field, manifestRead, isPt ? 'pt' : 'en');
    const opts = enumChips(sectionId, field);
    ask(copy ?? qPt, copy ?? qEn, opts.map(o => ({ pt: o.pt, en: o.en })), field);
    return finish(`ask-${field}`);
  };
  /**
   * Resolve a chip label back to the option id it came from — and refuse an id
   * the stored W2 answer excludes.
   *
   * ⚠️ Filtering the chips is not enough, and a simulation proved it: the
   * "Parceria com a prefeitura" chip is correctly absent on land the
   * organisation owns, but the answer does not only arrive by tapping a chip.
   * A typed reply, or the model relaying one, reaches this function with the
   * label intact — and the first version wrote it straight through, so the one
   * guarantee the manifest layer exists to give was bypassed by the very flow
   * that renders it. The organisation would have left W3 with a maintenance
   * agreement the city cannot sign.
   */
  const enumIdFromChip = (sectionId: string, field: string, chip: string): string | null => {
    const n = deps.normChip(chip);
    const hit = (cboFieldEnumOptions(sectionId, field) ?? []).find(
      o => deps.normChip(o.pt) === n || deps.normChip(o.en) === n,
    );
    if (!hit) return null;
    if (sectionId === OPS && !checkOptionRule(E3_QUESTIONNAIRE, field, hit.id, manifestRead).ok) {
      return null;
    }
    return hit.id;
  };

  // ── Beat 0 · pick up where W2 left off ────────────────────────────────────
  const openW3 = (): true => {
    // ⚠️ An organisation that never pinned a place has a BAIRRO, not a site.
    // Telling it "no Encontro 2 vocês marcaram Rubem Berta" claims something
    // that did not happen, and it is the org least able to argue with us about
    // its own record. Name what actually exists, and say plainly what W3 will
    // do about the gap rather than opening on a fiction.
    if (!hasSitePin) {
      const where = bairro.split(',')[0].trim();
      say(
        `Bem-vindas ao Encontro 3. Hoje a gente testa soluções pra esse lugar: cada uma mostra o que precisa, o que se espera dela e quanto custa. No fim, vocês saem com uma comparação.\n\nUma coisa só: ${where ? `vocês falaram do **${where}**, mas` : ''} ainda não tem um lugar marcado no mapa. Dá pra seguir mesmo assim — o que der pra fechar hoje fica fechado, e o resto espera o ponto.`,
        `Welcome to Encontro 3. Today we test solutions for this place: each one shows what it needs, what to expect from it and what it costs. At the end you leave with a comparison.\n\nOne thing first: ${where ? `you told us about **${where}**, but ` : ''}there is still no place marked on the map. We can carry on anyway — whatever can be settled today gets settled, and the rest waits for the pin.`,
      );
      ask('Como prefere?', 'How would you like to do it?', [
        { pt: E3C.marcarAgora.pt, en: E3C.marcarAgora.en, dPt: 'Abre o mapa', dEn: 'Opens the map' },
        { pt: E3C.seguirSemLugar.pt, en: E3C.seguirSemLugar.en, dPt: 'A gente marca depois', dEn: 'We will mark it later' },
      ]);
      deps.writeFields(TYPE, { _e3_opened: 'yes' });
      deps.startDocumentReader?.(); // files from earlier encontros: read them while the room settles
      return finish('open-no-site');
    }
    // ⚠️ Never the raw coordinate string. A pin dropped without a search result
    // is stored as "Ponto marcado (-30.0577, -51.1936)" and the reverse-geocode
    // that repairs it fails soft — so this sentence asked a real organisation to
    // confirm a latitude, twice, in the line that opens the workshop.
    // See shared/site-name.ts (backlog #40).
    const place = siteInSentence(siteName, bairro, isPt ? 'pt' : 'en');
    say(
      `Bem-vindas ao Encontro 3. No Encontro 2 vocês marcaram **${place}** e me contaram o que preocupa ali. Hoje a gente testa soluções pra esse lugar: cada uma mostra o que precisa, o que se espera dela e quanto custa. No fim, vocês saem com uma comparação.\n\nSó pra começar do lugar certo — ainda é **${place}**?`,
      `Welcome to Encontro 3. In Encontro 2 you marked **${place}** and told me what worries you there. Today we test solutions for this place: each one shows what it needs, what to expect from it and what it costs. At the end you leave with a comparison.\n\nJust so we start in the right place — is it still **${place}**?`,
    );
    ask('Confere?', 'Is that right?', [
      { pt: E3C.confirmar.pt, en: E3C.confirmar.en },
      { pt: E3C.mudou.pt, en: E3C.mudou.en, dPt: 'Me conta o que mudou', dEn: 'Tell me what changed', handoff: true },
    ]);
    deps.writeFields(TYPE, { _e3_opened: 'yes' });
    // ⚠️ The document reader DOES start here. It takes ~54 s and is keyed on the
    // set of files, so reading what was sent in Encontros 1 and 2 now costs
    // nothing if more arrive at the door (the read simply runs again) — and it
    // is the difference between the first test card carrying what their files
    // say and that card appearing before the reading has landed.
    deps.startDocumentReader?.();
    // The advisor no longer starts here: it starts when the material beat
    // closes (afterMaterial), so a photo uploaded at the door is read by the
    // shelf rather than arriving one beat too late — the same defect this pass
    // was moved once already to fix.
    return finish('open');
  };

  // ── Beat 0a · what is missing, before the shelf ───────────────────────────
  /**
   * COUGAR biweekly 2026-09-15: "explicit prompt at the Workshop 3 entry asking
   * for missing information (photos, expert visits, coordinator notes) before
   * the module begins", through the ordinary chat upload. Asked once; skipped
   * for a session already past the shelf.
   */
  const askMaterial = async (): Promise<true> => {
    const docs = (await deps.docsBrief?.().catch(() => null)) ?? null;
    const already = docs && docs.count > 0
      ? {
          pt: `vocês já mandaram ${docs.count === 1 ? 'um arquivo' : `${docs.count} arquivos`}${docs.images ? ` (${docs.images === 1 ? 'uma imagem' : `${docs.images} imagens`})` : ''}`,
          en: `you have already sent ${docs.count === 1 ? 'one file' : `${docs.count} files`}${docs.images ? ` (${docs.images === 1 ? 'one image' : `${docs.images} images`})` : ''}`,
        }
      : { pt: 'ainda não tem nenhum arquivo aqui', en: 'there is no file here yet' };
    // ⚠️ Photos of the SOLUTION's spot, named — not "a photo of the place". What
    // was asked for in Encontro 2 is the problem; what a card and a technical
    // visit need now is where they would act and its ground (Vila Flores, 24
    // Sept). And the room case said out loud: at Vila Flores nobody can
    // photograph their own site, so later is a real answer, not a skip.
    const shots = solutionPhotoPromptsFor(String(site('site_worry') ?? '').split(',').map(s => s.trim()).filter(Boolean));
    const list = (pt: boolean) => shots.map(p => `- ${pt ? p.pt : p.en}`).join('\n');
    say(
      `Antes de começar a testar, uma coisa: ${already.pt}. O que mais ajuda agora:\n\n${list(true)}\n- O que a **visita técnica** deixou (fotos, anotações) e qualquer **documento** — proposta, orçamento, planta\n\nTudo isso entra na leitura das soluções. ${PHOTO_REASSURANCE.pt}\n\n_Se vocês não estão no lugar agora, dá pra mandar depois pelo mesmo link — nada trava._`,
      `Before we start testing, one thing: ${already.en}. What helps most now:\n\n${list(false)}\n- Whatever the **technical visit** left (photos, notes) and any **document** — a proposal, a quote, a plan\n\nAll of it goes into the reading of the solutions. ${PHOTO_REASSURANCE.en}\n\n_If you are not at the place right now, you can send them later through the same link — nothing is held up._`,
    );
    ask('Falta mandar alguma coisa?', 'Anything still to send?', [
      { pt: E3C.mandarAgora.pt, en: E3C.mandarAgora.en, dPt: 'Abre pra escolher os arquivos', dEn: 'Opens the file chooser', action: 'upload_then_answer' },
      { pt: E3C.jaMandamos.pt, en: E3C.jaMandamos.en, dPt: 'Seguir com o que tem', dEn: 'Continue with what is here' },
      { pt: E3C.seguirSemMaterial.pt, en: E3C.seguirSemMaterial.en, dPt: 'Dá pra mandar depois', dEn: 'Can be sent later' },
    ]);
    deps.writeFields(TYPE, { _material_pending: 'yes' });
    return finish('ask-material');
  };

  /** The door closes: the reading starts NOW, with whatever arrived. */
  const afterMaterial = async (): Promise<true> => {
    deps.writeFields(TYPE, { _material_pending: '', _material_done: 'yes' });
    deps.startAdvisor?.();
    deps.startDocumentReader?.();
    // Written while they test, asked before the comparison (not in a tail that no longer runs).
    if (!tailEnabled()) deps.startDig?.(1);
    return await toShelf();
  };

  /** Which risk first (when they named more than one), then the shelf. */
  const quick = () => deps.quickTests === true || type('_quick_tests') === 'yes';

  // ── What weighs most for them — once, before any option is on the table ───
  // shared/w3-criteria.ts has the reasons. Up to two, one tap at a time; the
  // comparison is ordered by them and says how each solution does on each.
  const askCriteria = (picked: CriterionId[]): true => {
    const left = CRITERIA.filter(c => !picked.includes(c.id));
    if (!picked.length) {
      say(
        'Antes de olhar as soluções, uma pergunta: **o que pesa mais pra vocês na hora de escolher?** Não tem resposta certa — é o que vai ordenar a comparação no fim.',
        'Before looking at the solutions, one question: **what weighs most for you when choosing?** There is no right answer — it is what orders the comparison at the end.',
      );
    }
    deps.writeFields(TYPE, { _criteria_pending: 'yes' });
    ask(
      picked.length ? 'Marcado ✓ Mais uma coisa que pesa?' : 'O que pesa mais? Pode marcar até duas — uma por vez.',
      picked.length ? 'Noted ✓ One more thing that weighs?' : 'What weighs most? You can pick up to two — one at a time.',
      [
        ...left.map(c => ({ pt: c.chipPt, en: c.chipEn, dPt: c.dPt, dEn: c.dEn })),
        picked.length
          ? { pt: E3C.criteriosPronto.pt, en: E3C.criteriosPronto.en, dPt: 'Seguir pras soluções', dEn: 'On to the solutions' }
          : { pt: E3C.criteriosPular.pt, en: E3C.criteriosPular.en, dPt: 'Comparar sem ordenar', dEn: 'Compare without ordering' },
      ],
    );
    return finish('ask-criteria');
  };

  const toShelf = async (): Promise<true> => {
    if (namedWorries().length > 1 && !site('_worry_focus_done')) {
      const asked = askWhichWorry();
      if (asked) return asked;
    }
    if (!quick() && type('_criteria_done') !== 'yes') return askCriteria(parseCriteria(type('_choice_criteria')));
    return await askSolution();
  };

  /**
   * Beat 0b · which of the named risks this project is for.
   *
   * ⚠️ Asked here, deterministically, because the model asked it and threw the
   * answer away. A real run: the organisation said "a água — alaga, fica
   * parada, entra na escola", the agent replied "Água é a prioridade 💧", and
   * nothing wrote it. `site_worry` stayed "heat, flood", the shortlist ranks on
   * its FIRST value, and twenty-four hours later Encontro 3 opened with "todas
   * respondem ao que vocês contaram — pra sol forte, falta de sombra" and led
   * with a heat solution. (backlog #39)
   *
   * Only when they named more than one. An organisation with a single worry has
   * already answered this, and asking again is the repetition the W2/W3 overlap
   * audit exists to stop.
   */
  const namedWorries = () =>
    read(SITE)('site_worry').split(',').map(v => v.trim()).filter(Boolean);

  const askWhichWorry = (): true => {
    const ids = namedWorries();
    const opts = ids
      .map(id => WORRY_SUBTYPES.find(w => w.id === id))
      .filter((w): w is (typeof WORRY_SUBTYPES)[number] => !!w);
    if (opts.length < 2) return false as unknown as true;
    deps.writeFields(SITE, { _worry_focus_pending: 'yes' });
    say(
      'No Encontro 2 vocês marcaram mais de uma coisa que preocupa nesse lugar. Pra escolher a solução certa, preciso saber qual delas esse projeto vai enfrentar primeiro.',
      'In Encontro 2 you marked more than one thing that worries you about this place. To pick the right solution I need to know which one this project takes on first.',
    );
    ask(
      'Qual delas pesa mais no dia a dia?',
      'Which one weighs most day to day?',
      opts.map(w => ({ pt: `${w.pt} — ${w.dPt}`, en: `${w.en} — ${w.dEn}` })),
    );
    return finish('ask-worry-focus');
  };

  /** Send them to E2's own site map. W3 does not reinvent that step. */
  const openSiteMap = (detail: string): true => {
    pushEvent({
      type: 'open_map',
      params: resolveOpenMapParams(
        { preset: 'e2_site_focused', focusZone: bairro.split(',')[0].trim() },
        isPt ? 'pt' : 'en',
      ),
    } as any);
    return finish(detail);
  };

  // ── Beat 1 · the solution ─────────────────────────────────────────────────
  // ── What their own files speak about, and they have not tested ───────────
  // ⚠️ A staging run uploaded a visit report that measures the soil, advises
  // against one solution and recommends another — and then tested three
  // solutions the report never mentions, because the worry they picked (heat)
  // drove the shelf. Every card carried the same place-level conditions and
  // not one of the report's findings. The shelf now pins what the files speak
  // about, and the comparison asks once before closing over them.
  const spokenByFiles = (): Array<{ id: string; stance: string; source: string }> => {
    const tested = testedIds(ensureTests());
    const seen = new Set<string>();
    const rank = (st: string) => (st === 'a-favor' ? 0 : st === 'contra' ? 1 : 2);
    return parseDocumentNotes(type(DOCUMENT_NOTES_FIELD))
      .filter(n => n.solutionId !== '*' && !tested.includes(n.solutionId) && !!getSolution(n.solutionId))
      .sort((a, b) => rank(a.stance) - rank(b.stance))
      .filter(n => (seen.has(n.solutionId) ? false : (seen.add(n.solutionId), true)))
      .map(n => ({ id: n.solutionId, stance: n.stance, source: n.sourceFilename }));
  };
  const stanceWord = (st: string) => (st === 'a-favor' ? { pt: 'a favor', en: 'in favour' } : st === 'contra' ? { pt: 'contra', en: 'against' } : { pt: 'com uma condição', en: 'with a condition' });
  /** A chip carries ONE sentence. The advisor's full reasoning is on the list above it. */
  const chipLine = (text: string) => {
    const first = firstSentence(String(text ?? ''));
    return first.length > 130 ? `${first.slice(0, 127).trimEnd()}…` : first;
  };

  const askSolution = async (): Promise<true> => {
    // Give the reading a moment to land, and say what is happening.
    //
    // The pass started when this workshop opened, so it usually has a head
    // start of however long they took to read the recap and tap a chip. When it
    // has not finished, waiting a few seconds beats serving a list that ignored
    // their photos — and an unexplained pause after someone uploaded six
    // photographs reads as the app hanging, while a named one reads as being
    // listened to.
    if (deps.awaitAdvisor && !advice) {
      const label = isPt
        ? 'Olhando as fotos e o que vocês mandaram sobre o lugar…'
        : 'Looking at your photos and what you sent about the place…';
      pushEvent({ type: 'thinking_step', step: { id: 'w3-advisor', label, status: 'active' } } as any);
      await deps.awaitAdvisor();
      pushEvent({ type: 'thinking_step', step: { id: 'w3-advisor', label, status: 'complete' } } as any);
    }

    const fresh = readAdvice();
    const base = topShortlist({ site: w3Input().site }, isPt ? 'pt' : 'en', 27);
    // Their Encontro 2 picks lead; the agent reorders inside them and may add
    // one below with the tension named. See mergeShortlist.
    //
    // ⚠️ Minus what they already TESTED — not what they liked. This beat runs
    // every time they come back to the shelf, and the list once came back
    // identical: the garden they had just chosen still sitting at the top of
    // it. Tapping it fell through to the model, which in a deployment with no
    // key is silence, at the last beat of the workshop. A simulation found it;
    // no test did, because every scripted organisation politely picked a
    // different second solution.
    const already = testedIds(ensureTests());
    const entries = visibleShelf(
      reserveFocusSeats(mergeShortlist(base, fresh?.shortlist ?? [], isPt ? 'pt' : 'en').filter(e => !already.includes(e.solution.id))),
      4,
    );
    const fromFiles = spokenByFiles();
    for (const f of fromFiles.slice(0, 2)) {
      if (entries.some(e => e.solution.id === f.id)) continue;
      const entry = base.find(e => e.solution.id === f.id);
      if (!entry) continue;
      // Into the last seat that is not itself something the files speak about.
      let at = -1;
      // …and never a seat that answers what they said weighs most: those are
      // reserved (reserveFocusSeats), and the files do not outrank their own words.
      // (Read from the catalogue's mechanisms, not from the entry's `answersFocus`
      // flag: the merged shelf does not carry it, and the first version of this
      // guard protected nothing — the fuzzer's I5 found a shelf pinned empty of
      // the worry they had named.)
      const focusNow = namedWorries().find(w => w !== 'other');
      const answersFocusNow = (id: string) => !!focusNow && (SOLUTION_MECHANISMS[id] ?? []).includes(focusNow as any);
      const focusSeats = entries.filter(e => answersFocusNow(e.solution.id)).length;
      for (let i = entries.length - 1; i >= 0; i--) {
        const id = entries[i].solution.id;
        if (fromFiles.some(x => x.id === id)) continue;
        // Keep at least the two seats that answer their worry (or all of them, if fewer).
        if (answersFocusNow(id) && focusSeats <= 2) continue;
        at = i; break;
      }
      if (entries.length < 4) entries.push(entry); else if (at >= 0) entries[at] = entry;
    }
    // ⚠️ THE GUARANTEE, stated where it can be checked: while something untested
    // still answers the worry they said weighs most, the shelf shows at least one.
    // reserveFocusSeats and the pin above both aim at this; one walk in 2,400 of
    // the fuzzer (an advisor pick outside their grupos + files pinned) still
    // reached a shelf without it, so the last word is here.
    {
      const focusNow = namedWorries().find(w => w !== 'other');
      const answers = (id: string) => !!focusNow && (SOLUTION_MECHANISMS[id] ?? []).includes(focusNow as any);
      if (focusNow && entries.length && !entries.some(e => answers(e.solution.id))) {
        const best = base.find(e => answers(e.solution.id) && !already.includes(e.solution.id));
        if (best) {
          let at = entries.length - 1;
          while (at > 0 && fromFiles.some(x => x.id === entries[at].solution.id)) at--;
          if (entries.length < 4) entries.push(best); else entries[at] = best;
        }
      }
    }
    if (!entries.length) return await showComparison();
    // ⚠️ Say the shared half ONCE. Every card used to open with the same eight
    // words — "Responde ao que vocês contaram — pra água que junta e não escoa"
    // — so four options read as one, and the choice got made by ordering. When
    // they all share a reason it belongs above the list; the cards then carry
    // only what separates them, which is what each one demands.
    const shared = entries.length > 1 && entries.every(e => e.whyPt === entries[0].whyPt)
      ? (isPt ? entries[0].whyPluralPt : entries[0].whyPluralEn)
      : null;
    // A mixed shelf says which is which: the ones that answer what they said
    // weighs most, by name, and where the others come from. Without this the
    // room hears "sol forte é o que o projeto enfrenta" and then reads a list
    // it cannot connect to that sentence.
    const focusId = namedWorries().find(w => w !== 'other') ?? null;
    const several = namedWorries().length > 1;
    const focusSub = focusId ? WORRY_SUBTYPES.find(w => w.id === focusId) : null;
    const forFocus = entries.filter(e => e.answersFocus);
    if (focusSub && forFocus.length && forFocus.length < entries.length) {
      const names = (l: 'pt' | 'en') => forFocus.map(e => `**${e.solution[l].label}**`).join(l === 'pt' ? ' e ' : ' and ');
      say(
        `${several ? 'Vocês disseram que o que pesa mais é' : 'O que preocupa vocês nesse lugar é'} **${focusSub.dPt.toLowerCase()}** — ${names('pt')} ${forFocus.length === 1 ? 'responde' : 'respondem'} a isso. As outras vêm dos grupos que vocês marcaram no Encontro 2. Não é uma lista fechada: **nada fica descartado**, e dá pra ver as 27 quando quiser.`,
        `${several ? 'You said what weighs most is' : 'What worries you about this place is'} **${focusSub.dEn.toLowerCase()}** — ${names('en')} ${forFocus.length === 1 ? 'answers' : 'answer'} that. The others come from the grupos you marked in Encontro 2. It is not a closed list: **nothing is ruled out**, and you can see all 27 whenever you like.`,
      );
    } else say(
      shared
        ? `Os grupos que vocês marcaram viram isto aqui. **Todas ${shared}** — o que muda entre elas é o que cada uma exige. Não é uma lista fechada: **nada fica descartado**, e dá pra ver as 27 quando quiser.`
        : 'Os grupos que vocês marcaram viram isto aqui. Não é uma lista fechada — **nada fica descartado**, e dá pra ver as 27 quando quiser.',
      shared
        ? `The grupos you marked become these. **They all ${shared}** — what differs is what each one demands. It is not a closed list: **nothing is ruled out**, and you can see all 27 whenever you like.`
        : "The grupos you marked become these. It is not a closed list — **nothing is ruled out**, and you can see all 27 whenever you like.",
    );
    pushEvent({
      type: 'show_solution_options',
      items: entries.map(e => ({
        solutionId: e.solution.id,
        reason: isPt ? e.reasonPt : e.reasonEn,
        ...(e.caveatPt ? { caveat: isPt ? e.caveatPt : e.caveatEn } : {}),
      })),
    } as any);
    {
      const onShelf = fromFiles.filter(f => entries.some(e => e.solution.id === f.id));
      if (onShelf.length) {
        const list = (l: 'pt' | 'en') => onShelf.map(f => `**${l === 'pt' ? getSolution(f.id)!.pt.label : getSolution(f.id)!.en.label}** (${stanceWord(f.stance)[l]} — ${f.source})`).join('; ');
        say(
          `O que vocês mandaram fala de ${list('pt')}. ${onShelf.length === 1 ? 'Está' : 'Estão'} na lista — testar mostra o que o arquivo diz, no cartão.`,
          `What you sent speaks about ${list('en')}. ${onShelf.length === 1 ? 'It is' : 'They are'} on the list — testing shows what the file says, on the card.`,
        );
      }
    }
    // Robson's question, not ours. "Levar adiante" made the first tap a
    // commitment; "testar" makes it a look, and the loop makes looking cheap.
    ask(
      already.length ? 'Qual vocês querem testar agora?' : 'Qual vocês querem testar primeiro?',
      already.length ? 'Which one do you want to test now?' : 'Which one do you want to test first?',
      [
        ...entries.map(e => ({
          pt: e.solution.pt.label,
          en: e.solution.en.label,
          dPt: e.caveatPt ? '⚠ ' + chipLine(e.caveatPt) : chipLine(e.reasonPt),
          dEn: e.caveatEn ? '⚠ ' + chipLine(e.caveatEn ?? '') : chipLine(e.reasonEn),
        })),
        { pt: E3C.verTodas.pt, en: E3C.verTodas.en, dPt: 'As 27 do catálogo', dEn: 'All 27 in the catalogue' },
      ],
    );
    return finish('ask-solution');
  };

  /**
   * They picked one to TEST. Open the test, say what it is, and size it if
   * sizing buys a number — then the card.
   *
   * ⚠️ The footprint is per PLACE and asked once; the count is per SOLUTION and
   * asked per test. A real run added corredores verdes — priced per planted
   * tree — to a project whose 2.100 m² footprint had been drawn for a per-m²
   * solution, and printed a price per tree with no count (backlog #38). And
   * the reverse: a second per-unit solution used to inherit the first one's
   * count, because `intervention_units` was one field for the whole project.
   */
  const startTest = async (solutionId: string): Promise<true> => {
    const sol = getSolution(solutionId);
    const ficha = getSolutionFicha(solutionId);
    if (!sol || !ficha) return await askSolution();
    const tests = upsertTest(ensureTests(), { solutionId });
    deps.writeFields(TYPE, { solution_tests_json: serializeTests(tests), _test_open: solutionId });
    say(
      `Vamos testar **${sol.pt.label}**.\n\n${sol.pt.whatItIs}`,
      `Let's test **${sol.en.label}**.\n\n${sol.en.whatItIs}`,
    );
    const cost = SOLUTION_COSTS[solutionId];
    const test = testOf(tests, solutionId);
    // askArea knows which question this basis actually asks — the footprint
    // for a per-m² solution (once per place: a second per-m² test reuses the
    // outline), the ficha's own note and then the count for one priced per
    // unit or per project (per solution: two counted solutions do not share).
    if (cost?.basis !== 'm2') {
      if (test?.units !== undefined) return await showTestCard(solutionId);
      return await askArea(solutionId);
    }
    // ⚠️ Every measured solution confirms ITS size — one tap when the place's
    // footprint is right for it. Gating this on `_area_asked` was the bug: a
    // counted solution tested first set it to 'not-applicable', and the green
    // roof tested next was priced over the whole site without a question.
    // …ONCE PER SURFACE, though. Two ground solutions share the size already
    // confirmed for the ground; the question returns only when the surface
    // changes (a roof after a garden), because that is when the number does.
    if (test?.areaM2 === undefined) {
      const surfaceOf = (id: string) => (id === 'teto-verde' ? 'roof' : 'ground');
      const prior = tests.find(t => t.solutionId !== solutionId && t.areaM2 !== undefined
        && SOLUTION_COSTS[t.solutionId]?.basis === 'm2' && surfaceOf(t.solutionId) === surfaceOf(solutionId));
      if (!prior) return await askArea(solutionId);
      // ⚠️ SHOWN, never inherited in silence. "Ground" is two words for a strip
      // of earth and a cemented yard, and the second test took the first one's
      // number without asking — one tap on 836 m² priced two solutions over the
      // whole patio (staging, 22 Sept). The number is offered; they confirm it.
      const priorLabel = getSolution(prior.solutionId)?.pt.label ?? prior.solutionId;
      const priorLabelEn = getSolution(prior.solutionId)?.en.label ?? prior.solutionId;
      deps.writeFields(TYPE, { _size_from: `${prior.solutionId}:${prior.areaM2}` });
      deps.writeFields(SITE, { _area_pending: 'yes' });
      ask(
        `Pra **${sol.pt.label}** vale o mesmo tamanho de **${priorLabel}** — ${prior.areaM2!.toLocaleString('pt-BR')} m²?`,
        `For **${sol.en.label}**, does the same size as **${priorLabelEn}** hold — ${prior.areaM2!.toLocaleString('en-US')} m²?`,
        [
          { pt: E3C.mesmoTamanho.pt, en: E3C.mesmoTamanho.en },
          { pt: E3C.outroTamanho.pt, en: E3C.outroTamanho.en, dPt: 'Pergunto de novo', dEn: 'I will ask again' },
        ],
      );
      return finish('confirm-inherited-size');
    }
    return await showTestCard(solutionId);
  };

  /**
   * Where every road out of the size beat lands: the card of the test that is
   * open. A stale size answer with no test open (a map result posted from an
   * old tab, say) goes back to wherever the loop was.
   */
  const afterSize = async (): Promise<true> => {
    const open = openTest();
    if (open && SOLUTION_COSTS[open]?.basis === 'm2') {
      // The size just given belongs to THIS test. `_test_size` carries a value
      // that is not the place's footprint (a measure from their files, a size
      // they said); without it the place's own area was confirmed.
      const given = type('_test_size');
      const m2 = given !== '' ? Number(given) || 0 : (Number(site('site_area_m2')) || 0);
      writeTests(upsertTest(ensureTests(), { solutionId: open, areaM2: m2 }));
      deps.writeFields(TYPE, { _test_size: '' });
      const doubt = askedAboutSize(open) ? null : sizeDoubt({
        solutionId: open, areaM2: m2,
        siteAreaM2: Number(site('site_area_m2')) || 0,
        measures: parseDocumentMeasures(type(DOCUMENT_NOTES_FIELD)),
      });
      if (doubt) return askAboutSize(open, m2, doubt);
    }
    if (open) return await showTestCard(open);
    return ensureTests().length ? askNext() : await askSolution();
  };

  // ── The size that does not fit the place ─────────────────────────────────
  // ⚠️ ONE question, never a refusal. The platform does not know their yard;
  // it knows that this number is the measure of the concrete, or that their own
  // sketch names a smaller planting area, or that this covers most of what they
  // drew. Any of those is worth asking before a price is printed — and "sim, é
  // isso mesmo" is a real answer that ends it. Asked at most once per test.
  const askedAboutSize = (solutionId: string) => type('_size_asked').split(',').includes(solutionId);
  const askAboutSize = async (solutionId: string, m2: number, doubt: SizeDoubt): Promise<true> => {
    const label = getSolution(solutionId)?.pt.label ?? solutionId;
    const labelEn = getSolution(solutionId)?.en.label ?? solutionId;
    const alt = doubt.alternative;
    const n = (v: number) => v.toLocaleString('pt-BR');
    const nEn = (v: number) => v.toLocaleString('en-US');
    if (doubt.kind === 'wrong-surface' && doubt.matched) {
      say(
        `Uma conferida antes do preço: esses **${n(m2)} m²** são **${doubt.matched.labelPt}**, pelo que está em ${doubt.matched.sourceFilename}. **${label}** vai em terra.`,
        `One check before the price: those **${nEn(m2)} m²** are **${doubt.matched.labelEn}**, from ${doubt.matched.sourceFilename}. **${labelEn}** goes on open ground.`,
      );
    } else if (doubt.kind === 'smaller-measure-fits' && alt) {
      say(
        `Uma conferida antes do preço: o projeto está dimensionado em **${n(m2)} m²**, e no que vocês mandaram aparece **${alt.labelPt} — ${n(alt.m2)} m²** (${alt.sourceFilename}).`,
        `One check before the price: the project is sized at **${nEn(m2)} m²**, and what you sent carries **${alt.labelEn} — ${nEn(alt.m2)} m²** (${alt.sourceFilename}).`,
      );
    } else {
      say(
        `Uma conferida antes do preço: **${n(m2)} m²** é maior que o lugar que vocês desenharam no mapa. O preço sai em cima desse tamanho.`,
        `One check before the price: **${nEn(m2)} m²** is larger than the place you drew on the map. The price is computed on that size.`,
      );
    }
    deps.writeFields(TYPE, { _size_asked: Array.from(new Set([...type('_size_asked').split(',').filter(Boolean), solutionId])).join(',') });
    deps.writeFields(SITE, { _area_pending: 'yes' });
    ask(`**${label}** ocupa esse tamanho todo?`, `Does **${labelEn}** take up all of that?`, [
      { pt: E3C.tamanhoConfirma.pt, en: E3C.tamanhoConfirma.en, dPt: `Segue com ${n(m2)} m²`, dEn: `Keeps ${nEn(m2)} m²` },
      ...(alt ? [measureChip(alt)] : []),
      { pt: E3C.dizerTamanho.pt, en: E3C.dizerTamanho.en, dPt: 'Ex.: "uns 12 por 8 metros"', dEn: 'e.g. "about 12 by 8 metres"', action: 'write' as const },
    ]);
    return finish(`confirm-size-${doubt.kind}`);
  };

  // ── Beat 2 · the size ─────────────────────────────────────────────────────
  /**
   * `solutionId` is passed rather than read from `chosen`, which is captured at
   * the top of this function from the state as it was when the turn STARTED.
   * confirmSolution writes the choice and calls straight into here, so on that
   * path `chosen` is still empty — and the whole point of this beat is to ask
   * the question the chosen solution's ficha actually asks. Without the
   * argument, an organisation picking hortas urbanas (priced per project) or
   * corredores verdes (priced per planted tree) was sent to trace a footprint
   * that buys nothing.
   */
  // ── A size their own material states ────────────────────────────────────
  // The document reader proposes the PASSAGE ("faixa de terra de 12 × 8 m");
  // the area is computed from it (parseSpokenArea) and it becomes the project's
  // size only when they tap it. An organisation that sent a measured sketch is
  // otherwise asked "how big?" as though it had sent nothing — or gets a
  // rain garden priced over the whole 836 m² patio it drew in Encontro 2.
  const ROOF = /telhad|laje|cobertura|roof|slab/i;
  /** A roof's measure for a roof solution, the ground's for the rest — never a rain garden sized by the court's roof. */
  const liveMeasures = (): DocumentMeasure[] => {
    const all = parseDocumentMeasures(type(DOCUMENT_NOTES_FIELD));
    const open = openTest();
    const onRoof = open === 'teto-verde';
    const forSurface = all.filter(m => ROOF.test(`${m.labelPt} ${m.quote}`) === onRoof);
    // The strip of earth above the concrete for a rain garden: both stay on
    // offer — they know their place — but the one that fits leads.
    return open ? orderMeasuresFor(open, forSurface) : forSurface;
  };
  const measureChip = (m: DocumentMeasure) => ({
    pt: `Usar ${m.m2.toLocaleString('pt-BR')} m² — ${m.labelPt}`,
    en: `Use ${m.m2.toLocaleString('en-US')} m² — ${m.labelEn}`,
    dPt: `"${m.quote.slice(0, 60)}" · ${m.sourceFilename}`,
    dEn: `"${m.quote.slice(0, 60)}" · ${m.sourceFilename}`,
  });
  /** Said before the size question when their material carries a measure that differs from what is on record. */
  const offerMeasures = (): ReturnType<typeof measureChip>[] => {
    const current = Number(site('site_area_m2')) || 0;
    const ms = liveMeasures().filter(m => m.m2 !== current);
    if (!ms.length) return [];
    say(
      `No que vocês mandaram aparece uma medida do espaço: ${ms.map(m => `**${m.labelPt} — ${m.m2.toLocaleString('pt-BR')} m²** (${m.sourceFilename})`).join('; ')}. Se é aí que o projeto vai, dá pra usar esse tamanho.`,
      `What you sent carries a measure of the space: ${ms.map(m => `**${m.labelEn} — ${m.m2.toLocaleString('en-US')} m²** (${m.sourceFilename})`).join('; ')}. If that is where the project goes, that size can be used.`,
    );
    return ms.map(measureChip);
  };

  const askArea = async (solutionId?: string): Promise<true> => {
    const id = solutionId ?? openTest() ?? chosen[0];
    const line = id ? budgetLineFor(id) : null;
    // The measures come from the reading of their files: the size question waits
    // for it the same bounded way the card does, or a rain garden is priced over
    // the whole site while the sketch's 12 × 8 m strip is still being read (seen
    // in an end-to-end run, 2026-09-21).
    if (line?.basis === 'm2' && deps.documentReaderBusy?.()) {
      say('Um instante — estou terminando de ler os arquivos de vocês; pode ter uma medida do espaço ali.', 'One moment — I am finishing reading your files; there may be a measure of the space in them.');
      await deps.awaitDocumentReader?.();
    }
    // A per-m² solution is the only case where the drawing buys a number. For
    // one priced per tree or per cistern, asking for a footprint would be
    // theatre — so the question becomes the one its ficha actually asks.
    if (line && line.basis !== 'm2') {
      say(
        `Sobre o tamanho: ${line.notePt}`,
        `On size: ${line.noteEn}`,
      );
      deps.writeFields(SITE, { _area_asked: 'not-applicable' });
      // ⚠️ And then it asked nothing at all. Skipping the footprint is right —
      // tracing an outline buys nothing when the price is per tree — but the
      // question that DOES apply was never asked, while the very note printed
      // above ended "quantas vocês querem?" and no beat collected the answer.
      // Nine of the 27 solutions left W3 with a price per unit, no count, no
      // total and nothing to put under "dimensões" in a concept note.
      if (id && SOLUTION_COSTS[id]?.unitChips?.length) return askUnits(id);
      return await afterSize();
    }
    if (areaM2 > 0) {
      say(
        `Vocês já desenharam **${areaM2} m²** no mapa no Encontro 2.`,
        `You already drew **${areaM2} m²** on the map back in Encontro 2.`,
      );
      if (id === 'teto-verde') {
        say(
          'Pro teto verde o que conta é a área do **telhado ou da laje**, não a do terreno — se for outra, é só dizer o tamanho.',
          'For a green roof what counts is the area of the **roof or slab**, not of the land — if it is different, just say the size.',
        );
      }
      const fromFiles = offerMeasures();
      ask('Ainda é esse o tamanho?', 'Is that still the size?', [
        { pt: E3C.areaConfere.pt, en: E3C.areaConfere.en },
        ...fromFiles,
        { pt: E3C.redesenhar.pt, en: E3C.redesenhar.en, dPt: 'Abre o mapa', dEn: 'Opens the map' },
        // Correcting a number should not require redrawing a shape: "não, é
        // mais pra 600" is a complete answer, and the same lane reads it.
        { pt: E3C.dizerTamanho.pt, en: E3C.dizerTamanho.en, dPt: 'Ex.: "uns 30 por 20 metros"', dEn: 'e.g. "about 30 by 20 metres"', action: 'write' },
      ]);
      deps.writeFields(SITE, { _area_asked: 'yes', _area_pending: 'yes' });
      return finish('confirm-area');
    }
    // Offering "Desenhar no mapa" to an organisation with no pin is offering a
    // step that cannot run: the draw session opens AT the site. It used to bail
    // with an apology and hand the turn to the model. Offer the thing that would
    // actually unblock it instead — marking the place — with the honest
    // alternative beside it.
    if (!hasSitePin) {
      say(
        `Sobre o tamanho: ${line ? line.notePt : 'a ficha cobra por m²'}, e pra fechar um total falta o lugar no mapa.`,
        `On size: ${line ? line.noteEn : 'the ficha prices this per m²'}, and closing a total needs the place on the map.`,
      );
      const fromFiles = offerMeasures();
      ask('Quer marcar agora?', 'Want to mark it now?', [
        ...fromFiles,
        { pt: E3C.marcarAgora.pt, en: E3C.marcarAgora.en, dPt: 'Abre o mapa', dEn: 'Opens the map' },
        { pt: E3C.dizerTamanho.pt, en: E3C.dizerTamanho.en, dPt: 'Ex.: "uns 30 por 20 metros"', dEn: 'e.g. "about 30 by 20 metres"', action: 'write' },
        { pt: E3C.falarTamanho.pt, en: E3C.falarTamanho.en, dPt: 'Começa a gravar agora', dEn: 'Starts recording now', action: 'record' },
        { pt: E3C.naoSeiTamanho.pt, en: E3C.naoSeiTamanho.en, dPt: 'Fica registrado como pendente', dEn: 'Recorded as still open' },
      ]);
      deps.writeFields(SITE, { _area_asked: 'yes', _area_pending: 'yes' });
      return finish('ask-area-no-site');
    }
    say(
      'Agora o tamanho. Contorne no mapa a área onde o projeto vai — não precisa ser exato, é pra ter uma ordem de grandeza e uma faixa de preço.',
      'Now the size. Trace the area the project will cover on the map — it does not have to be exact; it is for an order of magnitude and a price range.',
    );
    const fromFiles = offerMeasures();
    ask('Como prefere?', 'How would you like to do it?', [
      ...fromFiles,
      { pt: E3C.desenhar.pt, en: E3C.desenhar.en, dPt: 'Abre o mapa no lugar de vocês', dEn: 'Opens the map at your place' },
      { pt: E3C.dizerTamanho.pt, en: E3C.dizerTamanho.en, dPt: 'Ex.: "uns 30 por 20 metros"', dEn: 'e.g. "about 30 by 20 metres"', action: 'write' },
      { pt: E3C.falarTamanho.pt, en: E3C.falarTamanho.en, dPt: 'Começa a gravar agora', dEn: 'Starts recording now', action: 'record' },
      { pt: E3C.naoSeiTamanho.pt, en: E3C.naoSeiTamanho.en, dPt: 'Fica registrado como pendente', dEn: 'Recorded as still open' },
    ]);
    // The beat now accepts a sentence as well as a map session, so the next
    // free-text turn belongs to it. Cleared by whoever consumes it.
    deps.writeFields(SITE, { _area_asked: 'yes', _area_pending: 'yes' });
    return finish('ask-area');
  };

  /**
   * How many of them. The counterpart of the footprint for a solution that is
   * counted rather than measured, and the thing that closes both the cost band
   * and — for a cistern or a tree — the benefit figure.
   */
  const askUnits = (solutionId: string): true => {
    deps.writeFields(SITE, { _area_pending: '' });
    const cost = SOLUTION_COSTS[solutionId];
    const nounPt = cost?.unitPluralPt ?? 'unidades';
    const nounEn = cost?.unitPluralEn ?? 'units';
    deps.writeFields(TYPE, { _units_pending: solutionId });
    ask(
      `${cost?.unitFemininePt ? 'Quantas' : 'Quantos'} ${nounPt}?`,
      `How many ${nounEn}?`,
      [
        ...(cost?.unitChips ?? []).map(n => ({ pt: String(n), en: String(n) })),
        { pt: E3C.naoSeiQuantas.pt, en: E3C.naoSeiQuantas.en, dPt: 'Fica registrado como pendente', dEn: 'Recorded as still open' },
      ],
    );
    return finish('ask-units');
  };

  const openFootprintMap = (): true => {
    pushEvent({
      type: 'open_map',
      params: resolveOpenMapParams(
        {
          preset: 'e3_footprint',
          focusZone: bairro.split(',')[0].trim(),
          drawFootprint: {
            lat: Number(site('_site_lat')),
            lng: Number(site('_site_lng')),
            name: siteName,
          },
        } as any,
        isPt ? 'pt' : 'en',
      ),
    } as any);
    return finish('open-footprint-map');
  };

  /**
   * Who builds it. Asked immediately after the size, because the two together
   * are what turn "a rain garden" into something with a number and a crew —
   * and because mutirão versus empresa contratada moves the cost more than any
   * other single answer in the workshop.
   *
   * The scale band is NOT asked: it falls out of the area they drew. Asking an
   * organisation to classify its own project as pequeno/médio/grande after it
   * has just traced the outline is asking it to do arithmetic we already did.
   */
  const askConstruction = (): true => {
    // Size is settled — by a trace, a sentence, a comparison or a deferral —
    // so the free-text lane above belongs to the next beat again. Cleared in
    // showTestCard too, which is where the size roads land now; kept here for
    // the tail, because a flag left standing would swallow the "por que aqui"
    // paragraph and answer it with size chips.
    deps.writeFields(SITE, { _area_pending: '' });
    // The tail's own stamp — what `tailEnabled()` reads, instead of trusting a
    // `construction_model` anyone could have written.
    deps.writeFields(TYPE, { _tail_enabled: 'yes' });
    const a = liveArea();
    if (a > 0) {
      deps.writeFields(TYPE, {
        intervention_scale_band: a < 100 ? 'pequeno' : a < 1000 ? 'medio' : 'grande',
      });
    }
    // ⚠️ Asked blind, when Encontro 2 already answered the neighbouring question.
    // An organisation that said "Executar / implementar" there has told us it
    // intends to build this itself; asking "e quem constrói isso?" with no
    // reference to that is a second interview about the same intention. The
    // question stays — the answer set is genuinely different and they may have
    // changed their mind — but it opens by naming what they already said.
    // See docs/w2-w3-overlap-audit.md.
    const roles = read(SITE)('role_preference');
    const echo = /executar/.test(roles)
      ? { pt: 'No Encontro 2 vocês disseram que querem **executar**. Vale ainda pra esta obra?', en: 'In Encontro 2 you said you want to **implement** it. Does that still hold for this one?' }
      : /receber-administrar/.test(roles)
        ? { pt: 'No Encontro 2 vocês disseram que querem **receber e administrar os recursos**. Quem põe a mão na obra?', en: 'In Encontro 2 you said you want to **receive and manage the funds**. Who does the building?' }
        : null;
    if (echo) say(echo.pt, echo.en);
    return askEnum(TYPE, 'construction_model', 'E quem constrói isso?', 'And who builds it?');
  };

  // ── Beat 3 · why here, and what it is like now ────────────────────────────
  /**
   * A free-text beat, opened with their OWN sentence when a document has one.
   *
   * The passage is verified against the stored file before it can reach here
   * (w3Advisor.verifyQuote), so this is always something they wrote, never a
   * summary of it. That distinction is the whole point: confirming your own
   * sentence is recognition, confirming our paraphrase of it is replacement.
   *
   * "Escrever do zero" is offered with equal weight for the same reason. At
   * minute forty, a tired organisation will tap whatever looks like agreement.
   */
  /**
   * Their own Encontro 2 answer, offered as the draft for the Encontro 3
   * question it already answers.
   *
   * `site_story` is asked in Encontro 2 as "me conta desse lugar com as
   * palavras de vocês — o que acontece quando chove forte, quem usa o espaço, o
   * que já tem plantado ou construído ali". That is the baseline question,
   * asked earlier, with the place fresh and photos attached. Quoting it back is
   * recognition; asking again is telling them nobody read it.
   *
   * Only for `baseline_condition`. "Por que aqui?" is genuinely new — Encontro
   * 2 asked what worries them, never why this place — and offering a draft for
   * it would put words in their mouth.
   */
  const derivedDraftFor = (field: string) => {
    if (field !== 'baseline_condition') return undefined;
    const story = site('site_story').trim();
    if (story.length < 25) return undefined;
    return {
      field,
      quote: story,
      sourceFilename: 'Encontro 2',
      whyPt: 'Isso já descreve como o lugar está hoje — dá pra confirmar, completar ou escrever de outro jeito.',
    };
  };

  const askFreeText = (
    field: 'justification_why_here' | 'baseline_condition',
    promptPt: string,
    promptEn: string,
    detail: string,
  ): true => {
    // ⚠️ A draft used to require a MODEL and an uploaded FILE. So an
    // organisation that had answered this exact question in Encontro 2 — in the
    // chat, three weeks earlier, at more length — was asked it cold, and in a
    // deployment running the deterministic fallback there was no draft at all.
    // Their own prior answer is a better source than a document, and needs
    // neither: see docs/w2-w3-overlap-audit.md.
    const derived = derivedDraftFor(field);
    const draft = advice?.drafts.find(d => d.field === field) ?? derived;
    say(promptPt, promptEn);
    if (draft) {
      const fromE2 = draft === derived;
      deps.writeFields(IMPACT, { _draft_quote: draft.quote, _draft_source: draft.sourceFilename });
      say(
        fromE2
          ? `Só uma coisa antes: no **Encontro 2** vocês já escreveram isto sobre o lugar:\n\n> ${draft.quote}\n\n_${draft.whyPt}_`
          : `Só uma coisa antes: em **${draft.sourceFilename}**, que vocês mandaram, está escrito:\n\n> ${draft.quote}\n\n_${draft.whyPt}_`,
        fromE2
          ? `One thing first: back in **Encontro 2** you already wrote this about the place:\n\n> ${draft.quote}\n\n_${draft.whyPt}_`
          : `One thing first: in **${draft.sourceFilename}**, which you sent, it says:\n\n> ${draft.quote}\n\n_${draft.whyPt}_`,
      );
      // Confirm it · add to it · rewrite it — and only then skip.
      ask('Isso já responde, ou vocês querem dizer de outro jeito?', 'Does that already answer it, or would you rather say it differently?', [
        { pt: E3C.serve.pt, en: E3C.serve.en, dPt: 'Usa o que vocês já escreveram', dEn: 'Uses what you already wrote' },
        { pt: E3C.completar.pt, en: E3C.completar.en, dPt: 'Acrescenta ao que já está escrito', dEn: 'Adds to what is already written', action: 'write_then_answer' },
        { pt: E3C.escreverZero.pt, en: E3C.escreverZero.en, dPt: 'Responde aqui do seu jeito', dEn: 'Answer here in your own way', action: 'write_then_answer' },
        { pt: E3C.pular.pt, en: E3C.pular.en, dPt: 'Fica como pendência', dEn: 'Recorded as still open' },
      ]);
    } else {
      // ⚠️ Not "Prefiro pular" alone. The input and the mic sit right below,
      // but the only thing that LOOKED like an answer was the skip — so the
      // affordance the eye landed on was the one that abandons a beat whose
      // output is the first thing a funder reads. Neither of the first two
      // answers the question; they hand it to the composer.
      ask('Quando quiser:', 'Whenever you like:', [
        { pt: E3C.escrever.pt, en: E3C.escrever.en, dPt: 'Abre o teclado aqui embaixo', dEn: 'Opens the keyboard below', action: 'write' },
        { pt: E3C.gravar.pt, en: E3C.gravar.en, dPt: 'Começa a gravar agora', dEn: 'Starts recording now', action: 'record' },
        { pt: E3C.pular.pt, en: E3C.pular.en, dPt: 'Fica como pendência', dEn: 'Recorded as still open' },
      ]);
    }
    return finish(detail);
  };

  const askJustification = (): true => {
    // ⚠️ The price was shown BEFORE this question was asked, so for anything the
    // build model moves, the number on screen is now the wrong one. A cistern
    // just went from R$ 8.000–10.500 to R$ 4.500; a teto verde from R$ 150–350
    // per m² to R$ 5. Restating it here is the difference between a concept
    // note that survives a quote and one that does not.
    const built = liveBuild();
    const tests = liveTests();
    for (const id of liveSolutions()) {
      if (!SOLUTION_COSTS[id]?.buildModel) continue;
      const units = testOf(tests, id)?.units || liveUnits() || undefined;
      const before = budgetLineFor(id, liveArea() || undefined, units);
      const after = budgetLineFor(id, liveArea() || undefined, units, built);
      if (!after || !before || after.notePt === before.notePt) continue;
      say(`Com isso o número muda: ${after.notePt}`, `That changes the number: ${after.noteEn}`);
    }
    deps.writeFields(TYPE, { _why_pending: 'yes' });
    return askFreeText(
      'justification_why_here',
      `Por que **aqui**? Uma ou duas frases nas palavras de vocês — pode gravar um áudio.\n\n_Isso é o que um edital lê primeiro, e é a parte que só vocês sabem responder._`,
      `Why **here**? A sentence or two in your own words — you can record a voice note.\n\n_This is the first thing a funding call reads, and the part only you can answer._`,
      'ask-why',
    );
  };

  const askBaseline = (): true => {
    deps.writeFields(IMPACT, { _baseline_pending: 'yes' });
    const copy = askCopyFor(E3_QUESTIONNAIRE, 'baseline_condition', manifestRead, isPt ? 'pt' : 'en');
    return askFreeText(
      'baseline_condition',
      `${copy ?? 'Antes de qualquer obra: como é o lugar hoje?'}\n\n_Uma foto com data vale mais que qualquer descrição aqui — é o que prova depois que alguma coisa mudou._`,
      `${copy ?? 'Before any work: what is the place like today?'}\n\n_A dated photo is worth more than any description here — it is what later proves anything changed._`,
      'ask-baseline',
    );
  };

  /**
   * What follows a card that is ALREADY on screen: who would do it, what would
   * be hardest, then the reaction. Separate from showTestCard so that answering
   * one of them asks the next without pushing the card a second time.
   */
  const askAfterCard = (solutionId: string, card: NonNullable<ReturnType<typeof buildSolutionTest>>): true => {
    // ⚠️ TWO QUESTIONS BEFORE THE THUMB. A staging run tested three solutions in
    // 100 seconds and all three "made sense" — a card and a reaction asks for a
    // judgement without asking for a thought. Who would actually do this, and
    // what would be hardest, are things only they know; they make the reaction
    // mean something, they are rows of the comparison, and they are exactly the
    // needs the next encontro exists to collect. Each takes "não sei".
    if (!quick()) {
      const t = testOf(ensureTests(), solutionId);
      if (!t?.who) {
        deps.writeFields(TYPE, { _test_q: `who:${solutionId}` });
        ask('Se fosse pra fazer isso aí: quem faria?', 'If this were to be done there: who would do it?',
          (Object.keys(WHO) as WhoId[]).map(id => ({ pt: WHO[id].chipPt, en: WHO[id].chipEn })));
        return finish(`test-who-${solutionId}`);
      }
      if (!t?.hardest) {
        deps.writeFields(TYPE, { _test_q: `hard:${solutionId}` });
        const hp = hardestOptions(card, 'pt');
        const he = hardestOptions(card, 'en');
        ask('E o que mais pega, pra vocês?', 'And what would be hardest, for you?', [
          ...hp.map((o, i) => ({ pt: o.label, en: he[i].label, dPt: o.description, dEn: he[i].description })),
          { pt: E3C.outraCoisaPega.pt, en: E3C.outraCoisaPega.en, dPt: 'Escrever com as palavras de vocês', dEn: 'Write it in your own words', action: 'write' },
        ]);
        return finish(`test-hardest-${solutionId}`);
      }
    }
    ask('Vendo isso, o que vocês acham?', 'Seeing this, what do you make of it?', [
      { pt: REACTION['faz-sentido'].chipPt, en: REACTION['faz-sentido'].chipEn, dPt: 'Entra no projeto', dEn: 'Goes into the project' },
      { pt: REACTION['nao-e-pra-gente'].chipPt, en: REACTION['nao-e-pra-gente'].chipEn, dPt: 'Fica na comparação, marcada', dEn: 'Stays in the comparison, marked' },
      { pt: REACTION['ainda-nao-sabemos'].chipPt, en: REACTION['ainda-nao-sabemos'].chipEn, dPt: 'Fica em aberto', dEn: 'Stays open' },
    ]);
    return finish(`test-${solutionId}`);
  };
  const showTestCardQuestions = async (solutionId: string): Promise<true> => {
    const card = buildSolutionTest(solutionId, w3Input(), testOf(ensureTests(), solutionId), isPt ? 'pt' : 'en');
    return card ? askAfterCard(solutionId, card) : await showTestCard(solutionId);
  };

  // ── The test card · what it needs, what blocks it, what it does, what it costs
  /**
   * One solution, four answers, one reaction.
   *
   * Everything on the card is a function that already existed — the verdict,
   * the price band, the expected effect, the ficha, Robson's reading — put side
   * by side for THIS solution (shared/w3-solution-test.ts). The figure that
   * used to have its own beat ("o que vocês acham desse número?") sits on the
   * card with its scale note attached, so one reaction covers the solution and
   * the number both.
   *
   * ⚠️ Clears `_area_pending`. That flag used to be cleared only by
   * askConstruction, which now lives in the tail — left standing, the reaction
   * chip would have been read as a spoken size, failed to parse, and answered
   * with "não vou chutar um número".
   */
  const showTestCard = async (solutionId: string): Promise<true> => {
    deps.writeFields(SITE, { _area_pending: '' });
    // Their files are still being read: wait for what is left of it (bounded),
    // so the card carries what the files say. If it does not land in time the
    // card is the card it always was, and the notes are on the comparison.
    if (deps.documentReaderBusy?.()) {
      say(
        'Um instante — estou terminando de ler os arquivos que vocês mandaram, pra que o cartão leve em conta o que eles dizem.',
        'One moment — I am finishing reading the files you sent, so the card takes what they say into account.',
      );
      await deps.awaitDocumentReader?.();
    }
    // ⚠️ THE MODEL PROPOSES, THEY CONFIRM, A FUNCTION DECIDES. When the ficha
    // asks for a study a paper can hold, and something they sent or said shows
    // it done, the card is not shown saying "precisa de um teste de
    // infiltração" beside a quote of the test's results. Asked once per study
    // per place; their answer is what moves the verdict (shared/w3-dossier.ts).
    {
      const siteRecord = { [STUDIES_DONE_FIELD]: site(STUDIES_DONE_FIELD) };
      const asked = studyStillNeeded(solutionId, siteRecord);
      if (asked && (COMPLETABLE_STUDIES as readonly string[]).includes(asked.id) && !type('_study_asked').split(',').includes(asked.id)) {
        const proposal = studyProposal(parseDocumentNotes(type(DOCUMENT_NOTES_FIELD)), asked.id, solutionId);
        if (proposal) {
          deps.writeFields(TYPE, { _test_open: solutionId, _study_pending: `${asked.id}:${solutionId}` });
          const fromChat = proposal.sourceFilename === CONVERSATION_SOURCE;
          say(
            `Esta solução pede **${asked.pt}** antes do desenho. ${fromChat ? 'Na conversa, vocês contaram' : `**${proposal.sourceFilename}**, que vocês mandaram, traz`}:\n\n> ${proposal.quote}`,
            `This solution asks for **${asked.en}** before it can be designed. ${fromChat ? 'In the conversation, you said' : `**${proposal.sourceFilename}**, which you sent, says`}:\n\n> ${proposal.quote}`,
          );
          ask('Vocês já têm esse estudo?', 'Do you already have that study?', [
            { pt: E3C.estudoFeito.pt, en: E3C.estudoFeito.en, dPt: 'O cartão passa a contar com ele', dEn: 'The card will count on it' },
            { pt: E3C.estudoFalta.pt, en: E3C.estudoFalta.en, dPt: 'Fica como algo a providenciar', dEn: 'Stays as something to arrange' },
          ]);
          return finish(`ask-study-done-${asked.id}`);
        }
      }
    }
    const tests = ensureTests();
    const test = testOf(tests, solutionId);
    const card = buildSolutionTest(solutionId, w3Input(), test, isPt ? 'pt' : 'en');
    if (!card) {
      deps.writeFields(TYPE, { _test_open: '' });
      return askNext();
    }
    deps.writeFields(TYPE, { _test_open: solutionId });
    // ⚠️ BEFORE the card and its reaction chips, not after: asking what they
    // make of a number while withholding what it is a fraction of is asking
    // for a judgement in the dark. Markdown, in a bubble — the card is a card.
    if (card.scaleLines.length) say(card.scaleLines.join('\n'), card.scaleLines.join('\n'));
    pushEvent({ type: 'show_solution_test', test: card } as any);
    // Said, not only shown: a card is skimmed, and the one line nobody should
    // miss is that their own technical report argues against what they are
    // about to react to.
    const own = card.fromTheirFiles.filter(n => n.scope === 'solution');
    const against = own.find(n => n.stance === 'contra');
    if (against) {
      say(
        `⚠️ Um arquivo que vocês mandaram (**${against.source}**) fala **contra** esta solução neste lugar. O trecho está no fim do cartão — vale ler antes de responder.`,
        `⚠️ A file you sent (**${against.source}**) argues **against** this solution in this place. The passage is at the end of the card — worth reading before you answer.`,
      );
    } else if (own.length) {
      say(
        `Os arquivos que vocês mandaram falam desta solução (**${own[0].source}**) — está no fim do cartão, com o trecho.`,
        `The files you sent speak about this solution (**${own[0].source}**) — it is at the end of the card, with the passage.`,
      );
    }
    return askAfterCard(solutionId, card);
  };

  /** Back to the shelf, or on to the comparison. Asked after every test. */
  const askNext = (): true => {
    // The soft nudge (biweekly 2026-09-15: "3–4 solutions per organisation").
    // Said in the chip's description, never as a gate — the room steers.
    const n = ensureTests().length;
    const nudge = n <= 1
      ? { pt: 'Com uma só não dá pra comparar', en: 'One alone cannot be compared' }
      : n === 2
        ? { pt: 'Vale uma terceira pra comparar', en: 'A third one is worth comparing' }
        : { pt: 'Volta pra lista', en: 'Back to the list' };
    ask('E agora?', 'And now?', [
      { pt: E3C.testarOutra.pt, en: E3C.testarOutra.en, dPt: nudge.pt, dEn: nudge.en },
      { pt: E3C.verComparacao.pt, en: E3C.verComparacao.en, dPt: `${n} ${n === 1 ? 'testada' : 'testadas'} — lado a lado, o que cada uma pede e faz`, dEn: `${n} tested — side by side, what each one needs and does` },
    ]);
    return finish('ask-next');
  };

  /**
   * The comparison — what Encontro 3 hands back now. Derived from the cards,
   * never narrated; printed by GET /api/cbo/:id/comparison from the same
   * function. Re-runnable: "Testar mais uma" comes back through here.
   *
   * The maturity scores are written HERE as well as at the close. An
   * organisation that parks at the comparison and never details has still
   * done the work of the encontro, and the coordinator's roster should say so.
   */
  const showComparison = async (): Promise<true> => {
    const tests = ensureTests();
    if (!tests.length) return await askSolution();
    const input = w3Input();
    const comparison = buildComparison(input, tests, isPt ? 'pt' : 'en', type('technical_note') || null);
    if (comparison.criteriaNamed.length && comparison.columns.length > 1) {
      say(
        `A comparação vem ordenada pelo que vocês disseram que pesa mais — **${comparison.criteriaNamed.join('** e **')}** — e a primeira linha mostra como cada solução se sai nisso.`,
        `The comparison is ordered by what you said weighs most — **${comparison.criteriaNamed.join('** and **')}** — and its first row shows how each solution does on it.`,
      );
    }
    pushEvent({ type: 'show_comparison', comparison } as any);
    deps.writeFields(TYPE, { _comparison_shown: 'yes' });
    const dossier = buildDossier(input, isPt ? 'pt' : 'en');
    // ⚠️ Three of the four, not four. `financial_thinking` is what the tail
    // scores (quem cuida, dinheiro recorrente), and `phaseComplete` reads
    // "every phase-3 metric scored" as "Encontro 3 finished" — which would
    // hand a parked organisation the door to Encontro 4 the day the
    // coordination opens it, with the tail never walked.
    deps.recordMaturity?.(scoreW3Maturity({
      site: input.site,
      w3: input.w3 ?? {},
      solutions: liveSolutions(),
      ...(liveArea() ? { areaM2: liveArea() } : {}),
      ...(liveUnits() ? { units: liveUnits() } : {}),
      hasCostBand: dossier.budget.some(b => b.lowBrl != null),
      who: liveTests().map(t => String((t as any).who ?? '')).filter(Boolean),
    }).filter(m => m.metric !== 'financial_thinking'));
    const n = tests.length;
    say(
      n === 1
        ? 'Uma solução testada. Dá pra ver, mas comparar mesmo começa com duas — "Testar mais uma" volta pra lista. Cada cenário também sai numa página só, pra levar pra mesa.'
        : `${n} soluções testadas, lado a lado. A comparação fica salva aqui e sai em PDF; cada cenário também sai numa página só, pra levar pra mesa.`,
      n === 1
        ? 'One solution tested. It can be seen, but comparing really starts with two — "Test one more" goes back to the list. Each scenario also prints on a single page, to take to the table.'
        : `${n} solutions tested, side by side. The comparison is saved here and prints as a PDF; each scenario also prints on a single page, to take to the table.`,
    );
    // ⚠️ THE COMPARISON IS THE END OF ENCONTRO 3. It used to open an optional
    // "detalhar" tail — who builds, by when, who pays — asked ONCE across every
    // solution they liked, which is a project's question put to a shortlist. A
    // staging run tapped through its eleven questions in fifty seconds. The
    // detailing belongs to a project (Encontro 4, after the 30 September
    // convening); what this encontro owes is the comparison, and it ends on it.
    if (!tailEnabled()) {
      ask('E agora?', 'And now?', [
        { pt: E3C.fecharE3.pt, en: E3C.fecharE3.en, dPt: 'A comparação fica salva e vai pra mesa do portfólio', dEn: 'The comparison is saved and goes to the portfolio table' },
        { pt: E3C.testarMaisUma.pt, en: E3C.testarMaisUma.en, dPt: 'Volta pra lista', dEn: 'Back to the list' },
      ]);
      return finish('show-comparison');
    }
    ask('Querem detalhar o projeto agora?', 'Do you want to go into the project in detail now?', [
      { pt: E3C.detalharAgora.pt, en: E3C.detalharAgora.en, dPt: 'Por que aqui, como está hoje, quem cuida', dEn: 'Why here, how it is today, who looks after it' },
      { pt: E3C.deixarPraDepois.pt, en: E3C.deixarPraDepois.en, dPt: 'A comparação fica salva', dEn: 'The comparison stays saved' },
      { pt: E3C.testarMaisUma.pt, en: E3C.testarMaisUma.en, dPt: 'Volta pra lista', dEn: 'Back to the list' },
    ]);
    return finish('show-comparison');
  };

  /**
   * A session that STARTED the tail under the old flow finishes it (their
   * answers are half given); everything else ends at the comparison.
   *
   * ⚠️ "Started" means the tail's own beats ran, not that `construction_model`
   * holds a value. That field is declared, so a model turn can write it (the
   * phase-3 fallback prompt asked for it until 22 Sept), and on its own it used
   * to switch the whole tail back on: resume routed into it, the comparison
   * offered "Detalhar" again, the dig's answers went to the extras. The tail
   * head now stamps `_tail_enabled`; a session from before that stamp shows the
   * tail by the beat after who-builds (`_why_pending`, the why-here answer, or
   * the scale band only `askConstruction` writes).
   */
  function tailEnabled(): boolean {
    if (deps.tailEnabled === true || type('_tail_enabled') === 'yes') return true;
    if (!type('construction_model') || type('_e3_closed')) return false;
    return type('_why_pending') === 'yes' || !!type('justification_why_here') || !!type('intervention_scale_band');
  }
  /** Closed or open: did this session ever run the tail? (What a closed session re-renders as its end.) */
  const ranTail = (): boolean =>
    type('_tail_enabled') === 'yes' || (!!type('construction_model') && (!!type('justification_why_here') || !!type('intervention_scale_band')));

  // ── The closing box ───────────────────────────────────────────────────────
  // ⚠️ Vila Flores, 24 Sept (Antonia): "the end of step three is the technical
  // visit" — the visit and the conversation in the room have to land somewhere,
  // and before this they could only land in the model's hands or on paper. One
  // question before the close; their words kept as they are, one line each, in
  // `closing_observations` (printed on the comparison and the Perfil). A voice
  // note arrives as text through the same composer; a file is acknowledged and
  // named here. Asked once — "Pode fechar ✓" is always one tap away.
  const askClosing = (again = false): true => {
    deps.writeFields(TYPE, { _closing_asked: 'yes', _closing_pending: 'yes' });
    if (!again) {
      say(
        'Antes de fechar: tem alguma coisa pra deixar registrada? O que a **visita técnica** mostrou, o que foi conversado hoje, algo que vocês viram no lugar. Pode **gravar um áudio** no microfone aqui embaixo, escrever, ou mandar fotos e arquivos.',
        'Before closing: anything to leave on record? What the **technical visit** showed, what was talked about today, something you saw at the place. You can **record a voice note** with the microphone below, type, or send photos and files.',
      );
    }
    ask(again ? 'Mais alguma coisa?' : 'Alguma observação?', again ? 'Anything else?' : 'Anything to note?', [
      { pt: E3C.mandarAgora.pt, en: E3C.mandarAgora.en, dPt: 'Fotos, anotações, o relatório da visita', dEn: 'Photos, notes, the visit report', action: 'upload_then_answer' },
      { pt: E3C.podeFechar.pt, en: E3C.podeFechar.en, dPt: again ? 'Fica registrado junto da comparação' : 'Sem observação', dEn: again ? 'It is kept with the comparison' : 'Nothing to add' },
    ]);
    return finish(again ? 'closing-observations-more' : 'ask-closing-observations');
  };
  const noteClosing = (line: string) => {
    const prev = type('closing_observations');
    deps.writeFields(TYPE, { closing_observations: prev ? `${prev}\n${line}` : line });
  };

  /** Encontro 3 closes here: the comparison is what it owes. */
  const closeAtComparison = (): true => {
    const input = w3Input();
    const dossier = buildDossier(input, isPt ? 'pt' : 'en');
    const state4 = portfolioState(dossier.verdicts);
    deps.writeFields(TYPE, { _e3_closed: 'yes', _detail_parked: '', project_verdict: state4, project_capacity_grade: dossier.capacity.grade });
    // Three of the four scores. `financial_thinking` was the tail's (who pays
    // to keep it alive) and moves with it; `encontroClosed` reads `_e3_closed`
    // for this phase, so an unscored fourth no longer holds the door shut.
    deps.recordMaturity?.(scoreW3Maturity({
      site: input.site, w3: input.w3 ?? {}, solutions: liveSolutions(),
      ...(liveArea() ? { areaM2: liveArea() } : {}), ...(liveUnits() ? { units: liveUnits() } : {}),
      hasCostBand: dossier.budget.some(b => b.lowBrl != null),
      who: liveTests().map(t => String((t as any).who ?? '')).filter(Boolean),
    }).filter(m => m.metric !== 'financial_thinking'));
    const tests = ensureTests();
    const liked = likedIds(tests).map(id => getSolution(id)).filter(Boolean).map(sol => (isPt ? sol!.pt.label : sol!.en.label));
    const nome = String((state.sections as any).org_profile?.fields?.contact_name?.value || '').trim().split(/\s+/)[0];
    const kept = liked.length
      ? { pt: `Vocês testaram ${tests.length} e ficaram com **${liked.join(', ')}**.`, en: `You tested ${tests.length} and kept **${liked.join(', ')}**.` }
      : { pt: `Vocês testaram ${tests.length} e nenhuma fechou ainda — isso também é resposta, e vai pra mesa assim.`, en: `You tested ${tests.length} and none has settled yet — that is an answer too, and it goes to the table as it is.` };
    const take = (l: 'pt' | 'en') => portfolioTakeaway(buildComparison(input, tests, l, type('technical_note') || null), l);
    if (liked.length) {
      say(
        `**Pra levar à mesa do portfólio:**\n${take('pt').map(x => `- ${x}`).join('\n')}`,
        `**To take to the portfolio table:**\n${take('en').map(x => `- ${x}`).join('\n')}`,
      );
    }
    say(
      `✓ **Pronto${nome ? `, ${nome}` : ''}.** ${kept.pt} A comparação fica salva aqui e em PDF, com um cenário por página. É ela que vai pra conversa de portfólio — detalhar quem constrói, prazo e dinheiro vem depois, já com o projeto definido junto com as outras organizações.`,
      `✓ **Done${nome ? `, ${nome}` : ''}.** ${kept.en} The comparison is saved here and as a PDF, one scenario per page. It is what goes to the portfolio conversation — who builds, by when and with what money comes after, with the project defined together with the other organisations.`,
    );
    return finish(`closing-at-comparison-${state4}`);
  };

  /**
   * Parked at the comparison. Ends with a question on purpose: the client
   * restores a pending question only from a trailing ask_user, so a session
   * that ended on a sentence came back to a dead transcript and typed its way
   * into the model.
   */
  const parkAtComparison = (): true => {
    deps.writeFields(TYPE, { _detail_parked: 'yes' });
    // The note is authored now for the organisation that never comes back to
    // detail — the only path with no closeE3 after it. closeE3 runs it again
    // with the fuller record if they do.
    if (likedIds(liveTests()).length) deps.startConceptNote?.();
    say(
      'Fica salvo. A comparação está aqui em cima e no PDF; quando quiserem detalhar o projeto — por que aqui, como está hoje, quem cuida — é só voltar.',
      'Saved. The comparison is above and in the PDF; whenever you want to go into detail — why here, how it is today, who looks after it — just come back.',
    );
    ask('Quando voltarem:', 'When you come back:', [
      { pt: E3C.detalharAgora.pt, en: E3C.detalharAgora.en },
      { pt: E3C.testarMaisUma.pt, en: E3C.testarMaisUma.en, dPt: 'Volta pra lista', dEn: 'Back to the list' },
      { pt: E3C.verComparacao.pt, en: E3C.verComparacao.en },
    ]);
    return finish('parked');
  };

  /**
   * Into the tail with no liked solution. The tail scopes `chosen_solutions`,
   * so it needs one — asked rather than assumed, because "detalhar" after
   * three "ainda não sabemos" is a real thing to want.
   */
  const askWhichToDetail = (): true => {
    const tests = ensureTests();
    deps.writeFields(TYPE, { _detail_which_pending: 'yes' });
    say(
      'Pra detalhar, preciso saber qual delas vira o projeto — dá pra mudar depois.',
      'To go into detail I need to know which one becomes the project — it can change later.',
    );
    ask('Detalhar pra qual?', 'Detail which one?', tests.map(t => {
      const sol = getSolution(t.solutionId);
      return { pt: sol?.pt.label ?? t.solutionId, en: sol?.en.label ?? t.solutionId };
    }));
    return finish('ask-which-to-detail');
  };

  /**
   * Both baseline roads end here. Round 1 of the dig fires at this point
   * because the baseline is the richest the record will ever be before the
   * document is written — and there are three ways to give it (typed,
   * recorded, or by accepting the offered draft), only one of which passed
   * through the handler it first lived in.
   */
  const afterBaseline = (): true => {
    if (!type('_dig_started')) {
      deps.writeFields(TYPE, { _dig_started: 'yes' });
      deps.startDig?.(1);
    }
    return askTimeframe();
  };

  const askTimeframe = (): true =>
    askEnum(IMPACT, 'project_timeframe', 'Em quanto tempo vocês imaginam fazer isso?', 'Over what time do you imagine doing this?');

  const askMonitoring = (): true => {
    say(
      'E depois de pronto — quem consegue acompanhar se funcionou? **"Ninguém ainda" é uma resposta**: vira um pedido de parceiro pra coordenação, não um problema de vocês.',
      'And once it is built — who can keep track of whether it worked? **"Nobody yet" is an answer**: it becomes a request for a partner, not a problem of yours.',
    );
    return askEnum(IMPACT, 'monitoring_capacity', 'Quem consegue medir?', 'Who can measure it?');
  };

  // ── Beat 4 · after the work is done ───────────────────────────────────────
  /**
   * ⚠️ The question used to say "depois que o mutirão vai embora" to everyone,
   * including the organisation that had just answered "empresa contratada" two
   * beats earlier. There is no mutirão in that project.
   *
   * The branch is in the MANIFEST (`ask.who_maintains.variants`), not here —
   * askEnum resolves the manifest's copy and it beats this string, so editing
   * this one changes nothing. That is worth knowing before spending an
   * afternoon on it, which is why the fallback below is the neutral wording
   * rather than a second version of the branch.
   */
  const askMaintains = (): true =>
    askEnum(OPS, 'who_maintains', 'Depois que a obra terminar, quem cuida disso no dia a dia?', 'Once the work is finished, who looks after this day to day?');
  const askFrequency = (): true =>
    askEnum(OPS, 'maintenance_frequency', 'Com que frequência isso precisa de cuidado?', 'How often does it need looking after?');
  /**
   * The two or three questions that only make sense for THIS organisation.
   *
   * The model chose which; the wording is authored (shared/w3-questions.ts) and
   * the eligibility rule already excluded anything nonsensical for this site.
   * Asked here, after the generic beats, because they are the ones most likely
   * to be cut when a session runs long — and cutting them costs less than
   * cutting who-maintains-it.
   */
  /**
   * The one detail the chosen solution's own ficha says decides whether it
   * works here — or, failing that, the one concrete instance behind a story
   * they already wrote.
   *
   * ⚠️ Placed here, after the solution and its size and before the generic
   * beats, because it is about the SOLUTION and they are still thinking about
   * it. Asked at most once per session, and skipped entirely when there is
   * nothing worth asking. See shared/w3-detail-questions.ts.
   */
  const askDetail = (solutionId?: string): true | null => {
    const asked = type('_detail_asked').split(',').filter(Boolean);
    // At most ONE detail question per session outside the tests, as before:
    // the tail head asks the concrete instance only when no test asked its
    // ficha's decisive question. Every solution with one already had its turn.
    if (!solutionId && asked.length) return null;
    // Inside a test: only the ficha's decisive condition for THIS solution
    // (hasStory: false keeps the concrete-instance fallback for the tail, so
    // the second test does not spend the one story question). At the tail
    // head: whatever is left for the solutions they liked, then the instance.
    const q = detailQuestionFor({
      solutions: solutionId ? [solutionId] : liveSolutions(),
      worry: site('site_worry'),
      hasStory: solutionId ? false : !!site('site_story').trim(),
      alreadyAsked: asked,
    });
    if (!q) return null;
    // ⚠️ Appended, not overwritten. `_detail_asked` was written as one id, so a
    // second test re-asked the first test's question.
    deps.writeFields(TYPE, {
      _detail_asked: [...asked, q.id].join(','),
      _detail_pending: solutionId ? `${q.id}:${solutionId}` : q.id,
    });
    say(q.askPt, q.askEn);
    if (q.options?.length) {
      ask('Qual dessas?', 'Which of these?', q.options);
    } else {
      ask('Quando quiser:', 'Whenever you like:', [
        { pt: E3C.escrever.pt, en: E3C.escrever.en, dPt: 'Abre o teclado aqui embaixo', dEn: 'Opens the keyboard below', action: 'write' },
        { pt: E3C.gravar.pt, en: E3C.gravar.en, dPt: 'Começa a gravar agora', dEn: 'Starts recording now', action: 'record' },
        { pt: E3C.pular.pt, en: E3C.pular.en, dPt: 'Fica como pendência', dEn: 'Recorded as still open' },
      ]);
    }
    return finish(`ask-detail-${q.id}`);
  };

  /**
   * The questions written for this organisation, one at a time.
   *
   * ⚠️ The bank still stands behind this. A round that failed, timed out or was
   * never configured falls through to `askExtras`, which is exactly what every
   * session did before — the floor never drops.
   */
  const askDig = (round: 1 | 2): true | null => {
    const q = pendingDig(liveDig(), round);
    if (!q) return null;
    deps.writeFields(TYPE, { _dig_pending: q.id });
    say(q.askPt, q.askEn);
    ask('Quando quiser:', 'Whenever you like:', [
      { pt: E3C.escrever.pt, en: E3C.escrever.en, dPt: 'Abre o teclado aqui embaixo', dEn: 'Opens the keyboard below', action: 'write' },
      { pt: E3C.gravar.pt, en: E3C.gravar.en, dPt: 'Começa a gravar agora', dEn: 'Starts recording now', action: 'record' },
      { pt: E3C.pular.pt, en: E3C.pular.en, dPt: 'Fica como pendência', dEn: 'Recorded as still open' },
    ]);
    return finish(`ask-dig-${q.id}`);
  };

  const askExtras = async (): Promise<true> => {
    const dug = askDig(1);
    if (dug) return dug;
    // ⚠️ The bank is the FALLBACK, not a second helping. Falling through to it
    // once the dug questions were exhausted gave an organisation three written
    // questions, then three pre-written ones, then two follow-ups — eight
    // questions at the end of a workshop, which is a form, not a conversation.
    // The comment above this line said "the bank is what happens when there are
    // none" for a day while the code said "after them".
    if (liveDig().some(q => q.round === 1)) return await closeE3();
    const ids = (advice?.questionIds ?? []).filter(id => !type(`_extra_${id}`));
    const q = ids.map(getW3Question).find(Boolean);
    if (!q) return await closeE3();
    deps.writeFields(TYPE, { _extra_pending: q.id });
    if (q.kind === 'chips' && q.options?.length) {
      ask(q.askPt, q.askEn, q.options.map(o => ({ pt: o.pt, en: o.en })));
    } else {
      say(q.askPt, q.askEn);
      ask('Quando quiser:', 'Whenever you like:', [
        { pt: E3C.pular.pt, en: E3C.pular.en, dPt: 'Fica como pendência', dEn: 'Recorded as still open' },
      ]);
    }
    return finish(`ask-extra-${q.id}`);
  };

  /**
   * ⚠️ "Ainda não sabemos" is a real answer and it scores — but it is also the
   * single gap the coordination carries to the prefeitura, so it is worth one
   * more attempt by another road. Who pays the water and the mowing TODAY is a
   * fact the organisation holds, and it is the honest beginning of the same
   * conversation. Asked once. See shared/w3-gap-questions.ts.
   */
  const askWhoPaysToday = (): true => {
    const retry = GAP_RETRIES['recurring-money'];
    deps.writeFields(OPS, { [retry.askedFlag]: 'yes' });
    ask(retry.askPt, retry.askEn, retry.options);
    return finish('money-retry');
  };

  const askSustainability = (): true => {
    say(
      'E o dinheiro que volta todo ano — o da manutenção, não o da obra. **"Ainda não sabemos" é uma resposta válida aqui**: é justamente a conversa que a coordenação leva para a prefeitura.',
      "And the money that comes back every year — upkeep, not construction. **\"We don't know yet\" is a real answer here**: it is exactly the conversation the coordination takes to the city.",
    );
    return askEnum(OPS, 'sustainability_model', 'De onde sai esse dinheiro?', 'Where does that money come from?');
  };

  /**
   * Back in an open workshop. The record says where they are; serve that beat
   * again rather than a welcome they have already read.
   */
  const resumeE3 = async (): Promise<true> => {
    // The question that was on screen, exactly — not a re-derived guess. A
    // return used to land on a DIFFERENT step than the one they left (the shelf
    // instead of "Confere?", skipping the files door; the card instead of the
    // count). Derivation below is the fallback for sessions with no record.
    if (reemitPending(state, TYPE, pushEvent)) return finish('resume-pending');
    const tests = ensureTests();
    const open = openTest();
    if (open) return await showTestCard(open);
    if (type('_e3_closed')) return ranTail() ? await closeE3() : closeAtComparison();
    // In the tail: the first enum still empty, or the free-text beat before it.
    if (type('construction_model') && tailEnabled()) {
      if (!type('justification_why_here') && !impact('baseline_condition')) return askJustification();
      if (!impact('baseline_condition') && !impact('project_timeframe')) return askBaseline();
      if (!impact('project_timeframe')) return askTimeframe();
      if (!impact('monitoring_capacity')) return askMonitoring();
      if (!ops('who_maintains')) return askMaintains();
      if (!ops('maintenance_frequency')) return askFrequency();
      if (!ops('sustainability_model')) return askSustainability();
      return await askExtras();
    }
    if (type('_detail_which_pending') === 'yes') return askWhichToDetail();
    if (type('_material_pending') === 'yes') return await askMaterial();
    if (tests.length) return type('_comparison_shown') ? await showComparison() : askNext();
    if (!hasSitePin && !site('_area_asked')) return await askSolution();
    return await askSolution();
  };

  // ── The close · the dossier ───────────────────────────────────────────────
  const closeE3 = async (): Promise<true> => {
    // ⚠️ THE choke point for the follow-ups, not the "só essa" branch where they
    // started. An organisation that takes a SECOND solution never passes through
    // that branch — the offer is made once — so it reached the dossier with its
    // follow-ups written and never asked. Everything that closes comes through
    // here, which is the only place that is true of.
    const followUp = askDig(2);
    if (followUp) return followUp;
    const input = w3Input();
    const dossier = buildDossier(input, isPt ? 'pt' : 'en');
    const state4 = portfolioState(dossier.verdicts);
    deps.writeFields(TYPE, {
      _e3_closed: 'yes',
      project_verdict: state4,
      project_capacity_grade: dossier.capacity.grade,
    });

    // ⚠️ The four scores Encontro 3 owes. `PHASE_COMPLETION_METRICS[3]` has
    // named them since the schema was written and NOTHING ever called
    // score_maturity — so every organisation left the encontro that produces
    // the most with an unscored record and a blank cell on the coordinator's
    // roster. Derived, like the verdict, because a model asked to grade an
    // organisation gives a different answer each run and cannot say why — and
    // this number decides where a coordinator spends their week.
    deps.recordMaturity?.(scoreW3Maturity({
      site: input.site,
      w3: input.w3 ?? {},
      solutions: liveSolutions(),
      ...(liveArea() ? { areaM2: liveArea() } : {}),
      ...(liveUnits() ? { units: liveUnits() } : {}),
      hasCostBand: dossier.budget.some(b => b.lowBrl != null),
      who: liveTests().map(t => String((t as any).who ?? '')).filter(Boolean),
    }));
    // The hoja de ruta, not just the dossier. Same data, assembled as a route
    // they can follow and argue with — see shared/w3-roadmap.ts for why every
    // block carries where it came from and what would change it.
    pushEvent({
      type: 'show_roadmap',
      roadmap: buildRoadmap(
        input,
        isPt ? 'pt' : 'en',
        // `kind` is a plain string on the wire — the advisor's schema is
        // deliberately loose so one unrecognised value cannot discard the whole
        // reply — and its guards have already dropped anything outside the
        // three. Narrowed here rather than widening the roadmap's own type.
        (advice?.observations ?? []).map(o => ({
          kind: o.kind as RoadmapObservation['kind'],
          text: o.textPt,
          basedOn: o.basedOn,
        })),
      ),
    } as any);

    // The prose the download will carry, written while they read the card.
    deps.startConceptNote?.();

    const nome = String((state.sections as any).org_profile?.fields?.contact_name?.value || '')
      .trim().split(/\s+/)[0];
    // The closing line says what they HAVE, not what they are missing — the
    // gaps are on the card above and they are the portfolio's job, not a
    // report card on the organisation.
    const closing: Record<string, { pt: string; en: string }> = {
      ready: {
        pt: 'Nada trava esse projeto daqui. O que falta é uma cotação de verdade e a assinatura de quem precisa dizer sim.',
        en: 'Nothing blocks this project from here. What is left is a real quote and a signature from whoever has to say yes.',
      },
      needs_study: {
        pt: 'Esse projeto tem um pedaço que não se resolve com o que a comunidade sabe — e isso não é um problema de vocês, é um técnico a contratar. A coordenação leva essa lista adiante.',
        en: 'This project has a piece that community knowledge cannot settle — and that is not your problem to solve, it is a technician to bring in. The coordination takes that list forward.',
      },
      needs_permission: {
        pt: 'Tecnicamente esse projeto está de pé. O que falta é papel: alguém registrar por escrito que vocês podem usar o terreno.',
        en: 'Technically this project stands up. What is missing is paperwork: someone putting in writing that you may use the land.',
      },
      needs_site: {
        pt: 'Ainda falta o lugar. Assim que vocês marcarem um, o resto disso aqui fecha rápido — é só voltar.',
        en: 'The place is still missing. As soon as you mark one, the rest of this closes fast — just come back.',
      },
    };
    say(
      `✓ **Pronto${nome ? `, ${nome}` : ''}.** ${closing[state4].pt}`,
      `✓ **Done${nome ? `, ${nome}` : ''}.** ${closing[state4].en}`,
    );
    return finish(`closing-${state4}`);
  };

  // ══ Free text the beats are explicitly waiting for ═══════════════════════
  // Above the chip gate, exactly as E2 does: a dictated answer posts as 'text'
  // and a typed one posts as 'chip' (the client routes anything typed while a
  // question is pending through handleSelectOption), so keying off turnKind
  // would capture spoken answers and silently drop typed ones.
  const isSkip = (s: string) =>
    deps.normChip(s) === deps.normChip(E3C.pular.pt) || deps.normChip(s) === deps.normChip(E3C.pular.en);
  /** The two chips the draft beat adds. Neither is the answer — one commits the
   *  quote, the other reopens the box — so the free-text handlers below have to
   *  let them through rather than storing the label as their reply. */
  /**
   * Their new sentences, joined to the Encontro 2 paragraph they chose to add
   * to — or standing alone when they did not.
   *
   * The flag is cleared here rather than at the chip, so a session interrupted
   * between the two does not silently turn the next unrelated answer into an
   * addition.
   */
  const joinWithDraft = (text: string): string => {
    const t = text.slice(0, 4000).trim();
    if (impact('_draft_append') !== 'yes') return t;
    const quote = impact('_draft_quote').trim();
    deps.writeFields(IMPACT, { _draft_append: '' });
    return quote && !t.includes(quote) ? `${quote}\n\n${t}` : t;
  };

  const isDraftChip = (s: string) => {
    const n = deps.normChip(s);
    return [E3C.serve, E3C.escreverZero, E3C.completar].some(
      c => n === deps.normChip(c.pt) || n === deps.normChip(c.en),
    );
  };

  /** The field the question on screen is for, when the ask said so. */
  const pendingField = (): string =>
    String(parsePending(read(TYPE)(PENDING_FIELD))?.asks.slice(-1)[0]?.forField ?? '');

  // ══ Navigation first ═════════════════════════════════════════════════════
  // ⚠️ The entry line and "Continuar da Fase 3" are NAVIGATION, and they used to
  // be read far below — after every handler that captures a bare reply. So
  // "Continuar da Fase 3." sent while a count was pending recorded THREE units
  // (the digit in the line), and the same line while a detail was pending was
  // stored as the detail's answer. Found by scripts/w3-fuzz.ts.
  if (type('_e3_opened') && (E3_ENTRY.test(raw) || E3_RESUME.test(raw))) return await resumeE3();

  // ⚠️ A FILE IS NEVER AN ANSWER. Outside the door an upload notice used to fall
  // into whichever handler captures a bare reply — sent while a size was
  // pending it was read as a SPOKEN SIZE, failed to parse, and produced the
  // rough-size question on top of an area that already existed (its chips then
  // had no handler). Anywhere in an open Encontro 3: say it arrived, by name,
  // and put the question that was on screen back. The file is stored and listed
  // with the organisation's documents either way.
  if ((turnKind === 'upload' || isUploadNotice(raw)) && type('_e3_opened') && type('_closing_pending') === 'yes') {
    const name = uploadedFilename(raw);
    const batch = uploadBatchOf(raw);
    if (name) noteClosing(isPt ? `Arquivo enviado: ${name}` : `File sent: ${name}`);
    say(
      `Recebi ✓ ${name ? `**${name}**` : ''}${batch ? ` (${batch.index} de ${batch.total})` : ''} — fica junto das observações do fechamento.`,
      `Got it ✓ ${name ? `**${name}**` : ''}${batch ? ` (${batch.index} of ${batch.total})` : ''} — it is kept with the closing observations.`,
    );
    if (moreUploadsComing(raw)) return finish('closing-upload-more');
    deps.startDocumentReader?.();
    return askClosing(true);
  }
  if ((turnKind === 'upload' || isUploadNotice(raw)) && type('_e3_opened') && type('_material_pending') !== 'yes') {
    const name = uploadedFilename(raw);
    const batch = uploadBatchOf(raw);
    say(
      `Recebi ✓ ${name ? `**${name}**` : ''}${batch ? ` (${batch.index} de ${batch.total})` : ''} — fica guardado com os arquivos de vocês.`,
      `Got it ✓ ${name ? `**${name}**` : ''}${batch ? ` (${batch.index} of ${batch.total})` : ''} — it is kept with your files.`,
    );
    if (moreUploadsComing(raw)) return finish('upload-mid-flow-more');
    // ⚠️ Stored is not read. The reading used to happen once, at the door, so a
    // visit report sent ten minutes later sat in the files and changed nothing
    // they saw. It is read now, and they are told where it will show.
    if (deps.startDocumentReader) {
      deps.startDocumentReader();
      deps.startAdvisor?.(); // keyed on the set of files: the shortlist, drafts and questions get the new one too
      say(
        'Vou ler agora. O que ele disser sobre as soluções aparece nos próximos cartões e na comparação.',
        'I am reading it now. What it says about the solutions will show on the next cards and in the comparison.',
      );
    }
    if (reemitPending(state, TYPE, pushEvent)) return finish('upload-mid-flow');
    return await resumeE3();
  }

  // ══ The closing box, open ════════════════════════════════════════════════
  if (type('_closing_pending') === 'yes' && raw && !raw.startsWith('Map selection (')) {
    const nc = deps.normChip(raw);
    const said = (c: { pt: string; en: string }) => nc === deps.normChip(c.pt) || nc === deps.normChip(c.en);
    if (said(E3C.podeFechar) || said(E3C.fecharE3)) {
      deps.writeFields(TYPE, { _closing_pending: '' });
      return closeAtComparison();
    }
    if (said(E3C.mandarAgora)) {
      // Like the files door: the chip opens the picker, and the question on
      // screen becomes "when you finish" — re-offering the same two chips let
      // a tap that never uploads loop forever (the fuzzer's I7).
      say('Pode anexar aqui embaixo — foto, PDF, áudio, o que tiver. Também dá pra escrever.', 'Attach below — photo, PDF, audio, whatever you have. You can also type.');
      ask('Quando terminar:', 'When you are done:', [{ pt: E3C.podeFechar.pt, en: E3C.podeFechar.en }]);
      return finish('closing-upload-open');
    }
    if (said(E3C.testarMaisUma)) {
      deps.writeFields(TYPE, { _closing_pending: '', _closing_asked: '' });
      return await askSolution();
    }
    // Their words — typed, or a voice note transcribed into the composer. A
    // QUESTION is not an observation: the model answers it and the box is
    // asked again after.
    const flowChip = Object.values(E3C).some(c => said(c));
    if (!flowChip && !/\?\s*$/.test(raw.trim()) && raw.trim().length >= 3) {
      noteClosing(raw.trim().replace(/\s*\n+\s*/g, ' ').slice(0, 1500));
      say('Anotado ✓ — fica junto da comparação.', 'Noted ✓ — it is kept with the comparison.');
      return askClosing(true);
    }
  }

  // ══ How many, waiting for its answer ═════════════════════════════════════
  // Above everything else that reads a bare reply: a count arrives as "5", and
  // every generic handler below would rather have it than leave it alone.
  const unitsPending = type('_units_pending');
  if (unitsPending && raw && !raw.startsWith('Map selection (')) {
    const nChip = deps.normChip(raw);
    const saidNoIdea =
      nChip === deps.normChip(E3C.naoSeiQuantas.pt) || nChip === deps.normChip(E3C.naoSeiQuantas.en);
    // ⚠️ The count is PER TEST. `intervention_units` (one field, for the
    // documents) is written only when this test is liked — see the reaction
    // handler — so a count given for a solution they then set aside never
    // prints under "dimensões" of a project made of something else.
    if (saidNoIdea || isSkip(raw)) {
      const tests = upsertTest(ensureTests(), { solutionId: unitsPending, units: 0 });
      deps.writeFields(TYPE, { solution_tests_json: serializeTests(tests), _units_pending: '', _units_deferred: 'yes' });
      say(
        'Sem problema — fica registrado que falta definir quantas, e a ficha já tem o preço de cada uma pra quando vocês souberem.',
        'No problem — it is recorded that the number is still open, and the ficha already has the price of each one for when you know.',
      );
      return await afterSize();
    }
    // "umas 5", "5 cisternas", "5". Anything with no number at all is left to
    // fall through rather than guessed at.
    const n = Number((raw.match(/\d{1,5}/) ?? [])[0]);
    if (Number.isFinite(n) && n > 0) {
      const tests = upsertTest(ensureTests(), { solutionId: unitsPending, units: n });
      deps.writeFields(TYPE, { solution_tests_json: serializeTests(tests), _units_pending: '', _units_deferred: '' });
      const line = budgetLineFor(unitsPending, liveArea() || undefined, n, liveBuild());
      if (line) say(line.notePt, line.noteEn);
      return await afterSize();
    }
  }

  // ── The size, said rather than traced ──────────────────────────────────────
  // ⚠️ Placed above the chip gate because this beat's answer is a SENTENCE, and
  // ⚠️ NOT gated on turnKind. A dictated answer posts as 'text' but a TYPED one
  // posts as 'chip' — the client routes anything typed while a question is
  // pending through handleSelectOption — so a turnKind test would have caught
  // the microphone and dropped the keyboard. (It did, on the first run of
  // e2e/cougar-e3-footprint-draw.spec.ts.) The beat's own chips are excluded by
  // label instead, which is what the other free-text handlers here do.
  // ══ What weighs most · who would do it · what would be hardest ═══════════
  {
    const n = deps.normChip(raw);
    const said = (c: { pt: string; en: string }) => n === deps.normChip(c.pt) || n === deps.normChip(c.en);
    if (type('_criteria_pending') === 'yes' && raw) {
      const picked = parseCriteria(type('_choice_criteria'));
      const hit = CRITERIA.find(c => said({ pt: c.chipPt, en: c.chipEn }) && !picked.includes(c.id));
      const closing = said(E3C.criteriosPronto) || said(E3C.criteriosPular);
      if (hit || closing) {
        const next = hit ? [...picked, hit.id] : picked;
        if (hit && next.length < MAX_CRITERIA) {
          deps.writeFields(TYPE, { _choice_criteria: next.join(',') });
          return askCriteria(next);
        }
        deps.writeFields(TYPE, {
          _criteria_pending: '', _criteria_done: 'yes', _choice_criteria: next.join(','),
          // Words, not ids: this is the public field, and it is printed as it is.
          choice_criteria: criteriaSentence(next, isPt ? 'pt' : 'en'),
        });
        if (next.length) say(`Anotado: **${criteriaSentence(next, 'pt')}**. A comparação vai ser ordenada por isso.`, `Noted: **${criteriaSentence(next, 'en')}**. The comparison will be ordered by that.`);
        return await askSolution();
      }
    }
    const tq = type('_test_q'); // 'who:<id>' | 'hard:<id>' | 'hard-other:<id>'
    if (tq && raw && !raw.startsWith('Map selection (') && !isUploadNotice(raw)) {
      const [kind, id] = tq.split(':');
      if (kind === 'who') {
        const who = (Object.keys(WHO) as WhoId[]).find(w => said({ pt: WHO[w].chipPt, en: WHO[w].chipEn }));
        if (who) {
          writeTests(upsertTest(ensureTests(), { solutionId: id, who }));
          deps.writeFields(TYPE, { _test_q: '' });
          return await showTestCardQuestions(id);
        }
      }
      if (kind === 'hard') {
        const card = buildSolutionTest(id, w3Input(), testOf(ensureTests(), id), isPt ? 'pt' : 'en');
        const pick = card ? [...hardestOptions(card, 'pt'), ...hardestOptions(card, 'en')].find(o => n === deps.normChip(o.label)) : undefined;
        if (pick) {
          writeTests(upsertTest(ensureTests(), { solutionId: id, hardest: pick.id }));
          deps.writeFields(TYPE, { _test_q: '' });
          return await showTestCardQuestions(id);
        }
        const flowChip = Object.values(E3C).some(c => said(c));
        // ⚠️ NOT gated on turnKind. A typed answer to a pending question posts as
        // a 'chip' turn — so "turnKind !== 'chip'" sent their own words to the
        // model, which is the exact trap docs/cbo-flow-building-guide.md §1 names.
        // A QUESTION is not their answer ('o que é isso?') — it goes to the model,
        // and the flow asks this again after it. A statement of a few words is.
        if (!flowChip && !isSkip(raw) && raw.trim().length >= 12 && !/\?\s*$/.test(raw.trim())) {
          // Their own words — typed or dictated instead of tapping.
          writeTests(upsertTest(ensureTests(), { solutionId: id, hardest: 'outro' as HardestId, hardestNote: raw.slice(0, 400) }));
          deps.writeFields(TYPE, { _test_q: '' });
          say('Anotado, com as palavras de vocês.', 'Noted, in your own words.');
          return await showTestCardQuestions(id);
        }
        if (isSkip(raw)) {
          // ⚠️ A skip is not "nada disso pega". Stored as 'nada' it printed
          // "Nada de grande" in the comparison under a question they never
          // answered (22 Sept audit).
          writeTests(upsertTest(ensureTests(), { solutionId: id, hardest: 'pulou' as HardestId }));
          deps.writeFields(TYPE, { _test_q: '' });
          return await showTestCardQuestions(id);
        }
      }
    }
  }

  // ══ A size from their own material, tapped ═══════════════════════════════
  // Above the spoken-size handler on purpose: the chip's label contains a
  // number and "m²", and read as SPEECH it would be recorded as something they
  // said rather than something their sketch says.
  {
    const n = deps.normChip(raw);
    const picked = raw ? liveMeasures().find(m => { const c = measureChip(m); return n === deps.normChip(c.pt) || n === deps.normChip(c.en); }) : undefined;
    if (picked) {
      deps.writeFields(TYPE, { _test_size: String(picked.m2) });
      deps.writeFields(SITE, {
        _area_pending: '', _area_asked: 'yes',
        // The PLACE's footprint only when it has none: a roof's 600 m² must not
        // become the size of the site for the next solution.
        ...(Number(site('site_area_m2')) > 0 ? {} : {
          site_area_m2: String(picked.m2),
          site_area_source: isPt ? `medida em ${picked.sourceFilename}: "${picked.quote.slice(0, 80)}"` : `measured in ${picked.sourceFilename}: "${picked.quote.slice(0, 80)}"`,
        }),
      });
      const open = openTest();
      const line = open ? budgetLineFor(open, picked.m2, testOf(liveTests(), open)?.units || undefined, liveBuild()) : null;
      say(
        `Fechado: **${picked.m2.toLocaleString('pt-BR')} m²**, a medida que está em **${picked.sourceFilename}** (${picked.labelPt}).${line ? `\n\n${line.notePt}` : ''}`,
        `Settled: **${picked.m2.toLocaleString('en-US')} m²**, the measure in **${picked.sourceFilename}** (${picked.labelEn}).${line ? `\n\n${line.noteEn}` : ''}`,
      );
      return await afterSize();
    }
  }

  // ══ The size they were asked to confirm ══════════════════════════════════
  {
    const n = deps.normChip(raw);
    const said = (c: { pt: string; en: string }) => n === deps.normChip(c.pt) || n === deps.normChip(c.en);
    const open = openTest();
    if (open && said(E3C.tamanhoConfirma)) {
      deps.writeFields(SITE, { _area_pending: '' });
      say('Certo — segue com esse tamanho.', 'Right — we keep that size.');
      return await showTestCard(open);
    }
    const from = type('_size_from'); // '<solutionId>:<m2>'
    if (open && from && (said(E3C.mesmoTamanho) || said(E3C.outroTamanho))) {
      deps.writeFields(TYPE, { _size_from: '' });
      deps.writeFields(SITE, { _area_pending: '' });
      if (said(E3C.outroTamanho)) return await askArea(open);
      const m2 = Number(from.split(':')[1]) || 0;
      writeTests(upsertTest(ensureTests(), { solutionId: open, areaM2: m2 }));
      // They have just seen the number beside this solution's name, so the
      // doubt question would be the same question twice.
      deps.writeFields(TYPE, { _size_asked: Array.from(new Set([...type('_size_asked').split(',').filter(Boolean), open])).join(',') });
      return await showTestCard(open);
    }
  }

  // ══ "Já temos esse estudo" — confirmed, and only then does a verdict move ══
  {
    const pendingStudy = type('_study_pending'); // '<studyId>:<solutionId>'
    const n = deps.normChip(raw);
    const said = (c: { pt: string; en: string }) => n === deps.normChip(c.pt) || n === deps.normChip(c.en);
    if (pendingStudy && (said(E3C.estudoFeito) || said(E3C.estudoFalta))) {
      const [studyId, solutionId] = pendingStudy.split(':');
      const asked = Array.from(new Set([...type('_study_asked').split(',').filter(Boolean), studyId]));
      deps.writeFields(TYPE, { _study_pending: '', _study_asked: asked.join(',') });
      if (said(E3C.estudoFeito)) {
        const proposal = studyProposal(parseDocumentNotes(type(DOCUMENT_NOTES_FIELD)), studyId, solutionId);
        const done = Array.from(new Set([...studiesDone({ [STUDIES_DONE_FIELD]: site(STUDIES_DONE_FIELD) }), studyId]));
        const prior = site('studies_done_source');
        const src = proposal?.sourceFilename ?? (isPt ? 'dito pela organização' : 'stated by the organisation');
        deps.writeFields(SITE, { [STUDIES_DONE_FIELD]: done.join(','), studies_done_source: prior && !prior.includes(src) ? `${prior}; ${src}` : src });
        say(
          'Anotado — o cartão já conta com esse estudo. O que ele mostrou continua valendo pro desenho.',
          'Noted — the card now counts on that study. What it found still applies to the design.',
        );
      } else {
        say('Certo — fica como algo a providenciar.', 'Right — it stays as something to arrange.');
      }
      return await showTestCard(solutionId || openTest());
    }
  }

  const isAreaChip = (str: string) => {
    const n = deps.normChip(str);
    return [E3C.desenhar, E3C.redesenhar, E3C.naoSeiTamanho, E3C.marcarAgora, E3C.seguirSemLugar, E3C.areaConfere, E3C.dizerTamanho, E3C.falarTamanho,
      E3C.tamanhoConfirma, E3C.mesmoTamanho, E3C.outroTamanho]
      .some(c => n === deps.normChip(c.pt) || n === deps.normChip(c.en));
  };
  if (
    site('_area_pending') === 'yes' &&
    raw &&
    !isAreaChip(raw) &&
    !areaBandFor(raw, deps.normChip) &&
    !raw.startsWith('Map selection (')
  ) {
    const spoken = parseSpokenArea(raw);
    if (spoken) {
      const said = roundAreaM2(spoken.m2);
      if (openTest()) deps.writeFields(TYPE, { _test_size: String(said) });
      deps.writeFields(SITE, {
        _area_pending: '',
        ...(openTest() && Number(site('site_area_m2')) > 0 ? {} : {
          site_area_m2: String(said),
          site_area_source: isPt ? SPOKEN_AREA_SOURCE[spoken.basis].pt : SPOKEN_AREA_SOURCE[spoken.basis].en,
        }),
      });
      const open = openTest();
      const line = open ? budgetLineFor(open, said, testOf(liveTests(), open)?.units || undefined, liveBuild()) : null;
      // Read back, because a number heard from speech is the one most worth
      // getting wrong — and priced with the provenance attached, never as a
      // measurement.
      say(
        `Anotei **${said.toLocaleString('pt-BR')} m²**, pelo que vocês disseram — não é medida, é o que dá pra trabalhar agora.${line ? `\n\n${line.notePt}` : ''}`,
        `Noted: **${said.toLocaleString('en-US')} m²**, from what you said — not a measurement, but enough to work with.${line ? `\n\n${line.noteEn}` : ''}`,
      );
      return await afterSize();
    }
    // ⚠️ Unreadable is not empty. They tried to answer, so the flow owes them
    // the other road rather than a fall-through to the model: the comparison
    // chips, which is the same place "ainda não sei" leads. Never invent a
    // number out of a sentence that did not state one — a bare "uns 20 metros"
    // is a length, and pricing it per m² would fabricate a measurement in the
    // organisation's own voice.
    if (!isSkip(raw)) {
      deps.writeFields(SITE, { _area_pending: '' });
      const retry = GAP_RETRIES.area;
      if (!site(retry.askedFlag)) {
        deps.writeFields(SITE, { [retry.askedFlag]: 'yes' });
        say(
          'Não consegui tirar um tamanho dessa frase — e não vou chutar um número que vira preço.',
          "I could not get a size out of that — and I will not guess at a number that turns into a price.",
        );
        ask(retry.askPt, retry.askEn, retry.options, 'site_area_rough');
        return finish('area-said-unparsed');
      }
    }
  }

  // The detail beat's answer. Kept as its own record — question and reply —
  // because "mais barro, a água empoça" means nothing without the question it
  // answers, and the concept note prints both.
  // ⚠️ One of the flow's OWN chips is never somebody's answer. A free-text beat
  // accepts any sentence, so "Ver a comparação" tapped from an older bubble while
  // a detail question was pending was stored as the detail ("A organização
  // descreve o solo como: Ver a comparação") and printed. The beat is dropped —
  // they moved on — and the chip goes to the handler that owns it.
  // …except the free-text beat's OWN chips (write · record · skip): "Prefiro pular"
  // IS an answer to it, and treating it as a stray chip dropped the question.
  const BEAT_OWN: Array<{ pt: string; en: string }> = [E3C.escrever, E3C.gravar, E3C.pular];
  const isFlowChip = (str: string) => {
    if (isSkip(str)) return false;
    const n = deps.normChip(str);
    return Object.values(E3C).some(c => !BEAT_OWN.includes(c) && (n === deps.normChip(c.pt) || n === deps.normChip(c.en)));
  };
  // The question stays pending — a stray chip is not an answer, and it is not "they moved on" either.
  if (type('_detail_pending') && raw && !isFlowChip(raw) && !raw.startsWith('Map selection (')) {
    const [qid, forSolution] = type('_detail_pending').split(':');
    deps.writeFields(TYPE, { _detail_pending: '' });
    if (!isSkip(raw)) {
      const answer = raw.slice(0, 1000);
      if (forSolution) {
        const tests = upsertTest(ensureTests(), { solutionId: forSolution, detailQuestionId: qid, detailAnswer: answer });
        deps.writeFields(TYPE, { solution_tests_json: serializeTests(tests) });
      }
      // The document carries ONE detail (shared/w3-detail-questions.ts renders
      // it beside its question). It is this one when it belongs to a solution
      // they liked and nothing is there yet, or when it is the tail's own.
      const liked = !forSolution || likedIds(liveTests()).includes(forSolution);
      if (liked && !type('detail_answer')) {
        deps.writeFields(TYPE, { detail_answer: answer, detail_question_id: qid });
      }
      say('Anotado — isso muda o que a gente escreve sobre a solução.', 'Noted — that changes what we write about the solution.');
    }
    return forSolution ? askNext() : askJustification();
  }

  if (type('_why_pending') === 'yes' && raw && !raw.startsWith('Map selection (') && !isDraftChip(raw)) {
    deps.writeFields(TYPE, {
      _why_pending: '',
      ...(isSkip(raw) ? {} : { justification_why_here: joinWithDraft(raw) }),
    });
    if (!isSkip(raw)) say('Anotado — com as palavras de vocês.', 'Noted — in your own words.');
    return askBaseline();
  }

  if (impact('_baseline_pending') === 'yes' && raw && !raw.startsWith('Map selection (') && !isDraftChip(raw)) {
    deps.writeFields(IMPACT, {
      _baseline_pending: '',
      ...(isSkip(raw) ? {} : { baseline_condition: joinWithDraft(raw) }),
    });
    if (!isSkip(raw)) say('Guardado como linha de base.', 'Stored as the baseline.');
    return afterBaseline();
  }

  // ══ A dug question, waiting for its answer ═══════════════════════════════
  // Above the chip gate for the same reason as the others: the answer arrives
  // as prose or as a transcribed recording, never as a chip.
  {
    const pendingId = type('_dig_pending');
    if (pendingId && raw && !raw.startsWith('Map selection (') && !isDraftChip(raw)) {
      const all = liveDig();
      const q = all.find(x => x.id === pendingId);
      if (q) {
        // ⚠️ '' means asked and declined, which is NOT the same as unasked —
        // `pendingDig` looks for `undefined`, so an empty string closes the
        // question instead of asking it again forever.
        q.answer = isSkip(raw) ? '' : raw.slice(0, 1200);
        deps.writeFields(TYPE, { dig_json: JSON.stringify(all), _dig_pending: '' });
        if (!isSkip(raw)) say('Anotado.', 'Noted.');
        // Round 1 finished → start round 2 now, while the next beats run. It is
        // read after the second-solution beat, so it has that long to arrive.
        if (tailEnabled()) {
          if (q.round === 1 && !pendingDig(all, 1) && !all.some(x => x.round === 2)) {
            deps.startDig?.(2);
          }
          return q.round === 1 ? await askExtras() : await closeE3();
        }
        // Encontro 3 ends at the comparison: these are asked just before it,
        // two at most — a third is a form — and then the comparison.
        const askedSoFar = all.filter(x => x.round === 1 && x.answer !== undefined).length;
        if (askedSoFar < 2) { const more = askDig(1); if (more) return more; }
        return await showComparison();
      }
    }
  }

  // ══ An extra question, waiting for its answer ════════════════════════════
  // Above the chip gate: a text extra is answered in prose, and a chip extra
  // arrives as one. Both land here, and both mark the question done so the next
  // one can be served — including when the answer is "não sei", which is a
  // finding rather than a skip.
  {
    const pendingId = type('_extra_pending');
    if (pendingId && raw && !raw.startsWith('Map selection (')) {
      const q = getW3Question(pendingId);
      if (q) {
        const answered = isSkip(raw)
          ? ''
          : q.kind === 'chips'
            ? (q.options ?? []).find(o => deps.normChip(o.pt) === deps.normChip(raw) || deps.normChip(o.en) === deps.normChip(raw))?.id ?? raw.slice(0, 400)
            : raw.slice(0, 1200);
        deps.writeFields(q.sectionId, {
          ...(answered ? { [q.field]: answered } : {}),
          [`_extra_${q.id}`]: 'done',
        });
        if (q.sectionId !== TYPE) deps.writeFields(TYPE, { [`_extra_${q.id}`]: 'done', _extra_pending: '' });
        else deps.writeFields(TYPE, { _extra_pending: '' });
        return await askExtras();
      }
    }
  }

  // ══ The very first turn of the workshop ══════════════════════════════════
  // Placed after the pending-answer handlers and before everything else, so it
  // cannot hijack an answer — and above the chip gate, because "Começar
  // Encontro 3" arrives as an ordinary user message, not a chip.
  //
  // ⚠️ Gated on that exact entry rather than on "nothing recorded yet". Phase 3
  // is not only this journey: the older two-level intervention selector also
  // runs at phase 3, driven by the model, and its confirm round-trips as a
  // chat message. Opening the workshop on ANY unrecognised phase-3 turn swallowed
  // that confirm and left the selector's own follow-up unsent. The checkpoint
  // machine owns the linear journey from its entry onward, and stands aside
  // before it.
  if (!type('_e3_opened')) {
    // The resume card's own line opens it too ("Continuar da Fase 3." — an
    // organisation whose Encontro 3 was unlocked but never started, opening
    // its link). Only the explicit form: a bare "Continuar" may be the older
    // selector's chip.
    if (E3_ENTRY.test(raw) || E3_RESUME_CARD.test(raw)) return openW3();
    return false;
  }
  // ⚠️ An upload while the door is open. At phase 3 an upload turn routes to
  // the heavy model, whose reply would REPLACE the pending chip and strand the
  // organisation on a file it just sent — exactly what three photos did to E2
  // before its own handler existed. Acknowledge, and keep the door in control.
  if ((turnKind === 'upload' || isUploadNotice(raw)) && type('_material_pending') === 'yes') {
    const name = uploadedFilename(raw);
    const batch = uploadBatchOf(raw);
    // ⚠️ One question, at the END of the selection. Seven files are seven
    // turns; answering each with "Recebi ✓" + the Pronto chip offered "done"
    // after the first file and stacked the question once per file (JVP on
    // staging, 2026-09-21). A file with more behind it is acknowledged by name
    // and nothing else; the last one says how many are here now and asks once.
    if (moreUploadsComing(raw)) {
      say(`Recebi ✓ ${name ? `**${name}** ` : ''}(${batch!.index} de ${batch!.total})`, `Got it ✓ ${name ? `**${name}** ` : ''}(${batch!.index} of ${batch!.total})`);
      return finish('upload-during-material-more');
    }
    const docs = (await deps.docsBrief?.().catch(() => null)) ?? null;
    const n = docs?.count ?? 0;
    say(
      `Recebi ✓ ${name ? `**${name}**` : ''}${batch ? ` (${batch.index} de ${batch.total})` : ''}.${n > 1 ? ` Agora são **${n} arquivos** aqui.` : ''}`,
      `Got it ✓ ${name ? `**${name}**` : ''}${batch ? ` (${batch.index} of ${batch.total})` : ''}.${n > 1 ? ` There are now **${n} files** here.` : ''}`,
    );
    ask('Tem mais algum pra mandar?', 'Anything else to send?', [
      { pt: E3C.prontoSeguir.pt, en: E3C.prontoSeguir.en, dPt: 'Começar a testar as soluções', dEn: 'Start testing the solutions' },
      { pt: E3C.mandarMais.pt, en: E3C.mandarMais.en, dPt: 'Abre pra escolher mais arquivos', dEn: 'Opens the file chooser again', action: 'upload' },
    ]);
    return finish('upload-during-material');
  }

  // Already open, and they are back — the entry line again or the resume
  // chip. Pick up exactly where the record says they are.
  if (E3_ENTRY.test(raw) || E3_RESUME.test(raw)) return await resumeE3();

  // ══ Map results ══════════════════════════════════════════════════════════
  if (turnKind === 'map' || raw.startsWith('Map selection (')) {
    const m = /· (\d+) m²/.exec(raw);
    if (!m) return false; // not a footprint session — let E2/the model have it
    const drawn = roundAreaM2(Number(m[1]));
    // ⚠️ A trace made FOR A TEST is that test's size, like every other road to
    // it (a measure chip, a size said aloud). Written straight to the place, a
    // roof traced for a teto verde replaced the ground footprint the next
    // solution is offered (22 Sept audit). The place takes the trace only when
    // it has no footprint yet — or when no test is open (the place itself was
    // being marked).
    if (openTest() && Number(site('site_area_m2')) > 0) deps.writeFields(TYPE, { _test_size: String(drawn) });
    else deps.writeFields(SITE, { site_area_m2: String(drawn) });

    // ⚠️ SHOW THE SHAPE. The room traced an outline on satellite imagery and
    // got back prose — the Encontro 2 hazard bands, a vertex count, and not the
    // one number the step exists to produce (JVP, 2026-09-07). The card is the
    // read-back: their outline, over the imagery they drew it on, with the area
    // and a yardstick beside it. Pushed BEFORE the sentence below, and before
    // the implausible-size branch too — a footprint traced on a zoomed-out map
    // is exactly the case where seeing the shape settles it in one look.
    const ring = footprintRing(raw);
    if (ring.length >= 3) {
      pushEvent({
        type: 'show_footprint_card',
        card: {
          areaM2: drawn,
          points: ring,
          siteName: siteLabel(siteName, isPt ? 'pt' : 'en') ?? undefined,
          bairro: bairro || undefined,
        },
      } as any);
    }

    // ⚠️ A traced shape can be wrong by orders of magnitude — a zoomed-out map,
    // a mis-tap, a finger that closed the polygon early — and a per-m² rate
    // multiplies the mistake instead of catching it. This is not hypothetical:
    // a bug that opened the draw session fitted to the whole bairro produced a
    // 9,986,500 m² rain garden priced at four billion reais, stated with the
    // same confidence as a correct number.
    //
    // Above two hectares, show the number and QUESTION it. Never price it. An
    // organisation can tell instantly that its yard is not twenty football
    // pitches; arithmetic cannot.
    const ABSURD_M2 = 20_000;
    if (drawn > ABSURD_M2) {
      say(
        `Marquei **${drawn.toLocaleString('pt-BR')} m²** — isso é bem grande para uma intervenção, uns ${(drawn / 10000).toFixed(1)} hectares. Pode ter sido o mapa estar afastado na hora de desenhar.\n\nAntes de calcular preço em cima disso, confere: é esse o tamanho mesmo?`,
        `I have **${drawn.toLocaleString('en-US')} m²** — that is very large for an intervention, about ${(drawn / 10000).toFixed(1)} hectares. The map may have been zoomed out while you were drawing.\n\nBefore I price anything off that, can you confirm: is that really the size?`,
      );
      ask('Confere?', 'Is that right?', [
        { pt: E3C.redesenhar.pt, en: E3C.redesenhar.en, dPt: 'Abre o mapa de novo', dEn: 'Opens the map again' },
        { pt: E3C.areaConfere.pt, en: E3C.areaConfere.en, dPt: 'É esse tamanho mesmo', dEn: 'That is the size' },
      ]);
      return finish('area-implausible');
    }

    const open = openTest();
    const line = open ? budgetLineFor(open, drawn, testOf(liveTests(), open)?.units || undefined, liveBuild()) : null;
    say(
      `**${drawn} m²** ✓${line ? `\n\n${line.notePt}` : ''}`,
      `**${drawn} m²** ✓${line ? `\n\n${line.noteEn}` : ''}`,
    );
    return await afterSize();
  }

  // "pronto" typed or spoken at the open door closes it, like the chip.
  if (type('_material_pending') === 'yes' && /^\s*(pronto|pode seguir|terminei|[ée] s[óo] isso|s[óo] isso|segue|done|that'?s all)\b/i.test(raw)) {
    return await afterMaterial();
  }

  // ══ Chip taps ════════════════════════════════════════════════════════════
  // Anything else that is not a chip is free conversation — the model's job.
  if (turnKind !== 'chip') return false;

  const msg = deps.normChip(raw);
  const is = (c: { pt: string; en: string }) => msg === deps.normChip(c.pt) || msg === deps.normChip(c.en);

  if (is(E3C.confirmar) && !ensureTests().length && !openTest()) {
    return type('_material_done') ? await toShelf() : await askMaterial();
  }
  // The door's answers. "Mandar agora" has already opened the picker (the chip
  // answers AND opens it); the upload turns land in the handler above the chip
  // gate, and "Pronto" is what closes the door.
  if (is(E3C.mandarAgora) && type('_material_pending') === 'yes') {
    say('Pode anexar aqui embaixo — foto, PDF, o que tiver. Quando terminar, toca em **Pronto**.', 'Attach below — photos, PDFs, whatever you have. When you are done, tap **Done**.');
    ask('Quando terminar de anexar:', 'When you finish attaching:', [
      { pt: E3C.prontoSeguir.pt, en: E3C.prontoSeguir.en },
    ]);
    return finish('material-upload-open');
  }
  if ((is(E3C.jaMandamos) || is(E3C.seguirSemMaterial) || is(E3C.prontoSeguir)) && type('_material_pending') === 'yes') {
    return await afterMaterial();
  }
  // ⚠️ THE DOOR NEVER LOSES THE TURN. While it is open, a chip it does not
  // recognise must not reach the model: the model's turn extracts, scores and
  // — as staging showed — can end without asking anything, with the door still
  // open behind it and no chip on screen. Ask the door's own question again.
  // A real question typed at the door (it posts as a chip turn too) still goes
  // to the model — the re-ask after a silent turn (cboAgent → reaskE3IfSilent)
  // is what makes that safe.
  if (type('_material_pending') === 'yes' && raw.length <= 40 && !raw.includes('?')) {
    ask('Tem mais algum pra mandar?', 'Anything else to send?', [
      { pt: E3C.prontoSeguir.pt, en: E3C.prontoSeguir.en, dPt: 'Começar a testar as soluções', dEn: 'Start testing the solutions' },
      { pt: E3C.mandarMais.pt, en: E3C.mandarMais.en, dPt: 'Abre pra escolher mais arquivos', dEn: 'Opens the file chooser again', action: 'upload' },
    ]);
    return finish('material-reask');
  }

  // Their answer to it. Reordered rather than replaced: the other worries are
  // still true about the place and still belong in the record — what changes is
  // which one leads, and the ranking reads the first value.
  if (site('_worry_focus_pending') === 'yes' && raw) {
    const n = deps.normChip(raw);
    const hit = WORRY_SUBTYPES.find(
      w => n === deps.normChip(`${w.pt} — ${w.dPt}`) || n === deps.normChip(`${w.en} — ${w.dEn}`)
        || n === deps.normChip(w.pt) || n === deps.normChip(w.en) || n === deps.normChip(w.dPt),
    );
    if (hit) {
      const rest = namedWorries().filter(v => v !== hit.id);
      deps.writeFields(SITE, {
        site_worry: [hit.id, ...rest].join(', '),
        _worry_focus_pending: '',
        _worry_focus_done: 'yes',
      });
      say(
        `Anotado: **${hit.dPt.toLowerCase()}** é o que esse projeto enfrenta primeiro. O resto continua registrado sobre o lugar.`,
        `Noted: **${hit.dEn.toLowerCase()}** is what this project takes on first. The rest stays on the record about the place.`,
      );
      // Through toShelf, not straight to the shelf: "o que pesa mais?" comes next,
      // and an organisation with two worries skipped it (end-to-end run, 2026-09-21).
      return await toShelf();
    }
  }
  if (is(E3C.mudou)) return false; // free conversation — the model repairs it

  if (is(E3C.verTodas)) {
    // ⚠️ Minus what they already took, on the CARDS as well as on the chips.
    // The chip list was filtered when the second-solution dead end was fixed and
    // this card list was not — so the solution they had just chosen was still
    // shown, with no chip under it. A simulation caught it; a person would have
    // tapped the card and wondered why nothing happened.
    // Tested ones too, and the one whose test is open — a name on this list
    // must be a name the flow will accept.
    const taken = Array.from(new Set([...liveSolutions(), ...testedIds(ensureTests()), ...(openTest() ? [openTest()] : [])]));
    pushEvent({
      type: 'show_solution_options',
      items: topShortlist({ site: w3Input().site }, isPt ? 'pt' : 'en', 27)
        .filter(e => !taken.includes(e.solution.id))
        .map(e => ({
        solutionId: e.solution.id,
        reason: isPt ? e.reasonPt : e.reasonEn,
        ...(e.caveatPt ? { caveat: isPt ? e.caveatPt : e.caveatEn } : {}),
      })),
      full: true,
    } as any);
    ask('Qual delas?', 'Which one?', topShortlist({ site: w3Input().site }, isPt ? 'pt' : 'en', 12)
      .filter(e => !taken.includes(e.solution.id))
      .slice(0, 8)
      .map(e => ({ pt: e.solution.pt.label, en: e.solution.en.label })));
    return finish('all-solutions');
  }

  // "Detalhar pra qual?" — a tested label, taken into the project.
  if (type('_detail_which_pending') === 'yes') {
    const tests = ensureTests();
    const pick = tests.find(t => {
      const sol = getSolution(t.solutionId);
      return sol && (deps.normChip(sol.pt.label) === msg || deps.normChip(sol.en.label) === msg);
    });
    if (pick) {
      deps.writeFields(TYPE, { _detail_which_pending: '' });
      writeTests(upsertTest(tests, { solutionId: pick.solutionId, reaction: 'faz-sentido' }));
      return askConstruction();
    }
  }

  // A solution name, from either list. Matched against the whole catalogue so
  // the "ver todas" sheet can be answered by typing a name we never chipped.
  // Accepted whenever no test is open — the loop comes back to the shelf.
  // ⚠️ …or when the open test has NO REACTION yet and they picked another one:
  // they changed their mind before answering. Refusing it ("a test is open")
  // dead-ended a room that reopened the shelf mid-test — the list on screen, and
  // no name on it accepted. The unanswered test is dropped, not kept as a
  // column nobody reacted to.
  const named = topShortlist({ site: w3Input().site }, isPt ? 'pt' : 'en', 27)
    .find(e => deps.normChip(e.solution.pt.label) === msg || deps.normChip(e.solution.en.label) === msg);
  const abandoning = !!openTest() && !!named && named.solution.id !== openTest() && !testOf(ensureTests(), openTest())?.reaction;
  if (abandoning) {
    writeTests(ensureTests().filter(t => t.solutionId !== openTest()));
    deps.writeFields(TYPE, { _test_open: '', _units_pending: '' });
    deps.writeFields(SITE, { _area_pending: '' });
  }
  if (!openTest()) {
    const tested = testedIds(ensureTests());
    const hit = named;
    if (hit && !tested.includes(hit.solution.id)) return await startTest(hit.solution.id);
    // ⚠️ Filtering the list is not enough: the answer does not only arrive by
    // tapping a chip. A typed name, a dictated one, or a stale card still on
    // screen reaches here with the label intact, and returning false hands the
    // turn to the model. Say what is true and put the choice back in front of
    // them instead.
    if (hit) {
      const label = isPt ? hit.solution.pt.label : hit.solution.en.label;
      say(
        `**${label}** já foi testada — está na comparação.`,
        `**${label}** has already been tested — it is in the comparison.`,
      );
      return await askSolution();
    }
  }

  // The open test's own name (its card is still on screen and was tapped
  // again), or another name while a reacted test waits on its detail: the
  // step that test is waiting on comes back, never the model.
  if (openTest() && named) return await resumeE3();

  // ══ The reaction to a test card ══════════════════════════════════════════
  // Theirs, in their words on the chip and in the written register on the
  // page. "Faz sentido" is what makes a tested solution a chosen one; the other
  // two keep it in the comparison, marked, so nothing tested disappears.
  for (const value of Object.keys(REACTION) as TestReaction[]) {
    const c = REACTION[value];
    if (!(msg === deps.normChip(c.chipPt) || msg === deps.normChip(c.chipEn))) continue;
    const id = openTest();
    if (!id) break; // a stale card — fall through to the old handlers below
    let tests = upsertTest(ensureTests(), { solutionId: id, reaction: value });
    writeTests(tests);
    deps.writeFields(TYPE, { _test_open: '' });
    if (value === 'faz-sentido') {
      const t = testOf(tests, id);
      const card = buildSolutionTest(id, w3Input(), t, isPt ? 'pt' : 'en');
      // The single-value document fields, filled by the FIRST liked test only.
      deps.writeFields(TYPE, {
        ...(t?.units && !liveUnits() ? { intervention_units: String(t.units) } : {}),
      });
      // ⚠️ ONLY A FIGURE COMPUTED FOR THIS PLACE, and only one they were shown
      // as a number. A rate ("0,1–0,2 m³ por metro linear de vala") is a
      // property of the technique: nothing in the flow collects a swale's
      // length, so it was never multiplied by anything, and the card's own nota
      // says so. Stored as `expected_impact` it became the project's impact
      // figure, and the chip "Faz sentido pra gente" — which is about the
      // SOLUTION — became a reaction to it, scoring climate impact 3/3
      // "número de impacto calculado e conferido com a organização" on a number
      // that was neither (staging, 22 Sept).
      const siteFigure = card?.effect.siteSpecific ? card.effect.headline : null;
      deps.writeFields(IMPACT, {
        ...(siteFigure ? { expected_impact_reaction: 'faz-sentido' } : {}),
        ...(siteFigure && !impact('expected_impact') ? { expected_impact: siteFigure } : {}),
      });
      say('Anotado ✓ — entra no projeto.', 'Noted ✓ — it goes into the project.');
    } else if (value === 'nao-e-pra-gente') {
      say('Anotado — fica na comparação como descartada. Nada some.', 'Noted — it stays in the comparison as set aside. Nothing disappears.');
    } else {
      say('Anotado — fica em aberto na comparação.', 'Noted — it stays open in the comparison.');
    }
    // The ficha's decisive question deepens a solution they might take; asking
    // it about one they just set aside is a question for the sake of a question.
    if (value === 'nao-e-pra-gente') return askNext();
    return askDetail(id) ?? askNext();
  }

  if (is(E3C.testarOutra) || is(E3C.testarMaisUma)) return await askSolution();
  if (is(E3C.verComparacao)) {
    const untested = spokenByFiles();
    if (untested.length && type('_files_nudged') !== 'yes' && type('_comparison_shown') !== 'yes') {
      deps.writeFields(TYPE, { _files_nudged: 'yes' });
      const names = (l: 'pt' | 'en') => untested.slice(0, 3).map(f => `**${l === 'pt' ? getSolution(f.id)!.pt.label : getSolution(f.id)!.en.label}** (${stanceWord(f.stance)[l]})`).join(', ');
      say(
        `Antes de comparar: o que vocês mandaram fala de ${names('pt')}, e ${untested.length === 1 ? 'ela ainda não foi testada' : 'elas ainda não foram testadas'}. Se entrar na comparação, o que o arquivo diz aparece ao lado das outras.`,
        `Before comparing: what you sent speaks about ${names('en')}, and ${untested.length === 1 ? 'it has not been tested' : 'they have not been tested'} yet. If it goes into the comparison, what the file says shows beside the others.`,
      );
      ask('Querem testar antes de comparar?', 'Do you want to test it before comparing?', [
        ...untested.slice(0, 3).map(f => ({ pt: getSolution(f.id)!.pt.label, en: getSolution(f.id)!.en.label, dPt: `O arquivo fala ${stanceWord(f.stance).pt}`, dEn: `The file speaks ${stanceWord(f.stance).en}` })),
        { pt: E3C.verComparacao.pt, en: E3C.verComparacao.en, dPt: 'Comparar só as que já testamos', dEn: 'Compare only what we have tested' },
      ]);
      return finish('files-nudge');
    }
    // ⚠️ The questions written for THIS organisation — from its sketch, its
    // photos, its own words — are the best thing this encontro asks, and a
    // staging run never saw them: they were generated at the end of the tail,
    // were not ready in time, and were skipped without a word. They are written
    // while the organisation tests (started at the door) and asked here, once,
    // before the comparison they inform.
    if (!tailEnabled() && type('_comparison_shown') !== 'yes') {
      if (deps.digBusy?.()) {
        say('Um instante — estou terminando de escrever duas perguntas sobre o lugar de vocês.', 'One moment — I am finishing two questions about your place.');
        await deps.awaitDig?.();
      }
      if (liveDig().filter(x => x.round === 1 && x.answer !== undefined).length === 0) {
        const dug = askDig(1);
        if (dug) {
          return dug;
        }
      }
    }
    return await showComparison();
  }
  if (is(E3C.fecharE3)) {
    // ⚠️ Closed stays closed. The chat model offers this chip on a record that
    // is already closed (Conceito Arte, 11 Nov 2026); the tap re-renders the
    // end — the same thing a return to a closed encontro does — and never
    // re-opens the shelf or the closing box.
    if (type('_e3_closed')) return ranTail() ? await closeE3() : closeAtComparison();
    if (!ensureTests().length) return await askSolution();
    return type('_closing_asked') === 'yes' || deps.quickTests ? closeAtComparison() : askClosing();
  }
  // Chips from before the comparison became the end (a parked session, an old
  // bubble): "detalhar" no longer exists, and "deixar pra depois" was the close.
  if (is(E3C.detalharAgora) && !tailEnabled()) return await showComparison();
  if (is(E3C.deixarPraDepois) && !tailEnabled()) return closeAtComparison();
  if (is(E3C.detalharAgora)) {
    deps.writeFields(TYPE, { _detail_parked: '' });
    return likedIds(ensureTests()).length ? askConstruction() : askWhichToDetail();
  }
  if (is(E3C.deixarPraDepois)) return parkAtComparison();

  // The impact reaction. Stored as their words, and "parece pouco" gets the
  // scale honesty note attached — NBS absorb ~0.03% of a 2024-scale event but
  // ~11.5% of a microbasin flood, and an organisation that lived through the
  // first deserves to hear the difference rather than be reassured.
  for (const [c, id] of [
    [E3C.fazSentido, 'faz-sentido'],
    [E3C.pareceMuito, 'parece-muito'],
    [E3C.parecePouco, 'parece-pouco'],
  ] as Array<[{ pt: string; en: string }, string]>) {
    if (!is(c)) continue;
    deps.writeFields(IMPACT, { expected_impact_reaction: id });
    if (id === 'parece-pouco') {
      say(
        `Anotado — e vocês têm razão em desconfiar.\n\n${NBS_SCALE_HONESTY.framing.pt}`,
        `Noted — and you are right to be sceptical.\n\n${NBS_SCALE_HONESTY.framing.en}`,
      );
    } else if (id === 'parece-muito') {
      say(
        'Anotado. Fica registrado como número a conferir com um técnico antes de virar promessa.',
        'Noted. Recorded as a figure to check with a technician before it becomes a promise.',
      );
    }
    return askTimeframe();
  }

  // Their own sentence, confirmed. Stored with provenance so the roadmap and
  // the coordinator can always tell what they wrote here from what they
  // approved from a file they wrote earlier.
  // ⚠️ The three draft chips mean something only while a written answer is
  // waiting. Tapped from an old bubble, "pode escrever aí embaixo" promised a
  // beat that did not exist, and the sentence that followed went to the model.
  if ([E3C.serve, E3C.escreverZero, E3C.completar].some(c => is(c))
    && type('_why_pending') !== 'yes' && impact('_baseline_pending') !== 'yes') return await resumeE3();

  if (is(E3C.serve)) {
    const pendingField = type('_why_pending') === 'yes'
      ? 'justification_why_here'
      : impact('_baseline_pending') === 'yes' ? 'baseline_condition' : null;
    // The stored quote covers BOTH sources: a model draft from a file, and the
    // Encontro 2 answer offered deterministically. Reading only `advice.drafts`
    // here would confirm nothing when the draft came from their own record.
    const storedQuote = read(IMPACT)('_draft_quote');
    const storedSource = read(IMPACT)('_draft_source');
    const draft = pendingField
      ? (advice?.drafts.find(d => d.field === pendingField)
        ?? (storedQuote ? { field: pendingField, quote: storedQuote, sourceFilename: storedSource || 'Encontro 2', whyPt: '' } : null))
      : null;
    if (pendingField && draft) {
      if (pendingField === 'justification_why_here') {
        deps.writeFields(TYPE, {
          justification_why_here: draft.quote,
          justification_source: `confirmed-draft:${draft.sourceFilename}`,
          _why_pending: '',
        });
        say('Fechado — com as palavras de vocês mesmo.', 'Settled — in your own words.');
        return askBaseline();
      }
      deps.writeFields(IMPACT, {
        baseline_condition: draft.quote,
        baseline_source: `confirmed-draft:${draft.sourceFilename}`,
        _baseline_pending: '',
      });
      say('Guardado como linha de base.', 'Stored as the baseline.');
      return afterBaseline();
    }
  }
  if (is(E3C.escreverZero)) {
    deps.writeFields(IMPACT, { _draft_append: '' });
    say('Claro — pode escrever ou gravar aí embaixo.', 'Of course — write or record below.');
    return finish('write-fresh');
  }

  // ⚠️ Not a replacement. The organisation's Encontro 2 paragraph stays where
  // it is and what they write now is joined to it — asking "o que falta dizer?"
  // is a smaller question than "edit this", which is the difference between an
  // added sentence and an abandoned beat. Seeding the box with the old text was
  // the first design and JVP revised it: on a phone that means scrolling
  // through a paragraph to reach its end, and one careless clear wipes words
  // they will not retype. (backlog #37)
  if (is(E3C.completar)) {
    deps.writeFields(IMPACT, { _draft_append: 'yes' });
    say(
      'Pode escrever só o que falta — eu junto com o que vocês já tinham escrito.',
      'Just write what is missing — I will join it to what you had already written.',
    );
    return finish('draft-append');
  }

  // Stale cards from before the loop. "Só essa" on a session already in the
  // tail closes as it always did; on one that never reached the tail it goes to
  // the comparison, which is where "só essa" now leads.
  if (is(E3C.outraSolucao)) return await askSolution();
  if (is(E3C.soEssa)) return tailEnabled() ? await closeE3() : await showComparison();
  if (is(E3C.marcarAgora)) return openSiteMap('open-site-map-from-e3');
  if (is(E3C.seguirSemLugar)) return type('_material_done') ? await toShelf() : await askMaterial();

  if (is(E3C.desenhar) || is(E3C.redesenhar)) {
    if (!hasSitePin) {
      say(
        'Pra desenhar eu preciso do lugar marcado primeiro — a gente resolve isso e volta pra cá.',
        'To draw it I need the place marked first — we will sort that and come back here.',
      );
      // ⚠️ Said something and then returned false: the model answered ON TOP of
      // the flow's own line. The next step is the place map, so open it.
      return openSiteMap('open-site-map-from-redraw');
    }
    return openFootprintMap();
  }
  if (is(E3C.areaConfere)) return await afterSize();
  if (is(E3C.naoSeiTamanho)) {
    // Unknown is unknown for THIS test — never the place's footprint by default.
    if (openTest()) deps.writeFields(TYPE, { _test_size: '0' });
    // ⚠️ Once more, by another road. "Ainda não sei o tamanho" is an honest
    // answer to "how many square metres" — and the area is the single number
    // that decides whether this session produces a total at all. A person would
    // not accept it and move on; they would ask the question differently. Asked
    // exactly once, and never again. See shared/w3-gap-questions.ts.
    const retry = GAP_RETRIES.area;
    if (!site(retry.askedFlag)) {
      deps.writeFields(SITE, { [retry.askedFlag]: 'yes' });
      ask(retry.askPt, retry.askEn, retry.options, 'site_area_rough');
      return finish('area-retry');
    }
    // It was already asked. Now it is a named gap with the rate attached,
    // which is the actionable form of "we don't know".
    deps.writeFields(SITE, { _area_deferred: 'yes' });
    say(
      'Sem problema — fica registrado que falta medir, e a ficha já tem o preço por m² pra quando vocês souberem.',
      "No problem — it is recorded that the measurement is still missing, and the ficha already has the per-m² price for when you know.",
    );
    return await afterSize();
  }

  // Their comparison, turned into a band. ⚠️ Recorded with its provenance: an
  // area obtained this way is rougher than one they traced, and it is about to
  // be multiplied by a price per square metre.
  // ⚠️ …or whenever the rough-size question is the one ON SCREEN. It can be
  // asked over an area that already exists (a size said and not understood at
  // "Ainda é esse o tamanho?"), and its chips then had no handler at all.
  if (site(GAP_RETRIES.area.askedFlag) === 'yes' && (!liveArea() || pendingField() === 'site_area_rough')) {
    // The way out, taken. It is a pendency, exactly as before the retry existed.
    const declined =
      deps.normChip(raw) === deps.normChip(CANNOT_GUESS.pt) ||
      deps.normChip(raw) === deps.normChip(CANNOT_GUESS.en) ||
      isSkip(raw);
    if (declined) {
      deps.writeFields(SITE, { _area_deferred: 'yes' });
      say(
        'Tudo bem — fica registrado que falta medir, e a ficha já tem o preço por m² pra quando vocês souberem.',
        'That is fine — it is recorded that the measurement is still missing, and the ficha already has the per-m² price for when you know.',
      );
      return await afterSize();
    }
    const band = areaBandFor(raw, deps.normChip);
    if (band) {
      if (openTest()) deps.writeFields(TYPE, { _test_size: String(band) });
      if (!(openTest() && Number(site('site_area_m2')) > 0)) {
        deps.writeFields(SITE, {
          site_area_m2: String(band),
          site_area_source: isPt ? ROUGH_AREA_SOURCE.pt : ROUGH_AREA_SOURCE.en,
        });
      }
      const open = openTest();
      const line = open ? budgetLineFor(open, band, testOf(liveTests(), open)?.units || undefined, liveBuild()) : null;
      say(
        `Anotei **cerca de ${band} m²** — por comparação, não por medida. Dá pra refazer a conta quando alguém medir.${line ? `\n\n${line.notePt}` : ''}`,
        `Noted: **about ${band} m²** — by comparison, not by measurement. The arithmetic can be redone when someone measures.${line ? `\n\n${line.noteEn}` : ''}`,
      );
      return await afterSize();
    }
  }

  // Enum answers, resolved back to their catalog ids.
  for (const [sectionId, field, next] of [
    // ⚠️ The detail beat at the tail head is the CONCRETE INSTANCE (and any
    // decisive question a liked solution still owes) — each test already asked
    // its own. Returns null when there is nothing worth asking.
    [TYPE, 'construction_model', () => askDetail() ?? askJustification()],
    [IMPACT, 'project_timeframe', askMonitoring],
    [IMPACT, 'monitoring_capacity', askMaintains],
    [OPS, 'who_maintains', askFrequency],
    [OPS, 'maintenance_frequency', askSustainability],
    // ⚠️ "Ainda não sabemos" gets one more road before the flow moves on — and
    // only once. Every other answer carries straight through to the dig and
    // the close; the loop replaced the second-solution offer that used to sit
    // here.
    [OPS, 'sustainability_model', () => {
      if (ops('sustainability_model') === 'indefinido' && !ops(GAP_RETRIES['recurring-money'].askedFlag)) {
        return askWhoPaysToday();
      }
      return askExtras();
    }],
  ] as Array<[string, string, () => true | Promise<true>]>) {
    // Already answered — unless THIS is the question on screen again
    // ("Detalhar agora" a second time re-asks who builds it): then the answer
    // replaces the old one instead of being dropped.
    if (read(sectionId)(field) && pendingField() !== field) continue;
    const id = enumIdFromChip(sectionId, field, raw);
    if (!id) continue;
    deps.writeFields(sectionId, { [field]: id });
    return await next();
  }

  // What they pay for today. ⚠️ Stored as its own field, never written into
  // sustainability_model: "a prefeitura paga a roçada" is a fact about the
  // present, not a declared funding model for the project, and conflating the
  // two would put a funding source in a concept note that nobody committed to.
  if (ops(GAP_RETRIES['recurring-money'].askedFlag) === 'yes' && !ops('who_pays_today') && raw) {
    const opt = GAP_RETRIES['recurring-money'].options.find(
      o => deps.normChip(o.pt) === deps.normChip(raw) || deps.normChip(o.en) === deps.normChip(raw),
    );
    // ⚠️ Declining is not an answer. "Não sei dizer" recorded as who_pays_today
    // would put a non-fact in the record and, worse, read on the page as though
    // somebody had told us something.
    if (opt && !/n[ãa]o sei dizer|could not say/i.test(opt.pt + opt.en)) {
      deps.writeFields(OPS, { who_pays_today: isPt ? opt.pt : opt.en });
      say(
        `Anotado: hoje quem banca é **${(isPt ? opt.pt : opt.en).toLowerCase()}**. Isso não fecha o dinheiro do projeto, mas é por onde a conversa com a prefeitura começa.`,
        `Noted: today it is **${(isPt ? opt.pt : opt.en).toLowerCase()}** who covers it. That does not settle the project's money, but it is where the conversation with the city starts.`,
      );
      return await askExtras();
    }
    if (opt) {
      // Declined. The gap stands, named, exactly as it did before the retry.
      deps.writeFields(OPS, { who_pays_today: '' });
      return await askExtras();
    }
  }

  if (is(E3C.verDossie)) return await closeE3();

  return false;
}
