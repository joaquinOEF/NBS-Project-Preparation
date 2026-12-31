# NBS Project Preparation (Project Builder)

## Overview

POC / prototype for Nature-Based Solutions (NBS) project preparation. Helps cities move from prioritized climate actions to finance-ready project concepts. Part of the CityCatalyst ecosystem.

**Repo:** https://github.com/joaquinOEF/NBS-Project-Preparation
**Hosted on:** Replit (autoscale deployment)
**Default branch:** `main`

## Tech Stack

| Layer | Technology |
|-------|-----------|
| Frontend | React 18, Vite, TypeScript |
| UI | Tailwind CSS + shadcn/ui (Radix primitives) + `@oef/components` (shared OEF library) |
| Routing | wouter |
| State | React Query (TanStack), React Context |
| i18n | react-i18next (en, pt) |
| Backend | Express.js (TypeScript, ESM) |
| Database | PostgreSQL via Drizzle ORM (node-postgres `pg` driver) |
| Maps | Leaflet, Turf.js |
| Auth | Legacy city flow: CityCatalyst OAuth (cookie sessions in-app). Coordinators: scrypt email+password (`coordinatorAuth.ts`). CBOs: capability-token invite links. No Passport/express-session — that stack was never wired up and its packages were removed. |
| Analytics | PostHog |

## Project Structure

```
client/
  src/
    core/
      components/layout/    # Header, Footer, shared layout
      components/ui/         # shadcn components (Button, Card, etc.)
      contexts/              # React contexts (sample-data-context, project-context)
      hooks/                 # Shared hooks (useSampleRoute, etc.)
      lib/                   # Utilities (queryClient, analytics)
      locales/               # en.json, pt.json
    modules/
      city-information/      # City detail page with action cards
      city-selection/        # City list / entry point
      project/               # Project preparation modules (blocks)
  public/
    assets/                  # Logos, icons (oef-logo.svg, nbs-icon.png)
    sample-data/             # Static JSON files for sample mode

server/
  index.ts                   # Entry point
  routes.ts                  # Express routes (API + sample init)
  storage.ts                 # IStorage interface + Drizzle implementation
  db.ts                      # Neon DB connection
  schema.ts                  # Drizzle schema definitions

shared/
  sample-constants.ts        # Sample IDs (project, city, user)
  schema.ts                  # Shared Zod schemas
```

## Key Architecture Patterns

### Role / Audience Architecture

The app serves three audiences: **city** governments, **community-based organizations** (CBOs), and **orchestrators** that coordinate CBOs. Role is a cross-cutting parameter read from a single `ROLE_CONFIGS` record in `shared/roles.ts` — NOT a component-level conditional.

**Rule**: if you find yourself writing `if (role === 'cbo') { … } else { … }` in a component, stop and push the variation into `RoleConfig` instead. Likewise, don't fork files per role (no `cboFunderSelection.tsx`, no `cbo-funds.json`) — parameterize the shared one.

See **`docs/ROLE-ARCHITECTURE.md`** for the contract, the `RoleConfig` shape, right/wrong examples, and the phased migration plan. See also `docs/modular-agent-architecture.md` for how agent skills (orthogonal to roles) get unified.

### Dual Mode: Sample vs API

The app runs in two modes controlled by `SampleDataContext`:

- **Sample mode** (`isSampleMode = true`): Uses hardcoded data from `sample-data-context.tsx` and static JSON files in `client/public/sample-data/`. State is persisted to `localStorage`. No authentication required.
- **API mode** (`isSampleMode = false`): Fetches from Express API endpoints. Uses PostgreSQL via Drizzle. Requires authentication.

Most components check `useSampleContent` (which is `isSampleMode || isSampleRoute`) to decide data source. When adding new features, ensure both paths are handled.

### Module Block System

Project preparation is organized into "blocks" (modules). Each block type lives in the project module and handles a specific aspect of project preparation (e.g., site exploration, funder selection, impact model).

Key constant: Only `sample-ada-1` ("Nature Based Solutions for Climate Resilience") has full module support. Other sample actions show "Module Coming Soon" when initiated.

### Sample Data Constants

- **Sample city:** Porto Alegre, Brazil (`BR POA`)
- **Sample actions:** 3 mitigation + 3 adaptation actions (defined in `sample-data-context.tsx`)
- **NBS action ID:** `sample-ada-1` (the only action with full module flow)
- **Static GIS data:** Boundary, elevation, landcover, surface water, rivers, forest, population, grid, zones for Porto Alegre

### Routing

Uses `wouter` (lightweight alternative to react-router). Sample routes are prefixed via `useSampleRoute()` hook which provides `routePrefix` and `isSampleRoute`.

### i18n

All user-facing text goes through `react-i18next` with the `t()` function. Locale files:
- `client/src/core/locales/en.json` (English)
- `client/src/core/locales/pt.json` (Portuguese)

When adding new text, add keys to both files.

### UI Components

Uses a mix of:
- **shadcn/ui** (`client/src/core/components/ui/`): Button, Card, Badge, Skeleton, etc.
- **`@oef/components`**: Shared OEF typography (DisplayLarge, HeadlineLarge, TitleMedium, BodySmall, etc.)
- **lucide-react**: Icons

## Git & PRs

### Default Branch

The default branch is **`main`**. Replit syncs this branch.

- Always target `main` when creating PRs
- Feature branches should be created from `origin/main`
- After merging, Replit will auto-sync the changes

### Branch Naming

Use `feat/descriptive-name` for feature branches.

### Creating PRs from Local (without gh CLI)

If `gh` CLI is not available or authenticated, use the GitHub REST API directly:

```bash
curl -s -X POST "https://api.github.com/repos/joaquinOEF/NBS-Project-Preparation/pulls" \
  -H "Authorization: token $(security find-internet-password -s github.com -w)" \
  -H "Accept: application/vnd.github.v3+json" \
  -d '{
    "title": "PR title",
    "body": "Description",
    "head": "feat/branch-name",
    "base": "main"
  }'
```

## Development

### Running Locally

```bash
npm run dev          # Start dev server (port 5000)
npm run build        # Production build (Vite + esbuild)
npm run check        # TypeScript check: app, server and tests. It must say nothing
npm run test:quick   # every test that needs no browser and no server, in seconds
npm run db:push      # Push Drizzle schema to database
npm run format       # Format with Prettier
```

### Environment

Requires `DATABASE_URL` for PostgreSQL (Neon). See `.env.example` for all variables.

### Adding a New Sample Action

1. Add the action object to `SAMPLE_ACTIONS` in `client/src/core/contexts/sample-data-context.tsx`
2. Add an icon entry in `ACTION_ICONS` in `client/src/modules/city-information/pages/city-information.tsx`
3. If the action has full module support, update the conditional in `handleStartProject` and the "Module Coming Soon" check in `renderActionCard`

### Adding a New API Endpoint

1. Define the Drizzle schema in `server/schema.ts`
2. Add storage methods to `IStorage` interface and `DatabaseStorage` in `server/storage.ts`
3. Add the Express route in `server/routes.ts`
4. Run `npm run db:push` to sync schema

## Geospatial Tile Proxy

All OEF tile layers are served through `server/routes/tileProxyRoutes.ts` via `registerTileProxyRoutes()`.

**CRITICAL**: Do NOT add tile routes in `server/routes.ts` — they will shadow the routes registered by `registerTileProxyRoutes()` (which runs later). This caused a bug where only 1 of 48 layers worked because an old catch-all route in `routes.ts` intercepted requests first.

- **Visual tiles**: `/api/geospatial/tiles/{layerId}/{z}/{x}/{y}.png` — proxied from S3
- **Value tiles**: `/api/geospatial/proxy-tile?url={s3_url}` — generic proxy for RGB→value decode
- **Layer list**: `/api/geospatial/tile-layers` — returns all registered layers
- **OSM reference**: `/api/osm/{layerId}` — Overpass API proxy (parks, schools, hospitals, wetlands)
- **OSM candidate sites** (Site Explorer "add a site"): `POST /api/geospatial/osm-assets` is served from a committed city-wide snapshot, `knowledge/osm/porto-alegre/assets/<key>__<value>.json` + `index.json` (format in `server/services/osmAssetSnapshot.ts`). The server cuts to the zone outline, sorts (named first, then largest) and caps at 200; `totalFound` is the pre-cap count. No network, no database on that path.
- Refresh both with `npm run osm:refresh` (reference layers) and `npm run osm:refresh -- assets [--resume]` (candidate sites: one Overpass request per `key=value`, 10 s apart — slow by design). A type listed under `missing` in the index falls back to live Overpass for that type only; all Overpass calls go through `server/services/overpassClient.ts`. The type list is `interventions[].osmAssetTypes` in `client/public/sample-data/interventions.json` — add a type there, then refresh.

Layer definitions (with value encodings) live in `shared/geospatial-layers.ts`. The `ValueTooltip` component decodes pixel values on hover using `client/src/lib/valueTileUtils.ts`.

## Lessons Learned

### ⚠️ Build for the journey, not the component — `docs/building-for-the-journey.md`
The app is one organisation walking through six encontros. A piece that works
while the path is broken has not worked. Read that file before changing anything
in the encontro flow: it lists four defects shipped in one session, each
correctly fixed and each leaving the organisation still stuck, and the rules
that follow from them (walk the whole path; look at the room past the door; ask
who else is on this path; verify a landing on `main`, not in the PR list).


### ⚠️ An answer is read — `docs/cbo-flow-building-guide.md` §11
Templated checkpoints record every question they ask (`_pending_asks_json`,
`shared/pending-question.ts`) and match the incoming message against it before
any handler runs — typed, spoken, stacked, by letter. A message that matches an
option NEVER goes to the model; unhandled, it logs `[answer-unhandled]` and the
question is asked again. A return re-emits the same question. After touching
`cboE3Checkpoint.ts` run `npm run w3:fuzz` (hostile-room fuzzer, 12 invariants,
seeded repros) as well as `w3:sweep` — the sweep only walks the polite path.
Encontro 2 is behind the same contract; after touching `serveE2Inner` run
`npm run w2:fuzz` against the e2e dev server (it drives real sessions over HTTP).
A chip the model owns by design is offered with `handoff: true`; a new E2 beat
must be reachable from `resumeE2()`.

### ⚠️ A file is data; a quiet incident is seen — `shared/untrusted-content.ts`, `shared/session-health.ts`
Uploaded text can inform, never instruct. Three layers: `neutraliseInjected`
replaces a paragraph addressed to an AI wherever file text enters the chat
model's prompt (upload notice, `read_org_document`, search, summaries); the
prompt carries `UNTRUSTED_RULE`; and `shared/score-write-policy.ts` refuses what
a file could be buying — no score or flag in a turn triggered by an upload, the
four E3 scores are the platform's at phase 3, `site_control` is capped by the
tenure on record. Every such refusal — plus `[answer-unhandled]`, rerouted model
writes and failed passes — is recorded in `metadata.health` (ring of 40): shown
in the coordinator's drawer ("Ocorrências da sessão") and returned by
`GET /api/cbo/:id`, so a diagnosis never needs the server console. When you add
a detection, call `recordHealth` — a `console.warn` alone is nobody reading it.

### The model's writes are read too — `shared/field-destiny.ts` → `routeModelWrite`
`update_section` never stores an invented field name in a built section
(site / type / impact / ops): the content is kept, labelled, in `site_notes` or
`project_notes` — which `feeds` the Resumo, shows in the Perfil and sits in
every pass's context — and the tool answers with the nearest declared names.
One pure function, called by the real tool AND the fake model. A new field
still needs a destiny; a new SECTION with a built flow joins
`NOTES_FIELD_BY_SECTION`.

### ⚠️ Encontro 3 ENDS AT THE COMPARISON — `docs/w3-flow.md` (same heading)
No "detalhar" tail in the product since 2026-09-21: who builds / when / money is
a PROJECT's question and moves to Encontro 4. `closeAtComparison` writes
`_e3_closed` + three scores; `encontroClosed(state, 3)` reads the marker. The
tail beats are kept and tested behind `tailEnabled()` (`_tail_enabled`,
`deps.tailEnabled`, or a session that already started it) — do not delete them.
The size is per TEST (`SolutionTest.areaM2`), confirmed once per surface; a size
given for a test never overwrites the place's footprint. Before the shelf E3 asks
what weighs most (`shared/w3-criteria.ts`); each test asks who would do it and
what is hardest; the comparison is ordered by their criteria. Specs about other
things seed `_quick_tests: 'yes'` to skip those beats.

### The model proposes, they confirm, a function decides — `docs/w3-flow.md` (same heading)
A verdict or a size NEVER moves on a model's say-so. A study shown done in their
files is asked about ("Vocês já têm esse estudo?") and only the confirmed
`studies_done` field changes what `studyRequirement(id, site)` returns — pass the
site everywhere you ask what a solution still needs. A measure in their material
is a PASSAGE; `parseSpokenArea` computes the m² and it is a chip until tapped.
What they said in chat is placed on the card by the platform (`notesFromInput`),
not left to the reader to cite. Advisor + reader are keyed on the set of files.

### Their files reach the card — `docs/w3-flow.md` → "What their own files say"
The E3 test card is deterministic, so an uploaded visit report used to change
nothing the organisation saw. `w3DocumentReader` (its own model pass, re-run
when files change) writes quoted, verified notes to `_document_notes_json`;
`shared/w3-document-notes.ts` puts them on the card, the comparison, the prints
and the Resumo. A note NEVER changes a verdict, price or effect. Audit a real
folder with `scripts/w3-grounding-audit.ts` (live model, run by hand).

### The workshop tests; the tail details — `docs/w3-flow.md` → "A loop, not a funnel"
Encontro 3 asks *"qual vocês querem testar primeiro?"* (Robson's words), shows
one card per solution tried (what it needs · what blocks it · what it does ·
what it costs), takes one reaction, and hands back a **comparison**; the
per-place beats run once, after it, as the optional "detalhar" tail.
`chosen_solutions` is DERIVED from the reactions (`shared/w3-tests.ts`) — do not
write it directly. The count is per test, the footprint per place; the
single-value document fields are filled by the first LIKED test only. "Deixar
pra depois" is a place to stop and must end on a question. Three of four
maturity scores at the comparison, never four (`phaseComplete` would call the
encontro finished).

### Projects — the unit of work after Encontro 3 — `docs/projects.md`
A project is a coordinator-named group of organisations with ONE shared
session (`cbo_state` with `metadata.project`) and ONE link
(`/cbo-profile?p=<token>`). The session is created with the project, the door
is the brief rebuilt from every member's live record, and the model gets the
project context instead of one organisation's state. ⚠️ New table
`cohort_projects` — `db:push` before deploy. Its encontro ends on Encontro 4
for the JOINT solution (`serveE4ForProject`, `shared/project-proposal.ts`):
one proposta inicial, the place = each member's own pin, and on the
pre-portfolio a closed joint proposal is ONE unit (members = background).

### The Projects page: one screen, one project, one next step — `docs/projects.md`
The tab opens on a card per project; Reunir / Formar projetos / Usar e baixar
are one step away and stay MOUNTED while hidden. Every sentence about a project
comes from `shared/project-view.ts` (pure, no model). Each
organisation is asked ONCE whether its project may be shown, one yes for
everything (`settings.projectConsent`): a reminder above the draft, never a lock.

### Find opportunities — `docs/opportunities.md`
The search step sees themes from a fixed list and the city, NEVER anything a
group said. The platform opens funders' pages itself and `shared/opportunities.ts`
checks every quote and date against them. Nothing is sent; a person decides.

### Encontro 4 is the pre-note — `docs/e4-flow.md`
Input (one-tap confirmations) → the page drafted at once → only the open gaps →
one check. `buildPrenote` (shared/e4-prenote.ts) is the one page for the chat
card, the drawer and the print — no model in it. The solution comes from E4's
confirmation, else the technical visit (`_visit_json`), else the first liked
test, and the page says which. Nothing waits on a person: an unclosed E3 is
closed as it stands, the review stamp is optional.

### The pre-portfolio: three layers — `docs/preportfolio.md`
Per org (cached, incl. Opus plan links with literal passages) · per project on
every drop (pure arithmetic) · per project when the board settles (Opus
narrative, cached by member set + facts). A drag never waits on a model. The
board's draft lives in `cohort.settings.preportfolio`.

### What a group has and what it still needs — `docs/portfolio-assessment.md`
Six criteria and an ordered list of next steps, for the pre-portfolio's groups
and the synergy report's programme lines. One pure function
(`shared/portfolio-assessment.ts`), no model, no score. "Missing" and "not
recorded" are different answers. ⚠️ Only admin accounts receive the evidence
until the rules are reviewed (`ASSESSMENT_AUDIENCE`), and the report's section
never prints. ⚠️ Profile answers are stored as labels: read them with
`shared/org-answers.ts`, never `=== 'yes'`.

### The synergy report has two inputs — `docs/synergy-outside-documents.md`
What the platform knows, plus files the coordination adds about the network
(under "Mapear sinergias"). Any file is context for the narrative; a
spreadsheet of "organisation × has / wants" is PROPOSED as a table
(`shared/network-solutions.ts`, string rules, no model), a coordinator confirms
how its names were read, and only then is it counted into new report sections
(by family, who has × who wants, file × platform, wishes × the site's official
hazard). ⚠️ The file's hazard-reduction ratings are the file's, never the
catalogue's, until a technical review. ⚠️ This repo is public: no real
spreadsheet or organisation data in it. No `db:push` (documents rows under
`rede:<cohortId>` + `cohort.settings.networkFiles`). Read that doc before
touching it: it lists what was decided and what is not built yet.

### Projects from a call's files — `docs/call-files.md`
The coordination uploads a funding application (Projetos → "Projetos de
editais"); a model reads the projects it describes, every value with its
literal passage, and `shared/call-projects.ts` (pure) drops what its passage
does not prove, lines each project up with the organisation's proposal by
string rules, and builds one review screen per project. A coordinator answers;
`outcomeOf` rebuilds what the answers add up to on every read — nothing is
written to an organisation's record, and removing the call removes all of it.
An unmatched name is asked, never guessed, and remembered for the next call.
⚠️ New table `cohort_call_files` — `db:push` before deploy. ⚠️ Public repo:
tests use an invented call; `CBO_FAKE_MODEL=1` reads one plain layout by
string rules. Confirmed projects reach the synergy report, the pre-portfolio,
the plan links and the coordinator's export through ONE text
(`shared/call-context.ts`), as "segundo a candidatura", requested and never
granted. ⚠️ Organisations see none of it: never put it on a `cbo_state` or in
`buildContextMarkdown` by default.

### The organisation's profile — `docs/org-profile.md`
"Perfil (PDF)" in the org drawer and "Todos os perfis (PDF)" above the roster:
everything an organisation has shared, stage-aware, print-first, pt/en from the
bilingual field catalog. Anything the layout does not place still prints under
"Também registrado"; scores, contact email/phone and our own readings never
do. ⚠️ `…/member/:id/profile` is the drawer's JSON — the page is `…/profile/print`.
Test copies of real records: `docs/test-orgs.md`.

### ⚠️ Use everything they gave us — `docs/context-first.md`
Every model-facing pass declares what it does with every context source —
fields, their own words, the transcript, document summaries and full text, the
photographs, the map, the fichas, the evidence base, the knowledge slice, the
cohort, and what earlier passes produced. **Declining a source is legitimate;
forgetting one is not**, and `e2e/context-first.spec.ts` fails on any pass that
has not decided. Images and documents reach a fact-checked pass PRE-DIGESTED as
observations carrying their source, never as raw material.

### Encontro overlap audits — `docs/w2-w3-overlap-audit.md`, `docs/e1-e3-overlap-audit.md`
Before adding a question to any encontro, check whether an earlier one already
answered it — and before writing a document, check what the earlier encontros
collected and nobody used. The two audits found opposite failures: W2→W3 was
asking four things cold that were already on the record; E1→E3 asks almost
nothing twice and ignored eleven of the eighteen facts Encontro 1 collects,
including the CNPJ that decides a funder's eligibility question.

### ⚠️ The workshop speaks, the document is written — `docs/document-register.md`
Anything an organisation downloads is a nota técnica in the third person. Our
own design principles — "nada fica descartado", "the map does not lead", "the
gaps are not a report card" — belong in this repo, not narrated at the reader in
11px grey type under a cost table. Read that file before writing any string that
reaches the hoja de ruta or the dossier card; it lists the seven sentences that
had to come off the page and why each one was written in good faith.
`npm run w3:fullsim` fails on second person in any authored line.

### ⚠️ Nothing collected may be silently invisible — `shared/field-destiny.ts`
Encontro 3's eight extra questions each wrote a field, and **nothing read any of
them** — not the note, the dossier, the roadmap, the synergy facts or the UI. An
organisation was asked *"quantas casas ficam com água?"*, answered, and every
document ignored it. The cause was structural: `conceptNoteFacts()` is a
hand-written allowlist, so a field is invisible by default until somebody
remembers it. Nobody remembered, eight times.

Every public field now declares `feeds` (the generic renderer places it),
`carriedBy` (a named fact or dedicated rendering already carries it) or
`declines` (with a reason). **Declining is legitimate; forgetting is not.**
`e2e/field-destiny.spec.ts` PROVES each declaration — set a sentinel, build the
document, find it — and both write funnels warn `[field-orphan]` at runtime for
whatever the source scanner cannot see (three fields reach the funnel through a
helper, so both halves are needed). Two traps: the generic renderer is not
always the right one (declaring `detail_answer` printed a chip label stripped of
its question), and a field already on the page must be `carriedBy`, or it prints
twice.

### The dig — questions written for one organisation — `shared/w3-dig.ts`
Round 1 reads the record and their photographs and writes three questions; round
2 reads the answers and follows up. **Two registers, always**: the question is
spoken (second person, their words), the note is written (third person, on a
funder's page), so each carries an authored `notePt` with an `{answer}` slot.
Provenance is structured — only a `quote` is checkable, and a question born from
a photograph can never be found in a text record. The bank of eight in
`w3-questions.ts` is the FALLBACK, never a second helping.

### ⚠️ A timeout is not a wait — `shared/model-pass-budgets.ts`
Four model passes in this repo were silently disabled by their own caps: the
concept note author (30 s cap · ~46 s real), the synergy report (45 s · ~49 s),
the W3 advisor (25 s · ~29 s) and the W2 família ranking (12 s · 12–16 s **with
the photographs that are the whole point of it**, so it fired 3 times out of 3).
Every one was honest for the prompt it was written for and left behind when the
prompt grew, and every one failed **silently** — the pass resolves empty, the
flow continues, the output is merely thinner than it could have been.

Caps therefore no longer live in the pass. They live in that registry beside the
measurement that justifies them, `withBudget()` owns the race and says out loud
when it fires (`[pass-timeout]`), and `e2e/model-pass-budgets.spec.ts` fails if a
cap is under 3× the slowest observed run or if any service declares a cap of its
own. Measure, never estimate: **the cap is not the wait.** The wait is how long
the call takes; the cap only bounds a bad day. Setting the cap to the wait you
want is exactly how all four died.

### CBO chat composers (inline widgets) — see `docs/cbo-chat-composers.md`
Rules for any interactive widget rendered **inside the CBO chat** (NBS type/example
strips, priority chips, anchoring): persist it as a `composer` transcript message or
it vanishes on reload; don't `setIsStreaming(false)` on a mid-turn composer; pair
read-only strips with an `ask_user`; read phase/session identity from the
authoritative server state (`cbo_state`, `member.cboStateId`), not a cache or
localStorage. ⚠️ Priority chips, anchoring, and `openMapParams` are still ephemeral.

### Persisted-state swap loop (useNavigationPersistence)

**Symptom**: a module page jittering at ~125 renders/sec — two state values (one local, one inside `savedNavState`) alternate true↔false on every React commit.

**Cause**: a restoration effect with `[navigationRestored, savedNavState]` deps that reads from `savedNavState` into local state, paired with a write-back effect that pushes local state into `savedNavState`. Once the two sides disagree by one value, each commit makes them swap.

**Fix**: restoration MUST be one-shot. Use a `useRef(false)` latch that flips to `true` after the first apply; subsequent savedNavState changes are ignored for reads (writes continue as normal). See the JSDoc on `client/src/core/hooks/useNavigationPersistence.ts` for the exact pattern.

**Also watch for** any effect that has `savedNavState` in its deps and calls `loadContext` / `setContext` — its reference churn cascades through every context subscriber (same class of loop, longer chain). The questionnaire-hydration effect in funder-selection hit this.

Fixed across all 5 module pages in PRs #114, #115.

### Replit Sync

Replit tracks the default branch (`main`). If you create a PR targeting a different branch, merged changes won't appear in Replit. Always verify the base branch before creating PRs.

### Large Files in Git

PNG files over ~500KB can cause git push failures (HTTP 400). Resize images before committing — 512x512 is sufficient for icons.

### PR Workflow

When working across multiple features:
- Create a clean feature branch from `origin/main` for each PR
- If a commit lands after a PR is already merged/closed, create a new branch and cherry-pick
- Use `git cherry-pick --skip` for commits already in the target branch

### TypeScript Build

`npm run check` covers the app, the server and the tests, and passes clean: any error it prints is new. GitHub runs it on every pull request.

### ⚠️ Never run `prettier --write` on a file you didn't create

The repo is **not** prettier-formatted: 208 of 283 `.ts`/`.tsx` files fail
`prettier --check`, and no CI workflow enforces it. Running `npm run format` or
`prettier --write` on an existing file reformats the *whole* file, so a 30-line
change lands as a 1,600-line diff — unreviewable, and `git blame` then points at
your commit for most of the file.

This already happened: PR #375 reformatted `MapMicroapp.tsx` (1,663 changed
lines for ~228 real ones; 1,221 of 2,113 lines now blame to that commit), and
PR #376 did the same to `valueTileUtils.ts` (103 changed for 26 real).

- Format **new** files only.
- Match the surrounding style by hand in existing files.
- Before committing, sanity-check the diff size against the change you made:
  `git diff --stat`. If it's an order of magnitude too big, you reformatted.
