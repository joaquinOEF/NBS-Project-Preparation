// ============================================================================
// WHAT EVERY MODEL PASS IS ALLOWED TO FORGET — and what it has to declare
// ============================================================================
// JVP, 2026-09-03:
//
//   "every time we are either creating a concept note or creating the synergy
//    report or trying to parse what the community has shared in order to
//    process it with an LM, we should always try to use as much context as
//    possible. They have shared it — images, files, data, all the fields. The
//    main idea is not just to get verbatim what they share. It's to help them
//    process what they know into something useful, as a consultant."
//
// The failure this file exists to end is not a bug. It is a SILENCE: a pass
// that never consumes a source nobody remembered it could have. Silence leaves
// no stack trace, no failing test and no angry user — the output is merely
// thinner than it could have been, and thinner in a way only someone holding
// the whole record can see. Four of five passes were in that state when this
// was written, including the one whose job is to find what a cohort has in
// common.
//
// So: DECLINING A SOURCE IS LEGITIMATE. FORGETTING ONE IS NOT.
//
// Every (pass × source) pair carries one of three states, and the test in
// e2e/context-first.spec.ts fails on any pair that carries none. Adding a
// source to the catalogue below therefore forces every pass to say something
// about it — which is the whole mechanism.
//
// See docs/context-first.md.
// ============================================================================

/** Everything an organisation has given us, or that we hold about it. */
export const CONTEXT_SOURCES = {
  fields: 'the structured record — every field of every section',
  ownWords: 'their own sentences, verbatim: site_story, why here, the baseline',
  transcript: 'the chat itself — what they said that no field captured',
  docSummary: 'the 280-character summary of an uploaded document',
  docFullText: 'the full extracted text of an uploaded document',
  photos: 'the site photographs they walked out and took',
  geo: 'the map layer: coordinates, drawn footprint, bairro risk percentiles',
  fichas: 'the 27 solution fichas — mechanism, cost, approvals, upkeep',
  evidence: 'the benefit figures and the scale reference volumes',
  knowledge: 'the knowledge slice: approval routes and their timings, and the funding landscape from the 26 Aug workshop',
  cohort: 'what the other organisations in this cohort are doing',
  artefacts: 'what earlier passes produced — the dossier, roadmap, concept note',
  city: "the city's own plans and maps — the PLAC and its 30 actions, the 2025 Plano Diretor, Regenera Dilúvio, Centro+4D, what SMAMUS's map layers say at the marked site (knowledge/porto-alegre/city, `npm run city:import`), and the city's climate context where it bears on that site (knowledge/porto-alegre/census-2022/exposure.json, shared/city-climate-context.ts)",
  visit: "the coordination's technical visit — the solution and size it recommends (`_visit_json`), what it saw on the ground (`technical_note`) and the files it attached (documents marked `visita_tecnica`), always attributed to the coordination, never to the organisation",
  application: "what a funding application says of its project — read from a call's files, confirmed by the coordination (shared/call-context.ts), always attributed to the application and its amounts always as asked for",
} as const;

export type ContextSource = keyof typeof CONTEXT_SOURCES;

export type SourceUse =
  /** Consumed by this pass today. */
  | { state: 'uses' }
  /**
   * Deliberately not consumed, with the reason. A refusal is a design
   * decision and reads as one; the reason is what makes it reviewable.
   */
  | { state: 'declines'; because: string }
  /**
   * Should be consumed and is not. Named, so it is a backlog item rather than
   * a silence — and so the count is visible every time the suite runs.
   */
  | { state: 'missing'; because: string };

export interface ModelPass {
  id: string;
  /** What it is for, in one line. */
  purpose: string;
  file: string;
  sources: Record<ContextSource, SourceUse>;
}

const uses: SourceUse = { state: 'uses' };
/** The city path has no organisation in it — nobody speaks, uploads or photographs. */
const CITY_SIDE: SourceUse = {
  state: 'declines',
  because: 'the city flow has no community organisation in it: nobody speaks, uploads a document or photographs a site, so this source does not exist on that path',
};
const no = (because: string): SourceUse => ({ state: 'declines', because });
const gap = (because: string): SourceUse => ({ state: 'missing', because });

/**
 * ⚠️ Filled from a real audit on 2026-09-03, not from intent. Where a row says
 * `missing`, the pass genuinely does not read that source today.
 */
export const MODEL_PASSES: ModelPass[] = [
  {
    id: 'w3Advisor',
    purpose: 'reads everything an organisation has ever told us, and proposes drafts, questions and a shortlist',
    file: 'server/services/w3Advisor.ts',
    sources: {
      application: no('the organisation sees nothing from a call\'s files for now (decided 15 Dec 2026): what an application says would reach its own screen through this pass'),
      fields: uses,
      ownWords: uses,
      transcript: uses,
      docSummary: uses,
      docFullText: uses,
      photos: uses,
      geo: uses,
      fichas: uses,
      evidence: no('it selects and observes; it never produces a number — the benefit figures are computed'),
      // ⚠️ Both routes and all eight funding paths, handed over whole — the
      // funding side matched against THIS organisation, because eligibility is
      // a fact about it. A gap is only a real gap against what a body actually
      // requires: "a SMP analisa em 30 dias e ninguém começou o pedido" is one,
      // "seria bom ter mais informação" is not. The pass may state what a funder
      // requires and how long a body takes; it may not promise either.
      knowledge: uses,
      // ⚠️ As COUNTS, through an allowlist — no names, no quotes, no peer's
      // site or verdict. "Três outras organizações precisam do mesmo estudo" is
      // the advice; who they are is the coordination's business and lives in
      // the synergy report. See server/services/cohortContext.ts.
      cohort: uses,
      artefacts: no('it runs BEFORE the dossier and the note exist'),
      city: uses,
      // Its reading (`technical_note`) through the record, the attached files as documents labelled as the coordination's — and it runs again when a visit file arrives (cboAgent `rereadFiles`), so its observations reach the concept note and the pre-note.
      visit: uses,
    },
  },
  {
    id: 'w3DocumentReader',
    purpose: 'reads the files an organisation sent for what they say about each solution and the place — quoted notes set beside the deterministic test card',
    file: 'server/services/w3DocumentReader.ts',
    sources: {
      application: no('it reads the files the organisation shared for its own card; a call\'s files are the coordination\'s and stay out of what the organisation sees'),
      fields: uses,
      ownWords: uses,
      transcript: no('its only job is what the FILES say; what was said in the chat is already in the record the card is computed from'),
      docSummary: no('it reads the full text — a note must quote a literal passage, and a summary is our words, not theirs'),
      docFullText: uses,
      photos: no('a note must rest on a quotable passage; a photograph has none, and the advisor already looks at them'),
      geo: no('the verdict and the site fit already carry the geography; this pass adds only what the files say'),
      fichas: uses,
      evidence: no('it never produces a number — it may only repeat one that is inside the passage it quotes'),
      knowledge: no('approval routes and funding are the advisor\'s reading; a note is about the files and nothing else'),
      cohort: no('it reads one organisation\'s own files; nothing from another record may reach a card'),
      artefacts: no('it runs BEFORE the comparison and the note exist, and feeds them'),
      city: no('it reads one organisation\'s own files; the city\'s documents are not theirs and must not be confused with what they sent'),
      // The visit's attachments are read FIRST (a technician's report must not lose its place to a sixth long PDF) and headed as the coordination's; a new one triggers a fresh read (`rereadFiles`).
      visit: uses,
    },
  },
  {
    id: 'familiaRanker',
    purpose: 'ranks the NBS famílias for a site, in Encontro 2',
    file: 'server/services/familiaRanker.ts',
    sources: {
      application: no('the organisation sees nothing from a call\'s files for now (decided 15 Dec 2026): what an application says would reach its own screen through this pass'),
      fields: uses,
      ownWords: uses,
      // ⚠️ Closed together, because they were one gap wearing three hats: this
      // pass read a 600-character excerpt of `summary || fullText` and nothing
      // of the chat. It now reads the summary AND up to 2 000 characters of the
      // text — a Teia Sprint proposal names the intervention outright — plus the
      // last ten things they typed or recorded. Re-measured at 13.4–15.6 s
      // against a 25 s cap, because this is the one pass an organisation waits on.
      transcript: uses,
      docSummary: uses,
      docFullText: uses,
      photos: uses,
      geo: uses,
      fichas: uses,
      evidence: no('it ranks famílias, not solutions; no figure applies yet'),
      knowledge: no('approval routes do not bear on which família fits a site'),
      cohort: no('a ranking that depended on the cohort would move under an organisation for reasons it cannot see'),
      artefacts: no('nothing has been produced yet at Encontro 2'),
      city: uses,
      visit: no('it ranks the famílias in Encontro 2, before Encontro 3 has run — there is no visit yet to read'),
    },
  },
  {
    id: 'w3Dig',
    purpose: 'writes the questions this organisation should be asked, from what it has already shared',
    file: 'server/services/w3Dig.ts',
    sources: {
      application: no('the organisation sees nothing from a call\'s files for now (decided 15 Dec 2026): what an application says would reach its own screen through this pass'),
      fields: uses,
      ownWords: uses,
      transcript: uses,
      docSummary: uses,
      docFullText: uses,
      photos: uses,
      geo: uses,
      fichas: uses,
      evidence: no('it asks; it never states a figure, and a question carrying a number nobody said is rejected outright'),
      knowledge: no('a question about a funding rule is a question for us, not for them — they know their place, not the decree'),
      cohort: no('what another organisation was asked is not a reason to ask this one; the question has to come from THEIR record'),
      artefacts: uses,
      city: uses,
      visit: no('it writes questions inside Encontro 3, and the visit happens after Encontro 3 closes; what the visit adds reaches the record through the advisor and the reader, which run again when it does'),
    },
  },
  {
    id: 'w3DigFollowUp',
    purpose: 'reads the answers just given and follows up on the one or two that opened something',
    file: 'server/services/w3Dig.ts',
    sources: {
      application: no('the organisation sees nothing from a call\'s files for now (decided 15 Dec 2026): what an application says would reach its own screen through this pass'),
      fields: uses,
      ownWords: uses,
      transcript: uses,
      docSummary: uses,
      docFullText: uses,
      photos: no('it is the ANSWERS that decide a follow-up, and this round is closest to the room — the images cost latency it cannot spend'),
      geo: uses,
      fichas: uses,
      evidence: no('it asks and never states: a question carrying a figure nobody said is rejected before it reaches anyone'),
      knowledge: no('a question about a funding rule or a decree is a question for us to answer, not one to put to people who know their place and not the legislation'),
      cohort: no('what another organisation was asked is not a reason to ask this one — a follow-up has to come from the answer just given'),
      artefacts: uses,
      city: uses,
      visit: no('it follows up answers given in the Encontro 3 room; the visit comes after that room has closed'),
    },
  },
  {
    id: 'conceptNoteAuthor',
    purpose: 'writes three sections of the concept note',
    file: 'server/services/conceptNoteAuthor.ts',
    sources: {
      application: no('the note is the organisation\'s own document, and it sees nothing from a call\'s files for now (decided 15 Dec 2026)'),
      fields: uses,
      ownWords: uses,
      geo: uses,
      fichas: uses,
      evidence: uses,
      knowledge: uses,
      // ⚠️ The rule that keeps this pass auditable, stated as a refusal.
      transcript: no('it receives the FACT BASE and never raw state — a fact absent from conceptNoteFacts() cannot reach the page, which is what stops an invented figure in a funder document'),
      // ⚠️ Reached PRE-DIGESTED, which is the architecture rather than a
      // shortcut: the advisor reads the images and the full text and emits
      // one-sentence observations carrying what each was based on. Those are
      // facts with a source, so they enter the fact base and pass the same
      // guards — and the writing pass still sees only facts. Handing it the
      // images directly would widen the reach and lose the guarantee, because
      // the number guard cannot catch an invented noun.
      docSummary: uses,
      docFullText: uses,
      photos: uses,
      // ⚠️ As COUNTS, through the same allowlist the advisor uses — the lines
      // arrive from cohortContext.ts already de-identified, and the fact base
      // passes them through untouched. Section 9 states them under a citation
      // that says so out loud, so a reader knows the count was made without
      // identifying anybody. See docs/context-first.md.
      cohort: uses,
      artefacts: uses,
      city: uses,
      // `technical_note` enters the fact base labelled as the coordination's (concept-note.ts COORDINATION_FIELDS); the attached files arrive pre-digested as the advisor's observations, and both documents are rewritten when a visit file arrives.
      visit: uses,
    },
  },
  {
    id: 'synergyReport',
    purpose: 'finds what a cohort has in common and where organisations should be introduced',
    file: 'server/services/synergyReport.ts',
    // Since 2026-11 it also reads what the COORDINATION adds about the network
    // (docs/synergy-outside-documents.md) — not one of the twelve sources below,
    // which are all an organisation's. It arrives the way this registry asks a
    // document to arrive: a confirmed table PRE-COUNTED by
    // shared/network-solutions.ts, any other file as text marked as data.
    sources: {
      application: uses,
      fields: uses,
      // ⚠️ "uses" IS PER SOURCE, NOT PER FIELD — and that is how this one went
      // half-empty for a fortnight. `ownWords` was declared and honestly so:
      // the pass read site_story, why-here and the baseline. It did not read the
      // DIG — three questions written for that organisation and answered in the
      // room — because SynergyFacts was written before the dig existed and
      // nobody had to declare anything to leave it out. Those answers reached
      // the organisation's own document (field-destiny proves that) and stopped
      // there, so the pass whose job is finding what a cohort has in common
      // could see "alagamento" and never "a escola está sem zelador desde 2023,
      // quem desentope somos nós". Closed 2026-09-07, together with the drawn
      // area and the decisive detail.
      ownWords: uses,
      geo: uses,
      fichas: uses,
      cohort: uses,
      docSummary: uses,
      transcript: no('eighteen transcripts is not a context that fits, and the fields plus their own words carry the substance'),
      evidence: no('it groups organisations; it states no impact figure'),
      // ⚠️ The three that make this pass thinner than the record it reads.
      // ⚠️ It was handed `docPreview.filenames` — names, no summary, no text —
      // while its own prompt asks it to notice two organisations proposing the
      // same thing. Now the documents themselves, truncated per document.
      docFullText: uses,
      knowledge: uses,
      artefacts: uses,
      city: uses,
      // The visit's recommendation, the coordination's reading and the attached files (labelled), per organisation.
      visit: uses,
      // ⚠️ PRE-DIGESTED, never the images themselves. Handing eight
      // organisations' photographs to one cross-organisation call would widen
      // the reach and lose the provenance; the advisor already wrote one-sentence
      // observations from them, each naming what it was based on, and only those
      // that name a photograph are carried through. Same architecture as the
      // concept note's observations, for the same reason.
      photos: uses,
    },
  },
  {
    id: 'projectNarrative',
    purpose: "the pre-portfolio's page for one collective project: a name, why these organisations go together, what they do better together, what to watch",
    file: 'server/services/projectNarrative.ts',
    // Also reads, per organisation, the coordination's note from its confirmed
    // table (docs/synergy-outside-documents.md) — the coordination's, not one of
    // the organisation's twelve sources, and attributed as such in the facts.
    sources: {
      application: uses,
      // The pre-notes ARE the record, already digested: problem with their
      // story quoted, solution and size, impact, indicators, the budget rows,
      // partners and approvals, open items — one block per organisation.
      fields: uses,
      ownWords: uses,
      transcript: no("each pre-note already carries what the encontros captured from the conversation — the notes, the closing observations, the questions written for each organisation; several organisations' transcripts in one call would bury the page's facts"),
      // Pre-digested through the pre-note: the verified quotes the document
      // reader took from their files, each with its filename.
      docSummary: uses,
      docFullText: uses,
      // Pre-digested too: the advisor's observations from the photographs, each
      // naming what it was based on, reach the pre-note — never the images.
      photos: uses,
      geo: uses,
      fichas: uses,
      evidence: uses,
      knowledge: no("approvals come through each pre-note's 'precisa dizer sim'; the funding landscape is the next phase's, with Coalizão and BWB"),
      cohort: uses,
      artefacts: uses,
      city: uses,
      // Through each pre-note: the solution "indicada na visita técnica" and its size, the coordination's reading, the reader's notes from the visit files, and "sem visita técnica" when there was none.
      visit: uses,
    },
  },
  {
    id: 'orgReader',
    purpose: 'reads once everything an organisation told us and picks, with exact quotes, what happens in the place, land, upkeep, public bodies, who is affected and what to watch for',
    file: 'server/services/orgReader.ts',
    sources: {
      fields: uses,
      ownWords: uses,
      transcript: uses,
      docSummary: no('the full text of the same files is read'),
      docFullText: uses,
      photos: no('it picks what people said; a photograph has no sentence to quote, and what was seen in it is already on the record it receives'),
      geo: no('the official maps are read by code at the point and shown beside this, never mixed with what people told'),
      fichas: no('it reports what was said, not what a solution needs'),
      evidence: no('it reports what was said, not what a solution achieves'),
      knowledge: no('it reports what was said; approval routes come from the pre-note'),
      cohort: no('one organisation at a time: what another one said must never appear as theirs'),
      artefacts: no('it reads the sources themselves, not what earlier passes made of them'),
      city: no("the plans' passages come from planLinks, checked against the plans"),
      visit: uses,
      application: no('what an application says is shown apart and attributed to it; read here it would pass as something the organisation said'),
    },
  },
  {
    id: 'oppThemes',
    purpose: 'says for which themes of a fixed list each group looks for money (Find opportunities)',
    file: 'server/services/opportunityFinder.ts',
    sources: {
      fields: uses, ownWords: uses,
      transcript: no('through the reading of each organisation (orgReader), which read all of it and kept what stands'),
      docSummary: no('through the reading of each organisation, which read the full text'),
      docFullText: no('through the reading of each organisation, which read the full text'),
      photos: no('what was seen in a photograph is already on the record it receives'),
      geo: no('a funder asks who the group is and what it wants; the official maps come in when the request is written'),
      fichas: no('it compares with what a funder pays for, not with what a solution needs'),
      evidence: no('it compares with what a funder pays for, not with what a solution achieves'),
      knowledge: no('the funding landscape there is of August 2026; what is open today is read on the funder\'s own page'),
      artefacts: no('it reads what the groups said, not what earlier passes wrote about them'),
      city: no('city plans do not decide who a funder accepts; the city\'s name and official biome are given as facts'),
      cohort: uses, visit: no('a visit says what to build, not what the group wants money for; its solution counts once the group confirmed it'),
      application: uses,
    },
  },
  {
    id: 'oppSearch',
    purpose: 'searches the web for open funding calls on a theme of the list, in the city',
    file: 'server/services/opportunityFinder.ts',
    sources: {
      fields: no('it is on the open web: it sees a theme from a fixed list and the city, so nothing a group said can leave'),
      ownWords: no('it is on the open web: it sees a theme from a fixed list and the city, so nothing a group said can leave'),
      transcript: no('it is on the open web: it sees a theme from a fixed list and the city, so nothing a group said can leave'),
      docSummary: no('it is on the open web: it sees a theme from a fixed list and the city, so nothing a group said can leave'),
      docFullText: no('it is on the open web: it sees a theme from a fixed list and the city, so nothing a group said can leave'),
      photos: no('it is on the open web: it sees a theme from a fixed list and the city, so nothing a group said can leave'),
      geo: no('it is on the open web: it sees a theme from a fixed list and the city, so nothing a group said can leave'),
      fichas: no('it is on the open web: it sees a theme from a fixed list and the city, so nothing a group said can leave'),
      evidence: no('it is on the open web: it sees a theme from a fixed list and the city, so nothing a group said can leave'),
      knowledge: no('it is on the open web: it sees a theme from a fixed list and the city, so nothing a group said can leave'),
      cohort: no('it is on the open web: it sees a theme from a fixed list and the city, so nothing a group said can leave'),
      artefacts: no('it is on the open web: it sees a theme from a fixed list and the city, so nothing a group said can leave'),
      city: no('it is on the open web: it sees a theme from a fixed list and the city, so nothing a group said can leave'),
      visit: no('it is on the open web: it sees a theme from a fixed list and the city, so nothing a group said can leave'),
      application: no('it is on the open web: it sees a theme from a fixed list and the city, so nothing a group said can leave'),
    },
  },
  {
    id: 'oppCall',
    purpose: 'reads one funder\'s page and rules, each part with its passage, and a second time for the rules that were missed',
    file: 'server/services/opportunityFinder.ts',
    sources: {
      fields: no('it reads what the funder says, before anybody is compared with it'),
      ownWords: no('it reads what the funder says, before anybody is compared with it'),
      transcript: no('it reads what the funder says, before anybody is compared with it'),
      docSummary: no('it reads what the funder says, before anybody is compared with it'),
      docFullText: no('it reads what the funder says, before anybody is compared with it'),
      photos: no('it reads what the funder says, before anybody is compared with it'),
      geo: no('it reads what the funder says, before anybody is compared with it'),
      fichas: no('it reads what the funder says, before anybody is compared with it'),
      evidence: no('it reads what the funder says, before anybody is compared with it'),
      knowledge: no('it reads what the funder says, before anybody is compared with it'),
      cohort: no('it reads what the funder says, before anybody is compared with it'),
      artefacts: no('it reads what the funder says, before anybody is compared with it'),
      city: no('it reads what the funder says, before anybody is compared with it'),
      visit: no('it reads what the funder says, before anybody is compared with it'),
      application: no('it reads what the funder says, before anybody is compared with it'),
    },
  },
  {
    id: 'oppMatch',
    purpose: 'compares one funding call with every group, rule by rule, and a second time to take away what does not hold',
    file: 'server/services/opportunityFinder.ts',
    sources: {
      fields: uses, ownWords: uses,
      transcript: no('through the reading of each organisation (orgReader), which read all of it and kept what stands'),
      docSummary: no('through the reading of each organisation, which read the full text'),
      docFullText: no('through the reading of each organisation, which read the full text'),
      photos: no('what was seen in a photograph is already on the record it receives'),
      geo: no('a funder asks who the group is and what it wants; the official maps come in when the request is written'),
      fichas: no('it compares with what a funder pays for, not with what a solution needs'),
      evidence: no('it compares with what a funder pays for, not with what a solution achieves'),
      knowledge: no('the funding landscape there is of August 2026; what is open today is read on the funder\'s own page'),
      artefacts: no('it reads what the groups said, not what earlier passes wrote about them'),
      city: no('city plans do not decide who a funder accepts; the city\'s name and official biome are given as facts'),
      cohort: uses, visit: no('a visit says what to build, not what the group wants money for; its solution counts once the group confirmed it'),
      application: uses,
    },
  },
  {
    id: 'planLinks',
    purpose: "reads one organisation's pre-note against the city's plans and initiatives and names where it connects, each with a literal passage",
    file: 'server/services/planLinks.ts',
    sources: {
      application: uses,
      fields: uses,
      ownWords: uses,
      geo: uses,
      fichas: uses,
      // The plan corpus (knowledge/porto-alegre/plans + the desk research) IS
      // the knowledge this pass exists to read.
      knowledge: uses,
      artefacts: uses,
      city: uses,
      // Through the pre-note, as for the narrative: the visit's solution and size, its reading and the notes from its files.
      visit: uses,
      transcript: no('the pre-note already carries what the encontros captured; the comparison is against plans, not conversation'),
      // Pre-digested through the pre-note: the verified quotes the document
      // reader took from their files, each with its filename.
      docSummary: uses,
      docFullText: uses,
      // Pre-digested too: the advisor's observations from the photographs, each
      // naming what it was based on, reach the pre-note — never the images.
      photos: uses,
      evidence: no('it names connections; the figures it may repeat are the pre-note\'s own, and a number from anywhere else is refused'),
      cohort: no('per organisation by design (layer 1): the project card makes the union, so a card moved between projects never re-runs this'),
    },
  },
  {
    id: 'callFileFind',
    purpose: "lists the projects a funding call's files describe, by organisation and title, so each can be read on its own (docs/call-files.md)",
    file: 'server/services/callFileReader.ts',
    sources: {
      application: no('this is the pass that reads the application itself; the confirmed projects are what comes out at the end'),
      fields: no("reads an application the coordination uploaded, not an organisation's record: the platform's side is brought in afterwards by a function (lineUp), so a reading can never be bent towards what the platform already says"),
      ownWords: no("reads an application the coordination uploaded, not an organisation's record: the platform's side is brought in afterwards by a function (lineUp), so a reading can never be bent towards what the platform already says"),
      geo: no("reads an application the coordination uploaded, not an organisation's record: the platform's side is brought in afterwards by a function (lineUp), so a reading can never be bent towards what the platform already says"),
      fichas: no("reads an application the coordination uploaded, not an organisation's record: the platform's side is brought in afterwards by a function (lineUp), so a reading can never be bent towards what the platform already says"),
      knowledge: no("reads an application the coordination uploaded, not an organisation's record: the platform's side is brought in afterwards by a function (lineUp), so a reading can never be bent towards what the platform already says"),
      artefacts: no("reads an application the coordination uploaded, not an organisation's record: the platform's side is brought in afterwards by a function (lineUp), so a reading can never be bent towards what the platform already says"),
      city: no("reads an application the coordination uploaded, not an organisation's record: the platform's side is brought in afterwards by a function (lineUp), so a reading can never be bent towards what the platform already says"),
      visit: no("reads an application the coordination uploaded, not an organisation's record: the platform's side is brought in afterwards by a function (lineUp), so a reading can never be bent towards what the platform already says"),
      transcript: no("reads an application the coordination uploaded, not an organisation's record: the platform's side is brought in afterwards by a function (lineUp), so a reading can never be bent towards what the platform already says"),
      docSummary: no('the whole text is read; a summary would drop the organisation a project belongs to'),
      docFullText: uses,
      photos: no("reads an application the coordination uploaded, not an organisation's record: the platform's side is brought in afterwards by a function (lineUp), so a reading can never be bent towards what the platform already says"),
      evidence: no("reads an application the coordination uploaded, not an organisation's record: the platform's side is brought in afterwards by a function (lineUp), so a reading can never be bent towards what the platform already says"),
      cohort: no("reads an application the coordination uploaded, not an organisation's record: the platform's side is brought in afterwards by a function (lineUp), so a reading can never be bent towards what the platform already says"),
    },
  },
  {
    id: 'callFileRead',
    purpose: "reads one project out of a funding call's files into fields — organisation, totals, parts with their kind and price — every value with the literal passage it came from, checked by shared/call-projects.ts",
    file: 'server/services/callFileReader.ts',
    sources: {
      application: no('this is the pass that reads the application itself; what was confirmed before must not colour a new reading'),
      fields: no("reads an application the coordination uploaded, not an organisation's record: the platform's side is brought in afterwards by a function (lineUp), so a reading can never be bent towards what the platform already says"),
      ownWords: no("reads an application the coordination uploaded, not an organisation's record: the platform's side is brought in afterwards by a function (lineUp), so a reading can never be bent towards what the platform already says"),
      geo: no("reads an application the coordination uploaded, not an organisation's record: the platform's side is brought in afterwards by a function (lineUp), so a reading can never be bent towards what the platform already says"),
      fichas: no("reads an application the coordination uploaded, not an organisation's record: the platform's side is brought in afterwards by a function (lineUp), so a reading can never be bent towards what the platform already says"),
      knowledge: no('the catalogue solution a part is comes from string rules (matchSolutionName) after the reading, not from the model'),
      artefacts: no("reads an application the coordination uploaded, not an organisation's record: the platform's side is brought in afterwards by a function (lineUp), so a reading can never be bent towards what the platform already says"),
      city: no("reads an application the coordination uploaded, not an organisation's record: the platform's side is brought in afterwards by a function (lineUp), so a reading can never be bent towards what the platform already says"),
      visit: no("reads an application the coordination uploaded, not an organisation's record: the platform's side is brought in afterwards by a function (lineUp), so a reading can never be bent towards what the platform already says"),
      transcript: no("reads an application the coordination uploaded, not an organisation's record: the platform's side is brought in afterwards by a function (lineUp), so a reading can never be bent towards what the platform already says"),
      docSummary: no('a value must quote the file itself; a summary has no passage to check against'),
      docFullText: uses,
      photos: no("reads an application the coordination uploaded, not an organisation's record: the platform's side is brought in afterwards by a function (lineUp), so a reading can never be bent towards what the platform already says"),
      evidence: no("reads an application the coordination uploaded, not an organisation's record: the platform's side is brought in afterwards by a function (lineUp), so a reading can never be bent towards what the platform already says"),
      cohort: no("reads an application the coordination uploaded, not an organisation's record: the platform's side is brought in afterwards by a function (lineUp), so a reading can never be bent towards what the platform already says"),
    },
  },
  {
    id: 'callFileDetails',
    purpose: "reads how long one project of an application lasts, for whom, what it delivers and in which steps, each with its literal passage (shared/call-projects.ts → verifyDetails)",
    file: 'server/services/callFileReader.ts',
    sources: {
      application: no('this is the pass that reads the application itself; what was confirmed before must not colour a new reading'),
      fields: no("reads an application the coordination uploaded, not an organisation's record: the platform's side is brought in afterwards by a function (lineUp), so a reading can never be bent towards what the platform already says"),
      ownWords: no("reads an application the coordination uploaded, not an organisation's record: the platform's side is brought in afterwards by a function (lineUp), so a reading can never be bent towards what the platform already says"),
      geo: no("reads an application the coordination uploaded, not an organisation's record: the platform's side is brought in afterwards by a function (lineUp), so a reading can never be bent towards what the platform already says"),
      fichas: no("reads an application the coordination uploaded, not an organisation's record: the platform's side is brought in afterwards by a function (lineUp), so a reading can never be bent towards what the platform already says"),
      knowledge: no('it copies what is written about one project; there is nothing of the catalogue in a duration or a head count'),
      artefacts: no("reads an application the coordination uploaded, not an organisation's record: the platform's side is brought in afterwards by a function (lineUp), so a reading can never be bent towards what the platform already says"),
      city: no("reads an application the coordination uploaded, not an organisation's record: the platform's side is brought in afterwards by a function (lineUp), so a reading can never be bent towards what the platform already says"),
      visit: no("reads an application the coordination uploaded, not an organisation's record: the platform's side is brought in afterwards by a function (lineUp), so a reading can never be bent towards what the platform already says"),
      transcript: no("reads an application the coordination uploaded, not an organisation's record: the platform's side is brought in afterwards by a function (lineUp), so a reading can never be bent towards what the platform already says"),
      docSummary: no('a value must quote the file itself; a summary has no passage to check against'),
      docFullText: uses,
      photos: no("reads an application the coordination uploaded, not an organisation's record: the platform's side is brought in afterwards by a function (lineUp), so a reading can never be bent towards what the platform already says"),
      evidence: no("reads an application the coordination uploaded, not an organisation's record: the platform's side is brought in afterwards by a function (lineUp), so a reading can never be bent towards what the platform already says"),
      cohort: no("reads an application the coordination uploaded, not an organisation's record: the platform's side is brought in afterwards by a function (lineUp), so a reading can never be bent towards what the platform already says"),
    },
  },
  {
    id: 'callFileWho',
    purpose: "suggests which organisation of the network a name written in an application probably is, with a reason, when no string rule can tell",
    file: 'server/services/callFileReader.ts',
    sources: {
      application: no('it compares names: the network’s roster with its neighbourhoods, places and solutions is all that says whether two names are one organisation'),
      fields: no('it compares names: the network’s roster with its neighbourhoods, places and solutions is all that says whether two names are one organisation'),
      ownWords: no('it compares names: the network’s roster with its neighbourhoods, places and solutions is all that says whether two names are one organisation'),
      geo: no('it compares names: the network’s roster with its neighbourhoods, places and solutions is all that says whether two names are one organisation'),
      fichas: no('it compares names: the network’s roster with its neighbourhoods, places and solutions is all that says whether two names are one organisation'),
      knowledge: no('it compares names: the network’s roster with its neighbourhoods, places and solutions is all that says whether two names are one organisation'),
      artefacts: uses,
      city: no('it compares names: the network’s roster with its neighbourhoods, places and solutions is all that says whether two names are one organisation'),
      visit: no('it compares names: the network’s roster with its neighbourhoods, places and solutions is all that says whether two names are one organisation'),
      transcript: no('it compares names: the network’s roster with its neighbourhoods, places and solutions is all that says whether two names are one organisation'),
      docSummary: no('it compares names: the network’s roster with its neighbourhoods, places and solutions is all that says whether two names are one organisation'),
      docFullText: no('it compares names: the network’s roster with its neighbourhoods, places and solutions is all that says whether two names are one organisation'),
      photos: no('it compares names: the network’s roster with its neighbourhoods, places and solutions is all that says whether two names are one organisation'),
      evidence: no('it compares names: the network’s roster with its neighbourhoods, places and solutions is all that says whether two names are one organisation'),
      cohort: uses,
    },
  },
  {
    id: 'callFileWords',
    purpose: "words one review screen: two sentences a coordinator recognises the organisation by, and the points only the organisation can answer, from the checked reading and the platform's proposal",
    file: 'server/services/callFileReader.ts',
    sources: {
      application: no('it words one project for the review, before anybody confirmed it; a confirmed one has nothing left to word'),
      fields: uses,
      // Added 28 Dec 2026: the prompt asks for what the organisation said it does not want, and nothing here told it.
      ownWords: uses,
      geo: no("reads an application the coordination uploaded, not an organisation's record: the platform's side is brought in afterwards by a function (lineUp), so a reading can never be bent towards what the platform already says"),
      fichas: no("reads an application the coordination uploaded, not an organisation's record: the platform's side is brought in afterwards by a function (lineUp), so a reading can never be bent towards what the platform already says"),
      knowledge: no("reads an application the coordination uploaded, not an organisation's record: the platform's side is brought in afterwards by a function (lineUp), so a reading can never be bent towards what the platform already says"),
      artefacts: uses,
      city: no("reads an application the coordination uploaded, not an organisation's record: the platform's side is brought in afterwards by a function (lineUp), so a reading can never be bent towards what the platform already says"),
      visit: uses,
      transcript: no("reads an application the coordination uploaded, not an organisation's record: the platform's side is brought in afterwards by a function (lineUp), so a reading can never be bent towards what the platform already says"),
      docSummary: no('it is handed the excerpts the project was read from, so a point to ask can quote them'),
      docFullText: uses,
      photos: no("reads an application the coordination uploaded, not an organisation's record: the platform's side is brought in afterwards by a function (lineUp), so a reading can never be bent towards what the platform already says"),
      evidence: no('it states no figure of its own: an amount that is not in the checked reading or on the platform is refused (inventsNumber)'),
      cohort: no('one project of one organisation per screen: what the organisations share is the synergy report’s question, not this one'),
    },
  },
  {
    id: 'projectChat',
    purpose: "a project's shared session — several organisations in one chat, opened on every member's record (docs/projects.md)",
    file: 'server/services/projectContext.ts',
    sources: {
      application: no('the joint conversation is open to the organisations, and they see nothing from a call\'s files for now (decided 15 Dec 2026)'),
      // Every member's full record, one block per organisation, each fact
      // attributed to the organisation it came from (buildProjectContext).
      fields: uses,
      ownWords: uses,
      transcript: uses,
      docSummary: uses,
      docFullText: uses,
      photos: no('the photographs belong to one organisation each and reach the room pre-digested through its own record (the observations the advisor wrote); the shared session never sees an image'),
      geo: uses,
      fichas: uses,
      evidence: no('it reads and compares what each organisation already tested; the figures on those cards were computed then, and the session does not produce a number of its own'),
      knowledge: no('the approval routes and the funding landscape were already matched against each organisation in its own Encontro 3; the session cites those verdicts rather than re-deriving them for a group that has not chosen a solution yet'),
      // The members ARE the cohort slice here — named, with their records,
      // because they are in the same room by the coordination's choice.
      cohort: uses,
      artefacts: uses,
      city: uses,
      // Each member's record carries the reading; the bundle prints every file's text with its purpose, so a visit report reads as the coordination's.
      visit: uses,
    },
  },
  {
    id: 'e3SimPlayer',
    purpose: "staging only — plays a copied organisation through Encontro 3 so the pre-note and the pre-portfolio can be tried on real records (server/services/e3Simulator.ts)",
    file: 'server/services/e3Simulator.ts',
    sources: {
      application: no('it plays an organisation in a rehearsal, and an organisation does not see what the coordination read from a call\'s files'),
      // It answers AS the organisation, so it reads what the organisation has
      // said: every public field and the end of the transcript.
      fields: uses,
      ownWords: uses,
      transcript: uses,
      docSummary: no('the workshop itself reads their files (the advisor and the document reader run on every simulated turn); the player only answers the question on screen, the way a person speaking would, and a person does not quote their files'),
      docFullText: no('same as the summaries — the files reach the card through the document reader, which runs in the simulated session exactly as in a real one'),
      photos: no('the photographs are read by the dig and the advisor inside the session; the player answers in words or with a chip and has nothing to look at'),
      geo: no('the place was marked in Encontro 2 and the workshop reads it; when the workshop opens the map, the simulator traces the footprint already on record rather than asking a model to draw'),
      fichas: no('the solution cards are shown by the workshop; choosing among the options it offers is the whole of the player\'s part, and the cards would only invite it to second-guess the platform'),
      evidence: no('the figures belong to the cards the workshop computes; the player never produces a number of its own beyond what the organisation would say'),
      knowledge: no('approval routes and funding are the advisor\'s reading; an organisation in the room does not know them, and a player that did would answer better than the people it stands in for'),
      cohort: no('each organisation answers for itself in its own encontro; what the others are doing reaches it only through the workshop'),
      artefacts: no('it runs before the artefacts exist — producing them is what the simulation is for'),
      city: no('the city plans are read by the plan links and the advisor; an organisation answering a workshop question does not cite the PLAC'),
      visit: no('it plays the ORGANISATION; the visit is the coordination\'s, and the workshop it plays already opens Encontro 4 on the recorded visit'),
    },
  },
  {
    id: 'impactModelService',
    purpose: 'the legacy city-side impact model',
    file: 'server/services/impactModelService.ts',
    sources: {
      application: CITY_SIDE,
      fields: uses,
      geo: uses,
      // ⚠️ Written as "same" five times over on the first pass, which the
      // declaration test rejected — and rightly. A reason repeated by reference
      // is a silence with better manners; a reader six months from now has to
      // be able to disagree with each one on its own.
      ownWords: CITY_SIDE,
      transcript: CITY_SIDE,
      docSummary: CITY_SIDE,
      docFullText: CITY_SIDE,
      photos: CITY_SIDE,
      fichas: no('it predates the ficha catalogue and prices from its own tables; wiring the fichas in would be a rewrite, not a context fix'),
      evidence: no('it carries its own impact figures, from the city model rather than from the community evidence base'),
      knowledge: no('the approval routes are for a community organisation asking a municipality; a municipality does not ask itself'),
      cohort: no('there is no cohort on the city path — one city, one plan, no peers to be introduced to'),
      artefacts: no('the CBO artefacts belong to organisations this flow never sees'),
      city: no('it computes impact figures from the fichas and layer statistics; a plan\'s text does not change a computed number'),
      visit: CITY_SIDE,
    },
  },
];

/** Every pair a pass has not decided about. The test fails on any of these. */
export function undeclaredPairs(): Array<{ pass: string; source: ContextSource }> {
  const out: Array<{ pass: string; source: ContextSource }> = [];
  for (const p of MODEL_PASSES) {
    for (const source of Object.keys(CONTEXT_SOURCES) as ContextSource[]) {
      if (!p.sources[source]) out.push({ pass: p.id, source });
    }
  }
  return out;
}

/** The named gaps, worst pass first. Reported on every run, never fatal. */
export function contextGaps(): Array<{ pass: string; source: ContextSource; because: string }> {
  return MODEL_PASSES.flatMap(p =>
    (Object.entries(p.sources) as Array<[ContextSource, SourceUse]>)
      .filter(([, u]) => u.state === 'missing')
      .map(([source, u]) => ({ pass: p.id, source, because: (u as { because: string }).because })),
  );
}
