// Cohort schema — orchestrator-managed groups of CBOs (Vila Flores pilot).
// Slug-as-secret auth: coordinator has one slug, each invited CBO has another.
// Workshop cadence lives in `cohort.settings` JSON; data layer holds only
// `unlockedPhases` per member. See knowledge/runs/2026-05-14-cougar-backlog-refresh/
// foundation-block-plan.md for the full design.

import { sql } from 'drizzle-orm';
import type { StoredPlanLinks } from './plan-links';
import type { AddedProject, Fix } from './call-projects';
import { pgTable, text, varchar, jsonb, timestamp, integer, boolean } from 'drizzle-orm/pg-core';

export type WorkshopConfig = {
  name: string;       // "Workshop 1"
  date: string | null;     // ISO date — the *scheduled* workshop date (editable by coordinator)
  unlocksPhase: number;    // which CBO phase this workshop unlocks (1..5)
  openedAt?: string | null; // ISO date — set the moment the coordinator clicks "Open for cohort".
                           // Source of truth for state (held vs not). null until opened.
  // Curriculum context — surfaced in the orchestrator workshop rail so the
  // coordinator knows at a glance what each workshop covers and what to
  // expect from CBOs afterward. Optional so legacy cohorts without these
  // fields still render; new cohorts seed them from DEFAULT_WORKSHOPS.
  description?: string;     // 2-sentence summary of what the workshop covers
  expectedOutput?: string;  // What we expect from the CBO after they complete it
};

export type CohortSettings = {
  workshops: WorkshopConfig[];
  // Coordinator-forced UI language for every org in this cohort. When set, it
  // OVERRIDES the org's browser language detection (so a PT phone in an EN
  // cohort still gets EN, and vice-versa). Undefined = fall back to detection.
  language?: 'pt' | 'en';
  /**
   * Organisations that LEFT the network ("Saiu da rede", 22 Oct call: SDV
   * Reciclando (Centro SAMA) and the Instituto de Estudos Culturais e
   * Ambientais). Off the board, the counts, the map and every analysis — the
   * record is kept and can be restored. `wasExcluded` is the portfolio flag
   * before leaving, put back on restore.
   */
  leftNetwork?: Record<string, { at: string; by?: string; wasExcluded: boolean }>;
  /**
   * The publication maps' last upload (scripts/publication-maps.ts →
   * POST …/publication/maps): when they were drawn and from which pins, so the
   * package can say when a pin has moved since. The ZIP itself is in blob storage.
   */
  publicationMaps?: { renderedAt: string; blobKey: string; pins: Array<{ memberId: string; org: string; bairro: string; lat: number | null; lng: number | null; approx: boolean }> };
  /**
   * What the platform read out of each file the coordination added about the
   * network (docs/synergy-outside-documents.md), keyed by document id: the
   * proposed table, then — once `confirmedAt` is set — the confirmed one. `null`
   * for a file with no such table, which is context for the narrative only.
   * The files themselves are `documents` rows under the scope `rede:<cohortId>`.
   */
  networkFiles?: Record<string, { table: import('./network-solutions').SolutionsTable | null }>;
  /**
   * What the coordination did outside the platform about each project, by
   * `recordKey` (shared/portfolio-assessment.ts). Outside `preportfolio`, so a
   * new "Gerar" never loses it; never on an organisation's record.
   */
  projectRecords?: Record<string, import('./portfolio-assessment').ProjectRecord>;
  /** Whether each organisation is fine with its project being shown to funders and the city, by member id: one yes for everything. */
  projectConsent?: import('./project-view').Consents;
  /** What the coordination noted on a project's page: by member id, then by question. The organisation's own record wins. */
  projectNoted?: Record<string, import('./project-view').NotedAnswers>;
  /** What the reading pass found in each organisation's messages and files, by member id (shared/org-reading.ts). Rebuilt when something new is said. */
  projectReadings?: Record<string, import('./org-reading').StoredReading>;
  /** The last look for other funding (shared/opportunities.ts, docs/opportunities.md). `startedAt` while one runs, `failedAt` when it did not finish. */
  opportunities?: { look?: import('./opportunities').StoredLook; startedAt?: string | null; failedAt?: string | null };
  /** What the coordination decided about each call found, by the call's id. Outside `opportunities`, so a new look never loses it. */
  opportunityDecisions?: Record<string, import('./opportunities').Decision>;
  /**
   * The pre-portfolio board's working draft (shared/preportfolio.ts): the
   * coordination's preferences and the arrangement as last saved. A draft, not
   * a decision — "confirmar" turns groups into projects. Kept in settings so
   * the board needs no table of its own.
   */
  preportfolio?: {
    prefs: { geoWeight: number; theme: 'flood' | 'heat' | 'landslide' | null; allowSingle: boolean };
    groups: Array<{
      id: string; title: string; memberIds: string[];
      /** Vila Flores's part of the project page. */
      story?: string; learnings?: string; quote?: string;
      /** What the group is being prepared for (shared/portfolio-assessment.ts → DESTINATIONS). Absent = the general list. */
      destination?: string;
      /** Who receives the money for the group: a unit's id, or `ext:` + a partner's name. */
      receiver?: string;
      /** The person or department in the city the coordination talks to. */
      cityContact?: string;
      /** The project this group became on "confirmar". */
      projectId?: string;
    }>;
    updatedAt: string;
    /**
     * Set by "Gerar": the board was CREATED on purpose and is now cached —
     * a visit reads it, nothing is recomputed or rewritten on its own.
     */
    generatedAt?: string;
    /** Where the arrangement started: the suggestion, or the synergy report's lines. */
    start?: 'sugestao' | 'sinergias';
    /** Per member, a hash of its pre-note's facts at generation — what "N pré-notas mudaram" compares. */
    fingerprints?: Record<string, string>;
  };
  /**
   * Plan links written with a funding application in view (docs/call-files.md),
   * by board unit. ⚠️ Kept here and not on the organisation's session, where the
   * others live: GET /api/cbo/:id hands a session whole to the organisation's
   * own page, and what an application says is the coordination's for now.
   */
  callPlanLinks?: Record<string, StoredPlanLinks>;
  /**
   * Layer 3 — the pre-portfolio narrative per project, keyed by member set + a
   * fingerprint of their facts (server/services/projectNarrative.ts), so a card
   * moved back finds its text and a changed pre-note is written again. Its own
   * key: a board nobody has touched yet has no draft, and its narratives must
   * not wait for one.
   */
  preportfolioNarratives?: Record<string, {
    title: string; why: string; synergies: string[]; cautions: string[]; model: string; at: string;
    /** The sorted member ids it was written for — found again by set even when the facts moved on. */
    members?: string;
    /** The pass ran and had nothing to say: cached so it is not asked again on every visit. */
    empty?: boolean;
  }>;
};

// RequestSupport — async escalation queue. CBO submits via chat-header button;
// coordinator resolves from orchestrator dashboard. See
// knowledge/runs/2026-05-15-encontros-curriculum/_paths/two-path-triage.md
export const SUPPORT_REQUEST_TYPES = [
  'coordinator-chat',  // Conversa com a coordenadora
  'oef-technical',     // Pergunta técnica pra equipe OEF
  'cbo-connection',    // Conexão com outro CBO que já fez algo parecido
  'finance-partners',  // Algo sobre finanças / parceiros
] as const;
export type SupportRequestType = typeof SUPPORT_REQUEST_TYPES[number];

export type SupportRequest = {
  id: string;
  type: SupportRequestType;
  message: string | null;
  createdAt: string;          // ISO timestamp
  resolvedAt: string | null;  // null while pending
  resolvedNote: string | null;
};

// The CBO's chosen intervention site (E2 / Workshop 2). Persisted as STRUCTURED
// data — previously the map selection was flattened into a chat string and the
// drawn geometry was lost. `geometry` is the GeoJSON point/polygon; `photos`
// are file paths of site photos the CBO uploaded (linked here, not just dumped
// in the flat upload list).
export type MemberSite = {
  name: string;
  kind: 'osm' | 'custom' | 'zone';           // how it was chosen
  coordinates: [number, number];             // [lat, lng] centroid
  geometry: { type: 'Point' | 'Polygon'; coordinates: any } | null;
  source?: string | null;                    // e.g. 'osm_parks', 'user-added'
  areaM2?: number | null;                    // for drawn polygons
  neighborhood?: string | null;
  // E2 "usar o bairro todo": the org committed a neighborhood but no specific
  // site yet. When true, kind is 'zone' and coordinates are the bairro centroid;
  // site-specific UI should treat the exact site as TBD.
  deferred?: boolean;
  photos: string[];                          // uploaded site-photo file paths
  savedAt: string;                           // ISO timestamp
};

export const cohorts = pgTable('cohorts', {
  id: varchar('id').primaryKey().default(sql`gen_random_uuid()`),
  coordinatorSlug: text('coordinator_slug').notNull().unique(),
  name: text('name').notNull(),
  settings: jsonb('settings').$type<CohortSettings>().default({ workshops: [] }),
  createdAt: timestamp('created_at').defaultNow(),
});

export const cohortMembers = pgTable('cohort_members', {
  id: varchar('id').primaryKey().default(sql`gen_random_uuid()`),
  cohortId: varchar('cohort_id').notNull(),
  // FK to organizations.id (see shared/org-schema.ts). Nullable during the
  // Phase-1 migration; set at invite time for new members, backfilled for old.
  orgId: varchar('org_id'),
  memberSlug: text('member_slug').notNull().unique(),
  // Opaque, unguessable capability token (the invite link credential — see
  // docs/cbo-platform-architecture.md Phase 3). Replaces the org-name-derived,
  // guessable memberSlug as the shared-URL secret. Nullable during the Phase-3a
  // migration (backfilled), then becomes the only resolution path once slug
  // access is retired (Phase 3b).
  capabilityToken: text('capability_token').unique(),
  // CBO state ID — links to the file-backed CBO profile (`knowledge/runs/cbo-<id>/`)
  cboStateId: text('cbo_state_id'),
  orgName: text('org_name').notNull(),
  neighborhood: text('neighborhood'),
  role: text('role').$type<'priority' | 'alternate'>().default('priority'),
  // ⚠️ NEW COLUMN — needs `npm run db:push`.
  //
  // Keep this member out of the portfolio synergy analysis. Vila Flores has a
  // test organisation on the platform for their own walkthroughs, and it would
  // otherwise appear in the report as a real member of the network — inventing
  // a synergy with an organisation that does not exist (JVP/Ricardo, 31 Aug:
  // "filtramos la de Vilaflores entonces, para que no aparezca ahí").
  //
  // Deliberately narrower than a general "demo" flag: it hides the member from
  // ANALYSIS, never from the roster. A coordinator must still see the test org
  // on their own board, or they lose track of it.
  excludeFromPortfolio: boolean('exclude_from_portfolio').default(false),
  origin: text('origin').$type<'cohort' | 'external'>().default('cohort'),
  // Project-readiness triage captured at E1. Three self-reported buckets that
  // double as a maturity signal:
  //   'has-project' = a selected, scoped project (site + scope) — implementer /
  //                   advanced-tier read; treated downstream like 'has-idea'.
  //   'has-idea'    = a project direction in mind, not yet locked.
  //   'needs-help'  = no project yet; wants help discovering one.
  // Downstream (E2) collapses to two flows: has-project + has-idea are
  // project-forward; needs-help goes to discovery. Null until E1 asks.
  path: text('path').$type<'has-project' | 'has-idea' | 'needs-help'>(),
  // Cross-cutting RequestSupport queue. CBO submits via the chat-header button;
  // coordinator resolves from the orchestrator dashboard. JSONB so we don't need
  // a separate table for what is effectively a small per-member queue.
  supportRequests: jsonb('support_requests').$type<SupportRequest[]>().default([]),
  // E2 favorites: ShowcaseCard IDs the CBO saved during the educational anchor
  // (needs-help path). E3's InterventionSelector pre-filters by typeRefs of
  // these picks. Empty array for has-idea CBOs who skipped saving.
  inspirationPicks: jsonb('inspiration_picks').$type<string[]>().default([]),
  unlockedPhases: jsonb('unlocked_phases').$type<number[]>().default([1]),
  invitedAt: timestamp('invited_at').defaultNow(),
  startedAt: timestamp('started_at'),
  // Inlined snapshot — orchestrator reads from these; CBO page pushes updates.
  snapshotPhase: integer('snapshot_phase'),
  snapshotSectionsComplete: integer('snapshot_sections_complete'),
  snapshotMaturityScore: integer('snapshot_maturity_score'),
  snapshotFlagsMet: integer('snapshot_flags_met'),
  snapshotIntervention: text('snapshot_intervention'),
  snapshotUpdatedAt: timestamp('snapshot_updated_at'),

  // The chosen intervention site (E2). Structured GeoJSON + photos, so the
  // geometry the CBO drew/picked survives instead of being lost to a chat string.
  site: jsonb('site').$type<MemberSite | null>(),
});

export type Cohort = typeof cohorts.$inferSelect;
export type CohortMember = typeof cohortMembers.$inferSelect;

// ============================================================================
// PROJECTS — the unit of work after Encontro 3
// ============================================================================
// COUGAR biweekly 2026-09-15: "platform logic post-portfolio formation will
// shift from individual organization profiles to inter-organizational project
// partnerships". A project is a coordinator-named bundle of member
// organisations with ONE shared chat session (`cboStateId` — an ordinary
// cbo_state carrying `metadata.project`) and one unguessable link, exactly
// like a member's invite link. Membership is a jsonb list rather than a join
// table: a cohort has a handful of projects, and a project changes members in
// the room, as one edit.
//
// ⚠️ NEW TABLE — needs `npm run db:push` on Replit BEFORE the republish that
// carries it; `npm run db:preflight` names it. A missing table 500s only the
// project routes, but the orchestrator loads them on every visit.
export const cohortProjects = pgTable('cohort_projects', {
  id: varchar('id').primaryKey().default(sql`gen_random_uuid()`),
  cohortId: varchar('cohort_id').notNull(),
  title: text('title').notNull(),
  /** The link credential — same shape and rule as `cohortMembers.capabilityToken`. */
  capabilityToken: text('capability_token').notNull().unique(),
  /** The shared session. Created with the project, so the link always resolves. */
  cboStateId: text('cbo_state_id').notNull(),
  /** `cohortMembers.id` list, in the order the coordinator picked them. */
  memberIds: jsonb('member_ids').$type<string[]>().notNull().default([]),
  createdAt: timestamp('created_at').defaultNow(),
  archivedAt: timestamp('archived_at'),
});

export type CohortProject = typeof cohortProjects.$inferSelect;

// ── A CALL'S FILES (docs/call-files.md) ─────────────────────────────────────
// One row per funding call the coordination added files for: what the platform
// read out of them, the wording of each review screen, and what a coordinator
// answered. The files themselves are `documents` rows under the scope
// `edital:<id>`. A reading runs to ~150 KB, which is why this is a table and
// not a key of `cohort.settings` — that blob travels with every cohort read.
//
// ⚠️ NEW TABLE — needs `npm run db:push` on Replit BEFORE the republish that
// carries it. A missing table 500s only the call-file routes.
export interface CallAnswer {
  choice: string;
  /** "Something is off": what, in the coordinator's words. */
  note?: string;
  /** "Who is this": the organisation of the network it was said to be. */
  memberId?: string | null;
  /** The points kept for the organisation, by position on the screen. */
  ask?: number[];
  /** What the reading said when this was answered; other facts ask again (shared/call-projects.ts → isStale). */
  facts?: string;
  /** Under `fix:<project>`, `add:<id>` and `reply:<project>:<point>`: a correction, a project the reading missed, an organisation's answer. */
  fix?: Fix;
  project?: AddedProject;
  point?: string;
  projectKey?: string;
  by: string;
  at: string;
}
export const cohortCallFiles = pgTable('cohort_call_files', {
  id: varchar('id').primaryKey().default(sql`gen_random_uuid()`),
  cohortId: varchar('cohort_id').notNull(),
  /** The short name the tags carry: "novo · Fundo Clima". */
  label: text('label').notNull(),
  /** reading → ready | failed. A reading older than its bound is shown as failed. */
  status: text('status').notNull().default('reading'),
  error: text('error'),
  /** When the reading in flight last moved, as an ISO string — text on purpose: the `timestamp` columns come back in server-local time. */
  readingBeat: text('reading_beat'),
  reading: jsonb('reading').$type<import('./call-projects').CallReading | null>(),
  /** Review-screen wording per project key (the third pass). */
  words: jsonb('words').$type<Record<string, import('./call-projects').Words>>().notNull().default({}),
  /** Answers per screen key; `__file__` is the screen about the application itself. */
  answers: jsonb('answers').$type<Record<string, CallAnswer>>().notNull().default({}),
  /** Every answer given, in order, including the ones later changed. */
  history: jsonb('history').$type<Array<CallAnswer & { key: string }>>().notNull().default([]),
  createdAt: timestamp('created_at').defaultNow(),
  updatedAt: timestamp('updated_at').defaultNow(),
});
export type CohortCallFile = typeof cohortCallFiles.$inferSelect;

// Default workshops seed — Vila Flores 6-meeting convening series.
// W6 is the wrap-up; doesn't unlock new content (unlocksPhase = 5 = no-op).
/**
 * The phases an encontro being open implies, from the cohort's own record.
 *
 * ⚠️ Two records back one fact. The coordinator's rail reads
 * `settings.workshops[].openedAt`; the gate an organisation actually hits reads
 * `cohort_members.unlockedPhases`. `/open-workshop` writes both in one
 * transaction — but a row that missed that transaction (created by another
 * route, restored from before it, written by a build that predates the
 * inherit-on-invite fix) is locked out while the board says AO VIVO, and the
 * card stops offering "Abrir para o grupo" once open, so there is no way to
 * repair it from the board at all.
 *
 * `openedAt` is the intent: the coordinator opened this encontro for the
 * cohort. Everything that reads access unions this in, so the two cannot
 * disagree for longer than one read.
 */
export function openPhasesFrom(settings: CohortSettings | null | undefined): number[] {
  return (settings?.workshops ?? [])
    .filter(w => !!w.openedAt)
    .map(w => Number(w.unlocksPhase))
    .filter(n => Number.isFinite(n) && n >= 1);
}

/** A member's effective access: what they were granted, plus what the cohort opened. */
export function effectiveUnlockedPhases(
  memberUnlocked: unknown,
  settings: CohortSettings | null | undefined,
): number[] {
  const own = Array.isArray(memberUnlocked) && memberUnlocked.length
    ? (memberUnlocked as number[])
    : [1];
  return Array.from(new Set([1, ...own, ...openPhasesFrom(settings)])).sort((a, b) => a - b);
}

export const DEFAULT_WORKSHOPS: WorkshopConfig[] = [
  {
    name: 'Workshop 1 — Who We Are',
    date: null,
    unlocksPhase: 1,
    description: 'The CBO introduces itself: mission, team, structure, prior projects, and the community groups it serves. The agent captures the core organizational identity and scores delivery capacity + technical experience.',
    expectedOutput: 'A complete organizational profile (10 fields) with two maturity scores recorded. The CBO also declares their path — they have a selected NBS project, an idea in mind, or want help discovering one.',
  },
  {
    name: 'Workshop 2 — Where We Work',
    date: null,
    unlocksPhase: 2,
    description: 'Path-aware site selection. The CBO sees Brazilian NBS examples, opens an interactive map of their neighborhood, picks the specific site they want to act on, ranks climate hazards, and describes land tenure and community anchoring.',
    expectedOutput: 'A located project site (coordinates or polygon) with a primary/secondary hazard ranking, land tenure category, and a community engagement breakdown. Two more maturity scores: Site Control + Community Anchoring.',
  },
  {
    name: 'Workshop 3 — Test the Solutions',
    date: null,
    unlocksPhase: 3,
    description: 'The organisation tests solutions for the place it marked in Workshop 2, one at a time: for each, what it needs, what blocks it, the expected effect and what it costs — with what its own files and accounts say set beside it. The workshop ends at the comparison.',
    expectedOutput: 'A comparison of the solutions tested, with the organisation\'s reading of each and one scenario per page — the basis for the portfolio conversation. Project detailing (who builds, timeline, money) moves to Workshop 4.',
  },
  {
    name: 'Workshop 4 — The initial proposal',
    date: null,
    unlocksPhase: 4,
    description: 'Each organisation turns the ONE solution chosen after the technical visit into a one-page initial proposal: the problem, the solution, the expected impact with 2–4 indicators, a basic budget (works, studies, first-year upkeep, its own contribution) and partners. The page is drafted from what Workshops 1–3 already hold; the workshop asks only what is missing (at most five short questions) and ends on one check of the whole page.',
    expectedOutput: 'A one-page initial proposal per organisation, printable, that the coordination may review and adjust — the unit of the Rede\'s pre-portfolio.',
  },
  {
    name: 'Workshop 5 — Results & Evidence',
    date: null,
    unlocksPhase: 5,
    description: 'The CBO uploads documents, photos, and links that back up what they\'ve described. The agent consolidates everything into the final maturity scorecard and surfaces the priority flags.',
    expectedOutput: 'A complete maturity scorecard (9 metrics + 6 priority flags) and an evidence package (documents, photos, partnership letters, baseline data). The CBO profile is ready for review.',
  },
  {
    name: 'Workshop 6 — Wrap-up & Review',
    date: null,
    unlocksPhase: 5,
    description: 'Final review of the project profile with the coordinator. The CBO edits anything before export and receives the project concept note that can be shared with funders and partners.',
    expectedOutput: 'An exported project concept note (PDF or markdown) ready to share. A clear next-step plan: which funders to approach, which permissions to seek, which technical partners to bring in.',
  },
];


// ============================================================================
// SYNERGY REPORTS — persisted, because a coordinator must find it again
// ============================================================================
// The pass reads every organisation's record and costs a model call, so it is
// not something to re-run because a page reloaded. It is also the input to an
// in-person meeting: the coordination opens it on the day, and Replit recycles
// its process whenever it feels like it.
//
// So the report is a row, not a response. The last completed one opens
// instantly; a new run is an explicit act with a visible status.
export const synergyReports = pgTable('synergy_reports', {
  id: varchar('id').primaryKey().default(sql`gen_random_uuid()`),
  cohortId: varchar('cohort_id').notNull(),
  /** 'running' while the pass is in flight — the UI polls this. */
  status: text('status').$type<'running' | 'done' | 'failed'>().notNull().default('running'),
  /** The whole SynergyReport, once it lands. */
  payload: jsonb('payload'),
  /** Why it failed, in words a coordinator can act on. */
  error: text('error'),
  /** Who pressed the button. */
  requestedBy: varchar('requested_by'),
  startedAt: timestamp('started_at').defaultNow(),
  finishedAt: timestamp('finished_at'),
});

export type SynergyReportRow = typeof synergyReports.$inferSelect;
