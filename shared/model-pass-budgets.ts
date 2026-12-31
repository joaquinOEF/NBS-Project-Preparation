// ============================================================================
// HOW LONG A MODEL PASS MAY TAKE — and the measurement that says so
// ============================================================================
// Three times in this repo a timeout has quietly disabled the pass behind it:
//
//   · conceptNoteAuthor  30 s cap · ~46 s real — the concept note was never
//     once written by the pass built to write it
//   · synergyReport      45 s cap · ~49 s real — the cohort narrative had never
//     run, so nobody had ever read its output
//   · w3Advisor          25 s cap · ~29 s real — no drafts, no chosen
//     questions, no observations, on every session
//
// Each was a cap set honestly for a smaller prompt, left behind when the prompt
// grew. And every one FAILED SILENTLY: the pass resolves with its empty value,
// the flow continues, the document is the deterministic one, and nothing
// anywhere says a pass was meant to run. They were found by running the thing
// and reading the output — never by a test, because there was nothing to fail.
//
// So the cap stops being a number in a file. It lives here, next to the
// measurement that justifies it, and `e2e/model-pass-budgets.spec.ts` fails if
// a cap is not at least 3× the slowest run actually observed, or if a pass
// declares a cap of its own somewhere else.
//
// ⚠️ MEASURE, DO NOT ESTIMATE. `measuredMs` is a number somebody watched a
// clock produce, on a real record, with the provider configured. If you change
// a prompt in a way that adds material, measure again and move the date.
// ============================================================================

export interface PassBudget {
  /** Matches the pass id in shared/context-sources.ts. */
  id: string;
  /** The env var that overrides the cap, for an operator with a slow day. */
  env: string;
  /** The cap. At least 3× measuredMs — the spec enforces it. */
  capMs: number;
  /** The slowest run actually observed. Never a guess. */
  measuredMs: number;
  /** When it was measured. A prompt that grew makes this stale. */
  measuredOn: string;
  /** How, so somebody can repeat it. */
  how: string;
  /**
   * What is lost when the cap fires — the reason this is not a detail. Every
   * one of these is invisible on the page, which is the whole problem.
   */
  costsWhenItFires: string;
  /**
   * Whether anybody is waiting on it. Three of the four are fired and
   * forgotten; the W2 ranking happens while an organisation watches the chat.
   */
  blocking: boolean;
  /**
   * ⚠️ THE CAP IS NOT THE WAIT, and conflating them is what disabled all four
   * passes. The wait is however long the call actually takes; the cap only
   * bounds a bad day. Set the cap to the wait you are willing to accept and you
   * have set it AT the measurement, where half the runs land on the wrong side
   * and the pass silently stops existing.
   *
   * A blocking pass may still be capped below the 3× the spec asks of the
   * others — somebody is watching a screen — but only with the reason written
   * here, naming who decided and what they decided.
   */
  deliberatelyTight?: string;
}

export const PASS_BUDGETS: PassBudget[] = [
  {
    id: 'planLinks',
    env: 'PREPORTFOLIO_PLAN_LINKS_TIMEOUT_MS',
    capMs: 120_000,
    measuredMs: 24_237,
    measuredOn: '2026-10-15',
    how:
      'With the city context base (15 Oct): the pass searches ~17 k passages (PLAC, Plano Diretor 2025, Regenera Dilúvio, Centro+4D, PMSB) and may search ' +
      'again up to 4 times before answering. Six live runs on claude-opus-5-5, three Floresta pre-notes with their map lines: 15.1, 15.6, 16.5, 17.9, 23.9 and ' +
      '24.2 s (0–2 extra searches, 16–31 passages seen, 4 links kept each, none refused). Before the search: 8.1–13.1 s over the desk research alone. ' +
      'scripts/plan-links-live.ts repeats it.',
    costsWhenItFires: "the organisation shows no connection to the city's plans on the board or the printed pre-portfolio — the Rede's differentiator, silently absent",
    blocking: false,
  },
  {
    id: 'projectNarrative',
    env: 'PREPORTFOLIO_NARRATIVE_TIMEOUT_MS',
    capMs: 125_000,
    measuredMs: 41_000,
    measuredOn: '2026-12-28',
    how:
      'Five live runs on claude-opus-5-5 (tool offered, not forced — the model refuses a forced one), a three-organisation Floresta project, ' +
      'full pre-notes as facts (~6 k characters): 14.8, 16.4, 16.6, 16.8 and 16.9 s; again on 15 Oct with the pre-note reading the whole record ' +
      '(organisation, visit reading, notes, cohort counts, funding paths): 17.2, 18.3 and 18.6 s; with the map lines on each pre-note (same EBAP, same sub-basin, the Centro+4D works nearby): 17.2, 18.7, 21.0, 21.4 and 23.1 s. ' +
      'scripts/project-narrative-live.ts repeats it. 28 Dec 2026, a five-organisation project (27 k tokens), three runs each: 9 s on claude-opus-5-6, 27–41 s on claude-opus-5-5; the default moved to 5.6. The cap stays above 3× the slower.',
    costsWhenItFires: 'the project page shows only the arithmetic reason ("mesmo bairro, o mesmo problema") — no title, no synergies, no cautions',
    blocking: false,
  },
  {
    id: 'w3Advisor',
    env: 'CBO_ADVISOR_TIMEOUT_MS',
    capMs: 120_000,
    measuredMs: 24_248,
    measuredOn: '2026-12-28',
    how:
      '28 Dec 2026, Claude Sonnet 5.6 at low effort, the seven-file test kit WITH its photographs, five runs: 18.8 to 24.2 s (Sonnet 4.6 the same day: 33.2 and 41.2 s), scripts/w3-grounding-audit.ts at 13/13 each time. Before that, on Sonnet 4.6: ' +
      'Two runs against a real Humaitá record — site story, one cohort line, both approval routes, eight funding paths: 26.8 s and 29.3 s. ' +
      '⚠️ WITHOUT PHOTOGRAPHS. The live path reads up to three, so the real ceiling is above this and the cap is set with that in mind.',
    costsWhenItFires:
      'the session runs with no drafts, no chosen questions and no observations — the organisation is asked cold for things it already wrote',
    blocking: false,
  },
  {
    id: 'w3DocumentReader',
    env: 'CBO_DOC_READER_TIMEOUT_MS',
    capMs: 200_000,
    measuredMs: 11_782,
    measuredOn: '2026-12-28',
    how:
      '28 Dec 2026, Claude Sonnet 5.6 at low effort, one call per file, five runs over the same kit: slowest file 10.7 to 11.8 s (Sonnet 4.6 the same day: 29.6 and 31.6 s), audit at 13/13 each time. Before that, on Sonnet 4.6: ' +
      'Three live runs over the seven-file Caldas Junior test kit (four readable: a visit report, a quote, minutes, a note; ~6 k characters), 13–14 notes returned: 52.3 s beside the advisor, 54.5 s and 53.6 s alone. ' +
      'Reasoning effort low vs medium made no difference — the time is the output (a quoted passage and two sentences per note), so it grows with the number of notes, not the size of the files. ' +
      'Re-measured the same day after the prompt gained study proposals, measures and the conversation as a source (up to 16 notes): 52.1, 54.3, 55.7, 62.4, 64.2 and 65.1 s — the figure above is the slowest. ' +
      'Then made ONE CALL PER FILE in parallel, at most 8 notes each (an end-to-end run showed the first card giving up at 25 s on a 64 s read): 32.0, 31.1, 34.2 and 31.1 s over the same kit — the figure above is the slowest — with the audit still at 13/13. ' +
      'scripts/w3-grounding-audit.ts repeats it.',
    costsWhenItFires:
      'the test cards and the comparison carry nothing from the files the organisation sent — a card can contradict their own technical visit report and say nothing',
    blocking: false,
  },
  {
    id: 'familiaRanker',
    env: 'CBO_RANKER_TIMEOUT_MS',
    capMs: 25_000,
    measuredMs: 12_745,
    measuredOn: '2026-12-30',
    how:
      'Six runs against the Raízes do Sarandi test-kit record WITH its three real site photographs (231/383/141 kB): ' +
      '12.0, 12.6, 13.1, 14.1, 14.6, 15.7 s. Without photographs: 9.2–12.0 s. Re-measured at 13.4–15.6 s after the pass ' +
      'also began reading the chat and 2 000 characters of the uploaded documents. reasoningEffort low, 2000 completion tokens.' +
      ' 30 Dec 2026, on claude-sonnet-5-6, one photograph: 5.6 to 5.8 s (Sonnet 4.6 beside it: 10.8 to 12.7 s, the figure kept here).',
    costsWhenItFires:
      'the organisation gets the arithmetic ranking instead of the one that read its story and its photographs — a whole list, and the wrong one for that place',
    blocking: true,
    deliberatelyTight:
      'JVP okayed ~15 s of waiting at this beat because the tool activity is narrated. That was written down as a 12 s CAP, ' +
      'which is under the measured range: it fired three times out of three with photographs attached, so the pass had never once ' +
      'run for an organisation that uploaded any. 25 s bounds a bad day; the expected wait is still the measured 12–16 s.',
  },
  {
    id: 'w3Dig',
    env: 'CBO_DIG_TIMEOUT_MS',
    capMs: 90_000,
    measuredMs: 22_000,
    measuredOn: '2026-12-30',
    how:
      'Four runs against a full Humaitá record WITH its three real site photographs (231/383/141 kB): 16.9, 17.4, 20.6 and 22.0 s. ' +
      'The photographs are the point of round 1 — the questions that come from them are the ones nobody could ask without looking — so they are in every measurement.' +
      ' 30 Dec 2026, on claude-sonnet-5-6 at low effort, one photograph: 6.7 and 8.0 s (Sonnet 4.6 beside it: 14.5 to 15.3 s).',
    costsWhenItFires:
      'the round falls back to the bank of eight pre-written questions — the same for every organisation, which is what this pass exists to replace',
    blocking: false,
  },
  {
    id: 'w3DigFollowUp',
    env: 'CBO_DIG_FOLLOWUP_TIMEOUT_MS',
    capMs: 60_000,
    measuredMs: 12_323,
    measuredOn: '2026-12-30',
    how:
      'Three runs over three answered round-1 questions, text only: 5.3, 9.2 and 12.3 s. The last is after the pass also began ' +
      'proposing a paired solution, which grew the prompt — re-measured rather than assumed, which is the point of this file.' +
      ' 30 Dec 2026, on claude-sonnet-5-6 at low effort: 5.3 and 6.0 s.',
    costsWhenItFires:
      'nobody follows up on the answers, so the round is three questions instead of a conversation — the half a bank could never do',
    blocking: false,
  },
  {
    id: 'conceptNoteAuthor',
    env: 'CBO_AUTHOR_TIMEOUT_MS',
    capMs: 180_000,
    measuredMs: 50_356,
    measuredOn: '2026-12-30',
    how:
      'Two runs over the two richest simulated records, cohort layer included: 42.4 s and 46.1 s, 7 paragraphs accepted each. ' +
      'Also the pre-note summary (server/services/prenoteContext.ts → this pass on claude-opus-5-5, PRENOTE_AUTHOR_MODEL), 15 Oct, five live runs ' +
      'over a whole-record pre-note: 28.2, 28.9, 31.2, 32.8 and 35.2 s, 6–7 paragraphs accepted, none refused (scripts/prenote-author-live.ts). ' +
      'Re-measured 17 Oct after the output allowance went 4,096 → 12,000 (Opus thinks before the tool and was cut off): six runs over three ' +
      'real pre-notes from the prod copy, 34.1–50.4 s, 5–6 paragraphs each (scripts/prenote-author-why.ts).' +
      ' 30 Dec 2026: the pre-note summary on claude-opus-5-6, 13.5, 20.3 and 20.8 s (Opus 5.5 beside it: 29.1 to 33.3 s); the concept note on claude-sonnet-5-6, 19.1 and 19.7 s (Sonnet 4.6: 32.1 and 34.4 s).',
    costsWhenItFires:
      'the document is the deterministic one — whole, but never argued; the floor, forever, for everybody',
    blocking: false,
  },
  {
    id: 'synergyReport',
    env: 'CBO_SYNERGY_TIMEOUT_MS',
    capMs: 360_000,
    measuredMs: 119_000,
    measuredOn: '2026-12-28',
    how:
      'npx tsx scripts/w3-synergy-live.ts over all eight simulated organisations: 49.0 s, then 55.2 s, then 71.3 and 72.3 s once the ' +
      'pass was actually reading the photo observations and the published timings AND writing tensions and sequencing. ⚠️ The 55.2 s ' +
      'figure was measured on a checkout that did not yet contain those — a full test caught it, and the cap moved 180 → 240 s because ' +
      '3× the real number no longer fitted. Measure the thing you shipped, not the thing you were about to. ' +
      '2026-11-19, with the coordination\'s files in the prompt (docs/synergy-outside-documents.md): three live runs over six demo ' +
      'organisations through the product, wall clock including up to 2 s of polling — ~75 s with no file, ~65 s with a counted table ' +
      'and a context file, ~57 s focused with a sentence, then ~64, ~77 and ~81 s on three more full runs with the table. The spread is ' +
      'the model\'s, not the second input\'s (the no-file run sits inside it); the slowest is recorded and the cap moved 240 → 270 s ' +
      'because 3× 81 no longer fitted. Same day, the real ten-organisation network (records read from production, documents by name ' +
      'only, so the production prompt is larger still): 101, 102 and 118 s. Cap 270 → 360 s. ⚠️ Measure on production after the first run there. '
      + '28 Dec 2026, on claude-opus-5-6 with more of each file and the estimates in the prompt (53 k tokens): 61.8 s through the product; the same day, the prompt before the change took 47–57 s on it and 119 s on claude-sonnet-4-6. The older, slower figure is kept as the bound.',
    costsWhenItFires:
      'the coordinator gets the deterministic groupings with no narrative — the reading that says what to DO about them is missing',
    blocking: false,
  },
  {
    id: 'e3SimPlayer',
    env: 'E3_SIM_PLAYER_TIMEOUT_MS',
    capMs: 30_000,
    measuredMs: 9_282,
    measuredOn: '2026-10-16',
    how:
      'scripts/e3-sim-live.ts over three w3-fullsim organisations (Humaitá, Santa Teresa, Escola do Partenon) on claude-sonnet-5-5, ' +
      'three walks in parallel: 67 calls, median 1.9 s, slowest 9.3 s (while the advisor and the dig were running beside it). ' +
      'Each organisation closed Encontro 3 in 22–23 turns and about 70 s. ' +
      'Re-measured 17 Oct with Encontro 4 added, over the 13 real organisations of the production copy: 195 calls, median 1.8 s, slowest 5.1 s.',
    costsWhenItFires:
      'that one answer comes from the fixed policy instead of from the organisation\'s record — a chip that moves the walk on, or an honest "não sabemos dizer" where words were asked for',
    blocking: false,
  },
  {
    id: 'callFileFind',
    env: 'CALL_FILES_FIND_TIMEOUT_MS',
    capMs: 60_000,
    measuredMs: 13_092,
    measuredOn: '2026-12-15',
    how: 'One live reading of a two-file application (a 285,000-character text and a 98,000-character budget workbook, five projects) on claude-opus-5-5, 15 Dec 2026, files sent once and reused from the prompt cache: ' + 'the one call that lists the projects took 13.1 s. scripts/call-file-read.ts prints it ("timing callFileFind").',
    costsWhenItFires: 'the call shows "a leitura não terminou" and no project is read; a coordinator reads again by hand',
    blocking: false,
  },
  {
    id: 'callFileRead',
    env: 'CALL_FILES_READ_TIMEOUT_MS',
    capMs: 240_000,
    measuredMs: 72_995,
    measuredOn: '2026-12-15',
    how: 'One live reading of a two-file application (a 285,000-character text and a 98,000-character budget workbook, five projects) on claude-opus-5-5, 15 Dec 2026, files sent once and reused from the prompt cache: ' + 'the five project readings took 26.8, 50.3, 51.2, 71.3 and 73.0 s (up to 16,000 output tokens each; the first alone, then up to three at a time). ' +
      'Seven earlier whole readings of the same files ran 98–150 s end to end. scripts/call-file-read.ts prints it ("timing callFileRead").',
    costsWhenItFires: 'that project is tried once more and, failing again, is listed under "Não lido(s)" on the call — named, never silently absent',
    blocking: false,
  },
  {
    id: 'callFileDetails',
    env: 'CALL_FILES_DETAILS_TIMEOUT_MS',
    capMs: 60_000,
    measuredMs: 16_203,
    measuredOn: '2026-12-28',
    how: 'One live reading of the same two-file application on claude-sonnet-5-6 at low effort, files reused from the prompt cache after the first: 8.8, 14.9, 15.3, 15.4 and 16.2 s.',
    costsWhenItFires: 'that project is shown without its duration, people, deliverables and steps, and the page says they were not read; reading again brings them',
    blocking: false,
  },
  {
    id: 'callFileWho',
    env: 'CALL_FILES_WHO_TIMEOUT_MS',
    capMs: 60_000,
    measuredMs: 8_679,
    measuredOn: '2026-12-28',
    how: 'Two live runs on claude-sonnet-5-6 at low effort, nineteen names against a network of fourteen (far more than one application has): 7.9 and 8.7 s.',
    costsWhenItFires: 'the "who is this" screen has no suggested answer when the name is not written or sounded the same; a coordinator chooses from the list',
    blocking: false,
  },
  {
    id: 'callFileWords',
    env: 'CALL_FILES_WORDS_TIMEOUT_MS',
    capMs: 60_000,
    measuredMs: 16_924,
    measuredOn: '2026-12-28',
    how: '28 Dec 2026, five calls with what the organisation said on the platform added (3,000 to 4,000 characters each): 9.7, 14.5, 14.9, 16.2 and 16.9 s. Before that: One live reading of a two-file application (a 285,000-character text and a 98,000-character budget workbook, five projects) on claude-opus-5-5, 15 Dec 2026, files sent once and reused from the prompt cache: ' + 'the five wording calls (excerpts only, not the whole files) took 8.3, 9.7, 9.7, 10.3 and 13.7 s. scripts/call-file-read.ts --words prints it ("timing callFileWords").',
    costsWhenItFires: "that project's review screen shows the plain summary built from the facts and has no points to ask the organisation",
    blocking: false,
  },
  {
    id: 'orgReader',
    env: 'ORG_READER_TIMEOUT_MS',
    capMs: 150_000,
    measuredMs: 44_900,
    measuredOn: '2026-12-30',
    how: '114 live readings of 15 organisations: 3 to 45 s for one call; with the second reader 6 to 56 s for both, about US$ 0.11 per organisation',
    costsWhenItFires: 'the Projects page shows that organisation from its record alone: coded answers and the assistant\'s summaries, without exact quotes or what to watch for',
    blocking: false,
  },
  {
    id: 'oppThemes',
    env: 'OPP_THEMES_TIMEOUT_MS',
    capMs: 120_000,
    measuredMs: 2_500,
    measuredOn: '2026-12-31',
    how: '2 real calls for a network of ten groups, slowest 2.5 s',
    costsWhenItFires: 'the look for opportunities stops and says it could not finish; the last one stays on the page',
    blocking: false,
  },
  {
    id: 'oppSearch',
    env: 'OPP_SEARCH_TIMEOUT_MS',
    capMs: 420_000,
    measuredMs: 32_500,
    measuredOn: '2026-12-31',
    how: '11 real searches of up to 8 web queries each, slowest 32.4 s',
    costsWhenItFires: 'one search of the look gives nothing',
    blocking: false,
  },
  {
    id: 'oppCall',
    env: 'OPP_CALL_TIMEOUT_MS',
    capMs: 240_000,
    measuredMs: 38_900,
    measuredOn: '2026-12-31',
    how: '69 real calls on funder pages (first reading and second), slowest 38.8 s',
    costsWhenItFires: 'that funder page is listed as not read, for somebody to open by hand',
    blocking: false,
  },
  {
    id: 'oppMatch',
    env: 'OPP_MATCH_TIMEOUT_MS',
    capMs: 300_000,
    measuredMs: 63_000,
    measuredOn: '2026-12-31',
    how: '100 real calls against ten groups (match and check), slowest 63.0 s',
    costsWhenItFires: 'that call is listed as not read, instead of shown without knowing who it may suit',
    blocking: false,
  },
];

export function passBudget(id: string): PassBudget | null {
  return PASS_BUDGETS.find(b => b.id === id) ?? null;
}

/** The cap in force, honouring the operator override. */
export function capFor(id: string, env: NodeJS.ProcessEnv = process.env): number {
  const b = passBudget(id);
  if (!b) throw new Error(`no budget declared for model pass "${id}" — add one to shared/model-pass-budgets.ts`);
  const override = Number(env[b.env]);
  return Number.isFinite(override) && override > 0 ? override : b.capMs;
}
