# Projects from a call's files

**Status (15 Dec 2026):** built end to end: upload, reading, review,
corrections, what the answers add up to, and what the later AI passes read from
it. Start here if you are picking this up in a fresh session.

## Why

A network applies to a funding call. The application describes a project for
each of several organisations — usually larger and wider than what the
organisation worked out on the platform, sometimes a different thing
altogether. The coordination asked (10 Dec 2026) to bring those projects in,
see them beside the platform's per organisation, mark where each came from, and
validate the result without reading the application again.

## The rule

The product's: **the platform proposes, a person confirms, a function decides.**

- A model reads the files. Every value it returns carries the passage it was
  read from, copied literally.
- A function checks it (`shared/call-projects.ts`). A value whose passage is in
  none of the files is dropped; an amount that is not written in its own
  passage is dropped; the drop is named, never silent.
- Which organisation a project belongs to, whether it overlaps the
  organisation's proposal, where the application disagrees with itself and
  whether a price falls outside the platform's range are **computed** from what
  survived. The model is never asked any of these.
- Nothing an organisation said or wrote on the platform is changed by a file.
  Both figures are kept, each labelled with where it came from.

## What is built

| Piece | Where |
|---|---|
| Schemas the model fills, the check, the line-up with the platform, contradictions, the review screens (pure, no model) | `shared/call-projects.ts` |
| The three model passes, prompt caching, usage counts | `server/services/callFileReader.ts` |
| The same from a terminal, on local files | `scripts/call-file-read.ts` |
| Tests (an invented call, invented organisations) | `e2e/call-projects.spec.ts` |

### The three passes

1. **Find** — which projects do the files describe, and for whom. One call.
2. **Read** — one project at a time, into fields: organisation, CNPJ, place,
   every statement of its total, its parts (name, technique, kind, price,
   size), what is said about the land, co-benefits. A failure costs one project.
   The first project is read alone so that it writes the cached copy of the
   files; the others then read it at a tenth of the price.
3. **Words** — for a project already checked and lined up: two sentences, a
   question when the two differ in kind, and up to four points only the
   organisation can answer. Words, never facts: a sentence that states an
   amount nobody read is replaced by a plain one written from the facts
   (`plainSummary`), and a point that quotes a passage that is not there is
   left out.

### What the coordinator answers

One screen per project (`reviewScreen`), by how it lines up (`lineUp`):

| The platform has | The call's project | The screen asks |
|---|---|---|
| a proposal, and one part of the project is that same solution (`overlap`) | wider | "is *this part* what the organisation planned?" — yes saves ONE project with both figures, counted once |
| a proposal, and the project has none of it (`different`) | another thing | what goes into the portfolio: both, one, the other, or ask the organisation |
| the organisation but no proposal (`file-only`) | — | whether the project goes into the portfolio |
| no organisation that matches (`unknown-org`) | — | who this is. Never guessed, no answer suggested |

Before those, one screen lists where the application gives two figures for the
same thing (`contradictionsOf`). They are shown, not resolved.

### What changed after the first coordinator used it (28 Dec 2026)

- **Every fixed label is in both languages**: the client's under `callFiles.*`
  in the locale files, the server's in `reviewScreen(…, lang)` and
  `pendingText(lang)`. Text a model wrote or a file holds stays in its language.
  A question is stored under its Portuguese wording (`point`) and shown as `shown`.
- **Each question once.** "Who is this" carries no points to ask; they are on the
  project's own screen. A point that asks who the organisation is gets dropped.
  The project's own answer decides which points are kept, so unticking works.
  Points keep the number the model's list gave them (`n`), so older answers hold.
- **Money for nature-based works nobody named** (`natureUnnamed`) is said on the
  screen, in the table and to the later AI passes. It is not a counted part.
- **A new reading that fails leaves the earlier one in reach**, with its answers.
- **The wording pass runs three at a time** and knows the names matched before.
- **What the organisation said reaches the wording pass** (`platformNotes.ts`):
  its own words, what it tried and turned down, its files, the technical visit.
  Its prompt always asked for contradictions with these; it was never given them.
- **A likely organisation for a name no rule placed** (`guessOrganisations`, one
  small call per application): joined words, numbers spelled out, formal names.
  It is the suggested answer of the "who is this" screen, with its reason. Two
  organisations that fit equally get no suggestion. Nothing is matched by it.

## What the first real application taught (14 Dec 2026)

Five runs on a two-file application (a 285,000-character Word document and a
budget workbook), read with Opus 5.5 in 100 to 140 seconds:

- **A Word file arrives as markdown with its punctuation escaped** (`1\.200`).
  The model copies a passage with or without the escapes. The escapes are
  removed once when the file is loaded (`asCallFile`), and the comparison
  ignores them (`squash`). Before that, one run lost 33 good values.
- **With two files in front of it the model names the wrong file** for a
  passage about one time in ten. Which file a passage is in is therefore found,
  not believed.
- **A budget prices a project twice** — in the organisation's sheet and in the
  workbook, cut differently — and lists subtotals beside their own lines. Parts
  are summed from one file, and a `grupo` line is shown but never summed.
- **An organisation is not always written the way the roster writes it.** The
  string rules then find no match and the screen asks. That is the intended
  behaviour; the answer should be remembered (see below).
- **8,000 output tokens cut two of five readings short.** A sub-project's
  budget runs to thirty lines, each with its passage.

## Storage, routes and the screen

One row per call in `cohort_call_files` (⚠️ new table — `npm run db:push`
before the deploy that carries it): the checked reading, the wording per
project, the answers and the history of every answer given. The files are
`documents` rows under `edital:<callId>`, purpose `edital`. Nothing is written
to an organisation's record, to `cohort.settings` or to the pre-portfolio.

| Route (`/api/cohort/:slug/call-files…`) | What it does |
| --- | --- |
| `GET` | The network's calls: status, files, how many projects, how many screens answered |
| `POST` (multipart `files`, `label` or `callId`) | A new call, or files added to one (same name = newer version). Reading starts at once, in the background |
| `POST /:id/read` | Read again |
| `GET /:id/review` | The screens, built now from the stored reading and the platform as it stands |
| `PUT /:id/answers` | One answer: who, when, kept in the history even when changed later |
| `PUT /:id/corrections` | A correction, a project the reading missed, or an organisation's answer |
| `GET /:id/outcome` | What the answers add up to (`outcomeOf`, pure) |
| `DELETE /:id` | The call, its files, its reading and every answer |

**The outcome is never stored.** It is rebuilt on every read from the reading,
the platform and the answers, so a changed answer changes it at once and
removing the call removes all of it. A row is counted only once a coordinator
confirmed it; "something is off" keeps the row, shows the note and counts
nothing; "ask the organisation first" leaves both sides open and puts the
question on the list to ask. The platform's estimates and what was asked of the
funder are two totals that are never added to each other: a part carrying both
tags is inside both. Nature-based parts the files describe without a price are
named and counted as parts, never estimated.

**A near name is suggested, never matched.** When no organisation matches, the
one whose name is the same or sounds the same word by word (`suggestOrgName`)
is the first, pre-selected answer, with the shared neighbourhood as the reason.
Nothing is lined up or counted until a coordinator confirms it.

**A name answered once is not asked again.** "Who is this" answered with an
organisation of the network is read back from every call of the network
(`aliasesFrom`), so the next application that writes the same name lines up by
itself. An answer in the call at hand always wins over an older one.

**The screen** is `CallFiles.tsx`, in the Projetos view above the board: the
calls, a review one screen at a time (the application's own contradictions
first, then one screen per project, then the organisations the files do not
mention), and under each call the projects by organisation with the list to
ask at the next meeting, printable.

**Tests.** `e2e/call-projects.spec.ts` (pure) and `e2e/call-files.spec.ts`
(routes and screen, with the fake reader: `CBO_FAKE_MODEL=1` reads one plain
layout by string rules, so everything after the model runs for real).
`scripts/call-file-read.ts` runs the real passes over real files by hand and
prints each pass's timings.

## The overview: everything on one page, before any answer

`shared/call-overview.ts` (pure) builds what a coordinator gets as soon as the
files are read: every project with its amount, duration, people, deliverables,
steps, parts, land and what the platform adds, and where the files disagree.
It states what is written and where. It never says which value is right, who
should settle it or in what order to work, and answering the review is not
needed to see it or take it away. Answers and corrections given show up in it.

- `GET …/call-files/:callId/overview?lang=` is the data; `…/overview.xlsx` is a
  workbook (one row per project, then every value with its file and passage);
  `…/overview/print[?project=]` is the page to print, whole or one project.
- **Findings** are arithmetic, no model: a project's stated total against what
  another file's lines add up to for that organisation (`namedMoney`, from the
  part of the file that names it most, two lines at least), an organisation not
  found in a file that prices most of the others, one project with two totals,
  no document for the land.
- The sum is shown as a sum ("as 17 linhas que citam X somam"), never as a
  total somebody wrote. Two projects of one organisation get none: the file
  does not say which line is whose.
- **Details** (`callFileDetails`, pass 2b) are read separately from the
  project, on Sonnet at low effort, so a failure costs the duration and the
  people and never the project. Same rule: the passage is in a file and holds
  every number the text states (`verifyDetails`). A reading made before it
  existed has none, and `detailed: false` says so.
- `promised` and `requirements` come from pass 1: how many projects the
  application plans, and what it asks of each.

### The Projects page

`/orchestrator` has three pages: Encontros, Organizações, Projetos
(`?view=workshops|orgs|projects`). Projetos opens on the applications
(`ApplicationOverviews.tsx`: one card each, a comparison from the second one
on), then says what the page does with the network's own numbers, then three
parts, **Reunir**, **Formar projetos em conjunto** and **Usar e baixar**
(`ProjectsPageParts.tsx`). They are all open to begin with, close in any order
and never wait for one another: how a network works is its own business. The
check of an application is offered, never required; only what was confirmed
goes into the reports, and the card says how many that is.

An open point about the land carries what the organisation answered on the
platform, because that often settles what its application leaves open.

### Everything, to take away

`GET /api/cohort/:slug/projects.zip?lang=pt|en` (`server/services/projectsPackage.ts`)
is the page as one folder, built at the click and stored nowhere: a page saying
what is inside, one workbook (applications, suggested projects, organisations),
the latest report, the suggested projects, a profile per organisation, each
application with what was read and its original files, and one text file for an
AI assistant or another document. It exists so a coordination can work its own
way outside the platform.

- The pages are HTML: the server has no PDF printer. They print to PDF from any
  browser and open in Word.
- Contact emails and phones saved on the platform are never in it. The original
  files are untouched, so they may hold personal data: the first page says so.
- An original that cannot be read back is named on the first page.

## Correcting, adding, recording an answer

Nothing a coordinator decides is final, and nothing left out is out of sight.

- **"Tem algo errado"** opens the project's values on the same screen: change
  the total, the place or a part's amount, take a part out, add one. Saving asks
  for the corrected project to be confirmed.
- **A project the reading missed** is added under the list, and marked.
- **An organisation's answer** is written beside its question, with who and
  when. The question leaves the list to ask; the answer is kept.

All three go through `PUT /:id/corrections` into the call's `answers` (`fix:`,
`add:`, `reply:` keys) and its history. The reading itself never changes:
`projectsOf` puts the corrections on top of it on every read.

**A newer version of a file.** An answer remembers the facts it was given about
(`factsOf`: who, totals, nature-based amounts). Same facts, same answer. Other
facts, or a correction that no longer finds its part (`lostFix`), and only that
screen opens again. When a project comes back under another title, its answers
follow it if the organisation has exactly one project before and after
(`carryAnswers`).

## What the AI reads

One text, built by one function from the CONFIRMED projects
(`shared/call-context.ts`), rebuilt on every use and stored nowhere.

| Who reads it | How |
|---|---|
| Synergy report | Each project, and what they share already counted (same solution, no land document, sum per call). Printed as its own section |
| Pre-portfolio text | In the facts of each joint project |
| Links to the city's plans | In the facts of each organisation |
| The coordinator's export folder | A section of `context.md` |

Every other pass declines it by name in `shared/context-sources.ts`
(`application`).

- **Only confirmed projects.** What is left out is named on the report with the
  reason and a link to the screen that settles it, never to the model.
- **Always "segundo a candidatura ao …", always requested, never granted**, and
  a range where the files disagree.
- **The amounts requested are in every text** (decided 15 Dec 2026). The model
  is asked; `missingAsk` adds the sentence for whoever it left out. Live, one
  text in three had.
- **`badCallClaim` refuses** a sentence that credits the wrong organisation,
  turns the request into a grant, or states an amount nobody read. A rounded
  figure passes ("R$ 812 mil"): an exact match dropped three good sentences.
- **Land** is said by kind and whether a document was shown, never whose family
  it belongs to.
- **Nature-based money nobody named** ("pequenas intervenções… SbN") is not a
  nature-based part (`isGenericLine`).

⚠️ **Organisations see none of it** (decided 15 Dec 2026). `GET /api/cbo/:id`
hands a session whole to the organisation's page, so plan links written with an
application in view are kept in `cohort.settings.callPlanLinks`, not on the
session; and `buildContextMarkdown` carries it only when the coordinator's
export route passes `callNotes`.

**Out of date.** A report keeps a mark per project (`callCross().marks`). When
an answer changes, the panel says how many projects changed; nothing reruns by
itself. On the board the same change shows in the existing "mudaram desde a
geração" line.

On the pre-portfolio, board and print, each confirmed project is a marked line
under its organisation, outside the total.

## Not built yet

- Saying what each stated total covers before calling two of them a
  contradiction (a sheet's total and a workbook's may differ in scope).
- A measured score against a hand reading, repeated. On the first real
  application the nature-based parts and their prices were the same in five
  runs; the number of OTHER budget lines listed varied from 13 to 40, which is
  why nothing shown sums them (totals come from the files' stated totals).
- Whether a smaller slice of the files per project reads as well.
- A reading survives a restart only as "failed" (read again by hand).

⚠️ This repository is public. No real application, organisation or figure goes
into it — in code, tests, fixtures or this file.
