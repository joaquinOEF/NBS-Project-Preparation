# Which model writes what, and why

Checked on 28 Dec 2026 by replaying the exact request the product sends, on a
ten-organisation test copy. Prices are per million tokens, in / out.

## The two texts a coordinator acts on

| Text | Before | Now | Why |
|---|---|---|---|
| Synergy report | Sonnet 4.6 ($3 / $15): 119 s, US$ 0.19 | Opus 5.6 ($4 / $20), medium effort: 47-62 s, US$ 0.32-0.37 | In most runs it noticed two records that look swapped, and it noticed one organisation's files giving two very different prices for the same work. Sonnet 4.6 did neither. |
| Project page | Opus 5.5: 27-41 s, US$ 0.17-0.21 | Opus 5.6, medium effort: 9 s, US$ 0.13 | Same facts used, faster and cheaper (three runs each). |

Also tried for the synergy report: Sonnet 5.6 (37 s, US$ 0.16: good groups, but
no sequence in either run) and Opus 5.5 (79 s, US$ 0.37). `SYNERGY_MODEL` and
`PREPORTFOLIO_MODEL` change the choice without a deploy of code.
`PREPORTFOLIO_MODEL` also sets the model that links proposals to city plans,
whose own default is still Opus 5.5.

Claude Opus 5.6 needs an account that keeps requests for 30 days. Under zero
retention, set both variables to `claude-opus-5-5`.

## What the report now reads that it did not

- An organisation's files share 14,000 characters, short ones whole. It was
  1,200 per file, and 18 of 41 files stopped there with nothing saying so. A file
  still cut is marked, and the model is told not to say something is missing from it.
- The platform's estimate per organisation, or that there is none yet.
- Every open funding path (it stopped at four), and roles in words, not ids.
- How many questions to write. Five are kept; a model that wrote eight lost
  the last three silently.
- Text addressed to an AI inside an organisation's file is replaced, as
  everywhere else (`shared/untrusted-content.ts`).

## Rules in `structuredModel.ts`

Opus and Sonnet 5.5 / 5.6 always think, refuse a forced tool call and take an
effort level. They are asked that way from the first call, and a declined
request goes to the provider's own fallback model. Other models are asked as before.
