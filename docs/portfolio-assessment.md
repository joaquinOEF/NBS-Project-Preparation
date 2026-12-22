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

## With the application

Under a criterion, one line per funding call whose projects the coordination
confirmed (`docs/call-files.md`): a part that is strong for the site's high
risk, a solution where the platform has none, the land document, the amount
requested per organisation. It never changes a state, a count or a next step,
and the amounts are never added up: a request is not money received.

## What the coordination records

"Registrar o que já foi feito", at the foot of each group's panel: facts that
happen outside the platform. Filling one closes its step; emptying it opens the
step again.

| Fact | Kept per | Where |
|---|---|---|
| Authorisation: requested, given | project | `cohort.settings.projectRecords` |
| Who looks after it once built | project | same |
| Who receives the funds (a member, or a partner's name) | group | the board's draft, `groups[].receiver` |
| Contact in the city | group | the board's draft, `groups[].cityContact` |

A project's facts follow it when it changes group and survive "Gerar de novo".
A joint project has its own record (`recordKey`). A member named to receive
closes the step only when its CNPJ is on record. The report's lines read the
projects' facts; they are not board groups, so the group's two do not apply
and the report never asks for a contact.
Never written on an organisation's record. No `db:push`.

## Destinations

City government, larger funder, small grant. The size references come from
`shared/funding-sources.ts` and are shown with their source; the city has none
yet, and the page says so. ⚠️ The requirements are a draft
(`REQUIREMENTS_REVIEWED = false`). The choice is saved in the board's draft, as
`groups[].destination`. No `db:push`.

## Not built yet

- One project with a version per call; a page and a folder to take out.

## Known limits

- Water held per rain event exists only for solutions with a per-area figure in
  `shared/nbs-performance.ts`. Its reference volumes are an illustrative
  example, and the page says so.
- No figure exists for the effect on heat or landslide.
