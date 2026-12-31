import { isPhotoCaption } from '@shared/photo-caption';
import { testCopyName } from '@shared/test-copy';
import { createHash } from 'node:crypto';
import { cityMapFor, siteGroupsFor, sitePoint } from '../services/siteContext';
import { cityContextFor } from '../services/cityClimateContext';
import { censusForSite, tractStatsAround, tractStatsAroundMany } from '../services/censusContext';
import { jointPrenoteFor, jointClosed } from '../services/projectProposal';
import { censusByPlace, censusLines } from '@shared/census';
import { healSite, healStateSite } from '../services/siteHealing';
import { siteOfRecord } from '@shared/site-of-record';
import { suggestionsFor } from '../services/e4Suggestions';
import { readHealth } from '@shared/session-health';
import type { Express, Request, Response, RequestHandler } from 'express';
import { eq, and, inArray, desc, sql } from 'drizzle-orm';
import { nanoid } from 'nanoid';
import path from 'path';
import { db } from '../db';
import {
  listDocumentsForScope,
  getDocumentForScope,
  countDocumentsForMembers,
  docPreviewForMembers,
  toDocumentMeta,
} from '../services/documentPersistence';
import {
  cohorts,
  cohortMembers,
  DEFAULT_WORKSHOPS,
  effectiveUnlockedPhases,
  openPhasesFrom,
  SUPPORT_REQUEST_TYPES,
  type CohortSettings,
  type SupportRequest,
  type SupportRequestType,
  type WorkshopConfig,
  type MemberSite,
  cohortProjects,
} from '@shared/cohort-schema';
import { createEmptyCboState } from '@shared/cbo-schema';
import { findProjectByToken, findProjectById, projectBrief, projectNote, projectCohort } from '../services/projectContext';
import { renderProjectBriefHtml } from '../services/projectBriefPrint';
import { renderProjectNoteHtml } from '../services/projectNotePrint';
import { buildSnapshot, parseSnapshot, trimToEndOfE2, stripContacts, describeSnapshot, type StateSnapshot, type AsOf } from '@shared/state-snapshot';
import { buildBundle, parseBundle, describeBundle, type BundleMember } from '@shared/cohort-bundle';
import { testsOf } from '@shared/recorded-solutions';
import { simulationEnabled, simEligibility, simulatedEncontros, simulationRuns, enqueueSimulation } from '../services/e3Simulator';
import { createDocument, deleteDocument, getOrgIdForCboState } from '../services/documentPersistence';
import { buildOrgProfile } from '@shared/org-profile';
import { renderOrgProfilesHtml } from '../services/orgProfilePrint';
import { addCboMessage, flushNow, rereadFiles, advanceCboPhase, refreshPrenoteSummary, isPrenoteAuthoring } from '../services/cboAgent';
import { upload, uploadErrorHandler, storeDocument, UPLOAD_RUNS_DIR } from './uploadRoutes';
import { saveAndParseUpload } from '../services/fileParser';
import { createOrganization, linkCboStateToOrg, setMaturityTierForCboState } from '../services/orgPersistence';
import { cboStates, cboMessages } from '@shared/cbo-db-schema';
import { cboSectionsFilledCount, shownMaturity, encontroClosed, encontroSkipped, type CboState } from '@shared/cbo-schema';
import {
  buildDossier,
  portfolioState,
  studyRequirement,
  type CapacityGrade,
  type VerdictState,
} from '@shared/w3-dossier';
import { getSolutionFicha } from '@shared/nbs-solution-fichas';
import { synergyFactsFrom, synergyExtrasFrom, interestOf, type SynergyFacts } from '@shared/w3-synergies';
import { proposeSolutionsTable, applyReview, crossAnalysis, doubtsIn, coordinationNoteFor, type SolutionsTable, type PlatformSide, type Hazard3, type CoordinationNote } from '@shared/network-solutions';
import { networkScope, gridsOf } from '../services/networkFiles';
import { canLook, fakeSteps, liveSteps, look } from '../services/opportunityFinder';
import { orgSheet } from '../services/orgSheets';
import { daysLeft, opportunitiesView } from '@shared/opportunities';
import { guessOrganisations, asCallFile, readCallFiles, wordsFor, newUsage } from '../services/callFileReader';
import { platformNotes, platformSaid, platformTenure } from '../services/platformNotes';
import { lineUp, lineUpKnown, reviewScreen, contradictionsOf, outcomeOf, aliasesFrom, aliasKey, applyFix, carryAnswers, factsOf, isStale, lostFix, partKey, repliesFor, replyKey, type AddedPart, type AddedProject, type Aliases, type Fix, type PlatformProposal, type Words } from '@shared/call-projects';
import { callContextFrom, callLine, callEvidence, changedSince, noteLines, notesFor, PENDING_PT, pendingText, type CallContext, type CallCross, type CallNote } from '@shared/call-context';
import { cohortCallFiles, type CallAnswer } from '@shared/cohort-schema';
import { synergyRequestFrom, settleRequest, SYNERGY_FOCUS, ALL_FOCUS } from '@shared/synergy-focus';
import { buildCrossWorkbook } from '../services/synergyCrossXlsx';
import { callOverview, type CallOverview, type OverviewInput } from '@shared/call-overview';
import { buildProjectsZip } from '../services/projectsPackage';
import { buildOverviewWorkbook, renderOverviewHtml } from '../services/callOverviewFiles';
import { hazardAtPin } from '../services/sgbPointHazard';
import { orgFacts, planName, bairroOf } from '../services/projectFacts';
import { draftHtml, groupSheetHtml } from '../services/projectPagesPrint';
import { recordText, readingContext, readingKey, readingSources, readOrg } from '../services/orgReader';
import type { StoredReading } from '@shared/org-reading';
import { NOTABLE, suggestedName, type NotedAnswer, type OrgConsent, type QuestionId, type OrgFacts, type ProjectGroup } from '@shared/project-view';
import { orgHealth, VERDICT_ORDER } from '@shared/cohort-doctor';
import { buildSynergyReport, type SynergyInputs } from '../services/synergyReport';
import { synergyReports } from '@shared/cohort-schema';
import { renderSynergyHtml } from '../services/synergyPrint';
import { renderRoadmapHtml } from '../services/roadmapPrint';
import { renderConceptNoteHtml } from '../services/conceptNotePrint';
import { renderComparisonHtml, renderScenarioHtml } from '../services/comparisonPrint';
import { buildComparison } from '@shared/w3-comparison';
import { parseTests, seedTestsFromChosen } from '@shared/w3-tests';
import { parseVisit, visitFromInput, visitSummary, type VisitChoice } from '@shared/e4-visit';
import { addTheirWords, buildPrenote, prenoteInputFromSections, prenoteSolution, editBasis, PRENOTE_SECTIONS, type PrenoteSectionId } from '@shared/e4-prenote';
import { BUILD, MAINTAIN, COORD_KEYS, COORD_ANSWERS_FIELD, parseCoordAnswers, answeredByCoordination, type CoordKey } from '@shared/e4-options';
import { getSolution, NBS_SOLUTIONS, NBS_FAMILIAS, orderSolutionsByMechanism } from '@shared/nbs-catalog';
import { SOLUTION_COSTS } from '@shared/w3-sizing';
import { WORRY_SUBTYPES } from '@shared/site-knowledge';
import { PENDING_FIELD } from '@shared/pending-question';
import { NOTHING_SHARED, portfolioOrg, suggestGroups, projectCard, jointPortfolioUnit, DEFAULT_PREFS, type PortfolioPrefs, type PortfolioOrg } from '@shared/preportfolio';
import { prenoteInputFor } from '../services/prenoteContext';
import { renderPrenoteHtml } from '../services/prenotePrint';
import { renderPreportfolioHtml } from '../services/preportfolioPrint';
import { evidenceFrom, jointEvidence, withConsent, withRecords, cleanRecords, maySeeAssessment, destinationOf } from '@shared/portfolio-assessment';
import { buildProjectNarrative, narrativeFacts, narrativeKey } from '../services/projectNarrative';
import { readPlanLinks, prenoteFacts, planLinksKey } from '../services/planLinks';
import { loadPlanCorpus, corpusVersion } from '../services/planCorpus';
import { parsePlanLinks } from '@shared/plan-links';
import { writeSectionFields } from '../services/cboAgent';
import { forwardGeocode } from '../services/geocodeService';
import { buildRoadmap } from '@shared/w3-roadmap';
import { buildConceptNote, applyStoredAuthoring } from '@shared/concept-note';
import { getCboMessages, getCboState, setCboState, loadCboFromDb, debouncedPersist, cohortLinesFor, cohortLinesForMany } from '../services/cboAgent';
import JSZip from 'jszip';
import { getObject, putObject } from '../services/blobStorage';
import { buildPublicationZip, buildMapsZip, orgTables, publicationPins, staleMapReasons, type PublicationOrg, type MapsManifest } from '../services/publicationPackage';
import { buildPublicationWorkbook } from '../services/publicationXlsx';
import express from 'express';
import { buildContextMarkdown, buildTranscriptMarkdown, type BundleDoc } from '../services/contextBundle';
import { deleteCboState, loadCboMessages } from '../services/cboPersistence';
import { readableFilename } from '@shared/readable-filename';
import {
  requireCoordinator,
  createCoordinator,
  getCoordinatorByEmail,
  publicCoordinator,
  getCoordinatorBySession,
  COORD_COOKIE,
  type CoordinatorRequest,
} from '../services/coordinatorAuth';
import { attachDataTerm, dataTermStatusByMember, dataTermStatusForOrgPage, recordAcceptance, acceptancesCsv } from '../services/dataTerm';
import { coordinators } from '@shared/coordinator-schema';
import { organizations } from '@shared/org-schema';

// Slug-as-secret: 24 chars of url-safe nanoid. Used as a fallback when the
// human-readable slug derivation collides too many times.
const slug = () => nanoid(24);

// Singleton coordinator slug — for the Vila Flores pilot there's exactly one
// cohort, so the orchestrator doesn't need to remember any auth/recovery key.
// /api/cohort/default returns (and creates on first request) this cohort.
const DEFAULT_COORDINATOR_SLUG = 'default';
const DEFAULT_COHORT_NAME = 'Vila Flores';

// Human-readable slug. "Horta Comunitária Cascata" → "horta-comunitaria-cascata".
// Falls back to a short random suffix only on collisions.
function slugify(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '') // strip combining diacritical marks
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '')
    .slice(0, 60) // keep URLs sensible
    || 'cbo';
}

async function uniqueMemberSlug(base: string): Promise<string> {
  let candidate = base;
  let n = 2;
  // Cap attempts so a pathological collision storm doesn't loop forever.
  while (n < 100) {
    const [existing] = await db.select().from(cohortMembers).where(eq(cohortMembers.memberSlug, candidate)).limit(1);
    if (!existing) return candidate;
    candidate = `${base}-${n}`;
    n += 1;
  }
  return `${base}-${nanoid(6).toLowerCase()}`;
}

async function getOrCreateDefaultCohort() {
  const existing = await findCohortByCoordinatorSlug(DEFAULT_COORDINATOR_SLUG);
  if (existing) return existing;
  // Race-safe create: concurrent first-callers (cold start, or parallel
  // requests) would otherwise both INSERT and one would hit the unique
  // coordinator_slug constraint → 500. onConflictDoNothing + read-back makes it
  // idempotent.
  const inserted = await db.insert(cohorts).values({
    coordinatorSlug: DEFAULT_COORDINATOR_SLUG,
    name: DEFAULT_COHORT_NAME,
    settings: { workshops: DEFAULT_WORKSHOPS },
  }).onConflictDoNothing().returning();
  if (inserted.length) return inserted[0];
  return (await findCohortByCoordinatorSlug(DEFAULT_COORDINATOR_SLUG))!;
}

// Wrap async handlers so a thrown DB error becomes a 500 response instead of
// an unhandled promise rejection that crashes the Node process. (Node 20
// terminates on unhandled rejections by default; without this, a missing
// table or a transient DB hiccup takes the whole server down.)
const wrap = (fn: (req: Request, res: Response) => Promise<unknown>): RequestHandler => async (req, res, next) => {
  try {
    await fn(req, res);
  } catch (err: any) {
    console.error('[cohort] handler error', err);
    if (res.headersSent) return next(err);
    res.status(500).json({ error: err?.message || 'internal error', code: err?.code });
  }
};

async function findCohortByCoordinatorSlug(coordinatorSlug: string) {
  const [c] = await db.select().from(cohorts).where(eq(cohorts.coordinatorSlug, coordinatorSlug)).limit(1);
  return c;
}

// The coordinator attached by requireCoordinator(). Carries `cohortId`:
// null/undefined ⇒ admin (all cohorts), a value ⇒ scoped to that one cohort.
function reqCoordinator(req: Request) {
  return (req as CoordinatorRequest).coordinator;
}

// Tenancy check: admins may act on any cohort; a scoped coordinator only on
// their own. Used by the literal /default routes (the :coordinatorSlug routes
// are covered by the app.param guard instead).
/** How many past synergy reports the coordinator can reopen. */
const SYNERGY_HISTORY = 12;

/**
 * What the coordination's newest CONFIRMED table says about each organisation
 * (docs/synergy-outside-documents.md), as a lookup by member id. Read at the
 * moment of use, never stored on an organisation. Null when there is no such
 * table.
 */
async function coordinationNotes(cohortId: string, settings: CohortSettings | null | undefined): Promise<((memberId: string) => CoordinationNote | null) | null> {
  const entries = settings?.networkFiles ?? {};
  if (!Object.values(entries).some(e => e?.table?.confirmedAt)) return null;
  const doc = (await listDocumentsForScope({ orgId: networkScope(cohortId) })).find(d => entries[d.id]?.table?.confirmedAt);
  if (!doc) return null;
  const file = { name: doc.filename, date: doc.createdAt ? new Date(doc.createdAt).toISOString().slice(0, 10) : null };
  return memberId => coordinationNoteFor(entries[doc.id].table!, memberId, file);
}

function mayAccessCohort(req: Request, cohortId: string): boolean {
  const c = reqCoordinator(req);
  return !c?.cohortId || c.cohortId === cohortId;
}

async function findMemberBySlug(memberSlug: string) {
  const [m] = await db.select().from(cohortMembers).where(eq(cohortMembers.memberSlug, memberSlug)).limit(1);
  return m;
}

async function findMemberByToken(token: string) {
  if (!token) return undefined;
  const [m] = await db.select().from(cohortMembers).where(eq(cohortMembers.capabilityToken, token)).limit(1);
  return m;
}

// Shared member-facing payload builder — used by both the legacy by-slug read
// and the new by-token read so they can't drift. Includes memberSlug + (for the
// token path) the token, so the client can keep making slug-based snapshot /
// support calls after resolving via an unguessable token URL.
async function buildMemberPayload(member: typeof cohortMembers.$inferSelect) {
  const [cohort] = await db.select().from(cohorts).where(eq(cohorts.id, member.cohortId)).limit(1);
  const workshops = (cohort?.settings as CohortSettings | null)?.workshops ?? [];

  // Union with what the cohort opened — the same rule the gate applies, so the
  // banner an org sees and the phase it is allowed into can never disagree.
  const unlocked = effectiveUnlockedPhases(member.unlockedPhases, cohort?.settings as CohortSettings | null);
  const maxUnlocked = Math.max(0, ...unlocked);
  const nextPhase = maxUnlocked + 1;
  const nextWorkshop = workshops.find(w => w.unlocksPhase === nextPhase) ?? null;

  // The cbo_state is the source of truth for the working phase. member.snapshotPhase
  // is a denormalized cache that can lag — it's only refreshed on a `phase_change`
  // SSE event during a live session, so a phase advanced via /advance-phase or
  // during a cross-device session swap leaves it stale (the welcome screen then
  // shows the wrong encontro). Prefer the live state, and self-heal the cache so
  // the coordinator roster (which reads snapshotPhase directly) stays correct too.
  let statePhase = 0;
  let liveSiteFields: Record<string, unknown> = {};
  if (member.cboStateId) {
    const live = getCboState(member.cboStateId) ?? (await loadCboFromDb(member.cboStateId))?.state;
    if (live && typeof live.phase === 'number') statePhase = live.phase;
    const f: any = (live?.sections as any)?.intervention_site?.fields ?? {};
    liveSiteFields = Object.fromEntries(Object.entries(f).map(([k, v]: [string, any]) => [k, v?.value]));
  }
  const snapPhase = typeof member.snapshotPhase === 'number' ? member.snapshotPhase : 0;
  const effectivePhase = Math.max(statePhase, snapPhase);
  if (statePhase > snapPhase) {
    await db.update(cohortMembers).set({ snapshotPhase: statePhase }).where(eq(cohortMembers.id, member.id)).catch(() => {});
  }

  const memberPhase = effectivePhase > 0 ? effectivePhase : 1;
  const focusWorkshop = workshops.find(w => w.unlocksPhase === memberPhase) ?? workshops[0] ?? null;
  const focusWorkshopIsCurrent = !!focusWorkshop?.openedAt && effectivePhase > 0;

  const supportRequests = Array.isArray(member.supportRequests) ? (member.supportRequests as SupportRequest[]) : [];
  const supportPending = supportRequests.filter(r => !r.resolvedAt);

  return {
    id: member.id,
    memberSlug: member.memberSlug,
    orgName: member.orgName,
    neighborhood: member.neighborhood,
    path: member.path ?? null,
    unlockedPhases: unlocked,
    cboStateId: member.cboStateId,
    cohort: cohort ? { id: cohort.id, name: cohort.name, language: (cohort.settings as CohortSettings | null)?.language ?? null } : null,
    site: siteOfRecord((member.site as MemberSite | null) ?? null, liveSiteFields),
    workshops,
    nextWorkshop,
    focusWorkshop,
    focusWorkshopIsCurrent,
    supportRequests,
    supportPendingCount: supportPending.length,
    inspirationPicks: Array.isArray(member.inspirationPicks) ? member.inspirationPicks : [],
    // The data term (shared/data-term.ts): the page shows the gate until the
    // organisation has accepted the current version.
    dataTerm: await dataTermStatusForOrgPage(member.id),
  };
}

// Attach each CBO's uploaded-document count to roster rows (one grouped query,
// no N+1) so the orchestrator cards can show a 📎 file-count chip.
async function attachDocCounts<T extends { id: string; orgId: string | null; cboStateId: string | null }>(
  members: T[],
): Promise<(T & { documentCount: number; docPreview: DocPreview })[]> {
  // One query for the whole roster — 10+ orgs load at once and must not fan out.
  const preview = await docPreviewForMembers(
    members.map(m => ({ id: m.id, orgId: m.orgId, cboStateId: m.cboStateId })),
  );
  return members.map(m => {
    const p = preview.get(m.id) ?? { total: 0, imageIds: [], filenames: [], teiaSprint: false };
    return { ...m, documentCount: p.total, docPreview: p };
  });
}

type DocPreview = { total: number; imageIds: string[]; filenames: string[]; teiaSprint: boolean };

/** What the coordinator reads at a glance about an org's Encontro 2 (#25). */
export type MemberW2Signal = {
  /** The mechanism they named first — Alagamento / Inundação / Enxurrada / … */
  worry: string | null;
  worryCount: number;
  depth: 'thin' | 'partial' | 'strong' | null;
  bairro: string | null;
  teiaSprint: string | null;
  priorCollaboration: string | null;
};
const EMPTY_W2: MemberW2Signal = {
  worry: null, worryCount: 0, depth: null, bairro: null,
  teiaSprint: null, priorCollaboration: null,
};

/**
 * What the coordinator reads at a glance about an org's Encontro 3.
 *
 * ⚠️ Four states, not two. The 27 August meeting agreed a two-way split —
 * known-feasible vs requires-expert-study — and four real W2 records broke it:
 * only one of the four was blocked by a technical unknown, one had never chosen
 * a place, one was engineering-trivial and blocked entirely by paperwork, and
 * one was two projects with two different answers. Rounding those to two
 * columns freezes a garden that could take money tomorrow, or sends someone to
 * dig a swale sized by eye at the foot of a slope. See docs/w3-flow.md.
 *
 * `state` is the WORST verdict across the org's chosen solutions, because a
 * list row can only carry one badge and the worst one is the only honest
 * single answer. The per-solution verdicts are on the org's own card.
 */
export type MemberW3Signal = {
  state: VerdictState | null;
  /** The single thing that would move it on, in the coordinator's language. */
  unblockedBy: string | null;
  capacity: CapacityGrade | null;
  solutions: string[];
  areaM2: number | null;
  /** Named gaps — an honest count of what W3 could not produce, never zeroed. */
  gapCount: number;
  /** What each open point is — the card says "N pontos a resolver" and lists them. */
  gaps: string[];
  gapsEn?: string[];
  unblockedByEn?: string | null;
  /** Items proposed for the COORDINATION rather than the organisation: the
   *  coordinator's actual queue out of this workshop. */
  coordinationItems: number;
  /** How many solutions the organisation TESTED in Encontro 3 — liked or not.
   *  An org that tested three and liked none has done the work of the encontro. */
  tested: number;
  /** Their ids, for the drawer's one-page-per-scenario links. */
  testedIds: string[];
  /**
   * The record carries project DETAILING — who builds, why here, how the place
   * is today. Encontro 3 ends at the comparison (#553), so only a session that
   * ran the old tail has it; for everyone else the Resumo and the hoja de ruta
   * print mostly "ainda não definido" and belong to Encontro 4. The drawer
   * labels them so instead of offering them beside the comparison as equals.
   */
  detailed: boolean;
  /**
   * The technical visit's recommendation, when someone recorded it
   * (shared/e4-visit.ts) — the roster shows which organisations go into
   * Encontro 4 with a checked solution and which will pick on their own.
   */
  visit: { solutionId: string; summary: string; summaryEn: string } | null;
  /** Each solution tried and how they reacted — the card's "Testou:" line. Every era of record (shared/recorded-solutions.ts). */
  tests: Array<{ id: string; reaction: string | null }>;
  /** Which encontros closed, by their own markers — the card's 1–6 dots and its "próximo passo". */
  closed: { e2: boolean; e3: boolean; e4: boolean };
  /**
   * A solution was TESTED in Encontro 3 and reacted to (`solution_tests_json`
   * only — not a first-era `chosen_solutions` list). Encontro 3 done in
   * substance even when its close never ran (Ksa Rosa, see JourneyCard).
   */
  testedInE3: boolean;
  /** Which the coordination skipped ("Levar ao Encontro 4") — passed, not done. */
  skipped: { e2: boolean; e3: boolean };
};
const EMPTY_W3: MemberW3Signal = {
  state: null, unblockedBy: null, capacity: null,
  solutions: [], areaM2: null, gapCount: 0, gaps: [], coordinationItems: 0, tested: 0, testedIds: [], detailed: false, visit: null,
  tests: [], closed: { e2: false, e3: false, e4: false }, testedInE3: false, skipped: { e2: false, e3: false },
};

/** The dossier, computed from a member's live state. Since Encontro 3 ends at
 *  the comparison, the org's closing card is the COMPARISON, not the dossier —
 *  they agree on money only because both price each solution through `sizeOf`
 *  (shared/w3-tests.ts), at the size it was tested. */
function w3SignalFrom(sections: CboState['sections'], phase = 0): MemberW3Signal {
  const asRecord = (id: string) =>
    Object.fromEntries(
      Object.entries(((sections as any)?.[id]?.fields ?? {}) as Record<string, { value?: unknown }>)
        .map(([k, v]) => [k, String(v?.value ?? '')]),
    );
  const site = asRecord('intervention_site');
  const type = asRecord('intervention_type');
  const allTests = testsOf(type);
  const chosen = (type.chosen_solutions ?? '').split(',').map(s => s.trim()).filter(Boolean);
  const solutions = chosen.length ? chosen : allTests.filter(t => t.reaction === 'faz-sentido').map(t => t.solutionId);
  const realTests = parseTests(type.solution_tests_json);
  const testedIds = (realTests.length ? realTests : allTests).map(t => t.solutionId);
  const tested = testedIds.length;
  const v = parseVisit(type._visit_json);
  const visit = v ? { solutionId: v.solutionId, summary: visitSummary(v, 'pt'), summaryEn: visitSummary(v, 'en') } : null;
  const closed = {
    e2: encontroClosed({ sections, maturityScores: [] } as any, 2),
    e3: encontroClosed({ sections, maturityScores: [] } as any, 3),
    e4: encontroClosed({ sections, maturityScores: [] } as any, 4),
  };
  const tests = allTests.map(t => ({ id: t.solutionId, reaction: t.reaction ?? null }));
  // ⚠️ Every era of record counts, from phase 3 on. #600 read only the loop's
  // `solution_tests_json` — and the real Ksa Rosa has none: its four solutions
  // (30 Sep) were written by the chat model straight into `chosen_solutions`,
  // the first-era shape, so the fix never reached it and the board kept it in
  // "Ainda nos Encontros 1–2" (prod, 26 Oct 2026). Phase 3 is the guard: an
  // organisation still in Encontro 2 is not moved on by a stray list.
  const firstEra = phase >= 3 && !realTests.length && (allTests.length > 0 || !!(type.solution_types ?? '').trim() || !!(type.chosen_solutions ?? '').trim());
  const testedInE3 = realTests.some(t => !!t.reaction) || firstEra;
  const skipped = { e2: encontroSkipped({ sections } as any, 2), e3: encontroSkipped({ sections } as any, 3) };
  // ⚠️ No verdict before Encontro 3 closes. Computed from Encontro 2's tenure
  // alone, it told the coordination that Instituto de Estudos Culturais —
  // still in Encontro 2 — was "pronto pra orçar" (prod copy, 17 Oct 2026).
  // A recorded visit still shows: it is the coordination's own work.
  if (!closed.e3 || (!solutions.length && !tested)) return { ...EMPTY_W3, visit, tests, closed, testedInE3, skipped };

  const areaM2 = Number(site.site_area_m2) || 0;
  const impact = asRecord('impact_monitoring');
  const detailed = !!(type.construction_model || type.justification_why_here || impact.baseline_condition);
  const dossierInput = {
    site,
    org: asRecord('org_profile'),
    solutions,
    ...(areaM2 ? { areaM2 } : {}),
    w3: { ...type, ...asRecord('impact_monitoring'), ...asRecord('operations_sustain') },
  };
  const dossier = buildDossier(dossierInput, 'pt');
  // The same reading in English, for a coordinator whose screen is in English.
  const inEnglish = buildDossier(dossierInput, 'en');
  const state = portfolioState(dossier.verdicts);
  return {
    state,
    unblockedBy: dossier.verdicts.find(v => v.state === state)?.unblockedBy ?? null,
    unblockedByEn: inEnglish.verdicts.find(v => v.state === state)?.unblockedBy ?? null,
    capacity: dossier.capacity.grade,
    solutions,
    areaM2: areaM2 || null,
    gapCount: dossier.gaps.length,
    gaps: dossier.gaps,
    gapsEn: inEnglish.gaps,
    coordinationItems: dossier.items.filter(i => i.owner === 'coordination').length,
    tested,
    testedIds,
    detailed,
    visit,
    tests,
    closed,
    testedInE3,
    skipped,
  };
}

// Roster progress derived from the LIVE cbo_state, not the pushed snapshot.
// snapshotSectionsComplete is only written by the client PATCH, and no client
// code sends that field — so the coordinator's sections ring and the
// "profiles in progress / complete" KPIs sat at 0 for every member. Derive the
// count server-side with one grouped query (same shape as attachDocCounts).
// A section counts when it has >=1 filled, non-invite field — the same signal
// phaseComplete() in shared/cbo-schema.ts uses, so the coordinator view and
// the CBO's own advance banner can never disagree. Falls back to the snapshot
// for members whose cbo_state hasn't been created yet.
async function attachDerivedSections<
  T extends { cboStateId: string | null; snapshotSectionsComplete: number | null },
>(members: T[]): Promise<(T & { derivedSectionsComplete: number; w2: MemberW2Signal; w3: MemberW3Signal })[]> {
  const ids = Array.from(new Set(members.map(m => m.cboStateId).filter((v): v is string => !!v)));
  const byState = new Map<string, number>();
  const w2ByState = new Map<string, MemberW2Signal>();
  const w3ByState = new Map<string, MemberW3Signal>();
  const synergyByState = new Map<string, SynergyFacts>();
  const siteFieldsByState = new Map<string, Record<string, unknown>>();
  if (ids.length > 0) {
    const rows = await db
      .select({ id: cboStates.id, sections: cboStates.sections, phase: cboStates.phase })
      .from(cboStates)
      .where(inArray(cboStates.id, ids));
    for (const row of rows) {
      const sections = (row.sections ?? {}) as CboState['sections'];
      byState.set(row.id, cboSectionsFilledCount({ sections }));
      // The W2 read the convening asked to see on the card (backlog #25): what
      // worries them, how much we actually know, and the two new answers.
      // Derived from the same rows we already fetched — no extra query.
      const f: any = (sections as any)?.intervention_site?.fields ?? {};
      const val = (k: string) => String(f[k]?.value ?? '').trim();
      siteFieldsByState.set(row.id, Object.fromEntries(Object.entries(f).map(([k, v]: [string, any]) => [k, v?.value])));
      const worries = val('site_worry').split(',').map(w => w.trim()).filter(Boolean);
      w2ByState.set(row.id, {
        worry: worries[0] ?? null,
        worryCount: worries.length,
        depth: (val('site_knowledge_depth') || null) as MemberW2Signal['depth'],
        bairro: val('bairro') || null,
        teiaSprint: val('teia_sprint') || null,
        priorCollaboration: val('prior_collaboration') || null,
      });
      // Same rows, no extra query. Wrapped because a dossier that throws must
      // not take down the whole roster — a coordinator with no board is worse
      // off than one with a blank column.
      try {
        // What the city's maps say at the marked site, as lines — "two
        // organisations in the same polder" is a synergy no field holds.
        const siteRec = Object.fromEntries(Object.entries(f).map(([k, v]: [string, any]) => [k, v?.value == null ? undefined : String(v.value)]));
        synergyByState.set(row.id, { ...synergyFactsFrom(sections), cityMapPt: cityMapFor(siteRec).map(x => x.text), censusPt: censusLines(censusForSite(siteRec), { lang: 'pt', relevance: { heat: true, water: true }, withRace: true }).map(x => x.text) });
      } catch (err) {
        console.error(`[cohort] synergy facts failed for ${row.id}:`, err);
      }
      try {
        w3ByState.set(row.id, w3SignalFrom(sections, row.phase ?? 0));
      } catch (err) {
        console.error(`[cohort] w3 signal failed for ${row.id}:`, err);
      }
    }
  }
  return members.map(m => ({
    ...m,
    // The record's pin is the place (shared/site-of-record.ts).
    ...('site' in m ? { site: siteOfRecord(((m as any).site as MemberSite | null) ?? null, (m.cboStateId && siteFieldsByState.get(m.cboStateId)) || {}) } : {}),
    synergy: (m.cboStateId && synergyByState.get(m.cboStateId)) || null,
    derivedSectionsComplete:
      m.cboStateId && byState.has(m.cboStateId)
        ? byState.get(m.cboStateId)!
        : (m.snapshotSectionsComplete ?? 0),
    w2: (m.cboStateId && w2ByState.get(m.cboStateId)) || EMPTY_W2,
    w3: (m.cboStateId && w3ByState.get(m.cboStateId)) || EMPTY_W3,
  }));
}

// Org maturity tier per member, one grouped query (EF-5) — drives the
// coordinator's tier chip/override on the roster cards.
async function attachOrgTiers<T extends { orgId: string | null }>(
  members: T[],
): Promise<(T & { maturityTier: string | null })[]> {
  const ids = Array.from(new Set(members.map(m => m.orgId).filter((v): v is string => !!v)));
  const byOrg = new Map<string, string | null>();
  if (ids.length > 0) {
    const rows = await db
      .select({ id: organizations.id, tier: organizations.maturityTier })
      .from(organizations)
      .where(inArray(organizations.id, ids));
    for (const r of rows) byOrg.set(r.id, r.tier ?? null);
  }
  return members.map(m => ({ ...m, maturityTier: (m.orgId && byOrg.get(m.orgId)) || null }));
}

/**
 * A synergy pass that outlives the process that started it is a stuck button.
 * Ten minutes is longer than the pass can legitimately take (the model call
 * itself is capped at four, shared/model-pass-budgets.ts) and short enough that a coordinator who republished
 * mid-meeting can just press the button again.
 */
const STALE_RUN_MS = 10 * 60 * 1000;

/** The newest run for a cohort, with an abandoned one recorded as interrupted. */
async function reapStaleRun(cohortId: string) {
  const [row] = await db
    .select()
    .from(synergyReports)
    .where(eq(synergyReports.cohortId, cohortId))
    .orderBy(desc(synergyReports.startedAt))
    .limit(1);
  if (!row) return null;
  if (row.status !== 'running') return row;
  // ⚠️ The age is measured BY THE DATABASE, never as `Date.now() - startedAt`.
  // `started_at` is a timestamp without time zone filled by the database's
  // `now()`; read back here it is parsed in this process's zone, so wherever
  // the two zones differ every run looked hours old the moment it started and
  // was marked failed while still running ("abandoned after 10800s" on a
  // database three hours from UTC). The database subtracting its own clock
  // from its own column has no zone to disagree about.
  const [age] = await db
    .select({ seconds: sql<number>`extract(epoch from (now()::timestamp - ${synergyReports.startedAt}))` })
    .from(synergyReports)
    .where(eq(synergyReports.id, row.id));
  const ageMs = Number(age?.seconds ?? 0) * 1000;
  if (ageMs < STALE_RUN_MS) return row;
  const error = 'a análise foi interrompida antes de terminar — pode rodar de novo';
  await db.update(synergyReports)
    .set({ status: 'failed', error, finishedAt: new Date() })
    .where(eq(synergyReports.id, row.id))
    .catch(() => {});
  console.warn(`[synergy] ${cohortId}: run ${row.id} abandoned after ${Math.round(ageMs / 1000)}s — marked failed`);
  return { ...row, status: 'failed' as const, error };
}


/**
 * Who left the network is not on the board, in the counts or on the map —
 * listed apart so they can be restored (CohortSettings.leftNetwork).
 */
function splitLeftNetwork<M extends { id: string; orgName?: string | null; neighborhood?: string | null }>(
  cohort: { settings: unknown },
  all: M[],
): { members: M[]; leftMembers: Array<{ id: string; orgName: string | null; neighborhood: string | null; at: string }> } {
  const left = (cohort.settings as CohortSettings | null)?.leftNetwork ?? {};
  return {
    members: all.filter(m => !left[m.id]),
    leftMembers: all.filter(m => left[m.id]).map(m => ({ id: m.id, orgName: m.orgName ?? null, neighborhood: m.neighborhood ?? null, at: left[m.id].at })),
  };
}

export function registerCohortRoutes(app: Express): void {
  // Phase 3c-ii — gate the entire coordinator surface behind a coordinator
  // session. Every /api/cohort/* route is coordinator-facing (the CBO-facing
  // routes live under /api/cbo-member and /api/cbo, which are NOT matched here),
  // so one prefix mount closes the open roster + invite/unlock controls in a
  // single place. Requires a provisioned coordinator (scripts/create-coordinator).
  app.use('/api/cohort', requireCoordinator());

  // ──────────────────────────────────────────────────────────────────────
  // Per-account ownership guard — the multi-tenant isolation boundary. Runs
  // for every cohort route keyed by :coordinatorSlug. A scoped coordinator
  // (cohortId set) may only touch their own cohort; an admin (cohortId null)
  // may touch any. 404 for an unknown slug, 403 for someone else's cohort.
  // Without this the auth gate proves only "a coordinator", not "this
  // coordinator's cohort", so any logged-in coordinator could read any cohort
  // by slug.
  // ──────────────────────────────────────────────────────────────────────
  app.param('coordinatorSlug', async (req, res, next, slugValue) => {
    try {
      const cohort = await findCohortByCoordinatorSlug(String(slugValue));
      if (!cohort) { res.status(404).json({ error: 'cohort not found' }); return; }
      if (!mayAccessCohort(req, cohort.id)) { res.status(403).json({ error: 'forbidden' }); return; }
      (req as any).cohort = cohort;
      next();
    } catch (err) { next(err as any); }
  });

  // Account-resolved cohort — what the orchestrator loads on boot (replacing
  // the hardcoded /default). A scoped coordinator gets their own cohort; an
  // admin opens the default singleton. `isAdmin` lets the UI decide whether to
  // ever show a cohort switcher (deferred until a 2nd cohort exists).
  /**
   * The synergy pass. Ricardo does this by hand today, for ten organisations,
   * and it goes stale the moment anyone answers another question.
   *
   * POST rather than GET because it costs a model call and a coordinator
   * pressing it is an intentional act — and because a re-run after three more
   * sessions should give a different answer, which is the entire point.
   */
  /**
   * The last completed report, opened instantly. Survives a redeploy.
   *
   * Two rules learned from reading what a redeploy does to this row:
   *
   * ⚠️ A `running` row is only believable for so long. The pass itself caps at
   * 45s, but the process holding it does not survive a republish — and a row
   * left `running` forever disables the button forever, with a spinner and no
   * way back. Anything older than STALE_RUN_MS is recorded as interrupted, so
   * the coordinator gets a button instead of a permanent animation.
   *
   * ⚠️ A run in flight must never hide the last good report. Returning only the
   * newest row meant that pressing "Rodar de novo" during the meeting made the
   * current report unreachable until the new one landed — and permanently if it
   * failed. Status comes from the newest run; the payload comes from the newest
   * DONE one.
   */
  // ═══ PROJECTS — the unit of work after Encontro 3 ══════════════════════════
  // A coordinator-named bundle of members with one shared chat session and one
  // link. See shared/cohort-schema.ts → cohortProjects and docs/projects.md.
  const projectView = (p: typeof cohortProjects.$inferSelect) => ({
    id: p.id,
    cohortId: p.cohortId,
    title: p.title,
    capabilityToken: p.capabilityToken,
    cboStateId: p.cboStateId,
    memberIds: p.memberIds ?? [],
    createdAt: p.createdAt,
    archivedAt: p.archivedAt,
  });

  // ── The pre-portfolio board (shared/preportfolio.ts) ──────────────────────
  // Layer 1 is computed here, per organisation, from each live record; the
  // board computes layer 2 (the project cards) itself on every drop.
  // Plan readings in flight, by session — one at a time per organisation, at
  // most two at once, never awaited by a request.
  const planLinksInFlight = new Set<string>();
  const planLinksQueue: Array<() => Promise<void>> = [];
  let planLinksRunning = 0;
  const pumpPlanLinks = () => {
    while (planLinksRunning < 2 && planLinksQueue.length) {
      const job = planLinksQueue.shift()!;
      planLinksRunning++;
      void job().finally(() => { planLinksRunning--; pumpPlanLinks(); });
    }
  };
  const queuePlanLinks = (cboStateId: string, orgName: string, prenote: ReturnType<typeof buildPrenote>, key: string, onDone?: () => void, call?: { cohortId: string; unitId: string; notes: CallNote[] }) => {
    if (planLinksInFlight.has(cboStateId)) { onDone?.(); return; }
    planLinksInFlight.add(cboStateId);
    planLinksQueue.push(async () => {
      try {
        const out = await readPlanLinks(orgName, prenote, loadPlanCorpus(), key, call?.notes ?? []);
        if (!out) return;
        // Written with an application in view: the coordination's, so never on the organisation's record.
        if (call?.notes.length) {
          const base = sql`coalesce(${cohorts.settings}, '{}'::jsonb)`;
          await db.update(cohorts).set({ settings: sql`${base} || jsonb_build_object('callPlanLinks', coalesce(${cohorts.settings}->'callPlanLinks', '{}'::jsonb) || jsonb_build_object(${call.unitId}::text, ${JSON.stringify(out)}::jsonb))` as any }).where(eq(cohorts.id, call.cohortId));
          return;
        }
        let state = getCboState(cboStateId) ?? null;
        if (!state) state = (await loadCboFromDb(cboStateId))?.state ?? null;
        if (!state) return;
        writeSectionFields(cboStateId, state, 'intervention_type', { _plan_links_json: JSON.stringify(out) }, () => {}, 'coordinator');
        await flushNow(cboStateId);
      } finally {
        planLinksInFlight.delete(cboStateId);
        onDone?.();
      }
    });
    pumpPlanLinks();
  };

  /**
   * Everything the board shows about each organisation, built from their
   * records: the pre-note, the card's arithmetic, the plan links last read.
   *
   * ⚠️ Memoised by a signature of every member's record (and the plan corpus):
   * one visit used to rebuild all the pre-notes on the GET and again on each of
   * the six narrative requests that followed — and each rebuild re-read every
   * peer once per organisation for the cohort counts. Same records → same
   * answer, from memory.
   *
   * ⚠️ Never starts a model pass. A plan reading that no longer matches the
   * pre-note is SHOWN as it stands (the banner says the pre-note changed);
   * readings run on "Gerar" and "Atualizar" only — JVP, 15 Oct: nothing on the
   * board moves on its own.
   */
  type BoardData = {
    orgs: PortfolioOrg[];
    prenotes: Map<string, ReturnType<typeof buildPrenote>>;
    /** member id → hash of the pre-note's facts (what "mudou" compares). */
    fingerprints: Map<string, string>;
    /** member id → what queuePlanLinks needs, for "Gerar"/"Atualizar". */
    reading: Map<string, { cboStateId: string; orgName: string; key: string; current: boolean }>;
    /** Each organisation's own proposal, before any joint project absorbs it — what a call's project is lined up with. */
    platform: PlatformProposal[];
    /** The calls' confirmed projects, and what was left out (shared/call-context.ts). */
    calls: CallContext;
    /** unit id → its members' confirmed projects; a joint project carries all of its members'. */
    notes: Map<string, CallNote[]>;
    /** What the Projects page reads that the cards do not carry: each member's own record and card, before a joint project absorbs it. */
    own: Map<string, { org: PortfolioOrg; sections: unknown }>;
    ownPrenotes: Map<string, ReturnType<typeof buildPrenote>>;
  };
  const boardMemo = new Map<string, { sig: string; data: BoardData }>();
  const boardData = async (cohortId: string, lang: 'pt' | 'en'): Promise<BoardData> => {
    const version = corpusVersion(loadPlanCorpus());
    const members = (await db.select().from(cohortMembers).where(eq(cohortMembers.cohortId, cohortId)))
      .filter(m => !m.excludeFromPortfolio && m.cboStateId);
    const ids = members.map(m => m.cboStateId!);
    const rows = ids.length ? await db.select({ id: cboStates.id, sections: cboStates.sections }).from(cboStates).where(inArray(cboStates.id, ids)) : [];
    const stored = new Map(rows.map(r => [r.id, r.sections]));
    const sectionsOf = (id: string) => getCboState(id)?.sections ?? stored.get(id) ?? {};
    // ⚠️ J3 (10 Nov 2026): a project whose joint proposal is CLOSED enters the
    // board as ONE unit in place of its members (shared/project-proposal.ts).
    // Its state is part of the signature, or a close would never show.
    const projects = await db.select().from(cohortProjects).where(eq(cohortProjects.cohortId, cohortId)).catch(() => [] as Array<typeof cohortProjects.$inferSelect>);
    const live = projects.filter(p => !p.archivedAt);
    const projectStateRows = live.length ? await db.select({ id: cboStates.id, sections: cboStates.sections }).from(cboStates).where(inArray(cboStates.id, live.map(p => p.cboStateId))) : [];
    const projectStored = new Map(projectStateRows.map(r => [r.id, r.sections]));
    const projectSectionsOf = (id: string) => getCboState(id)?.sections ?? projectStored.get(id) ?? {};
    const [cohortRow] = await db.select().from(cohorts).where(eq(cohorts.id, cohortId)).limit(1);
    const callLinks = (cohortRow?.settings as CohortSettings | null)?.callPlanLinks ?? {};
    // ⚠️ Wrapped: a call that will not load costs the board its new lines, never the board.
    const callRows = await db.select().from(cohortCallFiles).where(eq(cohortCallFiles.cohortId, cohortId)).catch(err => { console.warn('[call-files] not readable for the board:', err?.message); return [] as Array<typeof cohortCallFiles.$inferSelect>; });
    const roster = cohortRow ? await networkMembers(cohortRow) : [];
    const sig = createHash('sha1').update(version).update(lang)
      .update(JSON.stringify([callRows.map(c => [c.id, c.label, c.answers, c.reading?.at, c.words]), callLinks, roster]))
      .update(JSON.stringify(members.map(m => [m.id, m.orgName, m.neighborhood, sectionsOf(m.cboStateId!)])))
      .update(JSON.stringify(live.map(p => [p.id, p.title, p.memberIds, projectSectionsOf(p.cboStateId)])))
      .digest('hex');
    const memoKey = `${cohortId}|${lang}`;
    const hit = boardMemo.get(memoKey);
    if (hit?.sig === sig) return hit.data;

    // The cohort counts belong on each pre-note here too — the narrative and
    // the plan links read the pre-note (prenoteContext.ts). One read per peer.
    const cohortByState = await cohortLinesForMany(ids, lang).catch(() => new Map<string, string[]>());
    const data: BoardData = { orgs: [], prenotes: new Map(), fingerprints: new Map(), reading: new Map(), platform: [], calls: { notes: [], leftOut: [] }, notes: new Map(), own: new Map(), ownPrenotes: new Map() };
    for (const m of members) {
      const sections = sectionsOf(m.cboStateId!);
      const orgName = String((sections as any)?.org_profile?.fields?.org_name?.value ?? '').trim() || m.orgName;
      const rawBase = prenoteInputFromSections(sections);
      const base = { ...rawBase, site: healSite(rawBase.site) };
      // The map lines too, as every other path that builds a pre-note.
      const census = censusForSite(base.site);
      const prenote = buildPrenote({ ...base, cohort: cohortByState.get(m.cboStateId!) ?? [], cityMap: cityMapFor(base.site), census, cityContext: cityContextFor(base.site, census, lang) }, lang);
      data.prenotes.set(m.id, prenote);
      const org = portfolioOrg(m.id, orgName, sections, lang);
      const places = siteGroupsFor(base.site);
      if (Object.keys(places).length) org.places = places;
      const pin = sitePoint(base.site);
      const tracts = pin ? tractStatsAround(pin.lat, pin.lng) : null;
      if (tracts) org.censusTracts = tracts;
      org.evidence = evidenceFrom(sections, pin ? hazardAtPin(pin.lat, pin.lng).map(h => ({ hazard: h.hazard, level: h.level, source: h.source })) : null);
      data.orgs.push(org);
      data.own.set(m.id, { org, sections });
      data.ownPrenotes.set(m.id, prenote);
    }

    // ── What the calls' files add, confirmed by the coordination ──
    data.platform = data.orgs.map(o => ({ memberId: o.memberId, orgName: o.orgName, bairro: o.bairro || null, place: data.prenotes.get(o.memberId)?.place ?? null, solutionId: o.solutionId, solutionLabel: o.solutionLabel, budget: o.budget }));
    // An organisation with no session yet is still an organisation a project can belong to.
    for (const m of roster) if (!data.platform.some(o => o.memberId === m.id)) data.platform.push({ memberId: m.id, orgName: m.orgName, solutionId: null, solutionLabel: null, budget: null });
    const ready = callRows.filter(c => c.reading);
    if (ready.length) {
      data.calls = callContextFrom(
        await Promise.all(ready.map(async c => ({ id: c.id, label: c.label, projects: c.reading!.projects, answers: c.answers ?? {}, words: c.words ?? {}, files: await callFilesOf(c.id) }))),
        data.platform, aliasesFrom(ready.map(c => ({ projects: c.reading!.projects, answers: c.answers ?? {} }))));
    }

    for (const m of members) {
      const org = data.orgs.find(o => o.memberId === m.id)!;
      const prenote = data.prenotes.get(m.id)!;
      const orgName = org.orgName;
      const notes = notesFor(data.calls, [m.id]);
      if (notes.length) { data.notes.set(m.id, notes); org.calls = notes.map(n => callLine(n, lang)); if (org.evidence) org.evidence.calls = notes.map(callEvidence); }
      const facts = prenoteFacts(orgName, prenote, notes);
      data.fingerprints.set(m.id, createHash('sha1').update(facts).update(prenote.solution?.id ?? '-').digest('hex').slice(0, 12));
      if (prenote.solution) {
        const key = planLinksKey(facts, version);
        const own = parsePlanLinks(String((sectionsOf(m.cboStateId!) as any)?.intervention_type?.fields?._plan_links_json?.value ?? ''));
        const storedLinks = (notes.length && callLinks[m.id]) || own;
        if (storedLinks) org.planLinks = storedLinks.links;
        data.reading.set(m.id, { cboStateId: m.cboStateId!, orgName, key, current: storedLinks?.key === key });
      }
    }

    // ── J3: a joint project is ONE unit; its members' own proposals are background ──
    // Oldest project first; a member already inside a joint unit is not counted twice.
    const absorbed = new Set<string>();
    for (const p of [...live].sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)))) {
      if (!jointClosed({ sections: projectSectionsOf(p.cboStateId) } as any)) continue;
      const own = (p.memberIds ?? []).map(id => data.orgs.find(o => o.memberId === id)).filter((o): o is PortfolioOrg => !!o && !absorbed.has(o.memberId));
      if (!own.length) continue;
      const joint = await jointPrenoteFor(p, lang).catch(err => { console.warn(`[preportfolio] joint proposal of ${p.id} unreadable:`, err?.message); return null; });
      if (!joint?.prenote.solution) continue;
      const unit = jointPortfolioUnit({ projectId: p.id, title: p.title, members: own, sections: joint.context.sections(joint.projectState), prenote: joint.prenote, lang });
      // The census over the union of the members' points — each tract once.
      const points = own.filter(o => o.lat != null && o.lng != null).map(o => ({ lat: o.lat!, lng: o.lng! }));
      const tracts = points.length ? tractStatsAroundMany(points) : null;
      if (tracts) unit.censusTracts = tracts; else delete unit.censusTracts;
      unit.evidence = jointEvidence(evidenceFrom(joint.context.sections(joint.projectState), null), own.flatMap(o => (o.evidence ? [o.evidence] : [])));
      const notes = notesFor(data.calls, own.map(o => o.memberId));
      if (notes.length) { data.notes.set(unit.memberId, notes); unit.calls = notes.map(n => callLine(n, lang)); unit.evidence.calls = notes.map(callEvidence); } else delete unit.calls;
      const storedLinks = (notes.length && callLinks[unit.memberId]) || parsePlanLinks(String((projectSectionsOf(p.cboStateId) as any)?.intervention_type?.fields?._plan_links_json?.value ?? ''));
      if (storedLinks) unit.planLinks = storedLinks.links; else delete unit.planLinks;
      for (const o of own) {
        absorbed.add(o.memberId);
        data.prenotes.delete(o.memberId);
        data.fingerprints.delete(o.memberId);
        data.reading.delete(o.memberId);
      }
      data.orgs = data.orgs.filter(o => !absorbed.has(o.memberId));
      data.orgs.push(unit);
      data.prenotes.set(unit.memberId, joint.prenote);
      const facts = prenoteFacts(unit.orgName, joint.prenote, notes);
      data.fingerprints.set(unit.memberId, createHash('sha1').update(facts).update(joint.prenote.solution.id).digest('hex').slice(0, 12));
      const key = planLinksKey(facts, version);
      data.reading.set(unit.memberId, { cboStateId: p.cboStateId, orgName: unit.orgName, key, current: storedLinks?.key === key });
    }
    boardMemo.set(memoKey, { sig, data });
    return data;
  };
  const portfolioOrgsOf = async (cohortId: string, lang: 'pt' | 'en', prenotes?: Map<string, ReturnType<typeof buildPrenote>>): Promise<PortfolioOrg[]> => {
    const d = await boardData(cohortId, lang);
    if (prenotes) for (const [k, v] of Array.from(d.prenotes.entries())) prenotes.set(k, v);
    // In flight right now — the only "pending" the board shows.
    // ⚠️ Without the assessment's evidence: only `assessedOrgsOf` carries it.
    return d.orgs.map(({ evidence, ...own }) => {
      const o = { ...own, bairro: bairroOf(own) };
      const r = d.reading.get(o.memberId);
      return r && planLinksInFlight.has(r.cboStateId) ? { ...o, planLinksPending: true } : o;
    });
  };
  /** The same cards with what the assessment reads — for an account that may see it (docs/portfolio-assessment.md). */
  const assessedOrgsOf = async (cohortId: string, lang: 'pt' | 'en'): Promise<PortfolioOrg[]> => {
    const evidence = new Map((await boardData(cohortId, lang)).orgs.map(o => [o.memberId, o.evidence]));
    const orgs = await portfolioOrgsOf(cohortId, lang);
    const full = orgs.map(o => ({ ...o, evidence: evidence.get(o.memberId) }));
    const ids = full.flatMap(o => (o.unit?.kind === 'joint' ? o.unit.memberIds : [o.memberId]));
    // A lookup that fails leaves consent as "not recorded", never as "not accepted".
    const status = await dataTermStatusByMember(ids).catch(() => null);
    if (!status) return full;
    const accepted = new Set(ids.filter(id => status.get(id)?.accepted));
    return full.map(o => withConsent(o, accepted));
  };
  const seesAssessment = (req: Request): boolean => {
    const c = reqCoordinator(req);
    return !!c && maySeeAssessment(!c.cohortId);
  };
  const prefsFrom = (raw: any): PortfolioPrefs => ({
    geoWeight: Math.max(0, Math.min(1, Number(raw?.geoWeight ?? DEFAULT_PREFS.geoWeight))),
    theme: ['flood', 'heat', 'landslide'].includes(raw?.theme) ? raw.theme : null,
    allowSingle: raw?.allowSingle === true,
  });

  /** The board: every organisation's layer-1 facts, the preferences, the saved arrangement (or a suggestion). */
  // ── The pre-portfolio is CREATED, then cached (JVP, 15 Oct) ──────────────
  // "Gerar" runs the passes once — the narratives, the plan readings — and the
  // board is read from what they left. A visit computes nothing that costs a
  // model call; a changed pre-note shows up as a banner, and "Atualizar" redoes
  // only what changed.
  const genProgress = new Map<string, { running: boolean; done: number; total: number; startedAt: string }>();
  const narrativeInFlight = new Map<string, Promise<any>>();
  type NarrativeEntry = NonNullable<CohortSettings['preportfolioNarratives']>[string];
  /** The newest narrative written for exactly these members — even if their facts have moved on since. */
  const narrativeFor = (settings: CohortSettings | null, ids: string[]): NarrativeEntry | null => {
    const set = [...ids].sort().join('|');
    const all = Object.values(settings?.preportfolioNarratives ?? {}).filter(n => n.members === set);
    return all.sort((x, y) => y.at.localeCompare(x.at))[0] ?? null;
  };
  /**
   * Whether the text about a group still says what its organisations say: 'old' = a pre-note changed since it was
   * written; 'wrong' = it priced a size that was said about another solution.
   */
  const textState = (settings: CohortSettings | null, d: { orgs: PortfolioOrg[]; fingerprints: Map<string, string> }, ids: string[]): 'ok' | 'old' | 'wrong' => {
    if (d.orgs.some(o => ids.includes(o.memberId) && o.sizeOfAnother)) return 'wrong';
    const saved = settings?.preportfolio, fp = saved?.fingerprints ?? {};
    return saved?.generatedAt && ids.some(id => fp[id] && d.fingerprints.has(id) && fp[id] !== d.fingerprints.get(id)) ? 'old' : 'ok';
  };
  /** Whether a group has anything a narrative could be written from. */
  const writable = (ids: string[], prenotes: Map<string, ReturnType<typeof buildPrenote>>) => ids.some(id => prenotes.get(id)?.solution);

  const saveNarrative = async (cohortId: string, key: string, entry: NarrativeEntry) => {
    const [fresh] = await db.select({ settings: cohorts.settings }).from(cohorts).where(eq(cohorts.id, cohortId)).limit(1);
    const all = { ...((fresh?.settings as CohortSettings | null)?.preportfolioNarratives ?? {}), [key]: entry };
    // Keep the newest 80 — a board rearranged all afternoon must not grow the row without bound.
    const trimmed = Object.fromEntries(Object.entries(all).sort((x, y) => y[1].at.localeCompare(x[1].at)).slice(0, 80));
    // ⚠️ This key only: the plan readings write `callPlanLinks` into the same column while narratives run.
    await db.update(cohorts).set({ settings: sql`coalesce(${cohorts.settings}, '{}'::jsonb) || jsonb_build_object('preportfolioNarratives', ${JSON.stringify(trimmed)}::jsonb)` as any }).where(eq(cohorts.id, cohortId));
  };

  /** Write (or find) one group's narrative; an empty answer is cached too, so it is never asked again for the same facts. */
  const writeNarrative = async (cohortId: string, ids: string[], d: BoardData): Promise<NarrativeEntry | null> => {
    const sorted = [...ids].sort();
    if (!writable(sorted, d.prenotes)) return null;
    const card = projectCard(sorted, d.orgs, 'pt');
    const [row] = await db.select({ settings: cohorts.settings }).from(cohorts).where(eq(cohorts.id, cohortId)).limit(1);
    // The coordination's own table, when it has confirmed one: what each
    // organisation has and wants beyond its proposal. In the facts, so in the
    // key — a newer file rewrites the narrative.
    const notes = await coordinationNotes(cohortId, row?.settings as CohortSettings | null).catch(() => null);
    const members = sorted.map(id => ({ orgName: d.orgs.find(o => o.memberId === id)!.orgName, prenote: d.prenotes.get(id)!, coordination: notes?.(id) ?? null, calls: d.notes.get(id) ?? [] }));
    const key = narrativeKey(sorted, narrativeFacts(members, card));
    const cached = (row?.settings as CohortSettings | null)?.preportfolioNarratives?.[key];
    if (cached) {
      // Facts can go back to what they were (a call removed, an answer changed back). The board shows the newest
      // text for these members, so the one found again becomes the newest.
      if (narrativeFor(row?.settings as CohortSettings | null, sorted) !== cached) await saveNarrative(cohortId, key, { ...cached, at: new Date().toISOString() });
      return cached;
    }
    if (!narrativeInFlight.has(key)) {
      narrativeInFlight.set(key, (async () => {
        const n = await buildProjectNarrative(members, card);
        const entry: NarrativeEntry = n
          ? (({ dropped, ...kept }) => ({ ...kept, members: sorted.join('|') }))(n)
          : { title: '', why: '', synergies: [], cautions: [], model: 'none', at: new Date().toISOString(), members: sorted.join('|'), empty: true };
        await saveNarrative(cohortId, key, entry);
        return entry;
      })().finally(() => narrativeInFlight.delete(key)));
    }
    return narrativeInFlight.get(key)!;
  };

  /** Run the passes for these groups and these organisations' plan readings, two narratives at a time, with progress. */
  const runPasses = (cohortId: string, groupIds: string[][], readFor: string[], d: BoardData) => {
    const todo = groupIds.filter(ids => writable(ids, d.prenotes));
    // ⚠️ The plan readings count too. They ran beside the narratives,
    // uncounted, so the board said "pronto" while three organisations still
    // showed "0 conexões com planos" for another ~20 s (live run, 17 Oct).
    const reads = readFor
      .map(id => ({ id, r: d.reading.get(id), prenote: d.prenotes.get(id) }))
      .filter((x): x is { id: string; r: NonNullable<typeof x.r>; prenote: NonNullable<typeof x.prenote> } => !!x.r && !!x.prenote && !x.r.current);
    const prog = { running: true, done: 0, total: todo.length + reads.length, startedAt: new Date().toISOString() };
    genProgress.set(cohortId, prog);
    let pending = 2 + reads.length; // two narrative workers + each reading
    const settle = () => { if (--pending === 0) prog.running = false; };
    for (const { id, r, prenote } of reads) queuePlanLinks(r.cboStateId, r.orgName, prenote, r.key, () => { prog.done++; settle(); }, { cohortId, unitId: id, notes: d.notes.get(id) ?? [] });
    let next = 0;
    const worker = async () => {
      while (next < todo.length) {
        const ids = todo[next++];
        await writeNarrative(cohortId, ids, d).catch(err => console.warn('[preportfolio] narrative failed:', err?.message));
        prog.done++;
      }
    };
    void worker().finally(settle);
    void worker().finally(settle);
  };

  app.get('/api/cohort/:coordinatorSlug/preportfolio', wrap(async (req, res) => {
    const cohort = (req as any).cohort as typeof cohorts.$inferSelect;
    const lang = req.query.lang === 'en' ? 'en' : 'pt';
    const orgs = seesAssessment(req) ? await assessedOrgsOf(cohort.id, lang) : await portfolioOrgsOf(cohort.id, lang);
    const d = await boardData(cohort.id, 'pt');
    const settings = cohort.settings as CohortSettings | null;
    const saved = settings?.preportfolio ?? null;
    const prog = genProgress.get(cohort.id);
    const generation = prog ? { running: prog.running, done: prog.done, total: prog.total } : null;
    const noSolution = new Set(orgs.filter(o => !d.prenotes.get(o.memberId)?.solution).map(o => o.memberId));
    if (!saved) {
      // Not created yet: no suggestion is computed and no model is called.
      const [rep] = await db.select({ payload: synergyReports.payload }).from(synergyReports)
        .where(and(eq(synergyReports.cohortId, cohort.id), eq(synergyReports.status, 'done')))
        .orderBy(desc(synergyReports.startedAt)).limit(1);
      const synergyLines = ((rep?.payload as any)?.narrative?.lines ?? []).length;
      res.json({ state: 'empty', saved: false, orgs, prefs: DEFAULT_PREFS, groups: [], tray: Array.from(noSolution), generation, readyCount: orgs.length - noSolution.size, synergyLines });
      return;
    }
    const prefs = prefsFrom(saved.prefs);
    const known = new Set(orgs.map(o => o.memberId));
    const groups: any[] = saved.groups.map(g => ({ ...g, memberIds: g.memberIds.filter(id => known.has(id)) })).filter(g => g.memberIds.length);
    const placed = new Set(groups.flatMap(g => g.memberIds));
    // Anyone new with a pre-note goes to a column of their own, so nobody is
    // silently missing; anyone without one waits in the tray, outside the projects.
    const loose = orgs.filter(o => !placed.has(o.memberId) && !noSolution.has(o.memberId)).map(o => o.memberId);
    if (loose.length) groups.push({ id: `novas-${loose.length}`, title: lang === 'pt' ? 'Ainda sem projeto' : 'Not in a project yet', memberIds: loose });
    const tray = orgs.filter(o => !placed.has(o.memberId) && noSolution.has(o.memberId)).map(o => o.memberId);
    const withText = groups.map(g => {
      const n = narrativeFor(settings, g.memberIds);
      return { ...g, narrative: n && !n.empty ? n : null, narrativeEmpty: !!n?.empty || !writable(g.memberIds, d.prenotes) };
    });
    // What changed since "Gerar": the pre-note's facts, or a reading that no longer matches it.
    const fp = saved.fingerprints ?? {};
    const changed = orgs.filter(o => {
      if (noSolution.has(o.memberId)) return false;
      const was = fp[o.memberId];
      const r = d.reading.get(o.memberId);
      return (saved.generatedAt && was !== d.fingerprints.get(o.memberId)) || (r && !r.current && !o.planLinksPending);
    }).map(o => o.memberId);
    res.json({ state: 'ready', orgs, prefs, groups: withText, tray, changed, generation, generatedAt: saved.generatedAt ?? saved.updatedAt, start: saved.start ?? 'sugestao', saved: true, updatedAt: saved.updatedAt, ...(seesAssessment(req) ? { records: settings?.projectRecords ?? {} } : {}) });
  }));

  /**
   * "Gerar": arrange (from the suggestion under these preferences, or from the
   * synergy report's lines), save, and run the passes once in the background.
   * Only organisations with a pre-note are arranged; the rest wait in the tray.
   */
  app.post('/api/cohort/:coordinatorSlug/preportfolio/generate', wrap(async (req, res) => {
    const cohort = (req as any).cohort as typeof cohorts.$inferSelect;
    const lang = req.body?.lang === 'en' ? 'en' : 'pt';
    const prefs = prefsFrom(req.body?.prefs);
    const start: 'sugestao' | 'sinergias' = req.body?.start === 'sinergias' ? 'sinergias' : 'sugestao';
    const d = await boardData(cohort.id, 'pt');
    const orgs = await portfolioOrgsOf(cohort.id, lang);
    const ready = orgs.filter(o => d.prenotes.get(o.memberId)?.solution);
    let groups: Array<{ id: string; title: string; memberIds: string[] }> = [];
    if (start === 'sinergias') {
      const [rep] = await db.select().from(synergyReports)
        .where(and(eq(synergyReports.cohortId, cohort.id), eq(synergyReports.status, 'done')))
        .orderBy(desc(synergyReports.startedAt)).limit(1);
      const lines: any[] = (rep?.payload as any)?.narrative?.lines ?? [];
      const byName = new Map(ready.map(o => [o.orgName.trim().toLowerCase(), o.memberId]));
      const used = new Set<string>();
      lines.forEach((l, i) => {
        const ids = (l.orgNames ?? []).map((n: string) => byName.get(String(n).trim().toLowerCase())).filter((x: string | undefined): x is string => !!x && !used.has(x));
        ids.forEach((x: string) => used.add(x));
        if (ids.length) groups.push({ id: `l${i + 1}`, title: String(l.namePt ?? '').slice(0, 140), memberIds: ids });
      });
      const rest = ready.filter(o => !used.has(o.memberId));
      if (rest.length) suggestGroups(rest, prefs, lang).forEach((g, i) => groups.push({ id: `s${i + 1}`, title: '', memberIds: g.memberIds }));
    } else {
      groups = suggestGroups(ready, prefs, lang).map((g, i) => ({ id: `s${i + 1}`, title: '', memberIds: g.memberIds }));
    }
    const now = new Date().toISOString();
    const [fresh] = await db.select({ settings: cohorts.settings }).from(cohorts).where(eq(cohorts.id, cohort.id)).limit(1);
    const cur = (fresh?.settings ?? cohort.settings) as CohortSettings;
    // A regeneration keeps what people WROTE: names and Vila Flores's story
    // travel to the new group that shares the most organisations.
    const prev = cur.preportfolio?.groups ?? [];
    const carried = groups.map(g => {
      const best = prev.map(p => ({ p, n: p.memberIds.filter(id => g.memberIds.includes(id)).length })).sort((x, y) => y.n - x.n)[0];
      return best?.n ? { ...g, title: g.title || best.p.title, story: best.p.story, learnings: best.p.learnings, quote: best.p.quote, ...(best.p.destination ? { destination: best.p.destination } : {}), ...(best.p.receiver ? { receiver: best.p.receiver } : {}), ...(best.p.cityContact ? { cityContact: best.p.cityContact } : {}), ...(best.p.projectId ? { projectId: best.p.projectId } : {}) } : g;
    });
    const fingerprints = Object.fromEntries(Array.from(d.fingerprints.entries()));
    await db.update(cohorts).set({ settings: { ...cur, preportfolio: { prefs, groups: carried, updatedAt: now, generatedAt: now, start, fingerprints } } }).where(eq(cohorts.id, cohort.id));
    runPasses(cohort.id, carried.map(g => g.memberIds), ready.map(o => o.memberId), d);
    res.json({ ok: true, groups: carried.length });
  }));

  /** "Atualizar": redo only what changed since "Gerar" — those plan readings, and the narratives of the groups they are in. */
  app.post('/api/cohort/:coordinatorSlug/preportfolio/refresh', wrap(async (req, res) => {
    const cohort = (req as any).cohort as typeof cohorts.$inferSelect;
    const d = await boardData(cohort.id, 'pt');
    const [fresh] = await db.select({ settings: cohorts.settings }).from(cohorts).where(eq(cohorts.id, cohort.id)).limit(1);
    const cur = (fresh?.settings ?? cohort.settings) as CohortSettings;
    const saved = cur.preportfolio;
    if (!saved) { res.status(409).json({ error: 'generate first' }); return; }
    const fp = saved.fingerprints ?? {};
    const changed = new Set(Array.from(d.fingerprints.entries()).filter(([id, h]) => fp[id] !== h || (d.reading.get(id) && !d.reading.get(id)!.current)).map(([id]) => id));
    const groups = saved.groups.filter(g => g.memberIds.some(id => changed.has(id))).map(g => g.memberIds);
    await db.update(cohorts).set({ settings: { ...cur, preportfolio: { ...saved, fingerprints: Object.fromEntries(Array.from(d.fingerprints.entries())), updatedAt: new Date().toISOString() } } }).where(eq(cohorts.id, cohort.id));
    runPasses(cohort.id, groups, Array.from(changed), d);
    res.json({ ok: true, changed: changed.size, groups: groups.length });
  }));

  /** The pre-portfolio, printed: the board's saved arrangement (or the suggestion), one page per project. */
  const suggestedProjects = async (cohort: typeof cohorts.$inferSelect) => {
    const prenotes = new Map<string, ReturnType<typeof buildPrenote>>();
    const orgs = await portfolioOrgsOf(cohort.id, 'pt', prenotes);
    const d = await boardData(cohort.id, 'pt'); // memoised: the same reading
    const saved = (cohort.settings as CohortSettings | null)?.preportfolio;
    const known = new Set(orgs.map(o => o.memberId));
    const groups = saved
      ? saved.groups.map(g => ({ ...g, memberIds: g.memberIds.filter(id => known.has(id)) })).filter(g => g.memberIds.length)
      : suggestGroups(orgs, DEFAULT_PREFS, 'pt').map((g, i) => ({ id: `s${i + 1}`, title: '', memberIds: g.memberIds }));
    const settings = cohort.settings as CohortSettings | null;
    const withText = groups.map(g => {
      const n = narrativeFor(settings, g.memberIds);
      return { ...g, narrative: n && !n.empty ? n : null, textState: n && !n.empty ? textState(settings, d, g.memberIds) : 'ok' as const };
    });
    return { orgs, prenotes, groups: withText };
  };
  const suggestedHtml = async (cohort: typeof cohorts.$inferSelect, s: Awaited<ReturnType<typeof suggestedProjects>>, notes?: Map<string, string[]>) =>
    renderPreportfolioHtml({ cohortName: (cohort as any).name ?? 'Rede', ...s, notes, callsLeftOut: (await boardData(cohort.id, 'pt')).calls.leftOut });

  app.get('/api/cohort/:coordinatorSlug/preportfolio/print', wrap(async (req, res) => {
    const cohort = (req as any).cohort as typeof cohorts.$inferSelect;
    const all = await suggestedProjects(cohort);
    // ?group=<id>: that project's page alone.
    const one = req.query.group ? all.groups.filter(g => g.id === req.query.group) : [];
    // The same name as on the screen, and what the record's own columns cannot say about each organisation.
    const page = await projectPages(cohort, 'pt');
    const shown = (one.length ? one : all.groups).map(g => ({ ...g, title: g.title || page.projects.find(p => p.id === g.id)?.title || '' }));
    const notes = new Map(page.orgs.map(o => [o.memberId, [
      o.nameOnRecord ? `Nome certo, segundo a organização: ${o.orgName}` : '', o.solution?.kind ? `Querem: ${o.solution.label}` : '',
      o.ownBudget?.total ? `Orçamento próprio: R$ ${o.ownBudget.total.toLocaleString('pt-BR')}` : '', o.addressSaid ? `Escreveram que o endereço certo é ${o.addressSaid}` : '', o.urgent ? `Antes de tudo: ${o.urgent.text}` : '', o.awaiting ? `Esperam da coordenação: ${o.awaiting.text}` : '', [...(o.pending ?? []), ...(o.watch ?? []).map(w => w.text)].length ? `A resolver ou conferir antes da obra: ${[...(o.pending ?? []), ...(o.watch ?? []).map(w => w.text)].join(' ')}` : '',
      o.ideaOpen ? `O lugar mudou para ${o.siteName}: a ideia e o que contaram${o.words?.street ? ` (sobre a ${o.words.street})` : ''} ainda precisam ser confirmados para este lugar` : '',
    ].filter(Boolean)]));
    // What they told us worries them, read from everything they said.
    const orgs = all.orgs.map(o => { const x = page.orgs.find(y => y.memberId === o.memberId), w = x?.worries, own = x?.ownBudget?.total; return { ...o, ...(w?.length ? { families: w } : {}), ...(own && o.budget ? { budget: { ...o.budget, low: own, high: own } } : {}) }; });
    const html = await suggestedHtml(cohort, { ...all, orgs, groups: shown }, notes);
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.send(html);
  }));

  /**
   * Layer 3: the narrative for one group of organisations — cached by member
   * set and their facts; computed (Opus, ~17 s) only when missing. The board
   * asks for it once a column settles; a drag never waits on it.
   */
  app.post('/api/cohort/:coordinatorSlug/preportfolio/narrative', wrap(async (req, res) => {
    const cohort = (req as any).cohort as typeof cohorts.$inferSelect;
    const memberIds: string[] = Array.isArray(req.body?.memberIds) ? req.body.memberIds.map(String).slice(0, 12) : [];
    if (!memberIds.length) { res.status(400).json({ error: 'memberIds required' }); return; }
    const d = await boardData(cohort.id, 'pt');
    const ids = memberIds.filter(id => d.orgs.some(o => o.memberId === id));
    if (!ids.length) { res.status(400).json({ error: 'no member belongs to this board' }); return; }
    // No pre-note in the group: nothing to write from, and no model call.
    if (!writable(ids, d.prenotes)) { res.json({ narrative: null, empty: true }); return; }
    const n = await writeNarrative(cohort.id, ids, d);
    res.json({ narrative: n && !n.empty ? n : null, empty: !!n?.empty });
  }));

  /** A suggestion under these preferences — not saved until the board saves it. */
  app.post('/api/cohort/:coordinatorSlug/preportfolio/suggest', wrap(async (req, res) => {
    const cohort = (req as any).cohort as typeof cohorts.$inferSelect;
    const lang = req.body?.lang === 'en' ? 'en' : 'pt';
    const prefs = prefsFrom(req.body?.prefs);
    const orgs = await portfolioOrgsOf(cohort.id, lang);
    res.json({ prefs, groups: suggestGroups(orgs, prefs, lang).map((g, i) => ({ id: `s${i + 1}`, title: '', memberIds: g.memberIds })) });
  }));

  /**
   * "Confirmar arranjo": every group on the board becomes a project — or
   * updates the one it already became — with its members and its name. A
   * group without a name takes its reason. Projects the board no longer has
   * are left alone: archiving is a decision, not a side effect.
   */
  app.post('/api/cohort/:coordinatorSlug/preportfolio/confirm', wrap(async (req, res) => {
    const cohort = (req as any).cohort as typeof cohorts.$inferSelect;
    const saved = (cohort.settings as CohortSettings | null)?.preportfolio;
    if (!saved?.groups.length) { res.status(409).json({ error: 'nothing on the board yet' }); return; }
    const orgs = await portfolioOrgsOf(cohort.id, 'pt');
    const existing = await db.select().from(cohortProjects).where(eq(cohortProjects.cohortId, cohort.id));
    const groups = [];
    let created = 0, updated = 0;
    for (const g of saved.groups) {
      const title = g.title || projectCard(g.memberIds, orgs, 'pt').reason;
      const mine = g.projectId ? existing.find(p => p.id === g.projectId && !p.archivedAt) : undefined;
      if (mine) {
        await db.update(cohortProjects).set({ title, memberIds: g.memberIds }).where(eq(cohortProjects.id, mine.id));
        groups.push({ ...g, projectId: mine.id });
        updated++;
      } else {
        const p = await createCohortProject(cohort, title, g.memberIds);
        groups.push({ ...g, projectId: p.id });
        created++;
      }
    }
    const settings: CohortSettings = { ...(cohort.settings as CohortSettings), preportfolio: { ...saved, groups, updatedAt: new Date().toISOString() } };
    await db.update(cohorts).set({ settings }).where(eq(cohorts.id, cohort.id));
    res.json({ ok: true, created, updated, groups });
  }));

  /** Save the board as it stands. Every member id must be this cohort's; each appears once. */
  app.put('/api/cohort/:coordinatorSlug/preportfolio', wrap(async (req, res) => {
    const cohort = (req as any).cohort as typeof cohorts.$inferSelect;
    const members = await db.select({ id: cohortMembers.id }).from(cohortMembers).where(eq(cohortMembers.cohortId, cohort.id));
    const valid = new Set(members.map(m => m.id));
    const seen = new Set<string>();
    const incoming: any[] = Array.isArray(req.body?.groups) ? req.body.groups : [];
    const prev = new Map(((cohort.settings as CohortSettings | null)?.preportfolio?.groups ?? []).map(g => [g.id, g]));
    const text = (v: unknown, n: number) => String(v ?? '').trim().slice(0, n);
    const groups = incoming.slice(0, 60).map((g, i) => {
      const id = String(g?.id ?? `g${i + 1}`).slice(0, 40);
      return {
        id,
        title: text(g?.title, 140),
        memberIds: (Array.isArray(g?.memberIds) ? g.memberIds.map(String) : [])
          .filter((m: string) => valid.has(m) && !seen.has(m) && (seen.add(m), true)),
        // Vila Flores's part of the page — the story, what was learned, a voice.
        story: text(g?.story, 2000), learnings: text(g?.learnings, 1200), quote: text(g?.quote, 400),
        // What it is being prepared for. A board that does not show it leaves it as it was; null clears it.
        ...(() => { const d = g?.destination === undefined ? prev.get(id)?.destination : destinationOf(g.destination)?.id; return d ? { destination: d } : {}; })(),
        // Who receives, and who to talk to in the city: the same rule.
        ...(() => { const v = g?.receiver === undefined ? prev.get(id)?.receiver : text(g.receiver, 160); return v ? { receiver: v } : {}; })(),
        ...(() => { const v = g?.cityContact === undefined ? prev.get(id)?.cityContact : text(g.cityContact, 200); return v ? { cityContact: v } : {}; })(),
        // The project a confirmed group became — set by /confirm, never by the board.
        ...(prev.get(id)?.projectId ? { projectId: prev.get(id)!.projectId } : {}),
      };
    }).filter(g => g.memberIds.length);
    // Re-read: a narrative may have landed since this request loaded the cohort.
    const [fresh] = await db.select({ settings: cohorts.settings }).from(cohorts).where(eq(cohorts.id, cohort.id)).limit(1);
    const cur = (fresh?.settings ?? cohort.settings) as CohortSettings;
    const settings: CohortSettings = {
      ...cur,
      ...(req.body?.records !== undefined && seesAssessment(req) ? { projectRecords: cleanRecords(req.body.records) } : {}),
      // Keep what "Gerar" recorded (when, from where, the fingerprints): a move is an edit, not a regeneration.
      preportfolio: { ...(cur.preportfolio ?? {}), prefs: prefsFrom(req.body?.prefs), groups, updatedAt: new Date().toISOString() },
    };
    await db.update(cohorts).set({ settings }).where(eq(cohorts.id, cohort.id));
    res.json({ ok: true, groups });
  }));

  // ═══ THE PROJECTS PAGE — one card and one page per project (docs/projects.md → "The Projects page") ═══
  /** Every project — the board's groups, then those made by hand — and what the records say about each organisation. No model runs. */
  /**
   * Reads, in the background, each organisation that said something new since
   * its last reading. Nobody waits: the page shows the record until it lands.
   * A conversation still going on is not read again within ten minutes.
   */
  const readingNow = new Set<string>(), readFailed = new Map<string, number>();
  const readWhatIsNew = async (cohortId: string, have: Record<string, StoredReading>, orgs: Array<{ id: string; orgName: string; orgId: string | null; cboStateId: string; said: string[]; sections: unknown }>): Promise<boolean> => {
    if (process.env.CBO_FAKE_MODEL === '1') return false;
    const due: Array<{ o: (typeof orgs)[number]; key: string; sources: ReturnType<typeof readingSources>; known: string }> = [];
    for (const o of orgs) {
      if (readingNow.has(o.id) || Date.now() - Date.parse(have[o.id]?.at ?? '1970-01-01') < 10 * 60_000) continue;
      const files = (await listDocumentsForScope({ orgId: o.orgId, cboStateId: o.cboStateId })).map(f => ({ filename: f.filename, text: f.fullText || f.summary || '' }));
      const sources = readingSources(o.said, files), known = readingContext(o.sections), key = readingKey(sources, known);
      if (sources.length && have[o.id]?.key !== key && Date.now() - (readFailed.get(o.id) ?? 0) > 10 * 60_000) due.push({ o, key, sources, known });
    }
    for (const x of due) readingNow.add(x.o.id);
    void (async () => {
      const work = async () => { for (let x = due.shift(); x; x = due.shift()) {
        try {
          const read = () => readOrg(x.o.orgName, x.sources, x.known, recordText(x.o.sections));
          // One second try: an answer in the wrong shape is luck, not a verdict on the organisation.
          const found = await read().catch(() => read());
          if (!found) { readFailed.set(x.o.id, Date.now()); continue; }
          const stored: StoredReading = { key: x.key, at: new Date().toISOString(), reading: found };
          await db.update(cohorts).set({ settings: sql`coalesce(${cohorts.settings}, '{}'::jsonb) || jsonb_build_object('projectReadings', coalesce(${cohorts.settings}->'projectReadings', '{}'::jsonb) || jsonb_build_object(${x.o.id}::text, ${JSON.stringify(stored)}::jsonb))` as any }).where(eq(cohorts.id, cohortId));
        } catch (e) { readFailed.set(x.o.id, Date.now()); console.warn(`[org-reader] ${x.o.id}: ${e instanceof Error ? e.message : e}`); } finally { readingNow.delete(x.o.id); }
      } };
      await Promise.all([work(), work(), work()]);
    })();
    return orgs.some(o => readingNow.has(o.id));
  };
  const projectPages = async (cohort: typeof cohorts.$inferSelect, lang: 'pt' | 'en') => {
    const d = await boardData(cohort.id, lang);
    const settings = cohort.settings as CohortSettings | null;
    // The board's fingerprints are taken in Portuguese, whatever this page is read in.
    const inPt = lang === 'pt' ? d : await boardData(cohort.id, 'pt');
    const net: 'pt' | 'en' = settings?.language === 'en' ? 'en' : 'pt', inNet = net === lang ? null : net === 'pt' ? inPt : await boardData(cohort.id, 'en');
    // The pre-notes the board memoised are the ones the cards read; the joint unit replaced its members' there.
    const members = await db.select().from(cohortMembers).where(eq(cohortMembers.cohortId, cohort.id));
    const consent = settings?.projectConsent ?? {}, noted = settings?.projectNoted ?? {};
    // The same request can carry one amount in its document and another in its spreadsheet: both are said.
    const elsewhere = new Map<string, number>();
    for (const callId of Array.from(new Set(d.calls.notes.map(n => n.callId)))) {
      const call = await callOf(cohort.id, callId);
      const o = call?.reading ? await overviewOf(cohort, call, lang).catch(() => null) : null;
      for (const p of o?.projects ?? []) {
        const other = p.memberId && p.asked ? p.money.find(x => x.how === 'summed' && (x.amount > p.asked!.high * 1.02 || x.amount < p.asked!.low * 0.98)) : undefined;
        if (other) elsewhere.set(`${callId}|${p.memberId}`, other.amount);
      }
    }
    // What each organisation typed or said, to know which accounts are its exact words.
    const said = new Map<string, string[]>(), sids = members.map(m => m.cboStateId).filter((x): x is string => !!x);
    if (sids.length) for (const x of await db.select({ id: cboMessages.cboStateId, content: cboMessages.content }).from(cboMessages).where(and(inArray(cboMessages.cboStateId, sids), eq(cboMessages.role, 'user'))).orderBy(cboMessages.position)) said.set(x.id, [...(said.get(x.id) ?? []), x.content]);
    const readings = settings?.projectReadings ?? {};
    const reading = await readWhatIsNew(cohort.id, readings, members.filter(m => d.own.has(m.id)).map(m => ({ id: m.id, orgName: d.own.get(m.id)!.org.orgName, orgId: m.orgId, cboStateId: m.cboStateId!, said: said.get(m.cboStateId!) ?? [], sections: d.own.get(m.id)!.sections })));
    const orgs: OrgFacts[] = members.filter(m => d.own.has(m.id)).map(m => {
      const { org, sections } = d.own.get(m.id)!;
      const facts = (lng: 'pt' | 'en', o: typeof org, prenote: typeof d.ownPrenotes extends Map<string, infer V> ? V | undefined : never) => orgFacts({ said: said.get(m.cboStateId!) ?? [], reading: readings[m.id]?.reading, org: o, sections, prenote, calls: notesFor(d.calls, [m.id]), elsewhere, consent: consent[m.id] ?? null, noted: noted[m.id], net: settings?.language === 'en' ? 'en' : 'pt', phase: Number(getCboState(m.cboStateId!)?.phase ?? m.snapshotPhase ?? 0), lang: lng });
      const own = facts(lang, org, d.ownPrenotes.get(m.id)), other = inNet?.own.get(m.id);
      return other ? { ...own, inNet: facts(net, other.org, inNet!.ownPrenotes.get(m.id)) } : own;
    });
    // One name per organisation on the page: the one they said is right.
    const nameOf = new Map(orgs.map(o => [o.memberId, o.orgName])), fromRecord = new Map(d.orgs.map(o => [o.orgName, nameOf.get(o.memberId) ?? o.orgName]));
    const known = new Set(orgs.map(o => o.memberId));
    const made = (await db.select().from(cohortProjects).where(eq(cohortProjects.cohortId, cohort.id)).orderBy(desc(cohortProjects.createdAt))).filter(p => !p.archivedAt);
    const units = new Map(d.orgs.filter(o => o.unit?.kind === 'joint').map(o => [o.memberId, o]));
    const view = (id: string, from: 'board' | 'made', ids: string[], own: string, projectId?: string): ProjectGroup => {
      const present = ids.filter(x => d.orgs.some(o => o.memberId === x));
      const card = projectCard(present, d.orgs, lang);
      const n = narrativeFor(settings, ids);
      const joint = ids.length === 1 || from === 'made' ? ids.map(x => units.get(x)).find(o => o && o.unit?.kind === 'joint' && (from === 'board' || o.unit.projectId === id)) : undefined;
      const memberIds = Array.from(new Set(ids.flatMap(x => { const u = units.get(x)?.unit; return u?.kind === 'joint' ? u.memberIds : [x]; }))).filter(x => known.has(x));
      const theirs = memberIds.map(x => orgs.find(o => o.memberId === x)!);
      const text = n && !n.empty ? n : null, fresh = text && textState(settings, inPt, ids) === 'ok' ? text : null;
      return {
        id, from, ...(projectId ? { projectId } : {}), memberIds,
        title: own || (fresh?.title && theirs.length === 1 && theirs.every(o => o.solution?.confirmed && !o.solution.noted && !o.solution.wants && !o.ideaOpen) ? fresh.title : suggestedName(theirs, lang)), suggested: !own,
        why: fresh?.why || card.reason, gains: fresh?.synergies ?? [], cautions: fresh?.cautions ?? [], ...(text && !fresh ? { oldText: true } : {}), ...(Object.values(NOTHING_SHARED).includes(card.reason) ? { loose: true } : {}),
        ...(joint ? { joint: { label: joint.solutionLabel ?? '', budget: joint.budget } } : {}),
        // Between quotation marks goes only what a city plan says: our own notes on an initiative are not a quote.
        plans: card.planLinks.filter(l => l.kind === 'plano' && !/pesquisa OEF|a confirmar/i.test(l.passage)).map(l => ({ orgName: fromRecord.get(l.orgName) ?? l.orgName, title: `${planName(l.title)}${lang === 'pt' && (l.passage.match(/\b(the|and|of|with)\b/g) ?? []).length > 2 ? ' (original em inglês)' : ''}`, passage: l.passage.replace(/\s+/g, ' ').trim() })),
        census: censusByPlace(present.map(x => ({ ...d.orgs.find(o => o.memberId === x)!, orgName: nameOf.get(x) ?? d.orgs.find(o => o.memberId === x)!.orgName })), card.census, card.censusLine, lang),
      };
    };
    const saved = settings?.preportfolio?.groups ?? [];
    const groups = saved.filter(g => g.memberIds.some(id => known.has(id)))
      .map(g => view(g.id, 'board', g.memberIds.filter(id => known.has(id)), g.title || made.find(p => p.id === g.projectId)?.title || '', made.some(p => p.id === g.projectId) ? g.projectId : undefined));
    const onBoard = new Set(saved.map(g => g.projectId).filter(Boolean));
    groups.push(...made.filter(p => !onBoard.has(p.id) && p.memberIds.some(id => known.has(id))).map(p => view(p.id, 'made', p.memberIds.filter(id => known.has(id)), p.title, p.id)));
    const placed = new Set(groups.flatMap(g => g.memberIds));
    return { projects: groups, orgs, alone: orgs.filter(o => !placed.has(o.memberId)).map(o => o.memberId), running: !!genProgress.get(cohort.id)?.running || reading, language: settings?.language ?? 'pt' };
  };
  app.get('/api/cohort/:coordinatorSlug/project-pages', wrap(async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json(await projectPages((req as any).cohort, req.query.lang === 'en' ? 'en' : 'pt'));
  }));
  // ═══ FIND OPPORTUNITIES — other money for what the groups already want (docs/opportunities.md) ═══
  const today = () => new Date(Date.now() - 3 * 3_600_000).toISOString().slice(0, 10); // Porto Alegre
  const putSetting = (cohortId: string, key: string, value: unknown) => db.update(cohorts).set({ settings: sql`coalesce(${cohorts.settings}, '{}'::jsonb) || jsonb_build_object(${key}::text, coalesce(${cohorts.settings}->${key}::text, '{}'::jsonb) || ${JSON.stringify(value)}::jsonb)` as any }).where(eq(cohorts.id, cohortId));
  /** A look takes minutes. One that began longer ago than this died with its server. */
  const LOOK_ALIVE = 40 * 60_000;
  const looking = (s: CohortSettings | null | undefined) => !!s?.opportunities?.startedAt && Date.now() - Date.parse(s.opportunities.startedAt) < LOOK_ALIVE;
  /** Starts a look unless one is running, on any server. True when one is running after this. */
  const startLook = async (cohort: typeof cohorts.$inferSelect): Promise<boolean> => {
    const now = new Date().toISOString(), before = new Date(Date.now() - LOOK_ALIVE).toISOString();
    const [mine] = await db.update(cohorts).set({ settings: sql`coalesce(${cohorts.settings}, '{}'::jsonb) || jsonb_build_object('opportunities', coalesce(${cohorts.settings}->'opportunities', '{}'::jsonb) || jsonb_build_object('startedAt', ${now}::text, 'failedAt', null))` as any })
      .where(and(eq(cohorts.id, cohort.id), sql`coalesce(${cohorts.settings}->'opportunities'->>'startedAt', '') < ${before}`)).returning({ id: cohorts.id });
    if (!mine) return true;
    void (async () => {
      try {
        const { orgs } = await projectPages(cohort, 'pt');
        const states = new Map((await boardData(cohort.id, 'pt')).own);
        const sheets = orgs.map((o, i) => orgSheet(o, states.get(o.memberId)?.sections, i)).filter(x => x.facts.length > 2);
        if (!sheets.length) throw new Error('no group has told anything yet');
        const last = (cohort.settings as CohortSettings | null)?.opportunities?.look;
        const found = await look(sheets, (last?.findings ?? []).map(f => ({ url: f.call.url, title: f.call.title })), today(), process.env.CBO_FAKE_MODEL === '1' ? fakeSteps : liveSteps);
        await putSetting(cohort.id, 'opportunities', { look: found, startedAt: null, failedAt: null });
      } catch (e) {
        console.warn(`[opportunities] ${cohort.id}: ${e instanceof Error ? e.message : e}`);
        await putSetting(cohort.id, 'opportunities', { startedAt: null, failedAt: new Date().toISOString() }).catch(() => {});
      }
    })();
    return true;
  };
  app.get('/api/cohort/:coordinatorSlug/opportunities', wrap(async (req, res) => {
    const cohort = (req as any).cohort as typeof cohorts.$inferSelect, s = cohort.settings as CohortSettings | null, o = s?.opportunities;
    res.setHeader('Cache-Control', 'no-store');
    // The platform looks again by itself a month after the last look, when somebody opens the page. The first look is somebody's choice.
    let running = looking(s);
    if (!running && o?.look && canLook() && daysLeft(today(), o.look.at.slice(0, 10)) > 30 && Date.now() - Date.parse(o.failedAt ?? '1970-01-01') > 86_400_000) running = await startLook(cohort);
    res.json({ ...opportunitiesView(o?.look, s?.opportunityDecisions ?? {}, today(), req.query.lang === 'en' ? 'en' : 'pt', { running, failed: !running && !!o?.failedAt }), can: canLook() });
  }));
  app.post('/api/cohort/:coordinatorSlug/opportunities/look', wrap(async (req, res) => {
    if (!canLook()) { res.status(503).json({ error: 'no model here' }); return; }
    const cohort = (req as any).cohort as typeof cohorts.$inferSelect, last = (cohort.settings as CohortSettings | null)?.opportunities?.look;
    // Pages of funders do not change in a day, and each look costs money.
    if (last && Date.now() - Date.parse(last.at) < 24 * 3_600_000) { res.status(429).json({ error: 'looked today' }); return; }
    res.status(202).json({ running: await startLook(cohort) });
  }));
  /** The coordination's decision about one call; null takes it back. Nothing is sent to anybody. */
  app.put('/api/cohort/:coordinatorSlug/opportunities/:callId/decision', wrap(async (req, res) => {
    const cohort = (req as any).cohort as typeof cohorts.$inferSelect, id = req.params.callId, is = req.body?.is;
    if (!(cohort.settings as CohortSettings | null)?.opportunities?.look?.findings.some(f => f.call.id === id)) { res.status(404).json({ error: 'call not found' }); return; }
    if (is === null) await db.update(cohorts).set({ settings: sql`${cohorts.settings} #- array['opportunityDecisions', ${id}::text]` as any }).where(eq(cohorts.id, cohort.id));
    else if (is === 'going' || is === 'aside') { const c = reqCoordinator(req); await putSetting(cohort.id, 'opportunityDecisions', { [id]: { is, by: c?.name || c?.email || '', at: new Date().toISOString() } }); }
    else { res.status(400).json({ error: 'going, aside or null' }); return; }
    res.json({ ok: true });
  }));

  /** ?for=group: the sheet that goes back to them. Otherwise the text for a funder or the city. */
  app.get('/api/cohort/:coordinatorSlug/project-pages/:projectId/print', wrap(async (req, res) => {
    const lang = req.query.lang === 'en' ? 'en' : 'pt';
    const all = await projectPages((req as any).cohort, lang);
    const g = all.projects.find(p => p.id === req.params.projectId);
    if (!g) { res.status(404).send('Not found'); return; }
    const one = req.query.member ? String(req.query.member) : null;
    const orgs = g.memberIds.map(id => all.orgs.find(o => o.memberId === id)!).filter(o => !one || o.memberId === one);
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.send(req.query.for === 'group' ? groupSheetHtml(g, orgs, lang) : draftHtml(g, orgs, lang));
  }));
  /**
   * An organisation said its project may be shown to funders and the city: asked once, one yes for everything.
   */
  app.put('/api/cohort/:coordinatorSlug/project-consent/:memberId', wrap(async (req, res) => {
    const cohort = (req as any).cohort as typeof cohorts.$inferSelect;
    const [member] = await db.select({ id: cohortMembers.id }).from(cohortMembers).where(and(eq(cohortMembers.id, req.params.memberId), eq(cohortMembers.cohortId, cohort.id))).limit(1);
    if (!member) { res.status(404).json({ error: 'member not found' }); return; }
    const c = reqCoordinator(req);
    const consent: OrgConsent = { ok: req.body?.ok === true, by: c?.name || c?.email || '', at: new Date().toISOString() };
    // ⚠️ This organisation's key only, in one statement: two people recording at once must not undo each other.
    await db.update(cohorts).set({ settings: sql`coalesce(${cohorts.settings}, '{}'::jsonb) || jsonb_build_object('projectConsent', coalesce(${cohorts.settings}->'projectConsent', '{}'::jsonb) || jsonb_build_object(${member.id}::text, ${JSON.stringify(consent)}::jsonb))` as any }).where(eq(cohorts.id, cohort.id));
    res.json({ consent });
  }));
  /** What an organisation answered to one question, as the coordination noted it on the project's page. `answer: null` takes the note back. */
  app.put('/api/cohort/:coordinatorSlug/project-noted/:memberId/:question', wrap(async (req, res) => {
    const cohort = (req as any).cohort as typeof cohorts.$inferSelect;
    const [member] = await db.select({ id: cohortMembers.id }).from(cohortMembers).where(and(eq(cohortMembers.id, req.params.memberId), eq(cohortMembers.cohortId, cohort.id))).limit(1);
    if (!member) { res.status(404).json({ error: 'member not found' }); return; }
    const q = req.params.question;
    if (!NOTABLE.includes(q as QuestionId)) { res.status(400).json({ error: 'unknown question' }); return; }
    const str = (v: unknown, max: number) => String(v ?? '').trim().slice(0, max);
    const answer = req.body?.answer, words = str(req.body?.words, 400), about = str(req.body?.about, 80), pick = str(req.body?.pick, 80);
    if (pick && !getSolution(pick)) { res.status(400).json({ error: 'unknown solution' }); return; }
    if (answer !== null && !['yes', 'other', 'said', 'unsure'].includes(answer)) { res.status(400).json({ error: 'unknown answer' }); return; }
    if ((answer === 'other' || answer === 'said') && !words && !pick) { res.status(400).json({ error: 'what they said is required' }); return; }
    const c = reqCoordinator(req);
    const note: NotedAnswer | null = answer === null ? null : { answer, words, who: str(req.body?.who, 80), ...(about ? { about } : {}), ...(pick ? { pick } : {}), by: c?.name || c?.email || '', at: new Date().toISOString() };
    const mine = sql`coalesce(${cohorts.settings}->'projectNoted'->${member.id}::text, '{}'::jsonb)`;
    const next = note ? sql`${mine} || jsonb_build_object(${q}::text, ${JSON.stringify(note)}::jsonb)` : sql`${mine} - ${q}::text`;
    await db.update(cohorts).set({ settings: sql`coalesce(${cohorts.settings}, '{}'::jsonb) || jsonb_build_object('projectNoted', coalesce(${cohorts.settings}->'projectNoted', '{}'::jsonb) || jsonb_build_object(${member.id}::text, ${next}))` as any }).where(eq(cohorts.id, cohort.id));
    res.json({ note });
  }));

  app.get('/api/cohort/:coordinatorSlug/projects', wrap(async (req, res) => {
    const cohort = (req as any).cohort;
    const rows = await db.select().from(cohortProjects).where(eq(cohortProjects.cohortId, cohort.id)).orderBy(desc(cohortProjects.createdAt));
    res.json({ projects: rows.map(projectView) });
  }));

  /**
   * A project and its shared session, created together so the link always
   * resolves — no snapshot dance, no "first opener creates it" race. Used by
   * the board's "Novo projeto" and by the pre-portfolio's "Confirmar arranjo".
   */
  const createCohortProject = async (cohort: typeof cohorts.$inferSelect, title: string, memberIds: string[]) => {
    const state = createEmptyCboState('porto-alegre');
    state.orgName = title;
    state.phase = 3;
    state.metadata.language = ((cohort.settings as CohortSettings | null)?.language ?? 'pt');
    setCboState(state.id, state);
    const [project] = await db.insert(cohortProjects).values({
      cohortId: cohort.id,
      title,
      capabilityToken: slug(),
      cboStateId: state.id,
      memberIds,
    }).returning();
    // The discriminator, written after the row exists so the id is real.
    state.metadata.project = { id: project.id, cohortId: cohort.id };
    setCboState(state.id, state);
    debouncedPersist(state.id);
    return project;
  };

  app.post('/api/cohort/:coordinatorSlug/projects', wrap(async (req, res) => {
    const cohort = (req as any).cohort;
    const title = String(req.body?.title ?? '').trim().slice(0, 140);
    const memberIds: string[] = Array.isArray(req.body?.memberIds) ? req.body.memberIds.map(String) : [];
    if (!title) { res.status(400).json({ error: 'title is required' }); return; }
    if (!memberIds.length) { res.status(400).json({ error: 'at least one member is required' }); return; }
    // Only this cohort's members, in the order given.
    const rows = await db.select({ id: cohortMembers.id }).from(cohortMembers)
      .where(and(eq(cohortMembers.cohortId, cohort.id), inArray(cohortMembers.id, memberIds)));
    const known = new Set(rows.map(r => r.id));
    const kept = memberIds.filter(id => known.has(id));
    if (!kept.length) { res.status(400).json({ error: 'no member belongs to this cohort' }); return; }

    const project = await createCohortProject(cohort, title, kept);
    res.json({ project: projectView(project) });
  }));

  app.patch('/api/cohort/:coordinatorSlug/projects/:projectId', wrap(async (req, res) => {
    const cohort = (req as any).cohort;
    const [project] = await db.select().from(cohortProjects)
      .where(and(eq(cohortProjects.id, req.params.projectId), eq(cohortProjects.cohortId, cohort.id))).limit(1);
    if (!project) { res.status(404).json({ error: 'project not found' }); return; }
    const patch: Partial<typeof cohortProjects.$inferInsert> = {};
    if (typeof req.body?.title === 'string' && req.body.title.trim()) patch.title = req.body.title.trim().slice(0, 140);
    if (Array.isArray(req.body?.memberIds)) {
      const ids = req.body.memberIds.map(String);
      const rows = await db.select({ id: cohortMembers.id }).from(cohortMembers)
        .where(and(eq(cohortMembers.cohortId, cohort.id), inArray(cohortMembers.id, ids.length ? ids : ['-'])));
      const known = new Set(rows.map(r => r.id));
      patch.memberIds = ids.filter((id: string) => known.has(id));
    }
    if (req.body?.archived === true) patch.archivedAt = new Date();
    if (req.body?.archived === false) patch.archivedAt = null;
    const [updated] = await db.update(cohortProjects).set(patch).where(eq(cohortProjects.id, project.id)).returning();
    // The session's title follows the project's.
    if (patch.title) {
      const st = getCboState(project.cboStateId) ?? (await loadCboFromDb(project.cboStateId))?.state ?? null;
      if (st) { st.orgName = patch.title; setCboState(st.id, st); debouncedPersist(st.id); }
    }
    res.json({ project: projectView(updated) });
  }));

  app.delete('/api/cohort/:coordinatorSlug/projects/:projectId', wrap(async (req, res) => {
    const cohort = (req as any).cohort;
    const deleted = await db.delete(cohortProjects)
      .where(and(eq(cohortProjects.id, req.params.projectId), eq(cohortProjects.cohortId, cohort.id))).returning();
    if (!deleted.length) { res.status(404).json({ error: 'project not found' }); return; }
    // The session row stays (a transcript is a record); the link no longer resolves.
    res.json({ ok: true });
  }));

  // ⚠️ These routes are keyed by the cohort's id, not its slug, so the
  // :coordinatorSlug guard never ran for them: any signed-in coordinator who
  // held another network's id could read its report or start a run. Same check,
  // applied here.
  const ownCohort: RequestHandler = (req, res, next) => {
    if (!mayAccessCohort(req, req.params.cohortId)) { res.status(403).json({ error: 'forbidden' }); return; }
    next();
  };

  /**
   * The reports already generated, newest first. Every run was always kept in
   * `synergy_reports`; only the last one could be opened, so running the report
   * again after a meeting lost the page the meeting had been planned from.
   */
  app.get('/api/cohort/:cohortId/synergies/history', ownCohort, wrap(async (req, res) => {
    const rows = await db
      .select()
      .from(synergyReports)
      .where(and(eq(synergyReports.cohortId, req.params.cohortId), eq(synergyReports.status, 'done')))
      .orderBy(desc(synergyReports.startedAt))
      .limit(SYNERGY_HISTORY);
    res.json({
      reports: rows.filter(r => r.payload).map(r => {
        const p = r.payload as any;
        return {
          id: r.id,
          finishedAt: r.finishedAt ?? r.startedAt,
          organisations: p.analysis?.members?.length ?? 0,
          groups: p.analysis?.groups?.length ?? 0,
          lines: p.narrative?.lines?.length ?? 0,
          // What the coordination added to that run, when it added anything.
          files: (p.inputs?.files ?? []).map((f: any) => ({ name: String(f.name ?? ''), use: String(f.use ?? '') })),
          // What that run was asked to focus on — empty for a full report.
          focus: Array.isArray(p.request?.focus) && p.request.focus.length < ALL_FOCUS.length
            ? SYNERGY_FOCUS.filter(f => p.request.focus.includes(f.id)).map(f => ({ pt: f.pt, en: f.en })) : [],
          note: typeof p.request?.note === 'string' ? p.request.note : null,
        };
      }),
    });
  }));

  /** What the calls' projects look like now beside what the last report read: how many changed, and what is still left out. */
  const callsSince = async (cohortId: string, read: CallCross | null) => {
    const ctx = await boardData(cohortId, 'pt').then(d => d.calls).catch(() => null);
    if (!ctx) return null;
    return { changed: changedSince(read?.marks ?? {}, ctx), leftOut: ctx.leftOut.map(x => ({ ...x, reason: PENDING_PT[x.why] })) };
  };

  app.get('/api/cohort/:cohortId/synergies', ownCohort, wrap(async (req, res) => {
    const latest = await reapStaleRun(req.params.cohortId);
    if (!latest) return res.json({ report: null, calls: await callsSince(req.params.cohortId, null) });
    const done = latest.status === 'done'
      ? latest
      : (await db
          .select()
          .from(synergyReports)
          .where(and(eq(synergyReports.cohortId, req.params.cohortId), eq(synergyReports.status, 'done')))
          .orderBy(desc(synergyReports.startedAt))
          .limit(1))[0];
    res.json({
      id: latest.id,
      status: latest.status,
      error: latest.error,
      startedAt: latest.startedAt,
      finishedAt: done?.finishedAt ?? latest.finishedAt,
      report: done?.payload ?? null,
      /** True when the payload below is an earlier run than the status above. */
      stale: !!done && done.id !== latest.id,
      calls: await callsSince(req.params.cohortId, (done?.payload as any)?.calls ?? null),
    });
  }));

  /** The latest report (or one earlier run, always of THIS cohort) as a page. Null when there is none. */
  const synergyPage = async (req: Request, cohortId: string, wanted: string | null): Promise<{ html: string; at: Date | null } | null> => {
    const [row] = await db
      .select()
      .from(synergyReports)
      .where(and(eq(synergyReports.cohortId, cohortId), eq(synergyReports.status, 'done'), ...(wanted ? [eq(synergyReports.id, wanted)] : [])))
      .orderBy(desc(synergyReports.startedAt))
      .limit(1);
    if (!row?.payload) return null;
    const [cohort] = await db.select().from(cohorts).where(eq(cohorts.id, cohortId)).limit(1);
    // The assessment is read NOW, from the live records — not stored in the
    // report, which stays the snapshot it was.
    const assessOrgs = seesAssessment(req) ? await assessedOrgsOf(cohortId, 'pt').catch(err => { console.error('[assessment] not added to the report:', err?.message || err); return null; }) : null;
    return { at: row.finishedAt ?? null, html: renderSynergyHtml(row.payload as any, cohort?.name ?? 'a Rede', assessOrgs && withRecords(assessOrgs, (cohort?.settings as CohortSettings | null)?.projectRecords)) };
  };

  /** The same report as a printable document, for the in-person meeting. `?id=` opens an earlier run. */
  app.get('/api/cohort/:cohortId/synergies/print', ownCohort, wrap(async (req, res) => {
    const page = await synergyPage(req, req.params.cohortId, typeof req.query.id === 'string' && req.query.id ? req.query.id : null);
    if (!page) return res.status(404).send('Nenhum relatório gerado ainda.');
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.send(page.html);
  }));

  /**
   * The cross of the latest report (or of `?id=`) as a spreadsheet — the same
   * counted data as the printed sections, for the coordination to keep working
   * on. 404 when that report had no confirmed table in it.
   */
  app.get('/api/cohort/:cohortId/synergies/cross.xlsx', ownCohort, wrap(async (req, res) => {
    const wanted = typeof req.query.id === 'string' && req.query.id ? req.query.id : null;
    const [row] = await db
      .select()
      .from(synergyReports)
      .where(and(eq(synergyReports.cohortId, req.params.cohortId), eq(synergyReports.status, 'done'), ...(wanted ? [eq(synergyReports.id, wanted)] : [])))
      .orderBy(desc(synergyReports.startedAt))
      .limit(1);
    const outside = (row?.payload as any)?.outside ?? null;
    if (!outside) { res.status(404).json({ error: 'this report has no table of the coordination in it' }); return; }
    const day = new Date((row!.finishedAt ?? row!.startedAt ?? new Date()) as any).toISOString().slice(0, 10);
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="cruzamento-de-solucoes-${day}.xlsx"`);
    res.send(await buildCrossWorkbook(outside));
  }));

  app.post('/api/cohort/:cohortId/synergies', ownCohort, wrap(async (req, res) => {
    // One pass at a time. A double-tap on a slow connection used to start two
    // model calls over the same records and leave the loser `running` forever.
    const inFlight = await reapStaleRun(req.params.cohortId);
    if (inFlight?.status === 'running') {
      res.status(202).json({ id: inFlight.id, status: 'running', alreadyRunning: true });
      return;
    }
    const rows = await db
      .select()
      .from(cohortMembers)
      .where(eq(cohortMembers.cohortId, req.params.cohortId));
    const withDocs = await attachDocCounts(rows as any);
    const enriched = await attachDerivedSections(withDocs as any);

    // ⚠️ The documents themselves, not their filenames. This pass was handed
    // `docPreview.filenames` — a list of names, with no summary and no text —
    // while its own prompt asks it to notice two organisations proposing the
    // same thing. A Teia Sprint proposal is exactly that artefact, and the pass
    // could see that one existed and nothing of what it said.
    // See docs/context-first.md.
    const docsByMember = new Map<string, Array<{ filename: string; purpose: string | null; summary: string | null; fullText: string | null }>>();
    await Promise.all(
      (enriched as any[])
        .filter(m => !m.excludeFromPortfolio)
        .map(async m => {
          try {
            const rows = await listDocumentsForScope({ orgId: m.orgId, cboStateId: m.cboStateId });
            docsByMember.set(m.id, rows.map((d: any) => ({
              filename: d.filename,
              purpose: d.purpose ?? null,
              summary: d.summary ?? null,
              fullText: d.fullText ?? null,
            })));
          } catch {
            // A document store that will not answer costs this pass one input,
            // never the whole report.
          }
        }),
    );

    const members = (enriched as any[])
      // The test organisation stays on the roster and out of the analysis.
      .filter(m => !m.excludeFromPortfolio)
      .map(m => {
        const s = m.synergy ?? {};
        return {
          id: m.id,
          orgName: m.orgName,
          bairro: m.w2?.bairro ?? m.neighborhood ?? null,
          siteName: s.siteName ?? null,
          hasSite: !!s.hasSite,
          tenure: s.tenure ?? null,
          currentUse: s.currentUse ?? null,
          // ⚠️ Hand-assembled, so every new fact on SynergyFacts has to be added
          // here too — a spread would carry whatever lands on that type next
          // across an organisation boundary, and this list crosses one.
          photoNotesPt: s.photoNotesPt ?? [],
          cityMapPt: s.cityMapPt ?? [],
          censusPt: s.censusPt ?? [],
          worry: m.w2?.worry ?? null,
          familias: s.familias ?? [],
          solutions: s.solutions ?? [],
          roles: s.roles ?? [],
          priorCollaboration: m.w2?.priorCollaboration ?? null,
          priorCollaborationDetail: s.priorCollaborationDetail ?? null,
          nbsExperience: s.nbsExperience ?? null,
          fundingScale: s.fundingScale ?? null,
          biggestBudget: s.biggestBudget ?? null,
          maturityScore: m.snapshotMaturityScore ?? 0,
          verdict: m.w3?.state ?? null,
          studyNeeds: s.studyNeeds ?? [],
          bodies: s.bodies ?? [],
          docCount: m.documentCount ?? 0,
          ownWords: s.ownWords ?? { story: null, whyHere: null, baseline: null, dug: [], detail: null },
          areaM2: s.areaM2 ?? null,
          correctionsPt: s.correctionsPt ?? null,
          docs: docsByMember.get(m.id)
            ?? (m.docPreview?.filenames ?? []).map((filename: string) => ({
              filename, purpose: null, summary: null, fullText: null,
            })),
          approvalInstruments: s.approvalInstruments ?? [],
          fundingOpen: s.fundingOpen ?? [],
          fundingBlocked: s.fundingBlocked ?? [],
          // What they tested and said about it, their criteria, their files — and the
          // coordination's reading. `tested` and `technicalNote` were on the type and
          // printed by the prompt, and never copied here: the report never saw them.
          ...synergyExtrasFrom(m.synergy),
          // "Started" means a real answer exists, not that a row does. Three of
          // the ten in the hand-written report had an invite and nothing else.
          started: (m.derivedSectionsComplete ?? 0) > 0,
        };
      });

    // A row first, so the coordinator can close the tab. The pass takes tens of
    // seconds over ten organisations' full records, and a button that holds a
    // request open for a minute is a button that fails on the venue wifi.
    // ── The second input: what the coordination added about the network ────
    // (docs/synergy-outside-documents.md). Every file is in unless the request
    // names which. A confirmed table is COUNTED here, before any model runs;
    // the rest is text the narrative may read. Wrapped: a file that will not
    // load costs the report its new sections, never the report.
    let extras: Parameters<typeof buildSynergyReport>[1] = {};
    try {
      const [cohortRow] = await db.select({ settings: cohorts.settings }).from(cohorts).where(eq(cohorts.id, req.params.cohortId)).limit(1);
      const entries = ((cohortRow?.settings ?? {}) as CohortSettings).networkFiles ?? {};
      const wanted: string[] | null = Array.isArray(req.body?.fileIds) ? req.body.fileIds.map(String) : null;
      const netDocs = (await listDocumentsForScope({ orgId: networkScope(req.params.cohortId) })).filter(d => !wanted || wanted.includes(d.id));
      if (netDocs.length) {
        // Newest confirmed table wins; one cross per report.
        const tableDoc = netDocs.find(d => entries[d.id]?.table?.confirmedAt) ?? null;
        const included = (enriched as any[]).filter(m => !m.excludeFromPortfolio);
        const sides: PlatformSide[] = included.map(m => {
          const s = m.synergy ?? {};
          const i = interestOf({ solutions: s.solutions ?? [], tested: s.tested ?? [] });
          const at = m.site && m.site.kind !== 'zone' && Array.isArray(m.site.coordinates) ? m.site.coordinates : null;
          const hazard: PlatformSide['hazard'] = {};
          if (at) for (const h of hazardAtPin(Number(at[0]), Number(at[1]))) hazard[h.hazard as Hazard3] = { level: h.level, pt: h.pt };
          const cota = ((s.cityMapPt ?? []) as string[]).map(l => /cota de ([\d,.]+) m do Gua[ií]ba/.exec(l)?.[1]).find(Boolean);
          return {
            memberId: m.id, orgName: m.orgName, bairro: m.w2?.bairro ?? m.neighborhood ?? null,
            kept: i.kept, considering: i.considering, discarded: i.discarded,
            visit: m.w3?.visit?.solutionId ?? null,
            hazard, guaibaCotaM: cota ? Number(cota.replace(',', '.')) : null,
            started: (m.derivedSectionsComplete ?? 0) > 0,
          };
        });
        const day = (d: any) => (d.createdAt ? new Date(d.createdAt).toISOString().slice(0, 10) : null);
        const inputs: SynergyInputs = {
          files: netDocs.map(d => ({ name: d.filename, date: day(d), use: d.id === tableDoc?.id ? 'table' as const : entries[d.id]?.table && !entries[d.id]!.table!.confirmedAt ? 'unconfirmed' as const : 'context' as const })),
        };
        extras = {
          outside: tableDoc ? crossAnalysis(entries[tableDoc.id].table!, sides, { name: tableDoc.filename, date: day(tableDoc) }) : null,
          contextDocs: netDocs.filter(d => d.id !== tableDoc?.id && d.fullText).map(d => ({ filename: d.filename, text: d.fullText! })),
          inputs,
        };
      }
    } catch (err: any) {
      console.error(`[synergy] ${req.params.cohortId}: the coordination's files could not be read — report runs without them:`, err?.message || err);
    }

    // The projects of funding applications the coordination confirmed (shared/call-context.ts). Only organisations in
    // this report; the rest of what the files hold is named in it as left out.
    try {
      const { calls, platform } = await boardData(req.params.cohortId, 'pt');
      const inReport = new Set(members.map(m => m.id));
      extras = { ...extras, estimates: platform.filter(p => p.solutionLabel && inReport.has(p.memberId)).map(p => ({ memberId: p.memberId, solution: p.solutionLabel!, range: p.budget && p.budget.high > 0 ? p.budget : null })) };
      if (calls.notes.length || calls.leftOut.length) extras = { ...extras, calls: { ...calls, notes: calls.notes.filter(n => inReport.has(n.memberId)) } };
    } catch (err: any) {
      console.error(`[synergy] ${req.params.cohortId}: the calls' projects could not be read — report runs without them:`, err?.message || err);
    }
    extras = { ...extras, request: settleRequest(synergyRequestFrom(req.body), !!extras.outside) };

    const [row] = await db
      .insert(synergyReports)
      .values({ cohortId: req.params.cohortId, status: 'running', requestedBy: (req as any).coordinator?.id ?? null })
      .returning();
    res.status(202).json({ id: row.id, status: 'running' });

    // Deliberately after the response. Nothing waits on it, and a failure is
    // recorded rather than thrown into a closed socket.
    void (async () => {
      try {
        const report = await buildSynergyReport(members, extras);
        await db.update(synergyReports)
          .set({ status: 'done', payload: report as any, finishedAt: new Date() })
          .where(eq(synergyReports.id, row.id));
        console.log(`[synergy] ${req.params.cohortId}: ${report.analysis.groups.length} grouping(s), ${report.narrative?.lines.length ?? 0} line(s)${report.narrativeReason ? ` — ${report.narrativeReason}` : ''}`);
      } catch (err: any) {
        console.error(`[synergy] ${req.params.cohortId} failed:`, err?.message || err);
        await db.update(synergyReports)
          .set({ status: 'failed', error: String(err?.message ?? 'erro desconhecido'), finishedAt: new Date() })
          .where(eq(synergyReports.id, row.id))
          .catch(() => {});
      }
    })();
  }));

  // ═══ THE COORDINATION'S FILES ABOUT THE NETWORK ═══════════════════════════
  // The synergy report's second input (docs/synergy-outside-documents.md):
  // any file is context for the narrative; a spreadsheet of "organisation ×
  // what it has / wants" is also PROPOSED as a table, and counted only after a
  // coordinator confirms how its names were read.
  const networkSettings = async (cohortId: string): Promise<CohortSettings> => {
    const [r] = await db.select({ settings: cohorts.settings }).from(cohorts).where(eq(cohorts.id, cohortId)).limit(1);
    return (r?.settings ?? { workshops: [] }) as CohortSettings;
  };
  const saveNetworkEntry = async (cohortId: string, docId: string, entry: { table: SolutionsTable | null } | undefined) => {
    // ⚠️ ONE STATEMENT, touching only this key. `settings` is a single JSON
    // blob that the board, the publication maps and the workshops also write;
    // read-modify-write here could put back a stale copy of theirs.
    const base = sql`coalesce(${cohorts.settings}, '{}'::jsonb)`;
    await db.update(cohorts).set({
      settings: entry
        ? sql`${base} || jsonb_build_object('networkFiles', coalesce(${cohorts.settings}->'networkFiles', '{}'::jsonb) || jsonb_build_object(${docId}::text, ${JSON.stringify(entry)}::jsonb))`
        : sql`${base} #- ${`{networkFiles,${docId}}`}::text[]`,
    } as any).where(eq(cohorts.id, cohortId));
  };
  /** The organisations a row of the file can be: on the roster, in the analysis. */
  const networkMembers = async (cohort: any) => {
    const all = await db.select({ id: cohortMembers.id, orgName: cohortMembers.orgName, neighborhood: cohortMembers.neighborhood, excludeFromPortfolio: cohortMembers.excludeFromPortfolio })
      .from(cohortMembers).where(eq(cohortMembers.cohortId, cohort.id));
    return splitLeftNetwork(cohort, all).members.filter(m => !m.excludeFromPortfolio).map(m => ({ id: m.id, orgName: m.orgName ?? '' }));
  };
  const networkFileView = (d: any, table: SolutionsTable | null | undefined) => ({
    ...toDocumentMeta(d),
    table: table ? {
      orgs: table.orgs.filter(o => o.has.length || o.wants.length).length,
      hasRatings: table.ratings.length > 0,
      doubts: doubtsIn(table),
      confirmedAt: table.confirmedAt ?? null,
    } : null,
  });

  app.get('/api/cohort/:coordinatorSlug/network-files', wrap(async (req, res) => {
    const cohort = (req as any).cohort;
    const entries = (await networkSettings(cohort.id)).networkFiles ?? {};
    const docs = await listDocumentsForScope({ orgId: networkScope(cohort.id) });
    res.json({ files: docs.map(d => networkFileView(d, entries[d.id]?.table)) });
  }));

  app.post('/api/cohort/:coordinatorSlug/network-files', upload.single('file'), wrap(async (req, res) => {
    const cohort = (req as any).cohort;
    const file = (req as any).file as { originalname: string; mimetype: string; size: number; buffer: Buffer } | undefined;
    if (!file) { res.status(400).json({ error: 'No file uploaded' }); return; }
    const scope = networkScope(cohort.id);
    const parsed = await saveAndParseUpload(file.buffer, file.originalname, path.join(UPLOAD_RUNS_DIR, `rede-${cohort.id}`), file.mimetype, 'pt');
    const doc = await storeDocument(file, parsed, { orgId: scope, cboStateId: null, purpose: 'rede', droppedInPhase: null, source: 'coordinator' });

    let table: SolutionsTable | null = null;
    try {
      const grids = await gridsOf(file.buffer, file.originalname, file.mimetype);
      if (grids.length) table = proposeSolutionsTable(grids, await networkMembers(cohort));
    } catch (err: any) {
      // A sheet that will not open as a grid is still a file the narrative can read.
      console.warn(`[network-files] ${cohort.id}: no grid from ${doc.filename}:`, err?.message || err);
    }

    // A newer version of the same file replaces the old one, and inherits what
    // a coordinator already decided about its names — to be confirmed again,
    // because the rows may have changed.
    const entries = (await networkSettings(cohort.id)).networkFiles ?? {};
    const older = (await listDocumentsForScope({ orgId: scope })).filter(d => d.id !== doc.id && d.filename === doc.filename);
    let replaced = 0, keptOlder = false;
    for (const old of older) {
      const prev = entries[old.id]?.table;
      // ⚠️ A version in which no table could be found does NOT replace one
      // whose table was read: that would delete a confirmed table, and with it
      // the report's sections and every organisation's note, on a file that
      // may simply have a new layout. Both stay, and the answer says so.
      if (prev && !table) { keptOlder = true; continue; }
      if (table && prev) table = applyReview(table, { orgs: prev.orgs, names: prev.names }, new Set((await networkMembers(cohort)).map(m => m.id)));
      await deleteDocument(old.id);
      await saveNetworkEntry(cohort.id, old.id, undefined);
      replaced++;
    }
    await saveNetworkEntry(cohort.id, doc.id, { table });
    res.json({ file: networkFileView(doc, table), replaced, keptOlder, parsed: !parsed.parseError, parseError: parsed.parseError ?? null });
  }), uploadErrorHandler);

  /** The proposed (or confirmed) table of one file, with what each name can be matched to. */
  app.get('/api/cohort/:coordinatorSlug/network-files/:docId/table', wrap(async (req, res) => {
    const cohort = (req as any).cohort;
    const doc = await getDocumentForScope(req.params.docId, { orgId: networkScope(cohort.id) });
    const table = doc ? (await networkSettings(cohort.id)).networkFiles?.[doc.id]?.table ?? null : null;
    if (!doc || !table) { res.status(404).json({ error: 'this file has no table to review' }); return; }
    res.json({
      file: toDocumentMeta(doc),
      table,
      members: await networkMembers(cohort),
      solutions: NBS_SOLUTIONS.map(s => ({ id: s.id, label: s.pt.label, familiaId: s.familiaId })),
      familias: NBS_FAMILIAS.map(f => ({ id: f.id, label: f.pt.label })),
    });
  }));

  /** Confirm how the file's names were read. Only after this is the table counted. */
  app.put('/api/cohort/:coordinatorSlug/network-files/:docId/table', wrap(async (req, res) => {
    const cohort = (req as any).cohort;
    const doc = await getDocumentForScope(req.params.docId, { orgId: networkScope(cohort.id) });
    const table = doc ? (await networkSettings(cohort.id)).networkFiles?.[doc.id]?.table ?? null : null;
    if (!doc || !table) { res.status(404).json({ error: 'this file has no table to review' }); return; }
    const reviewed = applyReview(table, { orgs: req.body?.orgs, names: req.body?.names }, new Set((await networkMembers(cohort)).map(m => m.id)));
    const confirmed: SolutionsTable = { ...reviewed, confirmedAt: new Date().toISOString(), confirmedBy: reqCoordinator(req)?.id ?? null };
    await saveNetworkEntry(cohort.id, doc.id, { table: confirmed });
    res.json({ file: networkFileView(doc, confirmed) });
  }));

  app.delete('/api/cohort/:coordinatorSlug/network-files/:docId', wrap(async (req, res) => {
    const cohort = (req as any).cohort;
    const doc = await getDocumentForScope(req.params.docId, { orgId: networkScope(cohort.id) });
    if (!doc) { res.status(404).json({ error: 'not a file of this network' }); return; }
    await deleteDocument(doc.id);
    await saveNetworkEntry(cohort.id, doc.id, undefined);
    res.json({ ok: true });
  }));

  // ═══ A CALL'S FILES — projects read from an application ═══════════════════
  // docs/call-files.md. The coordination adds the files of a funding call; the
  // platform reads the projects they describe (a model, every value with its
  // passage, checked by shared/call-projects.ts), lines each up with what the
  // organisation has on the platform, and a coordinator answers one screen per
  // project. Nothing an organisation wrote is changed; only the coordination
  // sees any of it.
  const callScope = (callId: string) => `edital:${callId}`;
  /** Readings in flight, for the progress line. Lost on a restart — the row's age then says "failed". */
  const callProgress = new Map<string, { done: number; total: number }>();
  const READING_BOUND_MS = 6 * 60_000;
  const callOf = async (cohortId: string, callId: string) => {
    const [row] = await db.select().from(cohortCallFiles).where(and(eq(cohortCallFiles.id, callId), eq(cohortCallFiles.cohortId, cohortId))).limit(1);
    return row ?? null;
  };
  // A reading that has not moved for its bound is over, whatever the row says
  // (the process that ran it was restarted). The beat is written on every project.
  const callStatus = (c: typeof cohortCallFiles.$inferSelect) =>
    c.status === 'reading' && !callProgress.has(c.id) && Date.now() - new Date(c.readingBeat ?? 0).getTime() > READING_BOUND_MS ? 'failed' : c.status;
  const beat = (callId: string) => db.update(cohortCallFiles).set({ readingBeat: new Date().toISOString() }).where(eq(cohortCallFiles.id, callId)).catch(() => {});
  /** The platform's side per organisation: the same record the pre-portfolio board reads. */
  const platformSide = async (cohort: typeof cohorts.$inferSelect): Promise<PlatformProposal[]> => {
    return (await boardData(cohort.id, 'pt')).platform;
  };
  const callFilesOf = async (callId: string) => (await listDocumentsForScope({ orgId: callScope(callId) }))
    .sort((a, b) => a.filename.localeCompare(b.filename))
    .map(d => asCallFile(d.id, d.filename, String((d as any).fullText ?? '')));
  /** Names a coordinator already matched to an organisation, in any call of this network. */
  const aliasesOf = async (cohortId: string): Promise<Aliases> => {
    const rows = await db.select().from(cohortCallFiles).where(eq(cohortCallFiles.cohortId, cohortId));
    return aliasesFrom(rows.map(r => ({ projects: r.reading?.projects ?? [], answers: r.answers ?? {} })));
  };
  /** What each organisation told the platform, as the writer of the review reads it. */
  const platformNotesOf = async (cohortId: string): Promise<Map<string, string[]>> => {
    const members = (await db.select().from(cohortMembers).where(eq(cohortMembers.cohortId, cohortId))).filter(m => m.cboStateId);
    const rows = members.length ? await db.select({ id: cboStates.id, sections: cboStates.sections }).from(cboStates).where(inArray(cboStates.id, members.map(m => m.cboStateId!))) : [];
    const stored = new Map(rows.map(r => [r.id, r.sections]));
    return new Map(members.map((m): [string, string[]] => {
      try { return [m.id, platformNotes(synergyFactsFrom((getCboState(m.cboStateId!)?.sections ?? stored.get(m.cboStateId!) ?? {}) as any))]; } catch { return [m.id, []]; }
    }));
  };
  const readCall = (cohort: typeof cohorts.$inferSelect, callId: string) => {
    callProgress.set(callId, { done: 0, total: 0 });
    void (async () => {
      const usage = newUsage();
      try {
        const files = await callFilesOf(callId);
        if (!files.some(f => f.text.trim())) throw new Error('nenhum dos arquivos tem texto que possa ser lido');
        const reading = await readCallFiles(files, { usage, onProgress: (done, total) => { callProgress.set(callId, { done, total }); void beat(callId); } });
        const platform = await platformSide(cohort);
        const words: Record<string, Words> = {}, said = await platformNotesOf(cohort.id);
        // A name matched in an earlier call is known here too: without it the writer was told that
        // "no organisation corresponds" and wrote about a stranger. Three at a time, like the reading.
        const aliases = await aliasesOf(cohort.id);
        const placed = (p: (typeof reading.projects)[number]) => !!lineUpKnown(p, platform, {}, aliases).memberId;
        reading.projects = await guessOrganisations(reading.projects, platform, placed, usage);
        const queue = [...reading.projects];
        await Promise.all([1, 2, 3].map(async () => {
          for (let p = queue.shift(); p; p = queue.shift()) { const l = lineUpKnown(p, platform, {}, aliases), w = await wordsFor(l, files, { platformNotes: said.get(l.memberId ?? '') }); if (w) words[p.key] = w; }
        }));
        const [now] = await db.select({ reading: cohortCallFiles.reading, answers: cohortCallFiles.answers }).from(cohortCallFiles).where(eq(cohortCallFiles.id, callId)).limit(1);
        const answers = carryAnswers(now?.reading?.projects ?? [], reading.projects, now?.answers ?? {});
        await db.update(cohortCallFiles).set({ status: 'ready', reading, words, answers, error: null, updatedAt: new Date() }).where(eq(cohortCallFiles.id, callId));
        console.log(`[call-files] ${callId}: ${reading.projects.length} project(s), ${reading.missed.length} missed, ${Math.round(reading.ms / 1000)} s · ${usage.calls} calls, ${usage.input} in, ${usage.cacheRead} cached, ${usage.output} out`);
      } catch (err: any) {
        console.error(`[call-files] ${callId}: reading failed:`, err?.message || err);
        await db.update(cohortCallFiles).set({ status: 'failed', error: String(err?.message || err).slice(0, 300), updatedAt: new Date() }).where(eq(cohortCallFiles.id, callId)).catch(() => {});
      } finally { callProgress.delete(callId); }
    })();
  };
  const callView = async (c: typeof cohortCallFiles.$inferSelect) => {
    const docs = await listDocumentsForScope({ orgId: callScope(c.id) });
    const projects = c.reading?.projects ?? [];
    return {
      id: c.id, label: c.label, status: callStatus(c), error: c.error ?? null,
      progress: callProgress.get(c.id) ?? null,
      files: docs.map(toDocumentMeta),
      projects: projects.length, missed: c.reading?.missed ?? [],
      answered: Object.keys(c.answers ?? {}).filter(k => !/^(fix|add|reply):/.test(k)).length,
      /** Moves with every answer and correction: the list re-reads its outcome on it. */
      revision: String(new Date(c.updatedAt ?? 0).getTime()),
      readAt: c.reading?.at ?? null, seconds: c.reading ? Math.round(c.reading.ms / 1000) : null,
    };
  };

  app.get('/api/cohort/:coordinatorSlug/call-files', wrap(async (req, res) => {
    const cohort = (req as any).cohort;
    const rows = await db.select().from(cohortCallFiles).where(eq(cohortCallFiles.cohortId, cohort.id));
    res.json({ calls: await Promise.all(rows.sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt))).map(callView)) });
  }));

  /** Add files. With `callId` they join that call (same name = newer version); without, a new call is created. Reading starts at once. */
  app.post('/api/cohort/:coordinatorSlug/call-files', upload.array('files', 8), wrap(async (req, res) => {
    const cohort = (req as any).cohort;
    const files = ((req as any).files ?? []) as Array<{ originalname: string; mimetype: string; size: number; buffer: Buffer }>;
    if (!files.length) { res.status(400).json({ error: 'No file uploaded' }); return; }
    let call = req.body?.callId ? await callOf(cohort.id, String(req.body.callId)) : null;
    if (req.body?.callId && !call) { res.status(404).json({ error: 'not a call of this network' }); return; }
    if (!call) {
      const label = String(req.body?.label ?? '').trim().slice(0, 40);
      if (!label) { res.status(400).json({ error: 'label required' }); return; }
      [call] = await db.insert(cohortCallFiles).values({ cohortId: cohort.id, label, status: 'reading', readingBeat: new Date().toISOString() }).returning();
    }
    const scope = callScope(call.id);
    const unread: string[] = [];
    for (const file of files) {
      const parsed = await saveAndParseUpload(file.buffer, file.originalname, path.join(UPLOAD_RUNS_DIR, `edital-${call.id}`), file.mimetype, 'pt');
      const doc = await storeDocument(file, parsed, { orgId: scope, cboStateId: null, purpose: 'edital', droppedInPhase: null, source: 'coordinator' });
      if (parsed.parseError) unread.push(doc.filename);
      for (const old of (await listDocumentsForScope({ orgId: scope })).filter(d => d.id !== doc.id && d.filename === doc.filename)) await deleteDocument(old.id);
    }
    // The answers stay: a screen is keyed by its project, and one that reads the same is answered already.
    await db.update(cohortCallFiles).set({ status: 'reading', error: null, readingBeat: new Date().toISOString(), updatedAt: new Date() }).where(eq(cohortCallFiles.id, call.id));
    readCall(cohort, call.id);
    res.status(201).json({ call: await callView({ ...call, status: 'reading', readingBeat: new Date().toISOString() }), unread });
  }), uploadErrorHandler);

  app.post('/api/cohort/:coordinatorSlug/call-files/:callId/read', wrap(async (req, res) => {
    const cohort = (req as any).cohort;
    const call = await callOf(cohort.id, req.params.callId);
    if (!call) { res.status(404).json({ error: 'not a call of this network' }); return; }
    if (callProgress.has(call.id)) { res.status(409).json({ error: 'already reading' }); return; }
    await db.update(cohortCallFiles).set({ status: 'reading', error: null, readingBeat: new Date().toISOString(), updatedAt: new Date() }).where(eq(cohortCallFiles.id, call.id));
    readCall(cohort, call.id);
    res.json({ ok: true });
  }));

  /** The screens a coordinator answers, built now from the stored reading and the platform as it stands. */
  app.get('/api/cohort/:coordinatorSlug/call-files/:callId/review', wrap(async (req, res) => {
    const cohort = (req as any).cohort;
    const call = await callOf(cohort.id, req.params.callId);
    if (!call?.reading) { res.status(404).json({ error: 'no reading for this call yet' }); return; }
    const lang = req.query.lang === 'en' ? 'en' : 'pt';
    const files = await callFilesOf(call.id);
    const platform = await platformSide(cohort);
    const answers = call.answers ?? {};
    const aliases = await aliasesOf(cohort.id);
    const read = new Map(call.reading.projects.map(p => [p.key, p]));
    // As corrected: the screen shows what the reports would read.
    const projects = call.reading.projects.map(p => applyFix(p, answers[`fix:${p.key}`]?.fix));
    const screens = projects.map(p => {
      // A name answered in an earlier call is not asked again.
      const first = aliases[aliasKey(p.organisation.name)] && !answers[`who:${p.key}`] ? lineUpKnown(p, platform, answers, aliases) : lineUp(p, platform);
      const l = lineUpKnown(p, platform, answers, aliases);
      // The wording was written before anyone said who this is: once the project has moved to an
      // organisation of the network, its summary is the plain one; the points to ask stay.
      const w = call.words?.[p.key];
      const screen = reviewScreen(l, files, w && first.relation === 'unknown-org' && l.relation !== 'unknown-org' ? { ...w, summary: '', question: undefined } as Words : w, call.label, lang);
      // "Who is this" comes first and keeps its own answer; once answered with an organisation, the project's real screen follows.
      const who = first.relation === 'unknown-org' ? { ...reviewScreen(first, files, call.words?.[p.key], call.label, lang), key: `who:${p.key}` } : null;
      const original = read.get(p.key)!;
      const lost = lostFix(original, answers[`fix:${p.key}`]?.fix);
      const extra = {
        fix: answers[`fix:${p.key}`] ?? null,
        /** The files changed after it was answered, or a correction no longer finds its part. */
        changed: isStale(p, call.reading!.projects, answers[p.key]) || lost.length > 0,
        parts: original.items.filter(i => !i.group).map(i => ({ key: partKey(i), name: i.name, amount: i.amount })).filter((x, i, a) => a.findIndex(y => y.key === x.key) === i),
        totals: original.totals.map(t => t.amount), place: original.place?.value ?? null,
        replies: repliesFor(p.key, answers),
      };
      return { who, screen: who && l.relation === 'unknown-org' ? null : { ...screen, ...extra } };
    });
    const matched = new Set(projects.map(p => lineUpKnown(p, platform, answers, aliases).memberId).filter(Boolean));
    res.json({
      call: await callView(call),
      contradictions: projects.flatMap(p => contradictionsOf(p).map(c => ({ project: p.key, organisation: p.organisation.name, ...c }))),
      screens: screens.flatMap(s => [s.who, s.screen].filter(Boolean)),
      notMentioned: platform.filter(p => !matched.has(p.memberId)).map(p => ({ memberId: p.memberId, orgName: p.orgName, solutionLabel: p.solutionLabel })),
      members: platform.map(p => ({ id: p.memberId, orgName: p.orgName })),
      answers,
    });
  }));

  /** What the answers add up to: projects by organisation, three amounts, what is open, what to ask. Rebuilt on every read. */
  app.get('/api/cohort/:coordinatorSlug/call-files/:callId/outcome', wrap(async (req, res) => {
    const cohort = (req as any).cohort;
    const call = await callOf(cohort.id, req.params.callId);
    if (!call?.reading) { res.status(404).json({ error: 'no reading for this call yet' }); return; }
    const lang = req.query.lang === 'en' ? 'en' : 'pt';
    const outcome = outcomeOf(call.reading.projects, await platformSide(cohort), call.answers ?? {},
      { files: await callFilesOf(call.id), words: call.words ?? {}, callLabel: call.label, aliases: await aliasesOf(cohort.id), lang });
    res.json({ label: call.label, outcome, reasons: pendingText(lang), members: (await platformSide(cohort)).map(p => ({ id: p.memberId, orgName: p.orgName })),
      added: Object.entries(call.answers ?? {}).filter(([k, a]) => k.startsWith('add:') && a.choice === 'add').map(([key, a]) => ({ key, project: a.project, by: a.by, at: a.at })), off: Object.entries(call.answers ?? {}).filter(([, a]) => a.choice === 'off').map(([key, a]) => ({ key, note: a.note ?? '', by: a.by, at: a.at })) });
  }));

  // ── the overview: every project on one page, and where the files disagree ──
  // Ready as soon as the files are read; no answer is needed to see it or to take it away.
  const overviewOf = async (cohort: typeof cohorts.$inferSelect, call: typeof cohortCallFiles.$inferSelect, lang: 'pt' | 'en'): Promise<CallOverview> => {
    const board = await boardData(cohort.id, 'pt');
    const members = (await db.select().from(cohortMembers).where(eq(cohortMembers.cohortId, cohort.id))).filter(m => m.cboStateId);
    const rows = members.length ? await db.select({ id: cboStates.id, sections: cboStates.sections }).from(cboStates).where(inArray(cboStates.id, members.map(m => m.cboStateId!))) : [];
    const stored = new Map(rows.map(r => [r.id, r.sections]));
    const facts: NonNullable<OverviewInput['facts']> = {};
    for (const m of members) {
      const org = board.orgs.find(o => o.memberId === m.id);
      let said: Array<{ label: string; text: string }> = [], tenure: string | null = null;
      try { const known = synergyFactsFrom((getCboState(m.cboStateId!)?.sections ?? stored.get(m.cboStateId!) ?? {}) as any); said = platformSaid(known, lang); tenure = platformTenure(known, lang); } catch { /* an unreadable record costs its lines, not the page */ }
      facts[m.id] = { hazards: org?.evidence?.hazards ?? [], said, tenure, plans: (org?.planLinks ?? []).map(l => ({ title: l.title, connection: l.connection })) };
    }
    return callOverview({ label: call.label, reading: call.reading!, files: await callFilesOf(call.id), platform: board.platform, answers: call.answers ?? {}, words: call.words ?? {}, aliases: await aliasesOf(cohort.id), lang, facts });
  };
  const langOf = (req: Request): 'pt' | 'en' => (req.query.lang === 'en' ? 'en' : 'pt');
  const fileSafe = (label: string) => label.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'candidatura';

  app.get('/api/cohort/:coordinatorSlug/call-files/:callId/overview', wrap(async (req, res) => {
    const cohort = (req as any).cohort, call = await callOf(cohort.id, req.params.callId);
    if (!call?.reading) { res.status(404).json({ error: 'no reading for this call yet' }); return; }
    res.json({ overview: await overviewOf(cohort, call, langOf(req)), reasons: pendingText(langOf(req)) });
  }));
  /** The same as a workbook: one row per project, then every value with its file and passage. */
  app.get('/api/cohort/:coordinatorSlug/call-files/:callId/overview.xlsx', wrap(async (req, res) => {
    const cohort = (req as any).cohort, call = await callOf(cohort.id, req.params.callId);
    if (!call?.reading) { res.status(404).json({ error: 'no reading for this call yet' }); return; }
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="${langOf(req) === 'en' ? 'projects' : 'projetos'}-${fileSafe(call.label)}.xlsx"`);
    res.setHeader('Cache-Control', 'no-store');
    res.send(await buildOverviewWorkbook([await overviewOf(cohort, call, langOf(req))], langOf(req)));
  }));
  /** The same to print: the whole application, or one project with `?project=`. */
  app.get('/api/cohort/:coordinatorSlug/call-files/:callId/overview/print', wrap(async (req, res) => {
    const cohort = (req as any).cohort, call = await callOf(cohort.id, req.params.callId);
    if (!call?.reading) { res.status(404).send('Not found'); return; }
    const o = await overviewOf(cohort, call, langOf(req)), one = typeof req.query.project === 'string' ? req.query.project : null;
    if (one && !o.projects.some(p => p.key === one)) { res.status(404).send('Not found'); return; }
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.send(renderOverviewHtml(o, langOf(req), one ? [one] : undefined));
  }));

  // ONE statement per column: two coordinators answering different screens do not undo each other.
  // `null` takes an entry out; the history keeps that it was there.
  const keepAnswers = async (callId: string, set: Record<string, CallAnswer | null>, by?: string) => {
    const put = Object.fromEntries(Object.entries(set).filter(([, a]) => a));
    const gone = Object.entries(set).filter(([, a]) => !a).map(([k]) => k);
    let next = sql`coalesce(${cohortCallFiles.answers}, '{}'::jsonb) || ${JSON.stringify(put)}::jsonb`;
    for (const k of gone) next = sql`(${next}) - ${k}::text`;
    const log = Object.entries(set).map(([key, a]) => ({ key, ...(a ?? { choice: 'removed', by: by ?? 'admin', at: new Date().toISOString() }) }));
    await db.update(cohortCallFiles).set({
      answers: next,
      history: sql`coalesce(${cohortCallFiles.history}, '[]'::jsonb) || ${JSON.stringify(log)}::jsonb`,
      updatedAt: new Date(),
    } as any).where(eq(cohortCallFiles.id, callId));
  };
  const asAmount = (v: unknown): number | null => { const n = Number(v); return v !== null && v !== '' && Number.isFinite(n) && n >= 0 && n < 1e12 ? n : null; };
  const asText = (v: unknown, max: number) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
  const asParts = (v: unknown): AddedPart[] => (Array.isArray(v) ? v : []).slice(0, 30)
    .map(x => ({ name: asText(x?.name, 160), natureBased: x?.natureBased === true, amount: asAmount(x?.amount) })).filter(x => x.name);

  /**
   * What a coordinator corrects, adds or records — never a change to the
   * reading: the files still say what they say, and each entry keeps who and when.
   *   · { kind: 'fix', key, fix }      a value or a part of one project; its screen is then answered again
   *   · { kind: 'add', key?, project } a project the reading missed (or a change to one added before)
   *   · { kind: 'reply', projectKey, point, answer } what the organisation answered
   * An empty fix, project or answer takes the entry out.
   */
  app.put('/api/cohort/:coordinatorSlug/call-files/:callId/corrections', wrap(async (req, res) => {
    const cohort = (req as any).cohort;
    const call = await callOf(cohort.id, req.params.callId);
    if (!call?.reading) { res.status(404).json({ error: 'no reading for this call yet' }); return; }
    const stamp = { by: reqCoordinator(req)?.email ?? 'admin', at: new Date().toISOString() };
    const b = req.body ?? {};
    const answers = call.answers ?? {};
    if (b.kind === 'fix') {
      const project = call.reading.projects.find(p => p.key === b.key);
      if (!project) { res.status(400).json({ error: 'unknown project' }); return; }
      const known = new Map(project.items.map(i => [partKey(i), i]));
      const parts = Object.fromEntries(Object.entries((b.fix?.parts ?? {}) as Record<string, any>).filter(([k]) => known.has(k))
        .map(([k, v]): [string, { out?: boolean; amount?: number | null }] => [k, v?.out === true ? { out: true } : { amount: asAmount(v?.amount) }])
        .filter(([k, v]) => v.out || v.amount !== known.get(k)!.amount));
      const total = asAmount(b.fix?.total), place = asText(b.fix?.place, 300), added = asParts(b.fix?.added);
      const fix: Fix = { ...(total ? { total } : {}), ...(place && place !== project.place?.value ? { place } : {}), ...(Object.keys(parts).length ? { parts } : {}), ...(added.length ? { added } : {}) };
      const empty = !Object.keys(fix).length;
      // What was answered was about the project as it stood before: it is asked once more, corrected.
      await keepAnswers(call.id, { [`fix:${project.key}`]: empty ? null : { choice: 'fix', fix, ...stamp }, ...(answers[project.key] ? { [project.key]: null } : {}) }, stamp.by);
      res.json({ ok: true }); return;
    }
    if (b.kind === 'add') {
      const key = b.key ? String(b.key) : `add:${createHash('sha1').update(`${call.id}${stamp.at}${Math.random()}`).digest('hex').slice(0, 12)}`;
      if (b.key && answers[key]?.choice !== 'add') { res.status(400).json({ error: 'unknown project' }); return; }
      if (!b.project) { await keepAnswers(call.id, { [key]: null }, stamp.by); res.json({ ok: true }); return; }
      const memberId = String(b.project.memberId ?? ''), title = asText(b.project.title, 160);
      if (!title || !(await platformSide(cohort)).some(p => p.memberId === memberId)) { res.status(400).json({ error: 'organisation and title required' }); return; }
      const project: AddedProject = { memberId, title, summary: asText(b.project.summary, 600), place: asText(b.project.place, 300) || null, total: asAmount(b.project.total), parts: asParts(b.project.parts) };
      await keepAnswers(call.id, { [key]: { choice: 'add', project, ...stamp } });
      res.json({ ok: true, key }); return;
    }
    if (b.kind === 'reply') {
      const projectKey = String(b.projectKey ?? ''), point = asText(b.point, 400), note = asText(b.answer, 600);
      if (!point || !(call.reading.projects.some(p => p.key === projectKey) || answers[projectKey]?.choice === 'add')) { res.status(400).json({ error: 'unknown question' }); return; }
      await keepAnswers(call.id, { [replyKey(projectKey, point)]: note ? { choice: 'reply', projectKey, point, note, ...stamp } : null }, stamp.by);
      res.json({ ok: true }); return;
    }
    res.status(400).json({ error: 'unknown kind' });
  }));

  app.put('/api/cohort/:coordinatorSlug/call-files/:callId/answers', wrap(async (req, res) => {
    const cohort = (req as any).cohort;
    const call = await callOf(cohort.id, req.params.callId);
    if (!call?.reading) { res.status(404).json({ error: 'no reading for this call yet' }); return; }
    const key = String(req.body?.key ?? '');
    const valid = key === '__file__' || key === '__rest__' || call.reading.projects.some(p => p.key === key || `who:${p.key}` === key);
    const choice = String(req.body?.choice ?? '').slice(0, 20);
    if (!valid || !choice) { res.status(400).json({ error: 'unknown screen or empty answer' }); return; }
    const answer: CallAnswer = {
      choice,
      ...(call.reading.projects.some(p => p.key === key) ? { facts: factsOf(call.reading.projects.find(p => p.key === key)!) } : {}),
      ...(req.body?.note ? { note: String(req.body.note).slice(0, 600) } : {}),
      ...(req.body?.memberId ? { memberId: String(req.body.memberId) } : {}),
      ...(Array.isArray(req.body?.ask) ? { ask: req.body.ask.map(Number).filter(Number.isInteger).slice(0, 8) } : {}),
      by: reqCoordinator(req)?.email ?? 'admin', at: new Date().toISOString(),
    };
    // Answering again settles a correction whose part a newer file no longer has: what is left of it still applies.
    const fixed = call.answers?.[`fix:${key}`];
    const lost = lostFix(call.reading.projects.find(p => p.key === key), fixed?.fix);
    const pruned = lost.length ? { [`fix:${key}`]: { ...fixed!, fix: { ...fixed!.fix, parts: Object.fromEntries(Object.entries(fixed!.fix!.parts ?? {}).filter(([k]) => !lost.includes(k))) } } } : {};
    await keepAnswers(call.id, { [key]: answer, ...pruned });
    res.json({ ok: true, answer });
  }));

  /** Removing a call removes its files, its reading and every answer given about it. */
  app.delete('/api/cohort/:coordinatorSlug/call-files/:callId', wrap(async (req, res) => {
    const cohort = (req as any).cohort;
    const call = await callOf(cohort.id, req.params.callId);
    if (!call) { res.status(404).json({ error: 'not a call of this network' }); return; }
    for (const d of await listDocumentsForScope({ orgId: callScope(call.id) })) await deleteDocument(d.id);
    await db.delete(cohortCallFiles).where(eq(cohortCallFiles.id, call.id));
    res.json({ ok: true });
  }));

  app.get('/api/cohort/mine', wrap(async (req, res) => {
    const coordinator = reqCoordinator(req);
    let cohort: Awaited<ReturnType<typeof getOrCreateDefaultCohort>> | undefined;
    if (coordinator?.cohortId) {
      const [c] = await db.select().from(cohorts).where(eq(cohorts.id, coordinator.cohortId)).limit(1);
      cohort = c;
    }
    if (!cohort) cohort = await getOrCreateDefaultCohort();
    const all = await attachDataTerm(await attachOrgTiers(await attachDerivedSections(await attachDocCounts(await db.select().from(cohortMembers).where(eq(cohortMembers.cohortId, cohort.id))))));
    res.json({ cohort, ...splitLeftNetwork(cohort, all), isAdmin: !coordinator?.cohortId });
  }));

  // ──────────────────────────────────────────────────────────────────────
  // Admin cohort directory — every cohort with its coordinator + member count,
  // for the admin's cohort switcher. Admin-only (a scoped coordinator only ever
  // sees their own cohort via /mine). MUST be registered before the
  // `/:coordinatorSlug` param route below, or 'all' is read as a slug.
  // ──────────────────────────────────────────────────────────────────────
  app.get('/api/cohort/all', wrap(async (req, res) => {
    if (reqCoordinator(req)?.cohortId) { res.status(403).json({ error: 'admin only' }); return; }
    const allCohorts = await db.select().from(cohorts);
    const coords = await db.select().from(coordinators);
    const coordByCohort = new Map(coords.filter(c => c.cohortId).map(c => [c.cohortId as string, c]));
    const memberRows = await db.select({ cohortId: cohortMembers.cohortId }).from(cohortMembers);
    const countByCohort = new Map<string, number>();
    for (const m of memberRows) countByCohort.set(m.cohortId, (countByCohort.get(m.cohortId) ?? 0) + 1);
    const items = allCohorts.map(c => ({
      id: c.id,
      name: c.name,
      coordinatorSlug: c.coordinatorSlug,
      language: (c.settings as CohortSettings | null)?.language ?? null,
      memberCount: countByCohort.get(c.id) ?? 0,
      coordinatorName: coordByCohort.get(c.id)?.name ?? null,
      coordinatorEmail: coordByCohort.get(c.id)?.email ?? null,
      isDefault: c.coordinatorSlug === DEFAULT_COORDINATOR_SLUG,
    }));
    // Default cohort first, then alphabetical — a stable order for the switcher.
    items.sort((a, b) =>
      a.isDefault ? -1 : b.isDefault ? 1 : a.name.localeCompare(b.name));
    res.json({ cohorts: items });
  }));

  // ──────────────────────────────────────────────────────────────────────
  // Provision a coordinator AND their cohort in one admin-authed call — the
  // primary creation path (replaces the create-coordinator shell script + the
  // cohort-UUID dance). Admin stays logged in as themselves; the new coordinator
  // gets email + password to log in and is scoped to the freshly-created cohort.
  // MUST be registered before the `/:coordinatorSlug` param routes.
  // ──────────────────────────────────────────────────────────────────────
  app.post('/api/cohort/create-with-coordinator', wrap(async (req, res) => {
    if (reqCoordinator(req)?.cohortId) { res.status(403).json({ error: 'only an admin can create cohorts' }); return; }
    const { coordinatorName, email, password, cohortName, language: rawLang } = req.body ?? {};
    if (!email || !password) { res.status(400).json({ error: 'coordinator email and password are required' }); return; }
    if (!cohortName || !String(cohortName).trim()) { res.status(400).json({ error: 'cohort name is required' }); return; }
    if (String(password).length < 6) { res.status(400).json({ error: 'password must be at least 6 characters' }); return; }

    const existing = await getCoordinatorByEmail(String(email));
    if (existing) { res.status(409).json({ error: 'a coordinator with that email already exists' }); return; }

    const language = rawLang === 'pt' || rawLang === 'en' ? rawLang : undefined;
    const [cohort] = await db.insert(cohorts).values({
      coordinatorSlug: slug(),
      name: String(cohortName).trim(),
      settings: { workshops: DEFAULT_WORKSHOPS, language },
    }).returning();
    const coordinator = await createCoordinator({
      email: String(email),
      password: String(password),
      name: coordinatorName ? String(coordinatorName).trim() : undefined,
      cohortId: cohort.id,
    });
    res.status(201).json({ cohort, coordinator: publicCoordinator(coordinator) });
  }));

  // ──────────────────────────────────────────────────────────────────────
  // Singleton cohort — legacy entry point. Still serves the default cohort,
  // but now ownership-checked so a scoped coordinator can't read/wipe it.
  // ──────────────────────────────────────────────────────────────────────
  app.get('/api/cohort/default', wrap(async (req, res) => {
    const cohort = await getOrCreateDefaultCohort();
    if (!mayAccessCohort(req, cohort.id)) { res.status(403).json({ error: 'forbidden' }); return; }
    const all = await attachDataTerm(await attachOrgTiers(await attachDerivedSections(await attachDocCounts(await db.select().from(cohortMembers).where(eq(cohortMembers.cohortId, cohort.id))))));
    res.json({ cohort, ...splitLeftNetwork(cohort, all) });
  }));

  app.post('/api/cohort/default/reset', wrap(async (req, res) => {
    const cohort = await getOrCreateDefaultCohort();
    if (!mayAccessCohort(req, cohort.id)) { res.status(403).json({ error: 'forbidden' }); return; }
    // Wipe members, restore default workshop cadence. The cohort row itself
    // stays — same singleton, fresh state.
    await db.delete(cohortMembers).where(eq(cohortMembers.cohortId, cohort.id));
    await db.update(cohorts)
      .set({ settings: { workshops: DEFAULT_WORKSHOPS } })
      .where(eq(cohorts.id, cohort.id));
    const refreshed = await getOrCreateDefaultCohort();
    res.json({ cohort: refreshed, members: [] });
  }));

  // Generic reset for a scoped cohort (the :coordinatorSlug app.param guard
  // already enforced ownership). Mirrors /default/reset.
  app.post('/api/cohort/:coordinatorSlug/reset', wrap(async (req, res) => {
    const cohort = (req as any).cohort ?? await findCohortByCoordinatorSlug(req.params.coordinatorSlug);
    if (!cohort) { res.status(404).json({ error: 'cohort not found' }); return; }
    await db.delete(cohortMembers).where(eq(cohortMembers.cohortId, cohort.id));
    await db.update(cohorts)
      .set({ settings: { workshops: DEFAULT_WORKSHOPS } })
      .where(eq(cohorts.id, cohort.id));
    const [refreshed] = await db.select().from(cohorts).where(eq(cohorts.id, cohort.id)).limit(1);
    res.json({ cohort: refreshed, members: [] });
  }));

  // Delete a cohort ENTIRELY — its members + the cohort row (unlike reset, which
  // keeps the cohort). The :coordinatorSlug app.param guard enforces ownership;
  // the default cohort is re-created empty on the next /mine. Cleanup for
  // throwaway/test cohorts.
  app.delete('/api/cohort/:coordinatorSlug', wrap(async (req, res) => {
    const cohort = (req as any).cohort ?? await findCohortByCoordinatorSlug(req.params.coordinatorSlug);
    if (!cohort) { res.status(404).json({ error: 'cohort not found' }); return; }
    await db.delete(cohortMembers).where(eq(cohortMembers.cohortId, cohort.id));
    await db.delete(cohorts).where(eq(cohorts.id, cohort.id));
    res.json({ ok: true, deleted: cohort.id });
  }));

  // ──────────────────────────────────────────────────────────────────────
  // Create cohort — kept for backward-compat with anything that still calls
  // it. The pilot's UI no longer surfaces this.
  // ──────────────────────────────────────────────────────────────────────
  app.post('/api/cohort', wrap(async (req, res) => {
    // Only an admin (unscoped coordinator) may spin up new cohorts.
    if (reqCoordinator(req)?.cohortId) { res.status(403).json({ error: 'only an admin can create cohorts' }); return; }
    const { name, language: rawLang } = req.body ?? {};
    const language = rawLang === 'pt' || rawLang === 'en' ? rawLang : undefined;
    const coordinatorSlug = slug();
    const [created] = await db.insert(cohorts).values({
      coordinatorSlug,
      name: name || 'Untitled cohort',
      settings: { workshops: DEFAULT_WORKSHOPS, language },
    }).returning();
    res.json({ cohort: created });
  }));

  // Read cohort + members
  app.get('/api/cohort/:coordinatorSlug', wrap(async (req, res) => {
    const cohort = await findCohortByCoordinatorSlug(req.params.coordinatorSlug);
    if (!cohort) { res.status(404).json({ error: 'cohort not found' }); return; }
    const all = await attachDataTerm(await attachOrgTiers(await attachDerivedSections(await attachDocCounts(await db.select().from(cohortMembers).where(eq(cohortMembers.cohortId, cohort.id))))));
    res.json({ cohort, ...splitLeftNetwork(cohort, all) });
  }));

  // ──────────────────────────────────────────────────────────────────────
  // Evidence locker (coordinator side) — list / read a CBO's uploaded files.
  // Ownership-enforced by the :coordinatorSlug app.param guard above; we also
  // confirm the member belongs to THIS cohort, then scope documents to the
  // member's org so one cohort can't read another's files.
  // ──────────────────────────────────────────────────────────────────────
  async function memberInCohort(req: Request): Promise<typeof cohortMembers.$inferSelect | null> {
    const cohort = (req as any).cohort as { id: string } | undefined;
    if (!cohort) return null;
    const [member] = await db.select().from(cohortMembers)
      .where(and(eq(cohortMembers.id, req.params.memberId), eq(cohortMembers.cohortId, cohort.id)))
      .limit(1);
    return member ?? null;
  }

  app.get('/api/cohort/:coordinatorSlug/member/:memberId/documents', wrap(async (req, res) => {
    const member = await memberInCohort(req);
    if (!member) { res.status(404).json({ error: 'member not found' }); return; }
    const docs = await listDocumentsForScope({ orgId: member.orgId, cboStateId: member.cboStateId });
    // Files the organisation sent that never became a document (audit 23 Oct:
    // 21 across 3 orgs) — named in the session's upload manifest or in an
    // "Uploaded … but could not parse" turn, with no row here. Listed so the
    // coordination can ask again or send it on their behalf.
    let missing: string[] = [];
    if (member.cboStateId) {
      const st = getCboState(member.cboStateId) ?? (await loadCboFromDb(member.cboStateId).catch(() => null))?.state ?? null;
      const key = (n: string) => readableFilename(n).normalize('NFC').toLowerCase().trim();
      const have = new Set(docs.map(d => key(d.filename)));
      const named = new Set<string>();
      for (const f of (st as any)?.uploadedFiles ?? []) if (f?.name) named.add(readableFilename(String(f.name)));
      // The live session first (persistence is debounced), else what is stored.
      const live = getCboMessages(member.cboStateId);
      const msgs = live?.length ? live : await loadCboMessages(member.cboStateId).catch(() => [] as any[]);
      for (const m of msgs as any[]) {
        const text = typeof m?.content === 'string' ? m.content : '';
        for (const hit of Array.from(text.matchAll(/Uploaded "([^"]+)" but could not parse/g)) as RegExpMatchArray[]) named.add(readableFilename(hit[1]));
      }
      missing = Array.from(named).filter(n => !have.has(key(n)));
    }
    res.json({ documents: docs.map(toDocumentMeta), missing });
  }));

  /**
   * Remove one of the organisation's files at its request (data term, Section
   * 6: corrections and deletions go through the coordination). The notes read
   * from it go with it.
   */
  app.delete('/api/cohort/:coordinatorSlug/member/:memberId/documents/:docId', wrap(async (req, res) => {
    const member = await memberInCohort(req);
    if (!member) { res.status(404).json({ error: 'member not found' }); return; }
    const doc = await getDocumentForScope(req.params.docId, { orgId: member.orgId, cboStateId: member.cboStateId });
    if (!doc) { res.status(404).json({ error: 'not found' }); return; }
    await deleteDocument(doc.id);
    console.info(`[documents] removed ${doc.id} (${readableFilename(doc.filename)}) for member ${member.id} by ${reqCoordinator(req)?.email ?? 'coordinator'}`);
    if (member.cboStateId) void rereadFiles(member.cboStateId);
    res.json({ ok: true });
  }));

  app.get('/api/cohort/:coordinatorSlug/member/:memberId/documents/:docId/text', wrap(async (req, res) => {
    const member = await memberInCohort(req);
    if (!member) { res.status(404).json({ error: 'member not found' }); return; }
    const doc = await getDocumentForScope(req.params.docId, { orgId: member.orgId, cboStateId: member.cboStateId });
    if (!doc) { res.status(404).json({ error: 'not found' }); return; }
    res.json({ fullText: doc.fullText ?? '', summary: doc.summary ?? null });
  }));

  // The CBO's encontro chat transcript (read-only, coordinator side).
  app.get('/api/cohort/:coordinatorSlug/member/:memberId/chat', wrap(async (req, res) => {
    const member = await memberInCohort(req);
    if (!member) { res.status(404).json({ error: 'member not found' }); return; }
    if (!member.cboStateId) { res.json({ messages: [] }); return; }
    let messages = getCboMessages(member.cboStateId);
    if (messages.length === 0) {
      const persisted = await loadCboFromDb(member.cboStateId);
      if (persisted?.messages?.length) messages = persisted.messages;
    }
    res.json({ messages });
  }));

  // The CBO's profile document being built — sections + maturity scores. Compact
  // read-only snapshot for the coordinator (they see scores; the CBO doesn't).
  app.get('/api/cohort/:coordinatorSlug/member/:memberId/profile', wrap(async (req, res) => {
    const member = await memberInCohort(req);
    if (!member) { res.status(404).json({ error: 'member not found' }); return; }
    // What the coordination's own table says about this organisation — read
    // off the newest confirmed file each time, never stored on the record
    // (docs/synergy-outside-documents.md). Coordinator-only, like this route.
    let coordination: CoordinationNote | null = null;
    try {
      const cohort = (req as any).cohort;
      coordination = (await coordinationNotes(cohort.id, cohort?.settings as CohortSettings | null))?.(member.id) ?? null;
    } catch (err: any) {
      console.warn(`[network-files] coordination note for ${member.id} unavailable:`, err?.message || err);
    }
    if (!member.cboStateId) { res.json({ profile: null, coordination }); return; }
    let state = getCboState(member.cboStateId);
    if (!state) state = (await loadCboFromDb(member.cboStateId))?.state;
    if (!state) { res.json({ profile: null, coordination }); return; }
    res.json({
      coordination,
      profile: {
        phase: state.phase,
        sections: state.sections,
        // Phase-3 metrics wait for Encontro 4 (`shownMaturity`) — the drawer says so.
        maturityScores: shownMaturity(state).scores,
        totalMaturityScore: shownMaturity(state).total,
        maturityHeld: shownMaturity(state).held,
        gaps: state.gaps,
        // Quiet incidents of this session — coordinator-only. shared/session-health.ts
        health: readHealth(state),
      },
    });
  }));

  // ──────────────────────────────────────────────────────────────────────
  // Context bundle — one org, one zip, readable by a person or an agent.
  // JVP 2026-08-03: "an export button which downloads a folder with all that
  // we have that you or another agent can read to get the full context bundle
  // of that org." Built server-side because it needs the profile, the whole
  // transcript, AND the blob originals — the drawer has none of the last two in
  // full, and reassembling them client-side would mean N+1 fetches over the
  // coordinator's connection.
  //
  // Ownership-gated by the :coordinatorSlug param guard + memberInCohort, like
  // every other member read here.
  // ──────────────────────────────────────────────────────────────────────
  /**
   * The two documents the organisation itself downloads, for the coordinator.
   *
   * ⚠️ Until now nobody on the coordination side could read what an
   * organisation actually left Encontro 3 with. The portfolio's whole purpose
   * is carrying these forward — pooling the studies, taking the recurring-money
   * gap to the prefeitura — and the only way to see one was to be the org.
   *
   * Cohort-scoped and coordinator-authenticated rather than linking to
   * /api/cbo/:id, so reading a member's document never requires handing a
   * coordinator that member's cbo id. Same builders, rebuilt from live state,
   * so what a coordinator reads is exactly what the organisation has.
   */
  app.get('/api/cohort/:coordinatorSlug/member/:memberId/document/:kind', wrap(async (req, res) => {
    const member = await memberInCohort(req);
    if (!member) { res.status(404).json({ error: 'member not found' }); return; }
    const kind = String(req.params.kind);
    if (kind !== 'nota' && kind !== 'rota' && kind !== 'comparacao' && kind !== 'cenario' && kind !== 'prenota') { res.status(404).json({ error: 'unknown document' }); return; }
    if (!member.cboStateId) { res.status(404).send('sem registro'); return; }

    let state = getCboState(member.cboStateId) ?? null;
    if (!state) state = (await loadCboFromDb(member.cboStateId))?.state ?? null;
    if (!state) { res.status(404).send('sem registro'); return; }

    const lang = req.query.lang === 'en' || (state as any)?.metadata?.language === 'en' ? 'en' : 'pt';
    const asRecord = (id: string) =>
      Object.fromEntries(
        Object.entries(((state!.sections as any)?.[id]?.fields ?? {}) as Record<string, { value?: unknown }>)
          .map(([k, v]) => [k, String(v?.value ?? '')]),
      );
    const site = healSite(asRecord('intervention_site'));
    const type = asRecord('intervention_type');
    const areaM2 = Number(site.site_area_m2) || 0;
    const input = {
      site,
      org: asRecord('org_profile'),
      solutions: (type.chosen_solutions ?? '').split(',').map(v => v.trim()).filter(Boolean),
      ...(areaM2 ? { areaM2 } : {}),
      w3: { ...type, ...asRecord('impact_monitoring'), ...asRecord('operations_sustain') },
      // The coordinator's copy is the SAME document the organisation gets, and
      // that includes the cohort layer the authored prose may have cited.
      cohort: await cohortLinesFor(member.cboStateId, lang).catch(() => []),
      cityMap: cityMapFor(site),
      census: censusForSite(site),
    };

    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    if (kind === 'prenota') {
      const full = await prenoteInputFor(member.cboStateId, state.sections, lang, { orgId: member.orgId, cohortLines: cohortLinesFor, photoUrl: id => `/api/cohort/${req.params.coordinatorSlug}/member/${member.id}/documents/${id}/file` });
      res.send(renderPrenoteHtml(buildPrenote(full, lang), lang));
      return;
    }
    if (kind === 'comparacao' || kind === 'cenario') {
      const tests = seedTestsFromChosen(parseTests(type.solution_tests_json), input.solutions);
      const cmp = buildComparison(input as any, tests, lang, type.technical_note || null);
      if (kind === 'comparacao') { res.send(renderComparisonHtml(cmp, lang)); return; }
      const col = cmp.columns.find(c => c.solutionId === String(req.query.solution ?? ''));
      if (!col) { res.status(404).send('cenário não testado'); return; }
      res.send(renderScenarioHtml(col, cmp, lang));
      return;
    }
    if (kind === 'rota') {
      let observations: any[] = [];
      try {
        const advice = type._advice_json ? JSON.parse(type._advice_json) : null;
        observations = (advice?.observations ?? []).map((o: any) => ({ kind: o.kind, text: o.textPt, basedOn: o.basedOn }));
      } catch { observations = []; }
      res.send(renderRoadmapHtml(buildRoadmap(input as any, lang, observations), lang));
      return;
    }
    const note = buildConceptNote(input as any, lang);
    const authored = applyStoredAuthoring(note, type._concept_note_json, lang);
    res.send(renderConceptNoteHtml(authored.note, lang));
  }));

  app.get('/api/cohort/:coordinatorSlug/member/:memberId/export', wrap(async (req, res) => {
    const member = await memberInCohort(req);
    if (!member) { res.status(404).json({ error: 'member not found' }); return; }

    let state: CboState | null = null;
    let messages: any[] = [];
    if (member.cboStateId) {
      state = getCboState(member.cboStateId) ?? null;
      messages = getCboMessages(member.cboStateId);
      if (!state || messages.length === 0) {
        const persisted = await loadCboFromDb(member.cboStateId);
        state = state ?? persisted?.state ?? null;
        if (messages.length === 0) messages = persisted?.messages ?? [];
      }
    }

    const rows = await listDocumentsForScope({ orgId: member.orgId, cboStateId: member.cboStateId });
    const docs: BundleDoc[] = [];
    for (const d of rows) {
      // Originals are best-effort: a doc whose blob is gone (or predates blob
      // storage) still appears in context.md with its extracted text, which is
      // the part that carries meaning. Failing the whole export over one
      // missing attachment would be the wrong trade.
      let bytes: Buffer | null = null;
      if (d.storageKey) bytes = await getObject(d.storageKey).catch(() => null);
      docs.push({
        filename: d.filename,
        kind: d.kind,
        purpose: d.purpose ?? null,
        droppedInPhase: d.droppedInPhase,
        summary: d.summary,
        fullText: d.fullText,
        bytes,
      });
    }

    const input = {
      orgName: member.orgName || 'organização',
      bairro: member.neighborhood,
      state,
      messages,
      docs,
      generatedAt: new Date().toISOString().slice(0, 16).replace('T', ' '),
    };

    // The coordination's own copy: the folder an organisation downloads for itself is built without this.
    const callNotes = await boardData((req as any).cohort.id, 'pt').then(d => notesFor(d.calls, [member.id]).flatMap(noteLines)).catch(() => [] as string[]);
    const zip = new JSZip();
    zip.file('context.md', buildContextMarkdown({ ...input, callNotes }));
    zip.file('transcricao.md', buildTranscriptMarkdown(input));
    zip.file('perfil.json', JSON.stringify({
      // ⚠️ WHICH RECORD THIS IS. A test copy is a whole new cbo_state under the
      // same org name; two exports downloaded in one minute disagreed because
      // they were two rows, and neither said so.
      cboStateId: state?.id ?? member.cboStateId ?? null,
      memberId: member.id,
      exportedAt: new Date().toISOString(),
      updatedAt: (state as any)?.metadata?.updatedAt ?? null,
      excludeFromPortfolio: !!member.excludeFromPortfolio,
      // The session's own incidents travel with the record — a coordinator
      // diagnosing a bad export should not need the server console.
      health: (state as any)?.metadata?.health ?? [],
      orgName: member.orgName,
      neighborhood: member.neighborhood,
      phase: state?.phase ?? null,
      unlockedPhases: member.unlockedPhases ?? null,
      sections: state?.sections ?? null,
      maturityScores: state?.maturityScores ?? null,
      totalMaturityScore: state?.totalMaturityScore ?? null,
      gaps: state?.gaps ?? null,
    }, null, 2));
    const files = zip.folder('arquivos')!;
    const used = new Set<string>();
    for (const d of docs) {
      // Two uploads can share a filename ("foto.jpg"); a zip entry collision
      // would silently drop one.
      let name = d.filename || 'arquivo';
      if (used.has(name)) {
        const dot = name.lastIndexOf('.');
        const stem = dot > 0 ? name.slice(0, dot) : name;
        const ext = dot > 0 ? name.slice(dot) : '';
        let n = 2;
        while (used.has(`${stem}-${n}${ext}`)) n++;
        name = `${stem}-${n}${ext}`;
      }
      used.add(name);
      if (d.bytes) files.file(name, d.bytes);
      else if (d.fullText) files.file(`${name}.txt`, d.fullText);
    }

    const buf = await zip.generateAsync({ type: 'nodebuffer' });
    const safe = (member.orgName || 'org').normalize('NFD').replace(/[̀-ͯ]/g, '')
      .replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-|-$/g, '').toLowerCase() || 'org';
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="${safe}-contexto.zip"`);
    res.send(buf);
  }));

  // Invite a CBO — slugs are human-readable, derived from the org name.
  // "Horta Comunitária Cascata" → /cbo-profile?cbo=horta-comunitaria-cascata
  app.post('/api/cohort/:coordinatorSlug/invite', wrap(async (req, res) => {
    const cohort = await findCohortByCoordinatorSlug(req.params.coordinatorSlug);
    if (!cohort) { res.status(404).json({ error: 'cohort not found' }); return; }

    // orgType (EF-5): 'community' (default) or 'implementer'. The hardcoded
    // 'community' was exactly wrong for the August implementer cohort — the
    // agent's tier/type calibration starts from the org row, so the invite is
    // where the coordinator declares it.
    const { orgName, neighborhood, role, origin, orgType } = req.body ?? {};
    if (!orgName) { res.status(400).json({ error: 'orgName required' }); return; }

    const memberSlug = await uniqueMemberSlug(slugify(orgName));

    // Inherit the cohort's already-opened workshops. Previously every new
    // invitee got `[1]` regardless of cohort state — which broke the case
    // where the coordinator had already opened W2 (or beyond) and then
    // invited a new member: the member's CBO page would never show the
    // green "next workshop unlocked" banner because their unlockedPhases
    // didn't include the opened phase. Phase 1 is always included so
    // brand-new cohorts (no openedAt anywhere) still let the first encontro
    // start.
    const workshops = (cohort.settings as CohortSettings | null)?.workshops ?? [];
    const openedPhases = workshops
      .filter(w => !!w.openedAt)
      .map(w => Number(w.unlocksPhase))
      .filter(n => Number.isFinite(n) && n >= 1);
    const unlockedPhases = Array.from(new Set([1, ...openedPhases])).sort((a, b) => a - b);

    // Every invited org now gets a real organization entity (the platform
    // spine). Default type 'community' for cohort invites; the coordinator can
    // reclassify an implementer later. Best-effort — a failure here must not
    // block the invite, so org_id just stays null and the backfill picks it up.
    let orgId: string | null = null;
    try {
      // Reuse an existing same-name org in this cohort (e.g. a previously
      // removed member being re-invited): its identity, documents, and any
      // profile the platform accumulated come back, instead of minting a
      // duplicate organizations row (name has no unique constraint).
      const [existingOrg] = await db.select().from(organizations)
        .where(and(eq(organizations.name, String(orgName)), eq(organizations.cohortId, cohort.id)))
        .limit(1);
      if (existingOrg) {
        orgId = existingOrg.id;
        // The invite is where the coordinator declares the type (EF-5) — an
        // explicit implementer re-invite upgrades a reused community/unknown row.
        if (orgType === 'implementer' && existingOrg.type !== 'implementer') {
          await db.update(organizations).set({ type: 'implementer' }).where(eq(organizations.id, existingOrg.id));
        }
      } else {
        const org = await createOrganization({ name: orgName, city: 'porto-alegre', type: orgType === 'implementer' ? 'implementer' : 'community', cohortId: cohort.id });
        orgId = org.id;
      }
    } catch (e: any) {
      console.error('[cohort] org creation failed on invite (continuing, backfill will link):', e?.message || e);
    }

    const [member] = await db.insert(cohortMembers).values({
      cohortId: cohort.id,
      orgId,
      memberSlug,
      // Unguessable invite-link credential (nanoid 24). The link shared via
      // WhatsApp carries this, not the org-name-derived slug.
      capabilityToken: slug(),
      orgName,
      neighborhood: neighborhood || null,
      role: role === 'alternate' ? 'alternate' : 'priority',
      origin: origin === 'external' ? 'external' : 'cohort',
      unlockedPhases,
    }).returning();
    res.json({ member });
  }));

  // ═══ PROFILE — everything an organisation has shared, for a person ═════════
  // (shared/org-profile.ts). One organisation, or the whole cohort with a page
  // break between them — which is what gets printed before a convening.
  async function profileOf(member: typeof cohortMembers.$inferSelect, lang: 'pt' | 'en') {
    let state: CboState | null = null;
    if (member.cboStateId) state = getCboState(member.cboStateId) ?? (await loadCboFromDb(member.cboStateId).catch(() => null))?.state ?? null;
    const rows = await listDocumentsForScope({ orgId: member.orgId, cboStateId: member.cboStateId }).catch(() => []);
    const siteRec = Object.fromEntries(Object.entries((state?.sections as any)?.intervention_site?.fields ?? {}).map(([k, f]: [string, any]) => [k, f?.value == null ? undefined : String(f.value)])) as Record<string, string | undefined>;
    return buildOrgProfile({
      orgName: member.orgName,
      neighborhood: member.neighborhood,
      // The risk bars read the bairro the pin is in (siteHealing.ts), never a list's first name.
      state: healStateSite(state),
      lang,
      census: censusForSite(siteRec),
      // ⚠️ Only a CAPTION prints under a photo — never the old literal
      // description (English, "No visible text. Description: …"). A photo not
      // captioned yet prints without one until the boot backfill reaches it.
      docs: rows.map((d: any) => ({ id: d.id, filename: d.filename, kind: d.kind, summary: d.kind === 'image' && !isPhotoCaption(d.summary, d.fullText) ? null : d.summary, hasOriginal: !!d.storageKey })),
    });
  }
  const profileLang = (req: Request, cohort: any): 'pt' | 'en' =>
    req.query.lang === 'en' ? 'en' : req.query.lang === 'pt' ? 'pt' : ((cohort?.settings as CohortSettings | null)?.language === 'en' ? 'en' : 'pt');

  // ⚠️ …/member/:id/profile is the drawer's Perfil tab (JSON). The printed page is its own path.
  app.get('/api/cohort/:coordinatorSlug/member/:memberId/profile/print', wrap(async (req, res) => {
    const member = await memberInCohort(req);
    if (!member) { res.status(404).send('Not found'); return; }
    const cohort = (req as any).cohort;
    const lang = profileLang(req, cohort);
    const profile = await profileOf(member, lang);
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.send(renderOrgProfilesHtml([profile], [{
      cohortName: cohort?.name ?? null,
      photoUrl: id => `/api/cohort/${req.params.coordinatorSlug}/member/${member.id}/documents/${id}/file`,
    }], lang));
  }));

  // Every organisation on the roster, one per page — "baixar todos".
  app.get('/api/cohort/:coordinatorSlug/profiles', wrap(async (req, res) => {
    const cohort = (req as any).cohort;
    const lang = profileLang(req, cohort);
    const members = await db.select().from(cohortMembers).where(eq(cohortMembers.cohortId, cohort.id));
    members.sort((a, b) => a.orgName.localeCompare(b.orgName, 'pt-BR'));
    const profiles = [];
    const opts = [];
    for (const m of members) {
      profiles.push(await profileOf(m, lang));
      opts.push({ cohortName: cohort?.name ?? null, photoUrl: (id: string) => `/api/cohort/${req.params.coordinatorSlug}/member/${m.id}/documents/${id}/file` });
    }
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.send(renderOrgProfilesHtml(profiles, opts.length ? opts : [{ cohortName: cohort?.name ?? null, photoUrl: () => '' }], lang));
  }));

  /** The Projects page as one zip: applications, suggested projects, report, profiles (server/services/projectsPackage.ts). */
  app.get('/api/cohort/:coordinatorSlug/projects.zip', wrap(async (req, res) => {
    const cohort = (req as any).cohort as typeof cohorts.$inferSelect, lang = langOf(req);
    const [board, suggested, report, calls, allMembers] = await Promise.all([
      boardData(cohort.id, lang), suggestedProjects(cohort), synergyPage(req, cohort.id, null),
      db.select().from(cohortCallFiles).where(eq(cohortCallFiles.cohortId, cohort.id)),
      db.select().from(cohortMembers).where(eq(cohortMembers.cohortId, cohort.id)),
    ]);
    const members = splitLeftNetwork(cohort, allMembers).members.filter(m => !m.excludeFromPortfolio).sort((a, b) => (a.orgName ?? '').localeCompare(b.orgName ?? '', 'pt-BR'));
    const applications = await Promise.all(calls.filter(c => c.reading).map(async c => ({
      overview: await overviewOf(cohort, c, lang),
      originals: await Promise.all((await listDocumentsForScope({ orgId: callScope(c.id) })).map(async d => ({ filename: d.filename, bytes: d.storageKey ? await getObject(d.storageKey).catch(() => null) : null }))),
    })));
    const zip = await buildProjectsZip({
      network: cohort.name ?? 'Rede', lang, at: new Date(), applications,
      suggestedHtml: suggested.groups.length ? await suggestedHtml(cohort, suggested) : null,
      reportHtml: report?.html ?? null, reportAt: report?.at ? new Date(report.at).toISOString().slice(0, 10) : null,
      groups: suggested.groups.map(g => {
        const card = projectCard(g.memberIds, board.orgs, lang);
        return { title: g.title || g.narrative?.title || card.orgNames.join(' + '), organisations: card.orgNames, solutions: card.solutions, budget: card.budget, unpriced: card.unpriced, horizon: card.horizonLabel,
          why: g.narrative?.why ?? card.reason, synergies: g.narrative?.synergies ?? [], cautions: g.narrative?.cautions ?? [], story: ('story' in g ? g.story as string | undefined : '') ?? '' };
      }),
      organisations: await Promise.all(members.map(async m => {
        const org = board.orgs.find(o => o.memberId === m.id), pre = board.prenotes.get(m.id);
        const profile = await profileOf(m, lang);
        return { name: m.orgName ?? '', bairro: org?.bairro || m.neighborhood || '', solution: org?.solutionLabel ?? '', budget: org?.budget ?? null,
          facts: pre ? prenoteFacts(m.orgName ?? '', pre, board.notes.get(m.id) ?? []) : '',
          // Photographs live behind the coordinator's login: a page in a folder cannot show them.
          profileHtml: renderOrgProfilesHtml([{ ...profile, photos: [] }], [{ cohortName: cohort.name ?? null, photoUrl: () => '' }], lang) };
      })),
    });
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="${lang === 'en' ? 'projects' : 'projetos'}-${new Date().toISOString().slice(0, 10)}.zip"`);
    res.setHeader('Cache-Control', 'no-store');
    res.send(zip);
  }));

  // ═══ PUBLICATION DATA — the Rede's package, built live (server/services/publicationPackage.ts) ═══
  // Everything but the maps is computed at the click from the records as they
  // stand; the maps are the last upload (scripts/publication-maps.ts), with the
  // pins they were drawn from, so a pin moved since is said out loud.
  const publicationOrgs = async (cohortId: string): Promise<PublicationOrg[]> => {
    const members = (await db.select().from(cohortMembers).where(eq(cohortMembers.cohortId, cohortId)))
      .filter(m => !m.excludeFromPortfolio && m.cboStateId);
    const ids = members.map(m => m.cboStateId!);
    const rows = ids.length ? await db.select({ id: cboStates.id, sections: cboStates.sections }).from(cboStates).where(inArray(cboStates.id, ids)) : [];
    const stored = new Map(rows.map(r => [r.id, r.sections]));
    return members.map(m => {
      const sections: any = getCboState(m.cboStateId!)?.sections ?? stored.get(m.cboStateId!) ?? {};
      const site = Object.fromEntries(Object.entries(sections?.intervention_site?.fields ?? {}).map(([k, v]: [string, any]) => [k, v?.value]));
      return { memberId: m.id, orgName: m.orgName, neighborhood: m.neighborhood ?? null, site, memberSite: (m.site as any) ?? null };
    });
  };
  const mapsManifestOf = (cohort: any): MapsManifest | null => ((cohort.settings ?? {}) as CohortSettings).publicationMaps ?? null;

  app.get('/api/cohort/:coordinatorSlug/publication/status', wrap(async (req, res) => {
    const cohort = (req as any).cohort;
    const orgs = await publicationOrgs(cohort.id);
    const manifest = mapsManifestOf(cohort);
    res.json({ orgs: orgs.length, maps: manifest ? { renderedAt: manifest.renderedAt, stale: staleMapReasons(manifest, publicationPins(orgs)) } : null });
  }));

  // The pins the map renderer draws (scripts/publication-maps.ts).
  app.get('/api/cohort/:coordinatorSlug/publication/pins', wrap(async (req, res) => {
    res.json({ pins: publicationPins(await publicationOrgs((req as any).cohort.id)) });
  }));

  // The rendered maps: a ZIP whose manifest.json holds { renderedAt, pins }.
  app.post('/api/cohort/:coordinatorSlug/publication/maps', express.raw({ type: ['application/zip', 'application/octet-stream'], limit: '80mb' }), wrap(async (req, res) => {
    const cohort = (req as any).cohort;
    const body = req.body as Buffer;
    if (!Buffer.isBuffer(body) || !body.length) { res.status(400).json({ error: 'send the maps as a ZIP body' }); return; }
    const inner = await JSZip.loadAsync(body).catch(() => null);
    const manifestRaw = inner ? await inner.file('manifest.json')?.async('string') : null;
    let m: any = null;
    try { m = manifestRaw ? JSON.parse(manifestRaw) : null; } catch { m = null; }
    if (!m?.renderedAt || !Array.isArray(m?.pins)) { res.status(400).json({ error: 'manifest.json with renderedAt and pins is required' }); return; }
    const blobKey = `publication/${cohort.id}/maps.zip`;
    const stored = await putObject(blobKey, body);
    if (!stored) { res.status(503).json({ error: 'storage unavailable' }); return; }
    const [fresh] = await db.select({ settings: cohorts.settings }).from(cohorts).where(eq(cohorts.id, cohort.id)).limit(1);
    const cur = (fresh?.settings ?? cohort.settings ?? {}) as CohortSettings;
    const manifest: MapsManifest = { renderedAt: String(m.renderedAt), pins: m.pins, blobKey };
    await db.update(cohorts).set({ settings: { ...cur, publicationMaps: manifest } }).where(eq(cohorts.id, cohort.id));
    res.json({ ok: true, renderedAt: manifest.renderedAt, files: Object.keys(inner!.files).filter(n => !inner!.files[n].dir).length });
  }));

  app.get('/api/cohort/:coordinatorSlug/publication.zip', wrap(async (req, res) => {
    const cohort = (req as any).cohort;
    const orgs = await publicationOrgs(cohort.id);
    const manifest = mapsManifestOf(cohort);
    const mapsZip = manifest ? await getObject(manifest.blobKey).catch(() => null) : null;
    const buf = await buildPublicationZip(orgs, { cohortName: cohort.name ?? null, maps: manifest && mapsZip ? { manifest, zip: mapsZip } : null });
    const day = new Date().toISOString().slice(0, 10);
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="dados-da-publicacao-${day}.zip"`);
    res.setHeader('Cache-Control', 'no-store');
    res.send(buf);
  }));

  // Just the maps (the last upload) — "Mapas (ZIP)". 404 until one is uploaded.
  app.get('/api/cohort/:coordinatorSlug/publication/maps.zip', wrap(async (req, res) => {
    const cohort = (req as any).cohort;
    const manifest = mapsManifestOf(cohort);
    const mapsZip = manifest ? await getObject(manifest.blobKey).catch(() => null) : null;
    if (!manifest || !mapsZip) { res.status(404).json({ error: 'no maps uploaded yet' }); return; }
    const buf = await buildMapsZip({ manifest, zip: mapsZip }, publicationPins(await publicationOrgs(cohort.id)));
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="mapas-de-ameaca-${manifest.renderedAt.slice(0, 10)}.zip"`);
    res.setHeader('Cache-Control', 'no-store');
    res.send(buf);
  }));

  // The publication tables as one workbook — "Planilha (Excel)", built at the click.
  app.get('/api/cohort/:coordinatorSlug/publication.xlsx', wrap(async (req, res) => {
    const cohort = (req as any).cohort;
    const tables = orgTables(await publicationOrgs(cohort.id), mapsManifestOf(cohort));
    const stamp = new Date().toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' });
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="dados-da-publicacao-${new Date().toISOString().slice(0, 10)}.xlsx"`);
    res.setHeader('Cache-Control', 'no-store');
    res.send(await buildPublicationWorkbook(tables, { cohortName: cohort.name ?? null, stamp }));
  }));

  // A document's original bytes, for the coordinator — the profile's photographs.
  app.get('/api/cohort/:coordinatorSlug/member/:memberId/documents/:docId/file', wrap(async (req, res) => {
    const member = await memberInCohort(req);
    if (!member) { res.status(404).send('Not found'); return; }
    const doc = await getDocumentForScope(req.params.docId, { orgId: member.orgId, cboStateId: member.cboStateId });
    if (!doc?.storageKey) { res.status(404).send('Not found'); return; }
    const bytes = await getObject(doc.storageKey).catch(() => null);
    if (!bytes) { res.status(404).send('Not found'); return; }
    res.setHeader('Content-Type', doc.mimeType || 'application/octet-stream');
    res.setHeader('Cache-Control', 'private, max-age=300');
    res.send(bytes);
  }));

  // ═══ SNAPSHOTS — an organisation's record, portable (docs/test-orgs.md) ════
  // Export one organisation's record as JSON; import it as a NEW member (here
  // or in another environment); or clone a member in place. `asOf:
  // 'end-of-e2'` lands the copy where the original stood when Encontro 3
  // opened. Copies are kept out of the portfolio analysis by default and never
  // touch the organisation they were made from.
  async function snapshotOf(member: typeof cohortMembers.$inferSelect, cohortName: string | null): Promise<StateSnapshot | null> {
    if (!member.cboStateId) return null;
    let state = getCboState(member.cboStateId) ?? null;
    let messages: any[] = getCboMessages(member.cboStateId);
    if (!state || messages.length === 0) {
      const persisted = await loadCboFromDb(member.cboStateId);
      state = state ?? persisted?.state ?? null;
      if (messages.length === 0) messages = persisted?.messages ?? [];
    }
    if (!state) return null;
    const rows = await listDocumentsForScope({ orgId: member.orgId, cboStateId: member.cboStateId }).catch(() => []);
    return buildSnapshot({
      state,
      orgName: member.orgName,
      neighborhood: member.neighborhood,
      cohortName,
      messages: messages.map((m: any) => ({ role: m.role, content: m.content, messageType: m.messageType ?? null, timestamp: m.timestamp })),
      docs: rows.map((d: any) => ({ filename: d.filename, kind: d.kind, purpose: d.purpose, droppedInPhase: d.droppedInPhase, summary: d.summary, fullText: d.fullText })),
    });
  }

  async function createMemberFromSnapshot(
    cohort: { id: string; settings: unknown },
    raw: StateSnapshot,
    opts: {
      orgName?: string; asOf: AsOf; keepContacts?: boolean; includeInPortfolio?: boolean;
      /** A whole-cohort import (shared/cohort-bundle.ts) carries the member row too, and keeps the name as it was. */
      member?: Pick<BundleMember, 'role' | 'path' | 'inspirationPicks' | 'unlockedPhases' | 'site'>;
    },
  ) {
    let snap = opts.asOf === 'end-of-e2' ? trimToEndOfE2(raw) : raw;
    if (!opts.keepContacts) snap = stripContacts(snap);
    const orgName = (opts.orgName || '').trim() || (opts.member ? snap.orgName : testCopyName(snap.orgName));

    const state = createEmptyCboState('porto-alegre');
    state.orgName = orgName;
    state.phase = Math.max(1, Math.min(6, snap.phase || 1));
    if (snap.language) state.metadata.language = snap.language;
    for (const [sectionId, fields] of Object.entries(snap.sections)) {
      const section = (state.sections as any)[sectionId];
      if (!section) continue;
      for (const [k, f] of Object.entries(fields)) {
        section.fields[k] = { value: String(f.value), confidence: (f.confidence ?? 'high') as any, source: f.source ?? 'user', userEdited: false };
      }
      section.lastUpdatedBy = 'agent';
    }
    // The copy carries its own name — the prefill would otherwise show the original's.
    if ((state.sections as any).org_profile?.fields?.org_name) (state.sections as any).org_profile.fields.org_name.value = orgName;
    state.maturityScores = snap.maturityScores
      .filter(m => Number.isFinite(m.score))
      .map(m => ({ metric: m.metric as any, score: Math.max(0, Math.min(3, Math.round(m.score))) as 0 | 1 | 2 | 3, justification: m.justification ?? 'snapshot' }));
    state.totalMaturityScore = state.maturityScores.reduce((n, m) => n + m.score, 0);
    state.priorityFlags = snap.priorityFlags.map(f => ({ flag: f.flag as any, met: !!f.met, notes: f.notes }));
    setCboState(state.id, state);
    for (const m of snap.messages ?? []) {
      if (!m?.content || (m.role !== 'user' && m.role !== 'assistant')) continue;
      addCboMessage(state.id, { role: m.role, content: m.content, messageType: (m.messageType ?? undefined) as any, timestamp: m.timestamp ?? new Date().toISOString() });
    }
    await flushNow(state.id);

    let orgId: string | null = null;
    try {
      const org = await createOrganization({ name: orgName, city: 'porto-alegre', type: 'community', cohortId: cohort.id });
      orgId = org.id;
      await linkCboStateToOrg(state.id, orgId).catch(() => {});
    } catch (e: any) {
      console.error('[snapshot] org creation failed (continuing):', e?.message || e);
    }
    for (const d of snap.docs ?? []) {
      if (!d?.filename) continue;
      await createDocument({
        orgId, cboStateId: state.id, filename: d.filename, kind: (d.kind ?? null) as any, purpose: (d.purpose ?? null) as any,
        fullText: d.fullText ?? null, summary: d.summary ?? null, droppedInPhase: d.droppedInPhase ?? null, source: 'upload', parseStatus: 'parsed',
      }).catch(e => console.error('[snapshot] document copy failed (continuing):', e?.message || e));
    }

    // Whatever the cohort has opened, plus everything up to the phase the copy
    // is about to enter — an end-of-E2 copy must be able to start Encontro 3.
    const workshops = (cohort.settings as CohortSettings | null)?.workshops ?? [];
    const opened = workshops.filter(w => !!w.openedAt).map(w => Number(w.unlocksPhase)).filter(n => Number.isFinite(n) && n >= 1);
    const upTo = opts.asOf === 'end-of-e2' ? 3 : state.phase;
    const unlockedPhases = Array.from(new Set([...Array.from({ length: upTo }, (_, i) => i + 1), ...opened, ...(opts.member?.unlockedPhases ?? [])])).sort((a, b) => a - b);

    const [member] = await db.insert(cohortMembers).values({
      cohortId: cohort.id,
      orgId,
      memberSlug: await uniqueMemberSlug(slugify(orgName)),
      capabilityToken: slug(),
      orgName,
      neighborhood: snap.neighborhood,
      role: opts.member?.role ?? 'priority',
      origin: 'cohort',
      unlockedPhases,
      cboStateId: state.id,
      snapshotPhase: state.phase,
      ...(opts.member ? { path: opts.member.path, inspirationPicks: opts.member.inspirationPicks, site: opts.member.site } : {}),
      // A copy is for testing a flow. It stays on the roster and out of the
      // synergy analysis unless the coordinator says otherwise.
      excludeFromPortfolio: !opts.includeInPortfolio,
    }).returning();
    return { member, summary: describeSnapshot(snap) };
  }

  app.get('/api/cohort/:coordinatorSlug/member/:memberId/snapshot', wrap(async (req, res) => {
    const member = await memberInCohort(req);
    if (!member) { res.status(404).json({ error: 'member not found' }); return; }
    const cohort = (req as any).cohort;
    const snap = await snapshotOf(member, cohort?.name ?? null);
    if (!snap) { res.status(404).json({ error: 'this organisation has no session yet' }); return; }
    const out = req.query.asOf === 'end-of-e2' ? trimToEndOfE2(snap) : snap;
    const file = `${slugify(member.orgName)}${req.query.asOf === 'end-of-e2' ? '-fim-do-e2' : ''}.snapshot.json`;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${file}"`);
    res.send(JSON.stringify(out, null, 2));
  }));

  app.post('/api/cohort/:coordinatorSlug/members/import', wrap(async (req, res) => {
    const cohort = (req as any).cohort;
    let snap: StateSnapshot;
    try { snap = parseSnapshot(req.body?.snapshot); }
    catch (e: any) { res.status(400).json({ error: e?.message || 'not a snapshot' }); return; }
    const asOf: AsOf = req.body?.asOf === 'as-is' ? 'as-is' : 'end-of-e2';
    const out = await createMemberFromSnapshot(cohort, snap, {
      orgName: req.body?.orgName, asOf, keepContacts: req.body?.keepContacts === true, includeInPortfolio: req.body?.includeInPortfolio === true,
    });
    res.json(out);
  }));

  // Who accepted the data term — one row per organisation on the board
  // (pending ones too); `?all=1` is every acceptance with its evidence columns.
  app.get('/api/cohort/:coordinatorSlug/data-term.csv', wrap(async (req, res) => {
    const cohort = (req as any).cohort as typeof cohorts.$inferSelect;
    const rows = await db.select().from(cohortMembers).where(eq(cohortMembers.cohortId, cohort.id));
    const { members } = splitLeftNetwork(cohort, rows);
    const all = req.query.all === '1';
    const csv = await acceptancesCsv(cohort.id, members.map(m => ({ id: m.id, orgName: m.orgName })), all);
    const day = new Date().toISOString().slice(0, 10);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="aceites-termo-de-dados${all ? '-historico' : ''}-${day}.csv"`);
    res.send(csv);
  }));

  // ── A whole cohort, portable (shared/cohort-bundle.ts) ─────────────────────
  // Export every member as it stands, contacts stripped; import it elsewhere as
  // a NEW cohort. Production → staging, so the pre-portfolio and the projects
  // can be tried on what the real organisations said.
  app.get('/api/cohort/:coordinatorSlug/export', wrap(async (req, res) => {
    const cohort = (req as any).cohort as typeof cohorts.$inferSelect;
    const rows = await db.select().from(cohortMembers).where(eq(cohortMembers.cohortId, cohort.id));
    const members: Parameters<typeof buildBundle>[0]['members'] = [];
    for (const m of rows) {
      const snapshot = await snapshotOf(m, cohort.name);
      if (!snapshot) continue; // invited, never opened — nothing to carry
      members.push({
        snapshot,
        role: (m.role as any) ?? 'priority',
        path: (m.path as any) ?? null,
        inspirationPicks: (m.inspirationPicks as string[] | null) ?? [],
        unlockedPhases: (m.unlockedPhases as number[] | null) ?? [1],
        excludeFromPortfolio: !!m.excludeFromPortfolio,
        site: (m.site as any) ?? null,
      });
    }
    const bundle = buildBundle({ cohortName: cohort.name, settings: cohort.settings as CohortSettings, members });
    const file = `${slugify(cohort.name)}-${new Date().toISOString().slice(0, 10)}.coorte.json`;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${file}"`);
    res.send(JSON.stringify(bundle));
  }));

  // Admin only: a cohort is created. Every organisation keeps its name and lands
  // AS IT IS, in the analysis unless it was kept out of it at the source.
  app.post('/api/cohort/import', wrap(async (req, res) => {
    if (reqCoordinator(req)?.cohortId) { res.status(403).json({ error: 'only an admin can import a whole cohort' }); return; }
    let bundle: ReturnType<typeof parseBundle>;
    try { bundle = parseBundle(req.body?.bundle); }
    catch (e: any) { res.status(400).json({ error: e?.message || 'not a cohort file' }); return; }
    const day = new Date().toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', timeZone: 'America/Sao_Paulo' });
    const name = String(req.body?.name ?? '').trim() || `${bundle.cohortName} · cópia ${day}`;
    const workshops = bundle.workshops.length ? bundle.workshops : DEFAULT_WORKSHOPS;
    const [cohort] = await db.insert(cohorts).values({
      coordinatorSlug: slug(),
      name,
      settings: { workshops, ...(bundle.language ? { language: bundle.language } : {}) },
    }).returning();
    const failed: string[] = [];
    for (const m of bundle.members) {
      try {
        await createMemberFromSnapshot(cohort, m.snapshot, { asOf: 'as-is', includeInPortfolio: !m.excludeFromPortfolio, member: m });
      } catch (e: any) {
        console.error(`[cohort-import] ${m.snapshot.orgName} failed (continuing):`, e?.message || e);
        failed.push(m.snapshot.orgName);
      }
    }
    console.log(`[cohort-import] "${name}": ${bundle.members.length - failed.length}/${bundle.members.length} organisations`);
    res.status(201).json({ cohort, summary: describeBundle(bundle), failed });
  }));

  // ── Simulated Encontro 3 — staging only (server/services/e3Simulator.ts) ──
  // Which organisations could be walked through Encontro 3, which were, and
  // how the runs in flight are going. `enabled: false` on a deployment, and
  // the roster shows nothing.
  app.get('/api/cohort/:coordinatorSlug/simulations', wrap(async (req, res) => {
    const cohort = (req as any).cohort as typeof cohorts.$inferSelect;
    if (!simulationEnabled()) { res.json({ enabled: false, members: [], runs: [] }); return; }
    const rows = await db.select().from(cohortMembers).where(eq(cohortMembers.cohortId, cohort.id));
    const members = [];
    for (const m of rows) {
      const state = m.cboStateId ? (getCboState(m.cboStateId) ?? (await loadCboFromDb(m.cboStateId))?.state ?? null) : null;
      const gate = simEligibility(state);
      const sim = simulatedEncontros(state);
      members.push({
        memberId: m.id, eligible: gate.ok, reason: gate.ok ? null : gate.reason,
        // What a run would walk (e.g. [3, 4] or [4]) and what a model already walked.
        encontros: gate.ok ? gate.encontros : [], simulated: sim.length > 0, simulatedEncontros: sim,
      });
    }
    res.json({ enabled: true, members, runs: simulationRuns(rows.map(r => r.id)) });
  }));

  /** Queue the listed organisations (or every eligible one) — they run three at a time, in the background. */
  app.post('/api/cohort/:coordinatorSlug/simulate-e3', wrap(async (req, res) => {
    if (!simulationEnabled()) { res.status(403).json({ error: 'simulation is off in this environment' }); return; }
    const cohort = (req as any).cohort as typeof cohorts.$inferSelect;
    const wanted: string[] | null = Array.isArray(req.body?.memberIds) ? req.body.memberIds.map(String) : null;
    const rows = await db.select().from(cohortMembers).where(eq(cohortMembers.cohortId, cohort.id));
    const baseUrl = `http://127.0.0.1:${process.env.PORT || '5000'}`;
    let queued = 0;
    for (const m of rows) {
      if (wanted && !wanted.includes(m.id)) continue;
      if (!m.cboStateId) continue;
      const state = getCboState(m.cboStateId) ?? (await loadCboFromDb(m.cboStateId))?.state ?? null;
      if (!simEligibility(state).ok) continue;
      if (enqueueSimulation({ id: m.id, orgName: m.orgName, cboStateId: m.cboStateId }, baseUrl)) queued++;
    }
    res.json({ queued });
  }));

  app.post('/api/cohort/:coordinatorSlug/member/:memberId/clone', wrap(async (req, res) => {
    const member = await memberInCohort(req);
    if (!member) { res.status(404).json({ error: 'member not found' }); return; }
    const cohort = (req as any).cohort;
    const snap = await snapshotOf(member, cohort?.name ?? null);
    if (!snap) { res.status(400).json({ error: 'this organisation has no session to copy' }); return; }
    const asOf: AsOf = req.body?.asOf === 'as-is' ? 'as-is' : 'end-of-e2';
    // Same environment, same cohort, same coordinator: the contacts stay.
    const out = await createMemberFromSnapshot(cohort, snap, { orgName: req.body?.orgName, asOf, keepContacts: true, includeInPortfolio: false });
    res.json(out);
  }));

  // Update workshops
  app.patch('/api/cohort/:coordinatorSlug/workshops', wrap(async (req, res) => {
    const cohort = await findCohortByCoordinatorSlug(req.params.coordinatorSlug);
    if (!cohort) { res.status(404).json({ error: 'cohort not found' }); return; }

    const incoming = req.body?.workshops;
    if (!Array.isArray(incoming)) { res.status(400).json({ error: 'workshops must be an array' }); return; }

    // `openedAt` is NOT client-writable here. This route exists to edit the
    // cadence — names, dates, which phase a workshop unlocks. It used to accept
    // the whole array verbatim, so any edit from a page whose `cohort` object
    // predated an opening silently cleared `openedAt` for every workshop — and
    // unlike close-workshop it re-locked nobody, leaving the rail showing
    // "closed" while every org still had access. Opening and closing go through
    // their own endpoints, which move the flag and the members together.
    const existingByPhase = new Map(
      ((cohort.settings as CohortSettings | null)?.workshops ?? [])
        .map(w => [Number(w.unlocksPhase), w.openedAt ?? null]),
    );
    const workshops: WorkshopConfig[] = incoming.map((w: any) => {
      const unlocksPhase = Number(w.unlocksPhase) || 1;
      return {
        name: String(w.name ?? ''),
        date: w.date ? String(w.date) : null,
        unlocksPhase,
        openedAt: existingByPhase.get(unlocksPhase) ?? null,
      };
    });
    const settings: CohortSettings = { ...(cohort.settings as CohortSettings), workshops };
    await db.update(cohorts).set({ settings }).where(eq(cohorts.id, cohort.id));
    res.json({ ok: true });
  }));

  // Set the cohort's forced UI language ('pt' | 'en' | null to clear). Forces
  // that language for every org in the cohort, overriding browser detection.
  app.patch('/api/cohort/:coordinatorSlug/language', wrap(async (req, res) => {
    const cohort = await findCohortByCoordinatorSlug(req.params.coordinatorSlug);
    if (!cohort) { res.status(404).json({ error: 'cohort not found' }); return; }

    const raw = req.body?.language;
    const language = raw === 'pt' || raw === 'en' ? raw : undefined;
    const settings: CohortSettings = { ...(cohort.settings as CohortSettings), language };
    await db.update(cohorts).set({ settings }).where(eq(cohorts.id, cohort.id));
    res.json({ ok: true, language: language ?? null });
  }));

  // Rename the cohort. Only the display name changes — id, coordinatorSlug,
  // coordinator scoping, and member invite tokens are untouched, so live
  // invites keep working across a rename.
  app.patch('/api/cohort/:coordinatorSlug/name', wrap(async (req, res) => {
    const cohort = await findCohortByCoordinatorSlug(req.params.coordinatorSlug);
    if (!cohort) { res.status(404).json({ error: 'cohort not found' }); return; }

    const name = String(req.body?.name ?? '').trim();
    if (!name) { res.status(400).json({ error: 'name required' }); return; }
    await db.update(cohorts).set({ name }).where(eq(cohorts.id, cohort.id));
    res.json({ ok: true, name });
  }));

  // Unlock a phase — for one member, multiple members, or 'all'
  app.patch('/api/cohort/:coordinatorSlug/unlock', wrap(async (req, res) => {
    const cohort = await findCohortByCoordinatorSlug(req.params.coordinatorSlug);
    if (!cohort) { res.status(404).json({ error: 'cohort not found' }); return; }

    const { memberIds, phase } = req.body ?? {};
    const phaseNum = Number(phase);
    if (!phaseNum || phaseNum < 1 || phaseNum > 7) { res.status(400).json({ error: 'invalid phase' }); return; }

    const members = await attachOrgTiers(await attachDerivedSections(await attachDocCounts(await db.select().from(cohortMembers).where(eq(cohortMembers.cohortId, cohort.id)))));
    const targets = memberIds === 'all'
      ? members
      : members.filter(m => Array.isArray(memberIds) && memberIds.includes(m.id));

    for (const m of targets) {
      const current = Array.isArray(m.unlockedPhases) ? m.unlockedPhases : [1];
      if (current.includes(phaseNum)) continue;
      const next = [...current, phaseNum].sort((a, b) => a - b);
      await db.update(cohortMembers).set({ unlockedPhases: next }).where(eq(cohortMembers.id, m.id));
    }
    res.json({ ok: true, updated: targets.length });
  }));

  // Open a workshop — the exact mirror of close-workshop below, and the reason
  // this endpoint exists at all (JVP, 2026-08-03: "I restarted server for the
  // staging version and the W2 was closed, when I had opened it before").
  //
  // "Open for cohort" used to be TWO client-driven writes to two different
  // tables — PATCH /unlock (cohort_members.unlockedPhases, which actually gates
  // the org) then PATCH /workshops (cohorts.settings.workshops[].openedAt,
  // which the cadence rail displays). Three ways that drifts:
  //
  //   1. Neither call checked `r.ok`, and the success toast fired regardless.
  //      A failed or interrupted second write left the phase unlocked with the
  //      rail showing the workshop as never opened — silently.
  //   2. They are sequential and non-atomic. Navigate away between them and you
  //      get the same split.
  //   3. PATCH /workshops overwrites the whole array from the CLIENT's copy, so
  //      any later edit from a stale page nulls `openedAt` — and unlike this
  //      route's mirror below it re-locks nobody, leaving the rail saying
  //      "closed" while every org still has access.
  //
  // One request, one transaction, server-side merge. The client no longer
  // decides what `openedAt` was.
  app.patch('/api/cohort/:coordinatorSlug/open-workshop', wrap(async (req, res) => {
    const cohort = await findCohortByCoordinatorSlug(req.params.coordinatorSlug);
    if (!cohort) { res.status(404).json({ error: 'cohort not found' }); return; }

    const phaseNum = Number(req.body?.phase);
    if (!phaseNum || phaseNum < 1 || phaseNum > 7) { res.status(400).json({ error: 'invalid phase (1-7)' }); return; }
    // The date is the coordinator's local "today" — the server may be in
    // another timezone, and the cadence rail is a record of when the workshop
    // was actually held. Validated, never trusted raw into settings.
    const openedAt = /^\d{4}-\d{2}-\d{2}$/.test(String(req.body?.openedAt ?? ''))
      ? String(req.body.openedAt)
      : new Date().toISOString().slice(0, 10);

    const settings: CohortSettings = (cohort.settings as CohortSettings | null) ?? ({} as CohortSettings);
    const workshops: WorkshopConfig[] = (settings.workshops ?? []).map(w =>
      // Merge, don't replace: only this workshop's openedAt changes, and only
      // if it wasn't already stamped (re-opening keeps the original date).
      Number(w.unlocksPhase) === phaseNum && !w.openedAt ? { ...w, openedAt } : w);

    const members = await db.select().from(cohortMembers).where(eq(cohortMembers.cohortId, cohort.id));
    let unlocked = 0;

    await db.transaction(async tx => {
      await tx.update(cohorts).set({ settings: { ...settings, workshops } }).where(eq(cohorts.id, cohort.id));
      for (const m of members) {
        const current = Array.isArray(m.unlockedPhases) ? (m.unlockedPhases as number[]) : [1];
        if (current.includes(phaseNum)) continue;
        const next = [...current, phaseNum].sort((a, b) => a - b);
        await tx.update(cohortMembers).set({ unlockedPhases: next }).where(eq(cohortMembers.id, m.id));
        unlocked++;
      }
    });

    console.log(`[cohort] opened workshop phase ${phaseNum} for cohort ${cohort.id}: unlocked=${unlocked}/${members.length}`);
    res.json({ ok: true, phase: phaseNum, openedAt, unlocked, members: members.length });
  }));

  // Close a workshop — the reverse of "Open for cohort" (field ask 2026-07-16:
  // Rede SCbN POA opened W2 by mistake). Three things happen together:
  //   1. the workshop's `openedAt` is cleared in the cohort settings (the
  //      cadence rail shows it as next-up/locked again),
  //   2. the phase leaves every member's unlockedPhases (1 always stays —
  //      it's open-on-invite by design, which is also why phase 1 can't close),
  //   3. sessions already SITTING in the closed phase roll back to the highest
  //      phase still unlocked — gating only clamps entry, so without this an
  //      org that tapped the banner would keep running the closed encontro.
  // Everything the org typed stays: fields persist, and the E2 checkpoints
  // re-derive their position from saved fields, so reopening later resumes
  // exactly where they left off.
  app.patch('/api/cohort/:coordinatorSlug/close-workshop', wrap(async (req, res) => {
    const cohort = await findCohortByCoordinatorSlug(req.params.coordinatorSlug);
    if (!cohort) { res.status(404).json({ error: 'cohort not found' }); return; }

    const phaseNum = Number(req.body?.phase);
    if (!phaseNum || phaseNum < 2 || phaseNum > 7) { res.status(400).json({ error: 'invalid phase (2-7)' }); return; }

    const settings: CohortSettings = (cohort.settings as CohortSettings | null) ?? ({} as CohortSettings);
    const workshops: WorkshopConfig[] = (settings.workshops ?? []).map(w =>
      Number(w.unlocksPhase) === phaseNum ? { ...w, openedAt: null } : w);
    await db.update(cohorts).set({ settings: { ...settings, workshops } }).where(eq(cohorts.id, cohort.id));

    const members = await db.select().from(cohortMembers).where(eq(cohortMembers.cohortId, cohort.id));
    let relocked = 0;
    let rolledBack = 0;
    for (const m of members) {
      const current = Array.isArray(m.unlockedPhases) ? (m.unlockedPhases as number[]) : [1];
      if (!current.includes(phaseNum)) continue;
      const next = current.filter(p => p !== phaseNum);
      if (!next.includes(1)) next.push(1);
      next.sort((a, b) => a - b);
      const maxAllowed = Math.max(...next);
      await db.update(cohortMembers).set({
        unlockedPhases: next,
        // The roster snapshot mirrors the live phase — clamp it too, or the
        // dashboard keeps showing the closed workshop as in progress.
        snapshotPhase: Math.min(Number(m.snapshotPhase ?? 1) || 1, maxAllowed),
      }).where(eq(cohortMembers.id, m.id));
      relocked++;

      if (m.cboStateId) {
        try {
          const state = getCboState(m.cboStateId) ?? (await loadCboFromDb(m.cboStateId))?.state;
          if (state && state.phase === phaseNum) {
            state.phase = maxAllowed;
            setCboState(m.cboStateId, state);
            debouncedPersist(m.cboStateId);
            rolledBack++;
          }
        } catch (e: any) {
          console.error(`[cohort] close-workshop rollback failed for ${m.cboStateId}:`, e?.message || e);
        }
      }
    }
    console.log(`[cohort] closed workshop phase ${phaseNum} for cohort ${cohort.id}: relocked=${relocked} rolledBack=${rolledBack}`);
    res.json({ ok: true, relocked, rolledBack });
  }));

  // Member-facing read by unguessable capability token (the new invite-link
  // credential). Preferred over the legacy by-slug path. Returns memberSlug so
  // the client can keep making slug-based snapshot/support calls during the
  // backward-compatible transition (Phase 3a).
  // A project link resolves like a member link: the token is the credential.
  app.get('/api/project/by-token/:token', wrap(async (req, res) => {
    const project = await findProjectByToken(req.params.token);
    if (!project || project.archivedAt) { res.status(404).json({ error: 'project not found' }); return; }
    const cohort = await projectCohort(project);
    const rows = project.memberIds.length
      ? await db.select().from(cohortMembers).where(inArray(cohortMembers.id, project.memberIds))
      : [];
    const byId = new Map(rows.map(r => [r.id, r]));
    res.json({
      id: project.id,
      title: project.title,
      cboStateId: project.cboStateId,
      cohort: cohort ? { id: cohort.id, name: cohort.name, language: (cohort.settings as CohortSettings | null)?.language ?? null } : null,
      members: project.memberIds.map(id => byId.get(id)).filter(Boolean).map(m => ({
        id: m!.id, orgName: m!.orgName, neighborhood: m!.neighborhood ?? null,
      })),
    });
  }));

  // The brief as a document — rebuilt from every member's live record.
  app.get('/api/project/:projectId/brief', wrap(async (req, res) => {
    const project = await findProjectById(req.params.projectId);
    if (!project) { res.status(404).send('Not found'); return; }
    const cohort = await projectCohort(project);
    const lang = req.query.lang === 'en' || (cohort?.settings as CohortSettings | null)?.language === 'en' ? 'en' : 'pt';
    const brief = await projectBrief(project, lang);
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.send(renderProjectBriefHtml(brief, lang));
  }));

  // The multi-organisation note — rebuilt from every member's live record and
  // the project encontro's choices.
  app.get('/api/project/:projectId/note', wrap(async (req, res) => {
    const project = await findProjectById(req.params.projectId);
    if (!project) { res.status(404).send('Not found'); return; }
    const cohort = await projectCohort(project);
    const lang = req.query.lang === 'en' || (cohort?.settings as CohortSettings | null)?.language === 'en' ? 'en' : 'pt';
    const note = await projectNote(project, lang);
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.send(renderProjectNoteHtml(note, lang));
  }));

  // The joint proposal — the project's Encontro 4 page (shared/project-proposal.ts).
  // Same page as /api/cbo/:projectStateId/prenote, by project id.
  app.get('/api/project/:projectId/prenote', wrap(async (req, res) => {
    const project = await findProjectById(req.params.projectId);
    if (!project) { res.status(404).send('Not found'); return; }
    const cohort = await projectCohort(project);
    const lang = req.query.lang === 'en' || (cohort?.settings as CohortSettings | null)?.language === 'en' ? 'en' : 'pt';
    const joint = await jointPrenoteFor(project, lang);
    if (!joint) { res.status(404).send('Not found'); return; }
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.send(renderPrenoteHtml(joint.prenote, lang, { joint: true }));
  }));

  app.get('/api/cbo-member/by-token/:token', wrap(async (req, res) => {
    const member = await findMemberByToken(req.params.token);
    if (!member) { res.status(404).json({ error: 'member not found' }); return; }
    res.json(await buildMemberPayload(member));
  }));

  // Member-facing read (legacy: no auth beyond knowing the slug). Kept for
  // backward compat with already-issued links; retired in Phase 3b once links
  // are re-issued as capability-token URLs.
  app.get('/api/cbo-member/:memberSlug', wrap(async (req, res) => {
    const member = await findMemberBySlug(req.params.memberSlug);
    if (!member) { res.status(404).json({ error: 'member not found' }); return; }
    res.json(await buildMemberPayload(member));
  }));

  // The organisation accepts the data term (Section 10): name, role, the box,
  // "Aceitar". Same link credential as every member route. The gate is the
  // same for everyone (23 Oct), so a coordinator signed in on this browser is
  // recorded, not refused.
  app.post('/api/cbo-member/:memberSlug/data-term', wrap(async (req, res) => {
    const member = await findMemberBySlug(req.params.memberSlug);
    if (!member) { res.status(404).json({ error: 'member not found' }); return; }
    const coordinator = await getCoordinatorBySession((req as any).cookies?.[COORD_COOKIE]).catch(() => null);
    const result = await recordAcceptance(member, req.body ?? {}, {
      // Behind Replit's proxy req.ip is the proxy; the client is the first hop.
      ip: req.get('x-forwarded-for')?.split(',')[0]?.trim() || req.ip || null,
      userAgent: req.get('user-agent') ?? null,
      coordinatorSession: !!coordinator,
    });
    if (!result.ok) { res.status(result.status).json({ error: result.error }); return; }
    res.json({ dataTerm: result.status });
  }));

  // CBO submits a support request. Returns the created entry (with id).
  app.post('/api/cbo-member/:memberSlug/support-request', wrap(async (req, res) => {
    const member = await findMemberBySlug(req.params.memberSlug);
    if (!member) { res.status(404).json({ error: 'member not found' }); return; }

    const { type, message } = req.body ?? {};
    if (!SUPPORT_REQUEST_TYPES.includes(type as SupportRequestType)) {
      res.status(400).json({ error: 'invalid support request type', allowed: SUPPORT_REQUEST_TYPES });
      return;
    }

    const entry: SupportRequest = {
      id: nanoid(12),
      type: type as SupportRequestType,
      message: typeof message === 'string' && message.trim() ? message.trim().slice(0, 2000) : null,
      createdAt: new Date().toISOString(),
      resolvedAt: null,
      resolvedNote: null,
    };
    const existing = Array.isArray(member.supportRequests) ? (member.supportRequests as SupportRequest[]) : [];
    // Soft rate limit: cap a member's queue at 20. New requests drop the oldest
    // resolved entry first; if no resolved entries, drop the oldest pending.
    let next = [...existing, entry];
    if (next.length > 20) {
      const resolvedIdx = next.findIndex(r => !!r.resolvedAt);
      next.splice(resolvedIdx >= 0 ? resolvedIdx : 0, 1);
    }
    await db.update(cohortMembers).set({ supportRequests: next }).where(eq(cohortMembers.id, member.id));
    res.json({ entry });
  }));

  // Coordinator support inbox — list all support requests across the cohort,
  // newest first. Returns flattened entries with member context so the UI
  // doesn't need to re-correlate. `status=pending` filters to unresolved.
  // Coordinator override of the org's maturity tier (EF-5). The agent
  // persists its read at E1 close; a persisted-wrong tier is stickier than
  // per-turn inference, so the console MUST be able to correct it. Guarded by
  // the :coordinatorSlug app.param ownership check like every cohort route.
  app.patch('/api/cohort/:coordinatorSlug/member/:memberId/tier', wrap(async (req, res) => {
    const member = await memberInCohort(req);
    if (!member) { res.status(404).json({ error: 'member not found' }); return; }
    const tier = req.body?.tier;
    if (!['emerging', 'developing', 'advanced'].includes(tier)) {
      res.status(400).json({ error: "tier must be 'emerging' | 'developing' | 'advanced'" });
      return;
    }
    if (!member.cboStateId) { res.status(409).json({ error: 'member has no linked session yet' }); return; }
    const orgName = await setMaturityTierForCboState(member.cboStateId, tier);
    if (!orgName) { res.status(409).json({ error: 'member has no linked organization yet' }); return; }
    res.json({ ok: true, tier, orgName });
  }));

  /**
   * The coordinator's technical reading of one organisation — Robson's field
   * visit, typed in. Optional: nothing reads it as required, the comparison
   * and the synergy pass print it when it is there and nothing when it is not.
   *
   * Stored in the organisation's own record (`intervention_type.technical_note`)
   * rather than a new column — a column missing in prod takes down every route
   * on the table, and the field lives beside the tests it comments on. Written
   * through the same funnel the beats use, so the orphan warning and the
   * field_update event fire like any other field.
   */
  app.patch('/api/cohort/:coordinatorSlug/member/:memberId/technical-note', wrap(async (req, res) => {
    const member = await memberInCohort(req);
    if (!member) { res.status(404).json({ error: 'member not found' }); return; }
    const note = String(req.body?.note ?? '').slice(0, 4000);
    if (!member.cboStateId) { res.status(409).json({ error: 'member has no linked session yet' }); return; }
    let state = getCboState(member.cboStateId) ?? null;
    if (!state) state = (await loadCboFromDb(member.cboStateId))?.state ?? null;
    if (!state) { res.status(409).json({ error: 'member has no record yet' }); return; }
    writeSectionFields(member.cboStateId, state, 'intervention_type', { technical_note: note }, () => {}, 'coordinator');
    res.json({ ok: true, note });
  }));

  /**
   * The technical visit, recorded from the drawer: which solution Vila Flores
   * and Robson recommend, at what size, on what day — and their reading, in the
   * same save. Encontro 4 opens on this choice ("É essa?") when it is there and
   * lets the organisation pick when it is not (shared/e4-visit.ts). Anyone on
   * the coordinator side can record, change or clear it; nothing waits on it.
   *
   * `solutionId: null` clears the choice. The reading is written only when the
   * body carries `note`, so a save from an older drawer cannot blank it.
   */
  app.patch('/api/cohort/:coordinatorSlug/member/:memberId/visit', wrap(async (req, res) => {
    const member = await memberInCohort(req);
    if (!member) { res.status(404).json({ error: 'member not found' }); return; }
    if (!member.cboStateId) { res.status(409).json({ error: 'member has no linked session yet' }); return; }
    let state = getCboState(member.cboStateId) ?? null;
    if (!state) state = (await loadCboFromDb(member.cboStateId))?.state ?? null;
    if (!state) { res.status(409).json({ error: 'member has no record yet' }); return; }
    const fields: Record<string, string> = {};
    let visit: VisitChoice | null = null;
    if (req.body?.solutionId === null) {
      fields._visit_json = '';
    } else {
      const parsed = visitFromInput(req.body ?? {});
      if ('error' in parsed) { res.status(400).json({ error: parsed.error }); return; }
      visit = parsed;
      fields._visit_json = JSON.stringify(parsed);
    }
    if (typeof req.body?.note === 'string') fields.technical_note = req.body.note.slice(0, 4000).trim();
    writeSectionFields(member.cboStateId, state, 'intervention_type', fields, () => {}, 'coordinator');
    // The roster reads the stored rows, not memory — flush so the chip is
    // there when the drawer closes, not a debounce later.
    await flushNow(member.cboStateId);
    res.json({ ok: true, visit });
  }));

  /**
   * Files the coordination attaches to its technical visit — the visit report,
   * the photographs a technician took, a sketch. Same intake as the
   * organisation's own uploads (full text extracted, original kept), stored in
   * the organisation's locker marked `visita_tecnica` and `source:
   * 'coordinator'`, so every pass that reads its files reads these too and
   * names them as the coordination's.
   *
   * Then the files are READ: the document reader and the advisor used to run
   * only inside the organisation's Encontro 3 chat, so a report attached after
   * it reached nothing a model writes from. `rereadFiles` runs both for the new
   * set and rewrites what was written from the old one (the concept note, the
   * pre-note's summary). In the background — the upload answers at once.
   */
  app.post('/api/cohort/:coordinatorSlug/member/:memberId/visit/files', upload.single('file'), wrap(async (req, res) => {
    const member = await memberInCohort(req);
    if (!member) { res.status(404).json({ error: 'member not found' }); return; }
    if (!member.cboStateId) { res.status(409).json({ error: 'member has no linked session yet' }); return; }
    const file = (req as any).file as { originalname: string; mimetype: string; size: number; buffer: Buffer } | undefined;
    if (!file) { res.status(400).json({ error: 'No file uploaded' }); return; }
    const state = getCboState(member.cboStateId) ?? (await loadCboFromDb(member.cboStateId))?.state ?? null;
    const lang = (state as any)?.metadata?.language === 'en' ? 'en' : 'pt';
    const parsed = await saveAndParseUpload(file.buffer, file.originalname, path.join(UPLOAD_RUNS_DIR, `cbo-${member.cboStateId}`), file.mimetype, lang);
    const orgId = member.orgId ?? (await getOrgIdForCboState(member.cboStateId).catch(() => null));
    const doc = await storeDocument(file, parsed, {
      orgId,
      cboStateId: member.cboStateId,
      purpose: 'visita_tecnica',
      droppedInPhase: state?.phase ?? null,
      source: 'coordinator',
    });
    if (!parsed.parseError) void rereadFiles(member.cboStateId);
    res.json({ document: toDocumentMeta(doc), parsed: !parsed.parseError, parseError: parsed.parseError ?? null });
  }), uploadErrorHandler);

  /** Remove a file the coordination attached — only those; the organisation's own stay theirs. */
  app.delete('/api/cohort/:coordinatorSlug/member/:memberId/visit/files/:docId', wrap(async (req, res) => {
    const member = await memberInCohort(req);
    if (!member) { res.status(404).json({ error: 'member not found' }); return; }
    const doc = await getDocumentForScope(req.params.docId, { orgId: member.orgId, cboStateId: member.cboStateId });
    if (!doc || doc.purpose !== 'visita_tecnica') { res.status(404).json({ error: 'not a file of this visit' }); return; }
    await deleteDocument(doc.id);
    // The notes read from it go with it: read the remaining set again.
    if (member.cboStateId) void rereadFiles(member.cboStateId);
    res.json({ ok: true });
  }));

  /**
   * The pre-note as data, for the drawer: the sections, the budget, what is
   * still missing, the review stamp. Same builder as the printed page.
   */
  app.get('/api/cohort/:coordinatorSlug/member/:memberId/prenote', wrap(async (req, res) => {
    const member = await memberInCohort(req);
    if (!member) { res.status(404).json({ error: 'member not found' }); return; }
    if (!member.cboStateId) { res.json({ prenote: null }); return; }
    let state = getCboState(member.cboStateId) ?? null;
    if (!state) state = (await loadCboFromDb(member.cboStateId))?.state ?? null;
    if (!state) { res.json({ prenote: null }); return; }
    const lang = req.query.lang === 'en' ? 'en' : 'pt';
    const full = await prenoteInputFor(member.cboStateId, state.sections, lang, { orgId: member.orgId, cohortLines: cohortLinesFor, photoUrl: id => `/api/cohort/${req.params.coordinatorSlug}/member/${member.id}/documents/${id}/file` });
    // `authoring`: the summary is being written right now ("Atualizar a proposta").
    // `closed`: Encontro 4 closed — the summary is written only for a closed proposal.
    res.json({ prenote: buildPrenote(full, lang), authoring: isPrenoteAuthoring(member.cboStateId), closed: encontroClosed(state as any, 4) });
  }));

  /**
   * "Atualizar a proposta" — the coordination writes the proposal's summary
   * again now, over the record as it stands (the Rede asked for it, 11 Nov
   * 2026). The same pass that runs when Encontro 4 closes and when a closed
   * proposal's answers change; it takes ~30–50 s, so this answers at once and
   * the drawer polls the prenote until `authoring` is false.
   */
  app.post('/api/cohort/:coordinatorSlug/member/:memberId/prenote/refresh', wrap(async (req, res) => {
    const member = await memberInCohort(req);
    if (!member) { res.status(404).json({ error: 'member not found' }); return; }
    if (!member.cboStateId) { res.status(409).json({ error: 'member has no linked session yet' }); return; }
    // The pass reads the in-memory record — hydrate it like a reconnecting session.
    let state = getCboState(member.cboStateId) ?? null;
    if (!state) {
      const persisted = await loadCboFromDb(member.cboStateId);
      if (persisted) {
        setCboState(member.cboStateId, persisted.state);
        for (const msg of persisted.messages) addCboMessage(member.cboStateId, msg);
        state = persisted.state;
      }
    }
    if (!state) { res.status(409).json({ error: 'member has no record yet' }); return; }
    if (!encontroClosed(state as any, 4)) { res.status(409).json({ error: 'Encontro 4 is not closed yet' }); return; }
    if (!prenoteSolution(prenoteInputFromSections(state.sections))) { res.status(409).json({ error: 'the proposal has no solution yet' }); return; }
    void refreshPrenoteSummary(member.cboStateId).then(() => flushNow(member.cboStateId!));
    res.status(202).json({ ok: true, authoring: true });
  }));

  /**
   * The one optional technical review of a pre-note: `revisada` (by whom),
   * `dispensada`, or null to take the stamp off. Anyone on the coordinator
   * side can set it — nothing waits on one reviewer (JVP, 14 Oct).
   */
  app.patch('/api/cohort/:coordinatorSlug/member/:memberId/prenote/review', wrap(async (req, res) => {
    const member = await memberInCohort(req);
    if (!member) { res.status(404).json({ error: 'member not found' }); return; }
    if (!member.cboStateId) { res.status(409).json({ error: 'member has no linked session yet' }); return; }
    let state = getCboState(member.cboStateId) ?? null;
    if (!state) state = (await loadCboFromDb(member.cboStateId))?.state ?? null;
    if (!state) { res.status(409).json({ error: 'member has no record yet' }); return; }
    const status = req.body?.status;
    if (status !== null && status !== 'revisada' && status !== 'dispensada') { res.status(400).json({ error: 'status must be revisada, dispensada or null' }); return; }
    const by = String(req.body?.by ?? '').trim().slice(0, 80);
    const review = status ? { status, at: new Date().toISOString(), ...(by ? { by } : {}) } : null;
    writeSectionFields(member.cboStateId, state, 'intervention_type', { _prenote_review_json: review ? JSON.stringify(review) : '' }, () => {}, 'coordinator');
    await flushNow(member.cboStateId);
    res.json({ ok: true, review });
  }));

  /**
   * The coordination rewrites one section's text (a word Vila Flores wants
   * changed). Pinned to the inputs the section was built from: when an answer
   * underneath changes, the computed text comes back rather than an edit that
   * no longer matches the record. `text: null` removes the edit.
   */
  app.patch('/api/cohort/:coordinatorSlug/member/:memberId/prenote/edit', wrap(async (req, res) => {
    const member = await memberInCohort(req);
    if (!member) { res.status(404).json({ error: 'member not found' }); return; }
    if (!member.cboStateId) { res.status(409).json({ error: 'member has no linked session yet' }); return; }
    let state = getCboState(member.cboStateId) ?? null;
    if (!state) state = (await loadCboFromDb(member.cboStateId))?.state ?? null;
    if (!state) { res.status(409).json({ error: 'member has no record yet' }); return; }
    const section = String(req.body?.section ?? '') as PrenoteSectionId;
    if (!PRENOTE_SECTIONS.includes(section)) { res.status(400).json({ error: 'unknown section' }); return; }
    // With the map lines, or an edit to "o lugar nos mapas" would be pinned to an empty basis and read as stale at once.
    const base = prenoteInputFromSections(state.sections);
    const input = { ...base, cityMap: cityMapFor(base.site) };
    let edits: Record<string, unknown> = {};
    try { edits = JSON.parse(input.type._prenote_edits_json || '{}') || {}; } catch { edits = {}; }
    const text = req.body?.text;
    if (text === null || String(text ?? '').trim() === '') delete edits[section];
    else {
      const by = String(req.body?.by ?? '').trim().slice(0, 80);
      edits[section] = { text: String(text).slice(0, 4000).trim(), at: new Date().toISOString(), basis: editBasis(input, section), ...(by ? { by } : {}) };
    }
    writeSectionFields(member.cboStateId, state, 'intervention_type', { _prenote_edits_json: JSON.stringify(edits) }, () => {}, 'coordinator');
    await flushNow(member.cboStateId);
    const full = await prenoteInputFor(member.cboStateId, state.sections, 'pt', { orgId: member.orgId, cohortLines: cohortLinesFor, photoUrl: id => `/api/cohort/${req.params.coordinatorSlug}/member/${member.id}/documents/${id}/file` });
    res.json({ ok: true, prenote: buildPrenote(full, 'pt') });
  }));

  /**
   * ⚠️ THE PROD CHECK. `npm run cohort:doctor` reads whatever database the shell
   * is pointed at — on Replit, the workspace one, never the Deployment's. So the
   * one environment whose answer matters is the one the script cannot reach.
   *
   * Same verdicts, same shared function, behind the coordinator login: open it
   * in the browser and you are reading the database that is actually serving
   * organisations.
   *
   * It also backfills `_e2_closed` on any record that finished before that
   * marker existed, so a close inferred from older markers is recorded once
   * rather than re-derived forever.
   */
  app.get('/api/cohort/:coordinatorSlug/doctor', wrap(async (req, res) => {
    const cohort = (req as any).cohort as typeof cohorts.$inferSelect;
    const settings = cohort.settings as CohortSettings | null;
    const members = await db.select().from(cohortMembers).where(eq(cohortMembers.cohortId, cohort.id));
    const stateIds = members.map(m => m.cboStateId).filter((v): v is string => !!v);
    const rows = stateIds.length
      ? await db.select({ id: cboStates.id, phase: cboStates.phase, sections: cboStates.sections })
          .from(cboStates).where(inArray(cboStates.id, stateIds))
      : [];
    const byId = new Map(rows.map(r => [r.id, r]));

    let backfilled = 0;
    const orgs = [];
    for (const m of members) {
      const row = m.cboStateId ? byId.get(m.cboStateId) : undefined;
      const state = row ? { phase: row.phase ?? 0, sections: (row.sections ?? {}) as CboState['sections'], maturityScores: [] } : null;
      const health = orgHealth(state as any, m.unlockedPhases, settings);

      // Record the close once, where it was only inferable before.
      if (state && health.closed && state.phase === 2) {
        const site: any = (state.sections as any).intervention_site ?? { fields: {} };
        if (String(site.fields?._e2_closed?.value ?? '') !== 'yes') {
          site.fields = { ...(site.fields ?? {}), _e2_closed: { value: 'yes', confidence: 'high', source: 'derived', userEdited: false } };
          await db.update(cboStates)
            .set({ sections: { ...(state.sections as any), intervention_site: site } as any })
            .where(eq(cboStates.id, row!.id))
            .then(() => { backfilled++; })
            .catch(e => console.error('[doctor] backfill failed:', e?.message || e));
        }
      }

      orgs.push({
        id: m.id, orgName: m.orgName, memberSlug: m.memberSlug,
        excludeFromPortfolio: !!m.excludeFromPortfolio, ...health,
      });
    }
    orgs.sort((a, b) => VERDICT_ORDER.indexOf(a.verdict) - VERDICT_ORDER.indexOf(b.verdict));
    const waiting = orgs.filter(o => o.verdict === 'ready-waiting');
    if (backfilled) console.log(`[doctor] ${cohort.id}: recorded _e2_closed on ${backfilled} record(s) that finished before the marker existed`);
    res.json({
      cohort: { id: cohort.id, name: cohort.name },
      openPhases: openPhasesFrom(settings).sort((a, b) => a - b),
      total: orgs.length,
      waiting: waiting.length,
      backfilled,
      orgs,
    });
  }));

  /**
   * Keep a member out of the portfolio analysis — or put it back.
   *
   * ⚠️ The column and the filter shipped without this. Nothing could set the
   * flag, so Vila Flores's own test organisation appeared in the synergy report
   * as a real member of the network: a grouping built partly on an org that
   * does not exist, presented to the room that would be validating it.
   *
   * Deliberately narrow. It hides the member from ANALYSIS and never from the
   * roster — a coordinator who loses sight of their own test org on the board
   * is worse off, not better.
   */
  /**
   * "Saiu da rede" — an organisation that left the network (22 Oct call). Not a
   * delete: the record stays, and `left: false` restores it. Leaving also keeps
   * it out of every analysis through the portfolio flag (pre-portfolio,
   * synergies, the cohort counts other organisations' documents quote), and
   * restoring puts that flag back as it was.
   */
  app.post('/api/cohort/:coordinatorSlug/member/:memberId/left-network', wrap(async (req, res) => {
    const cohort = (req as any).cohort as typeof cohorts.$inferSelect;
    const member = await memberInCohort(req);
    if (!member) { res.status(404).json({ error: 'member not found' }); return; }
    const leave = req.body?.left;
    if (typeof leave !== 'boolean') { res.status(400).json({ error: 'left must be a boolean' }); return; }
    const [row] = await db.select({ settings: cohorts.settings }).from(cohorts).where(eq(cohorts.id, cohort.id)).limit(1);
    const cur = (row?.settings ?? { workshops: [] }) as CohortSettings;
    const leftNetwork = { ...(cur.leftNetwork ?? {}) };
    if (leave) {
      if (!leftNetwork[member.id]) {
        const by = String(req.body?.by ?? '').trim().slice(0, 80);
        leftNetwork[member.id] = { at: new Date().toISOString(), wasExcluded: !!member.excludeFromPortfolio, ...(by ? { by } : {}) };
        await db.update(cohortMembers).set({ excludeFromPortfolio: true }).where(eq(cohortMembers.id, member.id));
      }
    } else if (leftNetwork[member.id]) {
      await db.update(cohortMembers).set({ excludeFromPortfolio: leftNetwork[member.id].wasExcluded }).where(eq(cohortMembers.id, member.id));
      delete leftNetwork[member.id];
    }
    await db.update(cohorts).set({ settings: { ...cur, leftNetwork } }).where(eq(cohorts.id, cohort.id));
    res.json({ ok: true, left: leave, orgName: member.orgName });
  }));

  app.patch('/api/cohort/:coordinatorSlug/member/:memberId/portfolio', wrap(async (req, res) => {
    const member = await memberInCohort(req);
    if (!member) { res.status(404).json({ error: 'member not found' }); return; }
    const exclude = req.body?.exclude;
    if (typeof exclude !== 'boolean') { res.status(400).json({ error: 'exclude must be a boolean' }); return; }
    await db.update(cohortMembers)
      .set({ excludeFromPortfolio: exclude })
      .where(eq(cohortMembers.id, member.id));
    res.json({ ok: true, excludeFromPortfolio: exclude, orgName: member.orgName });
  }));

  // Reset ONE organization's profile (field report 2026-07-08: the console
  // could only wipe the whole cohort at once). Deletes the member's working
  // session (state + transcript, DB and memory) and clears every run-derived
  // member/org column — path, site, inspiration picks, snapshots, maturity
  // tier — so the org's next visit starts a genuinely clean E1. Identity
  // (orgName, neighborhood, invite tokens), coordinator-controlled unlocks,
  // support-request history, and uploaded org documents are deliberately
  // kept. Guarded by the :coordinatorSlug app.param ownership check like
  // every cohort route.
  /**
   * "Levar ao Encontro 4" (22 Oct call): an organisation still in Encontro 2
   * or 3 that settled its solution with Vila Flores at the visit goes straight
   * to the initial proposal. What it skips is RECORDED (`_e2_skipped`,
   * `_e3_skipped`, `_skip_json` with who and when) — never written as closed:
   * nothing was tested or scored. Encontro 4 then asks what the skipped
   * encontros would have given it: the place on the map, the problem, and
   * anything else they want to tell or attach (cboE4Checkpoint, 'contexto').
   */
  app.post('/api/cohort/:coordinatorSlug/member/:memberId/skip-to-e4', wrap(async (req, res) => {
    const member = await memberInCohort(req);
    if (!member) { res.status(404).json({ error: 'member not found' }); return; }
    if (!member.cboStateId) { res.status(409).json({ error: 'member has no linked session yet' }); return; }
    const id = member.cboStateId;
    let state = getCboState(id) ?? null;
    if (!state) {
      const persisted = await loadCboFromDb(id);
      if (persisted) {
        setCboState(id, persisted.state);
        for (const msg of persisted.messages) addCboMessage(id, msg);
        state = persisted.state;
      }
    }
    if (!state) { res.status(409).json({ error: 'member has no record yet' }); return; }
    const from = state.phase ?? 0;
    if (from >= 4) { res.status(409).json({ error: 'already in Encontro 4', phase: from }); return; }
    if (from < 1) { res.status(409).json({ error: 'Encontro 1 not started' }); return; }

    // ⚠️ Tested in Encontro 3 is Encontro 3 DONE in substance (Ksa Rosa: the
    // model ran the close itself, so the marker is missing) — closed as it
    // stands, exactly as Encontro 4's own "Fechar o Encontro 3 e seguir" does,
    // never recorded as skipped.
    const typeFields = ((state.sections as any)?.intervention_type?.fields ?? {}) as Record<string, { value?: unknown }>;
    // Every era of record, as the board reads it (w3SignalFrom, #624): the real
    // Ksa Rosa's tests are first-era `chosen_solutions`, and the batch move of
    // 10 Nov 2026 recorded its Encontro 3 as "pulado" although it tested four.
    const recorded = (k: string) => String(typeFields[k]?.value ?? '').trim();
    // ⚠️ No phase gate: both fields are written only by Encontro 3, and an undo
    // ("Fazer os encontros completos") may have set the phase back to 2 — the
    // real Ksa Rosa, re-moved on 10 Nov, lost her tests to `phase >= 3`.
    const firstEra = !parseTests(recorded('solution_tests_json')).length && !!(recorded('chosen_solutions') || recorded('solution_types'));
    const testedInE3 = parseTests(String(typeFields.solution_tests_json?.value ?? '')).some(t => !!t.reaction) || firstEra;
    // Tested in Encontro 3 = went through Encontro 2, whatever markers that era left.
    const skipped2 = !encontroClosed(state, 2) && !testedInE3;
    const closeE3 = !encontroClosed(state, 3) && testedInE3;
    const skipped3 = !encontroClosed(state, 3) && !testedInE3;
    const by = String(req.body?.by ?? '').trim().slice(0, 80);
    if (skipped2) writeSectionFields(id, state, 'intervention_site', { _e2_skipped: 'yes' }, () => {}, 'coordinator');
    writeSectionFields(id, state, 'intervention_type', {
      ...(skipped3 ? { _e3_skipped: 'yes' } : {}),
      ...(closeE3 ? { _e3_closed: 'yes', _e3_closed_by: 'coordination' } : {}),
      _skip_json: JSON.stringify({ from, at: new Date().toISOString(), ...(by ? { by } : {}) }),
    }, () => {}, 'coordinator');

    // Encontro 4 must be open for THIS organisation, whatever the cohort's rail says.
    const unlocked = Array.from(new Set([1, 2, 3, 4, ...((member.unlockedPhases as number[] | null) ?? [])])).sort((a, b) => a - b);
    await db.update(cohortMembers).set({ unlockedPhases: unlocked }).where(eq(cohortMembers.id, member.id));
    const moved = await advanceCboPhase(id, 4);
    if (!moved.ok) { res.status(409).json({ error: `could not open Encontro 4 (${moved.reason})` }); return; }
    console.log(`[skip-to-e4] ${member.id}: from Encontro ${from}${skipped2 ? ', E2 skipped' : ''}${skipped3 ? ', E3 skipped' : ''}`);
    res.json({ ok: true, phase: 4, skipped: { e2: skipped2, e3: skipped3 }, closedE3: closeE3 });
  }));

  /**
   * Undo "Levar ao Encontro 4": the organisation goes back to the encontro it
   * left and does the skipped ones in full. JVP (10 Nov 2026, before the Rede's
   * Wednesday session that skipped five organisations): "always give
   * coordinators options to do a full pass if needed, in a non complex way".
   * Nothing answered is erased — Encontro 4 resumes where it was when they
   * come back to it. Refused once the proposal is closed.
   */
  app.post('/api/cohort/:coordinatorSlug/member/:memberId/skip-to-e4/undo', wrap(async (req, res) => {
    const member = await memberInCohort(req);
    if (!member) { res.status(404).json({ error: 'member not found' }); return; }
    if (!member.cboStateId) { res.status(409).json({ error: 'member has no linked session yet' }); return; }
    const id = member.cboStateId;
    let state = getCboState(id) ?? null;
    if (!state) {
      const persisted = await loadCboFromDb(id);
      if (persisted) {
        setCboState(id, persisted.state);
        for (const msg of persisted.messages) addCboMessage(id, msg);
        state = persisted.state;
      }
    }
    if (!state) { res.status(409).json({ error: 'member has no record yet' }); return; }
    const type = ((state.sections as any)?.intervention_type?.fields ?? {}) as Record<string, { value?: unknown }>;
    const site = ((state.sections as any)?.intervention_site?.fields ?? {}) as Record<string, { value?: unknown }>;
    const raw = String(type._skip_json?.value ?? '');
    if (!raw) { res.status(409).json({ error: 'this organisation was not taken to Encontro 4' }); return; }
    if (String(type._e4_closed?.value ?? '') === 'yes') { res.status(409).json({ error: 'the initial proposal is already closed' }); return; }
    let from = 0;
    try { from = Number(JSON.parse(raw)?.from) || 0; } catch { /* keep 0 */ }
    const e2 = String(site._e2_skipped?.value ?? '') === 'yes';
    const e3 = String(type._e3_skipped?.value ?? '') === 'yes';
    // Back to the first encontro that was skipped, never past where it was.
    const target = Math.max(1, Math.min(from || 3, e2 ? 2 : 3));
    const by = String(req.body?.by ?? '').trim().slice(0, 80);
    if (e2) writeSectionFields(id, state, 'intervention_site', { _e2_skipped: '' }, () => {}, 'coordinator');
    writeSectionFields(id, state, 'intervention_type', {
      _e3_skipped: '',
      _skip_json: '',
      _skip_undone_json: JSON.stringify({ skipped: JSON.parse(raw), at: new Date().toISOString(), to: target, ...(by ? { by } : {}) }),
    }, () => {}, 'coordinator');
    const moved = await advanceCboPhase(id, target);
    if (!moved.ok) { res.status(409).json({ error: `could not return to Encontro ${target} (${moved.reason})` }); return; }
    console.log(`[skip-to-e4/undo] ${member.id}: back to Encontro ${target}`);
    res.json({ ok: true, phase: target });
  }));

  /**
   * "O que ainda falta" — Encontro 4's questions, answered by the coordination
   * (22 Oct decision). After "Levar ao Encontro 4" the coordinator usually
   * knows some answers from the visit or a call; until now the only place to
   * put them was the pencil on the proposal, which rewrites text and closes
   * nothing. Every answer here is optional and written to the SAME fields the
   * organisation's chat writes, so the chat simply does not ask it; what is
   * left blank is asked there. The values written are remembered
   * (`_coord_answers_json`) so the page and the chat's final check can say
   * which answers are the coordination's (shared/e4-options.ts).
   */
  const e4AnswersView = (state: CboState) => {
    const input = prenoteInputFromSections(state.sections);
    const { site, type } = input;
    const ops = input.ops ?? {};
    const sol = prenoteSolution(input);
    const values: Record<CoordKey, string> = {
      solution: sol?.id ?? '',
      size: String(sol?.areaM2 ?? sol?.units ?? ''),
      place: (site._site_lat || site.site_lat) ? `${site._site_lat || site.site_lat},${site._site_lng || site.site_lng}` : '',
      problem: site.site_worry ?? '',
      beneficiarios: site.beneficiaries_note ?? '',
      mudancas: type._e4_changes ?? '',
      'quem-faz-obra': type.construction_model ?? '',
      'quem-cuida': ops.who_maintains ?? '',
      contrapartida: type.e4_contribution ?? '',
      parceiros: type.e4_partners ?? '',
    };
    // A problem told in their own words in Encontro 2 is answered, even without a worry picked.
    const open = COORD_KEYS.filter(k => !values[k].trim() && !(k === 'problem' && (site.site_story ?? '').trim()));
    const visit = parseVisit(type._visit_json);
    const tested = testsOf(type).map(t => t.solutionId).filter(id => getSolution(id));
    const worries = (site.site_worry ?? '').split(',').map(w => w.trim()).filter(Boolean);
    const interest = (site.nbs_interest ?? '').split(',').map(x => x.trim()).filter(Boolean);
    const pool = interest.length ? NBS_SOLUTIONS.filter(x => interest.includes(x.familiaId)) : NBS_SOLUTIONS;
    const suggested = Array.from(new Set([
      ...(visit ? [visit.solutionId] : []), ...tested,
      ...orderSolutionsByMechanism(pool.length ? pool : NBS_SOLUTIONS, worries).slice(0, 4).map(x => x.id),
    ]));
    return {
      phase: state.phase ?? 0,
      // The address on record, so the place editor can start from it (JVP, 10 Nov 2026).
      address: site.site_address ?? '',
      skipped: !!type._skip_json,
      closed: type._e4_closed === 'yes',
      values,
      siteName: site.site_name ?? '',
      solutionSource: sol?.source ?? null,
      open,
      byCoordination: answeredByCoordination({ site, type, ops }),
      suggested,
    };
  };
  const memberState = async (req: any, res: any) => {
    const member = await memberInCohort(req);
    if (!member) { res.status(404).json({ error: 'member not found' }); return null; }
    if (!member.cboStateId) { res.status(409).json({ error: 'member has no linked session yet' }); return null; }
    let state = getCboState(member.cboStateId) ?? null;
    if (!state) {
      const persisted = await loadCboFromDb(member.cboStateId);
      if (persisted) {
        setCboState(member.cboStateId, persisted.state);
        for (const msg of persisted.messages) addCboMessage(member.cboStateId, msg);
        state = persisted.state;
      }
    }
    if (!state) { res.status(409).json({ error: 'member has no record yet' }); return null; }
    return { member, state, id: member.cboStateId };
  };

  /**
   * An address → a point, for the coordination's place editor. Ksa Rosa gave
   * "Voluntários da Pátria 1039" and has no pin; JVP (10 Nov 2026): take the
   * point from the address, and let it be edited. The point is only a
   * proposal — nothing is saved until "Salvar respostas".
   */
  app.get('/api/cohort/:coordinatorSlug/geocode', wrap(async (req, res) => {
    const q = String(req.query.q ?? '').trim().slice(0, 200);
    if (q.length < 4) { res.status(400).json({ error: 'address too short' }); return; }
    const hit = await forwardGeocode(q).catch(() => null);
    if (!hit) { res.status(404).json({ error: 'not found' }); return; }
    res.json(hit);
  }));

  app.get('/api/cohort/:coordinatorSlug/member/:memberId/e4-answers', wrap(async (req, res) => {
    const got = await memberState(req, res);
    if (!got) return;
    // What the organisation already told us that would fill a gap here
    // (shared/e4-suggestions.ts) — offered to prefill the form, never saved by itself.
    const live = getCboMessages(got.id);
    const msgs = live.length ? live : await loadCboMessages(got.id).catch(() => [] as any[]);
    const suggestions = await suggestionsFor(got.state, (msgs as any[]).map(m => ({ role: m.role, content: typeof m.content === 'string' ? m.content : '' }))).catch(() => []);
    res.json({ ...e4AnswersView(got.state), suggestions });
  }));

  app.post('/api/cohort/:coordinatorSlug/member/:memberId/e4-answers', wrap(async (req, res) => {
    const got = await memberState(req, res);
    if (!got) return;
    const { state, id } = got;
    if ((state.phase ?? 0) < 4) { res.status(409).json({ error: 'Encontro 4 is not open for this organisation' }); return; }
    const a = (req.body?.answers ?? {}) as Record<string, unknown>;
    const str = (x: unknown, max = 400) => (typeof x === 'string' ? x.trim().slice(0, max) : '');
    const input = prenoteInputFromSections(state.sections);
    const type = input.type;
    const siteW: Record<string, string> = {};
    const typeW: Record<string, string> = {};
    const opsW: Record<string, string> = {};
    const written: Partial<Record<CoordKey, string>> = {};

    // The solution and its size — one record, as Encontro 4 keeps it.
    const solId = str(a.solutionId, 80);
    if (solId && !getSolution(solId)) { res.status(400).json({ error: 'unknown solution' }); return; }
    const size = Number(a.size) > 0 ? Math.round(Number(a.size)) : 0;
    const cur = prenoteSolution(input);
    const target = solId || cur?.id;
    if (target && (solId || size)) {
      const byUnits = SOLUTION_COSTS[target]?.basis === 'unit';
      const keep = !solId || solId === cur?.id ? (byUnits ? cur?.units : cur?.areaM2) : undefined;
      const amount = size || keep;
      const visit = parseVisit(type._visit_json);
      // The visit's own recommendation keeps its name ("indicada na visita técnica").
      const source = visit?.solutionId === target ? 'visita' : solId ? 'coordenacao' : (cur?.source === 'coordenacao' ? 'coordenacao' : 'organizacao');
      typeW._e4_solution_json = JSON.stringify({ solutionId: target, source, ...(amount ? (byUnits ? { units: amount } : { areaM2: amount }) : {}) });
      typeW._e4_solution_pending = '';
      if (size) { typeW._e4_size_ok = 'yes'; typeW._e4_size_ask = ''; written.size = String(size); }
      else if (solId && solId !== cur?.id) typeW._e4_size_ok = '';
      if (solId) written.solution = solId;
    }
    // The place, pinned on the drawer's map.
    const lat = Number(a.lat), lng = Number(a.lng);
    if (a.lat != null && a.lng != null && Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180) {
      siteW._site_lat = lat.toFixed(6);
      siteW._site_lng = lng.toFixed(6);
      typeW._e4_place_skipped = '';
      typeW._e4_place_redo = '';
      written.place = `${siteW._site_lat},${siteW._site_lng}`;
    }
    const siteName = str(a.siteName, 120);
    if (siteName) siteW.site_name = siteName;
    const address = str(a.address, 200);
    if (address) siteW.site_address = address;
    // One worry, or several (a suggestion restores the ones Encontro 2 lost).
    const problem = str(a.problem, 120).split(',').map(x => x.trim()).filter(x => WORRY_SUBTYPES.some(w => w.id === x && w.id !== 'other')).join(',');
    if (problem) {
      siteW.site_worry = problem;
      typeW._e4_problem_ok = 'yes';
      written.problem = problem;
    }
    // Context is the coordination's note, not an answer: it is read by every pass and marked as theirs.
    const context = str(a.context, 1500);
    if (context) typeW.project_notes = [type.project_notes, `Da coordenação: ${context}`].filter(Boolean).join('\n');
    const beneficiarios = str(a.beneficiarios);
    if (beneficiarios) { siteW.beneficiaries_note = beneficiarios; written.beneficiarios = beneficiarios; }
    const mudancas = Array.isArray(a.mudancas) ? a.mudancas.map(x => str(x, 60)).filter(x => /^[a-z0-9-]+$/.test(x)) : [];
    if (mudancas.length) { typeW._e4_changes = mudancas.join(','); written.mudancas = typeW._e4_changes; }
    // Their own sentence for what should change, as they said it (a call, a message) —
    // the same line the chat keeps, quoted on the page as theirs.
    const palavras = str(a.palavras, 600);
    // Not a coordination answer: the words are theirs, so the section is not marked "pela coordenação".
    if (palavras) typeW._e4_changes_words = addTheirWords(type._e4_changes_words || '', palavras);
    const quemFaz = str(a.quemFaz, 40);
    if (BUILD.some(b => b.id === quemFaz)) { typeW.construction_model = quemFaz; written['quem-faz-obra'] = quemFaz; }
    const quemCuida = str(a.quemCuida, 40);
    if (MAINTAIN.some(m => m.id === quemCuida)) { opsW.who_maintains = quemCuida; written['quem-cuida'] = quemCuida; }
    const contrapartida = str(a.contrapartida);
    if (contrapartida) { typeW.e4_contribution = contrapartida; written.contrapartida = contrapartida; }
    const parceiros = str(a.parceiros);
    if (parceiros) { typeW.e4_partners = parceiros; written.parceiros = parceiros; }

    if (!Object.keys(written).length && !context && !siteName && !palavras) { res.json({ ok: true, ...e4AnswersView(state) }); return; }

    const prev = parseCoordAnswers(type[COORD_ANSWERS_FIELD]);
    const by = str(req.body?.by, 80);
    typeW[COORD_ANSWERS_FIELD] = JSON.stringify({ values: { ...prev.values, ...written }, at: new Date().toISOString(), ...(by ? { by } : prev.by ? { by: prev.by } : {}) });
    // ⚠️ The organisation's chat may be waiting on a question just answered
    // here; a return re-asks EXACTLY what was on screen (reemitPending). The
    // pending question is dropped so the return re-derives the next step.
    if (type._e4_opened === 'yes') Object.assign(typeW, { [PENDING_FIELD]: '', _e4_gap_pending: '', _e4_problem_pending: '', _e4_problem_pick: '', _e4_place_pending: '', _e4_size_pending: '' });

    if (Object.keys(siteW).length) writeSectionFields(id, state, 'intervention_site', siteW, () => {}, 'coordinator');
    if (Object.keys(opsW).length) writeSectionFields(id, state, 'operations_sustain', opsW, () => {}, 'coordinator');
    writeSectionFields(id, state, 'intervention_type', typeW, () => {}, 'coordinator');
    await flushNow(id);
    if (context) void rereadFiles(id);
    console.log(`[e4-answers] ${got.member.id}: ${Object.keys(written).join(', ') || '-'}${context ? ' +context' : ''}${palavras ? ' +palavras' : ''}`);
    res.json({ ok: true, ...e4AnswersView(state) });
  }));

  app.post('/api/cohort/:coordinatorSlug/member/:memberId/reset', wrap(async (req, res) => {
    const member = await memberInCohort(req);
    if (!member) { res.status(404).json({ error: 'member not found' }); return; }

    if (member.cboStateId) {
      await deleteCboState(member.cboStateId);
      setCboState(member.cboStateId, undefined as any);
    }
    if (member.orgId) {
      await db.update(organizations).set({ maturityTier: null }).where(eq(organizations.id, member.orgId));
    }
    await db.update(cohortMembers).set({
      cboStateId: null,
      path: null,
      site: null,
      inspirationPicks: [],
      startedAt: null,
      snapshotPhase: null,
      snapshotSectionsComplete: null,
      snapshotMaturityScore: null,
      snapshotFlagsMet: null,
      snapshotIntervention: null,
      snapshotUpdatedAt: new Date(),
    }).where(eq(cohortMembers.id, member.id));

    res.json({ ok: true, memberId: member.id, orgName: member.orgName });
  }));

  // Remove ONE member from the cohort entirely — the invite link dies and the
  // org disappears from the roster. Deletes the member row and its working
  // session (state + transcript). The organization row and its uploaded
  // documents are deliberately KEPT: re-inviting the same org name relinks to
  // them (the invite endpoint reuses an existing same-name org in the cohort
  // instead of minting a duplicate). Guarded by the :coordinatorSlug app.param
  // ownership check like every cohort route.
  app.delete('/api/cohort/:coordinatorSlug/member/:memberId', wrap(async (req, res) => {
    const member = await memberInCohort(req);
    if (!member) { res.status(404).json({ error: 'member not found' }); return; }

    if (member.cboStateId) {
      await deleteCboState(member.cboStateId);
      setCboState(member.cboStateId, undefined as any);
    }
    // The tier was calibrated from the run being deleted — a future re-invite
    // must not inherit it (same rationale as per-member reset).
    if (member.orgId) {
      await db.update(organizations).set({ maturityTier: null }).where(eq(organizations.id, member.orgId));
    }
    await db.delete(cohortMembers).where(eq(cohortMembers.id, member.id));
    res.json({ ok: true, memberId: member.id, orgName: member.orgName });
  }));

  app.get('/api/cohort/:coordinatorSlug/support-requests', wrap(async (req, res) => {
    const cohort = await findCohortByCoordinatorSlug(req.params.coordinatorSlug);
    if (!cohort) { res.status(404).json({ error: 'cohort not found' }); return; }
    const filter = String(req.query.status ?? 'all');
    const members = await attachOrgTiers(await attachDerivedSections(await attachDocCounts(await db.select().from(cohortMembers).where(eq(cohortMembers.cohortId, cohort.id)))));
    const items: Array<{
      requestId: string;
      memberId: string;
      memberSlug: string;
      orgName: string;
      neighborhood: string | null;
      type: SupportRequestType;
      message: string | null;
      createdAt: string;
      resolvedAt: string | null;
      resolvedNote: string | null;
    }> = [];
    for (const m of members) {
      const arr = Array.isArray(m.supportRequests) ? (m.supportRequests as SupportRequest[]) : [];
      for (const r of arr) {
        if (filter === 'pending' && r.resolvedAt) continue;
        if (filter === 'resolved' && !r.resolvedAt) continue;
        items.push({
          requestId: r.id,
          memberId: m.id,
          memberSlug: m.memberSlug,
          orgName: m.orgName,
          neighborhood: m.neighborhood,
          type: r.type,
          message: r.message,
          createdAt: r.createdAt,
          resolvedAt: r.resolvedAt,
          resolvedNote: r.resolvedNote,
        });
      }
    }
    items.sort((a, b) => (b.createdAt > a.createdAt ? 1 : -1));
    res.json({ items, total: items.length });
  }));

  // CBO toggles a NbsShowcaseCard favorite during E2. POST /toggle-on,
  // DELETE /toggle-off. Body: { cardId }. Returns the updated picks array.
  // Soft cap at 5 picks per spec — over that, oldest pick drops.
  app.post('/api/cbo-member/:memberSlug/inspiration-pick', wrap(async (req, res) => {
    const member = await findMemberBySlug(req.params.memberSlug);
    if (!member) { res.status(404).json({ error: 'member not found' }); return; }
    const { cardId, action } = req.body ?? {};
    if (!cardId || typeof cardId !== 'string') { res.status(400).json({ error: 'cardId required' }); return; }
    const current = Array.isArray(member.inspirationPicks) ? (member.inspirationPicks as string[]) : [];
    let next: string[];
    if (action === 'remove') {
      next = current.filter(id => id !== cardId);
    } else {
      // Default = add. Idempotent — already-present is a no-op.
      if (current.includes(cardId)) {
        next = current;
      } else {
        next = [...current, cardId];
        if (next.length > 5) next = next.slice(next.length - 5);
      }
    }
    await db.update(cohortMembers).set({ inspirationPicks: next }).where(eq(cohortMembers.id, member.id));
    res.json({ inspirationPicks: next });
  }));

  // Coordinator marks a request resolved. Optional resolvedNote.
  app.patch('/api/cohort/:coordinatorSlug/support-request/:requestId/resolve', wrap(async (req, res) => {
    const cohort = await findCohortByCoordinatorSlug(req.params.coordinatorSlug);
    if (!cohort) { res.status(404).json({ error: 'cohort not found' }); return; }

    const { resolvedNote } = req.body ?? {};
    const note = typeof resolvedNote === 'string' && resolvedNote.trim() ? resolvedNote.trim().slice(0, 1000) : null;

    const members = await attachOrgTiers(await attachDerivedSections(await attachDocCounts(await db.select().from(cohortMembers).where(eq(cohortMembers.cohortId, cohort.id)))));
    for (const m of members) {
      const arr = Array.isArray(m.supportRequests) ? (m.supportRequests as SupportRequest[]) : [];
      const idx = arr.findIndex(r => r.id === req.params.requestId);
      if (idx === -1) continue;
      if (arr[idx].resolvedAt) { res.json({ ok: true, alreadyResolved: true }); return; }
      const next = [...arr];
      next[idx] = { ...next[idx], resolvedAt: new Date().toISOString(), resolvedNote: note };
      await db.update(cohortMembers).set({ supportRequests: next }).where(eq(cohortMembers.id, m.id));
      res.json({ ok: true, request: next[idx] });
      return;
    }
    res.status(404).json({ error: 'request not found' });
  }));

  // CBO pushes a snapshot of its current progress so the orchestrator can show it.
  // Workshop-phased unlock (P-8): clamp `phase` to the member's `unlockedPhases`.
  // Phase 6+ (export/wrap) is always allowed.
  app.patch('/api/cbo-member/:memberSlug/snapshot', wrap(async (req, res) => {
    const member = await findMemberBySlug(req.params.memberSlug);
    if (!member) { res.status(404).json({ error: 'member not found' }); return; }

    const {
      phase, sectionsComplete, maturityScore, flagsMet, intervention, cboStateId,
    } = req.body ?? {};

    let nextPhase = typeof phase === 'number' ? phase : member.snapshotPhase;
    if (typeof phase === 'number' && phase >= 1 && phase <= 5) {
      const unlocked = Array.isArray(member.unlockedPhases) ? (member.unlockedPhases as number[]) : [1];
      if (!unlocked.includes(phase)) {
        const maxAllowed = Math.max(...unlocked);
        nextPhase = maxAllowed;
        res.status(409).json({
          error: 'phase_locked',
          requestedPhase: phase,
          maxAllowedPhase: maxAllowed,
          unlockedPhases: unlocked,
        });
        return;
      }
    }

    const linkedStateId = cboStateId ?? member.cboStateId ?? null;

    await db.update(cohortMembers).set({
      cboStateId: linkedStateId,
      startedAt: member.startedAt ?? new Date(),
      snapshotPhase: nextPhase,
      snapshotSectionsComplete: typeof sectionsComplete === 'number' ? sectionsComplete : member.snapshotSectionsComplete,
      snapshotMaturityScore: typeof maturityScore === 'number' ? maturityScore : member.snapshotMaturityScore,
      snapshotFlagsMet: typeof flagsMet === 'number' ? flagsMet : member.snapshotFlagsMet,
      snapshotIntervention: typeof intervention === 'string' ? intervention : member.snapshotIntervention,
      snapshotUpdatedAt: new Date(),
    }).where(eq(cohortMembers.id, member.id));

    // Propagate the org link onto the working profile so the per-org document
    // store (and anything else scoped by org) works for this CBO. The member
    // got its org_id at invite time; the cbo_state↔org link is established here,
    // when the browser first reports which cboStateId it created.
    if (linkedStateId && member.orgId) {
      await linkCboStateToOrg(linkedStateId, member.orgId).catch(
        (e: any) => console.error('[cohort] link cbo_state→org failed:', e?.message || e));
    }
    res.json({ ok: true });
  }));

  // CBO commits its chosen intervention site (E2). Stores the STRUCTURED site —
  // GeoJSON geometry + coordinates + name — instead of letting the drawn shape
  // dissolve into a chat string. Preserves any already-attached photos.
  app.put('/api/cbo-member/:memberSlug/site', wrap(async (req, res) => {
    const member = await findMemberBySlug(req.params.memberSlug);
    if (!member) { res.status(404).json({ error: 'member not found' }); return; }

    const b = req.body ?? {};
    const coords = Array.isArray(b.coordinates) && b.coordinates.length === 2
      ? [Number(b.coordinates[0]), Number(b.coordinates[1])] as [number, number]
      : null;
    if (!b.name || !coords || coords.some((n: number) => !Number.isFinite(n))) {
      res.status(400).json({ error: 'name and [lat,lng] coordinates required' });
      return;
    }
    const prev = (member.site as MemberSite | null) ?? null;
    const site: MemberSite = {
      name: String(b.name),
      kind: b.kind === 'osm' || b.kind === 'zone' ? b.kind : 'custom',
      coordinates: coords,
      geometry: b.geometry && (b.geometry.type === 'Point' || b.geometry.type === 'Polygon')
        ? { type: b.geometry.type, coordinates: b.geometry.coordinates } : null,
      source: typeof b.source === 'string' ? b.source : null,
      areaM2: typeof b.areaM2 === 'number' ? b.areaM2 : null,
      neighborhood: typeof b.neighborhood === 'string' ? b.neighborhood : (member.neighborhood ?? null),
      deferred: b.deferred === true ? true : undefined,
      photos: prev?.photos ?? [], // keep photos attached before the site was (re)saved
      savedAt: new Date().toISOString(),
    };
    await db.update(cohortMembers).set({ site }).where(eq(cohortMembers.id, member.id));
    res.json({ site });
  }));

  // Link an uploaded photo to the chosen site (E2). Appends a file path to
  // member.site.photos so site photos are associated, not just dumped in the
  // flat per-CBO upload list. No-op (409) until a site exists.
  app.post('/api/cbo-member/:memberSlug/site/photo', wrap(async (req, res) => {
    const member = await findMemberBySlug(req.params.memberSlug);
    if (!member) { res.status(404).json({ error: 'member not found' }); return; }
    const path = req.body?.path;
    if (!path || typeof path !== 'string') { res.status(400).json({ error: 'path required' }); return; }
    const site = (member.site as MemberSite | null);
    if (!site) { res.status(409).json({ error: 'no site selected yet' }); return; }
    if (site.photos.includes(path)) { res.json({ site }); return; } // idempotent
    const next: MemberSite = { ...site, photos: [...site.photos, path].slice(-20) };
    await db.update(cohortMembers).set({ site: next }).where(eq(cohortMembers.id, member.id));
    res.json({ site: next });
  }));
}
