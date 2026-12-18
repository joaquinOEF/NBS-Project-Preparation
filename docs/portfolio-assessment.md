# What a group of projects has, and what it still needs

The step between "these organisations fit together" and "this can be put in
front of the city or a funder, outside an open call" (decided 16 Dec 2026).

`shared/portfolio-assessment.ts` is the whole of it: a pure function over the
pre-portfolio's cards. No model, no score. The same facts always give the same
reading, and it follows a drag at once.

## Where it shows

- **Pre-portfolio board**: "O que tem e o que falta" in each group, with the
  destination it is being prepared for.
- **Synergy report**: a table of the programme lines side by side, then the
  next steps of each line. Read from the records as they are now, not stored
  in the report; the page says so.

## Who sees it

Admin accounts only (`ASSESSMENT_AUDIENCE = 'oef'`), until the rules have been
reviewed against the real network. The server does not send the evidence to
anyone else, so this is not a hidden panel. The report's section is on screen
only and never in the PDF. To open it to the coordination, change that constant
to `'coordination'`. Organisations never see it.

## The six criteria

| Criterion | Read from |
|---|---|
| Risk reduction | Official class at the marked site (`hazardAtPin`) × the solution's rating (`strengthOf`). Only sites with a high class are asked |
| Readiness | Solution, place, size, cost, size measured at the visit, study still to do |
| Municipal fit | Plan links; whether the solution needs an authorisation on that land |
| Cost range | `projectCard`'s sum, against the destination's reference size |
| Type of capital | Size of the estimate. A draft rule |
| Fundability | CNPJ, funding received, largest budget managed, upkeep, data-use term |

Three answers, never two: **in place**, **missing**, **not recorded**. A fact
nobody asked about is not a gap in the project. The words describe what is on
record, never the community, and every colour has its word beside it.

## The next steps

Each one has the fact (with names), the action and who can do it. Order: risk,
scale, numbers, stage, land and permits, receiving the money, upkeep, consent.
What the chosen destination asks for comes first. A step disappears when the
fact changes. There is no box to tick.

## Destinations

City government, larger funder, small grant. The size references come from
`shared/funding-sources.ts` and are shown with their source; the city has none
yet, and the page says so. ⚠️ The requirements are a draft
(`REQUIREMENTS_REVIEWED = false`). The choice is saved in the board's draft, as
`groups[].destination`. No `db:push`.

## Not built yet

- **Places to record** that an authorisation was requested or given, the
  contact in the city, the organisation that receives the funds. Until then
  "authorisation" can only read "not recorded".
- **"With the application"**: a second line showing what would change if a
  funding application were built. Needs the call-files work on `main`.
- One project with a version per call; a page and a folder to take out.

## Known limits

- Water held per rain event exists only for solutions with a per-area figure in
  `shared/nbs-performance.ts`. Its reference volumes are an illustrative
  example, and the page says so.
- No figure exists for the effect on heat or landslide.
