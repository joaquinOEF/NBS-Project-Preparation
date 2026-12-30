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

## What an organisation waits for

Checked on 30 Dec 2026: the old and the new model side by side, in the same
minutes, on invented records. A model was changed only where it was faster, not
dearer and at least as good.

| What | Before | Now |
|---|---|---|
| Encontro 1 chat, the turns that go to the larger model | Sonnet 4.6: 11.7 s a turn (median of 26) | Sonnet 5.6, low effort: 7.1 s. Every check met by both |
| Ranking the families of solutions | Sonnet 4.6: 10.8 to 12.7 s | Sonnet 5.6, low effort: 5.6 to 5.8 s. Same order of families in every run |
| First follow-up questions | Sonnet 4.6: 14.5 to 15.3 s | Sonnet 5.6, low effort: 6.7 to 8.0 s |
| Second follow-up questions | Sonnet 4.6: 4.0 to 10.0 s, lost in one run of three | Sonnet 5.6, low effort: 5.3 to 6.0 s |
| Pre-note summary | Opus 5.5: 29 to 33 s | Opus 5.6: 14 to 21 s |
| Concept note | Sonnet 4.6: 32 to 34 s | Sonnet 5.6: 19 to 20 s |

**Not changed.** Haiku 5.5 for the short chat turns costs a tenth, but was no
faster than Haiku 4.5 (5.7 s against 6.0 s) and wrote a little worse: it answered
the same question twice. Encontros 2 and 3 and the project chat keep Sonnet 4.6:
they were not compared.

`CBO_CHAT_MODEL`, `CBO_CHAT_EFFORT`, `CBO_STRUCTURED_MODEL`, `CBO_AUTHOR_MODEL`
and `PRENOTE_AUTHOR_MODEL` change these without a change of code.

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
